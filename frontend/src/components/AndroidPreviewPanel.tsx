import { useEffect, useState } from 'react';
import { Camera, FileCode2, Play, RefreshCw, Smartphone, Square } from 'lucide-react';
import { api } from '../api';
import type { AndroidStatus, Project, ProjectScreens } from '../types';
import { formatDateTime } from '../constants';
import { useToast } from './Toast';

interface Props {
  project: Project;
}

export default function AndroidPreviewPanel({ project }: Props) {
  const toast = useToast();
  const [android, setAndroid] = useState<AndroidStatus | null>(null);
  const [screens, setScreens] = useState<ProjectScreens | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [avdName, setAvdName] = useState('');
  const [screenName, setScreenName] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [busy, setBusy] = useState('');
  const [statusError, setStatusError] = useState('');
  const [screensError, setScreensError] = useState('');

  useEffect(() => {
    let active = true;
    const refreshStatus = async () => {
      try {
        const next = await api.android.status();
        if (active) {
          setAndroid(next);
          setStatusError('');
          const readyDevices = next.devices.filter((device) => device.state === 'device');
          setDeviceId((current) =>
            readyDevices.some((device) => device.serial === current)
              ? current
              : readyDevices[0]?.serial ?? ''
          );
          setAvdName((current) =>
            next.emulators.includes(current) ? current : next.emulators[0] ?? ''
          );
        }
      } catch (error) {
        if (active) setStatusError((error as Error).message);
      }
    };

    const refreshScreens = async () => {
      try {
        const next = await api.android.screens(project.id);
        if (active) {
          setScreens(next);
          setScreensError('');
        }
      } catch (error) {
        if (active) setScreensError((error as Error).message);
      }
    };

    void refreshStatus();
    void refreshScreens();
    const interval = window.setInterval(refreshStatus, 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [project.id, refreshKey]);

  const startEmulator = async () => {
    if (!avdName) return;
    setBusy('emulator');
    try {
      await api.android.startEmulator(avdName);
      toast(`已启动模拟器：${avdName}`);
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const runProject = async () => {
    if (!deviceId) return;
    setBusy('run');
    try {
      await api.android.runProject(project.id, deviceId);
      toast('Flutter 正在构建并启动');
      setAndroid((current) =>
        current
          ? {
              ...current,
              preview: {
                id: '',
                project_id: project.id,
                device_id: deviceId,
                started_at: new Date().toISOString(),
                state: 'running',
                exit_code: null,
                logs: [],
              },
            }
          : current
      );
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const stopPreview = async () => {
    setBusy('stop');
    try {
      await api.android.stopPreview();
      toast('已停止 Flutter 预览');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const captureScreen = async () => {
    const title = screenName.trim();
    if (!deviceId || !title) {
      toast('请先连接设备并选择或填写界面名称', 'error');
      return;
    }

    setBusy('capture');
    try {
      const screenshot = await api.android.captureScreen(project.id, deviceId, title);
      setScreens((current) =>
        current
          ? { ...current, screenshots: [screenshot, ...current.screenshots] }
          : { sources: [], screenshots: [screenshot] }
      );
      toast(`已保存「${title}」截图`);
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const readyDevices = android?.devices.filter((device) => device.state === 'device') ?? [];
  const preview = android?.preview;

  return (
    <section className="panel detail-section android-preview">
      <div className="section-head">
        <div>
          <h2>
            <Smartphone size={17} />
            Android 预览
          </h2>
          <p>启动本机模拟器运行项目，并整理源码界面与实机截图。</p>
        </div>
        <span className={`android-state${preview?.state === 'running' ? ' running' : ''}`}>
          {preview?.state === 'running' ? '预览运行中' : readyDevices.length ? '设备已连接' : '等待设备'}
        </span>
      </div>

      {statusError ? <div className="error-banner">{statusError}</div> : null}
      {screensError ? <div className="error-banner">{screensError}</div> : null}

      <div className="android-controls">
        <label className="field">
          <span>Android 设备</span>
          <select
            value={deviceId}
            onChange={(event) => setDeviceId(event.target.value)}
            disabled={!readyDevices.length}
          >
            {!readyDevices.length ? <option value="">没有已连接设备</option> : null}
            {readyDevices.map((device) => (
              <option key={device.serial} value={device.serial}>
                {device.model ?? device.serial} — {device.serial}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>可用模拟器</span>
          <select
            value={avdName}
            onChange={(event) => setAvdName(event.target.value)}
            disabled={!android?.emulators.length}
          >
            {!android?.emulators.length ? <option value="">未找到 AVD</option> : null}
            {android?.emulators.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <div className="android-actions">
          <button
            className="btn"
            onClick={startEmulator}
            disabled={!avdName || busy !== ''}
          >
            <Smartphone size={14} />
            {busy === 'emulator' ? '启动中…' : '启动模拟器'}
          </button>
          {preview?.state === 'running' ? (
            <button className="btn danger" onClick={stopPreview} disabled={busy !== ''}>
              <Square size={13} />
              {busy === 'stop' ? '停止中…' : '停止运行'}
            </button>
          ) : (
            <button
              className="btn primary"
              onClick={runProject}
              disabled={project.target_stack !== 'flutter' || !deviceId || busy !== ''}
              title={project.target_stack !== 'flutter' ? '当前仅支持 Flutter 项目' : undefined}
            >
              <Play size={14} />
              {busy === 'run' ? '启动中…' : '运行 Flutter 项目'}
            </button>
          )}
          <button
            className="icon-btn"
            onClick={() => setRefreshKey((current) => current + 1)}
            aria-label="刷新设备状态"
            title="刷新设备状态"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {preview ? (
        <details className="android-log-panel" open={preview.state === 'failed'}>
          <summary>
            Flutter 日志 · {preview.device_id} · {preview.state}
          </summary>
          <pre>{preview.logs.length ? preview.logs.join('\n') : '等待构建输出…'}</pre>
        </details>
      ) : null}

      <div className="screen-workspace">
        <div className="screen-source-panel">
          <div className="screen-panel-heading">
            <h3>
              <FileCode2 size={15} />
              源码识别界面
            </h3>
            <span>{screens?.sources.length ?? 0}</span>
          </div>
          <p className="screen-hint">
            从 Screen、Page、View 文件和组件名识别；无法静态判断的页面可手动录入。
          </p>
          {screens?.sources.length ? (
            <div className="screen-source-list">
              {screens.sources.map((screen) => (
                <button
                  type="button"
                  className={`screen-source${screenName === screen.name ? ' selected' : ''}`}
                  key={`${screen.source_path}:${screen.name}`}
                  onClick={() => setScreenName(screen.name)}
                >
                  <strong>{screen.name}</strong>
                  <code>{screen.source_path}</code>
                </button>
              ))}
            </div>
          ) : (
            <div className="screen-source-empty">
              {project.repo_path ? '未识别到 Screen / Page / View 文件。' : '先关联本地项目目录以扫描源码界面。'}
            </div>
          )}
        </div>

        <div className="screen-gallery-panel">
          <div className="screen-panel-heading">
            <h3>
              <Camera size={15} />
              模拟器截图
            </h3>
            <span>{screens?.screenshots.length ?? 0}</span>
          </div>
          <p className="screen-hint">在模拟器中打开并切换到目标页面，再保存当前画面。</p>
          <div className="screen-capture-controls">
            <input
              list={`screen-source-options-${project.id}`}
              value={screenName}
              onChange={(event) => setScreenName(event.target.value)}
              placeholder="选择源码界面或填写名称"
              aria-label="当前界面名称"
            />
            <datalist id={`screen-source-options-${project.id}`}>
              {screens?.sources.map((screen) => (
                <option key={`${screen.source_path}:${screen.name}`} value={screen.name}>
                  {screen.source_path}
                </option>
              ))}
            </datalist>
            <button
              className="btn primary"
              onClick={captureScreen}
              disabled={!deviceId || !screenName.trim() || busy !== ''}
            >
              <Camera size={14} />
              {busy === 'capture' ? '截图中…' : '截取当前界面'}
            </button>
          </div>

          {screens?.screenshots.length ? (
            <div className="screen-shot-grid">
              {screens.screenshots.map((screenshot) => (
                <article className="screen-shot" key={screenshot.id}>
                  <a href={screenshot.image_url} target="_blank" rel="noreferrer">
                    <img src={screenshot.image_url} alt={`${screenshot.screen_name} 模拟器截图`} />
                  </a>
                  <div>
                    <strong>{screenshot.screen_name}</strong>
                    <small>{formatDateTime(screenshot.created_at)}</small>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="screen-gallery-empty">还没有截图，连接设备并截取当前页面后会显示在这里。</div>
          )}
        </div>
      </div>
    </section>
  );
}
