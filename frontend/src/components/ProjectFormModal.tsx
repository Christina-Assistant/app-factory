import { useState, type FormEvent } from 'react';
import { api } from '../api';
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  STACK_LABELS,
  TARGET_STACKS,
} from '../constants';
import type { Project, ProjectInput } from '../types';
import Modal from './Modal';
import { useToast } from './Toast';

interface Props {
  project?: Project;
  onClose: () => void;
  onSaved: (project: Project) => void;
}

const emptyForm: ProjectInput = {
  name: '',
  description: '',
  target_stack: 'flutter',
  status: 'idea',
  repo_path: '',
  cover_url: '',
};

export default function ProjectFormModal({ project, onClose, onSaved }: Props) {
  const toast = useToast();
  const [form, setForm] = useState<ProjectInput>(
    project
      ? {
          name: project.name,
          description: project.description,
          target_stack: project.target_stack,
          status: project.status,
          repo_path: project.repo_path,
          cover_url: project.cover_url,
        }
      : emptyForm
  );
  const [saving, setSaving] = useState(false);

  const set = (key: keyof ProjectInput, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast('请填写项目名称', 'error');
      return;
    }

    setSaving(true);
    try {
      const saved = project
        ? await api.projects.update(project.id, form)
        : await api.projects.create(form);
      toast(project ? '项目已更新' : '项目已创建');
      onSaved(saved);
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={project ? '编辑项目' : '新建项目'}
      subtitle="项目是整个工厂的中心，UI 素材和工作流都挂在它下面。"
      onClose={onClose}
      wide
    >
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="project-name">项目名称</label>
          <input
            id="project-name"
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
            placeholder="比如：Link 同城"
            autoFocus
          />
        </div>

        <div className="field">
          <label htmlFor="project-description">描述</label>
          <textarea
            id="project-description"
            rows={3}
            value={form.description}
            onChange={(event) => set('description', event.target.value)}
            placeholder="这个 app 解决谁的什么问题？"
          />
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="project-stack">目标技术栈</label>
            <select
              id="project-stack"
              value={form.target_stack}
              onChange={(event) => set('target_stack', event.target.value)}
            >
              {TARGET_STACKS.map((stack) => (
                <option key={stack} value={stack}>
                  {STACK_LABELS[stack]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="project-status">状态</label>
            <select
              id="project-status"
              value={form.status}
              onChange={(event) => set('status', event.target.value)}
            >
              {PROJECT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PROJECT_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="project-repo">仓库 / 目录</label>
          <input
            id="project-repo"
            value={form.repo_path}
            onChange={(event) => set('repo_path', event.target.value)}
            placeholder="F:\AI\project"
          />
        </div>

        <div className="field">
          <label htmlFor="project-cover">封面图 URL（可选）</label>
          <input
            id="project-cover"
            value={form.cover_url}
            onChange={(event) => set('cover_url', event.target.value)}
            placeholder="https://…"
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn primary" disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
