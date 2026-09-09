use super::*;

const REQUIRED_LOCALES: [&str; 10] = [
    "zh-CN", "en-US", "ja-JP", "ko-KR", "it-IT", "es-ES", "de-DE", "pt-PT", "pt-BR", "ru-RU",
];
const SUPPORTED_KINDS: [&str; 6] = [
    "tutorial",
    "code-block",
    "nested-variable",
    "glossary",
    "tile",
    "actor-entity",
];

#[derive(Debug)]
struct SeedRow {
    relative_path: String,
    article_id: String,
    source_key: String,
    kind: String,
    category_id: String,
    title: String,
    signature: String,
    content_sha256: String,
}

#[tauri::command]
pub(crate) fn inspect_wiki_v2_identity(
    library_dir: String,
) -> Result<WikiV2IdentityStatus, String> {
    let root = ensure_library(&library_dir)?;
    let path = identity_path(&root);
    if !path.exists() {
        return Ok(WikiV2IdentityStatus {
            ready: false,
            identity_count: 0,
            active_count: 0,
            bootstrap_completed_at_utc: None,
            path: path.to_string_lossy().to_string(),
        });
    }
    let registry = read_identity_registry(&root)?;
    Ok(WikiV2IdentityStatus {
        ready: registry.schema_version == 1 && !registry.bootstrap_completed_at_utc.is_empty(),
        identity_count: registry.identities.len(),
        active_count: registry
            .identities
            .iter()
            .filter(|item| !item.deleted)
            .count(),
        bootstrap_completed_at_utc: Some(registry.bootstrap_completed_at_utc),
        path: path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub(crate) fn migrate_wiki_v2_identity(
    library_dir: String,
    seed_json: String,
    entries: Vec<WikiV2MigrationEntry>,
) -> Result<WikiV2IdentityStatus, String> {
    let root = ensure_library(&library_dir)?;
    if identity_path(&root).exists() {
        return Err("Wiki Exporter V2 identity migration has already completed.".to_string());
    }
    let seed_value: Value = serde_json::from_str(seed_json.trim_start_matches('\u{feff}'))
        .map_err(|error| format!("WikiIdSeed.json is invalid JSON: {error}"))?;
    let rows = seed_rows(&seed_value)?;
    if rows.is_empty() {
        return Err("WikiIdSeed.json does not contain any identity rows.".to_string());
    }
    validate_migration_entries(&entries)?;

    let mut path_candidates = HashMap::<String, Vec<usize>>::new();
    let mut descriptor_candidates = HashMap::<String, Vec<usize>>::new();
    let mut content_candidates = HashMap::<String, Vec<usize>>::new();
    for (index, entry) in entries.iter().enumerate() {
        for candidate in &entry.legacy_paths {
            let normalized = normalize_relative_path(candidate)?;
            path_candidates
                .entry(normalized.to_lowercase())
                .or_default()
                .push(index);
        }
        if let Some(key) =
            migration_descriptor_key(&entry.kind, &entry.category_id, &entry.signature)
        {
            descriptor_candidates.entry(key).or_default().push(index);
        }
        if !entry.legacy_markdown.is_empty() {
            content_candidates
                .entry(sha256_bytes(entry.legacy_markdown.as_bytes()))
                .or_default()
                .push(index);
        }
    }

    let mut used_article_ids = HashSet::new();
    let mut used_source_keys = HashSet::new();
    let mut matched_entries = HashSet::new();
    let mut records = Vec::with_capacity(entries.len());
    let mut seen_seed_paths = HashMap::<String, String>::new();
    for row in rows {
        let relative_path = normalize_relative_path(&row.relative_path)?;
        let path_key = relative_path.to_lowercase();
        if let Some(previous) = seen_seed_paths.insert(path_key.clone(), relative_path.clone()) {
            return Err(format!(
                "Seed path collision differs only by case: `{previous}` and `{relative_path}`."
            ));
        }
        validate_article_uuid(&row.article_id)?;
        if !used_article_ids.insert(row.article_id.clone()) {
            return Err(format!("Duplicate Seed articleId: {}", row.article_id));
        }
        if !row.content_sha256.is_empty()
            && (row.content_sha256.len() != 64
                || !row.content_sha256.chars().all(|ch| ch.is_ascii_hexdigit()))
        {
            return Err(format!(
                "Seed path `{relative_path}` has an invalid contentSha256."
            ));
        }
        let mut candidates = path_candidates.get(&path_key).cloned().unwrap_or_default();
        if candidates.len() != 1 {
            if let Some(key) = migration_descriptor_key(&row.kind, &row.category_id, &row.signature)
            {
                candidates = descriptor_candidates.get(&key).cloned().unwrap_or_default();
            }
        }
        if !row.content_sha256.is_empty() {
            let matching_content = content_candidates
                .get(&row.content_sha256.to_lowercase())
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .collect::<HashSet<_>>();
            if !matching_content.is_empty()
                && (candidates.len() != 1
                    || !candidates
                        .first()
                        .is_some_and(|candidate| matching_content.contains(candidate)))
            {
                candidates.retain(|candidate| matching_content.contains(candidate));
                if candidates.is_empty() {
                    candidates = matching_content.into_iter().collect();
                }
            }
        }
        candidates.sort_unstable();
        candidates.dedup();
        if candidates.len() != 1 {
            return Err(format!(
                "Seed path `{relative_path}` ({}) matched {} Wiki entries; expected exactly one.",
                row.title,
                candidates.len(),
            ));
        }
        let index = candidates[0];
        if !matched_entries.insert(index) {
            return Err(format!(
                "Multiple Seed rows matched Wiki entry `{}`.",
                entries[index].entry_key
            ));
        }
        let source_key = if row.source_key.trim().is_empty() {
            format!("bootstrap:{relative_path}")
        } else {
            row.source_key.clone()
        };
        if !used_source_keys.insert(source_key.clone()) {
            return Err(format!("Duplicate sourceKey: {source_key}"));
        }
        records.push(identity_record(
            &entries[index],
            row.article_id,
            source_key,
            relative_path,
        ));
    }
    for (index, entry) in entries.iter().enumerate() {
        if matched_entries.contains(&index) {
            continue;
        }
        let source_key = format!("planner:{}", entry.entry_id);
        if !used_source_keys.insert(source_key.clone()) {
            return Err(format!("Duplicate generated sourceKey: {source_key}"));
        }
        records.push(identity_record(
            entry,
            Uuid::new_v4().hyphenated().to_string(),
            source_key,
            String::new(),
        ));
    }
    records.sort_by(|left, right| left.entry_key.cmp(&right.entry_key));
    let registry = WikiV2IdentityRegistry {
        schema_version: 1,
        bootstrap_completed_at_utc: utc_now(),
        identities: records,
    };
    validate_identity_registry(&registry)?;
    write_identity_registry(&root, &registry)?;
    inspect_wiki_v2_identity(library_dir)
}

#[tauri::command]
pub(crate) fn cancel_wiki_v2_export(task_id: String) -> Result<(), String> {
    cancelled_tasks()
        .lock()
        .map_err(|_| "Failed to lock Wiki exporter cancellation state.".to_string())?
        .insert(task_id);
    Ok(())
}

#[tauri::command]
pub(crate) async fn export_wiki_v2(
    window: Window,
    library_dir: String,
    export_dir: String,
    task_id: String,
    request: WikiV2ExportRequest,
) -> Result<WikiV2ExportResult, String> {
    clear_cancelled(&task_id);
    let task_id_for_worker = task_id.clone();
    let window_for_worker = window.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let reporter = |stage: &str,
                        current: usize,
                        total: usize,
                        message: String,
                        done: bool,
                        failed: bool| {
            let _ = window_for_worker.emit(
                PROGRESS_EVENT,
                ProgressEvent {
                    task_id: task_id_for_worker.clone(),
                    task_name: "Unity Exporter V2".to_string(),
                    stage: stage.to_string(),
                    current,
                    total,
                    message,
                    done,
                    failed,
                },
            );
        };
        export_wiki_v2_blocking(
            &library_dir,
            &export_dir,
            &task_id_for_worker,
            request,
            Some(&reporter),
        )
    })
    .await
    .map_err(|error| format!("Wiki Exporter V2 worker failed: {error}"))?;
    clear_cancelled(&task_id);
    result
}

pub(crate) fn wiki_v2_ensure_entry_identity(root: &Path, entry: &Value) -> Result<(), String> {
    if !identity_path(root).exists() {
        return Ok(());
    }
    let template_id = required_json_string(entry, "templateId")?;
    let entry_id = required_json_string(entry, "id")?;
    let entry_key = format!("{template_id}\0{entry_id}");
    let mut registry = read_identity_registry(root)?;
    if let Some(existing) = registry
        .identities
        .iter_mut()
        .find(|item| item.entry_key == entry_key)
    {
        if existing.template_id != template_id || existing.entry_id != entry_id {
            return Err(format!("Identity key collision: {entry_key}"));
        }
        if existing.deleted {
            existing.deleted = false;
            write_identity_registry(root, &registry)?;
        }
        return Ok(());
    }
    let created_at = entry
        .get("createdAt")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "")
        .to_string();
    registry.identities.push(WikiV2IdentityRecord {
        entry_key,
        template_id,
        entry_id: entry_id.clone(),
        article_id: Uuid::new_v4().hyphenated().to_string(),
        source_key: format!("planner:{entry_id}"),
        created_at_utc: if created_at.is_empty() {
            utc_now()
        } else {
            created_at
        },
        original_path: String::new(),
        deleted: false,
    });
    registry
        .identities
        .sort_by(|left, right| left.entry_key.cmp(&right.entry_key));
    validate_identity_registry(&registry)?;
    write_identity_registry(root, &registry)
}

pub(crate) fn wiki_v2_mark_entry_deleted(
    root: &Path,
    template_id: &str,
    entry_id: &str,
) -> Result<(), String> {
    if !identity_path(root).exists() {
        return Ok(());
    }
    let entry_key = format!("{template_id}\0{entry_id}");
    let mut registry = read_identity_registry(root)?;
    if let Some(existing) = registry
        .identities
        .iter_mut()
        .find(|item| item.entry_key == entry_key)
    {
        existing.deleted = true;
        write_identity_registry(root, &registry)?;
    }
    Ok(())
}

pub(crate) fn wiki_v2_mark_template_deleted(root: &Path, template_id: &str) -> Result<(), String> {
    if !identity_path(root).exists() {
        return Ok(());
    }
    let mut registry = read_identity_registry(root)?;
    let mut changed = false;
    for identity in &mut registry.identities {
        if identity.template_id == template_id && !identity.deleted {
            identity.deleted = true;
            changed = true;
        }
    }
    if changed {
        write_identity_registry(root, &registry)?;
    }
    Ok(())
}

fn export_wiki_v2_blocking(
    library_dir: &str,
    export_dir: &str,
    task_id: &str,
    request: WikiV2ExportRequest,
    progress: ProgressReporter<'_>,
) -> Result<WikiV2ExportResult, String> {
    let export_id = Uuid::new_v4().hyphenated().to_string();
    let log_path = wiki_v2_log_path(&export_id)?;
    let result = export_wiki_v2_inner(
        library_dir,
        export_dir,
        task_id,
        request,
        &export_id,
        &log_path,
        progress,
    );
    if let Err(error) = &result {
        let stage_root = PathBuf::from(export_dir).join(format!(".apwiki-v2-stage-{export_id}"));
        if stage_root.exists() {
            let _ = fs::remove_dir_all(stage_root);
        }
        let log = serde_json::json!({
            "schemaVersion": 1,
            "exportId": export_id,
            "failedAtUtc": utc_now(),
            "error": error,
        });
        let _ = write_json_with_lf(&log_path, &log);
        report_progress(progress, "Export failed", 0, 1, error, false, true);
    }
    result
}

fn export_wiki_v2_inner(
    library_dir: &str,
    export_dir: &str,
    task_id: &str,
    request: WikiV2ExportRequest,
    export_id: &str,
    log_path: &Path,
    progress: ProgressReporter<'_>,
) -> Result<WikiV2ExportResult, String> {
    let mut category_report = validate_export_request(&request)?;
    let library_root = ensure_library(library_dir)?
        .canonicalize()
        .map_err(|error| format!("Failed to resolve Wiki library: {error}"))?;
    let registry = read_identity_registry(&library_root)?;
    validate_identity_registry(&registry)?;
    let identity_by_key = registry
        .identities
        .iter()
        .filter(|item| !item.deleted)
        .map(|item| (item.entry_key.as_str(), item))
        .collect::<HashMap<_, _>>();
    for locale in &request.locales {
        for article in &locale.articles {
            if !identity_by_key.contains_key(article.entry_key.as_str()) {
                return Err(format!(
                    "Missing active identity for `{}`.",
                    article.entry_key
                ));
            }
        }
    }

    let export_root = PathBuf::from(export_dir);
    fs::create_dir_all(&export_root)
        .map_err(|error| format!("Failed to create export parent {:?}: {error}", export_root))?;
    let export_root = export_root
        .canonicalize()
        .map_err(|error| format!("Failed to resolve export parent: {error}"))?;
    category_report.changed_article_categories =
        previous_category_changes(&export_root, &request, &identity_by_key)?;
    let stage_root = export_root.join(format!(".apwiki-v2-stage-{export_id}"));
    if stage_root.exists() {
        fs::remove_dir_all(&stage_root)
            .map_err(|error| format!("Failed to clear old staging directory: {error}"))?;
    }
    fs::create_dir_all(&stage_root)
        .map_err(|error| format!("Failed to create staging directory: {error}"))?;

    let total_articles = request
        .locales
        .iter()
        .map(|locale| locale.articles.len())
        .sum::<usize>();
    let mut completed = 0usize;
    let mut asset_count = 0usize;
    let mut warnings = Vec::new();
    warnings.push(format!(
        "Categories: level 1 = {}, level 2 = {}, level 3 = {}.",
        category_report.level1, category_report.level2, category_report.level3
    ));
    let exported_at = utc_now();
    for locale in &request.locales {
        ensure_not_cancelled(task_id)?;
        let locale_root = stage_root.join(format!("WikiExport-{}", locale.locale));
        let content_root = locale_root.join("content");
        let assets_root = content_root.join("assets");
        fs::create_dir_all(&assets_root)
            .map_err(|error| format!("Failed to create locale staging directory: {error}"))?;
        let category_ids = locale
            .categories
            .iter()
            .map(|item| item.id.as_str())
            .collect::<HashSet<_>>();
        let mut manifest_articles = Vec::with_capacity(locale.articles.len());
        let mut manifest_assets = HashMap::<String, WikiV2ManifestAsset>::new();
        for article in &locale.articles {
            ensure_not_cancelled(task_id)?;
            let identity = identity_by_key[article.entry_key.as_str()];
            if !category_ids.contains(article.category_id.as_str()) {
                return Err(format!(
                    "Article `{}` references a missing category.",
                    article.entry_key
                ));
            }
            let mut markdown = article.markdown.replace("\r\n", "\n").replace('\r', "\n");
            for asset in &article.assets {
                let source = resolve_v2_asset(&library_root, article, asset)?;
                let bytes = fs::read(&source)
                    .map_err(|error| format!("Failed to read asset {:?}: {error}", source))?;
                let sha256 = sha256_bytes(&bytes);
                let extension = source
                    .extension()
                    .and_then(|value| value.to_str())
                    .map(|value| value.to_ascii_lowercase())
                    .ok_or_else(|| format!("Asset has no extension: {:?}", source))?;
                let media_type = image_mime_type(&source)?.to_string();
                let manifest_asset =
                    manifest_assets
                        .entry(sha256.clone())
                        .or_insert_with(|| WikiV2ManifestAsset {
                            id: format!("sha256:{sha256}"),
                            path: format!("content/assets/{sha256}.{extension}"),
                            media_type: media_type.clone(),
                            sha256: sha256.clone(),
                        });
                if manifest_asset.media_type != media_type {
                    return Err(format!(
                        "Identical asset bytes use conflicting media types: {:?}",
                        source
                    ));
                }
                let destination = locale_root.join(&manifest_asset.path);
                if !destination.exists() {
                    fs::write(&destination, &bytes).map_err(|error| {
                        format!("Failed to write asset {:?}: {error}", destination)
                    })?;
                }
                let markdown_asset_path = manifest_asset
                    .path
                    .strip_prefix("content/")
                    .unwrap_or(&manifest_asset.path)
                    .to_string();
                markdown = markdown.replace(&asset.token, &markdown_asset_path);
            }
            if markdown.contains("__APWIKI_V2_ASSET_") {
                return Err(format!(
                    "Article `{}` has unresolved asset placeholders.",
                    article.entry_key
                ));
            }
            if markdown.contains("wiki://asset/") {
                return Err(format!(
                    "Article `{}` contains wiki://asset/.",
                    article.entry_key
                ));
            }
            let bytes = markdown.into_bytes();
            let content_sha256 = sha256_bytes(&bytes);
            let markdown_path = format!("content/{}.md", identity.article_id);
            fs::write(locale_root.join(&markdown_path), &bytes)
                .map_err(|error| format!("Failed to write Markdown: {error}"))?;
            manifest_articles.push(WikiV2ManifestArticle {
                id: identity.article_id.clone(),
                source_key: identity.source_key.clone(),
                kind: article.kind.clone(),
                category_id: article.category_id.clone(),
                title: article.title.clone(),
                aliases: article.aliases.clone(),
                status: article.status.clone(),
                signature: article.signature.clone(),
                sort_order: article.sort_order,
                metadata: article.metadata.clone(),
                markdown_path,
                content_sha256,
            });
            completed += 1;
            report_progress(
                progress,
                "Rendering snapshots",
                completed,
                total_articles.max(1),
                &format!("{} / {}", locale.locale, article.title),
                false,
                false,
            );
        }
        manifest_articles.sort_by(|left, right| {
            left.category_id
                .cmp(&right.category_id)
                .then(left.sort_order.cmp(&right.sort_order))
                .then(left.id.cmp(&right.id))
        });
        let mut assets = manifest_assets.into_values().collect::<Vec<_>>();
        assets.sort_by(|left, right| left.path.cmp(&right.path));
        asset_count += assets.len();
        if locale.omitted_articles > 0 {
            warnings.push(format!(
                "{} omitted {} untranslated articles.",
                locale.locale, locale.omitted_articles
            ));
        }
        let manifest = WikiV2Manifest {
            schema_version: 2,
            export_id: export_id.to_string(),
            exported_at_utc: exported_at.clone(),
            locale: locale.locale.clone(),
            fallback_locale: locale.fallback_locale.clone(),
            generator_version: request.generator_version.clone(),
            categories: locale.categories.clone(),
            articles: manifest_articles,
            assets,
        };
        let manifest_path = locale_root.join("_wiki-manifest.json");
        write_json_with_lf(&manifest_path, &manifest)?;
        validate_written_manifest(&locale_root, &manifest)?;
    }
    ensure_not_cancelled(task_id)?;
    report_progress(
        progress,
        "Publishing snapshots",
        0,
        1,
        "Replacing previous snapshots",
        false,
        false,
    );
    replace_locale_directories(&export_root, &stage_root, export_id, &request.locales)?;
    let result = WikiV2ExportResult {
        export_id: export_id.to_string(),
        export_root: export_root.to_string_lossy().to_string(),
        locale_count: request.locales.len(),
        article_count: total_articles,
        asset_count,
        omitted_article_count: request
            .locales
            .iter()
            .map(|item| item.omitted_articles)
            .sum(),
        category_report,
        warnings,
        log_path: log_path.to_string_lossy().to_string(),
    };
    write_json_with_lf(log_path, &result)?;
    report_progress(
        progress,
        "Export complete",
        1,
        1,
        "All locale snapshots were published",
        true,
        false,
    );
    Ok(result)
}

fn validate_export_request(request: &WikiV2ExportRequest) -> Result<WikiV2CategoryReport, String> {
    if request.generator_version.trim().is_empty() {
        return Err("generatorVersion is required.".to_string());
    }
    let locales = request
        .locales
        .iter()
        .map(|item| item.locale.as_str())
        .collect::<HashSet<_>>();
    let required = REQUIRED_LOCALES.into_iter().collect::<HashSet<_>>();
    if locales != required || request.locales.len() != REQUIRED_LOCALES.len() {
        return Err(
            "A V2 export must contain each of the ten supported locales exactly once.".to_string(),
        );
    }
    let mut shared = HashMap::<&str, (&str, &str, &str, i64, &WikiV2Metadata)>::new();
    let mut shared_categories = None::<Vec<(String, String, i64)>>;
    let mut category_levels = None::<[usize; 3]>;
    for locale in &request.locales {
        if locale.fallback_locale != "zh-CN" {
            return Err(format!("{} has an invalid fallbackLocale.", locale.locale));
        }
        let mut category_ids = HashSet::new();
        for category in &locale.categories {
            if !validate_manifest_id(&category.id) || !category_ids.insert(category.id.as_str()) {
                return Err(format!(
                    "{} has an invalid or duplicate category id.",
                    locale.locale
                ));
            }
            if !category.parent_id.is_empty() && !validate_manifest_id(&category.parent_id) {
                return Err(format!(
                    "{} has an invalid category parentId.",
                    locale.locale
                ));
            }
            if category.name.trim().is_empty() {
                return Err(format!("{} has an empty category name.", locale.locale));
            }
        }
        let topology = locale
            .categories
            .iter()
            .map(|category| {
                (
                    category.id.clone(),
                    category.parent_id.clone(),
                    category.order,
                )
            })
            .collect::<Vec<_>>();
        let mut sorted_topology = topology;
        sorted_topology.sort();
        if let Some(expected) = &shared_categories {
            if expected != &sorted_topology {
                return Err(format!(
                    "{} category topology differs from the other locales.",
                    locale.locale
                ));
            }
        } else {
            shared_categories = Some(sorted_topology);
        }
        let levels = validate_category_tree(locale)?;
        if let Some(expected) = category_levels {
            if expected != levels {
                return Err(format!(
                    "{} category level counts differ from the other locales.",
                    locale.locale
                ));
            }
        } else {
            category_levels = Some(levels);
        }
        for article in &locale.articles {
            if !category_ids.contains(article.category_id.as_str()) {
                return Err(format!(
                    "Article `{}` references missing category `{}`.",
                    article.entry_key, article.category_id
                ));
            }
            if !SUPPORTED_KINDS.contains(&article.kind.as_str()) {
                return Err(format!("Unsupported kind: {}", article.kind));
            }
            if !["published", "maintenance", "deprecated"].contains(&article.status.as_str()) {
                return Err(format!("Unsupported status: {}", article.status));
            }
            if !["none", "server", "client", "shared"]
                .contains(&article.metadata.execution_scope.as_str())
            {
                return Err(format!(
                    "Unsupported executionScope: {}",
                    article.metadata.execution_scope
                ));
            }
            let current = (
                article.kind.as_str(),
                article.category_id.as_str(),
                article.status.as_str(),
                article.sort_order,
                &article.metadata,
            );
            if let Some(previous) = shared.get(article.entry_key.as_str()) {
                if previous != &current {
                    return Err(format!(
                        "Shared metadata differs across locales for `{}`.",
                        article.entry_key
                    ));
                }
            } else {
                shared.insert(article.entry_key.as_str(), current);
            }
        }
    }
    let [level1, level2, level3] = category_levels.unwrap_or([0, 0, 0]);
    Ok(WikiV2CategoryReport {
        level1,
        level2,
        level3,
        orphan_categories: 0,
        cyclic_categories: 0,
        over_depth_categories: 0,
        missing_article_categories: 0,
        changed_article_categories: Vec::new(),
        article_id_changes: 0,
        source_key_changes: 0,
    })
}

fn validate_category_tree(locale: &WikiV2LocaleDraft) -> Result<[usize; 3], String> {
    let parents = locale
        .categories
        .iter()
        .map(|category| (category.id.clone(), category.parent_id.clone()))
        .collect::<HashMap<_, _>>();
    let roots = parents
        .iter()
        .filter_map(|(id, parent_id)| parent_id.is_empty().then_some(id.as_str()))
        .collect::<HashSet<_>>();
    let expected_roots = SUPPORTED_KINDS.into_iter().collect::<HashSet<_>>();
    if roots != expected_roots {
        return Err(format!(
            "{} must contain exactly the six stable root categories.",
            locale.locale
        ));
    }
    for (id, parent_id) in &parents {
        if !parent_id.is_empty() && !parents.contains_key(parent_id) {
            return Err(format!(
                "{} category `{id}` has missing parent `{parent_id}`.",
                locale.locale
            ));
        }
    }
    let mut memo = HashMap::<String, usize>::new();
    let mut counts = [0usize; 3];
    for id in parents.keys() {
        let depth = category_depth(id, &parents, &mut memo, &mut HashSet::new())?;
        if !(1..=3).contains(&depth) {
            return Err(format!(
                "{} category `{id}` exceeds the supported depth of 3.",
                locale.locale
            ));
        }
        counts[depth - 1] += 1;
    }
    if counts[1] == 0 {
        return Err(format!(
            "{} flattened its category tree to root categories only.",
            locale.locale
        ));
    }
    Ok(counts)
}

fn category_depth(
    id: &str,
    parents: &HashMap<String, String>,
    memo: &mut HashMap<String, usize>,
    visiting: &mut HashSet<String>,
) -> Result<usize, String> {
    if let Some(depth) = memo.get(id) {
        return Ok(*depth);
    }
    if !visiting.insert(id.to_string()) {
        return Err(format!("Category cycle detected at `{id}`."));
    }
    let parent_id = parents
        .get(id)
        .ok_or_else(|| format!("Category `{id}` is missing."))?;
    let depth = if parent_id.is_empty() {
        1
    } else {
        1 + category_depth(parent_id, parents, memo, visiting)?
    };
    visiting.remove(id);
    memo.insert(id.to_string(), depth);
    Ok(depth)
}

fn previous_category_changes(
    export_root: &Path,
    request: &WikiV2ExportRequest,
    identity_by_key: &HashMap<&str, &WikiV2IdentityRecord>,
) -> Result<Vec<String>, String> {
    let manifest_path = export_root
        .join("WikiExport-zh-CN")
        .join("_wiki-manifest.json");
    if !manifest_path.exists() {
        return Ok(Vec::new());
    }
    let previous: WikiV2Manifest = read_json(&manifest_path)?;
    let previous_by_id = previous
        .articles
        .iter()
        .map(|article| (article.id.as_str(), article))
        .collect::<HashMap<_, _>>();
    let chinese = request
        .locales
        .iter()
        .find(|locale| locale.locale == "zh-CN")
        .ok_or_else(|| "The zh-CN snapshot is missing.".to_string())?;
    let mut changes = Vec::new();
    for article in &chinese.articles {
        let identity = identity_by_key
            .get(article.entry_key.as_str())
            .ok_or_else(|| format!("Missing active identity for `{}`.", article.entry_key))?;
        let Some(old) = previous_by_id.get(identity.article_id.as_str()) else {
            continue;
        };
        if old.source_key != identity.source_key {
            return Err(format!(
                "Article `{}` changed sourceKey across snapshots.",
                identity.article_id
            ));
        }
        if old.category_id != article.category_id {
            changes.push(format!(
                "{}: {} -> {}",
                identity.article_id, old.category_id, article.category_id
            ));
        }
    }
    changes.sort();
    Ok(changes)
}

fn validate_written_manifest(root: &Path, manifest: &WikiV2Manifest) -> Result<(), String> {
    for article in &manifest.articles {
        validate_article_uuid(&article.id)?;
        let path = root.join(&article.markdown_path);
        if !path.starts_with(root)
            || path.extension().and_then(|value| value.to_str()) != Some("md")
        {
            return Err(format!("Invalid markdownPath: {}", article.markdown_path));
        }
        let bytes =
            fs::read(&path).map_err(|error| format!("Missing Markdown {:?}: {error}", path))?;
        if sha256_bytes(&bytes) != article.content_sha256 {
            return Err(format!("contentSha256 mismatch: {}", article.markdown_path));
        }
        std::str::from_utf8(&bytes)
            .map_err(|_| format!("Markdown is not UTF-8: {}", article.markdown_path))?;
    }
    for asset in &manifest.assets {
        let path = root.join(&asset.path);
        if !path.starts_with(root) {
            return Err(format!("Invalid asset path: {}", asset.path));
        }
        let bytes =
            fs::read(&path).map_err(|error| format!("Missing asset {:?}: {error}", path))?;
        if sha256_bytes(&bytes) != asset.sha256 {
            return Err(format!("Asset SHA mismatch: {}", asset.path));
        }
    }
    Ok(())
}

fn resolve_v2_asset(
    library_root: &Path,
    article: &WikiV2ArticleDraft,
    asset: &WikiV2AssetDraft,
) -> Result<PathBuf, String> {
    let (template_id, entry_id) = article
        .entry_key
        .split_once('\0')
        .ok_or_else(|| format!("Invalid entryKey: {}", article.entry_key))?;
    validate_id(template_id)?;
    validate_id(entry_id)?;
    let normalized = asset.source_path.replace('\\', "/");
    let expected_prefix = format!("entries/{template_id}/{entry_id}/assets/");
    if !normalized.starts_with(&expected_prefix) || normalized.split('/').any(|part| part == "..") {
        return Err(format!("Asset is outside its entry: {}", asset.source_path));
    }
    let source = library_root.join(&normalized);
    let source = source
        .canonicalize()
        .map_err(|error| format!("Asset was not found {:?}: {error}", source))?;
    let entry_root = library_root
        .join("entries")
        .join(template_id)
        .join(entry_id)
        .canonicalize()
        .map_err(|error| format!("Entry asset root was not found: {error}"))?;
    if !source.starts_with(&entry_root) || !source.is_file() {
        return Err(format!("Asset escaped its entry: {}", asset.source_path));
    }
    image_mime_type(&source)?;
    Ok(source)
}

fn replace_locale_directories(
    export_root: &Path,
    stage_root: &Path,
    export_id: &str,
    locales: &[WikiV2LocaleDraft],
) -> Result<(), String> {
    let backup_root = export_root.join(format!(".apwiki-v2-backup-{export_id}"));
    fs::create_dir_all(&backup_root)
        .map_err(|error| format!("Failed to create export rollback directory: {error}"))?;
    let mut backed_up = Vec::new();
    for locale in locales {
        let name = format!("WikiExport-{}", locale.locale);
        let destination = export_root.join(&name);
        if destination.exists() {
            let backup = backup_root.join(&name);
            if let Err(error) = fs::rename(&destination, &backup) {
                for backup_name in &backed_up {
                    let _ =
                        fs::rename(backup_root.join(backup_name), export_root.join(backup_name));
                }
                let _ = fs::remove_dir_all(&backup_root);
                let _ = fs::remove_dir_all(stage_root);
                return Err(format!(
                    "Failed to stage previous snapshot `{name}`: {error}"
                ));
            }
            backed_up.push(name);
        }
    }
    let mut published = Vec::new();
    for locale in locales {
        let name = format!("WikiExport-{}", locale.locale);
        let source = stage_root.join(&name);
        let destination = export_root.join(&name);
        if let Err(error) = fs::rename(&source, &destination) {
            for published_name in &published {
                let _ = fs::remove_dir_all(export_root.join(published_name));
            }
            for backup_name in &backed_up {
                let _ = fs::rename(backup_root.join(backup_name), export_root.join(backup_name));
            }
            let _ = fs::remove_dir_all(stage_root);
            let _ = fs::remove_dir_all(&backup_root);
            return Err(format!("Failed to publish snapshot `{name}`: {error}"));
        }
        published.push(name);
    }
    fs::remove_dir_all(&backup_root).map_err(|error| {
        format!("Published snapshots but failed to remove rollback data: {error}")
    })?;
    if stage_root.exists() {
        fs::remove_dir_all(stage_root)
            .map_err(|error| format!("Failed to remove export staging directory: {error}"))?;
    }
    Ok(())
}

fn seed_rows(value: &Value) -> Result<Vec<SeedRow>, String> {
    if let Some(array) = value.as_array() {
        return array.iter().map(seed_row).collect();
    }
    let object = value
        .as_object()
        .ok_or_else(|| "WikiIdSeed.json must contain an object or array.".to_string())?;
    for key in ["entries", "articles", "items", "mappings"] {
        if let Some(array) = object.get(key).and_then(Value::as_array) {
            return array.iter().map(seed_row).collect();
        }
    }
    if object.values().all(Value::is_string) {
        return object
            .iter()
            .map(|(path, id)| {
                Ok(SeedRow {
                    relative_path: path.clone(),
                    article_id: id.as_str().unwrap_or_default().to_string(),
                    source_key: String::new(),
                    kind: String::new(),
                    category_id: String::new(),
                    title: String::new(),
                    signature: String::new(),
                    content_sha256: String::new(),
                })
            })
            .collect();
    }
    Err("WikiIdSeed.json does not expose entries/articles/items/mappings.".to_string())
}

fn seed_row(value: &Value) -> Result<SeedRow, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "Each Seed row must be an object.".to_string())?;
    let relative_path = ["relativePath", "path", "legacyPath"]
        .into_iter()
        .find_map(|key| object.get(key).and_then(Value::as_str))
        .ok_or_else(|| "Seed row is missing relativePath.".to_string())?;
    let article_id = ["articleId", "id", "uuid"]
        .into_iter()
        .find_map(|key| object.get(key).and_then(Value::as_str))
        .ok_or_else(|| format!("Seed row `{relative_path}` is missing articleId."))?;
    Ok(SeedRow {
        relative_path: relative_path.to_string(),
        article_id: article_id.to_string(),
        source_key: object
            .get("sourceKey")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        kind: object
            .get("kind")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        category_id: object
            .get("categoryId")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        title: object
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        signature: object
            .get("signature")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        content_sha256: object
            .get("contentSha256")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
    })
}

fn migration_descriptor_key(kind: &str, category_id: &str, signature: &str) -> Option<String> {
    let kind = kind.trim();
    let category_id = category_id.trim();
    let signature = signature.trim();
    if kind.is_empty() || category_id.is_empty() || signature.is_empty() {
        return None;
    }
    Some(format!("{kind}\0{category_id}\0{signature}"))
}

fn validate_migration_entries(entries: &[WikiV2MigrationEntry]) -> Result<(), String> {
    let mut keys = HashSet::new();
    for entry in entries {
        validate_id(&entry.template_id)?;
        validate_id(&entry.entry_id)?;
        if entry.entry_key != format!("{}\0{}", entry.template_id, entry.entry_id) {
            return Err(format!("Invalid migration entryKey: {}", entry.entry_key));
        }
        if !keys.insert(entry.entry_key.as_str()) {
            return Err(format!("Duplicate migration entryKey: {}", entry.entry_key));
        }
        if entry.legacy_paths.is_empty() {
            return Err(format!(
                "Migration entry `{}` has no legacy paths.",
                entry.entry_key
            ));
        }
    }
    Ok(())
}

fn identity_record(
    entry: &WikiV2MigrationEntry,
    article_id: String,
    source_key: String,
    original_path: String,
) -> WikiV2IdentityRecord {
    WikiV2IdentityRecord {
        entry_key: entry.entry_key.clone(),
        template_id: entry.template_id.clone(),
        entry_id: entry.entry_id.clone(),
        article_id,
        source_key,
        created_at_utc: if entry.created_at.trim().is_empty() {
            utc_now()
        } else {
            entry.created_at.clone()
        },
        original_path,
        deleted: false,
    }
}

fn validate_identity_registry(registry: &WikiV2IdentityRegistry) -> Result<(), String> {
    if registry.schema_version != 1 || registry.bootstrap_completed_at_utc.trim().is_empty() {
        return Err("Wiki V2 identity registry is incomplete.".to_string());
    }
    let mut keys = HashSet::new();
    let mut ids = HashSet::new();
    let mut source_keys = HashSet::new();
    for identity in &registry.identities {
        validate_article_uuid(&identity.article_id)?;
        if identity.source_key.trim().is_empty() {
            return Err(format!(
                "Identity `{}` has an empty sourceKey.",
                identity.entry_key
            ));
        }
        if !keys.insert(identity.entry_key.as_str())
            || !ids.insert(identity.article_id.as_str())
            || !source_keys.insert(identity.source_key.as_str())
        {
            return Err(
                "Identity registry contains duplicate keys, UUIDs, or sourceKeys.".to_string(),
            );
        }
    }
    Ok(())
}

fn validate_article_uuid(value: &str) -> Result<(), String> {
    let uuid = Uuid::parse_str(value).map_err(|_| format!("Invalid article UUID: {value}"))?;
    if uuid.get_version() != Some(Version::Random) || uuid.hyphenated().to_string() != value {
        return Err(format!("Article UUID must be lowercase UUID v4: {value}"));
    }
    Ok(())
}

fn normalize_relative_path(value: &str) -> Result<String, String> {
    let normalized = value
        .trim()
        .replace('\\', "/")
        .trim_start_matches("./")
        .to_string();
    if normalized.is_empty()
        || normalized.starts_with('/')
        || normalized.contains(':')
        || normalized
            .split('/')
            .any(|part| part.is_empty() || part == "." || part == "..")
    {
        return Err(format!("Invalid relative Seed path: {value}"));
    }
    Ok(normalized)
}

fn identity_path(root: &Path) -> PathBuf {
    root.join("exporter-v2").join("identities.json")
}

fn read_identity_registry(root: &Path) -> Result<WikiV2IdentityRegistry, String> {
    let path = identity_path(root);
    if !path.exists() {
        return Err(format!(
            "Wiki Exporter V2 identity migration is required: {:?}",
            path
        ));
    }
    read_json(&path)
}

fn write_identity_registry(root: &Path, registry: &WikiV2IdentityRegistry) -> Result<(), String> {
    validate_identity_registry(registry)?;
    let path = identity_path(root);
    let parent = path
        .parent()
        .ok_or_else(|| "Identity path has no parent.".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Failed to create identity directory: {error}"))?;
    let temporary = parent.join("identities.json.tmp");
    let backup = parent.join("identities.json.bak");
    if temporary.exists() {
        fs::remove_file(&temporary).map_err(|error| error.to_string())?;
    }
    if backup.exists() {
        fs::remove_file(&backup).map_err(|error| error.to_string())?;
    }
    write_json_synced(&temporary, registry)?;
    if path.exists() {
        fs::rename(&path, &backup)
            .map_err(|error| format!("Failed to stage previous identity registry: {error}"))?;
    }
    if let Err(error) = fs::rename(&temporary, &path) {
        if backup.exists() {
            let _ = fs::rename(&backup, &path);
        }
        return Err(format!("Failed to publish identity registry: {error}"));
    }
    if backup.exists() {
        fs::remove_file(&backup)
            .map_err(|error| format!("Failed to remove identity backup: {error}"))?;
    }
    Ok(())
}

fn wiki_v2_log_path(export_id: &str) -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|error| format!("Failed to locate app: {error}"))?;
    let root = exe
        .parent()
        .ok_or_else(|| "Failed to locate app directory.".to_string())?
        .join("WikiExporterV2.logs");
    fs::create_dir_all(&root)
        .map_err(|error| format!("Failed to create exporter log directory: {error}"))?;
    Ok(root.join(format!("{export_id}.json")))
}

fn write_json_with_lf<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
    }
    let mut text = serde_json::to_string_pretty(value)
        .map_err(|error| format!("Failed to serialize V2 JSON: {error}"))?;
    text.push('\n');
    fs::write(path, text.as_bytes()).map_err(|error| format!("Failed to write {:?}: {error}", path))
}

fn validate_manifest_id(value: &str) -> bool {
    !value.is_empty()
        && value
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_')
}

fn sha256_bytes(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn utc_now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn cancelled_tasks() -> &'static Mutex<HashSet<String>> {
    WIKI_V2_CANCELLED_TASKS.get_or_init(|| Mutex::new(HashSet::new()))
}

fn clear_cancelled(task_id: &str) {
    if let Ok(mut tasks) = cancelled_tasks().lock() {
        tasks.remove(task_id);
    }
}

fn ensure_not_cancelled(task_id: &str) -> Result<(), String> {
    let cancelled = cancelled_tasks()
        .lock()
        .map_err(|_| "Failed to lock Wiki exporter cancellation state.".to_string())?
        .contains(task_id);
    if cancelled {
        Err("Wiki Exporter V2 was cancelled before publication.".to_string())
    } else {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_category_tree() -> Vec<WikiV2Category> {
        let mut categories = SUPPORTED_KINDS
            .iter()
            .enumerate()
            .map(|(index, id)| WikiV2Category {
                id: (*id).to_string(),
                parent_id: String::new(),
                name: (*id).to_string(),
                order: ((index + 1) * 10) as i64,
            })
            .collect::<Vec<_>>();
        categories.push(WikiV2Category {
            id: "code-block-ungrouped".to_string(),
            parent_id: "code-block".to_string(),
            name: "Ungrouped".to_string(),
            order: 1_000_000,
        });
        categories
    }

    fn empty_export_request(categories: Vec<WikiV2Category>) -> WikiV2ExportRequest {
        WikiV2ExportRequest {
            generator_version: "2.0.0".to_string(),
            locales: REQUIRED_LOCALES
                .iter()
                .map(|locale| WikiV2LocaleDraft {
                    locale: (*locale).to_string(),
                    fallback_locale: "zh-CN".to_string(),
                    categories: categories.clone(),
                    articles: Vec::new(),
                    omitted_articles: 0,
                })
                .collect(),
        }
    }

    #[test]
    fn seed_migration_requires_unique_matches_and_uuid_v4() {
        let value = serde_json::json!({"entries": [{
            "relativePath": "Code/HSV/HSV.md",
            "articleId": "f1de36f4-c9c0-4551-abfa-0cb5f507c8d8"
        }]});
        let rows = seed_rows(&value).expect("seed should parse");
        assert_eq!(rows.len(), 1);
        validate_article_uuid(&rows[0].article_id).expect("uuid should be valid");
        assert!(validate_article_uuid("F1DE36F4-C9C0-4551-ABFA-0CB5F507C8D8").is_err());
    }

    #[test]
    fn migration_entry_accepts_missing_legacy_created_at() {
        let entry: WikiV2MigrationEntry = serde_json::from_value(serde_json::json!({
            "entryKey": "apc-function\0entry-a",
            "templateId": "apc-function",
            "entryId": "entry-a",
            "legacyPaths": ["Code/A.md"]
        }))
        .expect("legacy migration rows may omit createdAt");
        assert!(entry.created_at.is_empty());
    }

    #[test]
    fn relative_paths_reject_escape_and_drive_paths() {
        assert_eq!(
            normalize_relative_path("Code\\HSV.md").unwrap(),
            "Code/HSV.md"
        );
        assert!(normalize_relative_path("../HSV.md").is_err());
        assert!(normalize_relative_path("C:/HSV.md").is_err());
    }

    #[test]
    fn seed_conflicts_leave_identity_registry_unwritten() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-v2-seed-conflict-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let entries = vec![
            WikiV2MigrationEntry {
                entry_key: "apc-function\0entry-a".to_string(),
                template_id: "apc-function".to_string(),
                entry_id: "entry-a".to_string(),
                created_at: String::new(),
                legacy_paths: vec!["Code/A.md".to_string()],
                ..Default::default()
            },
            WikiV2MigrationEntry {
                entry_key: "apc-function\0entry-b".to_string(),
                template_id: "apc-function".to_string(),
                entry_id: "entry-b".to_string(),
                created_at: String::new(),
                legacy_paths: vec!["Code/B.md".to_string()],
                ..Default::default()
            },
        ];
        let duplicate_uuid = serde_json::json!({"entries": [
            {"relativePath": "Code/A.md", "articleId": "f1de36f4-c9c0-4551-abfa-0cb5f507c8d8"},
            {"relativePath": "Code/B.md", "articleId": "f1de36f4-c9c0-4551-abfa-0cb5f507c8d8"}
        ]});
        assert!(migrate_wiki_v2_identity(
            root.to_string_lossy().to_string(),
            duplicate_uuid.to_string(),
            entries.clone(),
        )
        .is_err());
        assert!(!identity_path(&root).exists());

        let case_conflict = serde_json::json!({"entries": [
            {"relativePath": "Code/A.md", "articleId": "f1de36f4-c9c0-4551-abfa-0cb5f507c8d8"},
            {"relativePath": "code/a.md", "articleId": "c4ea7dbe-28ce-4936-8fe1-c812b778fb38"}
        ]});
        assert!(migrate_wiki_v2_identity(
            root.to_string_lossy().to_string(),
            case_conflict.to_string(),
            entries,
        )
        .is_err());
        assert!(!identity_path(&root).exists());
        if root.exists() {
            fs::remove_dir_all(root).unwrap();
        }
    }

    #[test]
    fn enhanced_seed_signature_disambiguates_duplicate_titles() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-v2-signature-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let common_path = "可视化编程-代码块/三维向量乘法计算/三维向量乘法计算.md";
        let entries = vec![
            WikiV2MigrationEntry {
                entry_key: "apc-function\0vector-float".to_string(),
                template_id: "apc-function".to_string(),
                entry_id: "vector-float".to_string(),
                kind: "code-block".to_string(),
                category_id: "code-block".to_string(),
                signature: "(三维向量 Vector, 数字 Float) -> 三维向量".to_string(),
                legacy_paths: vec![common_path.to_string()],
                ..Default::default()
            },
            WikiV2MigrationEntry {
                entry_key: "apc-function\0vector-vector".to_string(),
                template_id: "apc-function".to_string(),
                entry_id: "vector-vector".to_string(),
                kind: "code-block".to_string(),
                category_id: "code-block".to_string(),
                signature: "(三维向量 Left, 三维向量 Right) -> 三维向量".to_string(),
                legacy_paths: vec![common_path.to_string()],
                ..Default::default()
            },
        ];
        let seed = serde_json::json!({"schemaVersion": 2, "entries": [
            {
                "relativePath": common_path,
                "articleId": "3e45d1fe-4bd5-4818-bc5c-3ca20d672367",
                "sourceKey": format!("bootstrap:{common_path}"),
                "kind": "code-block",
                "categoryId": "code-block",
                "title": "三维向量乘法计算",
                "signature": "(三维向量 Vector, 数字 Float) -> 三维向量",
                "contentSha256": "cfd01ac7d7ab661a15a23519cfaba629db0005c8862aea3a8b8f9d254d8d1f46"
            },
            {
                "relativePath": "可视化编程-代码块/三维向量乘法计算 (2)/三维向量乘法计算 (2).md",
                "articleId": "65345257-4801-42e9-b881-e63aee9dd094",
                "sourceKey": "bootstrap:可视化编程-代码块/三维向量乘法计算 (2)/三维向量乘法计算 (2).md",
                "kind": "code-block",
                "categoryId": "code-block",
                "title": "三维向量乘法计算",
                "signature": "(三维向量 Left, 三维向量 Right) -> 三维向量",
                "contentSha256": "1d5c066466b0b2a18ea1fdfbe4c14237603cc90e49cc32fd036496ac9324f29f"
            }
        ]});
        migrate_wiki_v2_identity(
            root.to_string_lossy().to_string(),
            format!("\u{feff}{seed}"),
            entries,
        )
        .expect("enhanced Seed should disambiguate duplicate titles");
        let registry = read_identity_registry(&root).unwrap();
        assert_eq!(
            registry
                .identities
                .iter()
                .find(|identity| identity.entry_id == "vector-float")
                .unwrap()
                .article_id,
            "3e45d1fe-4bd5-4818-bc5c-3ca20d672367"
        );
        assert_eq!(
            registry
                .identities
                .iter()
                .find(|identity| identity.entry_id == "vector-vector")
                .unwrap()
                .article_id,
            "65345257-4801-42e9-b881-e63aee9dd094"
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn saving_one_entry_preserves_other_identities_and_delete_leaves_tombstones() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-v2-identities-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let entries = vec![
            WikiV2MigrationEntry {
                entry_key: "apc-function\0entry-a".to_string(),
                template_id: "apc-function".to_string(),
                entry_id: "entry-a".to_string(),
                created_at: "2026-01-01T00:00:00Z".to_string(),
                legacy_paths: vec!["Code/A.md".to_string()],
                ..Default::default()
            },
            WikiV2MigrationEntry {
                entry_key: "apc-function\0entry-b".to_string(),
                template_id: "apc-function".to_string(),
                entry_id: "entry-b".to_string(),
                created_at: "2026-01-02T00:00:00Z".to_string(),
                legacy_paths: vec!["Code/B.md".to_string()],
                ..Default::default()
            },
        ];
        migrate_wiki_v2_identity(
            root.to_string_lossy().to_string(),
            serde_json::json!({"entries": [
                {"relativePath": "Code/A.md", "articleId": "f1de36f4-c9c0-4551-abfa-0cb5f507c8d8"},
                {"relativePath": "Code/B.md", "articleId": "c4ea7dbe-28ce-4936-8fe1-c812b778fb38"}
            ]})
            .to_string(),
            entries,
        )
        .expect("identity migration should succeed");

        let original_registry = read_identity_registry(&root).unwrap();
        let original_a = original_registry
            .identities
            .iter()
            .find(|identity| identity.entry_id == "entry-a")
            .unwrap()
            .article_id
            .clone();

        wiki_v2_ensure_entry_identity(
            &root,
            &serde_json::json!({
                "id": "entry-a",
                "templateId": "apc-function",
                "createdAt": "2026-01-01T00:00:00Z"
            }),
        )
        .expect("saving an entry should preserve its identity");
        wiki_v2_ensure_entry_identity(
            &root,
            &serde_json::json!({
                "id": "entry-copy",
                "templateId": "apc-function",
                "createdAt": "2026-02-01T00:00:00Z"
            }),
        )
        .expect("saving a copy should create a new identity");
        wiki_v2_mark_entry_deleted(&root, "apc-function", "entry-b")
            .expect("deleting an entry should leave a tombstone");
        let registry = read_identity_registry(&root).unwrap();
        let preserved_a = registry
            .identities
            .iter()
            .find(|identity| identity.entry_id == "entry-a")
            .unwrap();
        let copied = registry
            .identities
            .iter()
            .find(|identity| identity.entry_id == "entry-copy")
            .unwrap();
        assert_eq!(preserved_a.article_id, original_a);
        assert_ne!(copied.article_id, original_a);
        assert_eq!(copied.source_key, "planner:entry-copy");
        assert!(
            registry
                .identities
                .iter()
                .find(|identity| identity.entry_id == "entry-b")
                .unwrap()
                .deleted
        );

        wiki_v2_mark_template_deleted(&root, "apc-function")
            .expect("deleting a template should tombstone its identities");
        let registry = read_identity_registry(&root).unwrap();
        assert!(registry.identities.iter().all(|identity| identity.deleted));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn export_request_requires_all_locales_and_shared_metadata() {
        let request = WikiV2ExportRequest {
            generator_version: "2.0.0".to_string(),
            locales: Vec::new(),
        };
        assert!(validate_export_request(&request).is_err());
    }

    #[test]
    fn category_validation_rejects_orphans_cycles_depth_and_locale_drift() {
        let mut orphan = empty_export_request(test_category_tree());
        orphan.locales[0].categories.last_mut().unwrap().parent_id = "missing".to_string();
        assert!(validate_export_request(&orphan).is_err());

        let mut cycle_categories = test_category_tree();
        cycle_categories.extend([
            WikiV2Category {
                id: "cycle-a".to_string(),
                parent_id: "cycle-b".to_string(),
                name: "A".to_string(),
                order: 10,
            },
            WikiV2Category {
                id: "cycle-b".to_string(),
                parent_id: "cycle-a".to_string(),
                name: "B".to_string(),
                order: 10,
            },
        ]);
        assert!(validate_export_request(&empty_export_request(cycle_categories)).is_err());

        let mut deep_categories = test_category_tree();
        deep_categories.extend([
            WikiV2Category {
                id: "level-3".to_string(),
                parent_id: "code-block-ungrouped".to_string(),
                name: "Level 3".to_string(),
                order: 10,
            },
            WikiV2Category {
                id: "level-4".to_string(),
                parent_id: "level-3".to_string(),
                name: "Level 4".to_string(),
                order: 10,
            },
        ]);
        assert!(validate_export_request(&empty_export_request(deep_categories)).is_err());

        let mut drift = empty_export_request(test_category_tree());
        drift.locales[1].categories.last_mut().unwrap().order = 999;
        assert!(validate_export_request(&drift).is_err());
    }

    #[test]
    fn assets_reject_escape_and_missing_files() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-v2-assets-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let entry_root = root.join("entries").join("apc-function").join("entry-a");
        fs::create_dir_all(entry_root.join("assets")).unwrap();
        let article = WikiV2ArticleDraft {
            entry_key: "apc-function\0entry-a".to_string(),
            kind: "code-block".to_string(),
            category_id: "code-block".to_string(),
            title: "A".to_string(),
            aliases: Vec::new(),
            status: "published".to_string(),
            signature: String::new(),
            sort_order: 0,
            metadata: WikiV2Metadata {
                execution_scope: "none".to_string(),
                is_async: false,
                return_types: Vec::new(),
                tags: Vec::new(),
            },
            markdown: String::new(),
            assets: Vec::new(),
        };
        let escaped = WikiV2AssetDraft {
            token: "asset".to_string(),
            source_path: "entries/apc-function/entry-a/assets/../secret.png".to_string(),
        };
        assert!(resolve_v2_asset(&root, &article, &escaped).is_err());
        let missing = WikiV2AssetDraft {
            token: "asset".to_string(),
            source_path: "entries/apc-function/entry-a/assets/missing.png".to_string(),
        };
        assert!(resolve_v2_asset(&root, &article, &missing).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn failed_publish_rolls_back_all_previous_locale_directories() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-v2-rollback-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let export_root = root.join("exports");
        let stage_root = export_root.join("stage");
        fs::create_dir_all(&stage_root).unwrap();
        let locales = REQUIRED_LOCALES
            .iter()
            .map(|locale| WikiV2LocaleDraft {
                locale: (*locale).to_string(),
                fallback_locale: "zh-CN".to_string(),
                categories: Vec::new(),
                articles: Vec::new(),
                omitted_articles: 0,
            })
            .collect::<Vec<_>>();
        for locale in REQUIRED_LOCALES {
            let previous = export_root.join(format!("WikiExport-{locale}"));
            fs::create_dir_all(&previous).unwrap();
            fs::write(previous.join("marker.txt"), "previous").unwrap();
        }
        fs::create_dir_all(stage_root.join("WikiExport-zh-CN")).unwrap();
        fs::write(
            stage_root.join("WikiExport-zh-CN").join("marker.txt"),
            "new",
        )
        .unwrap();

        assert!(
            replace_locale_directories(&export_root, &stage_root, "rollback-test", &locales,)
                .is_err()
        );
        for locale in REQUIRED_LOCALES {
            assert_eq!(
                fs::read_to_string(
                    export_root
                        .join(format!("WikiExport-{locale}"))
                        .join("marker.txt")
                )
                .unwrap(),
                "previous"
            );
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn cancelled_export_does_not_replace_previous_snapshots() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-v2-cancel-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let library = root.join("library");
        let export_root = root.join("exports");
        write_identity_registry(
            &library,
            &WikiV2IdentityRegistry {
                schema_version: 1,
                bootstrap_completed_at_utc: "2026-01-01T00:00:00Z".to_string(),
                identities: Vec::new(),
            },
        )
        .unwrap();
        for locale in REQUIRED_LOCALES {
            let previous = export_root.join(format!("WikiExport-{locale}"));
            fs::create_dir_all(&previous).unwrap();
            fs::write(previous.join("marker.txt"), "previous").unwrap();
        }
        let request = WikiV2ExportRequest {
            generator_version: "2.0.0".to_string(),
            locales: REQUIRED_LOCALES
                .iter()
                .map(|locale| WikiV2LocaleDraft {
                    locale: (*locale).to_string(),
                    fallback_locale: "zh-CN".to_string(),
                    categories: Vec::new(),
                    articles: Vec::new(),
                    omitted_articles: 0,
                })
                .collect(),
        };
        cancelled_tasks()
            .lock()
            .unwrap()
            .insert("cancel-test".to_string());
        let result = export_wiki_v2_inner(
            &library.to_string_lossy(),
            &export_root.to_string_lossy(),
            "cancel-test",
            request,
            "11f726e1-e275-4514-b242-ae0af32fb85c",
            &root.join("cancel-log.json"),
            None,
        );
        clear_cancelled("cancel-test");
        assert!(result.is_err());
        for locale in REQUIRED_LOCALES {
            assert_eq!(
                fs::read_to_string(
                    export_root
                        .join(format!("WikiExport-{locale}"))
                        .join("marker.txt")
                )
                .unwrap(),
                "previous"
            );
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn migrates_identity_and_exports_a_valid_ten_locale_snapshot() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-v2-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let library = root.join("library");
        let export_root = root.join("exports");
        let entry_assets = library
            .join("entries")
            .join("apc-function")
            .join("entry-a")
            .join("assets");
        fs::create_dir_all(&entry_assets).unwrap();
        fs::write(entry_assets.join("icon.png"), b"png-test-bytes").unwrap();
        let entry_key = "apc-function\0entry-a".to_string();
        let status = migrate_wiki_v2_identity(
            library.to_string_lossy().to_string(),
            serde_json::json!({"entries": [{
                "relativePath": "Code/HSV/HSV.md",
                "articleId": "f1de36f4-c9c0-4551-abfa-0cb5f507c8d8"
            }]})
            .to_string(),
            vec![WikiV2MigrationEntry {
                entry_key: entry_key.clone(),
                template_id: "apc-function".to_string(),
                entry_id: "entry-a".to_string(),
                created_at: "2026-01-01T00:00:00Z".to_string(),
                legacy_paths: vec!["Code/HSV/HSV.md".to_string()],
                ..Default::default()
            }],
        )
        .expect("identity migration should succeed");
        assert!(status.ready);

        let locales = REQUIRED_LOCALES
            .iter()
            .map(|locale| WikiV2LocaleDraft {
                locale: (*locale).to_string(),
                fallback_locale: "zh-CN".to_string(),
                categories: test_category_tree(),
                articles: if *locale == "zh-CN" {
                    vec![WikiV2ArticleDraft {
                        entry_key: entry_key.clone(),
                        kind: "code-block".to_string(),
                        category_id: "code-block-ungrouped".to_string(),
                        title: "HSV".to_string(),
                        aliases: vec!["HSVToColor".to_string()],
                        status: "published".to_string(),
                        signature: "(Float h) -> String".to_string(),
                        sort_order: 10,
                        metadata: WikiV2Metadata {
                            execution_scope: "server".to_string(),
                            is_async: false,
                            return_types: vec!["String".to_string()],
                            tags: vec!["Color".to_string()],
                        },
                        markdown: "# HSV\n\n![icon](__APWIKI_V2_ASSET_0000__)\n\n![same](__APWIKI_V2_ASSET_0001__)\n".to_string(),
                        assets: vec![
                            WikiV2AssetDraft {
                                token: "__APWIKI_V2_ASSET_0000__".to_string(),
                                source_path: "entries/apc-function/entry-a/assets/icon.png".to_string(),
                            },
                            WikiV2AssetDraft {
                                token: "__APWIKI_V2_ASSET_0001__".to_string(),
                                source_path: "entries/apc-function/entry-a/assets/icon.png".to_string(),
                            },
                        ],
                    }]
                } else {
                    Vec::new()
                },
                omitted_articles: if *locale == "zh-CN" { 0 } else { 1 },
            })
            .collect();
        let request = WikiV2ExportRequest {
            generator_version: "2.0.0".to_string(),
            locales,
        };
        let second_request = request.clone();
        let log_path = root.join("export-log.json");
        let result = export_wiki_v2_inner(
            &library.to_string_lossy(),
            &export_root.to_string_lossy(),
            "test-task",
            request,
            "73f1b4d7-03b1-43eb-88e6-1d8e90bbf759",
            &log_path,
            None,
        )
        .expect("snapshot export should succeed");
        assert_eq!(result.locale_count, 10);
        let manifest: Value = read_json(
            &export_root
                .join("WikiExport-zh-CN")
                .join("_wiki-manifest.json"),
        )
        .unwrap();
        assert_eq!(manifest["schemaVersion"], 2);
        assert_eq!(manifest["assets"].as_array().unwrap().len(), 1);
        assert_eq!(
            manifest["articles"][0]["id"],
            "f1de36f4-c9c0-4551-abfa-0cb5f507c8d8"
        );
        let markdown_path = manifest["articles"][0]["markdownPath"].as_str().unwrap();
        let markdown =
            fs::read_to_string(export_root.join("WikiExport-zh-CN").join(markdown_path)).unwrap();
        assert!(markdown.contains("assets/"));
        assert!(!markdown.contains("__APWIKI_V2_ASSET_"));
        let typed_manifest: WikiV2Manifest = read_json(
            &export_root
                .join("WikiExport-zh-CN")
                .join("_wiki-manifest.json"),
        )
        .unwrap();
        let markdown_file = export_root.join("WikiExport-zh-CN").join(markdown_path);
        let original_markdown = fs::read(&markdown_file).unwrap();
        fs::write(&markdown_file, b"corrupt").unwrap();
        assert!(
            validate_written_manifest(&export_root.join("WikiExport-zh-CN"), &typed_manifest,)
                .is_err()
        );
        fs::write(&markdown_file, original_markdown).unwrap();
        for locale in REQUIRED_LOCALES {
            assert!(export_root
                .join(format!("WikiExport-{locale}"))
                .join("_wiki-manifest.json")
                .exists());
        }

        let mut first_manifest = manifest;
        export_wiki_v2_inner(
            &library.to_string_lossy(),
            &export_root.to_string_lossy(),
            "second-test-task",
            second_request,
            "13e18ada-20bc-4eca-85e2-f3795e47e4bf",
            &root.join("second-export-log.json"),
            None,
        )
        .expect("a consecutive snapshot export should succeed");
        let mut second_manifest: Value = read_json(
            &export_root
                .join("WikiExport-zh-CN")
                .join("_wiki-manifest.json"),
        )
        .unwrap();
        for value in [&mut first_manifest, &mut second_manifest] {
            let object = value.as_object_mut().unwrap();
            object.remove("exportId");
            object.remove("exportedAtUtc");
        }
        assert_eq!(first_manifest, second_manifest);
        fs::remove_dir_all(root).unwrap();
    }
}
