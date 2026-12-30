use anyhow::Context;
use std::path::PathBuf;

#[derive(Clone)]
pub struct Config {
    pub database_url: String,
    pub server_addr: String,
    pub upload_dir: PathBuf,
    pub image_storage: String,
    pub minio: Option<MinioConfig>,
    pub session_cookie_secure: bool,
    pub ai_base_url: String,
    pub ai_api_key: Option<String>,
    pub ai_model: String,
    pub seed_demo: bool,
    /// 新建应用的 Flutter 工程放在这里（`APPS_DIR`，默认 `apps`）。
    pub apps_dir: PathBuf,
}

#[derive(Clone)]
pub struct MinioConfig {
    pub endpoint: String,
    pub access_key: String,
    pub secret_key: String,
    pub bucket: String,
    pub region: String,
    pub public_url: String,
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let database_url = std::env::var("DATABASE_URL").unwrap_or_else(|_| {
            "mysql://app_factory:app_factory@127.0.0.1:3306/app_factory".into()
        });

        let server_addr = std::env::var("SERVER_ADDR").unwrap_or_else(|_| "127.0.0.1:8091".into());

        let upload_dir =
            PathBuf::from(std::env::var("UPLOAD_DIR").unwrap_or_else(|_| "uploads".into()));

        let image_storage = std::env::var("IMAGE_STORAGE").unwrap_or_else(|_| "local".into());
        if !matches!(image_storage.as_str(), "local" | "minio") {
            anyhow::bail!("IMAGE_STORAGE 仅支持 local 或 minio");
        }

        let minio = if image_storage == "minio" {
            Some(MinioConfig {
                endpoint: required_env("MINIO_ENDPOINT")?,
                access_key: required_env("MINIO_ACCESS_KEY")?,
                secret_key: required_env("MINIO_SECRET_KEY")?,
                bucket: required_env("MINIO_BUCKET")?,
                region: std::env::var("MINIO_REGION").unwrap_or_else(|_| "us-east-1".into()),
                public_url: required_env("MINIO_PUBLIC_URL")?,
            })
        } else {
            None
        };

        let session_cookie_secure = match std::env::var("SESSION_COOKIE_SECURE") {
            Ok(value) if matches!(value.as_str(), "1" | "true" | "TRUE") => true,
            Ok(value) if matches!(value.as_str(), "0" | "false" | "FALSE") => false,
            Ok(_) => anyhow::bail!("SESSION_COOKIE_SECURE 仅支持 true 或 false"),
            Err(_) => false,
        };

        let ai_base_url =
            std::env::var("AI_BASE_URL").unwrap_or_else(|_| "https://api.openai.com/v1".into());
        let ai_api_key = std::env::var("AI_API_KEY")
            .ok()
            .filter(|value| !value.trim().is_empty());
        let ai_model = std::env::var("AI_MODEL").unwrap_or_else(|_| "gpt-4o-mini".into());

        let seed_demo = match std::env::var("SEED_DEMO") {
            Ok(value) => !matches!(value.as_str(), "0" | "false" | "FALSE" | "no"),
            Err(_) => true,
        };

        std::fs::create_dir_all(&upload_dir)
            .with_context(|| format!("无法创建上传目录 {:?}", upload_dir))?;

        Ok(Self {
            database_url,
            server_addr,
            upload_dir,
            image_storage,
            minio,
            session_cookie_secure,
            ai_base_url,
            ai_api_key,
            ai_model,
            seed_demo,
            apps_dir: PathBuf::from(std::env::var("APPS_DIR").unwrap_or_else(|_| "apps".into())),
        })
    }
}

fn required_env(key: &str) -> anyhow::Result<String> {
    let value = std::env::var(key).with_context(|| format!("启用 MinIO 时必须设置 {key}"))?;
    if value.trim().is_empty() {
        anyhow::bail!("启用 MinIO 时 {key} 不能为空");
    }
    Ok(value)
}
