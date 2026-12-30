import { ArrowDown, ArrowUp, Copy, Trash2 } from 'lucide-react';
import { COMPONENT_META, ICON_NAMES, type FieldKey } from '../builder/schema';
import type { AppPage, DataModel, PageComponent } from '../types';
import { Glyph } from './PhonePreview';

interface Props {
  component: PageComponent;
  pages: AppPage[];
  models: DataModel[];
  currentRoute: string;
  onChange: (component: PageComponent) => void;
  onMove: (step: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export default function ComponentProperties({
  component,
  pages,
  models,
  currentRoute,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
}: Props) {
  const meta = COMPONENT_META[component.type];
  const set = (key: FieldKey, value: string | string[]) => onChange({ ...component, [key]: value });

  return (
    <div className="props">
      <div className="props-head">
        <h3>{meta.label}</h3>
        <div>
          <button type="button" className="icon-btn" title="上移" onClick={() => onMove(-1)}>
            <ArrowUp size={14} />
          </button>
          <button type="button" className="icon-btn" title="下移" onClick={() => onMove(1)}>
            <ArrowDown size={14} />
          </button>
          <button type="button" className="icon-btn" title="复制" onClick={onDuplicate}>
            <Copy size={14} />
          </button>
          <button type="button" className="icon-btn" title="删除" onClick={onDelete}>
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {meta.fields.map((field) => {
        const id = `prop-${component.id}-${field.key}`;
        return (
          <div className="field" key={field.key}>
            <label htmlFor={id}>{field.label}</label>
            {field.key === 'bind' ? (
              <select id={id} value={component.bind} onChange={(event) => set('bind', event.target.value)}>
                <option value="">不绑定</option>
                {component.type === 'list' || component.type === 'button'
                  ? models.map((model) => (
                      <option key={model.key} value={model.key}>
                        {model.name}
                      </option>
                    ))
                  : models.flatMap((model) =>
                      model.fields.map((entry) => (
                        <option key={`${model.key}.${entry.key}`} value={`${model.key}.${entry.key}`}>
                          {model.name} · {entry.label}
                        </option>
                      ))
                    )}
              </select>
            ) : field.key === 'items' ? (
              <textarea
                id={id}
                rows={5}
                value={component.items.join('\n')}
                onChange={(event) =>
                  set(
                    'items',
                    event.target.value
                      .split('\n')
                      .slice(0, 30)
                      .map((line) => line.slice(0, 200))
                  )
                }
              />
            ) : field.key === 'target' ? (
              <select id={id} value={component.target} onChange={(event) => set('target', event.target.value)}>
                <option value="">不跳转</option>
                {pages
                  .filter((page) => page.route !== currentRoute)
                  .map((page) => (
                    <option key={page.id} value={page.route}>
                      {page.name}（{page.route}）
                    </option>
                  ))}
              </select>
            ) : field.key === 'icon' ? (
              <div className="icon-picker" id={id}>
                {ICON_NAMES.map((name) => (
                  <button
                    type="button"
                    key={name}
                    className={component.icon === name ? 'active' : ''}
                    title={name}
                    aria-pressed={component.icon === name}
                    onClick={() => set('icon', name)}
                  >
                    <Glyph name={name} size={15} />
                  </button>
                ))}
              </div>
            ) : field.options ? (
              <select id={id} value={component[field.key]} onChange={(event) => set(field.key, event.target.value)}>
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={id}
                maxLength={field.key === 'image_url' ? 1000 : 500}
                value={component[field.key]}
                onChange={(event) => set(field.key, event.target.value)}
              />
            )}
            {field.hint ? <small className="field-hint">{field.hint}</small> : null}
          </div>
        );
      })}
    </div>
  );
}
