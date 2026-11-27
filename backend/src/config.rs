use anyhow::Context;
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub server_addr: String,
    pub upload_dir: PathBuf,
    pub seed_demo: bool,
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let database_url = std::env::var("DATABASE_URL")
            .unwrap_or_else(|_| "mysql://app_factory:app_factory@127.0.0.1:3306/app_factory".into());

        let server_addr = std::env::var("SERVER_ADDR")
            .unwrap_or_else(|_| "127.0.0.1:8091".into());

        let upload_dir = PathBuf::from(
            std::env::var("UPLOAD_DIR").unwrap_or_else(|_| "uploads".into()),
        );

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
            seed_demo,
        })
    }
}
