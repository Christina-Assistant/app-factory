import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api } from '../api';
import { newComponent } from '../builder/schema';
import { APP_KITS, buildKit, layoutPages, type AppKit } from '../builder/templates';
import type { DataModel, NewPage } from '../types';
import Modal from './Modal';
import { useToast } from './Toast';

interface Props {
  projectId: string;
  hasPages: boolean;
  busy: boolean;
  onClose: () => void;
  onGenerate: (pages: NewPage[], replace: boolean, themeColor?: string, models?: DataModel[]) => void;
}

export default function GenerateAppModal({ projectId, hasPages, busy, onClose, onGenerate }: Props) {
  const toast = useToast();
  const [replace, setReplace] = useState(hasPages);
  const [description, setDescription] = useState('');
  const [thinking, setThinking] = useState(false);
  const [draft, setDraft] = useState<NewPage[] | null>(null);

  const confirmReplace = () =>
    !replace || !hasPages || window.confirm('会替换当前全部页面（可在“历史版本”里恢复），确定吗？');

  const applyKit = (kit: AppKit) => {
    if (confirmReplace()) onGenerate(buildKit(kit), replace, kit.themeColor, kit.models);
  };

  const askAi = async () => {
    setThinking(true);
    setDraft(null);
    try {
      const result = await api.design.aiGenerate(projectId, description.trim());
      setDraft(
        layoutPages(
          result.pages.map((page) => ({
            name: page.name,
            route: page.route,
            schema: {
              components: page.components.map((item) => newComponent(item.type, item)),
            },
          }))
        )
      );
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setThinking(false);
    }
  };

  return (
    <Modal title="一键生成应用" subtitle="选一个模板，或描述你的应用让 AI 设计" onClose={onClose} wide>
      {hasPages ? (
        <label className="check-line">
          <input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
          替换现有页面（不勾选则追加）
        </label>
      ) : null}

      <div className="kit-grid">
        {APP_KITS.map((kit) => (
          <button type="button" className="kit-card" key={kit.key} disabled={busy} onClick={() => applyKit(kit)}>
            <i style={{ background: kit.themeColor }} />
            <strong>{kit.name}</strong>
            <span>{kit.description}</span>
          </button>
        ))}
      </div>

      <div className="field">
        <label htmlFor="ai-description">用文字描述（需要在后端配置 AI_API_KEY）</label>
        <textarea
          id="ai-description"
          rows={3}
          maxLength={4000}
          placeholder="例如：一个帮宠物主人记录疫苗和体重的应用，有提醒功能"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <button
        type="button"
        className="btn"
        disabled={thinking || busy || !description.trim()}
        onClick={() => void askAi()}
      >
        <Sparkles size={14} />
        {thinking ? '设计中…' : 'AI 设计页面'}
      </button>

      {draft ? (
        <div className="ai-draft">
          <p>草案：{draft.map((page) => page.name).join('、')}</p>
          <button
            type="button"
            className="btn primary small"
            disabled={busy}
            onClick={() => {
              if (confirmReplace()) onGenerate(draft, replace);
            }}
          >
            应用这 {draft.length} 个页面
          </button>
        </div>
      ) : null}
    </Modal>
  );
}
