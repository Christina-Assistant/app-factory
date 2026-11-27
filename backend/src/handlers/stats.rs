use axum::{extract::State, Json};

use crate::{error::AppError, handlers::AppState, models::Stats};

pub async fn get(State(state): State<AppState>) -> Result<Json<Stats>, AppError> {
    let stats = sqlx::query_as::<_, Stats>(
        "SELECT
            (SELECT COUNT(*) FROM projects) AS projects,
            (SELECT COUNT(*) FROM ui_assets) AS ui_assets,
            (SELECT COUNT(*) FROM workflows) AS workflows,
            (SELECT COUNT(*) FROM workflows WHERE status = 'running') AS running_workflows,
            (SELECT COUNT(*) FROM projects WHERE status = 'shipped') AS shipped_projects",
    )
    .fetch_one(&state.pool)
    .await?;

    Ok(Json(stats))
}
