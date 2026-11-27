mod config;
mod db;
mod error;
mod handlers;
mod models;
mod seed;

use axum::{
    extract::DefaultBodyLimit,
    routing::{delete, get, patch, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::net::SocketAddr;
use tower_http::{cors::CorsLayer, services::ServeDir, trace::TraceLayer};
use tracing_subscriber::EnvFilter;

use config::Config;
use handlers::{android, projects, stats, ui_assets, uploads, workflows, AppState};

async fn health(
    axum::extract::State(state): axum::extract::State<AppState>,
) -> (axum::http::StatusCode, Json<Value>) {
    match sqlx::query("SELECT 1").execute(&state.pool).await {
        Ok(_) => (
            axum::http::StatusCode::OK,
            Json(json!({ "status": "ok", "database": "connected" })),
        ),
        Err(error) => {
            tracing::error!(error = %error, "database health check failed");
            (
                axum::http::StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({ "status": "unavailable", "database": "disconnected" })),
            )
        }
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "app_factory_backend=info,tower_http=info".into()),
        )
        .init();

    let config = Config::from_env()?;

    let pool = db::init_pool(&config.database_url).await?;
    tracing::info!("database connected");

    if config.seed_demo {
        seed::seed_demo(&pool).await?;
    }

    let app_state = AppState {
        pool,
        upload_dir: config.upload_dir.clone(),
        android_preview: Default::default(),
    };

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/stats", get(stats::get))
        .route("/api/projects", get(projects::list).post(projects::create))
        .route("/api/projects/import", post(projects::import))
        .route("/api/projects/{id}/screens", get(android::screens))
        .route(
            "/api/projects/{id}/screens/capture",
            post(android::capture_screen),
        )
        .route(
            "/api/projects/{id}",
            get(projects::get)
                .patch(projects::update)
                .delete(projects::delete),
        )
        .route(
            "/api/ui-assets",
            get(ui_assets::list).post(ui_assets::create),
        )
        .route("/api/ui-assets/{id}", delete(ui_assets::delete))
        .route(
            "/api/workflows",
            get(workflows::list).post(workflows::create),
        )
        .route(
            "/api/workflows/{id}",
            get(workflows::get)
                .patch(workflows::update)
                .delete(workflows::delete),
        )
        .route(
            "/api/workflows/{id}/steps/{step_id}",
            patch(workflows::update_step),
        )
        .route("/api/uploads", post(uploads::upload))
        .route("/api/android/status", get(android::status))
        .route(
            "/api/android/emulators/start",
            post(android::start_emulator),
        )
        .route("/api/android/projects/{id}/run", post(android::run_project))
        .route(
            "/api/android/preview",
            get(android::preview_status).delete(android::stop_preview),
        )
        .nest_service("/uploads", ServeDir::new(config.upload_dir.clone()))
        .layer(DefaultBodyLimit::max(12 * 1024 * 1024))
        .layer(CorsLayer::permissive())
        .layer(TraceLayer::new_for_http())
        .with_state(app_state);

    let listener = tokio::net::TcpListener::bind(&config.server_addr).await?;
    tracing::info!(
        "app-factory backend listening on http://{}",
        config.server_addr
    );

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await?;
    Ok(())
}
