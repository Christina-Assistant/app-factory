use axum::{
    extract::{ConnectInfo, Path, Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    net::SocketAddr,
    path::{Path as FsPath, PathBuf},
};
use uuid::Uuid;

use crate::{
    error::AppError,
    handlers::{ensure_local_request, AppState},
    models::{is_project_status, is_target_stack, CreateProject, Project, UpdateProject},
};

const SELECT_PROJECT: &str = "SELECT id, name, description, target_stack, status, repo_path, cover_url, created_at, updated_at FROM projects";

#[derive(Debug, Deserialize, Default)]
pub struct ListProjectsQuery {
    pub q: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ImportProjectRequest {
    pub repo_path: String,
}

#[derive(Debug, Serialize)]
struct ProjectManifest {
    name: String,
    description: String,
    target_stack: String,
}

fn clean_name(value: &str) -> Result<String, AppError> {
    let name = value.trim();
    if name.is_empty() {
        return Err(AppError::bad_request("项目名称不能为空"));
    }
    if name.chars().count() > 120 {
        return Err(AppError::bad_request("项目名称不能超过 120 个字符"));
    }
    Ok(name.to_string())
}

fn clean_text(value: &str, max: usize, field: &str) -> Result<String, AppError> {
    let value = value.trim();
    if value.chars().count() > max {
        return Err(AppError::bad_request(format!(
            "{field}不能超过 {max} 个字符"
        )));
    }
    Ok(value.to_string())
}

fn yaml_scalar(manifest: &str, key: &str) -> Option<String> {
    manifest
        .lines()
        .find_map(|line| {
            if line.trim_start() != line {
                return None;
            }
            let (field, value) = line.split_once(':')?;
            if field.trim() != key {
                return None;
            }

            let value = value
                .split_once(" #")
                .map_or(value, |(value, _)| value)
                .trim();
            if value.is_empty() || matches!(value, "|" | ">" | "|-" | ">-") {
                return None;
            }
            Some(value.trim_matches(['\'', '"']).to_string())
        })
        .filter(|value| !value.is_empty())
}

fn manifest_from_files(
    root: &FsPath,
    pubspec: Option<&str>,
    package_json: Option<&str>,
) -> Result<ProjectManifest, AppError> {
    let fallback_name = root
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("Imported project")
        .replace('_', " ");

    if let Some(pubspec) = pubspec {
        let target_stack = if pubspec
            .lines()
            .any(|line| line.trim_start().starts_with("flutter:"))
        {
            "flutter"
        } else {
            "other"
        };
        return Ok(ProjectManifest {
            name: yaml_scalar(pubspec, "name").unwrap_or(fallback_name),
            description: yaml_scalar(pubspec, "description").unwrap_or_default(),
            target_stack: target_stack.to_string(),
        });
    }

    if let Some(package_json) = package_json {
        let package: Value = serde_json::from_str(package_json)
            .map_err(|_| AppError::bad_request("package.json 不是有效的 JSON"))?;
        let has_react_native = ["dependencies", "devDependencies"]
            .iter()
            .filter_map(|section| package.get(section).and_then(Value::as_object))
            .any(|dependencies| dependencies.contains_key("react-native"));

        return Ok(ProjectManifest {
            name: package
                .get("name")
                .and_then(Value::as_str)
                .filter(|name| !name.trim().is_empty())
                .map(str::to_string)
                .unwrap_or(fallback_name),
            description: package
                .get("description")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            target_stack: if has_react_native {
                "react_native"
            } else {
                "web"
            }
            .to_string(),
        });
    }

    Err(AppError::bad_request(
        "目录中未找到 pubspec.yaml 或 package.json",
    ))
}

async fn read_manifest(root: &FsPath, filename: &str) -> Result<Option<String>, AppError> {
    match tokio::fs::read_to_string(root.join(filename)).await {
        Ok(contents) => Ok(Some(contents)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(AppError::bad_request(format!(
            "无法读取 {filename}：{error}"
        ))),
    }
}

async fn fetch_project(state: &AppState, id: &str) -> Result<Project, AppError> {
    sqlx::query_as::<_, Project>(&format!("{SELECT_PROJECT} WHERE id = ?"))
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| AppError::not_found("项目不存在"))
}

pub async fn list(
    State(state): State<AppState>,
    Query(query): Query<ListProjectsQuery>,
) -> Result<Json<Vec<Project>>, AppError> {
    let q = query.q.unwrap_or_default().trim().to_string();
    let status = query.status.unwrap_or_default();
    let pattern = format!("%{q}%");

    let projects = sqlx::query_as::<_, Project>(
        "SELECT id, name, description, target_stack, status, repo_path, cover_url, created_at, updated_at
         FROM projects
         WHERE (? = '' OR name LIKE ? OR description LIKE ?)
           AND (? = '' OR status = ?)
         ORDER BY updated_at DESC",
    )
    .bind(&q)
    .bind(&pattern)
    .bind(&pattern)
    .bind(&status)
    .bind(&status)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(projects))
}

pub async fn create(
    State(state): State<AppState>,
    Json(payload): Json<CreateProject>,
) -> Result<(StatusCode, Json<Project>), AppError> {
    let name = clean_name(&payload.name)?;
    let description = clean_text(&payload.description, 5000, "项目描述")?;
    let repo_path = clean_text(&payload.repo_path, 500, "仓库路径")?;
    let cover_url = clean_text(&payload.cover_url, 1000, "封面地址")?;

    if !is_target_stack(&payload.target_stack) {
        return Err(AppError::bad_request("不支持的目标技术栈"));
    }
    if !is_project_status(&payload.status) {
        return Err(AppError::bad_request("不支持的项目状态"));
    }

    let id = Uuid::new_v4().to_string();

    sqlx::query(
        "INSERT INTO projects
         (id, name, description, target_stack, status, repo_path, cover_url)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&name)
    .bind(&description)
    .bind(&payload.target_stack)
    .bind(&payload.status)
    .bind(&repo_path)
    .bind(&cover_url)
    .execute(&state.pool)
    .await?;

    let project = fetch_project(&state, &id).await?;
    Ok((StatusCode::CREATED, Json(project)))
}

pub async fn import(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(payload): Json<ImportProjectRequest>,
) -> Result<(StatusCode, Json<Project>), AppError> {
    ensure_local_request(peer, &headers)?;

    let requested_path = PathBuf::from(payload.repo_path.trim());
    if !requested_path.is_absolute() {
        return Err(AppError::bad_request("请提供项目目录的绝对路径"));
    }
    let root = tokio::fs::canonicalize(&requested_path)
        .await
        .map_err(|_| AppError::bad_request("项目目录不存在或无法访问"))?;
    if !tokio::fs::metadata(&root)
        .await
        .map_err(|_| AppError::bad_request("无法读取项目目录"))?
        .is_dir()
    {
        return Err(AppError::bad_request("指定路径不是目录"));
    }

    let root_text = root.to_string_lossy().to_string();
    if root_text.chars().count() > 500 {
        return Err(AppError::bad_request("项目目录路径不能超过 500 个字符"));
    }

    let pubspec = read_manifest(&root, "pubspec.yaml").await?;
    let package_json = if pubspec.is_none() {
        read_manifest(&root, "package.json").await?
    } else {
        None
    };
    let manifest = manifest_from_files(&root, pubspec.as_deref(), package_json.as_deref())?;
    let name = clean_name(&manifest.name)?;
    let description = clean_text(&manifest.description, 5000, "项目描述")?;

    let existing: Option<Project> =
        sqlx::query_as(&format!("{SELECT_PROJECT} WHERE repo_path = ?"))
            .bind(&root_text)
            .fetch_optional(&state.pool)
            .await?;
    if existing.is_some() {
        return Err(AppError::conflict("该目录已导入为项目"));
    }

    if !is_target_stack(&manifest.target_stack) {
        return Err(AppError::bad_request("无法识别项目技术栈"));
    }

    let id = Uuid::new_v4().to_string();
    sqlx::query(
        "INSERT INTO projects
         (id, name, description, target_stack, status, repo_path, cover_url)
         VALUES (?, ?, ?, ?, 'development', ?, '')",
    )
    .bind(&id)
    .bind(&name)
    .bind(&description)
    .bind(&manifest.target_stack)
    .bind(&root_text)
    .execute(&state.pool)
    .await?;

    Ok((StatusCode::CREATED, Json(fetch_project(&state, &id).await?)))
}

pub async fn get(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Project>, AppError> {
    Ok(Json(fetch_project(&state, &id).await?))
}

pub async fn update(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(payload): Json<UpdateProject>,
) -> Result<Json<Project>, AppError> {
    let existing = fetch_project(&state, &id).await?;

    let name = match payload.name {
        Some(value) => clean_name(&value)?,
        None => existing.name,
    };
    let description = match payload.description {
        Some(value) => clean_text(&value, 5000, "项目描述")?,
        None => existing.description,
    };
    let target_stack = payload.target_stack.unwrap_or(existing.target_stack);
    let status = payload.status.unwrap_or(existing.status);
    let repo_path = match payload.repo_path {
        Some(value) => clean_text(&value, 500, "仓库路径")?,
        None => existing.repo_path,
    };
    let cover_url = match payload.cover_url {
        Some(value) => clean_text(&value, 1000, "封面地址")?,
        None => existing.cover_url,
    };

    if !is_target_stack(&target_stack) {
        return Err(AppError::bad_request("不支持的目标技术栈"));
    }
    if !is_project_status(&status) {
        return Err(AppError::bad_request("不支持的项目状态"));
    }

    sqlx::query(
        "UPDATE projects
         SET name = ?, description = ?, target_stack = ?, status = ?, repo_path = ?, cover_url = ?
         WHERE id = ?",
    )
    .bind(&name)
    .bind(&description)
    .bind(&target_stack)
    .bind(&status)
    .bind(&repo_path)
    .bind(&cover_url)
    .bind(&id)
    .execute(&state.pool)
    .await?;

    Ok(Json(fetch_project(&state, &id).await?))
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    let result = sqlx::query("DELETE FROM projects WHERE id = ?")
        .bind(&id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::not_found("项目不存在"));
    }

    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_flutter_manifest() {
        let manifest = manifest_from_files(
            FsPath::new("daily_planner"),
            Some("name: daily_planner\ndescription: A planner\ndependencies:\n  flutter:\n    sdk: flutter\n"),
            None,
        )
        .expect("valid Flutter manifest");

        assert_eq!(manifest.name, "daily_planner");
        assert_eq!(manifest.description, "A planner");
        assert_eq!(manifest.target_stack, "flutter");
    }

    #[test]
    fn detects_react_native_and_web_manifests() {
        let react_native = manifest_from_files(
            FsPath::new("mobile-app"),
            None,
            Some(r#"{"name":"mobile-app","dependencies":{"react-native":"1"}}"#),
        )
        .expect("valid React Native manifest");
        let web = manifest_from_files(
            FsPath::new("dashboard"),
            None,
            Some(r#"{"name":"dashboard","description":"Admin UI","dependencies":{"react":"1"}}"#),
        )
        .expect("valid web manifest");

        assert_eq!(react_native.target_stack, "react_native");
        assert_eq!(web.name, "dashboard");
        assert_eq!(web.description, "Admin UI");
        assert_eq!(web.target_stack, "web");
    }

    #[test]
    fn rejects_directories_without_supported_manifests() {
        let error = manifest_from_files(FsPath::new("empty-project"), None, None)
            .expect_err("missing manifests should be rejected");

        assert!(matches!(error, AppError::BadRequest(_)));
    }
}
