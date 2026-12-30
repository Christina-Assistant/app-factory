import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, Package, Shapes, Trash2, Upload, Wand2 } from 'lucide-react';
import { api } from '../api';
import { iconSource, launcherIcons, rasterize } from '../builder/icons';
import { download, makeZip } from '../builder/zip';
import EmptyState from '../components/EmptyState';
import IconMaker from '../components/IconMaker';
import PageHeader from '../components/PageHeader';
import { useToast } from '../components/Toast';
import type { IconAsset, IconInput } from '../types';

export default function IconLibraryPage() {
  const toast = useToast();
  const [icons, setIcons] = useState<IconAsset[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [making, setMaking] = useState(false);
  const [busy, setBusy] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setIcons(await api.icons.list({ q: search.trim() }));
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [search, toast]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const save = async (input: IconInput) => {
    setBusy('save');
    try {
      await api.icons.create(input);
      setMaking(false);
      toast('图标已保存');
      await load();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy('upload');
    try {
      const { url } = await api.upload(file);
      await api.icons.create({
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 120) || '图标',
        project_id: null,
        svg: '',
        image_url: url,
        tags: [],
      });
      toast('图标已上传');
      await load();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const exportIcon = async (icon: IconAsset, whole: boolean) => {
    setBusy(icon.id);
    try {
      if (whole) {
        download(makeZip(await launcherIcons(icon)), `${icon.name}-icons.zip`);
      } else {
        const png = await rasterize(iconSource(icon), 1024);
        download(new Blob([png as BlobPart], { type: 'image/png' }), `${icon.name}.png`);
      }
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };

  const remove = async (icon: IconAsset) => {
    if (!window.confirm(`删除图标「${icon.name}」？`)) return;
    try {
      await api.icons.remove(icon.id);
      await load();
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="素材"
        title="图标库"
        subtitle="设计或上传应用图标，一键导出各平台尺寸。"
        actions={
          <>
            <button className="btn" onClick={() => fileInput.current?.click()} disabled={Boolean(busy)}>
              <Upload size={14} />
              {busy === 'upload' ? '上传中…' : '上传图片'}
            </button>
            <button className="btn primary" onClick={() => setMaking(true)}>
              <Wand2 size={14} />
              设计图标
            </button>
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={upload} />
          </>
        }
      />

      <input
        className="icon-search"
        type="search"
        placeholder="按名称或标签搜索"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />

      {loading ? (
        <div className="loading-block">加载图标…</div>
      ) : !icons.length ? (
        <div className="panel">
          <EmptyState icon={Shapes} title="还没有图标" description="点“设计图标”做一个，或上传现成的图片。" />
        </div>
      ) : (
        <div className="icon-grid">
          {icons.map((icon) => (
            <article className="icon-card" key={icon.id}>
              <img src={iconSource(icon)} alt={icon.name} />
              <strong title={icon.name}>{icon.name}</strong>
              <div>
                <button className="icon-btn" title="下载 1024 PNG" disabled={Boolean(busy)} onClick={() => void exportIcon(icon, false)}>
                  <Download size={14} />
                </button>
                <button className="icon-btn" title="下载全套尺寸（zip）" disabled={Boolean(busy)} onClick={() => void exportIcon(icon, true)}>
                  <Package size={14} />
                </button>
                <button className="icon-btn" title="删除" onClick={() => void remove(icon)}>
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {making ? (
        <IconMaker projectId={null} saving={busy === 'save'} onClose={() => setMaking(false)} onSave={save} />
      ) : null}
    </div>
  );
}
