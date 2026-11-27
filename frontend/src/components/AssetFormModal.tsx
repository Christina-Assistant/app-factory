import { useEffect, useState, type FormEvent } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';
import { api } from '../api';
import { ASSET_CATEGORIES, ASSET_CATEGORY_LABELS } from '../constants';
import type { Project, UiAsset } from '../types';
import Modal from './Modal';
import { useToast } from './Toast';

interface Props {
  projects: Project[];
  defaultProjectId?: string;
  onClose: () => void;
  onSaved: (asset: UiAsset) => void;
}

export default function AssetFormModal({
  projects,
  defaultProjectId,
  onClose,
  onSaved,
}: Props) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('screen');
  const [projectId, setProjectId] = useState(defaultProjectId ?? '');
  const [sourceUrl, setSourceUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [tags, setTags] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreview(imageUrl);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, imageUrl]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      toast('请填写素材标题', 'error');
      return;
    }

    setSaving(true);
    try {
      let finalImageUrl = imageUrl.trim();
      if (file) {
        const uploaded = await api.upload(file);
        finalImageUrl = uploaded.url;
      }

      const asset = await api.uiAssets.create({
        title: title.trim(),
        project_id: projectId || null,
        category,
        source_url: sourceUrl.trim(),
        image_url: finalImageUrl,
        notes: notes.trim(),
        tags: tags
          .split(/[,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      });

      toast('UI 素材已收录');
      onSaved(asset);
      onClose();
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="收录 UI 素材"
      subtitle="截图、组件、流程、风格都可以进库，后续作为设计和改造的参考。"
      onClose={onClose}
      wide
    >
      <form className="form" onSubmit={submit}>
        <div className="asset-form-grid">
          <div className="asset-upload-panel">
            <div className={`upload-preview${preview ? ' has-image' : ''}`}>
              {preview ? (
                <img src={preview} alt="预览" />
              ) : (
                <div>
                  <ImagePlus size={26} />
                  <span>上传截图或粘贴图片 URL</span>
                </div>
              )}
            </div>

            <label className="file-picker">
              <Upload size={15} />
              {file ? file.name : '选择本地图片'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>

            {file ? (
              <button type="button" className="text-btn" onClick={() => setFile(null)}>
                <X size={13} />
                移除文件
              </button>
            ) : null}

            <div className="field">
              <label htmlFor="asset-image-url">图片 URL（可选）</label>
              <input
                id="asset-image-url"
                value={imageUrl}
                onChange={(event) => setImageUrl(event.target.value)}
                placeholder="https://…"
              />
            </div>
          </div>

          <div>
            <div className="field">
              <label htmlFor="asset-title">标题</label>
              <input
                id="asset-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="比如：社区 Feed 信息流"
                autoFocus
              />
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="asset-category">分类</label>
                <select
                  id="asset-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  {ASSET_CATEGORIES.map((value) => (
                    <option key={value} value={value}>
                      {ASSET_CATEGORY_LABELS[value]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="asset-project">关联项目</label>
                <select
                  id="asset-project"
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                >
                  <option value="">不关联项目</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="asset-source">来源链接（可选）</label>
              <input
                id="asset-source"
                value={sourceUrl}
                onChange={(event) => setSourceUrl(event.target.value)}
                placeholder="Mobbin / Dribbble / 小红书…"
              />
            </div>

            <div className="field">
              <label htmlFor="asset-tags">标签</label>
              <input
                id="asset-tags"
                value={tags}
                onChange={(event) => setTags(event.target.value)}
                placeholder="用逗号分隔，如：feed, social, V1"
              />
            </div>

            <div className="field">
              <label htmlFor="asset-notes">备注 / 可借鉴的点</label>
              <textarea
                id="asset-notes"
                rows={4}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="这个参考最值得学的是什么？"
              />
            </div>
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn primary" disabled={saving}>
            {saving ? '收录中…' : '收录素材'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
