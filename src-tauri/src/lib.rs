use base64::{engine::general_purpose, Engine as _};
use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Mutex, OnceLock,
    },
    thread,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Window};
use uuid::{Uuid, Version};

mod wiki_exporter_v2;
use wiki_exporter_v2::{
    cancel_wiki_v2_export, export_wiki_v2, inspect_wiki_v2_identity,
    migrate_wiki_v2_identity, wiki_v2_ensure_entry_identity, wiki_v2_mark_entry_deleted,
    wiki_v2_mark_template_deleted,
};

#[derive(Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppSettings {
    library_mode: Option<String>,
    library_dir: Option<String>,
    server_url: Option<String>,
    auth_token: Option<String>,
    current_user: Option<Value>,
    last_sync_version: Option<i64>,
    display_language: Option<String>,
    fallback_language: Option<String>,
    editor_name: Option<String>,
    advanced_filter_presets: Option<Value>,
    advanced_filter_states: Option<Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryState {
    templates: Vec<Value>,
    entries: Vec<Value>,
    navigation_links: Value,
    initialized: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProgressEvent {
    task_id: String,
    task_name: String,
    stage: String,
    current: usize,
    total: usize,
    message: String,
    done: bool,
    failed: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalBackupSnapshot {
    schema_version: u32,
    id: String,
    created_at: u64,
    label: String,
    automatic: bool,
    file_count: usize,
    total_bytes: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalBackupState {
    backup_root: String,
    snapshots: Vec<LocalBackupSnapshot>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalBackupRestoreResult {
    restored_snapshot: LocalBackupSnapshot,
    safety_snapshot: LocalBackupSnapshot,
    cleanup_warning: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalBackupFile {
    path: String,
    size: u64,
    sha256: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalBackupManifest {
    schema_version: u32,
    snapshot_id: String,
    directories: Vec<String>,
    files: Vec<LocalBackupFile>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalBackupRootMarker {
    schema_version: u32,
    library_path: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalBackupRestoreJournal {
    schema_version: u32,
    library_path: String,
    snapshot_id: String,
    safety_snapshot_id: String,
    staging_path: String,
    old_path: String,
    state: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalFile {
    file_name: String,
    mime: String,
    content_base64: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AiProposalAssetImport {
    id: String,
    entry_id: String,
    source_path: String,
    target_path: String,
    sha256: String,
    size: u64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2IdentityRecord {
    entry_key: String,
    template_id: String,
    entry_id: String,
    article_id: String,
    source_key: String,
    created_at_utc: String,
    original_path: String,
    deleted: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2IdentityRegistry {
    schema_version: u32,
    bootstrap_completed_at_utc: String,
    identities: Vec<WikiV2IdentityRecord>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2IdentityStatus {
    ready: bool,
    identity_count: usize,
    active_count: usize,
    bootstrap_completed_at_utc: Option<String>,
    path: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2MigrationEntry {
    entry_key: String,
    template_id: String,
    entry_id: String,
    #[serde(default)]
    created_at: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    category_id: String,
    #[serde(default)]
    signature: String,
    #[serde(default)]
    legacy_markdown: String,
    legacy_paths: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2ExportRequest {
    generator_version: String,
    locales: Vec<WikiV2LocaleDraft>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2LocaleDraft {
    locale: String,
    fallback_locale: String,
    categories: Vec<WikiV2Category>,
    articles: Vec<WikiV2ArticleDraft>,
    omitted_articles: usize,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2Category {
    id: String,
    parent_id: String,
    name: String,
    order: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2ArticleDraft {
    entry_key: String,
    kind: String,
    category_id: String,
    title: String,
    aliases: Vec<String>,
    status: String,
    signature: String,
    sort_order: i64,
    metadata: WikiV2Metadata,
    markdown: String,
    assets: Vec<WikiV2AssetDraft>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct WikiV2Metadata {
    execution_scope: String,
    is_async: bool,
    return_types: Vec<String>,
    tags: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2AssetDraft {
    token: String,
    source_path: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2Manifest {
    schema_version: u32,
    export_id: String,
    exported_at_utc: String,
    locale: String,
    fallback_locale: String,
    generator_version: String,
    categories: Vec<WikiV2Category>,
    articles: Vec<WikiV2ManifestArticle>,
    assets: Vec<WikiV2ManifestAsset>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2ManifestArticle {
    id: String,
    source_key: String,
    kind: String,
    category_id: String,
    title: String,
    aliases: Vec<String>,
    status: String,
    signature: String,
    sort_order: i64,
    metadata: WikiV2Metadata,
    markdown_path: String,
    content_sha256: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2ManifestAsset {
    id: String,
    path: String,
    media_type: String,
    sha256: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2CategoryReport {
    level1: usize,
    level2: usize,
    level3: usize,
    orphan_categories: usize,
    cyclic_categories: usize,
    over_depth_categories: usize,
    missing_article_categories: usize,
    changed_article_categories: Vec<String>,
    article_id_changes: usize,
    source_key_changes: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct WikiV2ExportResult {
    export_id: String,
    export_root: String,
    locale_count: usize,
    article_count: usize,
    asset_count: usize,
    omitted_article_count: usize,
    category_report: WikiV2CategoryReport,
    warnings: Vec<String>,
    log_path: String,
}

const DEFAULT_LANGUAGE: &str = "zh";
const SUPPORTED_LANGUAGES: [&str; 10] = [
    "zh", "en", "ja", "ko", "it", "es", "de", "pt-PT", "pt-BR", "ru",
];
const PROGRESS_EVENT: &str = "apwiki-progress";
static WIKI_V2_CANCELLED_TASKS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

type ProgressReporter<'a> = Option<&'a dyn Fn(&str, usize, usize, String, bool, bool)>;

#[tauri::command]
fn get_settings() -> Result<AppSettings, String> {
    let path = settings_path()?;
    if !path.exists() {
        return Ok(AppSettings::default());
    }
    read_json(&path)
}

#[tauri::command]
fn save_settings(settings: AppSettings) -> Result<(), String> {
    let path = settings_path()?;
    write_json(&path, &settings)
}

#[tauri::command]
fn load_library(
    window: Window,
    library_dir: String,
    task_id: Option<String>,
) -> Result<LibraryState, String> {
    let task_id = task_id.unwrap_or_else(|| "library-load".to_string());
    let reporter = |stage: &str,
                    current: usize,
                    total: usize,
                    message: String,
                    done: bool,
                    failed: bool| {
        let _ = window.emit(
            PROGRESS_EVENT,
            ProgressEvent {
                task_id: task_id.clone(),
                task_name: "加载资料库".to_string(),
                stage: stage.to_string(),
                current,
                total,
                message,
                done,
                failed,
            },
        );
    };
    let result = load_library_state(library_dir, Some(&reporter));
    if let Err(error) = &result {
        reporter("加载失败", 0, 1, error.clone(), false, true);
    }
    result
}

fn load_library_state(
    library_dir: String,
    progress: ProgressReporter<'_>,
) -> Result<LibraryState, String> {
    recover_interrupted_local_backup_restore(&library_dir)?;
    report_progress(progress, "准备资料库", 0, 1, "正在准备资料库", false, false);
    let initialized = library_initialized(&library_dir);
    let root = ensure_library(&library_dir)?;
    report_progress(progress, "准备资料库", 1, 1, "资料库目录已准备", false, false);
    let templates = read_templates_with_progress(&root.join("templates"), progress)?;
    let entries = read_entries_with_progress(&root.join("entries"), progress)?;
    let navigation_links = read_navigation_links(&root)?;
    report_progress(progress, "完成加载", 1, 1, "资料库加载完成", true, false);
    Ok(LibraryState {
        templates,
        entries,
        navigation_links,
        initialized,
    })
}

fn navigation_links_path(root: &Path) -> PathBuf {
    root.join("navigation").join("links.json")
}

fn empty_navigation_links() -> Value {
    serde_json::json!({
        "schemaVersion": 1,
        "rules": []
    })
}

fn read_navigation_links(root: &Path) -> Result<Value, String> {
    let path = navigation_links_path(root);
    if !path.exists() {
        return Ok(empty_navigation_links());
    }
    let value = read_json::<Value>(&path)?;
    validate_navigation_links(&value)?;
    Ok(value)
}

fn validate_navigation_links(value: &Value) -> Result<(), String> {
    let object = value
        .as_object()
        .ok_or_else(|| "Navigation links must be a JSON object.".to_string())?;
    if object.get("schemaVersion").and_then(Value::as_u64) != Some(1) {
        return Err("Navigation links schemaVersion must be 1.".to_string());
    }
    let rules = object
        .get("rules")
        .and_then(Value::as_array)
        .ok_or_else(|| "Navigation links rules must be an array.".to_string())?;
    let mut rule_ids = HashSet::new();
    for rule in rules {
        let rule = rule
            .as_object()
            .ok_or_else(|| "Each navigation link rule must be an object.".to_string())?;
        let id = rule
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| "Navigation link rule is missing id.".to_string())?;
        validate_id(id)?;
        if !rule_ids.insert(id.to_string()) {
            return Err(format!("Duplicate navigation link rule id: {id}"));
        }
        for key in ["targetTemplateId", "targetEntryId"] {
            let target_id = rule
                .get(key)
                .and_then(Value::as_str)
                .ok_or_else(|| format!("Navigation link rule {id} is missing {key}."))?;
            validate_id(target_id)?;
        }
        let aliases = rule
            .get("aliases")
            .and_then(Value::as_object)
            .ok_or_else(|| format!("Navigation link rule {id} aliases must be an object."))?;
        for values in aliases.values() {
            let values = values.as_array().ok_or_else(|| {
                format!("Navigation link rule {id} alias values must be arrays.")
            })?;
            if values.iter().any(|value| !value.is_string()) {
                return Err(format!(
                    "Navigation link rule {id} aliases must contain strings."
                ));
            }
        }
        let source_template_ids = rule
            .get("sourceTemplateIds")
            .and_then(Value::as_array)
            .ok_or_else(|| {
                format!("Navigation link rule {id} sourceTemplateIds must be an array.")
            })?;
        for source_template_id in source_template_ids {
            let source_template_id = source_template_id.as_str().ok_or_else(|| {
                format!("Navigation link rule {id} sourceTemplateIds must contain strings.")
            })?;
            validate_id(source_template_id)?;
        }
        if !rule.get("enabled").is_some_and(Value::is_boolean) {
            return Err(format!("Navigation link rule {id} enabled must be boolean."));
        }
    }
    Ok(())
}

#[tauri::command]
fn save_navigation_links(library_dir: String, navigation_links: Value) -> Result<Value, String> {
    validate_navigation_links(&navigation_links)?;
    let root = ensure_library(&library_dir)?;
    write_json(&navigation_links_path(&root), &navigation_links)?;
    Ok(navigation_links)
}

#[tauri::command]
fn save_template(library_dir: String, template: Value) -> Result<(), String> {
    let root = ensure_library(&library_dir)?;
    let id = required_json_string(&template, "id")?;
    validate_id(&id)?;
    let dir = root.join("templates").join(&id);
    fs::create_dir_all(&dir).map_err(|error| format!("Failed to create {:?}: {error}", dir))?;
    write_json(
        &dir.join("template.json"),
        &shared_template_value(&template),
    )?;
    write_language_files(
        &dir,
        template_language_payloads(&template)?,
        "template.json",
    )?;
    let legacy_path = root.join("templates").join(format!("{id}.json"));
    if legacy_path.exists() {
        fs::remove_file(&legacy_path)
            .map_err(|error| format!("Failed to delete {:?}: {error}", legacy_path))?;
    }
    mark_library_initialized(&root)
}

#[tauri::command]
fn delete_template(library_dir: String, template_id: String) -> Result<(), String> {
    validate_id(&template_id)?;
    let root = ensure_library(&library_dir)?;
    let path = root.join("templates").join(format!("{template_id}.json"));
    if path.exists() {
        fs::remove_file(&path).map_err(|error| format!("Failed to delete {:?}: {error}", path))?;
    }
    let template_folder = root.join("templates").join(&template_id);
    if template_folder.exists() {
        fs::remove_dir_all(&template_folder)
            .map_err(|error| format!("Failed to delete {:?}: {error}", template_folder))?;
    }
    let entries = root.join("entries").join(&template_id);
    if entries.exists() {
        fs::remove_dir_all(&entries)
            .map_err(|error| format!("Failed to delete {:?}: {error}", entries))?;
    }
    wiki_v2_mark_template_deleted(&root, &template_id)?;
    mark_library_initialized(&root)?;
    Ok(())
}

#[tauri::command]
fn import_template_icon(
    library_dir: String,
    template_id: String,
    source_path: String,
) -> Result<String, String> {
    validate_id(&template_id)?;
    let root = ensure_library(&library_dir)?;
    let source = PathBuf::from(&source_path);
    if !source.is_file() {
        return Err(format!("Icon file was not found: {source_path}"));
    }
    let ext = source
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .ok_or_else(|| "Icon file must have an image extension.".to_string())?;
    if !is_supported_image_extension(&ext) {
        return Err(format!("Unsupported image type: {ext}"));
    }
    let stem = source
        .file_stem()
        .and_then(|value| value.to_str())
        .map(|value| sanitize_asset_stem(value))
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "icon".to_string());
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Failed to create icon timestamp: {error}"))?
        .as_millis();
    let relative = format!("assets/type-icons/{template_id}-{stamp}-{stem}.{ext}");
    let target = root.join(&relative);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
    }
    fs::copy(&source, &target)
        .map_err(|error| format!("Failed to copy icon {:?}: {error}", source))?;
    mark_library_initialized(&root)?;
    Ok(relative)
}

#[tauri::command]
fn import_entry_images(
    library_dir: String,
    template_id: String,
    entry_id: String,
    field_id: String,
    source_paths: Vec<String>,
) -> Result<Vec<String>, String> {
    validate_id(&template_id)?;
    validate_id(&entry_id)?;
    let root = ensure_library(&library_dir)?;
    let field_dir = sanitize_asset_stem(&field_id);
    let field_dir = if field_dir.is_empty() {
        "field".to_string()
    } else {
        field_dir
    };
    let target_dir = format!("entries/{template_id}/{entry_id}/assets/{field_dir}");
    let mut imported = Vec::with_capacity(source_paths.len());
    for (index, source_path) in source_paths.iter().enumerate() {
        imported.push(import_image_asset(
            &root,
            source_path,
            &target_dir,
            &format!("frame-{index}"),
        )?);
    }
    if !imported.is_empty() {
        mark_library_initialized(&root)?;
    }
    Ok(imported)
}

#[tauri::command]
fn import_ai_proposal_assets(
    library_dir: String,
    proposal_path: String,
    assets: Vec<AiProposalAssetImport>,
) -> Result<Vec<String>, String> {
    if assets.len() > 4096 {
        return Err("An AI proposal cannot import more than 4096 assets.".to_string());
    }
    let root = ensure_library(&library_dir)?
        .canonicalize()
        .map_err(|error| format!("Failed to locate library folder: {error}"))?;
    let proposal = PathBuf::from(&proposal_path)
        .canonicalize()
        .map_err(|error| format!("Failed to locate AI proposal file: {error}"))?;
    if !proposal.is_file() {
        return Err("AI proposal path must be a file.".to_string());
    }
    let proposal_root = proposal
        .parent()
        .ok_or_else(|| "AI proposal file has no parent folder.".to_string())?
        .canonicalize()
        .map_err(|error| format!("Failed to locate AI proposal folder: {error}"))?;
    let total_size = assets.iter().try_fold(0u64, |total, asset| {
        total
            .checked_add(asset.size)
            .ok_or_else(|| "AI proposal asset size overflowed.".to_string())
    })?;
    if total_size > 200 * 1024 * 1024 {
        return Err("AI proposal assets cannot exceed 200 MB in total.".to_string());
    }

    let mut imported = Vec::with_capacity(assets.len());
    let mut created = Vec::new();
    let result = (|| {
        for asset in &assets {
            validate_id(&asset.id)?;
            validate_id(&asset.entry_id)?;
            validate_relative_asset_path(&asset.source_path, false)?;
            validate_relative_asset_path(&asset.target_path, true)?;
            if asset.sha256.len() != 64
                || !asset.sha256.chars().all(|ch| ch.is_ascii_hexdigit())
            {
                return Err(format!("AI proposal asset {} has an invalid SHA-256.", asset.id));
            }
            let source = proposal_root
                .join(Path::new(&asset.source_path))
                .canonicalize()
                .map_err(|error| {
                    format!("Failed to locate AI proposal asset {}: {error}", asset.id)
                })?;
            if !source.starts_with(&proposal_root) || !source.is_file() {
                return Err(format!(
                    "AI proposal asset {} must stay inside the proposal folder.",
                    asset.id
                ));
            }
            let source_ext = image_extension(&source)?;
            let target = root.join(Path::new(&asset.target_path));
            let target_ext = image_extension(&target)?;
            if source_ext != target_ext {
                return Err(format!(
                    "AI proposal asset {} source and target extensions differ.",
                    asset.id
                ));
            }
            let (source_size, source_hash) = hash_file(&source)?;
            if source_size != asset.size || source_hash != asset.sha256.to_ascii_lowercase() {
                return Err(format!(
                    "AI proposal asset {} does not match its size or SHA-256.",
                    asset.id
                ));
            }
            if target.exists() {
                let (target_size, target_hash) = hash_file(&target)?;
                if target_size != asset.size || target_hash != source_hash {
                    return Err(format!(
                        "AI proposal target already exists with different content: {}",
                        asset.target_path
                    ));
                }
                imported.push(asset.target_path.clone());
                continue;
            }
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent)
                    .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
                let parent = parent
                    .canonicalize()
                    .map_err(|error| format!("Failed to verify {:?}: {error}", parent))?;
                if !parent.starts_with(&root) {
                    return Err("AI proposal target must stay inside the library.".to_string());
                }
            }
            let (copied_size, copied_hash) = copy_file_with_hash(&source, &target)?;
            created.push(target.clone());
            if copied_size != asset.size || copied_hash != source_hash {
                return Err(format!("AI proposal asset {} changed while copying.", asset.id));
            }
            imported.push(asset.target_path.clone());
        }
        Ok(())
    })();
    if let Err(error) = result {
        for path in created.into_iter().rev() {
            let _ = fs::remove_file(path);
        }
        return Err(error);
    }
    if !imported.is_empty() {
        mark_library_initialized(&root)?;
    }
    Ok(imported)
}

fn validate_relative_asset_path(value: &str, require_entry_assets: bool) -> Result<(), String> {
    let path = Path::new(value);
    if value.contains('\\')
        || path.is_absolute()
        || path
            .components()
            .any(|component| !matches!(component, std::path::Component::Normal(_)))
    {
        return Err("AI proposal asset paths must be normalized relative paths.".to_string());
    }
    if require_entry_assets {
        let components = path
            .components()
            .filter_map(|component| match component {
                std::path::Component::Normal(value) => value.to_str(),
                _ => None,
            })
            .collect::<Vec<_>>();
        if components.first().copied() != Some("entries")
            || components.get(3).copied() != Some("assets")
            || components.len() < 5
        {
            return Err(
                "AI proposal targets must stay inside entries/<template>/<entry>/assets/."
                    .to_string(),
            );
        }
    }
    Ok(())
}

fn image_extension(path: &Path) -> Result<String, String> {
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .ok_or_else(|| "AI proposal assets must have an image extension.".to_string())?;
    if !is_supported_image_extension(&ext) {
        return Err(format!("Unsupported AI proposal image type: {ext}"));
    }
    Ok(ext)
}

#[tauri::command]
fn read_library_asset(library_dir: String, asset_path: String) -> Result<String, String> {
    let root = ensure_library(&library_dir)?;
    let path = resolve_library_asset(&root, &asset_path)?;
    let bytes = fs::read(&path).map_err(|error| format!("Failed to read {:?}: {error}", path))?;
    let mime = image_mime_type(&path)?;
    Ok(format!(
        "data:{mime};base64,{}",
        general_purpose::STANDARD.encode(bytes)
    ))
}

#[tauri::command]
fn read_external_files(source_paths: Vec<String>) -> Result<Vec<ExternalFile>, String> {
    let mut files = Vec::with_capacity(source_paths.len());
    for source_path in source_paths {
        let path = PathBuf::from(&source_path);
        if !path.is_file() {
            return Err(format!("File was not found: {source_path}"));
        }
        let bytes = fs::read(&path).map_err(|error| format!("Failed to read {:?}: {error}", path))?;
        let mime = image_mime_type(&path)
            .unwrap_or("application/octet-stream")
            .to_string();
        let file_name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("asset")
            .to_string();
        files.push(ExternalFile {
            file_name,
            mime,
            content_base64: general_purpose::STANDARD.encode(bytes),
        });
    }
    Ok(files)
}

#[tauri::command]
fn save_entry(library_dir: String, entry: Value) -> Result<(), String> {
    let root = ensure_library(&library_dir)?;
    let id = required_json_string(&entry, "id")?;
    let template_id = required_json_string(&entry, "templateId")?;
    validate_id(&id)?;
    validate_id(&template_id)?;
    let dir = root.join("entries").join(&template_id).join(&id);
    fs::create_dir_all(&dir).map_err(|error| format!("Failed to create {:?}: {error}", dir))?;
    write_json(&dir.join("entry.json"), &shared_entry_value(&entry))?;
    write_language_files(&dir, entry_language_payloads(&entry)?, "entry.json")?;
    let legacy_path = root
        .join("entries")
        .join(&template_id)
        .join(format!("{id}.json"));
    if legacy_path.exists() {
        fs::remove_file(&legacy_path)
            .map_err(|error| format!("Failed to delete {:?}: {error}", legacy_path))?;
    }
    wiki_v2_ensure_entry_identity(&root, &entry)?;
    mark_library_initialized(&root)
}

#[tauri::command]
fn delete_entry(library_dir: String, template_id: String, entry_id: String) -> Result<(), String> {
    validate_id(&template_id)?;
    validate_id(&entry_id)?;
    let root = ensure_library(&library_dir)?;
    let folder = root.join("entries").join(&template_id).join(&entry_id);
    if folder.exists() {
        fs::remove_dir_all(&folder)
            .map_err(|error| format!("Failed to delete {:?}: {error}", folder))?;
    }
    let path = root
        .join("entries")
        .join(&template_id)
        .join(format!("{entry_id}.json"));
    if path.exists() {
        fs::remove_file(&path).map_err(|error| format!("Failed to delete {:?}: {error}", path))?;
    }
    wiki_v2_mark_entry_deleted(&root, &template_id, &entry_id)?;
    Ok(())
}

#[tauri::command]
async fn export_entry_package(
    library_dir: String,
    template_id: String,
    entry_id: String,
    folder_names: Vec<String>,
    file_name: String,
    markdown: String,
    asset_paths: Vec<String>,
    export_dir: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        export_entry_package_blocking(
            library_dir,
            template_id,
            entry_id,
            folder_names,
            file_name,
            markdown,
            asset_paths,
            export_dir,
        )
    })
    .await
    .map_err(|error| format!("Entry export worker failed: {error}"))?
}

fn export_entry_package_blocking(
    library_dir: String,
    template_id: String,
    entry_id: String,
    folder_names: Vec<String>,
    file_name: String,
    markdown: String,
    asset_paths: Vec<String>,
    export_dir: String,
) -> Result<String, String> {
    validate_id(&template_id)?;
    validate_id(&entry_id)?;
    if folder_names.is_empty() || folder_names.len() > 2 {
        return Err("Export folder path must contain one or two names.".to_string());
    }
    let library_root = ensure_library(&library_dir)?
        .canonicalize()
        .map_err(|error| format!("Failed to resolve library: {error}"))?;
    let assets = resolve_entry_export_assets(
        &library_root, &template_id, &entry_id, asset_paths,
    )?;
    let export_root = PathBuf::from(export_dir);
    fs::create_dir_all(&export_root)
        .map_err(|error| format!("Failed to create {:?}: {error}", export_root))?;
    let export_root = export_root
        .canonicalize()
        .map_err(|error| format!("Failed to resolve export directory: {error}"))?;
    let mut output = export_root.clone();
    for (index, name) in folder_names.iter().enumerate() {
        output.push(sanitize_export_folder_name(name, &format!("entry-{}", index + 1)));
    }
    fs::create_dir_all(&output)
        .map_err(|error| format!("Failed to create {:?}: {error}", output))?;
    let output = output
        .canonicalize()
        .map_err(|error| format!("Failed to resolve export folder: {error}"))?;
    if !output.starts_with(&export_root) {
        return Err("Export folder escaped the selected directory.".to_string());
    }
    let markdown_path = output.join(sanitize_file_name(&file_name, "entry.md"));
    fs::write(&markdown_path, markdown)
        .map_err(|error| format!("Failed to write {:?}: {error}", markdown_path))?;
    for (source, relative) in assets {
        let destination = output.join(&relative);
        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent)
                .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
            let parent = parent.canonicalize()
                .map_err(|error| format!("Failed to resolve {:?}: {error}", parent))?;
            if !parent.starts_with(&output) {
                return Err(format!("Asset destination escaped export folder: {:?}", relative));
            }
        }
        fs::copy(&source, &destination)
            .map_err(|error| format!("Failed to copy {:?}: {error}", source))?;
    }
    Ok(output.to_string_lossy().to_string())
}

#[tauri::command]
fn save_export_file(path: String, content_base64: String) -> Result<String, String> {
    let path = PathBuf::from(path);
    let bytes = general_purpose::STANDARD
        .decode(content_base64.as_bytes())
        .map_err(|_| "Export file content is not valid Base64.".to_string())?;
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
        }
    }
    fs::write(&path, bytes).map_err(|error| format!("Failed to write {:?}: {error}", path))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn load_source_update_runs(library_dir: String) -> Result<Vec<Value>, String> {
    let root = ensure_library(&library_dir)?;
    let runs_dir = root.join("source-updates").join("runs");
    if !runs_dir.exists() {
        return Ok(Vec::new());
    }
    let mut runs = Vec::new();
    for folder in child_folders(&runs_dir)? {
        let path = folder.join("run.json");
        if !path.exists() {
            continue;
        }
        let run: Value = read_json(&path)?;
        runs.push(run);
    }
    runs.sort_by(|left, right| {
        let left = left.get("createdAt").and_then(Value::as_str).unwrap_or("");
        let right = right.get("createdAt").and_then(Value::as_str).unwrap_or("");
        right.cmp(left)
    });
    Ok(runs)
}

#[tauri::command]
fn load_source_update_config(library_dir: String) -> Result<Value, String> {
    let root = ensure_library(&library_dir)?;
    let path = root.join("source-updates").join("config.json");
    if !path.exists() {
        return Ok(serde_json::json!({ "schemaVersion": 1, "targets": [] }));
    }
    read_json(&path)
}

#[tauri::command]
fn save_source_update_config(library_dir: String, config: Value) -> Result<Value, String> {
    let root = ensure_library(&library_dir)?;
    if config.get("schemaVersion").and_then(Value::as_u64) != Some(1) {
        return Err("Unsupported source-update config schema.".to_string());
    }
    let targets = config
        .get("targets")
        .and_then(Value::as_array)
        .ok_or_else(|| "Source-update config must contain a target array.".to_string())?;
    let mut template_ids = HashSet::new();
    for target in targets {
        let template_id = required_json_string(target, "templateId")?;
        validate_id(&template_id)?;
        if !template_ids.insert(template_id.clone()) {
            return Err(format!("Duplicate source-update target: {template_id}"));
        }
        if target.get("path").and_then(Value::as_str).is_none() {
            return Err(format!("Source-update target has no path: {template_id}"));
        }
    }
    let path = root.join("source-updates").join("config.json");
    write_json(&path, &config)?;
    let completed_at = config
        .get("updatedAt")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    supersede_source_update_runs(&root, &completed_at)?;
    Ok(config)
}

#[tauri::command]
fn save_source_update_run(library_dir: String, run: Value) -> Result<Value, String> {
    let root = ensure_library(&library_dir)?;
    let run_id = required_json_string(&run, "id")?;
    validate_id(&run_id)?;
    let path = source_update_run_path(&root, &run_id)?;
    if !path.exists() {
        return Err(format!("Source-update run does not exist: {run_id}"));
    }
    write_json(&path, &run)?;
    Ok(run)
}

#[tauri::command]
fn accept_source_update_baseline(
    library_dir: String,
    run_id: String,
    completed_at: String,
) -> Result<Value, String> {
    validate_id(&run_id)?;
    let root = ensure_library(&library_dir)?;
    let run_path = source_update_run_path(&root, &run_id)?;
    let mut run: Value = read_json(&run_path)?;
    if run.get("runType").and_then(Value::as_str) != Some("baseline") {
        return Err("Only a baseline run can establish the source baseline.".to_string());
    }
    if run.get("status").and_then(Value::as_str) == Some("completed") {
        return Ok(run);
    }
    promote_source_update_manifest(&root, &run_id, &run)?;
    let object = value_as_object_mut(&mut run)?;
    object.insert("status".to_string(), Value::String("completed".to_string()));
    object.insert("completedAt".to_string(), Value::String(completed_at));
    write_json(&run_path, &run)?;
    Ok(run)
}

#[tauri::command]
fn resolve_source_update_proposal(
    library_dir: String,
    run_id: String,
    proposal_id: String,
    action: String,
    entry: Option<Value>,
    resolved_at: String,
) -> Result<Value, String> {
    validate_id(&run_id)?;
    validate_id(&proposal_id)?;
    if action != "apply" && action != "ignore" {
        return Err(format!("Unsupported source-update action: {action}"));
    }
    let root = ensure_library(&library_dir)?;
    let run_path = source_update_run_path(&root, &run_id)?;
    let mut run: Value = read_json(&run_path)?;
    let proposals = run
        .get("proposals")
        .and_then(Value::as_array)
        .ok_or_else(|| "Source-update run has no proposal array.".to_string())?;
    let index = proposals
        .iter()
        .position(|proposal| proposal.get("id").and_then(Value::as_str) == Some(&proposal_id))
        .ok_or_else(|| format!("Source-update proposal not found: {proposal_id}"))?;
    let proposal = proposals[index].clone();
    if proposal.get("status").and_then(Value::as_str) != Some("pending") {
        return Err("This source-update proposal is already resolved.".to_string());
    }

    let change_type = proposal
        .get("changeType")
        .and_then(Value::as_str)
        .unwrap_or("modified")
        .to_string();
    let base_updated_at = proposal
        .get("baseUpdatedAt")
        .and_then(Value::as_str)
        .map(str::to_string);

    if action == "apply" {
        if change_type == "removed" {
            let current = proposal
                .get("currentEntry")
                .ok_or_else(|| "Removal proposal has no current entry.".to_string())?;
            let entry_id = required_json_string(current, "id")?;
            let template_id = required_json_string(current, "templateId")?;
            verify_source_update_base(&root, &template_id, &entry_id, base_updated_at.as_deref())?;
            delete_entry(library_dir.clone(), template_id, entry_id)?;
        } else if change_type != "moved" {
            let next_entry = entry
                .as_ref()
                .ok_or_else(|| "Applying this proposal requires an entry.".to_string())?;
            let entry_id = required_json_string(next_entry, "id")?;
            let template_id = required_json_string(next_entry, "templateId")?;
            if let Some(current) = proposal.get("currentEntry") {
                let current_id = required_json_string(current, "id")?;
                let current_template_id = required_json_string(current, "templateId")?;
                if current_id != entry_id || current_template_id != template_id {
                    return Err(
                        "A source-update proposal cannot change stable entry identity.".to_string(),
                    );
                }
            }
            verify_source_update_base(&root, &template_id, &entry_id, base_updated_at.as_deref())?;
            save_entry(library_dir.clone(), next_entry.clone())?;
        }
    }

    {
        let proposals = run
            .get_mut("proposals")
            .and_then(Value::as_array_mut)
            .ok_or_else(|| "Source-update run has no proposal array.".to_string())?;
        let proposal = proposals[index]
            .as_object_mut()
            .ok_or_else(|| "Source-update proposal must be an object.".to_string())?;
        let status = if action == "apply" {
            "applied"
        } else {
            "ignored"
        };
        proposal.insert("status".to_string(), Value::String(status.to_string()));
        proposal.insert("resolvedAt".to_string(), Value::String(resolved_at.clone()));
        if let Some(entry) = entry {
            proposal.insert("proposedEntry".to_string(), entry);
        }
    }

    let all_resolved = run
        .get("proposals")
        .and_then(Value::as_array)
        .is_some_and(|proposals| {
            proposals
                .iter()
                .all(|proposal| proposal.get("status").and_then(Value::as_str) != Some("pending"))
        });
    if all_resolved {
        promote_source_update_manifest(&root, &run_id, &run)?;
        let object = value_as_object_mut(&mut run)?;
        object.insert("status".to_string(), Value::String("completed".to_string()));
        object.insert("completedAt".to_string(), Value::String(resolved_at));
    }
    write_json(&run_path, &run)?;
    Ok(run)
}

#[tauri::command]
fn resolve_source_update_run_batch(
    library_dir: String,
    run_id: String,
    action: String,
    resolved_at: String,
    updated_by: Option<String>,
) -> Result<Value, String> {
    validate_id(&run_id)?;
    if action != "apply-ready" && action != "abandon" && action != "ignore-all" {
        return Err(format!("Unsupported source-update batch action: {action}"));
    }
    let root = ensure_library(&library_dir)?;
    let run_path = source_update_run_path(&root, &run_id)?;
    let mut run: Value = read_json(&run_path)?;
    if run.get("runType").and_then(Value::as_str) != Some("changes")
        || run.get("status").and_then(Value::as_str) != Some("reviewing")
    {
        return Err("Only a reviewing change run can be resolved in batch.".to_string());
    }

    if action == "apply-ready" {
        let proposals = run
            .get("proposals")
            .and_then(Value::as_array)
            .ok_or_else(|| "Source-update run has no proposal array.".to_string())?;
        let applicable_indices = proposals
            .iter()
            .enumerate()
            .filter_map(|(index, proposal)| {
                let pending = proposal.get("status").and_then(Value::as_str) == Some("pending");
                let ready = proposal.get("aiStatus").and_then(Value::as_str) == Some("ready");
                let change_type = proposal
                    .get("changeType")
                    .and_then(Value::as_str)
                    .unwrap_or("modified");
                let has_entry = proposal.get("proposedEntry").is_some_and(Value::is_object);
                (pending && ready && (change_type == "removed" || change_type == "moved" || has_entry))
                    .then_some(index)
            })
            .collect::<Vec<_>>();
        if applicable_indices.is_empty() {
            return Err("There are no ready source-update proposals to apply.".to_string());
        }
        let author = updated_by
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty());

        for index in &applicable_indices {
            let proposal = &proposals[*index];
            let change_type = proposal
                .get("changeType")
                .and_then(Value::as_str)
                .unwrap_or("modified");
            let base_updated_at = proposal.get("baseUpdatedAt").and_then(Value::as_str);
            if change_type == "moved" {
                continue;
            }
            if change_type == "removed" {
                let current = proposal
                    .get("currentEntry")
                    .ok_or_else(|| "Removal proposal has no current entry.".to_string())?;
                let entry_id = required_json_string(current, "id")?;
                let template_id = required_json_string(current, "templateId")?;
                verify_source_update_base(
                    &root,
                    &template_id,
                    &entry_id,
                    base_updated_at,
                )?;
                continue;
            }
            if author.is_none() {
                return Err("Applying entry updates requires an editor name.".to_string());
            }
            let next_entry = proposal
                .get("proposedEntry")
                .ok_or_else(|| "Applying this proposal requires an entry.".to_string())?;
            let entry_id = required_json_string(next_entry, "id")?;
            let template_id = required_json_string(next_entry, "templateId")?;
            if let Some(current) = proposal.get("currentEntry") {
                let current_id = required_json_string(current, "id")?;
                let current_template_id = required_json_string(current, "templateId")?;
                if current_id != entry_id || current_template_id != template_id {
                    return Err(
                        "A source-update proposal cannot change stable entry identity."
                            .to_string(),
                    );
                }
            }
            verify_source_update_base(&root, &template_id, &entry_id, base_updated_at)?;
        }

        for index in applicable_indices {
            let proposal = run
                .get("proposals")
                .and_then(Value::as_array)
                .and_then(|proposals| proposals.get(index))
                .cloned()
                .ok_or_else(|| "Source-update proposal disappeared during batch apply.".to_string())?;
            let change_type = proposal
                .get("changeType")
                .and_then(Value::as_str)
                .unwrap_or("modified");
            let mut applied_entry = None;
            if change_type == "removed" {
                let current = proposal
                    .get("currentEntry")
                    .ok_or_else(|| "Removal proposal has no current entry.".to_string())?;
                delete_entry(
                    library_dir.clone(),
                    required_json_string(current, "templateId")?,
                    required_json_string(current, "id")?,
                )?;
            } else if change_type != "moved" {
                let mut next_entry = proposal
                    .get("proposedEntry")
                    .cloned()
                    .ok_or_else(|| "Applying this proposal requires an entry.".to_string())?;
                let object = value_as_object_mut(&mut next_entry)?;
                object.insert(
                    "updatedAt".to_string(),
                    Value::String(resolved_at.clone()),
                );
                if let Some(author) = author {
                    object.insert(
                        "updatedBy".to_string(),
                        Value::String(author.to_string()),
                    );
                }
                save_entry(library_dir.clone(), next_entry.clone())?;
                applied_entry = Some(next_entry);
            }
            let proposals = run
                .get_mut("proposals")
                .and_then(Value::as_array_mut)
                .ok_or_else(|| "Source-update run has no proposal array.".to_string())?;
            let object = proposals[index]
                .as_object_mut()
                .ok_or_else(|| "Source-update proposal must be an object.".to_string())?;
            object.insert("status".to_string(), Value::String("applied".to_string()));
            object.insert(
                "resolvedAt".to_string(),
                Value::String(resolved_at.clone()),
            );
            if let Some(entry) = applied_entry {
                object.insert("proposedEntry".to_string(), entry);
            }
        }
    } else if action == "ignore-all" {
        promote_source_update_manifest(&root, &run_id, &run)?;
        let proposals = run
            .get_mut("proposals")
            .and_then(Value::as_array_mut)
            .ok_or_else(|| "Source-update run has no proposal array.".to_string())?;
        for proposal in proposals {
            if proposal.get("status").and_then(Value::as_str) != Some("pending") {
                continue;
            }
            let object = proposal
                .as_object_mut()
                .ok_or_else(|| "Source-update proposal must be an object.".to_string())?;
            object.insert("status".to_string(), Value::String("ignored".to_string()));
            object.insert(
                "resolvedAt".to_string(),
                Value::String(resolved_at.clone()),
            );
        }
    }

    let all_resolved = run
        .get("proposals")
        .and_then(Value::as_array)
        .is_some_and(|proposals| {
            proposals
                .iter()
                .all(|proposal| proposal.get("status").and_then(Value::as_str) != Some("pending"))
        });
    if action == "apply-ready" && all_resolved {
        promote_source_update_manifest(&root, &run_id, &run)?;
    }

    let object = value_as_object_mut(&mut run)?;
    object.insert(
        "status".to_string(),
        Value::String(
            if action == "abandon" {
                "abandoned"
            } else if action == "ignore-all" || all_resolved {
                "completed"
            } else {
                "reviewing"
            }
            .to_string(),
        ),
    );
    if action == "abandon" || action == "ignore-all" || all_resolved {
        object.insert("completedAt".to_string(), Value::String(resolved_at));
    }
    write_json(&run_path, &run)?;
    Ok(run)
}

#[tauri::command]
fn list_local_backups(library_dir: String) -> Result<LocalBackupState, String> {
    recover_interrupted_local_backup_restore(&library_dir)?;
    let root = existing_library_root(&library_dir)?;
    list_local_backup_state(&root)
}

#[tauri::command]
fn delete_local_backup(
    library_dir: String,
    snapshot_id: String,
) -> Result<LocalBackupState, String> {
    recover_interrupted_local_backup_restore(&library_dir)?;
    let root = existing_library_root(&library_dir)?;
    delete_local_backup_snapshot(&root, &snapshot_id)?;
    list_local_backup_state(&root)
}

#[tauri::command]
fn create_local_backup(
    window: Window,
    library_dir: String,
    label: String,
    task_id: Option<String>,
) -> Result<LocalBackupSnapshot, String> {
    let task_id = task_id.unwrap_or_else(|| "local-backup-save".to_string());
    let reporter = |stage: &str,
                    current: usize,
                    total: usize,
                    message: String,
                    done: bool,
                    failed: bool| {
        let _ = window.emit(
            PROGRESS_EVENT,
            ProgressEvent {
                task_id: task_id.clone(),
                task_name: "保存本地备份".to_string(),
                stage: stage.to_string(),
                current,
                total,
                message,
                done,
                failed,
            },
        );
    };
    recover_interrupted_local_backup_restore(&library_dir)?;
    let root = existing_library_root(&library_dir)?;
    let result = create_local_backup_snapshot(&root, &label, false, Some(&reporter));
    match &result {
        Ok(snapshot) => reporter(
            "完成备份",
            snapshot.file_count,
            snapshot.file_count,
            "本地备份已校验并保存".to_string(),
            true,
            false,
        ),
        Err(error) => reporter("备份失败", 0, 1, error.clone(), false, true),
    }
    result
}

#[tauri::command]
fn restore_local_backup(
    window: Window,
    library_dir: String,
    snapshot_id: String,
    task_id: Option<String>,
) -> Result<LocalBackupRestoreResult, String> {
    let task_id = task_id.unwrap_or_else(|| "local-backup-restore".to_string());
    let reporter = |stage: &str,
                    current: usize,
                    total: usize,
                    message: String,
                    done: bool,
                    failed: bool| {
        let _ = window.emit(
            PROGRESS_EVENT,
            ProgressEvent {
                task_id: task_id.clone(),
                task_name: "回退本地备份".to_string(),
                stage: stage.to_string(),
                current,
                total,
                message,
                done,
                failed,
            },
        );
    };
    recover_interrupted_local_backup_restore(&library_dir)?;
    let root = existing_library_root(&library_dir)?;
    let result = restore_local_backup_snapshot(&root, &snapshot_id, Some(&reporter));
    match &result {
        Ok(_) => reporter(
            "完成回退",
            1,
            1,
            "资料库已回退并完成校验".to_string(),
            true,
            false,
        ),
        Err(error) => reporter("回退失败", 0, 1, error.clone(), false, true),
    }
    result
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            load_library,
            save_template,
            delete_template,
            import_template_icon,
            import_entry_images,
            import_ai_proposal_assets,
            read_library_asset,
            read_external_files,
            save_entry,
            delete_entry,
            inspect_wiki_v2_identity,
            migrate_wiki_v2_identity,
            export_wiki_v2,
            cancel_wiki_v2_export,
            export_entry_package,
            save_export_file,
            save_navigation_links,
            load_source_update_runs,
            load_source_update_config,
            save_source_update_config,
            save_source_update_run,
            accept_source_update_baseline,
            resolve_source_update_proposal,
            resolve_source_update_run_batch,
            list_local_backups,
            delete_local_backup,
            create_local_backup,
            restore_local_backup
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn settings_path() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|error| format!("Failed to locate exe: {error}"))?;
    let dir = exe
        .parent()
        .ok_or_else(|| "Failed to locate exe folder.".to_string())?;
    Ok(dir.join("APWikiDesktop.settings.json"))
}

fn ensure_library(library_dir: &str) -> Result<PathBuf, String> {
    if library_dir.trim().is_empty() {
        return Err("Library directory is empty.".to_string());
    }
    let root = PathBuf::from(library_dir);
    fs::create_dir_all(root.join("templates"))
        .map_err(|error| format!("Failed to create templates folder: {error}"))?;
    fs::create_dir_all(root.join("entries"))
        .map_err(|error| format!("Failed to create entries folder: {error}"))?;
    fs::create_dir_all(root.join("exports"))
        .map_err(|error| format!("Failed to create exports folder: {error}"))?;
    Ok(root)
}

fn library_initialized(library_dir: &str) -> bool {
    let root = PathBuf::from(library_dir);
    root.join(".apwiki-library.json").exists()
        || root.join("templates").exists()
        || root.join("entries").exists()
}

fn mark_library_initialized(root: &Path) -> Result<(), String> {
    write_json(
        &root.join(".apwiki-library.json"),
        &serde_json::json!({ "initialized": true }),
    )
}

fn existing_library_root(library_dir: &str) -> Result<PathBuf, String> {
    if library_dir.trim().is_empty() {
        return Err("Library directory is empty.".to_string());
    }
    let root = PathBuf::from(library_dir);
    if !root.is_dir() {
        return Err(format!("Library directory was not found: {:?}", root));
    }
    root.canonicalize()
        .map_err(|error| format!("Failed to locate library {:?}: {error}", root))
}

fn absolute_library_path(library_dir: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(library_dir);
    if path.exists() {
        return path
            .canonicalize()
            .map_err(|error| format!("Failed to locate library {:?}: {error}", path));
    }
    let absolute = if path.is_absolute() {
        path
    } else {
        std::env::current_dir()
            .map_err(|error| format!("Failed to locate current directory: {error}"))?
            .join(path)
    };
    let parent = absolute
        .parent()
        .ok_or_else(|| format!("Library path has no parent: {:?}", absolute))?
        .canonicalize()
        .map_err(|error| format!("Failed to locate library parent: {error}"))?;
    let name = absolute
        .file_name()
        .ok_or_else(|| format!("Library path has no folder name: {:?}", absolute))?;
    Ok(parent.join(name))
}

fn local_backup_root_path(library_root: &Path) -> Result<PathBuf, String> {
    let parent = library_root
        .parent()
        .ok_or_else(|| format!("Library path has no parent: {:?}", library_root))?;
    let name = library_root
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| format!("Library folder name is invalid: {:?}", library_root))?;
    Ok(parent.join(format!("{name}.apwiki-backups")))
}

fn path_key(path: &Path) -> String {
    let value = path.to_string_lossy().replace('/', "\\");
    if cfg!(windows) {
        value.to_ascii_lowercase()
    } else {
        value
    }
}

fn validate_local_backup_marker(
    backup_root: &Path,
    library_root: &Path,
) -> Result<(), String> {
    let marker_path = backup_root.join(".apwiki-backups.json");
    if !marker_path.is_file() {
        return Err(format!(
            "Backup folder is missing its AP Wiki marker: {:?}",
            backup_root
        ));
    }
    let marker: LocalBackupRootMarker = read_json(&marker_path)?;
    if marker.schema_version != 1 {
        return Err(format!("Unsupported backup schema: {}", marker.schema_version));
    }
    if path_key(Path::new(&marker.library_path)) != path_key(library_root) {
        return Err("Backup folder belongs to a different library.".to_string());
    }
    Ok(())
}

fn ensure_local_backup_root(library_root: &Path) -> Result<PathBuf, String> {
    let backup_root = local_backup_root_path(library_root)?;
    if backup_root.exists() {
        if fs::symlink_metadata(&backup_root)
            .map_err(|error| format!("Failed to inspect backup folder: {error}"))?
            .file_type()
            .is_symlink()
        {
            return Err("Backup folder cannot be a symbolic link.".to_string());
        }
        if !backup_root.is_dir() {
            return Err(format!("Backup path is not a folder: {:?}", backup_root));
        }
        validate_local_backup_marker(&backup_root, library_root)?;
    } else {
        fs::create_dir_all(backup_root.join("snapshots"))
            .map_err(|error| format!("Failed to create backup folder: {error}"))?;
        if let Err(error) = write_json_synced(
            &backup_root.join(".apwiki-backups.json"),
            &LocalBackupRootMarker {
                schema_version: 1,
                library_path: library_root.to_string_lossy().to_string(),
            },
        ) {
            let _ = fs::remove_dir_all(&backup_root);
            return Err(error);
        }
    }
    let snapshots_root = backup_root.join("snapshots");
    if snapshots_root.exists()
        && fs::symlink_metadata(&snapshots_root)
            .map_err(|error| format!("Failed to inspect snapshots folder: {error}"))?
            .file_type()
            .is_symlink()
    {
        return Err("Snapshots folder cannot be a symbolic link.".to_string());
    }
    fs::create_dir_all(&snapshots_root)
        .map_err(|error| format!("Failed to create snapshots folder: {error}"))?;
    Ok(backup_root)
}

fn list_local_backup_state(library_root: &Path) -> Result<LocalBackupState, String> {
    let backup_root = local_backup_root_path(library_root)?;
    if !backup_root.exists() {
        return Ok(LocalBackupState {
            backup_root: backup_root.to_string_lossy().to_string(),
            snapshots: Vec::new(),
        });
    }
    if fs::symlink_metadata(&backup_root)
        .map_err(|error| format!("Failed to inspect backup folder: {error}"))?
        .file_type()
        .is_symlink()
    {
        return Err("Backup folder cannot be a symbolic link.".to_string());
    }
    validate_local_backup_marker(&backup_root, library_root)?;
    let snapshots_root = backup_root.join("snapshots");
    let mut snapshots = Vec::new();
    if snapshots_root.exists() {
        if fs::symlink_metadata(&snapshots_root)
            .map_err(|error| format!("Failed to inspect snapshots folder: {error}"))?
            .file_type()
            .is_symlink()
        {
            return Err("Snapshots folder cannot be a symbolic link.".to_string());
        }
        for folder in child_folders(&snapshots_root)? {
            if fs::symlink_metadata(&folder)
                .map_err(|error| format!("Failed to inspect backup snapshot: {error}"))?
                .file_type()
                .is_symlink()
            {
                return Err("Backup snapshot cannot be a symbolic link.".to_string());
            }
            let summary_path = folder.join("snapshot.json");
            if !summary_path.is_file() {
                continue;
            }
            let snapshot: LocalBackupSnapshot = read_json(&summary_path)?;
            validate_backup_snapshot_id(&snapshot.id)?;
            if folder.file_name().and_then(|value| value.to_str()) != Some(&snapshot.id) {
                return Err(format!("Backup snapshot id does not match {:?}", folder));
            }
            snapshots.push(snapshot);
        }
    }
    snapshots.sort_by(|left, right| right.created_at.cmp(&left.created_at));
    Ok(LocalBackupState {
        backup_root: backup_root.to_string_lossy().to_string(),
        snapshots,
    })
}

fn delete_local_backup_snapshot(
    library_root: &Path,
    snapshot_id: &str,
) -> Result<LocalBackupSnapshot, String> {
    validate_backup_snapshot_id(snapshot_id)?;
    let backup_root = local_backup_root_path(library_root)?;
    if !backup_root.is_dir() {
        return Err(format!("Backup snapshot was not found: {snapshot_id}"));
    }
    if fs::symlink_metadata(&backup_root)
        .map_err(|error| format!("Failed to inspect backup folder: {error}"))?
        .file_type()
        .is_symlink()
    {
        return Err("Backup folder cannot be a symbolic link.".to_string());
    }
    validate_local_backup_marker(&backup_root, library_root)?;

    let snapshots_root = backup_root.join("snapshots");
    if !snapshots_root.is_dir() {
        return Err(format!("Backup snapshot was not found: {snapshot_id}"));
    }
    if fs::symlink_metadata(&snapshots_root)
        .map_err(|error| format!("Failed to inspect snapshots folder: {error}"))?
        .file_type()
        .is_symlink()
    {
        return Err("Snapshots folder cannot be a symbolic link.".to_string());
    }

    let snapshot_root = snapshots_root.join(snapshot_id);
    let metadata = fs::symlink_metadata(&snapshot_root)
        .map_err(|_| format!("Backup snapshot was not found: {snapshot_id}"))?;
    if metadata.file_type().is_symlink() {
        return Err("Backup snapshot cannot be a symbolic link.".to_string());
    }
    if !metadata.is_dir() {
        return Err(format!("Backup snapshot was not found: {snapshot_id}"));
    }

    let canonical_snapshots_root = snapshots_root
        .canonicalize()
        .map_err(|error| format!("Failed to resolve snapshots folder: {error}"))?;
    let canonical_snapshot_root = snapshot_root
        .canonicalize()
        .map_err(|error| format!("Failed to resolve backup snapshot: {error}"))?;
    if canonical_snapshot_root.parent() != Some(canonical_snapshots_root.as_path()) {
        return Err("Backup snapshot path escapes the snapshots folder.".to_string());
    }

    let snapshot: LocalBackupSnapshot = read_json(&canonical_snapshot_root.join("snapshot.json"))?;
    if snapshot.schema_version != 1 || snapshot.id != snapshot_id {
        return Err("Backup snapshot metadata is inconsistent.".to_string());
    }
    fs::remove_dir_all(&canonical_snapshot_root)
        .map_err(|error| format!("Failed to delete backup snapshot: {error}"))?;
    Ok(snapshot)
}

fn backup_timestamp() -> Result<(u64, u128), String> {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Failed to create backup timestamp: {error}"))?;
    Ok((duration.as_millis() as u64, duration.as_nanos()))
}

fn new_backup_snapshot_id() -> Result<(String, u64), String> {
    let (created_at, nanos) = backup_timestamp()?;
    Ok((
        format!("snapshot-{nanos}-{}", std::process::id()),
        created_at,
    ))
}

fn new_restore_token() -> Result<String, String> {
    let (_, nanos) = backup_timestamp()?;
    Ok(format!("{nanos}-{}", std::process::id()))
}

fn validate_backup_snapshot_id(id: &str) -> Result<(), String> {
    if id.starts_with("snapshot-")
        && id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_')
    {
        Ok(())
    } else {
        Err(format!("Invalid backup snapshot id: {id}"))
    }
}

fn clean_backup_label(label: &str, automatic: bool) -> String {
    let trimmed = label.trim();
    let fallback = if automatic {
        "回退前自动备份"
    } else {
        "本地版本"
    };
    let source = if trimmed.is_empty() { fallback } else { trimmed };
    source.chars().take(120).collect()
}

fn relative_backup_path(root: &Path, path: &Path) -> Result<String, String> {
    let relative = path
        .strip_prefix(root)
        .map_err(|_| format!("Path {:?} is outside {:?}", path, root))?;
    let mut parts = Vec::new();
    for component in relative.components() {
        match component {
            std::path::Component::Normal(value) => parts.push(
                value
                    .to_str()
                    .ok_or_else(|| format!("Backup path is not valid UTF-8: {:?}", path))?
                    .to_string(),
            ),
            _ => return Err(format!("Backup path is unsafe: {:?}", path)),
        }
    }
    if parts.is_empty() {
        return Err("Backup path cannot be empty.".to_string());
    }
    Ok(parts.join("/"))
}

fn manifest_target(root: &Path, relative: &str) -> Result<PathBuf, String> {
    if relative.is_empty() || relative.contains('\\') {
        return Err(format!("Unsafe backup path: {relative}"));
    }
    let mut path = root.to_path_buf();
    for part in relative.split('/') {
        if part.is_empty() || part == "." || part == ".." {
            return Err(format!("Unsafe backup path: {relative}"));
        }
        path.push(part);
    }
    if !path.starts_with(root) {
        return Err(format!("Backup path escapes its root: {relative}"));
    }
    Ok(path)
}

fn collect_backup_tree(root: &Path) -> Result<(Vec<String>, Vec<(PathBuf, String)>), String> {
    fn visit(
        root: &Path,
        folder: &Path,
        directories: &mut Vec<String>,
        files: &mut Vec<(PathBuf, String)>,
    ) -> Result<(), String> {
        let mut entries = fs::read_dir(folder)
            .map_err(|error| format!("Failed to scan {:?}: {error}", folder))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Failed to scan {:?}: {error}", folder))?;
        entries.sort_by_key(|entry| entry.file_name().to_string_lossy().to_string());
        for entry in entries {
            let path = entry.path();
            let file_type = entry
                .file_type()
                .map_err(|error| format!("Failed to inspect {:?}: {error}", path))?;
            if file_type.is_symlink() {
                return Err(format!("Backup does not follow symbolic links: {:?}", path));
            }
            let relative = relative_backup_path(root, &path)?;
            if file_type.is_dir() {
                directories.push(relative);
                visit(root, &path, directories, files)?;
            } else if file_type.is_file() {
                files.push((path, relative));
            } else {
                return Err(format!("Unsupported file type in library: {:?}", path));
            }
        }
        Ok(())
    }

    let mut directories = Vec::new();
    let mut files = Vec::new();
    visit(root, root, &mut directories, &mut files)?;
    directories.sort();
    files.sort_by(|left, right| left.1.cmp(&right.1));
    Ok((directories, files))
}

fn copy_file_with_hash(source: &Path, target: &Path) -> Result<(u64, String), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
    }
    let mut reader = fs::File::open(source)
        .map_err(|error| format!("Failed to read {:?}: {error}", source))?;
    let mut writer = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(target)
        .map_err(|error| format!("Failed to create {:?}: {error}", target))?;
    let mut hasher = Sha256::new();
    let mut total = 0u64;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let count = reader
            .read(&mut buffer)
            .map_err(|error| format!("Failed to read {:?}: {error}", source))?;
        if count == 0 {
            break;
        }
        writer
            .write_all(&buffer[..count])
            .map_err(|error| format!("Failed to write {:?}: {error}", target))?;
        hasher.update(&buffer[..count]);
        total = total
            .checked_add(count as u64)
            .ok_or_else(|| "Backup file size overflowed.".to_string())?;
    }
    writer
        .sync_all()
        .map_err(|error| format!("Failed to flush {:?}: {error}", target))?;
    Ok((total, format!("{:x}", hasher.finalize())))
}

fn hash_file(path: &Path) -> Result<(u64, String), String> {
    let mut reader = fs::File::open(path)
        .map_err(|error| format!("Failed to verify {:?}: {error}", path))?;
    let mut hasher = Sha256::new();
    let mut total = 0u64;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let count = reader
            .read(&mut buffer)
            .map_err(|error| format!("Failed to verify {:?}: {error}", path))?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
        total = total
            .checked_add(count as u64)
            .ok_or_else(|| "Verified file size overflowed.".to_string())?;
    }
    Ok((total, format!("{:x}", hasher.finalize())))
}

fn write_json_synced<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    write_json(path, value)?;
    fs::OpenOptions::new()
        .write(true)
        .open(path)
        .and_then(|file| file.sync_all())
        .map_err(|error| format!("Failed to flush {:?}: {error}", path))
}

fn verify_backup_data(
    data_root: &Path,
    snapshot: &LocalBackupSnapshot,
    manifest: &LocalBackupManifest,
    progress: ProgressReporter<'_>,
    stage: &str,
) -> Result<(), String> {
    if snapshot.schema_version != 1
        || manifest.schema_version != 1
        || manifest.snapshot_id != snapshot.id
    {
        return Err("Backup metadata is inconsistent.".to_string());
    }
    if snapshot.file_count != manifest.files.len() {
        return Err("Backup file count does not match its manifest.".to_string());
    }
    let expected_total = manifest.files.iter().try_fold(0u64, |total, file| {
        total
            .checked_add(file.size)
            .ok_or_else(|| "Backup size overflowed.".to_string())
    })?;
    if expected_total != snapshot.total_bytes {
        return Err("Backup size does not match its manifest.".to_string());
    }
    let (actual_directories, actual_files) = collect_backup_tree(data_root)?;
    if actual_directories != manifest.directories {
        return Err("Backup directory list does not match its manifest.".to_string());
    }
    let actual_paths = actual_files
        .iter()
        .map(|(_, relative)| relative.clone())
        .collect::<Vec<_>>();
    let expected_paths = manifest
        .files
        .iter()
        .map(|file| file.path.clone())
        .collect::<Vec<_>>();
    if actual_paths != expected_paths {
        return Err("Backup file list does not match its manifest.".to_string());
    }
    let mut seen = HashSet::new();
    for (index, file) in manifest.files.iter().enumerate() {
        if !seen.insert(&file.path) {
            return Err(format!("Duplicate file in backup manifest: {}", file.path));
        }
        let path = manifest_target(data_root, &file.path)?;
        let (size, sha256) = hash_file(&path)?;
        if size != file.size || sha256 != file.sha256 {
            return Err(format!("Backup file failed verification: {}", file.path));
        }
        report_progress(
            progress,
            stage,
            index + 1,
            manifest.files.len(),
            &format!("校验文件 {}/{}", index + 1, manifest.files.len()),
            false,
            false,
        );
    }
    Ok(())
}

fn load_and_verify_backup_snapshot(
    snapshot_root: &Path,
    progress: ProgressReporter<'_>,
    stage: &str,
) -> Result<(LocalBackupSnapshot, LocalBackupManifest), String> {
    if fs::symlink_metadata(snapshot_root)
        .map_err(|error| format!("Failed to inspect backup snapshot: {error}"))?
        .file_type()
        .is_symlink()
    {
        return Err("Backup snapshot cannot be a symbolic link.".to_string());
    }
    let snapshot: LocalBackupSnapshot = read_json(&snapshot_root.join("snapshot.json"))?;
    let manifest: LocalBackupManifest = read_json(&snapshot_root.join("manifest.json"))?;
    validate_backup_snapshot_id(&snapshot.id)?;
    if snapshot_root.file_name().and_then(|value| value.to_str()) != Some(&snapshot.id) {
        return Err("Backup snapshot folder does not match its id.".to_string());
    }
    verify_backup_data(
        &snapshot_root.join("data"),
        &snapshot,
        &manifest,
        progress,
        stage,
    )?;
    Ok((snapshot, manifest))
}

fn copy_manifest_data(
    source_root: &Path,
    target_root: &Path,
    manifest: &LocalBackupManifest,
    progress: ProgressReporter<'_>,
    stage: &str,
) -> Result<(), String> {
    fs::create_dir_all(target_root)
        .map_err(|error| format!("Failed to create restore folder: {error}"))?;
    for directory in &manifest.directories {
        fs::create_dir_all(manifest_target(target_root, directory)?)
            .map_err(|error| format!("Failed to create restore directory: {error}"))?;
    }
    for (index, file) in manifest.files.iter().enumerate() {
        let source = manifest_target(source_root, &file.path)?;
        let target = manifest_target(target_root, &file.path)?;
        let (size, sha256) = copy_file_with_hash(&source, &target)?;
        if size != file.size || sha256 != file.sha256 {
            return Err(format!("Copied file failed verification: {}", file.path));
        }
        report_progress(
            progress,
            stage,
            index + 1,
            manifest.files.len(),
            &format!("复制文件 {}/{}", index + 1, manifest.files.len()),
            false,
            false,
        );
    }
    Ok(())
}

fn create_local_backup_snapshot(
    library_root: &Path,
    label: &str,
    automatic: bool,
    progress: ProgressReporter<'_>,
) -> Result<LocalBackupSnapshot, String> {
    let backup_root = ensure_local_backup_root(library_root)?;
    let snapshots_root = backup_root.join("snapshots");
    let (snapshot_id, created_at) = new_backup_snapshot_id()?;
    let final_root = snapshots_root.join(&snapshot_id);
    let staging_root = backup_root.join(format!(".staging-{snapshot_id}"));
    if final_root.exists() || staging_root.exists() {
        return Err("Backup snapshot id already exists.".to_string());
    }
    let result = (|| {
        report_progress(
            progress,
            "扫描资料库",
            0,
            0,
            "正在扫描资料库文件",
            false,
            false,
        );
        let (directories, files) = collect_backup_tree(library_root)?;
        let data_root = staging_root.join("data");
        fs::create_dir_all(&data_root)
            .map_err(|error| format!("Failed to create backup staging folder: {error}"))?;
        for directory in &directories {
            fs::create_dir_all(manifest_target(&data_root, directory)?)
                .map_err(|error| format!("Failed to create backup directory: {error}"))?;
        }
        let mut manifest_files = Vec::with_capacity(files.len());
        let mut total_bytes = 0u64;
        for (index, (source, relative)) in files.iter().enumerate() {
            let target = manifest_target(&data_root, relative)?;
            let (size, sha256) = copy_file_with_hash(source, &target)?;
            total_bytes = total_bytes
                .checked_add(size)
                .ok_or_else(|| "Backup size overflowed.".to_string())?;
            manifest_files.push(LocalBackupFile {
                path: relative.clone(),
                size,
                sha256,
            });
            report_progress(
                progress,
                "复制资料库",
                index + 1,
                files.len(),
                &format!("复制文件 {}/{}", index + 1, files.len()),
                false,
                false,
            );
        }
        let snapshot = LocalBackupSnapshot {
            schema_version: 1,
            id: snapshot_id.clone(),
            created_at,
            label: clean_backup_label(label, automatic),
            automatic,
            file_count: manifest_files.len(),
            total_bytes,
        };
        let manifest = LocalBackupManifest {
            schema_version: 1,
            snapshot_id: snapshot_id.clone(),
            directories,
            files: manifest_files,
        };
        write_json_synced(&staging_root.join("manifest.json"), &manifest)?;
        write_json_synced(&staging_root.join("snapshot.json"), &snapshot)?;
        verify_backup_data(
            &data_root,
            &snapshot,
            &manifest,
            progress,
            "校验备份",
        )?;
        fs::rename(&staging_root, &final_root)
            .map_err(|error| format!("Failed to finalize backup snapshot: {error}"))?;
        Ok(snapshot)
    })();
    if result.is_err() && staging_root.exists() {
        let _ = fs::remove_dir_all(&staging_root);
    }
    result
}

fn restore_work_path(
    library_root: &Path,
    token: &str,
    kind: &str,
) -> Result<PathBuf, String> {
    let parent = library_root
        .parent()
        .ok_or_else(|| "Library path has no parent.".to_string())?;
    let name = library_root
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Library folder name is invalid.".to_string())?;
    Ok(parent.join(format!(".{name}.apwiki-{kind}-{token}")))
}

fn validate_restore_work_path(
    library_root: &Path,
    work_path: &Path,
    kind: &str,
) -> Result<(), String> {
    if work_path.parent() != library_root.parent() {
        return Err("Restore work folder is outside the library parent.".to_string());
    }
    let library_name = library_root
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Library folder name is invalid.".to_string())?;
    let file_name = work_path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Restore work folder name is invalid.".to_string())?;
    let prefix = format!(".{library_name}.apwiki-{kind}-");
    if !file_name.starts_with(&prefix) {
        return Err("Restore work folder has an unexpected name.".to_string());
    }
    Ok(())
}

fn restore_local_backup_snapshot(
    library_root: &Path,
    snapshot_id: &str,
    progress: ProgressReporter<'_>,
) -> Result<LocalBackupRestoreResult, String> {
    validate_backup_snapshot_id(snapshot_id)?;
    let backup_root = ensure_local_backup_root(library_root)?;
    let snapshot_root = backup_root.join("snapshots").join(snapshot_id);
    if !snapshot_root.is_dir() || !snapshot_root.starts_with(backup_root.join("snapshots")) {
        return Err(format!("Backup snapshot was not found: {snapshot_id}"));
    }
    let (restored_snapshot, manifest) = load_and_verify_backup_snapshot(
        &snapshot_root,
        progress,
        "校验回退版本",
    )?;
    let safety_snapshot = create_local_backup_snapshot(
        library_root,
        &format!("回退到“{}”之前", restored_snapshot.label),
        true,
        progress,
    )?;
    let token = new_restore_token()?;
    let staging_root = restore_work_path(library_root, &token, "restore")?;
    let old_root = restore_work_path(library_root, &token, "rollback")?;
    validate_restore_work_path(library_root, &staging_root, "restore")?;
    validate_restore_work_path(library_root, &old_root, "rollback")?;
    if staging_root.exists() || old_root.exists() {
        return Err("Restore work folder already exists.".to_string());
    }
    let prepare_result = (|| {
        copy_manifest_data(
            &snapshot_root.join("data"),
            &staging_root,
            &manifest,
            progress,
            "准备回退数据",
        )?;
        verify_backup_data(
            &staging_root,
            &restored_snapshot,
            &manifest,
            progress,
            "校验回退数据",
        )
    })();
    if let Err(error) = prepare_result {
        let _ = fs::remove_dir_all(&staging_root);
        return Err(error);
    }

    let safety_root = backup_root
        .join("snapshots")
        .join(&safety_snapshot.id);
    let (_, safety_manifest) = load_and_verify_backup_snapshot(
        &safety_root,
        progress,
        "校验应急版本",
    )?;
    if let Err(error) = verify_backup_data(
        library_root,
        &safety_snapshot,
        &safety_manifest,
        progress,
        "确认当前资料未变化",
    ) {
        let _ = fs::remove_dir_all(&staging_root);
        return Err(format!(
            "Library changed while restore was being prepared; restore was cancelled: {error}"
        ));
    }

    let journal_path = backup_root.join("restore-journal.json");
    if journal_path.exists() {
        let _ = fs::remove_dir_all(&staging_root);
        return Err("Another restore operation requires recovery first.".to_string());
    }
    let mut journal = LocalBackupRestoreJournal {
        schema_version: 1,
        library_path: library_root.to_string_lossy().to_string(),
        snapshot_id: restored_snapshot.id.clone(),
        safety_snapshot_id: safety_snapshot.id.clone(),
        staging_path: staging_root.to_string_lossy().to_string(),
        old_path: old_root.to_string_lossy().to_string(),
        state: "prepared".to_string(),
    };
    write_json_synced(&journal_path, &journal)?;

    if let Err(error) = fs::rename(library_root, &old_root) {
        let _ = fs::remove_dir_all(&staging_root);
        let _ = fs::remove_file(&journal_path);
        return Err(format!("Failed to move current library before restore: {error}"));
    }
    journal.state = "old-moved".to_string();
    if let Err(error) = write_json_synced(&journal_path, &journal) {
        let recovery = recover_local_backup_restore(library_root, &backup_root);
        return Err(format!(
            "Failed to record restore state: {error}. Recovery: {}",
            recovery
                .map(|_| "completed".to_string())
                .unwrap_or_else(|failure| failure)
        ));
    }
    if let Err(error) = fs::rename(&staging_root, library_root) {
        let recovery = recover_local_backup_restore(library_root, &backup_root);
        return Err(format!(
            "Failed to activate restored library: {error}. Recovery: {}",
            recovery
                .map(|_| "completed".to_string())
                .unwrap_or_else(|failure| failure)
        ));
    }
    journal.state = "new-active".to_string();
    if let Err(error) = write_json_synced(&journal_path, &journal) {
        let recovery = recover_local_backup_restore(library_root, &backup_root);
        return Err(format!(
            "Failed to record activated restore: {error}. Recovery: {}",
            recovery
                .map(|_| "completed".to_string())
                .unwrap_or_else(|failure| failure)
        ));
    }
    if let Err(error) = verify_backup_data(
        library_root,
        &restored_snapshot,
        &manifest,
        progress,
        "验证已恢复资料库",
    ) {
        let recovery = recover_local_backup_restore(library_root, &backup_root);
        return Err(format!(
            "Restored library failed verification: {error}. Recovery: {}",
            recovery
                .map(|_| "completed".to_string())
                .unwrap_or_else(|failure| failure)
        ));
    }

    let mut cleanup_warnings = Vec::new();
    if old_root.exists() {
        if let Err(error) = fs::remove_dir_all(&old_root) {
            cleanup_warnings.push(format!("旧资料目录已保留在 {:?}：{error}", old_root));
        }
    }
    if let Err(error) = fs::remove_file(&journal_path) {
        cleanup_warnings.push(format!("恢复日志将在下次启动时继续清理：{error}"));
    }
    let cleanup_warning = (!cleanup_warnings.is_empty()).then(|| cleanup_warnings.join("；"));
    Ok(LocalBackupRestoreResult {
        restored_snapshot,
        safety_snapshot,
        cleanup_warning,
    })
}

fn recover_interrupted_local_backup_restore(library_dir: &str) -> Result<(), String> {
    if library_dir.trim().is_empty() {
        return Ok(());
    }
    let library_root = absolute_library_path(library_dir)?;
    let backup_root = local_backup_root_path(&library_root)?;
    if !backup_root.join("restore-journal.json").exists() {
        return Ok(());
    }
    if backup_root.exists() {
        validate_local_backup_marker(&backup_root, &library_root)?;
    }
    recover_local_backup_restore(&library_root, &backup_root)
}

fn recover_local_backup_restore(library_root: &Path, backup_root: &Path) -> Result<(), String> {
    let journal_path = backup_root.join("restore-journal.json");
    if !journal_path.is_file() {
        return Ok(());
    }
    let journal: LocalBackupRestoreJournal = read_json(&journal_path)?;
    if journal.schema_version != 1
        || path_key(Path::new(&journal.library_path)) != path_key(library_root)
    {
        return Err("Restore journal does not belong to this library.".to_string());
    }
    validate_backup_snapshot_id(&journal.snapshot_id)?;
    validate_backup_snapshot_id(&journal.safety_snapshot_id)?;
    let staging_root = PathBuf::from(&journal.staging_path);
    let old_root = PathBuf::from(&journal.old_path);
    validate_restore_work_path(library_root, &staging_root, "restore")?;
    validate_restore_work_path(library_root, &old_root, "rollback")?;
    for work_path in [&staging_root, &old_root] {
        if work_path.exists()
            && fs::symlink_metadata(work_path)
                .map_err(|error| format!("Failed to inspect restore work folder: {error}"))?
                .file_type()
                .is_symlink()
        {
            return Err("Restore work folder cannot be a symbolic link.".to_string());
        }
    }
    let snapshot_root = backup_root
        .join("snapshots")
        .join(&journal.snapshot_id);
    let live_matches_target = if library_root.is_dir() && snapshot_root.is_dir() {
        load_and_verify_backup_snapshot(&snapshot_root, None, "恢复校验")
            .and_then(|(snapshot, manifest)| {
                verify_backup_data(library_root, &snapshot, &manifest, None, "恢复校验")
            })
            .is_ok()
    } else {
        false
    };

    if live_matches_target {
        if old_root.exists() {
            let _ = fs::remove_dir_all(&old_root);
        }
        if staging_root.exists() {
            let _ = fs::remove_dir_all(&staging_root);
        }
        let _ = fs::remove_file(&journal_path);
        return Ok(());
    }

    if old_root.is_dir() {
        if library_root.exists() {
            let failed_root = restore_work_path(library_root, &new_restore_token()?, "failed")?;
            validate_restore_work_path(library_root, &failed_root, "failed")?;
            fs::rename(library_root, &failed_root)
                .map_err(|error| format!("Failed to isolate incomplete restore: {error}"))?;
            if let Err(error) = fs::rename(&old_root, library_root) {
                let _ = fs::rename(&failed_root, library_root);
                return Err(format!("Failed to restore original library: {error}"));
            }
            let _ = fs::remove_dir_all(&failed_root);
        } else {
            fs::rename(&old_root, library_root)
                .map_err(|error| format!("Failed to restore original library: {error}"))?;
        }
        if staging_root.exists() {
            let _ = fs::remove_dir_all(&staging_root);
        }
        fs::remove_file(&journal_path)
            .map_err(|error| format!("Failed to remove restore journal: {error}"))?;
        return Ok(());
    }

    if journal.state == "prepared" && library_root.is_dir() {
        if staging_root.exists() {
            fs::remove_dir_all(&staging_root)
                .map_err(|error| format!("Failed to clean restore staging: {error}"))?;
        }
        fs::remove_file(&journal_path)
            .map_err(|error| format!("Failed to remove restore journal: {error}"))?;
        return Ok(());
    }

    Err(format!(
        "Restore requires manual recovery. Safety snapshot: {}",
        journal.safety_snapshot_id
    ))
}

fn resolve_library_asset(root: &Path, asset_path: &str) -> Result<PathBuf, String> {
    let relative = Path::new(asset_path);
    if relative.is_absolute()
        || relative
            .components()
            .any(|component| matches!(component, std::path::Component::ParentDir))
    {
        return Err("Asset path must stay inside the library.".to_string());
    }
    let root = root
        .canonicalize()
        .map_err(|error| format!("Failed to locate library folder: {error}"))?;
    let path = root.join(relative);
    let path = path
        .canonicalize()
        .map_err(|error| format!("Failed to locate asset {:?}: {error}", path))?;
    if !path.starts_with(&root) {
        return Err("Asset path must stay inside the library.".to_string());
    }
    Ok(path)
}

fn is_supported_image_extension(ext: &str) -> bool {
    matches!(ext, "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg")
}

fn image_mime_type(path: &Path) -> Result<&'static str, String> {
    match path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => Ok("image/png"),
        Some("jpg") | Some("jpeg") => Ok("image/jpeg"),
        Some("webp") => Ok("image/webp"),
        Some("gif") => Ok("image/gif"),
        Some("svg") => Ok("image/svg+xml"),
        Some(ext) => Err(format!("Unsupported image type: {ext}")),
        None => Err("Icon file must have an image extension.".to_string()),
    }
}

fn import_image_asset(
    root: &Path,
    source_path: &str,
    target_dir: &str,
    prefix: &str,
) -> Result<String, String> {
    let source = PathBuf::from(source_path);
    if !source.is_file() {
        return Err(format!("Image file was not found: {source_path}"));
    }
    let ext = source
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .ok_or_else(|| "Image file must have an image extension.".to_string())?;
    if !is_supported_image_extension(&ext) {
        return Err(format!("Unsupported image type: {ext}"));
    }
    let stem = source
        .file_stem()
        .and_then(|value| value.to_str())
        .map(|value| sanitize_asset_stem(value))
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "image".to_string());
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Failed to create image timestamp: {error}"))?
        .as_millis();
    let prefix = sanitize_asset_stem(prefix);
    let relative = if prefix.is_empty() {
        format!("{target_dir}/{stamp}-{stem}.{ext}")
    } else {
        format!("{target_dir}/{prefix}-{stamp}-{stem}.{ext}")
    };
    let target = root.join(&relative);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
    }
    fs::copy(&source, &target)
        .map_err(|error| format!("Failed to copy image {:?}: {error}", source))?;
    Ok(relative)
}

fn sanitize_asset_stem(value: &str) -> String {
    value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
                ch
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_string()
}

fn is_supported_language(language: &str) -> bool {
    SUPPORTED_LANGUAGES.contains(&language)
}

fn file_stem_string(path: &Path) -> Option<String> {
    path.file_stem()
        .and_then(|value| value.to_str())
        .map(str::to_string)
}

fn file_name_string(path: &Path) -> Option<String> {
    path.file_name()
        .and_then(|value| value.to_str())
        .map(str::to_string)
}

fn language_code_from_path(path: &Path) -> Option<String> {
    let language = file_stem_string(path)?;
    if language == "pt" {
        Some("pt-PT".to_string())
    } else if is_supported_language(&language) {
        Some(language)
    } else {
        None
    }
}

fn json_files(dir: &Path) -> Result<Vec<PathBuf>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut files = fs::read_dir(dir)
        .map_err(|error| format!("Failed to read {:?}: {error}", dir))?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
        .collect::<Vec<_>>();
    files.sort();
    Ok(files)
}

fn child_folders(dir: &Path) -> Result<Vec<PathBuf>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut folders = fs::read_dir(dir)
        .map_err(|error| format!("Failed to read {:?}: {error}", dir))?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.is_dir())
        .collect::<Vec<_>>();
    folders.sort();
    Ok(folders)
}

fn report_progress(
    progress: ProgressReporter<'_>,
    stage: &str,
    current: usize,
    total: usize,
    message: &str,
    done: bool,
    failed: bool,
) {
    if let Some(report) = progress {
        report(stage, current, total, message.to_string(), done, failed);
    }
}

fn parallel_read<S, R, F>(
    sources: Vec<S>,
    stage: &str,
    progress: ProgressReporter<'_>,
    read: F,
) -> Result<Vec<(usize, R)>, String>
where
    S: Send,
    R: Send,
    F: Fn(S) -> Result<R, String> + Sync,
{
    let total = sources.len();
    if total == 0 {
        return Ok(Vec::new());
    }

    let workers = thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(4)
        .clamp(1, total);
    let queue = Arc::new(Mutex::new(
        sources
            .into_iter()
            .enumerate()
            .collect::<VecDeque<(usize, S)>>(),
    ));
    let cancelled = AtomicBool::new(false);
    let (sender, receiver) = mpsc::channel::<(usize, Result<R, String>)>();

    thread::scope(|scope| {
        for _ in 0..workers {
            let queue = Arc::clone(&queue);
            let sender = sender.clone();
            let cancelled = &cancelled;
            let read = &read;
            scope.spawn(move || loop {
                if cancelled.load(Ordering::Relaxed) {
                    break;
                }
                let job = {
                    let mut queue = queue
                        .lock()
                        .expect("parallel read queue should not be poisoned");
                    queue.pop_front()
                };
                let Some((index, source)) = job else {
                    break;
                };
                let result = read(source);
                let failed = result.is_err();
                if sender.send((index, result)).is_err() {
                    break;
                }
                if failed {
                    cancelled.store(true, Ordering::Relaxed);
                    break;
                }
            });
        }
        drop(sender);

        let mut completed = 0;
        let mut values = Vec::with_capacity(total);
        let mut first_error = None;
        for (index, result) in receiver {
            completed += 1;
            match result {
                Ok(value) => values.push((index, value)),
                Err(error) => {
                    if first_error.is_none() {
                        cancelled.store(true, Ordering::Relaxed);
                        first_error = Some(error);
                    }
                }
            }
            report_progress(
                progress,
                stage,
                completed,
                total,
                &format!("{stage} {completed}/{total}"),
                false,
                first_error.is_some(),
            );
        }
        if let Some(error) = first_error {
            Err(error)
        } else {
            values.sort_by_key(|(index, _)| *index);
            Ok(values)
        }
    })
}

fn object_without_keys(value: &Value, keys: &[&str]) -> Value {
    let object = value
        .as_object()
        .map(|source| {
            source
                .iter()
                .filter(|(key, _)| !keys.contains(&key.as_str()))
                .map(|(key, value)| (key.clone(), value.clone()))
                .collect::<Map<String, Value>>()
        })
        .unwrap_or_default();
    Value::Object(object)
}

fn shared_template_value(template: &Value) -> Value {
    object_without_keys(
        template,
        &[
            "name",
            "description",
            "fields",
            "markdownTemplate",
            "translations",
        ],
    )
}

fn shared_entry_value(entry: &Value) -> Value {
    object_without_keys(entry, &["title", "values", "translations"])
}

fn payload_from_keys(value: &Value, keys: &[&str]) -> Value {
    let mut payload = Map::new();
    if let Some(object) = value.as_object() {
        for key in keys {
            if let Some(field) = object.get(*key) {
                payload.insert((*key).to_string(), field.clone());
            }
        }
    }
    Value::Object(payload)
}

fn merge_payload(target: &mut Value, patch: &Value) -> Result<(), String> {
    let target = target
        .as_object_mut()
        .ok_or_else(|| "Language payload must be a JSON object.".to_string())?;
    let patch = patch
        .as_object()
        .ok_or_else(|| "Language payload must be a JSON object.".to_string())?;
    for (key, value) in patch {
        target.insert(key.clone(), value.clone());
    }
    Ok(())
}

fn translation_payload(value: &Value, language: &str) -> Result<Option<Value>, String> {
    let Some(translations) = value.get("translations") else {
        return Ok(None);
    };
    let translations = translations
        .as_object()
        .ok_or_else(|| "`translations` must be a JSON object.".to_string())?;
    let Some(payload) = translations.get(language) else {
        return Ok(None);
    };
    if !payload.is_object() {
        return Err(format!("Translation `{language}` must be a JSON object."));
    }
    Ok(Some(payload.clone()))
}

fn template_language_payloads(template: &Value) -> Result<Vec<(String, Value)>, String> {
    language_payloads(
        template,
        &["name", "description", "fields", "markdownTemplate"],
    )
}

fn entry_language_payloads(entry: &Value) -> Result<Vec<(String, Value)>, String> {
    language_payloads(entry, &["title", "values"])
}

fn language_payloads(value: &Value, default_keys: &[&str]) -> Result<Vec<(String, Value)>, String> {
    let mut payloads = Vec::new();
    for language in SUPPORTED_LANGUAGES {
        let mut payload = if language == DEFAULT_LANGUAGE {
            payload_from_keys(value, default_keys)
        } else {
            Value::Object(Map::new())
        };
        if let Some(translation) = translation_payload(value, language)? {
            merge_payload(&mut payload, &translation)?;
        }
        if language == DEFAULT_LANGUAGE
            || payload.as_object().is_some_and(|object| !object.is_empty())
        {
            payloads.push((language.to_string(), payload));
        }
    }
    Ok(payloads)
}

fn write_language_files(
    dir: &Path,
    payloads: Vec<(String, Value)>,
    shared_file_name: &str,
) -> Result<(), String> {
    let keep = payloads
        .iter()
        .map(|(language, _)| format!("{language}.json"))
        .collect::<Vec<_>>();
    for file in json_files(dir)? {
        let Some(file_name) = file_name_string(&file) else {
            continue;
        };
        if file_name == shared_file_name {
            continue;
        }
        if language_code_from_path(&file).is_some() && !keep.contains(&file_name) {
            fs::remove_file(&file)
                .map_err(|error| format!("Failed to delete {:?}: {error}", file))?;
        }
    }
    for (language, payload) in payloads {
        write_json(&dir.join(format!("{language}.json")), &payload)?;
    }
    Ok(())
}

enum TemplateReadSource {
    Folder(PathBuf),
    LegacyFile(PathBuf),
}

struct TemplateReadResult {
    id: String,
    value: Value,
    folder_backed: bool,
}

fn read_templates_with_progress(
    templates_dir: &Path,
    progress: ProgressReporter<'_>,
) -> Result<Vec<Value>, String> {
    if !templates_dir.exists() {
        return Ok(Vec::new());
    }
    report_progress(
        progress,
        "扫描知识类型",
        0,
        0,
        "正在扫描知识类型",
        false,
        false,
    );
    let mut sources = Vec::new();
    for folder in child_folders(templates_dir)? {
        sources.push(TemplateReadSource::Folder(folder));
    }
    for file in json_files(templates_dir)? {
        sources.push(TemplateReadSource::LegacyFile(file));
    }
    report_progress(
        progress,
        "读取知识类型",
        0,
        sources.len(),
        &format!("读取知识类型 0/{}", sources.len()),
        false,
        false,
    );
    let results = parallel_read(sources, "读取知识类型", progress, |source| match source {
        TemplateReadSource::Folder(folder) => {
            let value = read_template_folder(&folder)?;
            let id = value
                .get("id")
                .and_then(Value::as_str)
                .ok_or_else(|| format!("Template {:?} is missing id.", folder))?
                .to_string();
            Ok(TemplateReadResult {
                id,
                value,
                folder_backed: true,
            })
        }
        TemplateReadSource::LegacyFile(file) => {
            let mut value = read_json::<Value>(&file)?;
            let id = ensure_id_from_path(&mut value, &file)?;
            Ok(TemplateReadResult {
                id,
                value,
                folder_backed: false,
            })
        }
    })?;
    let folder_ids = results
        .iter()
        .filter_map(|(_, result)| result.folder_backed.then_some(result.id.clone()))
        .collect::<HashSet<_>>();
    Ok(results
        .into_iter()
        .filter_map(|(_, result)| {
            if !result.folder_backed && folder_ids.contains(&result.id) {
                None
            } else {
                Some(result.value)
            }
        })
        .collect())
}

fn read_template_folder(folder: &Path) -> Result<Value, String> {
    let template_path = folder.join("template.json");
    let mut template = if template_path.exists() {
        read_json::<Value>(&template_path)?
    } else {
        Value::Object(Map::new())
    };
    ensure_id_from_path(&mut template, folder)?;
    apply_language_files(
        &mut template,
        folder,
        &["name", "description", "fields", "markdownTemplate"],
    )?;
    Ok(template)
}

fn read_entry_folder(folder: &Path, template_id: &str) -> Result<Value, String> {
    let entry_path = folder.join("entry.json");
    let mut entry = if entry_path.exists() {
        read_json::<Value>(&entry_path)?
    } else {
        Value::Object(Map::new())
    };
    ensure_id_from_path(&mut entry, folder)?;
    set_string_if_missing(&mut entry, "templateId", template_id.to_string());
    apply_language_files(&mut entry, folder, &["title", "values"])?;
    Ok(entry)
}

fn apply_language_files(
    value: &mut Value,
    dir: &Path,
    default_keys: &[&str],
) -> Result<(), String> {
    let files = json_files(dir)?;
    let legacy_pt = dir.join("pt.json");
    let regional_pt = dir.join("pt-PT.json");
    if legacy_pt.exists() && regional_pt.exists() {
        let legacy: Value = read_json(&legacy_pt)?;
        let regional: Value = read_json(&regional_pt)?;
        if legacy != regional {
            return Err(format!(
                "Conflicting legacy pt.json and pt-PT.json in {:?}.",
                dir
            ));
        }
    }
    for file in files {
        if file == legacy_pt && regional_pt.exists() {
            continue;
        }
        let Some(language) = language_code_from_path(&file) else {
            continue;
        };
        let payload = read_json::<Value>(&file)?;
        if !payload.is_object() {
            return Err(format!(
                "Language file {:?} must contain a JSON object.",
                file
            ));
        }
        if language == DEFAULT_LANGUAGE {
            apply_default_language_payload(value, &payload, default_keys)?;
        }
        set_translation_payload(value, &language, payload)?;
    }
    Ok(())
}

fn apply_default_language_payload(
    value: &mut Value,
    payload: &Value,
    keys: &[&str],
) -> Result<(), String> {
    let object = value_as_object_mut(value)?;
    let payload = payload
        .as_object()
        .ok_or_else(|| "Language payload must be a JSON object.".to_string())?;
    for key in keys {
        if let Some(field) = payload.get(*key) {
            object.insert((*key).to_string(), field.clone());
        }
    }
    Ok(())
}

fn set_translation_payload(
    value: &mut Value,
    language: &str,
    payload: Value,
) -> Result<(), String> {
    let object = value_as_object_mut(value)?;
    if !object
        .get("translations")
        .is_some_and(|translations| translations.is_object())
    {
        object.insert("translations".to_string(), Value::Object(Map::new()));
    }
    let translations = object
        .get_mut("translations")
        .and_then(Value::as_object_mut)
        .ok_or_else(|| "`translations` must be a JSON object.".to_string())?;
    translations.insert(language.to_string(), payload);
    Ok(())
}

fn ensure_id_from_path(value: &mut Value, path: &Path) -> Result<String, String> {
    let fallback = file_stem_string(path)
        .or_else(|| {
            path.file_name()
                .and_then(|value| value.to_str())
                .map(str::to_string)
        })
        .ok_or_else(|| format!("Failed to infer id from {:?}", path))?;
    let object = value_as_object_mut(value)?;
    let id = object
        .get("id")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or(fallback);
    object.insert("id".to_string(), Value::String(id.clone()));
    Ok(id)
}

fn set_string_if_missing(value: &mut Value, key: &str, text: String) {
    if let Some(object) = value.as_object_mut() {
        if !object.contains_key(key) {
            object.insert(key.to_string(), Value::String(text));
        }
    }
}

fn value_as_object_mut(value: &mut Value) -> Result<&mut Map<String, Value>, String> {
    if !value.is_object() {
        *value = Value::Object(Map::new());
    }
    value
        .as_object_mut()
        .ok_or_else(|| "Expected JSON object.".to_string())
}

enum EntryReadSource {
    Folder {
        folder: PathBuf,
        template_id: String,
    },
    LegacyFile {
        file: PathBuf,
        template_id: String,
    },
}

struct EntryReadResult {
    template_id: String,
    id: String,
    value: Value,
    folder_backed: bool,
}

fn read_entries_with_progress(
    entries_dir: &Path,
    progress: ProgressReporter<'_>,
) -> Result<Vec<Value>, String> {
    if !entries_dir.exists() {
        return Ok(Vec::new());
    }
    report_progress(
        progress,
        "扫描知识条目",
        0,
        0,
        "正在扫描知识条目",
        false,
        false,
    );
    let mut sources = Vec::new();
    for template_dir in child_folders(entries_dir)? {
        let template_id = template_dir
            .file_name()
            .and_then(|value| value.to_str())
            .ok_or_else(|| format!("Failed to infer template id from {:?}", template_dir))?
            .to_string();
        for folder in child_folders(&template_dir)? {
            sources.push(EntryReadSource::Folder {
                folder,
                template_id: template_id.clone(),
            });
        }
        for file in json_files(&template_dir)? {
            sources.push(EntryReadSource::LegacyFile {
                file,
                template_id: template_id.clone(),
            });
        }
    }
    report_progress(
        progress,
        "读取知识条目",
        0,
        sources.len(),
        &format!("读取知识条目 0/{}", sources.len()),
        false,
        false,
    );
    let results = parallel_read(sources, "读取知识条目", progress, |source| match source {
        EntryReadSource::Folder {
            folder,
            template_id,
        } => {
            let value = read_entry_folder(&folder, &template_id)?;
            let id = value
                .get("id")
                .and_then(Value::as_str)
                .ok_or_else(|| format!("Entry {:?} is missing id.", folder))?
                .to_string();
            Ok(EntryReadResult {
                template_id,
                id,
                value,
                folder_backed: true,
            })
        }
        EntryReadSource::LegacyFile { file, template_id } => {
            let mut value = read_json::<Value>(&file)?;
            let id = ensure_id_from_path(&mut value, &file)?;
            set_string_if_missing(&mut value, "templateId", template_id.clone());
            Ok(EntryReadResult {
                template_id,
                id,
                value,
                folder_backed: false,
            })
        }
    })?;
    let mut folder_ids_by_template = HashMap::<String, HashSet<String>>::new();
    for (_, result) in &results {
        if result.folder_backed {
            folder_ids_by_template
                .entry(result.template_id.clone())
                .or_default()
                .insert(result.id.clone());
        }
    }
    Ok(results
        .into_iter()
        .filter_map(|(_, result)| {
            let duplicate_legacy = !result.folder_backed
                && folder_ids_by_template
                    .get(&result.template_id)
                    .is_some_and(|ids| ids.contains(&result.id));
            if duplicate_legacy {
                None
            } else {
                Some(result.value)
            }
        })
        .collect())
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<T, String> {
    let text =
        fs::read_to_string(path).map_err(|error| format!("Failed to read {:?}: {error}", path))?;
    serde_json::from_str(&text).map_err(|error| format!("Invalid JSON in {:?}: {error}", path))
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
    }
    let text = serde_json::to_string_pretty(value)
        .map_err(|error| format!("Failed to serialize JSON: {error}"))?;
    let mut file =
        fs::File::create(path).map_err(|error| format!("Failed to write {:?}: {error}", path))?;
    file.write_all(text.as_bytes())
        .map_err(|error| format!("Failed to write {:?}: {error}", path))
}

fn required_json_string(value: &Value, key: &str) -> Result<String, String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| format!("JSON field `{key}` is required."))
}

fn source_update_run_path(root: &Path, run_id: &str) -> Result<PathBuf, String> {
    validate_id(run_id)?;
    let path = root
        .join("source-updates")
        .join("runs")
        .join(run_id)
        .join("run.json");
    if !path.starts_with(root) {
        return Err("Source-update run path must stay inside the library.".to_string());
    }
    Ok(path)
}

fn supersede_source_update_runs(root: &Path, completed_at: &str) -> Result<(), String> {
    let runs_dir = root.join("source-updates").join("runs");
    if !runs_dir.exists() {
        return Ok(());
    }
    for folder in child_folders(&runs_dir)? {
        let path = folder.join("run.json");
        if !path.exists() {
            continue;
        }
        let mut run: Value = read_json(&path)?;
        let status = run.get("status").and_then(Value::as_str);
        if status != Some("reviewing") && status != Some("baseline-pending") {
            continue;
        }
        let object = value_as_object_mut(&mut run)?;
        object.insert("status".to_string(), Value::String("superseded".to_string()));
        object.insert(
            "completedAt".to_string(),
            Value::String(completed_at.to_string()),
        );
        write_json(&path, &run)?;
    }
    Ok(())
}

fn promote_source_update_manifest(root: &Path, run_id: &str, run: &Value) -> Result<(), String> {
    let manifest_file = run
        .get("manifestFile")
        .and_then(Value::as_str)
        .unwrap_or("manifest.json");
    if manifest_file != "manifest.json" {
        return Err("Unsupported source-update manifest path.".to_string());
    }
    let source = root
        .join("source-updates")
        .join("runs")
        .join(run_id)
        .join(manifest_file);
    if !source.exists() || !source.starts_with(root) {
        return Err(format!("Source-update manifest not found: {:?}", source));
    }
    let target = root.join("source-updates").join("baseline.json");
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create {:?}: {error}", parent))?;
    }
    fs::copy(&source, &target)
        .map_err(|error| format!("Failed to promote source-update baseline: {error}"))?;
    Ok(())
}

fn verify_source_update_base(
    root: &Path,
    template_id: &str,
    entry_id: &str,
    expected_updated_at: Option<&str>,
) -> Result<(), String> {
    validate_id(template_id)?;
    validate_id(entry_id)?;
    let folder = root.join("entries").join(template_id).join(entry_id);
    if !folder.exists() {
        return if expected_updated_at.is_none() {
            Ok(())
        } else {
            Err("The entry was removed after this proposal was created.".to_string())
        };
    }
    let current = read_entry_folder(&folder, template_id)?;
    let current_updated_at = current.get("updatedAt").and_then(Value::as_str);
    if current_updated_at != expected_updated_at {
        return Err(
            "The entry changed after this proposal was created. Refresh the proposal before applying."
                .to_string(),
        );
    }
    Ok(())
}

fn validate_id(id: &str) -> Result<(), String> {
    let valid = !id.is_empty()
        && id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_');
    if valid {
        Ok(())
    } else {
        Err(format!("Invalid id: {id}"))
    }
}

fn sanitize_file_name(file_name: &str, fallback: &str) -> String {
    let raw = if file_name.trim().is_empty() {
        format!("{fallback}.md")
    } else {
        file_name.to_string()
    };
    let mut safe = raw
        .chars()
        .map(|ch| match ch {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => ch,
        })
        .collect::<String>();
    if !safe.to_lowercase().ends_with(".md") {
        safe.push_str(".md");
    }
    safe
}

fn sanitize_export_folder_name(name: &str, fallback: &str) -> String {
    let safe = name
        .trim()
        .chars()
        .map(|ch| match ch {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => ch,
        })
        .collect::<String>();
    let safe = safe.trim_matches([' ', '.']);
    if safe.is_empty() { fallback.to_string() } else { safe.to_string() }
}

fn resolve_entry_export_assets(
    library_root: &Path,
    template_id: &str,
    entry_id: &str,
    asset_paths: Vec<String>,
) -> Result<Vec<(PathBuf, PathBuf)>, String> {
    if asset_paths.is_empty() {
        return Ok(Vec::new());
    }
    let entry_root = library_root
        .join("entries")
        .join(template_id)
        .join(entry_id)
        .canonicalize()
        .map_err(|error| format!("Failed to resolve entry assets: {error}"))?;
    let mut assets = Vec::new();
    for asset_path in HashSet::<String>::from_iter(asset_paths) {
        let source = library_root.join(&asset_path).canonicalize()
            .map_err(|error| format!("Failed to resolve asset {asset_path}: {error}"))?;
        if !source.is_file() || !source.starts_with(&entry_root) {
            return Err(format!("Asset is outside the exported entry: {asset_path}"));
        }
        let relative = source.strip_prefix(&entry_root)
            .map_err(|_| format!("Invalid entry asset: {asset_path}"))?
            .to_path_buf();
        assets.push((source, relative));
    }
    Ok(assets)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::{Arc, Mutex};

    #[test]
    fn imports_hashed_ai_proposal_assets_inside_entry_scope() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("test timestamp should resolve")
            .as_nanos();
        let root = std::env::temp_dir().join(format!("apwiki-ai-assets-{stamp}"));
        let proposal_root = std::env::temp_dir().join(format!("apwiki-ai-proposal-{stamp}"));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&proposal_root);
        fs::create_dir_all(proposal_root.join("assets"))
            .expect("proposal assets should be created");
        fs::write(proposal_root.join("proposal.json"), "{}")
            .expect("proposal should be created");
        let source = proposal_root.join("assets").join("idle.png");
        fs::write(&source, [137u8, 80, 78, 71, 1, 2, 3])
            .expect("proposal frame should be created");
        let (size, sha256) = hash_file(&source).expect("proposal frame should hash");
        let target_path = "entries/actor/entity/assets/StateMachine/idle.png";
        let imported = import_ai_proposal_assets(
            root.to_string_lossy().to_string(),
            proposal_root.join("proposal.json").to_string_lossy().to_string(),
            vec![AiProposalAssetImport {
                id: "idle-frame".to_string(),
                entry_id: "entity".to_string(),
                source_path: "assets/idle.png".to_string(),
                target_path: target_path.to_string(),
                sha256,
                size,
            }],
        )
        .expect("proposal frame should import");
        assert_eq!(imported, vec![target_path.to_string()]);
        assert_eq!(
            fs::read(root.join(target_path)).expect("imported frame should exist"),
            [137u8, 80, 78, 71, 1, 2, 3]
        );
        assert!(validate_relative_asset_path("../escape.png", false).is_err());
        assert!(validate_relative_asset_path("assets/outside.png", true).is_err());
        fs::remove_dir_all(root).expect("test library should be cleaned");
        fs::remove_dir_all(proposal_root).expect("test proposal should be cleaned");
    }

    #[test]
    fn saves_loads_and_exports_library_files() {
        let root = std::env::temp_dir().join(format!("apwiki-desktop-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let library_dir = root.to_string_lossy().to_string();

        save_template(
            library_dir.clone(),
            json!({
                "id": "tile",
                "name": "瓦片",
                "description": "中文简介",
                "fields": [],
                "markdownTemplate": "# {{name}}",
                "translations": {
                    "en": {
                        "name": "Tile",
                        "description": "English description",
                        "fields": [],
                        "markdownTemplate": "# {{name}}"
                    }
                }
            }),
        )
        .expect("template should be saved");

        save_entry(
            library_dir.clone(),
            json!({
                "id": "entry-1",
                "templateId": "tile",
                "title": "攻击_近战_单体",
                "values": { "name": "攻击_近战_单体" },
                "translations": {
                    "en": {
                        "title": "Melee Attack",
                        "values": { "name": "Melee Attack" }
                    }
                }
            }),
        )
        .expect("entry should be saved");

        let export_dir = root.join("selected-exports");
        let binary_export = save_export_file(
            root.join("selected-exports")
                .join("wiki.xlsx")
                .to_string_lossy()
                .to_string(),
            general_purpose::STANDARD.encode([0u8, 1, 2, 3]),
        )
        .expect("binary export should be written");
        let source_icon = root.join("source-icon.png");
        fs::write(&source_icon, [137, 80, 78, 71]).expect("test icon should be written");
        let icon_asset = import_template_icon(
            library_dir.clone(),
            "tile".to_string(),
            source_icon.to_string_lossy().to_string(),
        )
        .expect("icon should be imported");
        let icon_data_url = read_library_asset(library_dir.clone(), icon_asset.clone())
            .expect("icon should be readable");
        let source_frame = root.join("source-frame.svg");
        fs::write(
            &source_frame,
            r#"<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>"#,
        )
        .expect("test frame should be written");
        let frame_assets = import_entry_images(
            library_dir.clone(),
            "tile".to_string(),
            "entry-1".to_string(),
            "preview".to_string(),
            vec![source_frame.to_string_lossy().to_string()],
        )
        .expect("entry image should be imported");
        let frame_data_url = read_library_asset(library_dir.clone(), frame_assets[0].clone())
            .expect("entry image should be readable");
        let asset_relative = Path::new(&frame_assets[0])
            .strip_prefix(Path::new("entries").join("tile").join("entry-1"))
            .expect("entry asset should have a relative export path")
            .to_path_buf();
        let package_markdown = format!(
            "# 攻击\n\n![图标]({})",
            asset_relative.to_string_lossy().replace('\\', "/")
        );
        let package_export = export_entry_package_blocking(
            library_dir.clone(),
            "tile".to_string(),
            "entry-1".to_string(),
            vec!["瓦片".to_string(), "攻击_近战_单体".to_string()],
            "攻击_近战_单体.md".to_string(),
            package_markdown.clone(),
            frame_assets.clone(),
            export_dir.to_string_lossy().to_string(),
        )
        .expect("entry package should be exported");
        assert!(export_entry_package_blocking(
            library_dir.clone(),
            "tile".to_string(),
            "entry-1".to_string(),
            vec!["越界测试".to_string()],
            "entry.md".to_string(),
            "# Entry".to_string(),
            vec![icon_asset.clone()],
            export_dir.to_string_lossy().to_string(),
        )
        .is_err());
        assert!(!export_dir.join("越界测试").exists());

        let loaded = load_library_state(library_dir, None).expect("library should load");
        assert_eq!(loaded.templates.len(), 1);
        assert_eq!(loaded.entries.len(), 1);
        assert!(loaded.initialized);
        assert_eq!(loaded.templates[0]["name"], "瓦片");
        assert_eq!(loaded.templates[0]["translations"]["en"]["name"], "Tile");
        assert_eq!(loaded.entries[0]["title"], "攻击_近战_单体");
        assert_eq!(
            loaded.entries[0]["translations"]["en"]["title"],
            "Melee Attack"
        );
        assert_eq!(
            fs::read(binary_export).expect("binary export should be readable"),
            vec![0u8, 1, 2, 3]
        );
        assert!(!root.join("templates").join("tile.json").exists());
        assert!(root
            .join("templates")
            .join("tile")
            .join("template.json")
            .exists());
        assert!(root.join("templates").join("tile").join("zh.json").exists());
        assert!(root.join("templates").join("tile").join("en.json").exists());
        let shared_template =
            read_json::<Value>(&root.join("templates").join("tile").join("template.json"))
                .expect("shared template json should load");
        assert!(shared_template.get("translations").is_none());
        assert!(shared_template.get("name").is_none());
        assert!(root.join("entries").join("tile").join("entry-1").is_dir());
        assert!(root
            .join("entries")
            .join("tile")
            .join("entry-1")
            .join("entry.json")
            .exists());
        assert!(root
            .join("entries")
            .join("tile")
            .join("entry-1")
            .join("zh.json")
            .exists());
        assert!(root
            .join("entries")
            .join("tile")
            .join("entry-1")
            .join("en.json")
            .exists());
        let shared_entry = read_json::<Value>(
            &root
                .join("entries")
                .join("tile")
                .join("entry-1")
                .join("entry.json"),
        )
        .expect("shared entry json should load");
        assert!(shared_entry.get("translations").is_none());
        assert!(shared_entry.get("values").is_none());
        assert!(shared_entry.get("title").is_none());
        assert!(root.join(icon_asset).exists());
        assert!(icon_data_url.starts_with("data:image/png;base64,"));
        assert!(root.join(&frame_assets[0]).exists());
        assert!(frame_assets[0].starts_with("entries/tile/entry-1/assets/preview/"));
        assert!(frame_data_url.starts_with("data:image/svg+xml;base64,"));
        let package_export = PathBuf::from(package_export);
        assert_eq!(
            fs::read_to_string(package_export.join("攻击_近战_单体.md"))
                .expect("packaged markdown should be readable"),
            package_markdown
        );
        assert_eq!(
            fs::read(package_export.join(&asset_relative))
                .expect("packaged asset should be readable"),
            fs::read(root.join(&frame_assets[0])).expect("source asset should be readable")
        );

        fs::remove_dir_all(root).expect("test library should be cleaned");
    }

    #[test]
    fn reports_library_load_progress_and_json_errors() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-progress-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let library_dir = root.to_string_lossy().to_string();
        save_template(
            library_dir.clone(),
            json!({
                "id": "tile",
                "name": "瓦片",
                "description": "",
                "fields": [],
                "markdownTemplate": ""
            }),
        )
        .expect("template should be saved");
        save_entry(
            library_dir.clone(),
            json!({
                "id": "entry-1",
                "templateId": "tile",
                "title": "测试",
                "values": {}
            }),
        )
        .expect("entry should be saved");

        let events = Arc::new(Mutex::new(Vec::<String>::new()));
        let events_for_reporter = Arc::clone(&events);
        let reporter = move |stage: &str,
                             current: usize,
                             total: usize,
                             _message: String,
                             done: bool,
                             failed: bool| {
            events_for_reporter.lock().unwrap().push(format!(
                "{stage}:{current}/{total}:done={done}:failed={failed}"
            ));
        };
        let loaded = load_library_state(library_dir.clone(), Some(&reporter))
            .expect("library should load with progress");
        assert_eq!(loaded.templates.len(), 1);
        assert_eq!(loaded.entries.len(), 1);
        let events = events.lock().unwrap();
        assert!(events.iter().any(|event| event.starts_with("读取知识类型:")));
        assert!(events.iter().any(|event| event.starts_with("读取知识条目:")));
        assert!(events
            .iter()
            .any(|event| event == "完成加载:1/1:done=true:failed=false"));

        let broken_root = std::env::temp_dir().join(format!(
            "apwiki-progress-broken-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&broken_root);
        fs::create_dir_all(broken_root.join("templates").join("broken"))
            .expect("broken template folder should be created");
        fs::write(
            broken_root.join("templates").join("broken").join("template.json"),
            "{",
        )
        .expect("broken json should be written");
        let error = load_library_state(broken_root.to_string_lossy().to_string(), None)
            .expect_err("broken json should fail loading");
        assert!(error.contains("Invalid JSON"));

        fs::remove_dir_all(root).expect("test library should be cleaned");
        fs::remove_dir_all(broken_root).expect("broken test library should be cleaned");
    }

    #[test]
    fn applies_local_source_update_after_base_check() {
        let root =
            std::env::temp_dir().join(format!("apwiki-source-update-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let library_dir = root.to_string_lossy().to_string();
        let current = json!({
            "id": "entry-1",
            "templateId": "apc-function",
            "title": "旧标题",
            "values": { "ID": "function-1", "FunctionDescription": "旧说明" },
            "groupIds": [],
            "createdAt": "2026-01-01T00:00:00.000Z",
            "updatedAt": "2026-01-01T00:00:00.000Z"
        });
        save_entry(library_dir.clone(), current.clone()).expect("entry should be saved");

        let run_dir = root.join("source-updates").join("runs").join("run-test");
        fs::create_dir_all(&run_dir).expect("run folder should be created");
        write_json(
            &run_dir.join("manifest.json"),
            &json!({ "schemaVersion": 1, "files": [] }),
        )
        .expect("manifest should be saved");
        write_json(
            &run_dir.join("run.json"),
            &json!({
                "schemaVersion": 1,
                "id": "run-test",
                "runType": "changes",
                "status": "reviewing",
                "createdAt": "2026-01-02T00:00:00.000Z",
                "sourceRoot": "F:\\UnityProject\\AbyaPB",
                "libraryRoot": library_dir,
                "manifestFile": "manifest.json",
                "summary": {
                    "totalFiles": 1,
                    "added": 0,
                    "modified": 1,
                    "removed": 0,
                    "mappedEntries": 1,
                    "unmappedChanges": 0,
                    "byKind": { "apc-function": 1 }
                },
                "proposals": [{
                    "id": "proposal-1",
                    "kind": "apc-function",
                    "changeType": "modified",
                    "status": "pending",
                    "aiStatus": "ready",
                    "sourcePath": "Assets/SO/APC/Function/Test.asset",
                    "title": "更新测试",
                    "summary": "测试",
                    "evidence": [],
                    "baseUpdatedAt": "2026-01-01T00:00:00.000Z",
                    "currentEntry": current
                }]
            }),
        )
        .expect("run should be saved");

        let runs = load_source_update_runs(library_dir.clone()).expect("runs should load");
        assert_eq!(runs.len(), 1);
        let next = json!({
            "id": "entry-1",
            "templateId": "apc-function",
            "title": "新标题",
            "values": { "ID": "function-1", "FunctionDescription": "新说明" },
            "groupIds": [],
            "createdAt": "2026-01-01T00:00:00.000Z",
            "updatedAt": "2026-01-03T00:00:00.000Z"
        });
        let resolved = resolve_source_update_proposal(
            library_dir.clone(),
            "run-test".to_string(),
            "proposal-1".to_string(),
            "apply".to_string(),
            Some(next),
            "2026-01-03T00:00:00.000Z".to_string(),
        )
        .expect("proposal should apply");
        assert_eq!(resolved["status"], "completed");
        assert_eq!(resolved["proposals"][0]["status"], "applied");
        assert!(root.join("source-updates").join("baseline.json").exists());

        let loaded = load_library_state(library_dir, None).expect("library should reload");
        assert_eq!(loaded.entries[0]["title"], "新标题");
        assert_eq!(loaded.entries[0]["values"]["FunctionDescription"], "新说明");
        fs::remove_dir_all(root).expect("source-update test library should be cleaned");
    }

    #[test]
    fn accepts_source_move_without_rewriting_the_entry() {
        let root =
            std::env::temp_dir().join(format!("apwiki-source-move-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let library_dir = root.to_string_lossy().to_string();
        let current = json!({
            "id": "tile-1",
            "templateId": "tile",
            "title": "MovedTile",
            "values": { "Namespace": "AbyaPB", "name": "MovedTile" },
            "groupIds": ["World"],
            "createdAt": "2026-01-01T00:00:00.000Z",
            "updatedAt": "2026-01-01T00:00:00.000Z"
        });
        save_entry(library_dir.clone(), current.clone()).expect("entry should be saved");

        let run_dir = root.join("source-updates").join("runs").join("run-move");
        fs::create_dir_all(&run_dir).expect("run folder should be created");
        write_json(
            &run_dir.join("manifest.json"),
            &json!({ "schemaVersion": 1, "files": [] }),
        )
        .expect("manifest should be saved");
        write_json(
            &run_dir.join("run.json"),
            &json!({
                "schemaVersion": 1,
                "id": "run-move",
                "runType": "changes",
                "status": "reviewing",
                "createdAt": "2026-01-02T00:00:00.000Z",
                "manifestFile": "manifest.json",
                "proposals": [{
                    "id": "proposal-move",
                    "kind": "tile",
                    "changeType": "moved",
                    "status": "pending",
                    "aiStatus": "ready",
                    "sourcePath": "Assets/SO/Tile/CustomTile/New/MovedTile.asset",
                    "title": "MovedTile",
                    "summary": "目录移动",
                    "evidence": [],
                    "currentEntry": current
                }]
            }),
        )
        .expect("run should be saved");

        let resolved = resolve_source_update_proposal(
            library_dir.clone(),
            "run-move".to_string(),
            "proposal-move".to_string(),
            "apply".to_string(),
            None,
            "2026-01-03T00:00:00.000Z".to_string(),
        )
        .expect("move should be accepted without an entry payload");
        assert_eq!(resolved["status"], "completed");
        assert_eq!(resolved["proposals"][0]["status"], "applied");

        let loaded = load_library_state(library_dir, None).expect("library should reload");
        assert_eq!(loaded.entries[0]["title"], "MovedTile");
        assert_eq!(
            loaded.entries[0]["updatedAt"],
            "2026-01-01T00:00:00.000Z"
        );
        fs::remove_dir_all(root).expect("source move test library should be cleaned");
    }

    #[test]
    fn saves_source_update_targets_and_supersedes_review_runs() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-source-config-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let library_dir = root.to_string_lossy().to_string();
        let run_dir = root
            .join("source-updates")
            .join("runs")
            .join("run-review");
        fs::create_dir_all(&run_dir).expect("review run folder should be created");
        write_json(
            &run_dir.join("run.json"),
            &json!({
                "schemaVersion": 1,
                "id": "run-review",
                "runType": "changes",
                "status": "reviewing",
                "createdAt": "2026-01-02T00:00:00.000Z",
                "proposals": []
            }),
        )
        .expect("review run should be saved");
        let baseline_dir = root
            .join("source-updates")
            .join("runs")
            .join("run-baseline");
        fs::create_dir_all(&baseline_dir).expect("baseline run folder should be created");
        write_json(
            &baseline_dir.join("run.json"),
            &json!({
                "schemaVersion": 1,
                "id": "run-baseline",
                "runType": "baseline",
                "status": "baseline-pending",
                "createdAt": "2026-01-01T00:00:00.000Z",
                "proposals": []
            }),
        )
        .expect("baseline run should be saved");

        let config = json!({
            "schemaVersion": 1,
            "updatedAt": "2026-01-03T00:00:00.000Z",
            "targets": [{
                "templateId": "tile",
                "path": "Assets/SO/Tile/CustomTile"
            }]
        });
        let saved = save_source_update_config(library_dir.clone(), config.clone())
            .expect("source config should save");
        assert_eq!(saved, config);
        let loaded = load_source_update_config(library_dir.clone())
            .expect("source config should load");
        assert_eq!(loaded["targets"][0]["templateId"], "tile");
        let runs = load_source_update_runs(library_dir).expect("review runs should load");
        assert_eq!(runs[0]["status"], "superseded");
        assert_eq!(runs[0]["completedAt"], "2026-01-03T00:00:00.000Z");
        assert_eq!(runs[1]["status"], "superseded");

        fs::remove_dir_all(root).expect("source config test library should be cleaned");
    }

    #[test]
    fn batch_source_update_actions_control_baseline_promotion() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-source-batch-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let library_dir = root.to_string_lossy().to_string();
        let update_root = root.join("source-updates");
        fs::create_dir_all(&update_root).expect("source-update folder should be created");
        write_json(&update_root.join("baseline.json"), &json!({ "marker": "old" }))
            .expect("old baseline should be saved");

        for run_id in ["run-abandon", "run-ignore"] {
            let run_dir = update_root.join("runs").join(run_id);
            fs::create_dir_all(&run_dir).expect("batch run folder should be created");
            write_json(
                &run_dir.join("manifest.json"),
                &json!({ "marker": run_id }),
            )
            .expect("batch manifest should be saved");
            write_json(
                &run_dir.join("run.json"),
                &json!({
                    "schemaVersion": 1,
                    "id": run_id,
                    "runType": "changes",
                    "status": "reviewing",
                    "manifestFile": "manifest.json",
                    "createdAt": "2026-01-01T00:00:00.000Z",
                    "proposals": [{
                        "id": "proposal-1",
                        "status": "pending"
                    }]
                }),
            )
            .expect("batch run should be saved");
        }

        let abandoned = resolve_source_update_run_batch(
            library_dir.clone(),
            "run-abandon".to_string(),
            "abandon".to_string(),
            "2026-01-02T00:00:00.000Z".to_string(),
            None,
        )
        .expect("review run should be abandoned");
        assert_eq!(abandoned["status"], "abandoned");
        assert_eq!(abandoned["proposals"][0]["status"], "pending");
        let baseline: Value = read_json(&update_root.join("baseline.json"))
            .expect("baseline should remain readable");
        assert_eq!(baseline["marker"], "old");

        let ignored = resolve_source_update_run_batch(
            library_dir,
            "run-ignore".to_string(),
            "ignore-all".to_string(),
            "2026-01-03T00:00:00.000Z".to_string(),
            None,
        )
        .expect("review run should be ignored");
        assert_eq!(ignored["status"], "completed");
        assert_eq!(ignored["proposals"][0]["status"], "ignored");
        let baseline: Value = read_json(&update_root.join("baseline.json"))
            .expect("promoted baseline should be readable");
        assert_eq!(baseline["marker"], "run-ignore");

        fs::remove_dir_all(root).expect("source batch test library should be cleaned");
    }

    #[test]
    fn batch_applies_only_ready_source_updates_and_keeps_review_open() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-source-apply-ready-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let library_dir = root.to_string_lossy().to_string();
        let current = json!({
            "id": "entry-ready",
            "templateId": "tile",
            "title": "旧瓦片",
            "values": { "ID": 1 },
            "groupIds": [],
            "createdAt": "2026-01-01T00:00:00.000Z",
            "updatedAt": "2026-01-01T00:00:00.000Z"
        });
        save_entry(library_dir.clone(), current.clone()).expect("entry should be saved");

        let update_root = root.join("source-updates");
        let run_dir = update_root.join("runs").join("run-apply-ready");
        fs::create_dir_all(&run_dir).expect("run folder should be created");
        write_json(&update_root.join("baseline.json"), &json!({ "marker": "old" }))
            .expect("old baseline should be saved");
        write_json(
            &run_dir.join("manifest.json"),
            &json!({ "marker": "run-apply-ready" }),
        )
        .expect("manifest should be saved");
        write_json(
            &run_dir.join("run.json"),
            &json!({
                "schemaVersion": 1,
                "id": "run-apply-ready",
                "runType": "changes",
                "status": "reviewing",
                "manifestFile": "manifest.json",
                "createdAt": "2026-01-02T00:00:00.000Z",
                "proposals": [
                    {
                        "id": "proposal-ready",
                        "status": "pending",
                        "aiStatus": "ready",
                        "changeType": "modified",
                        "baseUpdatedAt": "2026-01-01T00:00:00.000Z",
                        "currentEntry": current,
                        "proposedEntry": {
                            "id": "entry-ready",
                            "templateId": "tile",
                            "title": "新瓦片",
                            "values": { "ID": 2 },
                            "groupIds": [],
                            "createdAt": "2026-01-01T00:00:00.000Z",
                            "updatedAt": "2026-01-01T00:00:00.000Z"
                        }
                    },
                    {
                        "id": "proposal-review",
                        "status": "pending",
                        "aiStatus": "needs-review",
                        "changeType": "modified"
                    }
                ]
            }),
        )
        .expect("run should be saved");

        let resolved = resolve_source_update_run_batch(
            library_dir.clone(),
            "run-apply-ready".to_string(),
            "apply-ready".to_string(),
            "2026-01-03T00:00:00.000Z".to_string(),
            Some("批量审核员".to_string()),
        )
        .expect("ready proposal should apply");
        assert_eq!(resolved["status"], "reviewing");
        assert_eq!(resolved["proposals"][0]["status"], "applied");
        assert_eq!(resolved["proposals"][1]["status"], "pending");
        assert!(resolved.get("completedAt").is_none());
        let baseline: Value = read_json(&update_root.join("baseline.json"))
            .expect("baseline should remain readable");
        assert_eq!(baseline["marker"], "old");
        let loaded = load_library_state(library_dir, None).expect("library should reload");
        assert_eq!(loaded.entries[0]["title"], "新瓦片");
        assert_eq!(loaded.entries[0]["values"]["ID"], 2);
        assert_eq!(loaded.entries[0]["updatedBy"], "批量审核员");
        assert_eq!(loaded.entries[0]["updatedAt"], "2026-01-03T00:00:00.000Z");

        let mut remaining_ready = resolved;
        remaining_ready["proposals"][1]["aiStatus"] = Value::String("ready".to_string());
        remaining_ready["proposals"][1]["changeType"] = Value::String("moved".to_string());
        write_json(&run_dir.join("run.json"), &remaining_ready)
            .expect("remaining proposal should become ready");
        let completed = resolve_source_update_run_batch(
            root.to_string_lossy().to_string(),
            "run-apply-ready".to_string(),
            "apply-ready".to_string(),
            "2026-01-04T00:00:00.000Z".to_string(),
            None,
        )
        .expect("remaining ready proposal should apply");
        assert_eq!(completed["status"], "completed");
        assert_eq!(completed["proposals"][1]["status"], "applied");
        let baseline: Value = read_json(&update_root.join("baseline.json"))
            .expect("completed apply should promote the baseline");
        assert_eq!(baseline["marker"], "run-apply-ready");

        fs::remove_dir_all(root).expect("source apply-ready test library should be cleaned");
    }

    #[test]
    fn persists_navigation_links_and_advanced_filter_states() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-navigation-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let library_dir = root.to_string_lossy().to_string();
        let links = json!({
            "schemaVersion": 1,
            "rules": [{
                "id": "link-actor",
                "targetTemplateId": "nested-variable",
                "targetEntryId": "actor-entity",
                "aliases": { "zh": ["行动实体"] },
                "sourceTemplateIds": [],
                "enabled": true
            }]
        });
        let saved = save_navigation_links(library_dir.clone(), links.clone())
            .expect("navigation links should save");
        assert_eq!(saved, links);
        let loaded = load_library_state(library_dir, None)
            .expect("library with navigation links should load");
        assert_eq!(loaded.navigation_links, links);

        let settings: AppSettings = serde_json::from_value(json!({
            "editorName": "ABYA 编辑组",
            "advancedFilterStates": {
                "tile": { "sortKey": "id", "sortDirection": "asc" }
            }
        }))
        .expect("filter states should deserialize");
        let serialized = serde_json::to_value(settings)
            .expect("filter states should serialize");
        assert_eq!(serialized["editorName"], "ABYA 编辑组");
        assert_eq!(serialized["advancedFilterStates"]["tile"]["sortKey"], "id");

        fs::remove_dir_all(root).expect("navigation test library should be cleaned");
    }

    #[test]
    fn deletes_only_the_requested_local_backup_snapshot() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-local-backup-delete-test-{}",
            std::process::id()
        ));
        let backup_root = root
            .parent()
            .expect("backup test root should have a parent")
            .join(format!(
                "{}.apwiki-backups",
                root.file_name().unwrap().to_string_lossy()
            ));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&backup_root);
        fs::create_dir_all(&root).expect("test library should be created");
        write_json(
            &root.join(".apwiki-library.json"),
            &json!({ "initialized": true }),
        )
        .expect("library marker should be saved");
        fs::write(root.join("content.txt"), "version one").expect("content should be saved");

        let canonical_root = existing_library_root(&root.to_string_lossy())
            .expect("test library should resolve");
        let first = create_local_backup_snapshot(&canonical_root, "first", false, None)
            .expect("first backup should be created");
        fs::write(root.join("content.txt"), "version two").expect("content should change");
        let second = create_local_backup_snapshot(&canonical_root, "second", false, None)
            .expect("second backup should be created");

        let deleted = delete_local_backup_snapshot(&canonical_root, &first.id)
            .expect("requested backup should be deleted");
        assert_eq!(deleted.id, first.id);
        assert!(!backup_root.join("snapshots").join(&first.id).exists());
        assert!(backup_root.join("snapshots").join(&second.id).is_dir());
        assert_eq!(
            list_local_backup_state(&canonical_root)
                .expect("backup history should load")
                .snapshots
                .len(),
            1
        );
        assert_eq!(
            fs::read_to_string(root.join("content.txt")).expect("library content should remain"),
            "version two"
        );
        assert!(delete_local_backup_snapshot(&canonical_root, "../outside").is_err());

        fs::remove_dir_all(root).expect("test library should be cleaned");
        fs::remove_dir_all(backup_root).expect("backup test snapshots should be cleaned");
    }

    #[test]
    fn local_backups_restore_exactly_and_recover_interrupted_swaps() {
        let root = std::env::temp_dir().join(format!(
            "apwiki-local-backup-test-{}",
            std::process::id()
        ));
        let backup_root = root
            .parent()
            .expect("backup test root should have a parent")
            .join(format!(
                "{}.apwiki-backups",
                root.file_name().unwrap().to_string_lossy()
            ));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&backup_root);
        fs::create_dir_all(root.join("entries").join("tile").join("entry-1"))
            .expect("entry folder should be created");
        fs::create_dir_all(root.join("assets")).expect("asset folder should be created");
        fs::create_dir_all(root.join("empty-folder")).expect("empty folder should be created");
        write_json(
            &root.join(".apwiki-library.json"),
            &json!({ "initialized": true }),
        )
        .expect("library marker should be saved");
        fs::write(
            root.join("entries").join("tile").join("entry-1").join("entry.json"),
            "original entry",
        )
        .expect("entry should be saved");
        fs::write(root.join("assets").join("tile.bin"), [0u8, 1, 2, 3])
            .expect("asset should be saved");

        let canonical_root = existing_library_root(&root.to_string_lossy())
            .expect("test library should resolve");
        let snapshot = create_local_backup_snapshot(
            &canonical_root,
            "初始安全版本",
            false,
            None,
        )
        .expect("backup should be created and verified");

        fs::write(
            root.join("entries").join("tile").join("entry-1").join("entry.json"),
            "changed entry",
        )
        .expect("entry should change");
        fs::remove_file(root.join("assets").join("tile.bin"))
            .expect("asset should be removed");
        fs::write(root.join("new-file.txt"), "new data")
            .expect("new file should be created");

        let restored = restore_local_backup_snapshot(&canonical_root, &snapshot.id, None)
            .expect("verified backup should restore");
        assert_eq!(restored.restored_snapshot.id, snapshot.id);
        assert!(restored.safety_snapshot.automatic);
        assert_eq!(
            fs::read_to_string(
                root.join("entries").join("tile").join("entry-1").join("entry.json")
            )
            .expect("restored entry should be readable"),
            "original entry"
        );
        assert_eq!(
            fs::read(root.join("assets").join("tile.bin"))
                .expect("restored asset should be readable"),
            [0u8, 1, 2, 3]
        );
        assert!(!root.join("new-file.txt").exists());
        assert!(root.join("empty-folder").is_dir());
        assert_eq!(
            fs::read_to_string(
                backup_root
                    .join("snapshots")
                    .join(&restored.safety_snapshot.id)
                    .join("data")
                    .join("new-file.txt")
            )
            .expect("safety snapshot should retain pre-restore data"),
            "new data"
        );
        assert_eq!(
            list_local_backup_state(&canonical_root)
                .expect("backup history should load")
                .snapshots
                .len(),
            2
        );

        fs::write(
            backup_root
                .join("snapshots")
                .join(&snapshot.id)
                .join("data")
                .join("assets")
                .join("tile.bin"),
            [9u8, 9, 9],
        )
        .expect("backup should be corrupted for verification test");
        fs::write(root.join("sentinel.txt"), "keep current")
            .expect("sentinel should be created");
        assert!(restore_local_backup_snapshot(&canonical_root, &snapshot.id, None).is_err());
        assert_eq!(
            fs::read_to_string(root.join("sentinel.txt"))
                .expect("failed restore must preserve current library"),
            "keep current"
        );

        let old_root = restore_work_path(&canonical_root, "test-crash", "rollback")
            .expect("rollback work path should resolve");
        let staging_root = restore_work_path(&canonical_root, "test-crash", "restore")
            .expect("restore work path should resolve");
        fs::create_dir_all(&staging_root).expect("restore staging should be created");
        fs::rename(&canonical_root, &old_root).expect("test should simulate moved library");
        write_json_synced(
            &backup_root.join("restore-journal.json"),
            &LocalBackupRestoreJournal {
                schema_version: 1,
                library_path: canonical_root.to_string_lossy().to_string(),
                snapshot_id: snapshot.id,
                safety_snapshot_id: restored.safety_snapshot.id,
                staging_path: staging_root.to_string_lossy().to_string(),
                old_path: old_root.to_string_lossy().to_string(),
                state: "old-moved".to_string(),
            },
        )
        .expect("restore journal should be saved");
        recover_interrupted_local_backup_restore(&root.to_string_lossy())
            .expect("interrupted restore should recover original library");
        assert_eq!(
            fs::read_to_string(root.join("sentinel.txt"))
                .expect("recovered library should keep original data"),
            "keep current"
        );
        assert!(!old_root.exists());
        assert!(!staging_root.exists());
        assert!(!backup_root.join("restore-journal.json").exists());

        fs::remove_dir_all(root).expect("backup test library should be cleaned");
        fs::remove_dir_all(backup_root).expect("backup test snapshots should be cleaned");
    }
}
