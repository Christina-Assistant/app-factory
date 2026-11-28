use crate::models::DEFAULT_STEPS;
use sqlx::MySqlPool;
use uuid::Uuid;

pub async fn seed_demo(pool: &MySqlPool) -> anyhow::Result<()> {
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects")
        .fetch_one(pool)
        .await?;

    if count > 0 {
        return Ok(());
    }

    let link_id = Uuid::new_v4().to_string();
    let outdoor_id = Uuid::new_v4().to_string();
    let link_workflow_id = Uuid::new_v4().to_string();
    let outdoor_workflow_id = Uuid::new_v4().to_string();

    let mut tx = pool.begin().await?;

    sqlx::query(
        "INSERT INTO projects
         (id, name, description, target_stack, status, repo_path, cover_url)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&link_id)
    .bind("Link 同城")
    .bind("本地社交 + 服务 + 闲置 + 组局的 Flutter 应用，当前主线。")
    .bind("flutter")
    .bind("development")
    .bind("F:\\AI\\Link")
    .bind("")
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO projects
         (id, name, description, target_stack, status, repo_path, cover_url)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&outdoor_id)
    .bind("户外地图")
    .bind("露营 / 徒步的离线情报库，先做单城市 MVP。")
    .bind("flutter")
    .bind("design")
    .bind("")
    .bind("")
    .execute(&mut *tx)
    .await?;

    let assets = [
        (
            "社区 Feed 信息流",
            "screen",
            "https://mobbin.com",
            "参考卡片式 feed + 顶部城市切换；封面图比例 4:5。",
            serde_json::to_string(&["feed", "social", "V1"])?,
            Some(link_id.clone()),
        ),
        (
            "宠物档案卡片",
            "component",
            "https://dribbble.com",
            "头像 + 品种 / 年龄 / 疫苗状态的紧凑卡片。",
            serde_json::to_string(&["pet", "card"])?,
            Some(link_id.clone()),
        ),
        (
            "营地详情页",
            "screen",
            "",
            "离线可用，突出设施、费用、路况和信号。",
            serde_json::to_string(&["outdoor", "detail"])?,
            Some(outdoor_id.clone()),
        ),
    ];

    for (title, category, source_url, notes, tags_json, project_id) in assets {
        sqlx::query(
            "INSERT INTO ui_assets
             (id, project_id, title, category, source_url, image_url, notes, tags_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(project_id)
        .bind(title)
        .bind(category)
        .bind(source_url)
        .bind("")
        .bind(notes)
        .bind(tags_json)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query("INSERT INTO workflows (id, project_id, name, status) VALUES (?, ?, ?, ?)")
        .bind(&link_workflow_id)
        .bind(&link_id)
        .bind("Link 同城 · V1 迭代")
        .bind("running")
        .execute(&mut *tx)
        .await?;

    let link_steps = [
        (
            "done",
            "完成 V1 需求池，聚焦社区 / 闲置 / 组局。",
            "需求已冻结。",
        ),
        (
            "done",
            "收集 20 个本地社交 / 服务类 UI 参考。",
            "素材已进 UI 库。",
        ),
        (
            "running",
            "输出首页、社区、发布三条主流程线框。",
            "首页先做。",
        ),
        ("pending", "", ""),
        ("pending", "", ""),
        ("pending", "", ""),
    ];

    for (index, (name, (status, output, notes))) in
        DEFAULT_STEPS.iter().zip(link_steps.iter()).enumerate()
    {
        sqlx::query(
            "INSERT INTO workflow_steps
             (id, workflow_id, position, name, status, output, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(&link_workflow_id)
        .bind((index + 1) as i32)
        .bind(*name)
        .bind(*status)
        .bind(*output)
        .bind(*notes)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query("INSERT INTO workflows (id, project_id, name, status) VALUES (?, ?, ?, ?)")
        .bind(&outdoor_workflow_id)
        .bind(&outdoor_id)
        .bind("户外地图 · 单城市 MVP")
        .bind("draft")
        .execute(&mut *tx)
        .await?;

    let outdoor_steps = [
        ("done", "确定单城市 + 50 个种子营地。", ""),
        ("running", "收集竞品与离线地图 UI 参考。", ""),
        ("pending", "", ""),
        ("pending", "", ""),
        ("pending", "", ""),
        ("pending", "", ""),
    ];

    for (index, (name, (status, output, notes))) in
        DEFAULT_STEPS.iter().zip(outdoor_steps.iter()).enumerate()
    {
        sqlx::query(
            "INSERT INTO workflow_steps
             (id, workflow_id, position, name, status, output, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(&outdoor_workflow_id)
        .bind((index + 1) as i32)
        .bind(*name)
        .bind(*status)
        .bind(*output)
        .bind(*notes)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    tracing::info!("seeded demo projects");

    Ok(())
}
