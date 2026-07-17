use axum::{
    body::Body,
    extract::{Path as AxumPath, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
    Json, Router,
};
use base64::{engine::general_purpose, Engine as _};
use rand::{rngs::OsRng, RngCore};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    env, fs,
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tower_http::cors::{Any, CorsLayer};

#[derive(Clone)]
struct AppState {
    db: Arc<Mutex<Connection>>,
    root: Arc<PathBuf>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ServerConfig {
    host: String,
    port: u16,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ApiError {
    message: String,
}

#[derive(Debug)]
struct AppError {
    status: StatusCode,
    message: String,
}

type ApiResult<T> = Result<T, AppError>;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UserView {
    id: String,
    username: String,
    role: String,
    disabled: bool,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Clone)]
struct AuthUser {
    id: String,
    role: String,
    disabled: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AuthRequest {
    username: String,
    password: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AuthResponse {
    token: String,
    user: UserView,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncQuery {
    since: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncResponse {
    current_version: i64,
    changes: Vec<ChangeView>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ChangeView {
    version: i64,
    kind: String,
    object_id: String,
    op: String,
    value: Option<Value>,
    deleted: bool,
    user_id: String,
    changed_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PushRequest {
    ops: Vec<PushOp>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PushOp {
    kind: String,
    op: String,
    id: String,
    base_version: i64,
    value: Option<Value>,
    force: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PushResponse {
    current_version: i64,
    results: Vec<PushResult>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PushResult {
    id: String,
    kind: String,
    op: String,
    status: String,
    version: Option<i64>,
    value: Option<Value>,
    current: Option<Value>,
    current_version: Option<i64>,
    message: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadRequest {
    file_name: String,
    mime: String,
    content_base64: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct UploadResponse {
    asset_path: String,
    hash: String,
    mime: String,
    size: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UserPatch {
    role: Option<String>,
    disabled: Option<bool>,
    password: Option<String>,
}

#[tokio::main]
async fn main() {
    if let Err(error) = run().await {
        eprintln!("{error}");
        std::process::exit(1);
    }
}

async fn run() -> Result<(), String> {
    let exe = env::current_exe().map_err(|error| format!("Failed to locate exe: {error}"))?;
    let root = exe
        .parent()
        .ok_or_else(|| "Failed to locate server folder.".to_string())?
        .to_path_buf();
    let config = load_or_create_config(&root)?;
    let data_dir = root.join("data");
    let files_dir = root.join("files");
    fs::create_dir_all(&data_dir).map_err(|error| format!("Failed to create data dir: {error}"))?;
    fs::create_dir_all(&files_dir).map_err(|error| format!("Failed to create files dir: {error}"))?;
    fs::create_dir_all(root.join("backups"))
        .map_err(|error| format!("Failed to create backups dir: {error}"))?;
    fs::create_dir_all(root.join("logs")).map_err(|error| format!("Failed to create logs dir: {error}"))?;

    let db_path = data_dir.join("apwiki.db");
    let connection = Connection::open(db_path).map_err(|error| format!("Failed to open db: {error}"))?;
    initialize_db(&connection).map_err(|error| error.message)?;

    let state = AppState {
        db: Arc::new(Mutex::new(connection)),
        root: Arc::new(root),
    };

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/auth/register", post(register))
        .route("/api/auth/login", post(login))
        .route("/api/auth/me", get(me))
        .route("/api/users", get(list_users))
        .route("/api/users/:id", patch(update_user))
        .route("/api/sync", get(sync_since))
        .route("/api/sync/push", post(push_sync))
        .route("/api/files", post(upload_file))
        .route("/api/files/*asset_path", get(download_file))
        .layer(CorsLayer::new().allow_origin(Any).allow_methods(Any).allow_headers(Any))
        .with_state(state);

    let addr: SocketAddr = format!("{}:{}", config.host, config.port)
        .parse()
        .map_err(|error| format!("Invalid server address: {error}"))?;
    println!("AP Wiki server listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|error| format!("Failed to bind server: {error}"))?;
    axum::serve(listener, app)
        .await
        .map_err(|error| format!("Server failed: {error}"))?;
    Ok(())
}

fn load_or_create_config(root: &Path) -> Result<ServerConfig, String> {
    let path = root.join("config.json");
    if path.exists() {
        let text = fs::read_to_string(&path)
            .map_err(|error| format!("Failed to read config.json: {error}"))?;
        return serde_json::from_str(&text).map_err(|error| format!("Invalid config.json: {error}"));
    }
    let config = ServerConfig {
        host: "0.0.0.0".to_string(),
        port: 8080,
    };
    let text = serde_json::to_string_pretty(&config)
        .map_err(|error| format!("Failed to serialize config: {error}"))?;
    fs::write(&path, text).map_err(|error| format!("Failed to write config.json: {error}"))?;
    Ok(config)
}

fn initialize_db(connection: &Connection) -> ApiResult<()> {
    connection
        .execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL,
                disabled INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                expires_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS objects (
                kind TEXT NOT NULL,
                id TEXT NOT NULL,
                value TEXT,
                version INTEGER NOT NULL,
                deleted INTEGER NOT NULL DEFAULT 0,
                updated_by TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY(kind, id)
            );
            CREATE TABLE IF NOT EXISTS changes (
                version INTEGER PRIMARY KEY AUTOINCREMENT,
                kind TEXT NOT NULL,
                object_id TEXT NOT NULL,
                op TEXT NOT NULL,
                value TEXT,
                deleted INTEGER NOT NULL,
                user_id TEXT NOT NULL,
                changed_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS files (
                hash TEXT PRIMARY KEY,
                file_name TEXT NOT NULL,
                mime TEXT NOT NULL,
                asset_path TEXT NOT NULL,
                size INTEGER NOT NULL,
                created_by TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            "#,
        )
        .map_err(db_error)?;
    Ok(())
}

async fn health() -> Json<Value> {
    Json(serde_json::json!({ "ok": true }))
}

async fn register(State(state): State<AppState>, Json(payload): Json<AuthRequest>) -> ApiResult<Json<AuthResponse>> {
    let username = normalize_username(&payload.username)?;
    validate_password(&payload.password)?;
    let now = now_text();
    let user_id = random_id("user");
    let hash = hash_password(&payload.password);
    let connection = state.db.lock().map_err(lock_error)?;
    let count: i64 = connection
        .query_row("SELECT COUNT(*) FROM users", [], |row| row.get(0))
        .map_err(db_error)?;
    let role = if count == 0 { "admin" } else { "editor" };
    connection
        .execute(
            "INSERT INTO users (id, username, password_hash, role, disabled, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?5)",
            params![user_id, username, hash, role, now],
        )
        .map_err(|error| {
            if is_unique_error(&error) {
                bad_request("用户名已存在。")
            } else {
                db_error(error)
            }
        })?;
    let user = user_by_id(&connection, &user_id)?;
    let token = create_session(&connection, &user.id)?;
    Ok(Json(AuthResponse { token, user }))
}

async fn login(State(state): State<AppState>, Json(payload): Json<AuthRequest>) -> ApiResult<Json<AuthResponse>> {
    let username = normalize_username(&payload.username)?;
    let connection = state.db.lock().map_err(lock_error)?;
    let record = connection
        .query_row(
            "SELECT id, username, password_hash, role, disabled, created_at, updated_at FROM users WHERE username = ?1 COLLATE NOCASE",
            params![username],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, i64>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                ))
            },
        )
        .optional()
        .map_err(db_error)?
        .ok_or_else(|| unauthorized("用户名或密码不正确。"))?;
    if record.4 != 0 {
        return Err(unauthorized("这个用户已被禁用。"));
    }
    if !verify_password(&payload.password, &record.2) {
        return Err(unauthorized("用户名或密码不正确。"));
    }
    let user = UserView {
        id: record.0,
        username: record.1,
        role: record.3,
        disabled: false,
        created_at: record.5,
        updated_at: record.6,
    };
    let token = create_session(&connection, &user.id)?;
    Ok(Json(AuthResponse { token, user }))
}

async fn me(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<UserView>> {
    let user = require_user(&state, &headers)?;
    let connection = state.db.lock().map_err(lock_error)?;
    Ok(Json(user_by_id(&connection, &user.id)?))
}

async fn list_users(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Vec<UserView>>> {
    let user = require_user(&state, &headers)?;
    require_admin(&user)?;
    let connection = state.db.lock().map_err(lock_error)?;
    let mut statement = connection
        .prepare("SELECT id, username, role, disabled, created_at, updated_at FROM users ORDER BY created_at ASC")
        .map_err(db_error)?;
    let users = statement
        .query_map([], |row| {
            Ok(UserView {
                id: row.get(0)?,
                username: row.get(1)?,
                role: row.get(2)?,
                disabled: row.get::<_, i64>(3)? != 0,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        })
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(Json(users))
}

async fn update_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
    Json(payload): Json<UserPatch>,
) -> ApiResult<Json<UserView>> {
    let user = require_user(&state, &headers)?;
    require_admin(&user)?;
    let connection = state.db.lock().map_err(lock_error)?;
    let now = now_text();
    if let Some(role) = payload.role {
        if role != "admin" && role != "editor" {
            return Err(bad_request("角色只能是管理员或编辑者。"));
        }
        connection
            .execute("UPDATE users SET role = ?1, updated_at = ?2 WHERE id = ?3", params![role, now, id])
            .map_err(db_error)?;
    }
    if let Some(disabled) = payload.disabled {
        let disabled = if disabled { 1 } else { 0 };
        connection
            .execute("UPDATE users SET disabled = ?1, updated_at = ?2 WHERE id = ?3", params![disabled, now, id])
            .map_err(db_error)?;
    }
    if let Some(password) = payload.password {
        validate_password(&password)?;
        let hash = hash_password(&password);
        connection
            .execute("UPDATE users SET password_hash = ?1, updated_at = ?2 WHERE id = ?3", params![hash, now, id])
            .map_err(db_error)?;
    }
    Ok(Json(user_by_id(&connection, &id)?))
}

async fn sync_since(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<SyncQuery>,
) -> ApiResult<Json<SyncResponse>> {
    let _user = require_user(&state, &headers)?;
    let since = query.since.unwrap_or(0).max(0);
    let connection = state.db.lock().map_err(lock_error)?;
    let current_version = current_version(&connection)?;
    let mut statement = connection
        .prepare(
            "SELECT version, kind, object_id, op, value, deleted, user_id, changed_at FROM changes WHERE version > ?1 ORDER BY version ASC",
        )
        .map_err(db_error)?;
    let changes = statement
        .query_map(params![since], |row| {
            let value_text: Option<String> = row.get(4)?;
            Ok(ChangeView {
                version: row.get(0)?,
                kind: row.get(1)?,
                object_id: row.get(2)?,
                op: row.get(3)?,
                value: value_text
                    .as_deref()
                    .map(serde_json::from_str)
                    .transpose()
                    .map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?,
                deleted: row.get::<_, i64>(5)? != 0,
                user_id: row.get(6)?,
                changed_at: row.get(7)?,
            })
        })
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(Json(SyncResponse {
        current_version,
        changes,
    }))
}

async fn push_sync(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<PushRequest>,
) -> ApiResult<Json<PushResponse>> {
    let user = require_user(&state, &headers)?;
    require_editor(&user)?;
    let connection = state.db.lock().map_err(lock_error)?;
    let mut results = Vec::with_capacity(payload.ops.len());
    for op in payload.ops {
        results.push(apply_push_op(&connection, &user, op)?);
    }
    Ok(Json(PushResponse {
        current_version: current_version(&connection)?,
        results,
    }))
}

async fn upload_file(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<UploadRequest>,
) -> ApiResult<Json<UploadResponse>> {
    let user = require_user(&state, &headers)?;
    require_editor(&user)?;
    let bytes = general_purpose::STANDARD
        .decode(payload.content_base64.as_bytes())
        .map_err(|_| bad_request("文件内容不是有效的 Base64。"))?;
    let hash = hex_hash(&bytes);
    let ext = safe_extension(&payload.file_name, &payload.mime);
    let asset_path = if ext.is_empty() {
        format!("files/{hash}")
    } else {
        format!("files/{hash}.{ext}")
    };
    let target = state.root.join(&asset_path);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(io_error)?;
    }
    if !target.exists() {
        fs::write(&target, &bytes).map_err(io_error)?;
    }
    let connection = state.db.lock().map_err(lock_error)?;
    connection
        .execute(
            "INSERT OR IGNORE INTO files (hash, file_name, mime, asset_path, size, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                hash,
                payload.file_name,
                payload.mime,
                asset_path,
                bytes.len() as i64,
                user.id,
                now_text()
            ],
        )
        .map_err(db_error)?;
    Ok(Json(UploadResponse {
        asset_path,
        hash,
        mime: payload.mime,
        size: bytes.len(),
    }))
}

async fn download_file(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(asset_path): AxumPath<String>,
) -> ApiResult<Response> {
    let _user = require_user(&state, &headers)?;
    let relative = format!("files/{asset_path}");
    if relative.contains("..") || relative.contains('\\') {
        return Err(bad_request("文件路径不合法。"));
    }
    let connection = state.db.lock().map_err(lock_error)?;
    let record = connection
        .query_row(
            "SELECT mime, asset_path FROM files WHERE asset_path = ?1",
            params![relative],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        )
        .optional()
        .map_err(db_error)?
        .ok_or_else(|| not_found("文件不存在。"))?;
    drop(connection);
    let path = state.root.join(&record.1);
    let bytes = fs::read(path).map_err(io_error)?;
    let mut response = Response::new(Body::from(bytes));
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_str(&record.0).unwrap_or_else(|_| HeaderValue::from_static("application/octet-stream")),
    );
    Ok(response)
}

fn apply_push_op(connection: &Connection, user: &AuthUser, op: PushOp) -> ApiResult<PushResult> {
    validate_kind(&op.kind)?;
    validate_object_id(&op.id)?;
    if op.op != "upsert" && op.op != "delete" {
        return Err(bad_request("不支持的同步操作。"));
    }
    let current = load_object(connection, &op.kind, &op.id)?;
    let current_version = current.as_ref().map(|object| object.1).unwrap_or(0);
    if !op.force.unwrap_or(false) && current_version != op.base_version {
        return Ok(PushResult {
            id: op.id,
            kind: op.kind,
            op: op.op,
            status: "conflict".to_string(),
            version: None,
            value: None,
            current: current.and_then(|object| object.0),
            current_version: Some(current_version),
            message: Some("服务器上已有新版本。".to_string()),
        });
    }
    let now = now_text();
    let value_text = op.value.as_ref().map(|value| serde_json::to_string(value)).transpose()
        .map_err(|_| bad_request("对象内容无法保存。"))?;
    let deleted = if op.op == "delete" { 1 } else { 0 };
    connection
        .execute(
            "INSERT INTO changes (kind, object_id, op, value, deleted, user_id, changed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![op.kind, op.id, op.op, value_text, deleted, user.id, now],
        )
        .map_err(db_error)?;
    let version = connection.last_insert_rowid();
    if op.op == "delete" {
        connection
            .execute(
                "INSERT INTO objects (kind, id, value, version, deleted, updated_by, updated_at) VALUES (?1, ?2, NULL, ?3, 1, ?4, ?5)
                 ON CONFLICT(kind, id) DO UPDATE SET value = NULL, version = excluded.version, deleted = 1, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
                params![op.kind, op.id, version, user.id, now],
            )
            .map_err(db_error)?;
    } else {
        let value_text = serde_json::to_string(
            op.value
                .as_ref()
                .ok_or_else(|| bad_request("保存操作缺少对象内容。"))?,
        )
        .map_err(|_| bad_request("对象内容无法保存。"))?;
        connection
            .execute(
                "INSERT INTO objects (kind, id, value, version, deleted, updated_by, updated_at) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)
                 ON CONFLICT(kind, id) DO UPDATE SET value = excluded.value, version = excluded.version, deleted = 0, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
                params![op.kind, op.id, value_text, version, user.id, now],
            )
            .map_err(db_error)?;
    }
    let saved = load_object(connection, &op.kind, &op.id)?.and_then(|object| object.0);
    Ok(PushResult {
        id: op.id,
        kind: op.kind,
        op: op.op,
        status: "ok".to_string(),
        version: Some(version),
        value: saved,
        current: None,
        current_version: None,
        message: None,
    })
}

fn load_object(connection: &Connection, kind: &str, id: &str) -> ApiResult<Option<(Option<Value>, i64)>> {
    connection
        .query_row(
            "SELECT value, version, deleted FROM objects WHERE kind = ?1 AND id = ?2",
            params![kind, id],
            |row| {
                let value_text: Option<String> = row.get(0)?;
                let version = row.get::<_, i64>(1)?;
                let deleted = row.get::<_, i64>(2)? != 0;
                let value = if deleted {
                    None
                } else {
                    value_text
                        .as_deref()
                        .map(serde_json::from_str)
                        .transpose()
                        .map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?
                };
                Ok((value, version))
            },
        )
        .optional()
        .map_err(db_error)
}

fn current_version(connection: &Connection) -> ApiResult<i64> {
    connection
        .query_row("SELECT COALESCE(MAX(version), 0) FROM changes", [], |row| row.get(0))
        .map_err(db_error)
}

fn require_user(state: &AppState, headers: &HeaderMap) -> ApiResult<AuthUser> {
    let token = bearer_token(headers)?;
    let now = now_seconds() as i64;
    let connection = state.db.lock().map_err(lock_error)?;
    let user = connection
        .query_row(
            "SELECT users.id, users.username, users.role, users.disabled FROM sessions
             JOIN users ON users.id = sessions.user_id
             WHERE sessions.token = ?1 AND sessions.expires_at > ?2",
            params![token, now],
            |row| {
                Ok(AuthUser {
                    id: row.get(0)?,
                    role: row.get(2)?,
                    disabled: row.get::<_, i64>(3)? != 0,
                })
            },
        )
        .optional()
        .map_err(db_error)?
        .ok_or_else(|| unauthorized("登录已失效，请重新登录。"))?;
    if user.disabled {
        return Err(unauthorized("这个用户已被禁用。"));
    }
    Ok(user)
}

fn require_admin(user: &AuthUser) -> ApiResult<()> {
    if user.role == "admin" {
        Ok(())
    } else {
        Err(forbidden("只有管理员可以执行这个操作。"))
    }
}

fn require_editor(user: &AuthUser) -> ApiResult<()> {
    if user.role == "admin" || user.role == "editor" {
        Ok(())
    } else {
        Err(forbidden("当前用户没有编辑权限。"))
    }
}

fn bearer_token(headers: &HeaderMap) -> ApiResult<String> {
    let value = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| unauthorized("缺少登录信息。"))?;
    value
        .strip_prefix("Bearer ")
        .map(str::to_string)
        .ok_or_else(|| unauthorized("登录信息格式不正确。"))
}

fn create_session(connection: &Connection, user_id: &str) -> ApiResult<String> {
    let token = random_token();
    let now = now_text();
    let expires_at = now_seconds() as i64 + 60 * 60 * 24 * 30;
    connection
        .execute(
            "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)",
            params![token, user_id, now, expires_at],
        )
        .map_err(db_error)?;
    Ok(token)
}

fn user_by_id(connection: &Connection, id: &str) -> ApiResult<UserView> {
    connection
        .query_row(
            "SELECT id, username, role, disabled, created_at, updated_at FROM users WHERE id = ?1",
            params![id],
            |row| {
                Ok(UserView {
                    id: row.get(0)?,
                    username: row.get(1)?,
                    role: row.get(2)?,
                    disabled: row.get::<_, i64>(3)? != 0,
                    created_at: row.get(4)?,
                    updated_at: row.get(5)?,
                })
            },
        )
        .optional()
        .map_err(db_error)?
        .ok_or_else(|| not_found("用户不存在。"))
}

fn normalize_username(username: &str) -> ApiResult<String> {
    let username = username.trim();
    if username.len() < 2 || username.len() > 32 {
        return Err(bad_request("用户名需要 2 到 32 个字符。"));
    }
    if !username
        .chars()
        .all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' || ('\u{4e00}'..='\u{9fff}').contains(&ch))
    {
        return Err(bad_request("用户名只能包含中文、字母、数字、下划线和短横线。"));
    }
    Ok(username.to_string())
}

fn validate_password(password: &str) -> ApiResult<()> {
    if password.len() < 6 {
        Err(bad_request("密码至少需要 6 个字符。"))
    } else {
        Ok(())
    }
}

fn validate_kind(kind: &str) -> ApiResult<()> {
    if kind == "template" || kind == "entry" {
        Ok(())
    } else {
        Err(bad_request("对象类型不合法。"))
    }
}

fn validate_object_id(id: &str) -> ApiResult<()> {
    if !id.is_empty()
        && id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' || ('\u{4e00}'..='\u{9fff}').contains(&ch))
    {
        Ok(())
    } else {
        Err(bad_request("对象 ID 不合法。"))
    }
}

fn hash_password(password: &str) -> String {
    let mut salt = [0u8; 16];
    OsRng.fill_bytes(&mut salt);
    let hash = password_digest(password, &salt);
    format!(
        "v1${}${}",
        general_purpose::STANDARD_NO_PAD.encode(salt),
        general_purpose::STANDARD_NO_PAD.encode(hash)
    )
}

fn verify_password(password: &str, stored: &str) -> bool {
    let parts = stored.split('$').collect::<Vec<_>>();
    if parts.len() != 3 || parts[0] != "v1" {
        return false;
    }
    let Ok(salt) = general_purpose::STANDARD_NO_PAD.decode(parts[1]) else {
        return false;
    };
    let Ok(expected) = general_purpose::STANDARD_NO_PAD.decode(parts[2]) else {
        return false;
    };
    password_digest(password, &salt) == expected.as_slice()
}

fn password_digest(password: &str, salt: &[u8]) -> Vec<u8> {
    let mut digest = Sha256::new();
    digest.update(salt);
    digest.update(password.as_bytes());
    let mut output = digest.finalize().to_vec();
    for _ in 0..100_000 {
        let mut next = Sha256::new();
        next.update(salt);
        next.update(&output);
        next.update(password.as_bytes());
        output = next.finalize().to_vec();
    }
    output
}

fn random_id(prefix: &str) -> String {
    format!("{prefix}-{}", random_token()[..24].to_string())
}

fn random_token() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

fn hex_hash(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn safe_extension(file_name: &str, mime: &str) -> String {
    let from_name = Path::new(file_name)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let ext = if from_name.chars().all(|ch| ch.is_ascii_alphanumeric()) {
        from_name
    } else {
        String::new()
    };
    if !ext.is_empty() {
        return ext;
    }
    match mime {
        "image/png" => "png".to_string(),
        "image/jpeg" => "jpg".to_string(),
        "image/webp" => "webp".to_string(),
        "image/gif" => "gif".to_string(),
        "image/svg+xml" => "svg".to_string(),
        _ => String::new(),
    }
}

fn now_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn now_text() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .to_string()
}

fn bad_request(message: &str) -> AppError {
    AppError {
        status: StatusCode::BAD_REQUEST,
        message: message.to_string(),
    }
}

fn unauthorized(message: &str) -> AppError {
    AppError {
        status: StatusCode::UNAUTHORIZED,
        message: message.to_string(),
    }
}

fn forbidden(message: &str) -> AppError {
    AppError {
        status: StatusCode::FORBIDDEN,
        message: message.to_string(),
    }
}

fn not_found(message: &str) -> AppError {
    AppError {
        status: StatusCode::NOT_FOUND,
        message: message.to_string(),
    }
}

fn db_error(error: rusqlite::Error) -> AppError {
    AppError {
        status: StatusCode::INTERNAL_SERVER_ERROR,
        message: format!("数据库操作失败：{error}"),
    }
}

fn io_error(error: std::io::Error) -> AppError {
    AppError {
        status: StatusCode::INTERNAL_SERVER_ERROR,
        message: format!("文件操作失败：{error}"),
    }
}

fn lock_error<T>(_: std::sync::PoisonError<T>) -> AppError {
    AppError {
        status: StatusCode::INTERNAL_SERVER_ERROR,
        message: "服务内部状态不可用。".to_string(),
    }
}

fn is_unique_error(error: &rusqlite::Error) -> bool {
    matches!(error, rusqlite::Error::SqliteFailure(code, _) if code.extended_code == 2067)
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (
            self.status,
            Json(ApiError {
                message: self.message,
            }),
        )
            .into_response()
    }
}
