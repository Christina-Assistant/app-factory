use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};

pub const PROJECT_STATUSES: [&str; 6] = [
    "idea",
    "design",
    "development",
    "testing",
    "shipped",
    "archived",
];
pub const TARGET_STACKS: [&str; 4] = ["flutter", "react_native", "web", "other"];
pub const ASSET_CATEGORIES: [&str; 5] = ["screen", "component", "flow", "style", "other"];
pub const WORKFLOW_STATUSES: [&str; 4] = ["draft", "running", "blocked", "done"];
pub const STEP_STATUSES: [&str; 4] = ["pending", "running", "done", "blocked"];

pub const DEFAULT_STEPS: [&str; 6] = [
    "需求梳理",
    "UI 参考",
    "线框 / 信息架构",
    "UI 设计",
    "功能实现",
    "验收 / 发布",
];

pub fn is_project_status(value: &str) -> bool {
    PROJECT_STATUSES.contains(&value)
}

pub fn is_target_stack(value: &str) -> bool {
    TARGET_STACKS.contains(&value)
}

pub fn is_asset_category(value: &str) -> bool {
    ASSET_CATEGORIES.contains(&value)
}

pub fn is_workflow_status(value: &str) -> bool {
    WORKFLOW_STATUSES.contains(&value)
}

pub fn is_step_status(value: &str) -> bool {
    STEP_STATUSES.contains(&value)
}

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub description: String,
    pub target_stack: String,
    pub status: String,
    pub repo_path: String,
    pub cover_url: String,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

#[derive(Debug, Deserialize)]
pub struct CreateProject {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_stack")]
    pub target_stack: String,
    #[serde(default = "default_project_status")]
    pub status: String,
    #[serde(default)]
    pub repo_path: String,
    #[serde(default)]
    pub cover_url: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProject {
    pub name: Option<String>,
    pub description: Option<String>,
    pub target_stack: Option<String>,
    pub status: Option<String>,
    pub repo_path: Option<String>,
    pub cover_url: Option<String>,
}

fn default_stack() -> String {
    "flutter".into()
}

fn default_project_status() -> String {
    "idea".into()
}

#[derive(Debug, sqlx::FromRow)]
pub struct UiAssetRow {
    pub id: String,
    pub project_id: Option<String>,
    pub title: String,
    pub category: String,
    pub source_url: String,
    pub image_url: String,
    pub notes: String,
    pub tags_json: String,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

#[derive(Debug, Serialize)]
pub struct UiAsset {
    pub id: String,
    pub project_id: Option<String>,
    pub title: String,
    pub category: String,
    pub source_url: String,
    pub image_url: String,
    pub notes: String,
    pub tags: Vec<String>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

impl From<UiAssetRow> for UiAsset {
    fn from(row: UiAssetRow) -> Self {
        let tags = serde_json::from_str::<Vec<String>>(&row.tags_json).unwrap_or_default();
        Self {
            id: row.id,
            project_id: row.project_id,
            title: row.title,
            category: row.category,
            source_url: row.source_url,
            image_url: row.image_url,
            notes: row.notes,
            tags,
            created_at: row.created_at,
            updated_at: row.updated_at,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateUiAsset {
    pub title: String,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default = "default_asset_category")]
    pub category: String,
    #[serde(default)]
    pub source_url: String,
    #[serde(default)]
    pub image_url: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub tags: Vec<String>,
}

fn default_asset_category() -> String {
    "screen".into()
}

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct WorkflowSummary {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub name: String,
    pub status: String,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct WorkflowStep {
    pub id: String,
    pub workflow_id: String,
    pub position: i32,
    pub name: String,
    pub status: String,
    pub output: String,
    pub acceptance_criteria: String,
    pub notes: String,
    pub updated_at: NaiveDateTime,
}

#[derive(Debug, Serialize)]
pub struct WorkflowDetail {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub name: String,
    pub status: String,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
    pub steps: Vec<WorkflowStep>,
}

impl WorkflowDetail {
    pub fn new(summary: WorkflowSummary, steps: Vec<WorkflowStep>) -> Self {
        Self {
            id: summary.id,
            project_id: summary.project_id,
            project_name: summary.project_name,
            name: summary.name,
            status: summary.status,
            created_at: summary.created_at,
            updated_at: summary.updated_at,
            steps,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateWorkflow {
    pub project_id: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateWorkflow {
    pub name: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateStep {
    pub status: Option<String>,
    pub output: Option<String>,
    pub acceptance_criteria: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Stats {
    pub projects: i64,
    pub ui_assets: i64,
    pub workflows: i64,
    pub running_workflows: i64,
    pub shipped_projects: i64,
}

#[derive(Debug, Serialize)]
pub struct UploadResponse {
    pub url: String,
}
