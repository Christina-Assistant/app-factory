import { useState } from 'react';
import { FileSearch } from 'lucide-react';
import { api } from '../api';
import { importFlutter, type ImportResult } from '../builder/dartImport';
import type { NewPage, Project } from '../types';
import Modal from './Modal';
import { useToast } from './Toast';

interface Props {
  project: Project;
  hasPages: boolean;
  busy: boolean;
  onClose: () => void;
  onProject: (project: Project) => void;
  onImport: (pages: NewPage[], replace: boolean, themeColor?: string) => void;
}

export default function ImportFlutterModal({ project, hasPages, busy, onClose, onProject, onImport }: Props) {
  const toast = useToast();
  const [path, setPath] = useState(project.repo_path);
  const [replace, setReplace] = useState(hasPages);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const scan = async () => {
    setScanning(true);
    setResult(null);
    try {
      if (path.trim() !== project.repo_path) {
        onProject(await api.projects.update(project.id, { repo_path: path.trim() }));
      }
      const sources = await api.design.sources(project.id);
      const next = importFlutter(sources.files);
      if (sources.truncated) next.warnings.push('源码太多，部分大文件或超出数量的文件没有读取');
      setResult(next);
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setScanning(false);
    }
  };

  return (
    <Modal title="从 Flutter 项目导入页面" subtitle="只读取源码，不会修改你的项目" onClose={onClose} wide>
      <div className="field">
        <label htmlFor="import-path">项目目录（绝对路径）</label>
        <input id="import-path" value={path} maxLength={500} onChange={(event) => setPath(event.target.value)} />
      </div>
      <button type="button" className="btn" disabled={scanning || !path.trim()} onClick={() => void scan()}>
        <FileSearch size={14} />
        {scanning ? '读取中…' : '扫描页面'}
      </button>

      {result ? (
        <div className="import-result">
          {result.pages.length ? (
            <ul>
              {result.pages.map((page) => (
                <li key={page.route}>
                  <strong>{page.name}</strong>
                  <span>
                    {page.route} · {page.schema.components.length} 个组件
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {result.warnings.length ? (
            <div className="import-warnings">
              {result.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          ) : null}
          <p className="code-tip">
            还原的是界面结构和跳转，不含业务逻辑。自定义组件和动态内容可能有出入，导入后请检查。
          </p>
          {hasPages ? (
            <label className="check-line">
              <input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
              替换现有页面（不勾选则追加）
            </label>
          ) : null}
          <button
            type="button"
            className="btn primary"
            disabled={busy || !result.pages.length}
            onClick={() => onImport(result.pages, replace, result.themeColor || undefined)}
          >
            导入 {result.pages.length} 个页面
          </button>
        </div>
      ) : null}
    </Modal>
  );
}
