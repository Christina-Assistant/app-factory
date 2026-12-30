import { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import type { DataField, DataModel } from '../types';
import { useToast } from './Toast';

interface Props {
  models: DataModel[];
  busy: boolean;
  onSave: (models: DataModel[]) => void;
}

const IDENTIFIER = /^[a-z][a-z0-9_]{0,29}$/;

/** 第一个没被占用的 `prefix1`、`prefix2`…… */
function freeKey(prefix: string, taken: string[]): string {
  let n = 1;
  while (taken.includes(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

function problem(models: DataModel[]): string {
  const unique = (values: string[]) => new Set(values).size === values.length;
  if (!unique(models.map((model) => model.key))) return '数据标识重复';
  for (const model of models) {
    if (!model.name.trim() || !IDENTIFIER.test(model.key)) {
      return '数据需要名称，标识为小写字母开头的字母、数字、下划线';
    }
    if (!model.fields.length) return `「${model.name}」至少需要一个字段`;
    if (!unique(model.fields.map((field) => field.key))) return `「${model.name}」的字段标识重复`;
    if (model.fields.some((field) => !field.label.trim() || !IDENTIFIER.test(field.key))) {
      return `「${model.name}」有字段缺少名称或标识不合法`;
    }
  }
  return '';
}

export default function DataPanel({ models, busy, onSave }: Props) {
  const toast = useToast();
  const [draft, setDraft] = useState<DataModel[]>(models);
  const [dirty, setDirty] = useState(false);

  const change = (next: DataModel[]) => {
    setDraft(next);
    setDirty(true);
  };
  const changeModel = (index: number, values: Partial<DataModel>) =>
    change(draft.map((model, at) => (at === index ? { ...model, ...values } : model)));
  const changeField = (index: number, fieldIndex: number, values: Partial<DataField>) =>
    changeModel(index, {
      fields: draft[index].fields.map((field, at) => (at === fieldIndex ? { ...field, ...values } : field)),
    });

  const save = () => {
    const message = problem(draft);
    if (message) {
      toast(message, 'error');
      return;
    }
    setDirty(false);
    onSave(draft);
  };

  return (
    <div className="panel data-panel">
      <p className="code-tip">
        在这里定义要保存的数据，然后在页面里把输入框绑定到字段、按钮设为“保存数据”、列表设为显示这种数据。
        生成的 App 会把记录存在手机本地。
      </p>
      {draft.map((model, index) => (
        <div className="data-model" key={index}>
          <div className="data-row">
            <input aria-label="数据名称" placeholder="名称，如 账目" value={model.name} maxLength={40} onChange={(e) => changeModel(index, { name: e.target.value })} />
            <input aria-label="数据标识" placeholder="标识，如 record" value={model.key} maxLength={30} onChange={(e) => changeModel(index, { key: e.target.value })} />
            <button type="button" className="icon-btn" title="删除这种数据" onClick={() => change(draft.filter((_, at) => at !== index))}>
              <Trash2 size={14} />
            </button>
          </div>
          {model.fields.map((field, fieldIndex) => (
            <div className="data-row field-row" key={fieldIndex}>
              <input aria-label="字段名称" placeholder="字段名称" value={field.label} maxLength={40} onChange={(e) => changeField(index, fieldIndex, { label: e.target.value })} />
              <input aria-label="字段标识" placeholder="标识" value={field.key} maxLength={30} onChange={(e) => changeField(index, fieldIndex, { key: e.target.value })} />
              <select aria-label="字段类型" value={field.type} onChange={(e) => changeField(index, fieldIndex, { type: e.target.value as DataField['type'] })}>
                <option value="text">文本</option>
                <option value="number">数字</option>
                <option value="bool">开关</option>
              </select>
              <button type="button" className="icon-btn" title="删除字段" onClick={() => changeModel(index, { fields: model.fields.filter((_, at) => at !== fieldIndex) })}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="text-btn"
            disabled={model.fields.length >= 12}
            onClick={() =>
              changeModel(index, {
                fields: [...model.fields, { key: freeKey('field', model.fields.map((f) => f.key)), label: '新字段', type: 'text' }],
              })
            }
          >
            <Plus size={13} />
            添加字段
          </button>
        </div>
      ))}
      <div className="code-actions">
        <button
          type="button"
          className="btn small"
          disabled={draft.length >= 12}
          onClick={() =>
            change([
              ...draft,
              {
                key: freeKey('data', draft.map((model) => model.key)),
                name: '新数据',
                fields: [{ key: 'title', label: '标题', type: 'text' }],
              },
            ])
          }
        >
          <Plus size={13} />
          添加数据
        </button>
        <button type="button" className="btn primary small" disabled={!dirty || busy} onClick={save}>
          <Save size={13} />
          保存数据结构
        </button>
      </div>
    </div>
  );
}
