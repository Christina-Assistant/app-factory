use anyhow::Context;
use aws_credential_types::Credentials;
use aws_sdk_s3::{config::Region, primitives::ByteStream};
use std::path::PathBuf;

use crate::{config::Config, error::AppError};

#[derive(Clone)]
pub enum ImageStorage {
    Local {
        upload_dir: PathBuf,
    },
    Minio {
        client: aws_sdk_s3::Client,
        bucket: String,
        public_url: String,
    },
}

impl ImageStorage {
    pub async fn new(config: &Config) -> anyhow::Result<Self> {
        match config.image_storage.as_str() {
            "local" => Ok(Self::Local {
                upload_dir: config.upload_dir.clone(),
            }),
            "minio" => {
                let minio = config.minio.as_ref().context("MinIO 配置缺失")?;
                let credentials = Credentials::new(
                    &minio.access_key,
                    &minio.secret_key,
                    None,
                    None,
                    "app-factory",
                );
                let shared_config = aws_config::defaults(aws_config::BehaviorVersion::latest())
                    .region(Region::new(minio.region.clone()))
                    .credentials_provider(credentials)
                    .endpoint_url(&minio.endpoint)
                    .load()
                    .await;
                let s3_config = aws_sdk_s3::config::Builder::from(&shared_config)
                    .force_path_style(true)
                    .build();

                Ok(Self::Minio {
                    client: aws_sdk_s3::Client::from_conf(s3_config),
                    bucket: minio.bucket.clone(),
                    public_url: minio.public_url.trim_end_matches('/').to_owned(),
                })
            }
            _ => anyhow::bail!("不支持的图片存储配置"),
        }
    }

    pub async fn store(
        &self,
        filename: &str,
        content_type: &str,
        data: Vec<u8>,
    ) -> Result<String, AppError> {
        match self {
            Self::Local { upload_dir } => {
                tokio::fs::write(upload_dir.join(filename), data).await?;
                Ok(format!("/uploads/{filename}"))
            }
            Self::Minio {
                client,
                bucket,
                public_url,
            } => {
                let key = format!("images/{filename}");
                client
                    .put_object()
                    .bucket(bucket)
                    .key(&key)
                    .content_type(content_type)
                    .body(ByteStream::from(data))
                    .send()
                    .await
                    .map_err(|error| AppError::internal(format!("MinIO 图片上传失败：{error}")))?;
                Ok(format!("{public_url}/{key}"))
            }
        }
    }

    pub async fn remove(&self, filename: &str) -> Result<(), AppError> {
        match self {
            Self::Local { upload_dir } => {
                tokio::fs::remove_file(upload_dir.join(filename)).await?;
                Ok(())
            }
            Self::Minio { client, bucket, .. } => {
                client
                    .delete_object()
                    .bucket(bucket)
                    .key(format!("images/{filename}"))
                    .send()
                    .await
                    .map_err(|error| AppError::internal(format!("MinIO 图片清理失败：{error}")))?;
                Ok(())
            }
        }
    }
}
