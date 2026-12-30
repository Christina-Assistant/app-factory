import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  FolderGit2,
  GitBranch,
  Images,
  Pencil,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import { STACK_LABELS, formatDate } from '../constants';
import type { Project, UiAsset, WorkflowSummary } from '../types';
import AssetCard from '../components/AssetCard';
import AssetFormModal from '../components/AssetFormModal';
import AndroidPreviewPanel from '../components/AndroidPreviewPanel';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import ProjectFormModal from '../components/ProjectFormModal';
import StatusPill from '../components/StatusPill';
import WorkflowCard from '../components/WorkflowCard';
import WorkflowFormModal from '../components/WorkflowFormModal';
import { useToast } from '../components/Toast';

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();

  const [project, setProject] = useState<Project | null>(null);
  const [assets, setAssets] = useState<UiAsset[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [assetOpen, setAssetOpen] = useState(false);
  const [workflowOpen, setWorkflowOpen] = useState(false);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const [nextProject, nextAssets, nextWorkflows] = await Promise.all([
        api.projects.get(id),
        api.uiAssets.list({ project_id: id }),
        api.workflows.list({ project_id: id }),
      ]);
      setProject(nextProject);
      setAssets(nextAssets);
      setWorkflows(nextWorkflows);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const projectNames = useMemo(() => {
    const map: Record<string, string> = {};
    if (project) map[project.id] = project.name;
    return map;
  }, [project]);

  const removeAsset = async (asset: UiAsset) => {
    if (!window.confirm(`删除「${asset.title}」？`)) return;
    try {
      await api.uiAssets.remove(asset.id);
      setAssets((current) => current.filter((item) => item.id !== asset.id));
      toast('素材已删除');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const removeProject = async () => {
    if (!project) return;
    if (!window.confirm(`删除「${project.name}」？它的工作流会一起删除。`)) return;
    try {
      await api.projects.remove(project.id);
      toast('项目已删除');
      navigate('/projects');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (loading) {
    return <div className="loading-block">加载项目…</div>;
  }

  if (!project) {
    return (
      <div className="panel">
        <EmptyState
          title="项目不存在"
          description={error || '它可能已经被删除了。'}
          action={
            <Link className="btn" to="/projects">
              返回项目
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <Link className="back-link" to="/projects">
        <ArrowLeft size={14} />
        返回项目
      </Link>

      <PageHeader
        eyebrow="项目详情"
        title={project.name}
        subtitle={project.description || '还没有描述'}
        actions={
          <>
            <Link className="btn primary" to={`/projects/${project.id}/builder`}>
              <Smartphone size={14} />
              设计应用
            </Link>
            <button className="btn" onClick={() => setEditOpen(true)}>
              <Pencil size={14} />
              编辑
            </button>
            <button className="btn danger" onClick={removeProject}>
              <Trash2 size={14} />
              删除
            </button>
          </>
        }
      />

      <div className="detail-meta">
        <StatusPill status={project.status} />
        <span className="stack-badge">
          {STACK_LABELS[project.target_stack] ?? project.target_stack}
        </span>
        {project.repo_path ? (
          <span className="meta-item">
            <FolderGit2 size={13} />
            {project.repo_path}
          </span>
        ) : null}
        <span className="meta-item">更新 {formatDate(project.updated_at)}</span>
      </div>

      <AndroidPreviewPanel project={project} />

      <section className="panel detail-section">
        <div className="section-head">
          <div>
            <h2>
              UI 素材 <span className="count">{assets.length}</span>
            </h2>
            <p>给这个项目收集的参考、组件和流程。</p>
          </div>
          <button className="btn" onClick={() => setAssetOpen(true)}>
            <Plus size={14} />
            收录素材
          </button>
        </div>

        {assets.length ? (
          <div className="asset-grid">
            {assets.map((asset) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                projectName={projectNames[asset.project_id ?? '']}
                onDelete={() => removeAsset(asset)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Images}
            title="还没有 UI 素材"
            description="先把竞品截图、组件和流程收进来。"
            action={
              <button className="btn" onClick={() => setAssetOpen(true)}>
                <Plus size={14} />
                收录第一个素材
              </button>
            }
          />
        )}
      </section>

      <section className="panel detail-section">
        <div className="section-head">
          <div>
            <h2>
              工作流 <span className="count">{workflows.length}</span>
            </h2>
            <p>从需求到 UI 再到功能实现。</p>
          </div>
          <button className="btn" onClick={() => setWorkflowOpen(true)}>
            <Plus size={14} />
            新建工作流
          </button>
        </div>

        {workflows.length ? (
          <div className="workflow-list">
            {workflows.map((workflow) => (
              <WorkflowCard key={workflow.id} workflow={workflow} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={GitBranch}
            title="还没有工作流"
            description="默认会生成需求、UI 参考、线框、UI、功能、验收六步。"
            action={
              <button className="btn" onClick={() => setWorkflowOpen(true)}>
                <Plus size={14} />
                创建第一条工作流
              </button>
            }
          />
        )}
      </section>

      {editOpen ? (
        <ProjectFormModal
          project={project}
          onClose={() => setEditOpen(false)}
          onSaved={setProject}
        />
      ) : null}

      {assetOpen ? (
        <AssetFormModal
          projects={[project]}
          defaultProjectId={project.id}
          onClose={() => setAssetOpen(false)}
          onSaved={(asset) => setAssets((current) => [asset, ...current])}
        />
      ) : null}

      {workflowOpen ? (
        <WorkflowFormModal
          projects={[project]}
          defaultProjectId={project.id}
          onClose={() => setWorkflowOpen(false)}
          onSaved={(workflow) => navigate(`/workflows/${workflow.id}`)}
        />
      ) : null}
    </div>
  );
}
