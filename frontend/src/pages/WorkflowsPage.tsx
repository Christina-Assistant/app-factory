import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GitBranch, Plus } from 'lucide-react';
import { api } from '../api';
import {
  WORKFLOW_STATUSES,
  WORKFLOW_STATUS_LABELS,
} from '../constants';
import type { Project, WorkflowSummary } from '../types';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import WorkflowCard from '../components/WorkflowCard';
import WorkflowFormModal from '../components/WorkflowFormModal';

export default function WorkflowsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [nextWorkflows, nextProjects] = await Promise.all([
        api.workflows.list(),
        api.projects.list(),
      ]);
      setWorkflows(nextWorkflows);
      setProjects(nextProjects);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (searchParams.get('new') === '1') setModalOpen(true);
  }, [searchParams]);

  const filtered = useMemo(() => {
    return workflows.filter((workflow) => {
      const matchesProject =
        projectFilter === 'all' || workflow.project_id === projectFilter;
      const matchesStatus =
        statusFilter === 'all' || workflow.status === statusFilter;
      return matchesProject && matchesStatus;
    });
  }, [workflows, projectFilter, statusFilter]);

  const visibleStatuses =
    statusFilter === 'all' ? WORKFLOW_STATUSES : [statusFilter];

  const closeModal = () => {
    setModalOpen(false);
    if (searchParams.get('new') === '1') setSearchParams({}, { replace: true });
  };

  return (
    <div>
      <PageHeader
        eyebrow="工作流"
        title="工作流"
        subtitle="需求 → UI 参考 → 线框 → UI 设计 → 功能实现 → 验收。"
        actions={
          <button className="btn primary" onClick={() => setModalOpen(true)}>
            <Plus size={15} />
            新建工作流
          </button>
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

      <div className="toolbar">
        <select
          className="filter-select"
          value={projectFilter}
          onChange={(event) => setProjectFilter(event.target.value)}
        >
          <option value="all">全部项目</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <select
          className="filter-select"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="all">全部状态</option>
          {WORKFLOW_STATUSES.map((status) => (
            <option key={status} value={status}>
              {WORKFLOW_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
        <span className="toolbar-count">{filtered.length} 条</span>
      </div>

      {loading ? (
        <div className="loading-block">加载工作流…</div>
      ) : workflows.length ? (
        <div className="workflow-board-scroll">
          <div
            className="workflow-board"
            style={{
              gridTemplateColumns: `repeat(${visibleStatuses.length}, minmax(230px, 1fr))`,
            }}
          >
            {visibleStatuses.map((status) => {
              const items = filtered.filter((workflow) => workflow.status === status);
              return (
                <section className="workflow-column" key={status}>
                  <header>
                    <span className={`status-dot s-${status}`} />
                    <h2>{WORKFLOW_STATUS_LABELS[status]}</h2>
                    <span className="column-count">{items.length}</span>
                  </header>
                  <div className="workflow-column-body">
                    {items.length ? (
                      items.map((workflow) => (
                        <WorkflowCard key={workflow.id} workflow={workflow} />
                      ))
                    ) : (
                      <div className="column-empty">暂无</div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="panel">
          <EmptyState
            icon={GitBranch}
            title="还没有工作流"
            description="给一个项目建一条从需求到验收的流水线。"
            action={
              <button className="btn primary" onClick={() => setModalOpen(true)}>
                <Plus size={15} />
                新建工作流
              </button>
            }
          />
        </div>
      )}

      {modalOpen ? (
        <WorkflowFormModal
          projects={projects}
          defaultProjectId={projectFilter === 'all' ? undefined : projectFilter}
          onClose={closeModal}
          onSaved={(workflow) => navigate(`/workflows/${workflow.id}`)}
        />
      ) : null}
    </div>
  );
}
