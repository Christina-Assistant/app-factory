import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ImagePlus, Search } from 'lucide-react';
import { api } from '../api';
import { ASSET_CATEGORIES, ASSET_CATEGORY_LABELS } from '../constants';
import type { Project, UiAsset } from '../types';
import AssetCard from '../components/AssetCard';
import AssetFormModal from '../components/AssetFormModal';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import { useToast } from '../components/Toast';

export default function UiLibraryPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [assets, setAssets] = useState<UiAsset[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [nextAssets, nextProjects] = await Promise.all([
        api.uiAssets.list(),
        api.projects.list(),
      ]);
      setAssets(nextAssets);
      setProjects(nextProjects);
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
    if (searchParams.get('new') === '1') setModalOpen(true);
  }, [searchParams]);

  const projectNames = useMemo(() => {
    const map: Record<string, string> = {};
    projects.forEach((project) => {
      map[project.id] = project.name;
    });
    return map;
  }, [projects]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return assets.filter((asset) => {
      const matchesKeyword =
        !keyword ||
        asset.title.toLowerCase().includes(keyword) ||
        asset.notes.toLowerCase().includes(keyword) ||
        asset.tags.some((tag) => tag.toLowerCase().includes(keyword));
      const matchesProject =
        projectFilter === 'all' || asset.project_id === projectFilter;
      const matchesCategory =
        categoryFilter === 'all' || asset.category === categoryFilter;
      return matchesKeyword && matchesProject && matchesCategory;
    });
  }, [assets, query, projectFilter, categoryFilter]);

  const closeModal = () => {
    setModalOpen(false);
    if (searchParams.get('new') === '1') setSearchParams({}, { replace: true });
  };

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

  return (
    <div>
      <PageHeader
        eyebrow="UI 素材"
        title="UI 素材库"
        subtitle="把截图、组件、流程和风格收进一个可检索的库，设计时直接调用。"
        actions={
          <button className="btn primary" onClick={() => setModalOpen(true)}>
            <ImagePlus size={15} />
            收录素材
          </button>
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
            placeholder="搜索标题 / 备注 / 标签"
          />
        </label>
        <select
          className="filter-select"
          value={projectFilter}
          onChange={(event) => setProjectFilter(event.target.value)}
        >
          <option value="all">全部项目</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <select
          className="filter-select"
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
        >
          <option value="all">全部分类</option>
          {ASSET_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {ASSET_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="loading-block">加载 UI 素材…</div>
      ) : filtered.length ? (
        <div className="asset-grid">
          {filtered.map((asset) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              projectName={projectNames[asset.project_id ?? '']}
              onDelete={() => removeAsset(asset)}
            />
          ))}
        </div>
      ) : (
        <div className="panel">
          <EmptyState
            icon={ImagePlus}
            title={assets.length ? '没有匹配的素材' : 'UI 库还是空的'}
            description={
              assets.length
                ? '换个关键词、项目或分类试试。'
                : '先收录一张竞品截图，建立你的参考库。'
            }
            action={
              <button className="btn primary" onClick={() => setModalOpen(true)}>
                <ImagePlus size={15} />
                收录素材
              </button>
            }
          />
        </div>
      )}

      {modalOpen ? (
        <AssetFormModal
          projects={projects}
          defaultProjectId={projectFilter === 'all' ? undefined : projectFilter}
          onClose={closeModal}
          onSaved={(asset) => setAssets((current) => [asset, ...current])}
        />
      ) : null}
    </div>
  );
}
