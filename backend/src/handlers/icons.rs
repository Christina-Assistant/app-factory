//! 图标库：自己设计的 SVG 图标和上传的图片图标。
//!
//! SVG 只当作文本存库，前端一律用 `<img src="data:image/svg+xml,...">` 展示
//! （图片上下文里脚本不会执行），不写成可直接访问的静态文件。

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{error::AppError, handlers::AppState};

const MAX_SVG_BYTES: usize = 200 * 1024;

const SELECT_ICON: &str =
    "SELECT id, project_id, name, kind, svg, image_url, tags_json, created_at FROM icons";

#[derive(Debug, sqlx::FromRow)]
struct IconRow {
    id: String,
    project_id: Option<String>,
    name: String,
    kind: String,
    svg: String,
    image_url: String,
    tags_json: String,
    created_at: NaiveDateTime,
}

#[derive(Debug, Serialize)]
pub struct Icon {
    id: String,
    project_id: Option<String>,
    name: String,
    kind: String,
    svg: String,
    image_url: String,
    tags: Vec<String>,
    created_at: NaiveDateTime,
}

impl From<IconRow> for Icon {
    fn from(row: IconRow) -> Self {
        Self {
            tags: serde_json::from_str(&row.tags_json).unwrap_or_default(),
            id: row.id,
            project_id: row.project_id,
            name: row.name,
            kind: row.kind,
            svg: row.svg,
            image_url: row.image_url,
            created_at: row.created_at,
        }
    }
}

#[derive(Debug, Deserialize, Default)]
pub struct ListIconsQuery {
    pub project_id: Option<String>,
    pub q: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateIcon {
    pub name: String,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default)]
    pub svg: String,
    #[serde(default)]
    pub image_url: String,
    #[serde(default)]
    pub tags: Vec<String>,
}

pub async fn list(
    State(state): State<AppState>,
    Query(query): Query<ListIconsQuery>,
) -> Result<Json<Vec<Icon>>, AppError> {
    let project_id = query.project_id.unwrap_or_default().trim().to_string();
    let q = query.q.unwrap_or_default().trim().to_string();
    let pattern = format!("%{q}%");

    let rows = sqlx::query_as::<_, IconRow>(&format!(
        "{SELECT_ICON}
         WHERE (? = '' OR project_id = ?)
           AND (? = '' OR name LIKE ? OR tags_json LIKE ?)
         ORDER BY created_at DESC"
    ))
    .bind(&project_id)
    .bind(&project_id)
    .bind(&q)
    .bind(&pattern)
    .bind(&pattern)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(rows.into_iter().map(Icon::from).collect()))
}

pub async fn create(
    State(state): State<AppState>,
    Json(payload): Json<CreateIcon>,
) -> Result<(StatusCode, Json<Icon>), AppError> {
    let name = payload.name.trim();
    if name.is_empty() || name.chars().count() > 120 {
        return Err(AppError::bad_request("图标名称需为 1 到 120 个字符"));
    }

    let svg = payload.svg.trim();
    let image_url = payload.image_url.trim();
    if svg.is_empty() == image_url.is_empty() {
        return Err(AppError::bad_request("请提供 SVG 内容或图片地址中的一种"));
    }
    if svg.len() > MAX_SVG_BYTES {
        return Err(AppError::bad_request("SVG 不能超过 200KB"));
    }
    if !svg.is_empty() && !(svg.starts_with("<svg") && svg.ends_with("</svg>")) {
        return Err(AppError::bad_request("SVG 内容需以 <svg 开头、</svg> 结尾"));
    }
    if image_url.chars().count() > 1000 {
        return Err(AppError::bad_request("图片链接过长"));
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

    let tags: Vec<String> = payload
        .tags
        .iter()
        .map(|tag| tag.trim().chars().take(40).collect::<String>())
        .filter(|tag| !tag.is_empty())
        .take(12)
        .collect();
    let tags_json =
        serde_json::to_string(&tags).map_err(|error| AppError::internal(error.to_string()))?;
    let kind = if svg.is_empty() { "image" } else { "svg" };
    let id = Uuid::new_v4().to_string();

    sqlx::query(
        "INSERT INTO icons (id, project_id, name, kind, svg, image_url, tags_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&project_id)
    .bind(name)
    .bind(kind)
    .bind(svg)
    .bind(image_url)
    .bind(&tags_json)
    .execute(&state.pool)
    .await?;

    let row = sqlx::query_as::<_, IconRow>(&format!("{SELECT_ICON} WHERE id = ?"))
        .bind(&id)
        .fetch_one(&state.pool)
        .await?;

    Ok((StatusCode::CREATED, Json(row.into())))
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    let result = sqlx::query("DELETE FROM icons WHERE id = ?")
        .bind(&id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::not_found("图标不存在"));
    }

    Ok(StatusCode::NO_CONTENT)
}
