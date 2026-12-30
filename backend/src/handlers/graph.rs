//! 工作流的流程图视图：节点就是步骤，连线表示先后依赖。
//!
//! 步骤仍存在 `workflow_steps`（列表视图和 AI 功能继续可用），这里只额外保存
//! 节点坐标与连线；保存时按连线做拓扑排序，写回步骤的 `position`。

use axum::{
    extract::{Path, State},
    Json,
};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

use crate::{
    error::AppError,
    handlers::{
        workflows::{load_detail, refresh_status},
        AppState,
    },
    models::WorkflowDetail,
};

const MAX_NODES: usize = 40;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphNode {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphEdge {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Graph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Serialize)]
pub struct SavedGraph {
    workflow: WorkflowDetail,
    graph: Graph,
}

/// 把保存过的图和当前步骤对齐：步骤可能在别处被增删（例如应用 AI 方案）。
fn merge_graph(stored: Option<Graph>, workflow: &WorkflowDetail) -> Graph {
    let stored_nodes: HashMap<String, (i32, i32)> = stored
        .as_ref()
        .map(|graph| {
            graph
                .nodes
                .iter()
                .map(|node| (node.id.clone(), (node.x, node.y)))
                .collect()
        })
        .unwrap_or_default();
    let known = workflow
        .steps
        .iter()
        .any(|step| stored_nodes.contains_key(&step.id));

    let nodes = workflow
        .steps
        .iter()
        .enumerate()
        .map(|(index, step)| {
            let (x, y) = stored_nodes
                .get(&step.id)
                .copied()
                // 没有保存过坐标的节点：每行 4 个排开。
                .unwrap_or((
                    40 + (index as i32 % 4) * 250,
                    40 + (index as i32 / 4) * 150,
                ));
            GraphNode {
                id: step.id.clone(),
                name: step.name.clone(),
                x,
                y,
            }
        })
        .collect();

    let step_ids: HashSet<&str> = workflow.steps.iter().map(|step| step.id.as_str()).collect();
    let edges = match stored {
        Some(graph) if known => graph
            .edges
            .into_iter()
            .filter(|edge| {
                step_ids.contains(edge.from.as_str()) && step_ids.contains(edge.to.as_str())
            })
            .collect(),
        // 从没画过图（或步骤整批换过）：按步骤顺序连成一条链。
        _ => workflow
            .steps
            .windows(2)
            .map(|pair| GraphEdge {
                from: pair[0].id.clone(),
                to: pair[1].id.clone(),
            })
            .collect(),
    };

    Graph { nodes, edges }
}

/// 拓扑排序；同时可执行的节点按从左到右、从上到下取。有环时返回 `None`。
fn topological_order(graph: &Graph) -> Option<Vec<usize>> {
    let index: HashMap<&str, usize> = graph
        .nodes
        .iter()
        .enumerate()
        .map(|(position, node)| (node.id.as_str(), position))
        .collect();
    let mut incoming = vec![0usize; graph.nodes.len()];
    let mut outgoing: Vec<Vec<usize>> = vec![Vec::new(); graph.nodes.len()];
    for edge in &graph.edges {
        let from = *index.get(edge.from.as_str())?;
        let to = *index.get(edge.to.as_str())?;
        outgoing[from].push(to);
        incoming[to] += 1;
    }

    let mut ready: Vec<usize> = (0..graph.nodes.len())
        .filter(|&node| incoming[node] == 0)
        .collect();
    let mut order = Vec::with_capacity(graph.nodes.len());
    while !ready.is_empty() {
        ready.sort_by_key(|&node| (graph.nodes[node].x, graph.nodes[node].y, node));
        let node = ready.remove(0);
        order.push(node);
        for &next in &outgoing[node] {
            incoming[next] -= 1;
            if incoming[next] == 0 {
                ready.push(next);
            }
        }
    }
    (order.len() == graph.nodes.len()).then_some(order)
}

async fn stored_graph(state: &AppState, workflow_id: &str) -> Result<Option<Graph>, AppError> {
    let row: Option<(String,)> =
        sqlx::query_as("SELECT graph_json FROM workflow_graphs WHERE workflow_id = ?")
            .bind(workflow_id)
            .fetch_optional(&state.pool)
            .await?;
    Ok(row.and_then(|(json,)| serde_json::from_str(&json).ok()))
}

pub async fn get(
    State(state): State<AppState>,
    Path(workflow_id): Path<String>,
) -> Result<Json<Graph>, AppError> {
    let workflow = load_detail(&state.pool, &workflow_id).await?;
    let stored = stored_graph(&state, &workflow_id).await?;
    Ok(Json(merge_graph(stored, &workflow)))
}

/// 整图保存：新节点（id 以 `new-` 开头）建步骤，图里没有的步骤删除，其余保留内容只改名和顺序。
pub async fn save(
    State(state): State<AppState>,
    Path(workflow_id): Path<String>,
    Json(mut graph): Json<Graph>,
) -> Result<Json<SavedGraph>, AppError> {
    if graph.nodes.is_empty() || graph.nodes.len() > MAX_NODES {
        return Err(AppError::bad_request("流程图需要 1 到 40 个节点"));
    }
    if graph.edges.len() > MAX_NODES * MAX_NODES {
        return Err(AppError::bad_request("连线过多"));
    }

    let mut tx = state.pool.begin().await?;
    let exists: Option<(String,)> =
        sqlx::query_as("SELECT id FROM workflows WHERE id = ? FOR UPDATE")
            .bind(&workflow_id)
            .fetch_optional(&mut *tx)
            .await?;
    if exists.is_none() {
        return Err(AppError::not_found("工作流不存在"));
    }
    let existing: Vec<(String,)> =
        sqlx::query_as("SELECT id FROM workflow_steps WHERE workflow_id = ?")
            .bind(&workflow_id)
            .fetch_all(&mut *tx)
            .await?;
    let existing: HashSet<String> = existing.into_iter().map(|(id,)| id).collect();

    // 校验节点并给新节点分配真实 id。
    let mut renamed: HashMap<String, String> = HashMap::new();
    let mut seen = HashSet::new();
    for node in &mut graph.nodes {
        node.name = node.name.trim().to_string();
        if node.name.is_empty() || node.name.chars().count() > 120 {
            return Err(AppError::bad_request("节点名称需为 1 到 120 个字符"));
        }
        if !seen.insert(node.id.clone()) {
            return Err(AppError::bad_request("节点 id 重复"));
        }
        if node.id.starts_with("new-") {
            let id = Uuid::new_v4().to_string();
            renamed.insert(std::mem::replace(&mut node.id, id.clone()), id);
        } else if !existing.contains(&node.id) {
            return Err(AppError::bad_request("流程图包含不属于该工作流的节点"));
        }
    }
    let ids: HashSet<&str> = graph.nodes.iter().map(|node| node.id.as_str()).collect();
    let mut pairs = HashSet::new();
    let mut edges = Vec::new();
    for edge in &graph.edges {
        let from = renamed.get(&edge.from).unwrap_or(&edge.from).clone();
        let to = renamed.get(&edge.to).unwrap_or(&edge.to).clone();
        if from == to || !ids.contains(from.as_str()) || !ids.contains(to.as_str()) {
            return Err(AppError::bad_request("连线指向了不存在的节点"));
        }
        if pairs.insert((from.clone(), to.clone())) {
            edges.push(GraphEdge { from, to });
        }
    }
    graph.edges = edges;
    let order = topological_order(&graph)
        .ok_or_else(|| AppError::bad_request("连线形成了环路，无法确定执行顺序"))?;

    for id in &existing {
        if !ids.contains(id.as_str()) {
            sqlx::query("DELETE FROM workflow_steps WHERE id = ? AND workflow_id = ?")
                .bind(id)
                .bind(&workflow_id)
                .execute(&mut *tx)
                .await?;
        }
    }
    for (position, &index) in order.iter().enumerate() {
        let node = &graph.nodes[index];
        let position = (position + 1) as i32;
        if existing.contains(&node.id) {
            sqlx::query(
                "UPDATE workflow_steps SET position = ?, name = ? WHERE id = ? AND workflow_id = ?",
            )
            .bind(position)
            .bind(&node.name)
            .bind(&node.id)
            .bind(&workflow_id)
            .execute(&mut *tx)
            .await?;
        } else {
            sqlx::query(
                "INSERT INTO workflow_steps
                 (id, workflow_id, position, name, status, output, acceptance_criteria, notes)
                 VALUES (?, ?, ?, ?, 'pending', '', '', '')",
            )
            .bind(&node.id)
            .bind(&workflow_id)
            .bind(position)
            .bind(&node.name)
            .execute(&mut *tx)
            .await?;
        }
    }

    let graph_json =
        serde_json::to_string(&graph).map_err(|error| AppError::internal(error.to_string()))?;
    sqlx::query(
        "INSERT INTO workflow_graphs (workflow_id, graph_json) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE graph_json = ?",
    )
    .bind(&workflow_id)
    .bind(&graph_json)
    .bind(&graph_json)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    refresh_status(&state.pool, &workflow_id).await?;

    Ok(Json(SavedGraph {
        workflow: load_detail(&state.pool, &workflow_id).await?,
        graph,
    }))
}
