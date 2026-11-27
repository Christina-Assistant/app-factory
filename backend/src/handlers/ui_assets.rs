use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;
use uuid::Uuid;

use crate::{
    error::AppError,
    handlers::AppState,
    models::{is_asset_category, CreateUiAsset, UiAsset, UiAssetRow},
};

const SELECT_ASSET: &str = "SELECT id, project_id, title, category, source_url, image_url, notes, tags_json, created_at, updated_at FROM ui_assets";

#[derive(Debug, Deserialize, Default)]
pub struct ListUiAssetsQuery {
    pub project_id: Option<String>,
    pub category: Option<String>,
    pub q: Option<String>,
}

pub async fn list(
    State(state): State<AppState>,
    Query(query): Query<ListUiAssetsQuery>,
) -> Result<Json<Vec<UiAsset>>, AppError> {
    let project_id = query.project_id.unwrap_or_default().trim().to_string();
    let category = query.category.unwrap_or_default().trim().to_string();
    let q = query.q.unwrap_or_default().trim().to_string();
    let pattern = format!("%{q}%");

    let rows = sqlx::query_as::<_, UiAssetRow>(
        "SELECT id, project_id, title, category, source_url, image_url, notes, tags_json, created_at, updated_at
         FROM ui_assets
         WHERE (? = '' OR project_id = ?)
           AND (? = '' OR category = ?)
           AND (? = '' OR title LIKE ? OR notes LIKE ?)
         ORDER BY updated_at DESC",
    )
    .bind(&project_id)
    .bind(&project_id)
    .bind(&category)
    .bind(&category)
    .bind(&q)
    .bind(&pattern)
    .bind(&pattern)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(rows.into_iter().map(UiAsset::from).collect()))
}

pub async fn create(
    State(state): State<AppState>,
    Json(payload): Json<CreateUiAsset>,
) -> Result<(StatusCode, Json<UiAsset>), AppError> {
    let title = payload.title.trim();
    if title.is_empty() {
        return Err(AppError::bad_request("素材标题不能为空"));
    }
    if title.chars().count() > 160 {
        return Err(AppError::bad_request("素材标题不能超过 160 个字符"));
    }

    if !is_asset_category(&payload.category) {
        return Err(AppError::bad_request("不支持的素材分类"));
    }

    let source_url = payload.source_url.trim();
    let image_url = payload.image_url.trim();
    let notes = payload.notes.trim();

    if source_url.chars().count() > 1000 {
        return Err(AppError::bad_request("来源链接过长"));
    }
    if image_url.chars().count() > 1000 {
        return Err(AppError::bad_request("图片链接过长"));
    }
    if notes.chars().count() > 5000 {
        return Err(AppError::bad_request("备注不能超过 5000 个字符"));
    }

    let project_id = payload
        .project_id
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    if let Some(project_id) = &project_id {
        let exists: Option<(String,)> = sqlx::query_as("SELECT id FROM projects WHERE id = ?")
            .bind(project_id)
            .fetch_optional(&state.pool)
            .await?;
        if exists.is_none() {
            return Err(AppError::bad_request("关联的项目不存在"));
        }
    }

    let mut tags: Vec<String> = Vec::new();
    for tag in payload.tags {
        let tag = tag.trim().to_string();
        if tag.is_empty() {
            continue;
        }
        if tag.chars().count() > 40 {
            return Err(AppError::bad_request("单个标签不能超过 40 个字符"));
        }
        if !tags.contains(&tag) {
            tags.push(tag);
        }
        if tags.len() >= 12 {
            break;
        }
    }

    let tags_json = serde_json::to_string(&tags)
        .map_err(|error| AppError::internal(error.to_string()))?;
    let id = Uuid::new_v4().to_string();

    sqlx::query(
        "INSERT INTO ui_assets
         (id, project_id, title, category, source_url, image_url, notes, tags_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&project_id)
    .bind(title)
    .bind(&payload.category)
    .bind(source_url)
    .bind(image_url)
    .bind(notes)
    .bind(&tags_json)
    .execute(&state.pool)
    .await?;

    let row = sqlx::query_as::<_, UiAssetRow>(&format!("{SELECT_ASSET} WHERE id = ?"))
        .bind(&id)
        .fetch_one(&state.pool)
        .await?;

    Ok((StatusCode::CREATED, Json(row.into())))
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    let result = sqlx::query("DELETE FROM ui_assets WHERE id = ?")
        .bind(&id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::not_found("UI 素材不存在"));
    }

    Ok(StatusCode::NO_CONTENT)
}
