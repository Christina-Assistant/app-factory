use axum::{
    extract::{ConnectInfo, Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use std::{
    collections::{HashSet, VecDeque},
    net::SocketAddr,
    path::{Path as FsPath, PathBuf},
    process::{Output, Stdio},
    sync::Arc,
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, BufReader},
    process::{Child, Command},
    sync::Mutex,
};
use uuid::Uuid;

use crate::{
    error::AppError,
    handlers::{ensure_local_request, plain_path, AppState},
};

const MAX_SOURCE_FILES: usize = 3000;
const MAX_SOURCE_BYTES: u64 = 512 * 1024;
const MAX_PACKAGE_SEARCH_DEPTH: usize = 12;
const MAX_PACKAGE_SEARCH_DIRECTORIES: usize = 5000;
const MAX_SCREENSHOT_BYTES: usize = 20 * 1024 * 1024;
const MAX_PREVIEW_LOG_LINES: usize = 80;
const IGNORED_SOURCE_DIRECTORIES: &[&str] = &[
    ".git",
    ".dart_tool",
    ".gradle",
    "Pods",
    "build",
    "coverage",
    "generated",
    "node_modules",
    "target",
    "vendor",
];

pub struct PreviewProcess {
    id: String,
    project_id: String,
    device_id: String,
    started_at: String,
    child: Child,
    /// 项目里没有 Go 后端时为 `None`。
    backend_child: Option<Child>,
    backend_binary_path: Option<PathBuf>,
    logs: Arc<Mutex<VecDeque<String>>>,
    exit_code: Option<i32>,
    backend_exit_code: Option<i32>,
    stopped: bool,
    backend_stopped: bool,
}

#[derive(Debug, Serialize)]
pub struct AndroidDevice {
    pub serial: String,
    pub state: String,
    pub model: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AndroidStatus {
    pub devices: Vec<AndroidDevice>,
    pub emulators: Vec<String>,
    pub preview: Option<PreviewStatus>,
}

#[derive(Debug, Serialize)]
pub struct PreviewStatus {
    pub id: String,
    pub project_id: String,
    pub device_id: String,
    pub started_at: String,
    pub state: String,
    pub exit_code: Option<i32>,
    pub backend_state: String,
    pub logs: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct StartEmulatorRequest {
    pub avd_name: String,
}

#[derive(Debug, Serialize)]
pub struct StartEmulatorResponse {
    pub avd_name: String,
    pub process_id: Option<u32>,
    pub started: bool,
}

#[derive(Debug, Deserialize)]
pub struct RunProjectRequest {
    pub device_id: String,
}

#[derive(Debug, Serialize)]
pub struct ScreenSource {
    pub name: String,
    pub source_path: String,
}

#[derive(Debug, Serialize, FromRow)]
pub struct AndroidScreenshot {
    pub id: String,
    pub project_id: String,
    pub device_id: String,
    pub screen_name: String,
    pub image_url: String,
    pub created_at: chrono::NaiveDateTime,
}

#[derive(Debug, Serialize)]
pub struct ProjectScreens {
    pub sources: Vec<ScreenSource>,
    pub screenshots: Vec<AndroidScreenshot>,
}

#[derive(Debug, Deserialize)]
pub struct CaptureScreenRequest {
    pub device_id: String,
    pub screen_name: String,
}

fn tool_error(program: &str, error: std::io::Error) -> AppError {
    if error.kind() == std::io::ErrorKind::NotFound {
        AppError::unavailable(format!(
            "找不到 {program}，请确认 Android SDK 已安装并加入 PATH"
        ))
    } else {
        AppError::internal(format!("启动 {program} 失败：{error}"))
    }
}

async fn run_command(program: &str, args: &[&str]) -> Result<Output, AppError> {
    let output = tokio::time::timeout(
        Duration::from_secs(20),
        Command::new(program).args(args).output(),
    )
    .await
    .map_err(|_| AppError::unavailable(format!("{program} 执行超时")))?
    .map_err(|error| tool_error(program, error))?;

    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr);
        let detail = detail.trim();
        return Err(AppError::unavailable(if detail.is_empty() {
            format!("{program} 执行失败")
        } else {
            format!(
                "{program} 执行失败：{}",
                detail.chars().take(240).collect::<String>()
            )
        }));
    }

    Ok(output)
}

async fn list_devices() -> Result<Vec<AndroidDevice>, AppError> {
    let output = run_command("adb", &["devices", "-l"]).await?;
    let text = String::from_utf8_lossy(&output.stdout);
    Ok(parse_devices(&text))
}

fn parse_devices(output: &str) -> Vec<AndroidDevice> {
    output
        .lines()
        .skip(1)
        .filter_map(|line| {
            let mut fields = line.split_whitespace();
            let serial = fields.next()?.to_string();
            let state = fields.next()?.to_string();
            let model = fields
                .find_map(|field| field.strip_prefix("model:"))
                .map(str::to_string);
            Some(AndroidDevice {
                serial,
                state,
                model,
            })
        })
        .collect()
}

async fn list_emulators() -> Result<Vec<String>, AppError> {
    let output = run_command("emulator", &["-list-avds"]).await?;
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .collect())
}

fn validate_device_id(device_id: &str) -> Result<(), AppError> {
    if device_id.is_empty()
        || device_id.len() > 120
        || !device_id.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.' | ':')
        })
    {
        return Err(AppError::bad_request("Android 设备标识无效"));
    }
    Ok(())
}

async fn require_online_device(device_id: &str) -> Result<(), AppError> {
    validate_device_id(device_id)?;
    let devices = list_devices().await?;
    if devices
        .iter()
        .any(|device| device.serial == device_id && device.state == "device")
    {
        Ok(())
    } else {
        Err(AppError::bad_request("所选 Android 设备未连接或未授权"))
    }
}

fn preview_state(preview: &PreviewProcess) -> &'static str {
    if preview.stopped {
        "stopped"
    } else if let Some(exit_code) = preview.exit_code {
        if exit_code == 0 {
            "completed"
        } else {
            "failed"
        }
    } else {
        "running"
    }
}

fn backend_state(preview: &PreviewProcess) -> &'static str {
    if preview.backend_child.is_none() {
        "none"
    } else if preview.backend_stopped {
        "stopped"
    } else if let Some(exit_code) = preview.backend_exit_code {
        if exit_code == 0 {
            "completed"
        } else {
            "failed"
        }
    } else {
        "running"
    }
}

async fn preview_response(preview: &PreviewProcess) -> PreviewStatus {
    PreviewStatus {
        id: preview.id.clone(),
        project_id: preview.project_id.clone(),
        device_id: preview.device_id.clone(),
        started_at: preview.started_at.clone(),
        state: preview_state(preview).to_string(),
        exit_code: preview.exit_code,
        backend_state: backend_state(preview).to_string(),
        logs: preview.logs.lock().await.iter().cloned().collect(),
    }
}

async fn remove_backend_binary(path: &FsPath) {
    if let Err(error) = tokio::fs::remove_file(path).await {
        if error.kind() != std::io::ErrorKind::NotFound {
            tracing::warn!(path = %path.display(), error = %error, "failed to remove temporary Go backend binary");
        }
    }
}

async fn cleanup_backend_binary(preview: &mut PreviewProcess) {
    if let Some(path) = preview.backend_binary_path.take() {
        remove_backend_binary(&path).await;
    }
}

fn select_go_main_package(output: &str, backend_root: &FsPath) -> Result<String, AppError> {
    let packages: Vec<_> = output
        .lines()
        .filter_map(|line| {
            let (directory, import_path) = line.split_once('\t')?;
            (!import_path.is_empty()).then_some((FsPath::new(directory), import_path))
        })
        .collect();

    if let Some((_, import_path)) = packages
        .iter()
        .find(|(directory, _)| *directory == backend_root)
    {
        return Ok((*import_path).to_string());
    }

    for suffix in ["/cmd/api", "/cmd/server"] {
        let preferred: Vec<_> = packages
            .iter()
            .filter(|(_, import_path)| import_path.ends_with(suffix))
            .collect();
        match preferred.as_slice() {
            [(_, import_path)] => return Ok((*import_path).to_string()),
            [] => {}
            _ => {
                return Err(AppError::bad_request(format!(
                    "Go 后端中找到多个 {suffix} 服务入口"
                )));
            }
        }
    }

    match packages.as_slice() {
        [(_, import_path)] => Ok((*import_path).to_string()),
        [] => Err(AppError::bad_request(
            "Go 后端目录及其子目录中没有找到可运行的 main 包",
        )),
        _ => Err(AppError::bad_request(format!(
            "Go 后端中找到多个 main 包，请只保留一个服务入口：{}",
            packages
                .iter()
                .map(|(_, import_path)| *import_path)
                .collect::<Vec<_>>()
                .join("、")
        ))),
    }
}

async fn build_go_backend(backend_root: &FsPath) -> Result<PathBuf, AppError> {
    let mut list_command = Command::new("go");
    list_command
        .args([
            "list",
            "-f",
            r#"{{if eq .Name "main"}}{{.Dir}}{{"\t"}}{{.ImportPath}}{{end}}"#,
            "./...",
        ])
        .current_dir(backend_root)
        .kill_on_drop(true);
    let list_output = tokio::time::timeout(Duration::from_secs(300), list_command.output())
        .await
        .map_err(|_| AppError::unavailable("扫描 Go 后端项目超时（超过 5 分钟）"))?
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::NotFound {
                AppError::unavailable("找不到 Go，请安装 Go 并将 go 加入 PATH")
            } else {
                AppError::internal(format!("扫描 Go 后端项目失败：{error}"))
            }
        })?;
    if !list_output.status.success() {
        let detail = String::from_utf8_lossy(&list_output.stderr);
        return Err(AppError::bad_request(format!(
            "扫描 Go 后端项目失败：{}",
            detail.trim().chars().take(800).collect::<String>()
        )));
    }
    let package =
        select_go_main_package(&String::from_utf8_lossy(&list_output.stdout), backend_root)?;

    let binary_path = std::env::temp_dir().join(format!(
        "app-factory-backend-{}{}",
        Uuid::new_v4(),
        std::env::consts::EXE_SUFFIX
    ));
    let mut command = Command::new("go");
    command
        .args(["build", "-o"])
        .arg(&binary_path)
        .arg(package)
        .current_dir(backend_root)
        .kill_on_drop(true);
    let output = match tokio::time::timeout(Duration::from_secs(300), command.output()).await {
        Ok(Ok(output)) => output,
        Ok(Err(error)) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(AppError::unavailable(
                "找不到 Go，请安装 Go 并将 go 加入 PATH",
            ));
        }
        Ok(Err(error)) => {
            return Err(AppError::internal(format!("启动 Go 编译失败：{error}")));
        }
        Err(_) => {
            remove_backend_binary(&binary_path).await;
            return Err(AppError::unavailable("Go 后端编译超时（超过 5 分钟）"));
        }
    };

    if !output.status.success() {
        remove_backend_binary(&binary_path).await;
        let detail = String::from_utf8_lossy(&output.stderr);
        let detail = detail.trim();
        return Err(AppError::bad_request(if detail.is_empty() {
            "Go 后端编译失败".to_string()
        } else {
            format!(
                "Go 后端编译失败：{}",
                detail.chars().take(800).collect::<String>()
            )
        }));
    }

    Ok(binary_path)
}

async fn find_go_backend_root(project_root: &FsPath) -> Result<PathBuf, AppError> {
    let mut checked = Vec::new();
    for ancestor in project_root.ancestors().take(3) {
        for directory in ["backend", "server"] {
            let candidate = ancestor.join(directory);
            let go_mod = candidate.join("go.mod");
            match tokio::fs::metadata(&go_mod).await {
                Ok(metadata) if metadata.is_file() => {
                    return tokio::fs::canonicalize(&candidate).await.map_err(|error| {
                        AppError::bad_request(format!(
                            "无法访问 Go 后端目录 {}：{error}",
                            candidate.display()
                        ))
                    });
                }
                Ok(_) => checked.push(format!("{} (go.mod 不是文件)", candidate.display())),
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                    checked.push(format!("{} (未找到 go.mod)", candidate.display()));
                }
                Err(error) => {
                    return Err(AppError::bad_request(format!(
                        "无法检查 Go 后端目录 {}：{error}",
                        candidate.display()
                    )));
                }
            }
        }
    }
    Err(AppError::bad_request(format!(
        "未找到 Go 后端项目。已检查：{}",
        checked.join("；")
    )))
}

async fn refresh_preview(preview: &mut PreviewProcess) -> Result<(), AppError> {
    if preview.exit_code.is_none() {
        if let Some(status) = preview.child.try_wait().map_err(|error| {
            AppError::internal(format!("读取 Flutter 预览进程状态失败：{error}"))
        })? {
            preview.exit_code = status.code().or(Some(-1));
        }
    }
    if preview.backend_exit_code.is_none() {
        if let Some(backend) = preview.backend_child.as_mut() {
            if let Some(status) = backend
                .try_wait()
                .map_err(|error| AppError::internal(format!("读取 Go 后端进程状态失败：{error}")))?
            {
                preview.backend_exit_code = status.code().or(Some(-1));
                cleanup_backend_binary(preview).await;
            }
        }
    }
    Ok(())
}

async fn stop_preview_process(preview: &mut PreviewProcess) -> Result<(), AppError> {
    refresh_preview(preview).await?;
    if preview.exit_code.is_none() {
        preview
            .child
            .kill()
            .await
            .map_err(|error| AppError::internal(format!("停止 Flutter 预览失败：{error}")))?;
        preview.exit_code = Some(-1);
    }
    if preview.backend_exit_code.is_none() {
        if let Some(backend) = preview.backend_child.as_mut() {
            backend
                .kill()
                .await
                .map_err(|error| AppError::internal(format!("停止 Go 后端失败：{error}")))?;
            preview.backend_exit_code = Some(-1);
        }
    }
    preview.stopped = true;
    preview.backend_stopped = true;
    cleanup_backend_binary(preview).await;
    Ok(())
}

pub async fn status(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<AndroidStatus>, AppError> {
    ensure_local_request(peer, &headers)?;

    let devices = list_devices().await?;
    let emulators = list_emulators().await?;
    let mut preview = state.android_preview.lock().await;
    let preview = if let Some(active) = preview.as_mut() {
        refresh_preview(active).await?;
        Some(preview_response(active).await)
    } else {
        None
    };

    Ok(Json(AndroidStatus {
        devices,
        emulators,
        preview,
    }))
}

pub async fn start_emulator(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(payload): Json<StartEmulatorRequest>,
) -> Result<(StatusCode, Json<StartEmulatorResponse>), AppError> {
    ensure_local_request(peer, &headers)?;
    let avd_name = payload.avd_name.trim();
    if avd_name.is_empty() || avd_name.chars().count() > 120 {
        return Err(AppError::bad_request("模拟器名称无效"));
    }

    if !list_emulators()
        .await?
        .iter()
        .any(|available| available == avd_name)
    {
        return Err(AppError::not_found("没有找到该 Android 模拟器"));
    }

    let child = Command::new("emulator")
        .arg("-avd")
        .arg(avd_name)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| tool_error("emulator", error))?;

    Ok((
        StatusCode::ACCEPTED,
        Json(StartEmulatorResponse {
            avd_name: avd_name.to_string(),
            process_id: child.id(),
            started: true,
        }),
    ))
}

pub(crate) async fn read_output<R>(stream: R, label: &'static str, logs: Arc<Mutex<VecDeque<String>>>)
where
    R: AsyncRead + Unpin,
{
    let mut lines = BufReader::new(stream).lines();
    loop {
        match lines.next_line().await {
            Ok(Some(line)) => {
                let mut logs = logs.lock().await;
                logs.push_back(format!("{label}: {line}"));
                while logs.len() > MAX_PREVIEW_LOG_LINES {
                    logs.pop_front();
                }
            }
            Ok(None) => break,
            Err(error) => {
                tracing::warn!(error = %error, "failed to read Flutter preview output");
                break;
            }
        }
    }
}

fn flutter_run_command(device_id: &str) -> Command {
    #[cfg(windows)]
    {
        let mut command = Command::new("cmd.exe");
        command.args(["/d", "/c", "flutter", "run", "-d", device_id]);
        command
    }
    #[cfg(not(windows))]
    {
        let mut command = Command::new("flutter");
        command.args(["run", "-d", device_id]);
        command
    }
}

pub async fn run_project(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(project_id): Path<String>,
    Json(payload): Json<RunProjectRequest>,
) -> Result<(StatusCode, Json<PreviewStatus>), AppError> {
    ensure_local_request(peer, &headers)?;
    require_online_device(&payload.device_id).await?;

    let project: Option<(String, String)> =
        sqlx::query_as("SELECT repo_path, target_stack FROM projects WHERE id = ?")
            .bind(&project_id)
            .fetch_optional(&state.pool)
            .await?;
    let (repo_path, target_stack) = project.ok_or_else(|| AppError::not_found("项目不存在"))?;
    if target_stack != "flutter" {
        return Err(AppError::bad_request(
            "当前 Android 预览仅支持 Flutter 项目",
        ));
    }

    let root = tokio::fs::canonicalize(&repo_path)
        .await
        .map_err(|_| AppError::bad_request("项目目录不存在或无法访问"))?;
    let package_roots = find_flutter_package_roots(&root).await?;
    let [flutter_root] = package_roots.as_slice() else {
        return Err(AppError::bad_request(if package_roots.is_empty() {
            "项目目录中未找到 Flutter 项目（pubspec.yaml 和 lib/）"
        } else {
            "项目目录中包含多个 Flutter 子项目，请关联具体的 Flutter 项目目录"
        }));
    };

    // 有 backend/ 或 server/ 下的 Go 服务就一起启动，没有就只启动 Flutter。
    let backend_root = find_go_backend_root(&root).await.ok();
    let backend_binary_path = match &backend_root {
        Some(backend_root) => Some(build_go_backend(backend_root).await?),
        None => None,
    };
    let mut preview = state.android_preview.lock().await;
    if let Some(current) = preview.as_mut() {
        refresh_preview(current).await?;
        if current.exit_code.is_none() {
            if let Some(binary) = &backend_binary_path {
                remove_backend_binary(binary).await;
            }
            return Err(AppError::conflict("已有 Flutter 项目正在模拟器中运行"));
        }
        stop_preview_process(current).await?;
    }

    let mut backend_child = None;
    if let (Some(binary), Some(directory)) = (&backend_binary_path, &backend_root) {
        match Command::new(binary)
            .current_dir(directory)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
        {
            Ok(child) => backend_child = Some(child),
            Err(error) => {
                remove_backend_binary(binary).await;
                return Err(AppError::internal(format!("启动 Go 后端失败：{error}")));
            }
        }
    }

    let child = flutter_run_command(&payload.device_id)
        .current_dir(plain_path(flutter_root))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn();
    let mut child = match child {
        Ok(child) => child,
        Err(error) => {
            if let Some(backend) = backend_child.as_mut() {
                let _ = backend.kill().await;
                let _ = backend.wait().await;
            }
            if let Some(binary) = &backend_binary_path {
                remove_backend_binary(binary).await;
            }
            return Err(tool_error("flutter", error));
        }
    };

    let logs = Arc::new(Mutex::new(VecDeque::new()));
    if let Some(backend) = backend_child.as_mut() {
        if let Some(stdout) = backend.stdout.take() {
            tokio::spawn(read_output(stdout, "backend out", logs.clone()));
        }
        if let Some(stderr) = backend.stderr.take() {
            tokio::spawn(read_output(stderr, "backend err", logs.clone()));
        }
    }
    if let Some(stdout) = child.stdout.take() {
        tokio::spawn(read_output(stdout, "out", logs.clone()));
    }
    if let Some(stderr) = child.stderr.take() {
        tokio::spawn(read_output(stderr, "err", logs.clone()));
    }

    let process = PreviewProcess {
        id: Uuid::new_v4().to_string(),
        project_id,
        device_id: payload.device_id,
        started_at: Utc::now().to_rfc3339(),
        child,
        backend_child,
        backend_binary_path,
        logs,
        exit_code: None,
        backend_exit_code: None,
        stopped: false,
        backend_stopped: false,
    };
    let response = preview_response(&process).await;
    *preview = Some(process);

    Ok((StatusCode::ACCEPTED, Json(response)))
}

pub async fn preview_status(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Option<PreviewStatus>>, AppError> {
    ensure_local_request(peer, &headers)?;
    let mut preview = state.android_preview.lock().await;
    let Some(active) = preview.as_mut() else {
        return Ok(Json(None));
    };
    refresh_preview(active).await?;
    Ok(Json(Some(preview_response(active).await)))
}

pub async fn stop_preview(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(state): State<AppState>,
) -> Result<Json<Option<PreviewStatus>>, AppError> {
    ensure_local_request(peer, &headers)?;
    let mut preview = state.android_preview.lock().await;
    let Some(active) = preview.as_mut() else {
        return Ok(Json(None));
    };
    stop_preview_process(active).await?;
    Ok(Json(Some(preview_response(active).await)))
}

fn screen_component_names(file_path: &FsPath, contents: &str) -> Vec<String> {
    let mut names = HashSet::new();
    for line in contents.lines() {
        let line = line.trim();
        for marker in ["class ", "function ", "const "] {
            let Some(start) = line.find(marker) else {
                continue;
            };
            let candidate = line[start + marker.len()..]
                .split(|character: char| {
                    !(character.is_ascii_alphanumeric() || character == '_' || character == '$')
                })
                .next()
                .unwrap_or_default();
            if is_screen_name(candidate) {
                names.insert(candidate.to_string());
            }
        }
    }

    if names.is_empty() {
        if let Some(stem) = file_path.file_stem().and_then(|value| value.to_str()) {
            if is_screen_name(stem) {
                names.insert(display_screen_name(file_path));
            }
        }
    }

    let mut names: Vec<_> = names.into_iter().collect();
    names.sort();
    names
}

fn is_screen_name(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    ["screen", "page", "view"]
        .iter()
        .any(|suffix| name.ends_with(suffix))
}

fn display_screen_name(file_path: &FsPath) -> String {
    let stem = file_path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("Screen");
    let stem = if matches!(
        stem.to_ascii_lowercase().as_str(),
        "page" | "screen" | "view" | "index"
    ) {
        file_path
            .parent()
            .and_then(FsPath::file_name)
            .and_then(|value| value.to_str())
            .filter(|parent| !matches!(*parent, "lib" | "src" | "app" | "pages" | "screens"))
            .unwrap_or(stem)
    } else {
        stem
    };

    let mut result = String::new();
    let mut previous_lowercase = false;
    for character in stem.chars() {
        if matches!(character, '_' | '-' | ' ') {
            if !result.ends_with(' ') {
                result.push(' ');
            }
        } else {
            if character.is_ascii_uppercase() && previous_lowercase && !result.ends_with(' ') {
                result.push(' ');
            }
            if result.is_empty() || result.ends_with(' ') {
                result.extend(character.to_uppercase());
            } else {
                result.push(character);
            }
        }
        previous_lowercase = character.is_ascii_lowercase();
    }
    result.trim().to_string()
}

async fn scan_directory(
    repo: &FsPath,
    start: PathBuf,
    results: &mut Vec<ScreenSource>,
) -> Result<(), AppError> {
    let mut directories = VecDeque::from([(start, 0usize)]);
    let mut visited_files = 0usize;

    while let Some((directory, depth)) = directories.pop_front() {
        if depth > 12 || visited_files >= MAX_SOURCE_FILES {
            continue;
        }
        let mut entries = tokio::fs::read_dir(&directory)
            .await
            .map_err(|error| AppError::bad_request(format!("读取项目源码目录失败：{error}")))?;

        while let Some(entry) = entries
            .next_entry()
            .await
            .map_err(|error| AppError::bad_request(format!("枚举项目源码失败：{error}")))?
        {
            let file_type = entry
                .file_type()
                .await
                .map_err(|error| AppError::bad_request(format!("读取项目文件信息失败：{error}")))?;
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() {
                if !IGNORED_SOURCE_DIRECTORIES
                    .contains(&entry.file_name().to_string_lossy().as_ref())
                {
                    directories.push_back((entry.path(), depth + 1));
                }
                continue;
            }
            if !file_type.is_file() {
                continue;
            }

            visited_files += 1;
            let path = entry.path();
            let supported = path
                .extension()
                .and_then(|extension| extension.to_str())
                .is_some_and(|extension| {
                    matches!(
                        extension.to_ascii_lowercase().as_str(),
                        "dart" | "tsx" | "jsx" | "ts" | "js" | "vue"
                    )
                });
            if !supported {
                continue;
            }
            let metadata = entry
                .metadata()
                .await
                .map_err(|error| AppError::bad_request(format!("读取项目文件信息失败：{error}")))?;
            if metadata.len() > MAX_SOURCE_BYTES {
                continue;
            }
            let contents = tokio::fs::read(&path)
                .await
                .map_err(|error| AppError::bad_request(format!("读取项目源码失败：{error}")))?;
            let contents = String::from_utf8_lossy(&contents);
            let Some(relative) = path.strip_prefix(repo).ok() else {
                continue;
            };
            let source_path = relative.to_string_lossy().replace('\\', "/");
            for name in screen_component_names(&path, &contents) {
                results.push(ScreenSource {
                    name,
                    source_path: source_path.clone(),
                });
            }
        }
    }

    Ok(())
}

async fn scan_project_sources(
    repo: &FsPath,
    target_stack: &str,
) -> Result<Vec<ScreenSource>, AppError> {
    let mut results = Vec::new();

    if target_stack == "flutter" {
        for package_root in find_flutter_package_roots(repo).await? {
            scan_directory(repo, package_root.join("lib"), &mut results).await?;
        }
    } else {
        let directories: &[&str] = match target_stack {
            "react_native" => &["src", "app", "screens"],
            "web" => &["src", "app", "pages"],
            _ => &["src", "lib"],
        };
        for relative in directories {
            let start = repo.join(relative);
            match tokio::fs::metadata(&start).await {
                Ok(metadata) if metadata.is_dir() => {
                    scan_directory(repo, start, &mut results).await?;
                }
                Ok(_) => {}
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => {
                    return Err(AppError::bad_request(format!(
                        "无法访问项目源码目录：{error}"
                    )));
                }
            }
        }
    }

    results.sort_by(|left, right| {
        left.source_path
            .cmp(&right.source_path)
            .then(left.name.cmp(&right.name))
    });
    results
        .dedup_by(|left, right| left.source_path == right.source_path && left.name == right.name);
    Ok(results)
}

async fn is_directory(path: &FsPath) -> Result<bool, AppError> {
    match tokio::fs::metadata(path).await {
        Ok(metadata) => Ok(metadata.is_dir()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(AppError::bad_request(format!(
            "无法访问 Flutter 项目目录：{error}"
        ))),
    }
}

async fn is_flutter_package(path: &FsPath) -> Result<bool, AppError> {
    let manifest = path.join("pubspec.yaml");
    match tokio::fs::metadata(&manifest).await {
        Ok(metadata) if metadata.is_file() => is_directory(&path.join("lib")).await,
        Ok(_) => Ok(false),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(AppError::bad_request(format!(
            "无法读取 Flutter 项目清单：{error}"
        ))),
    }
}

pub(crate) async fn find_flutter_package_roots(repo: &FsPath) -> Result<Vec<PathBuf>, AppError> {
    if is_flutter_package(repo).await? {
        return Ok(vec![repo.to_path_buf()]);
    }

    let mut roots = Vec::new();
    let mut directories = VecDeque::from([(repo.to_path_buf(), 0usize)]);
    let mut visited = 0usize;
    while let Some((directory, depth)) = directories.pop_front() {
        if depth > MAX_PACKAGE_SEARCH_DEPTH || visited >= MAX_PACKAGE_SEARCH_DIRECTORIES {
            break;
        }
        visited += 1;

        if directory != repo && is_flutter_package(&directory).await? {
            roots.push(directory);
            continue;
        }

        let mut entries = tokio::fs::read_dir(&directory)
            .await
            .map_err(|error| AppError::bad_request(format!("读取项目目录失败：{error}")))?;
        while let Some(entry) = entries
            .next_entry()
            .await
            .map_err(|error| AppError::bad_request(format!("枚举项目目录失败：{error}")))?
        {
            let file_type = entry
                .file_type()
                .await
                .map_err(|error| AppError::bad_request(format!("读取项目目录信息失败：{error}")))?;
            if !file_type.is_dir()
                || file_type.is_symlink()
                || IGNORED_SOURCE_DIRECTORIES
                    .contains(&entry.file_name().to_string_lossy().as_ref())
            {
                continue;
            }
            directories.push_back((entry.path(), depth + 1));
        }
    }
    roots.sort();
    Ok(roots)
}

async fn project_source_info(
    state: &AppState,
    project_id: &str,
) -> Result<(Option<PathBuf>, String), AppError> {
    let project: Option<(String, String)> =
        sqlx::query_as("SELECT repo_path, target_stack FROM projects WHERE id = ?")
            .bind(project_id)
            .fetch_optional(&state.pool)
            .await?;
    let (repo_path, target_stack) = project.ok_or_else(|| AppError::not_found("项目不存在"))?;
    if repo_path.trim().is_empty() {
        return Ok((None, target_stack));
    }
    let root = tokio::fs::canonicalize(repo_path)
        .await
        .map_err(|_| AppError::bad_request("项目目录不存在或无法访问"))?;
    Ok((Some(root), target_stack))
}

pub async fn screens(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(project_id): Path<String>,
) -> Result<Json<ProjectScreens>, AppError> {
    ensure_local_request(peer, &headers)?;
    let (root, target_stack) = project_source_info(&state, &project_id).await?;
    let sources = if let Some(root) = root {
        scan_project_sources(&root, &target_stack).await?
    } else {
        Vec::new()
    };
    let screenshots = sqlx::query_as::<_, AndroidScreenshot>(
        "SELECT id, project_id, device_id, screen_name, image_url, created_at
         FROM android_screenshots
         WHERE project_id = ?
         ORDER BY created_at DESC
         LIMIT 100",
    )
    .bind(&project_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(ProjectScreens {
        sources,
        screenshots,
    }))
}

pub async fn capture_screen(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(state): State<AppState>,
    Path(project_id): Path<String>,
    Json(payload): Json<CaptureScreenRequest>,
) -> Result<(StatusCode, Json<AndroidScreenshot>), AppError> {
    ensure_local_request(peer, &headers)?;
    require_online_device(&payload.device_id).await?;
    let screen_name = payload.screen_name.trim();
    if screen_name.is_empty() || screen_name.chars().count() > 160 {
        return Err(AppError::bad_request(
            "界面名称不能为空且不能超过 160 个字符",
        ));
    }

    let project_exists: Option<(String,)> = sqlx::query_as("SELECT id FROM projects WHERE id = ?")
        .bind(&project_id)
        .fetch_optional(&state.pool)
        .await?;
    if project_exists.is_none() {
        return Err(AppError::not_found("项目不存在"));
    }

    let output = run_command(
        "adb",
        &["-s", &payload.device_id, "exec-out", "screencap", "-p"],
    )
    .await?;
    if output.stdout.len() > MAX_SCREENSHOT_BYTES
        || !output.stdout.starts_with(b"\x89PNG\r\n\x1a\n")
    {
        return Err(AppError::unavailable("模拟器未返回有效的 PNG 截图"));
    }

    let id = Uuid::new_v4().to_string();
    let filename = format!("android-{id}.png");
    let image_url = state
        .image_storage
        .store(&filename, "image/png", output.stdout)
        .await?;

    let insert = sqlx::query(
        "INSERT INTO android_screenshots
         (id, project_id, device_id, screen_name, image_url)
         VALUES (?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&project_id)
    .bind(&payload.device_id)
    .bind(screen_name)
    .bind(&image_url)
    .execute(&state.pool)
    .await;

    if let Err(error) = insert {
        if let Err(cleanup_error) = state.image_storage.remove(&filename).await {
            tracing::warn!(error = ?cleanup_error, "failed to clean up screenshot after database error");
        }
        return Err(error.into());
    }

    let screenshot = sqlx::query_as::<_, AndroidScreenshot>(
        "SELECT id, project_id, device_id, screen_name, image_url, created_at
         FROM android_screenshots WHERE id = ?",
    )
    .bind(&id)
    .fetch_one(&state.pool)
    .await?;

    Ok((StatusCode::CREATED, Json(screenshot)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selects_nested_go_main_package() {
        let backend_root = std::env::temp_dir().join("app-factory-go-server");
        let package_dir = backend_root.join("cmd").join("api");
        let utility_dir = backend_root.join("cmd").join("migrate");
        let output = format!(
            "{}\texample.com/server/cmd/migrate\n{}\texample.com/server/cmd/api\n",
            utility_dir.display(),
            package_dir.display()
        );

        assert_eq!(
            select_go_main_package(&output, &backend_root).unwrap(),
            "example.com/server/cmd/api"
        );
    }

    #[tokio::test]
    async fn finds_go_server_in_workspace_parent() {
        let workspace = std::env::temp_dir().join(format!("app-factory-go-{}", Uuid::new_v4()));
        let project_root = workspace.join("mobile");
        let server_root = workspace.join("server");
        tokio::fs::create_dir_all(&project_root).await.unwrap();
        tokio::fs::create_dir_all(&server_root).await.unwrap();
        tokio::fs::write(server_root.join("go.mod"), "module example.com/server\n")
            .await
            .unwrap();

        let expected = tokio::fs::canonicalize(&server_root).await.unwrap();
        let result = find_go_backend_root(&project_root).await;
        let _ = tokio::fs::remove_dir_all(&workspace).await;

        assert_eq!(result.unwrap(), expected);
    }

    #[test]
    fn finds_screen_classes_and_named_files() {
        let names = screen_component_names(
            FsPath::new("lib/home_page.dart"),
            "class HomePage extends StatelessWidget {}\nclass ProfileScreen extends StatefulWidget {}",
        );

        assert!(names.contains(&"HomePage".to_string()));
        assert!(names.contains(&"ProfileScreen".to_string()));

        let fallback = screen_component_names(
            FsPath::new("lib/screens/checkout_page.dart"),
            "void buildCheckout() {}",
        );
        assert_eq!(fallback, vec!["Checkout Page"]);
    }

    #[tokio::test]
    async fn scans_flutter_screens_from_a_nested_package() {
        let repo = std::env::temp_dir().join(format!("app-factory-scan-{}", Uuid::new_v4()));
        let package = repo.join("frontend");
        let page = package.join("lib/src/pages/home_page.dart");
        tokio::fs::create_dir_all(page.parent().unwrap())
            .await
            .unwrap();
        tokio::fs::write(package.join("pubspec.yaml"), "name: test_app\n")
            .await
            .unwrap();
        tokio::fs::write(&page, "class HomePage extends StatelessWidget {}")
            .await
            .unwrap();

        let result = scan_project_sources(&repo, "flutter").await;
        let _ = tokio::fs::remove_dir_all(&repo).await;
        let sources = result.unwrap();

        assert_eq!(sources.len(), 1);
        assert_eq!(sources[0].name, "HomePage");
        assert_eq!(
            sources[0].source_path,
            "frontend/lib/src/pages/home_page.dart"
        );
    }

    #[test]
    fn parses_only_devices_and_models_from_adb_output() {
        let output = "List of devices attached\nemulator-5554 device product:sdk model:Pixel_8 device:emu64x\nemulator-5556 offline\n";
        let devices = parse_devices(output);

        assert_eq!(devices.len(), 2);
        assert_eq!(devices[0].model.as_deref(), Some("Pixel_8"));
        assert_eq!(devices[1].state, "offline");
    }
}
