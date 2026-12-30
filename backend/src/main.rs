mod ai;
mod config;
mod db;
mod error;
mod handlers;
mod models;
mod seed;
mod storage;

use axum::{
    extract::DefaultBodyLimit,
    middleware,
    routing::{delete, get, patch, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::net::SocketAddr;
use tower_http::{cors::CorsLayer, services::ServeDir, trace::TraceLayer};
use tracing_subscriber::EnvFilter;

use config::Config;
use handlers::{
    android, auth, design, flutter_project, graph, icons, projects, stats, ui_assets, uploads,
    workflows, AppState,
};
use storage::ImageStorage;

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
    let image_storage = ImageStorage::new(&config).await?;

    let pool = db::init_pool(&config.database_url).await?;
    tracing::info!("database connected");

    if config.seed_demo {
        seed::seed_demo(&pool).await?;
    }

    let app_state = AppState {
        pool,
        image_storage,
        ai: ai::AiClient::new(config.ai_base_url, config.ai_api_key, config.ai_model)?,
        session_cookie_secure: config.session_cookie_secure,
        android_preview: Default::default(),
        builds: Default::default(),
        apps_dir: config.apps_dir.clone(),
    };

    let protected_api = Router::new()
        .route("/stats", get(stats::get))
        .route("/projects", get(projects::list).post(projects::create))
        .route("/projects/import", post(projects::import))
        .route("/projects/{id}/screens", get(android::screens))
        .route(
            "/projects/{id}/screens/capture",
            post(android::capture_screen),
        )
        .route(
            "/projects/{id}",
            get(projects::get)
                .patch(projects::update)
                .delete(projects::delete),
        )
        .route("/ui-assets", get(ui_assets::list).post(ui_assets::create))
        .route("/ui-assets/{id}", delete(ui_assets::delete))
        .route("/workflows", get(workflows::list).post(workflows::create))
        .route(
            "/workflows/{id}",
            get(workflows::get)
                .patch(workflows::update)
                .delete(workflows::delete),
        )
        .route(
            "/workflows/{id}/steps/{step_id}",
            patch(workflows::update_step),
        )
        .route("/workflows/{id}/ai/generate", post(workflows::ai_generate))
        .route(
            "/workflows/{id}/ai/next-step",
            post(workflows::ai_next_step),
        )
        .route(
            "/workflows/{id}/ai/review/{step_id}",
            post(workflows::ai_review_step),
        )
        .route(
            "/workflows/{id}/steps/replace",
            post(workflows::replace_steps),
        )
        .route("/uploads", post(uploads::upload))
        .route("/icons", get(icons::list).post(icons::create))
        .route("/icons/{id}", delete(icons::delete))
        .route(
            "/projects/{id}/design",
            get(design::get).put(design::update),
        )
        .route("/projects/{id}/pages", post(design::create_pages))
        .route(
            "/projects/{id}/pages/ai-generate",
            post(design::ai_generate),
        )
        .route(
            "/projects/{id}/pages/{page_id}",
            patch(design::update_page).delete(design::delete_page),
        )
        .route("/projects/{id}/pages/order", axum::routing::put(design::reorder))
        .route(
            "/projects/{id}/snapshots",
            get(design::snapshots).post(design::create_snapshot),
        )
        .route(
            "/projects/{id}/snapshots/{snapshot_id}/restore",
            post(design::restore_snapshot),
        )
        .route(
            "/page-templates",
            get(design::templates).post(design::create_template),
        )
        .route("/page-templates/{id}", delete(design::delete_template))
        .route("/projects/{id}/sources", get(flutter_project::sources))
        .route("/projects/{id}/export", post(flutter_project::write))
        .route(
            "/projects/{id}/build-apk",
            get(flutter_project::build_status).post(flutter_project::build_apk),
        )
        .route("/projects/{id}/apk", get(flutter_project::download_apk))
        .route(
            "/workflows/{id}/graph",
            get(graph::get).put(graph::save),
        )
        .route("/android/status", get(android::status))
        .route("/android/emulators/start", post(android::start_emulator))
        .route("/android/projects/{id}/run", post(android::run_project))
        .route(
            "/android/preview",
            get(android::preview_status).delete(android::stop_preview),
        )
        .route_layer(middleware::from_fn_with_state(
            app_state.clone(),
            auth::require_auth,
        ));

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/auth/status", get(auth::status))
        .route("/api/auth/setup", post(auth::setup))
        .route("/api/auth/register", post(auth::register))
        .route("/api/auth/login", post(auth::login))
        .route("/api/auth/logout", post(auth::logout))
        .nest("/api", protected_api)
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
