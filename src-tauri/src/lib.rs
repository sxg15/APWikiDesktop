use base64::{engine::general_purpose, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Window};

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
    advanced_filter_presets: Option<Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryState {
    templates: Vec<Value>,
    entries: Vec<Value>,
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

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalFile {
    file_name: String,
    mime: String,
    content_base64: String,
}

const DEFAULT_LANGUAGE: &str = "zh";
const SUPPORTED_LANGUAGES: [&str; 9] = ["zh", "en", "ja", "ko", "it", "es", "de", "pt", "ru"];
const PROGRESS_EVENT: &str = "apwiki-progress";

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
    report_progress(progress, "准备资料库", 0, 1, "正在准备资料库", false, false);
    let initialized = library_initialized(&library_dir);
    let root = ensure_library(&library_dir)?;
    report_progress(progress, "准备资料库", 1, 1, "资料库目录已准备", false, false);
    let templates = read_templates_with_progress(&root.join("templates"), progress)?;
    let entries = read_entries_with_progress(&root.join("entries"), progress)?;
    report_progress(progress, "完成加载", 1, 1, "资料库加载完成", true, false);
    Ok(LibraryState {
        templates,
        entries,
        initialized,
    })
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
    let entries = root.join("entries").join(template_id);
    if entries.exists() {
        fs::remove_dir_all(&entries)
            .map_err(|error| format!("Failed to delete {:?}: {error}", entries))?;
    }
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
        .join(template_id)
        .join(format!("{entry_id}.json"));
    if path.exists() {
        fs::remove_file(&path).map_err(|error| format!("Failed to delete {:?}: {error}", path))?;
    }
    Ok(())
}

#[tauri::command]
fn export_entry_markdown(
    library_dir: String,
    template_id: String,
    entry_id: String,
    file_name: String,
    markdown: String,
    export_dir: Option<String>,
) -> Result<String, String> {
    validate_id(&template_id)?;
    validate_id(&entry_id)?;
    let safe_name = sanitize_file_name(&file_name, &entry_id);
    let path = if let Some(export_dir) = export_dir.filter(|value| !value.trim().is_empty()) {
        let export_dir = PathBuf::from(export_dir);
        fs::create_dir_all(&export_dir)
            .map_err(|error| format!("Failed to create {:?}: {error}", export_dir))?;
        export_dir.join(safe_name)
    } else {
        let root = ensure_library(&library_dir)?;
        let entry_dir = root.join("entries").join(template_id).join(&entry_id);
        fs::create_dir_all(&entry_dir)
            .map_err(|error| format!("Failed to create {:?}: {error}", entry_dir))?;
        entry_dir.join(safe_name)
    };
    fs::write(&path, markdown).map_err(|error| format!("Failed to write {:?}: {error}", path))?;
    Ok(path.to_string_lossy().to_string())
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
        } else {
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
            read_library_asset,
            read_external_files,
            save_entry,
            delete_entry,
            export_entry_markdown,
            save_export_file,
            load_source_update_runs,
            save_source_update_run,
            accept_source_update_baseline,
            resolve_source_update_proposal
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
    file_stem_string(path).filter(|language| is_supported_language(language))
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
    for file in json_files(dir)? {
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::{Arc, Mutex};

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

        let exported = export_entry_markdown(
            library_dir.clone(),
            "tile".to_string(),
            "entry-1".to_string(),
            "攻击_近战_单体.md".to_string(),
            "# 攻击_近战_单体".to_string(),
            None,
        )
        .expect("markdown should be exported");
        let export_dir = root.join("selected-exports");
        let custom_exported = export_entry_markdown(
            library_dir.clone(),
            "tile".to_string(),
            "entry-1".to_string(),
            "Melee Attack_en.md".to_string(),
            "# Melee Attack".to_string(),
            Some(export_dir.to_string_lossy().to_string()),
        )
        .expect("markdown should be exported to selected folder");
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
        assert!(PathBuf::from(exported).exists());
        assert_eq!(PathBuf::from(&custom_exported).parent(), Some(export_dir.as_path()));
        assert_eq!(
            fs::read_to_string(&custom_exported).expect("custom export should be readable"),
            "# Melee Attack"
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
}
