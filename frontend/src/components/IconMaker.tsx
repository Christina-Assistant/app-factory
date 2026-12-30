import { useState } from 'react';
import { buildIconSvg, ICON_PRESETS, svgDataUrl, type IconDesign } from '../builder/icons';
import type { IconInput } from '../types';
import Modal from './Modal';

const GLYPHS = ['A', '记', '购', '★', '♥', '✓', '⚡', '🐾', '📚', '🎵', '📷', '🍜'];

interface Props {
  projectId: string | null;
  saving: boolean;
  onClose: () => void;
  onSave: (input: IconInput) => void;
}

export default function IconMaker({ projectId, saving, onClose, onSave }: Props) {
  const [name, setName] = useState('我的图标');
  const [design, setDesign] = useState<IconDesign>({
    glyph: 'A',
    from: ICON_PRESETS[0][0],
    to: ICON_PRESETS[0][1],
    color: '#FFFFFF',
    radius: 22,
    size: 54,
  });
  const set = (values: Partial<IconDesign>) => setDesign((current) => ({ ...current, ...values }));
  const svg = buildIconSvg(design);
  const preview = svgDataUrl(svg);

  return (
    <Modal title="设计图标" subtitle="保存后可下载 Android / iOS / Web 整套尺寸" onClose={onClose} wide>
      <div className="icon-maker">
        <div className="icon-maker-preview">
          <img src={preview} width={160} height={160} alt="图标预览" />
          <div>
            {[72, 48, 32].map((size) => (
              <img key={size} src={preview} width={size} height={size} alt="" />
            ))}
          </div>
        </div>
        <div className="icon-maker-form">
          <div className="field">
            <label htmlFor="icon-name">名称</label>
            <input id="icon-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="icon-glyph">图案（1-2 个字或一个表情）</label>
            <input
              id="icon-glyph"
              value={design.glyph}
              onChange={(e) => set({ glyph: Array.from(e.target.value).slice(0, 2).join('') })}
            />
            <div className="chip-row">
              {GLYPHS.map((glyph) => (
                <button type="button" className="chip" key={glyph} onClick={() => set({ glyph })}>
                  {glyph}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>配色</label>
            <div className="chip-row">
              {ICON_PRESETS.map(([from, to]) => (
                <button
                  type="button"
                  key={from}
                  className="swatch"
                  style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
                  aria-label={`配色 ${from}`}
                  onClick={() => set({ from, to })}
                />
              ))}
              <input type="color" aria-label="起始色" value={design.from} onChange={(e) => set({ from: e.target.value })} />
              <input type="color" aria-label="结束色" value={design.to} onChange={(e) => set({ to: e.target.value })} />
              <input type="color" aria-label="图案颜色" value={design.color} onChange={(e) => set({ color: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="icon-radius">圆角 {design.radius}%</label>
            <input id="icon-radius" type="range" min={0} max={50} value={design.radius} onChange={(e) => set({ radius: Number(e.target.value) })} />
          </div>
          <div className="field">
            <label htmlFor="icon-size">图案大小 {design.size}%</label>
            <input id="icon-size" type="range" min={24} max={80} value={design.size} onChange={(e) => set({ size: Number(e.target.value) })} />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={saving || !name.trim() || !design.glyph.trim()}
              onClick={() =>
                onSave({ name: name.trim(), project_id: projectId, svg, image_url: '', tags: [] })
              }
            >
              {saving ? '保存中…' : '保存到图标库'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
