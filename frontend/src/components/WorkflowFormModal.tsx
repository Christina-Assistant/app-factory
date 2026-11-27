import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { Project, WorkflowDetail } from '../types';
import Modal from './Modal';
import { useToast } from './Toast';

interface Props {
  projects: Project[];
  defaultProjectId?: string;
  onClose: () => void;
  onSaved: (workflow: WorkflowDetail) => void;
}

export default function WorkflowFormModal({
  projects,
  defaultProjectId,
  onClose,
  onSaved,
}: Props) {
  const toast = useToast();
  const [projectId, setProjectId] = useState(
    defaultProjectId ?? projects[0]?.id ?? ''
  );
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!projectId) {
      toast('请先选择一个项目', 'error');
      return;
    }

    setSaving(true);
    try {
      const workflow = await api.workflows.create({
        project_id: projectId,
        name: name.trim() || undefined,
      });
      toast('工作流已创建');
      onSaved(workflow);
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="新建工作流"
      subtitle="默认包含：需求梳理 → UI 参考 → 线框 → UI 设计 → 功能实现 → 验收。"
      onClose={onClose}
    >
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="workflow-project">关联项目</label>
          <select
            id="workflow-project"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
          >
            {projects.length ? null : <option value="">还没有项目</option>}
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="workflow-name">工作流名称（可选）</label>
          <input
            id="workflow-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="默认：项目名 · 新工作流"
            autoFocus
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="submit"
            className="btn primary"
            disabled={saving || !projects.length}
          >
            {saving ? '创建中…' : '创建工作流'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
