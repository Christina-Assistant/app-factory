import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { Project } from '../types';
import Modal from './Modal';
import { useToast } from './Toast';

interface Props {
  onClose: () => void;
  onImported: (project: Project) => void;
}

export default function ProjectImportModal({ onClose, onImported }: Props) {
  const toast = useToast();
  const [repoPath, setRepoPath] = useState('');
  const [importing, setImporting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!repoPath.trim()) {
      toast('请填写本地项目目录', 'error');
      return;
    }

    setImporting(true);
    try {
      const project = await api.projects.import(repoPath.trim());
      toast('项目已导入');
      onImported(project);
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      title="导入本地项目"
      subtitle="读取项目清单并自动识别名称和技术栈，不会修改项目文件。"
      onClose={onClose}
    >
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="project-import-path">项目目录绝对路径</label>
          <input
            id="project-import-path"
            value={repoPath}
            onChange={(event) => setRepoPath(event.target.value)}
            placeholder="例如：F:\AI\my-app"
            autoFocus
          />
          <small>支持 Flutter（pubspec.yaml）和 Node 项目（package.json）。</small>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn primary" disabled={importing}>
            {importing ? '导入中…' : '导入项目'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
