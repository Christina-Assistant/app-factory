import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileSearch, Smartphone, Wand2 } from 'lucide-react';
import { api } from '../api';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import { useToast } from '../components/Toast';
import { STACK_LABELS } from '../constants';
import type { Project } from '../types';

export default function BuilderHomePage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [path, setPath] = useState('');

  const importProject = async (event: FormEvent) => {
    event.preventDefault();
    if (!path.trim()) return;
    setCreating(true);
    try {
      const project = await api.projects.import(path.trim());
      navigate(`/projects/${project.id}/builder?import=1`);
    } catch (error) {
      // 目录已经导入过时，直接打开那个项目。
      // 库里存的是规范化路径，可能带 \\?\ 前缀。
      const plain = (value: string) =>
        value.replace(/^\\\\\?\\/, '').replace(/[\\/]+$/, '').toLowerCase();
      const existing = projects?.find((item) => plain(item.repo_path) === plain(path.trim()));
      if (existing) {
        navigate(`/projects/${existing.id}/builder?import=1`);
        return;
      }
      toast((error as Error).message, 'error');
      setCreating(false);
    }
  };

  useEffect(() => {
    api.projects
      .list()
      .then(setProjects)
      .catch((error: Error) => {
        toast(error.message, 'error');
        setProjects([]);
      });
  }, [toast]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const project = await api.projects.create({
        name: name.trim(),
        description: '',
        target_stack: 'flutter',
        status: 'design',
        repo_path: '',
        cover_url: '',
      });
      navigate(`/projects/${project.id}/builder`);
    } catch (error) {
      toast((error as Error).message, 'error');
      setCreating(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="应用构建"
        title="创造 App"
        subtitle="设计页面、连跳转、生成 Flutter 代码。"
      />

      <form className="panel new-app" onSubmit={create}>
        <input
          aria-label="应用名称"
          placeholder="给新应用起个名字"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button className="btn primary" type="submit" disabled={creating || !name.trim()}>
          <Wand2 size={14} />
          {creating ? '创建中…' : '新建并开始设计'}
        </button>
      </form>

      <form className="panel new-app" onSubmit={importProject}>
        <input
          aria-label="Flutter 项目目录"
          placeholder="或者填现有 Flutter 项目的绝对路径，导入它的页面"
          maxLength={500}
          value={path}
          onChange={(event) => setPath(event.target.value)}
        />
        <button className="btn" type="submit" disabled={creating || !path.trim()}>
          <FileSearch size={14} />
          导入 Flutter 项目
        </button>
      </form>

      {projects === null ? (
        <div className="loading-block">加载项目…</div>
      ) : !projects.length ? (
        <div className="panel">
          <EmptyState icon={Smartphone} title="还没有应用" description="在上面输入名称新建一个。" />
        </div>
      ) : (
        <div className="kit-grid">
          {projects.map((project) => (
            <Link className="kit-card" key={project.id} to={`/projects/${project.id}/builder`}>
              <strong>{project.name}</strong>
              <span>{project.description || '还没有描述'}</span>
              <span>{STACK_LABELS[project.target_stack] ?? project.target_stack}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
