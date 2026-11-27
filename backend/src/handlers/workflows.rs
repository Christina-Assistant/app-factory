use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;
use sqlx::MySqlPool;
use uuid::Uuid;

use crate::{
    error::AppError,
    handlers::AppState,
    models::{
        is_step_status, is_workflow_status, CreateWorkflow, UpdateStep, UpdateWorkflow,
        WorkflowDetail, WorkflowStep, WorkflowSummary, DEFAULT_STEPS,
    },
};

const SELECT_WORKFLOW: &str = "SELECT w.id, w.project_id, p.name AS project_name, w.name, w.status, w.created_at, w.updated_at
    FROM workflows w
    JOIN projects p ON p.id = w.project_id";

const SELECT_STEP: &str = "SELECT id, workflow_id, position, name, status, output, notes, updated_at FROM workflow_steps";

#[derive(Debug, Deserialize, Default)]
pub struct ListWorkflowsQuery {
    pub project_id: Option<String>,
    pub status: Option<String>,
}

async fn load_summary(pool: &MySqlPool, id: &str) -> Result<WorkflowSummary, AppError> {
    sqlx::query_as::<_, WorkflowSummary>(&format!("{SELECT_WORKFLOW} WHERE w.id = ?"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::not_found("工作流不存在"))
}

async fn load_detail(pool: &MySqlPool, id: &str) -> Result<WorkflowDetail, AppError> {
    let summary = load_summary(pool, id).await?;
    let steps = sqlx::query_as::<_, WorkflowStep>(&format!(
        "{SELECT_STEP} WHERE workflow_id = ? ORDER BY position ASC"
    ))
    .bind(id)
    .fetch_all(pool)
    .await?;

    Ok(WorkflowDetail::new(summary, steps))
}

pub async fn list(
    State(state): State<AppState>,
    Query(query): Query<ListWorkflowsQuery>,
) -> Result<Json<Vec<WorkflowSummary>>, AppError> {
    let project_id = query.project_id.unwrap_or_default().trim().to_string();
    let status = query.status.unwrap_or_default().trim().to_string();

    let workflows = sqlx::query_as::<_, WorkflowSummary>(&format!(
        "{SELECT_WORKFLOW}
         WHERE (? = '' OR w.project_id = ?)
           AND (? = '' OR w.status = ?)
         ORDER BY w.updated_at DESC"
    ))
    .bind(&project_id)
    .bind(&project_id)
    .bind(&status)
    .bind(&status)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(workflows))
}

pub async fn create(
    State(state): State<AppState>,
    Json(payload): Json<CreateWorkflow>,
) -> Result<(StatusCode, Json<WorkflowDetail>), AppError> {
    let project_id = payload.project_id.trim().to_string();
    if project_id.is_empty() {
        return Err(AppError::bad_request("请选择关联项目"));
    }

    let project: Option<(String,)> = sqlx::query_as("SELECT name FROM projects WHERE id = ?")
        .bind(&project_id)
        .fetch_optional(&state.pool)
        .await?;
    let project_name = project
        .ok_or_else(|| AppError::bad_request("关联的项目不存在"))?
        .0;

    let name = payload
        .name
        .unwrap_or_else(|| format!("{project_name} · 新工作流"));
    let name = name.trim();
    if name.is_empty() {
        return Err(AppError::bad_request("工作流名称不能为空"));
    }
    if name.chars().count() > 160 {
        return Err(AppError::bad_request("工作流名称不能超过 160 个字符"));
    }

    let id = Uuid::new_v4().to_string();
    let mut tx = state.pool.begin().await?;

    sqlx::query(
        "INSERT INTO workflows (id, project_id, name, status) VALUES (?, ?, ?, 'draft')",
    )
    .bind(&id)
    .bind(&project_id)
    .bind(name)
    .execute(&mut *tx)
    .await?;

    for (index, step_name) in DEFAULT_STEPS.iter().enumerate() {
        sqlx::query(
            "INSERT INTO workflow_steps
             (id, workflow_id, position, name, status, output, notes)
             VALUES (?, ?, ?, ?, 'pending', '', '')",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(&id)
        .bind((index + 1) as i32)
        .bind(*step_name)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;

    Ok((
        StatusCode::CREATED,
        Json(load_detail(&state.pool, &id).await?),
    ))
}

pub async fn get(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<WorkflowDetail>, AppError> {
    Ok(Json(load_detail(&state.pool, &id).await?))
}

pub async fn update(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(payload): Json<UpdateWorkflow>,
) -> Result<Json<WorkflowDetail>, AppError> {
    let existing = load_summary(&state.pool, &id).await?;

    let name = match payload.name {
        Some(value) => {
            let value = value.trim();
            if value.is_empty() {
                return Err(AppError::bad_request("工作流名称不能为空"));
            }
            if value.chars().count() > 160 {
                return Err(AppError::bad_request("工作流名称不能超过 160 个字符"));
            }
            value.to_string()
        }
        None => existing.name,
    };
    let status = payload.status.unwrap_or(existing.status);
    if !is_workflow_status(&status) {
        return Err(AppError::bad_request("不支持的工作流状态"));
    }

    sqlx::query("UPDATE workflows SET name = ?, status = ? WHERE id = ?")
        .bind(&name)
        .bind(&status)
        .bind(&id)
        .execute(&state.pool)
        .await?;

    Ok(Json(load_detail(&state.pool, &id).await?))
}

pub async fn update_step(
    State(state): State<AppState>,
    Path((workflow_id, step_id)): Path<(String, String)>,
    Json(payload): Json<UpdateStep>,
) -> Result<Json<WorkflowDetail>, AppError> {
    let step = sqlx::query_as::<_, WorkflowStep>(&format!(
        "{SELECT_STEP} WHERE id = ? AND workflow_id = ?"
    ))
    .bind(&step_id)
    .bind(&workflow_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::not_found("工作流步骤不存在"))?;

    let status = payload.status.unwrap_or(step.status);
    if !is_step_status(&status) {
        return Err(AppError::bad_request("不支持的步骤状态"));
    }

    let output = payload.output.unwrap_or(step.output);
    let notes = payload.notes.unwrap_or(step.notes);
    if output.chars().count() > 20_000 || notes.chars().count() > 20_000 {
        return Err(AppError::bad_request("步骤内容不能超过 20000 个字符"));
    }

    sqlx::query(
        "UPDATE workflow_steps
         SET status = ?, output = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND workflow_id = ?",
    )
    .bind(&status)
    .bind(&output)
    .bind(&notes)
    .bind(&step_id)
    .bind(&workflow_id)
    .execute(&state.pool)
    .await?;

    sqlx::query(
        "UPDATE workflows
         SET status = CASE
             WHEN EXISTS (SELECT 1 FROM workflow_steps WHERE workflow_id = ? AND status = 'blocked') THEN 'blocked'
             WHEN NOT EXISTS (SELECT 1 FROM workflow_steps WHERE workflow_id = ? AND status <> 'done') THEN 'done'
             WHEN EXISTS (SELECT 1 FROM workflow_steps WHERE workflow_id = ? AND status IN ('running', 'done')) THEN 'running'
             ELSE 'draft'
           END,
           updated_at = CURRENT_TIMESTAMP
         WHERE id = ?",
    )
    .bind(&workflow_id)
    .bind(&workflow_id)
    .bind(&workflow_id)
    .bind(&workflow_id)
    .execute(&state.pool)
    .await?;

    Ok(Json(load_detail(&state.pool, &workflow_id).await?))
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    let result = sqlx::query("DELETE FROM workflows WHERE id = ?")
        .bind(&id)
        .execute(&state.pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::not_found("工作流不存在"));
    }

    Ok(StatusCode::NO_CONTENT)
}
