pub mod android;
pub mod auth;
pub mod design;
pub mod flutter_project;
pub mod graph;
pub mod icons;
pub mod projects;
pub mod stats;
pub mod ui_assets;
pub mod uploads;
pub mod workflows;

use axum::http::{header::ORIGIN, HeaderMap, Uri};
use sqlx::MySqlPool;
use std::{
    collections::HashMap,
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::Arc,
};
use tokio::sync::Mutex;

use crate::ai::AiClient;
use crate::error::AppError;
use crate::storage::ImageStorage;

#[derive(Clone)]
pub struct AppState {
    pub pool: MySqlPool,
    pub image_storage: ImageStorage,
    pub ai: AiClient,
    pub session_cookie_secure: bool,
    pub android_preview: Arc<Mutex<Option<android::PreviewProcess>>>,
    /// 按项目记录最近一次 APK 打包任务。
    pub builds: Arc<Mutex<HashMap<String, flutter_project::BuildJob>>>,
    /// 没填仓库目录的应用在这里建工程。
    pub apps_dir: PathBuf,
}

/// `canonicalize` 在 Windows 上返回 `\\?\C:\...`，`cmd.exe` 不接受这样的工作目录。
pub fn plain_path(path: &Path) -> PathBuf {
    let text = path.to_string_lossy();
    match text.strip_prefix(r"\\?\") {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => PathBuf::from(rest),
        _ => path.to_path_buf(),
    }
}

pub fn ensure_local_request(peer: SocketAddr, headers: &HeaderMap) -> Result<(), AppError> {
    let local_origin = headers
        .get(ORIGIN)
        .and_then(|value| value.to_str().ok())
        .map(|origin| {
            origin.parse::<Uri>().ok().is_some_and(|uri| {
                matches!(uri.scheme_str(), Some("http" | "https"))
                    && uri
                        .host()
                        .is_some_and(|host| matches!(host, "localhost" | "127.0.0.1" | "::1"))
            })
        })
        .unwrap_or(true);

    if peer.ip().is_loopback() && local_origin {
        Ok(())
    } else {
        Err(AppError::forbidden("仅允许本机页面使用此功能"))
    }
}
