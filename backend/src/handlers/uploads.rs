use axum::{
    extract::{Multipart, State},
    Json,
};
use std::path::Path;
use uuid::Uuid;

use crate::{error::AppError, handlers::AppState, models::UploadResponse};

const MAX_UPLOAD_BYTES: usize = 8 * 1024 * 1024;

pub async fn upload(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<Json<UploadResponse>, AppError> {
    while let Some(field) = multipart.next_field().await? {
        if field.name() != Some("file") {
            continue;
        }

        let file_name = field.file_name().unwrap_or("image").to_string();
        let extension = Path::new(&file_name)
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();

        if !matches!(extension.as_str(), "jpg" | "jpeg" | "png" | "webp" | "gif") {
            return Err(AppError::bad_request(
                "仅支持 jpg / jpeg / png / webp / gif 图片",
            ));
        }

        let content_type = field.content_type().unwrap_or("").to_string();
        if !content_type.is_empty() && !content_type.starts_with("image/") {
            return Err(AppError::bad_request("上传文件不是图片"));
        }
        let content_type = if content_type.is_empty() {
            match extension.as_str() {
                "jpg" | "jpeg" => "image/jpeg",
                "png" => "image/png",
                "webp" => "image/webp",
                "gif" => "image/gif",
                _ => unreachable!("extension was validated above"),
            }
        } else {
            content_type.as_str()
        };

        let data = field.bytes().await?;
        if data.is_empty() {
            return Err(AppError::bad_request("上传文件为空"));
        }
        if data.len() > MAX_UPLOAD_BYTES {
            return Err(AppError::bad_request("图片不能超过 8MB"));
        }

        let filename = format!("{}.{}", Uuid::new_v4(), extension);
        let url = state
            .image_storage
            .store(&filename, content_type, data.to_vec())
            .await?;

        return Ok(Json(UploadResponse { url }));
    }

    Err(AppError::bad_request("没有找到 file 字段"))
}
