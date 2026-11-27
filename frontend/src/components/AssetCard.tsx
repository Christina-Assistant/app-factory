import { ExternalLink, Images, Trash2 } from 'lucide-react';
import { ASSET_CATEGORY_LABELS, formatDate } from '../constants';
import type { UiAsset } from '../types';

interface Props {
  asset: UiAsset;
  projectName?: string;
  onDelete?: () => void;
}

export default function AssetCard({ asset, projectName, onDelete }: Props) {
  return (
    <article className="asset-card">
      <div className="asset-thumb">
        {asset.image_url ? (
          <img src={asset.image_url} alt={asset.title} loading="lazy" />
        ) : (
          <div className="asset-placeholder">
            <Images size={22} />
            <span>无预览图</span>
          </div>
        )}
        <span className="category-badge">
          {ASSET_CATEGORY_LABELS[asset.category] ?? asset.category}
        </span>
      </div>
      <div className="asset-body">
        <div className="asset-title-row">
          <h3>{asset.title}</h3>
          {onDelete ? (
            <button
              className="icon-btn danger"
              onClick={onDelete}
              aria-label="删除素材"
            >
              <Trash2 size={14} />
            </button>
          ) : null}
        </div>
        {asset.notes ? <p>{asset.notes}</p> : null}
        {asset.tags.length ? (
          <div className="tags">
            {asset.tags.map((tag) => (
              <span className="tag" key={tag}>
                {tag}
              </span>
            ))}
          </div>
        ) : null}
        <footer className="asset-foot">
          <span>
            {projectName || '未关联项目'} · {formatDate(asset.updated_at)}
          </span>
          {asset.source_url ? (
            <a href={asset.source_url} target="_blank" rel="noreferrer">
              <ExternalLink size={13} />
              来源
            </a>
          ) : null}
        </footer>
      </div>
    </article>
  );
}
