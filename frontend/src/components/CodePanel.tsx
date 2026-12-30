import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Download, FolderDown, Package } from 'lucide-react';
import { api } from '../api';
import { generateFlutter, packageName, usesStore } from '../builder/dart';
import { launcherIcons } from '../builder/icons';
import { download, makeZip, type ZipEntry } from '../builder/zip';
import type { AppDesign, BuildStatus, DesignUpdate, ExportResult, IconAsset, Project } from '../types';
import { useToast } from './Toast';

interface Props {
  project: Project;
  design: AppDesign;
  icon: IconAsset | null;
  onSettings: (values: DesignUpdate) => void;
  /** 写入前把还没保存的改动存掉。 */
  onBeforeExport: () => Promise<void>;
  /** 写入后项目可能多了仓库目录，重新读一下。 */
  onExported: () => void;
}

const toHex = (data: Uint8Array) => Array.from(data, (byte) => byte.toString(16).padStart(2, '0')).join('');

export default function CodePanel({ project, design, icon, onSettings, onBeforeExport, onExported }: Props) {
  const toast = useToast();
  const appName = design.app_name || project.name;
  const dartPackage = packageName(design.app_id.split('.').pop() || project.name);
  const files = useMemo(
    () =>
      generateFlutter({
        appName,
        packageName: dartPackage,
        themeColor: design.theme_color,
        version: design.app_version,
        pages: design.pages,
        models: design.models,
      }),
    [appName, dartPackage, design.theme_color, design.app_version, design.pages, design.models]
  );
  const [path, setPath] = useState('lib/app_factory/app.dart');
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<ExportResult | null>(null);
  const [build, setBuild] = useState<BuildStatus | null>(null);
  const current = files.find((file) => file.path === path) ?? files[0];

  const refreshBuild = useCallback(async () => {
    try {
      setBuild(await api.design.buildStatus(project.id));
    } catch {
      setBuild(null);
    }
  }, [project.id]);

  useEffect(() => {
    void refreshBuild();
  }, [refreshBuild]);

  // 打包要几分钟，进行中时每 3 秒问一次。
  useEffect(() => {
    if (build?.state !== 'running') return;
    const timer = window.setTimeout(() => void refreshBuild(), 3000);
    return () => window.clearTimeout(timer);
  }, [build, refreshBuild]);

  if (!current) {
    return <div className="panel builder-empty">先添加页面，这里就会出现代码。</div>;
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(current.content);
      toast('已复制');
    } catch {
      toast('复制失败，请手动选中复制', 'error');
    }
  };

  const downloadZip = async () => {
    setBusy('zip');
    try {
      const entries: ZipEntry[] = files.map((file) => ({ path: file.path, data: file.content }));
      if (icon) entries.push(...(await launcherIcons(icon)));
      download(makeZip(entries), `${dartPackage}.zip`);
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const writeToRepo = async () => {
    const where = project.repo_path || '自动新建的应用目录';
    if (!window.confirm(`把生成的代码写入 ${where}？只会覆盖本工具生成过的代码文件${icon ? '；应用图标会被替换' : ''}。`)) {
      return;
    }
    setBusy('write');
    setResult(null);
    try {
      await onBeforeExport();
      const icons = icon
        ? (await launcherIcons(icon)).map((entry) => ({
            path: entry.path,
            hex: toHex(typeof entry.data === 'string' ? new TextEncoder().encode(entry.data) : entry.data),
          }))
        : [];
      setResult(
        await api.design.export(project.id, {
          files,
          icons,
          dependencies: usesStore(design.pages, design.models) ? ['shared_preferences'] : [],
          package_name: dartPackage,
          app_id: design.app_id,
          app_name: design.app_name,
          app_version: design.app_version,
        })
      );
      toast('代码已写入项目目录');
      onExported();
      void refreshBuild();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const startBuild = async () => {
    try {
      setBuild(await api.design.buildApk(project.id));
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  return (
    <div className="code-panel panel">
      <form
        className="app-settings"
        key={`${design.app_name}|${design.app_id}|${design.app_version}`}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          onSettings({
            app_name: String(data.get('app_name')),
            app_id: String(data.get('app_id')),
            app_version: String(data.get('app_version')),
          });
        }}
      >
        <label>
          应用名称
          <input name="app_name" defaultValue={design.app_name} placeholder={project.name} maxLength={50} />
        </label>
        <label>
          包名
          <input name="app_id" defaultValue={design.app_id} placeholder="com.example.myapp" maxLength={120} />
        </label>
        <label>
          版本号
          <input name="app_version" defaultValue={design.app_version} placeholder="1.0.0+1" maxLength={30} required />
        </label>
        <button className="btn small" type="submit">
          保存应用设置
        </button>
      </form>

      <div className="code-actions">
        <button
          className="btn primary small"
          disabled={Boolean(busy)}
          onClick={() => void writeToRepo()}
        >
          <FolderDown size={13} />
          {busy === 'write' ? '写入中（首次建工程要等一会儿）…' : '写入项目目录'}
        </button>
        <button
          className="btn small"
          disabled={build?.state === 'running' || !project.repo_path}
          title={project.repo_path ? '' : '先点“写入项目目录”'}
          onClick={() => void startBuild()}
        >
          <Package size={13} />
          {build?.state === 'running' ? '打包中…' : '打包 APK'}
        </button>
        {build?.has_apk && build.state !== 'running' ? (
          <a className="btn small" href={api.design.apkUrl(project.id)} download>
            <Download size={13} />
            下载 APK
          </a>
        ) : null}
        <button className="btn small" disabled={Boolean(busy)} onClick={() => void downloadZip()}>
          <Download size={13} />
          {busy === 'zip' ? '打包中…' : icon ? '下载源码 zip（含图标）' : '下载源码 zip'}
        </button>
        <button className="btn small" onClick={() => void copy()}>
          <Copy size={13} />
          复制当前文件
        </button>
      </div>
      <p className="code-tip">
        写入和打包需要后端所在机器装有 Flutter 和 Android SDK。写入后也可以在项目详情页的 Android 预览里直接运行。
      </p>

      {result ? (
        <div className="export-result">
          <p>
            目录：{result.root}
            {result.created ? '（已新建 Flutter 工程）' : ''}
          </p>
          <p>已写入 {result.written.length} 个代码文件。</p>
          {result.skipped.length ? (
            <p>
              已跳过（文件已存在且不是本工具生成的）：{result.skipped.join('、')}。
              {result.skipped.includes('lib/main.dart')
                ? ' 要显示生成的界面，请在自己的 main.dart 里运行 GeneratedApp()。'
                : ''}
            </p>
          ) : null}
          {result.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      ) : null}

      {build && build.state !== 'idle' ? (
        <div className="build-log">
          <p>
            打包状态：
            {build.state === 'running' ? '进行中' : build.state === 'success' ? '成功' : '失败'}
          </p>
          {build.logs.length ? <pre>{build.logs.join('\n')}</pre> : null}
        </div>
      ) : null}

      <div className="code-split">
        <ul>
          {files.map((file) => (
            <li key={file.path}>
              <button className={file.path === current.path ? 'active' : ''} onClick={() => setPath(file.path)}>
                {file.path}
              </button>
            </li>
          ))}
        </ul>
        <pre>
          <code>{current.content}</code>
        </pre>
      </div>
    </div>
  );
}
