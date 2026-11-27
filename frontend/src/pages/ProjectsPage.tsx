import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FolderInput, Plus, Search } from 'lucide-react';
import { api } from '../api';
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
} from '../constants';
import type { Project } from '../types';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import ProjectCard from '../components/ProjectCard';
import ProjectFormModal from '../components/ProjectFormModal';
import ProjectImportModal from '../components/ProjectImportModal';

export default function ProjectsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Project | undefined>();

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setProjects(await api.projects.list());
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
    if (searchParams.get('new') === '1') setFormOpen(true);
  }, [searchParams]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return projects.filter((project) => {
      const matchesKeyword =
        !keyword ||
        project.name.toLowerCase().includes(keyword) ||
        project.description.toLowerCase().includes(keyword);
      const matchesStatus = status === 'all' || project.status === status;
      return matchesKeyword && matchesStatus;
    });
  }, [projects, query, status]);

  const closeForm = () => {
    setFormOpen(false);
    setEditing(undefined);
    if (searchParams.get('new') === '1') setSearchParams({}, { replace: true });
  };

  const openCreate = () => {
    setEditing(undefined);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        eyebrow="项目"
        title="App 项目"
        subtitle="导入或登记本地应用项目，再把 UI 素材和实现工作流组织起来。"
        actions={
          <>
            <button className="btn" onClick={() => setImportOpen(true)}>
              <FolderInput size={15} />
              导入本地项目
            </button>
            <button className="btn primary" onClick={openCreate}>
              <Plus size={15} />
              新建项目
            </button>
          </>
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
        <label className="search-box">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索项目名称 / 描述"
          />
        </label>
        <select
          className="filter-select"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="all">全部状态</option>
          {PROJECT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {PROJECT_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="loading-block">加载项目中…</div>
      ) : filtered.length ? (
        <div className="project-grid">
          {filtered.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onEdit={() => {
                setEditing(project);
                setFormOpen(true);
              }}
            />
          ))}
        </div>
      ) : (
        <div className="panel">
          <EmptyState
            title={projects.length ? '没有匹配的项目' : '还没有项目'}
            description={
              projects.length
                ? '换个关键词或状态试试。'
                : '先建一个 Flutter 项目，再开始收 UI 和跑工作流。'
            }
            action={
              <button className="btn primary" onClick={openCreate}>
                <Plus size={15} />
                新建项目
              </button>
            }
          />
        </div>
      )}

      {formOpen ? (
        <ProjectFormModal
          project={editing}
          onClose={closeForm}
          onSaved={(saved) => {
            setProjects((current) => {
              const exists = current.some((project) => project.id === saved.id);
              return exists
                ? current.map((project) => (project.id === saved.id ? saved : project))
                : [saved, ...current];
            });
            if (!editing) navigate(`/projects/${saved.id}`);
          }}
        />
      ) : null}
      {importOpen ? (
        <ProjectImportModal
          onClose={() => setImportOpen(false)}
          onImported={(project) => {
            setProjects((current) => [project, ...current]);
            navigate(`/projects/${project.id}`);
          }}
        />
      ) : null}
    </div>
  );
}
