import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  FolderKanban,
  GitBranch,
  Images,
  Plus,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import {
  PROJECT_STATUS_LABELS,
  STACK_LABELS,
  WORKFLOW_STATUS_LABELS,
  formatDate,
} from '../constants';
import type { Project, Stats, WorkflowSummary } from '../types';
import PageHeader from '../components/PageHeader';
import StatusPill from '../components/StatusPill';
import EmptyState from '../components/EmptyState';

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [nextStats, nextProjects, nextWorkflows] = await Promise.all([
        api.stats(),
        api.projects.list(),
        api.workflows.list(),
      ]);
      setStats(nextStats);
      setProjects(nextProjects);
      setWorkflows(nextWorkflows);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const activeWorkflows = workflows
    .filter((workflow) => workflow.status === 'running' || workflow.status === 'blocked')
    .slice(0, 4);

  const statItems = [
    { label: '项目', value: stats?.projects ?? 0, icon: FolderKanban, note: 'App 项目' },
    { label: 'UI 素材', value: stats?.ui_assets ?? 0, icon: Images, note: '截图 / 组件 / 流程' },
    { label: '工作流', value: stats?.workflows ?? 0, icon: GitBranch, note: '设计到功能' },
    { label: '进行中', value: stats?.running_workflows ?? 0, icon: Sparkles, note: '正在推进' },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="工作概览"
        title="App 工厂总览"
        subtitle="项目、UI 素材和工作流在同一条流水线上。"
        actions={
          <Link className="btn primary" to="/projects?new=1">
            <Plus size={15} />
            新建项目
          </Link>
        }
      />

      {error ? (
        <div className="error-banner">
          <span>{error}</span>
          <button className="text-btn" onClick={load}>
            重试
          </button>
        </div>
      ) : null}

      <div className="stat-grid">
        {statItems.map((item) => {
          const Icon = item.icon;
          return (
            <div className="stat-card" key={item.label}>
              <div className="stat-icon">
                <Icon size={17} />
              </div>
              <span className="stat-label">{item.label}</span>
              <strong>{loading ? '—' : item.value}</strong>
              <span className="stat-note">{item.note}</span>
            </div>
          );
        })}
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="section-head">
            <div>
              <h2>最近项目</h2>
              <p>按最近更新排序</p>
            </div>
            <Link className="text-link" to="/projects">
              查看全部 <ArrowRight size={13} />
            </Link>
          </div>

          {loading ? (
            <div className="loading-line">加载中…</div>
          ) : projects.length ? (
            <div className="compact-list">
              {projects.slice(0, 5).map((project) => (
                <Link
                  className="compact-row"
                  key={project.id}
                  to={`/projects/${project.id}`}
                >
                  <span className="compact-avatar">
                    {project.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="compact-main">
                    <strong>{project.name}</strong>
                    <small>
                      {STACK_LABELS[project.target_stack] ?? project.target_stack} ·{' '}
                      {PROJECT_STATUS_LABELS[project.status] ?? project.status}
                    </small>
                  </span>
                  <StatusPill status={project.status} />
                  <span className="compact-date">{formatDate(project.updated_at)}</span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="还没有项目"
              description="从新建一个 Flutter 项目开始。"
              action={
                <Link className="btn primary" to="/projects?new=1">
                  <Plus size={15} />
                  新建项目
                </Link>
              }
            />
          )}
        </section>

        <section className="panel">
          <div className="section-head">
            <div>
              <h2>进行中的工作流</h2>
              <p>进行中 + 受阻</p>
            </div>
            <Link className="text-link" to="/workflows">
              查看全部 <ArrowRight size={13} />
            </Link>
          </div>

          {loading ? (
            <div className="loading-line">加载中…</div>
          ) : activeWorkflows.length ? (
            <div className="compact-list">
              {activeWorkflows.map((workflow) => (
                <Link
                  className="compact-row"
                  key={workflow.id}
                  to={`/workflows/${workflow.id}`}
                >
                  <span className="compact-icon">
                    <GitBranch size={15} />
                  </span>
                  <span className="compact-main">
                    <strong>{workflow.name}</strong>
                    <small>{workflow.project_name}</small>
                  </span>
                  <StatusPill status={workflow.status} kind="workflow" />
                  <span className="compact-date">{formatDate(workflow.updated_at)}</span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="没有进行中的工作流"
              description="从项目里创建一条从 UI 到功能的工作流。"
              action={
                <Link className="btn" to="/workflows">
                  去工作流
                </Link>
              }
            />
          )}
        </section>
      </div>

      <section className="quick-grid">
        <Link className="quick-card" to="/projects?new=1">
          <span className="quick-icon">
            <FolderKanban size={18} />
          </span>
          <strong>建一个 App 项目</strong>
          <p>先登记目标技术栈和仓库，再往里收 UI、跑工作流。</p>
          <span className="quick-go">
            开始 <ArrowRight size={14} />
          </span>
        </Link>
        <Link className="quick-card" to="/ui-library?new=1">
          <span className="quick-icon">
            <Images size={18} />
          </span>
          <strong>收录一组 UI 参考</strong>
          <p>截图、组件、流程、风格，统一进库并关联项目。</p>
          <span className="quick-go">
            去收录 <ArrowRight size={14} />
          </span>
        </Link>
        <Link className="quick-card" to="/workflows?new=1">
          <span className="quick-icon">
            <GitBranch size={18} />
          </span>
          <strong>跑一条工作流</strong>
          <p>需求 → UI 参考 → 线框 → UI → 功能 → 验收。</p>
          <span className="quick-go">
            新建 <ArrowRight size={14} />
          </span>
        </Link>
      </section>

      {!loading && workflows.length ? (
        <p className="dashboard-foot">
          当前共 {workflows.length} 条工作流，{stats?.running_workflows ?? 0} 条进行中。
          已完成项目 {stats?.shipped_projects ?? 0} 个。
        </p>
      ) : null}
    </div>
  );
}
