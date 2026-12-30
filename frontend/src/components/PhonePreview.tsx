import { useState, type CSSProperties, type DragEvent } from 'react';
import {
  Bell, BookOpen, Calendar, Camera, ChevronRight, Circle, Heart, Home, Image as ImageIcon, Info,
  List, Lock, Mail, MapPin, MessageCircle, Music, Pencil, Phone, Plus, Search, Settings,
  ShoppingCart, Star, User, Video, Wallet, type LucideIcon,
} from 'lucide-react';
import { boundField } from '../builder/dart';
import { filledItems, splitItem } from '../builder/schema';
import type { ComponentType, DataModel, PageComponent } from '../types';

const ICONS: Record<string, LucideIcon> = {
  home: Home, person: User, settings: Settings, search: Search, star: Star, heart: Heart,
  cart: ShoppingCart, bell: Bell, chat: MessageCircle, camera: Camera, image: ImageIcon,
  list: List, calendar: Calendar, location: MapPin, lock: Lock, phone: Phone, mail: Mail,
  edit: Pencil, add: Plus, info: Info, money: Wallet, book: BookOpen, music: Music, video: Video,
};

export const DRAG_NEW = 'application/x-af-new';
const DRAG_MOVE = 'application/x-af-move';

export function Glyph({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = ICONS[name] ?? Circle;
  return <Icon size={size} />;
}

/** 试运行时填的内容和“保存”下来的记录，只存在浏览器内存里。 */
export interface RunData {
  values: Record<string, string>;
  records: Record<string, Record<string, string>[]>;
}

export const EMPTY_RUN_DATA: RunData = { values: {}, records: {} };

interface ViewProps {
  item: PageComponent;
  models: DataModel[];
  running: boolean;
  data: RunData;
  onData: (data: RunData) => void;
  onNavigate: (route: string) => void;
  onBack: () => void;
  onSave: (item: PageComponent) => void;
}

function View({ item, models, running, data, onData, onNavigate, onBack, onSave }: ViewProps) {
  const go = () => {
    if (item.target) onNavigate(item.target);
  };
  const bound = boundField(item.bind, models);
  const live = running && Boolean(bound);
  const value = data.values[item.bind] ?? '';
  const setValue = (next: string) =>
    onData({ ...data, values: { ...data.values, [item.bind]: next } });

  switch (item.type) {
    case 'heading':
      return <h4 className="pv-heading">{item.text}</h4>;
    case 'text':
      return <p className="pv-text">{item.text}</p>;
    case 'input':
      return (
        <div className={`pv-input${item.variant === 'multiline' ? ' multiline' : ''}`}>
          <small>{item.text}</small>
          {live ? (
            <input
              aria-label={item.text}
              type={item.variant === 'password' ? 'password' : bound?.field.type === 'number' ? 'number' : 'text'}
              placeholder={item.subtitle}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          ) : (
            <span>{item.variant === 'password' ? '••••••' : item.subtitle}</span>
          )}
        </div>
      );
    case 'button':
      return (
        <div
          className={`pv-button ${item.variant || 'filled'}`}
          onClick={() => {
            if (item.action === 'back') onBack();
            else if (item.action === 'save') onSave(item);
            else go();
          }}
        >
          {item.text}
        </div>
      );
    case 'image':
      return item.image_url ? (
        <img className="pv-image" src={item.image_url} alt={item.text} draggable={false} />
      ) : (
        <div className="pv-image">
          <ImageIcon size={30} />
        </div>
      );
    case 'banner':
      return (
        <div className="pv-banner" onClick={go}>
          <strong>{item.text}</strong>
          <span>{item.subtitle}</span>
        </div>
      );
    case 'card':
      return (
        <div className="pv-card pv-row" onClick={go}>
          <Glyph name={item.icon} />
          <div>
            <strong>{item.text}</strong>
            <span>{item.subtitle}</span>
          </div>
          {item.target ? <ChevronRight size={16} /> : null}
        </div>
      );
    case 'list': {
      const model = models.find((entry) => entry.key === item.bind);
      if (model) {
        // 设计时用字段名占位，试运行时显示真正保存过的记录。
        const saved = data.records[model.key] ?? [];
        const sample = [Object.fromEntries(model.fields.map((field) => [field.key, field.label]))];
        const records = running ? saved : sample;
        return (
          <div className="pv-card">
            {records.length ? (
              records.map((record, index) => (
                <div className="pv-row" key={index} onClick={go}>
                  <Glyph name={item.icon} />
                  <div>
                    <strong>{record[model.fields[0].key]}</strong>
                    <span>{model.fields.slice(1).map((field) => record[field.key]).join(' · ')}</span>
                  </div>
                </div>
              ))
            ) : (
              <p className="pv-none">还没有记录</p>
            )}
          </div>
        );
      }
      return (
        <div className="pv-card">
          {filledItems(item).map((row, index) => {
            const [title, subtitle] = splitItem(row);
            return (
              <div className="pv-row" key={index} onClick={go}>
                <Glyph name={item.icon} />
                <div>
                  <strong>{title}</strong>
                  {subtitle ? <span>{subtitle}</span> : null}
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    case 'grid':
      return (
        <div className="pv-grid">
          {filledItems(item).map((label, index) => (
            <div key={index} onClick={go}>
              <Glyph name={item.icon} size={20} />
              <span>{splitItem(label)[0]}</span>
            </div>
          ))}
        </div>
      );
    case 'stats':
      return (
        <div className="pv-stats">
          {filledItems(item).map((row, index) => {
            const [value, label] = splitItem(row);
            return (
              <div key={index}>
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            );
          })}
        </div>
      );
    case 'switch':
      return (
        <div
          className={`pv-row pv-switch${value === '是' ? ' on' : ''}`}
          onClick={() => {
            if (live) setValue(value === '是' ? '' : '是');
          }}
        >
          <div>
            <strong>{item.text}</strong>
            {item.subtitle ? <span>{item.subtitle}</span> : null}
          </div>
          <i />
        </div>
      );
    case 'avatar':
      return (
        <div className="pv-avatar">
          <i>
            <User size={26} />
          </i>
          <strong>{item.text}</strong>
          <span>{item.subtitle}</span>
        </div>
      );
    case 'search':
      return (
        <div className="pv-search">
          <Search size={15} />
          <span>{item.subtitle}</span>
        </div>
      );
    case 'chips':
      return (
        <div className="pv-chips">
          {filledItems(item).map((label, index) => (
            <span
              key={index}
              className={live && value === label ? 'on' : ''}
              onClick={() => {
                if (live) setValue(label);
              }}
            >
              {label}
            </span>
          ))}
        </div>
      );
    case 'divider':
      return <hr />;
    case 'spacer':
      return <div className="pv-spacer" />;
    default:
      return null;
  }
}

interface Props {
  title: string;
  route: string;
  components: PageComponent[];
  themeColor: string;
  selectedId: string;
  /** 试运行：点击按钮会跳页面，不能选中或拖动组件。 */
  running: boolean;
  models: DataModel[];
  data: RunData;
  onData: (data: RunData) => void;
  onBack: () => void;
  onSelect: (id: string) => void;
  onMove: (from: number, to: number) => void;
  onInsert: (type: ComponentType, index: number) => void;
  onNavigate: (route: string) => void;
}

export default function PhonePreview({
  title,
  route,
  components,
  themeColor,
  selectedId,
  running,
  models,
  data,
  onData,
  onBack,
  onSelect,
  onMove,
  onInsert,
  onNavigate,
}: Props) {
  // 和生成的代码一致：收集本页绑定到该数据的输入，存成一条记录，清空后再跳转。
  const save = (button: PageComponent) => {
    const model = models.find((entry) => entry.key === button.bind);
    if (!model) return;
    const record: Record<string, string> = {};
    const used: string[] = [];
    for (const item of components) {
      if (item.type !== 'input' && item.type !== 'switch' && item.type !== 'chips') continue;
      const bound = boundField(item.bind, models);
      if (!bound || bound.model.key !== model.key) continue;
      record[bound.field.key] = (data.values[item.bind] ?? '').trim();
      used.push(item.bind);
    }
    if (!Object.values(record).some(Boolean)) return;
    const values = { ...data.values };
    for (const key of used) delete values[key];
    onData({
      values,
      records: { ...data.records, [model.key]: [record, ...(data.records[model.key] ?? [])] },
    });
    if (button.target) onNavigate(button.target);
  };
  // 落点：插到第几个组件之前。
  const [dropAt, setDropAt] = useState<number | null>(null);
  const body = components.filter((item) => item.type !== 'bottomnav');
  const nav = components.find((item) => item.type === 'bottomnav');

  const over = (event: DragEvent, index: number) => {
    const types = event.dataTransfer.types;
    if (running || !(types.includes(DRAG_NEW) || types.includes(DRAG_MOVE))) return;
    event.preventDefault();
    event.stopPropagation();
    setDropAt(index);
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const index = dropAt ?? components.length;
    setDropAt(null);
    const type = event.dataTransfer.getData(DRAG_NEW);
    if (type) {
      onInsert(type as ComponentType, index);
      return;
    }
    const from = Number(event.dataTransfer.getData(DRAG_MOVE));
    if (Number.isInteger(from)) onMove(from, index);
  };

  /** 指针在上半部分插到前面，下半部分插到后面。 */
  const overItem = (event: DragEvent, index: number) => {
    const rect = event.currentTarget.getBoundingClientRect();
    over(event, event.clientY < rect.top + rect.height / 2 ? index : index + 1);
  };

  return (
    <div className="phone" style={{ '--app': themeColor } as CSSProperties}>
      <div className="phone-bar">{title}</div>
      <div
        className="phone-body"
        onDragOver={(event) => over(event, components.length)}
        onDrop={drop}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropAt(null);
        }}
      >
        {body.map((item) => {
          const index = components.indexOf(item);
          return (
            <div
              key={item.id}
              className={[
                'pv-item',
                !running && selectedId === item.id ? 'selected' : '',
                dropAt === index ? 'drop-before' : '',
                dropAt === index + 1 ? 'drop-after' : '',
              ].join(' ')}
              draggable={!running}
              data-type={item.type}
              onDragStart={(event) => event.dataTransfer.setData(DRAG_MOVE, String(index))}
              onDragEnd={() => setDropAt(null)}
              onDragOver={(event) => overItem(event, index)}
              onDrop={drop}
              onClick={() => {
                if (!running) onSelect(item.id);
              }}
            >
              <View
                item={item}
                models={models}
                running={running}
                data={data}
                onData={onData}
                onNavigate={running ? onNavigate : () => undefined}
                onBack={running ? onBack : () => undefined}
                onSave={running ? save : () => undefined}
              />
            </div>
          );
        })}
        {!body.length ? <p className="phone-empty">把左侧组件拖到这里</p> : null}
      </div>
      {nav ? (
        <div
          className={`phone-nav${!running && selectedId === nav.id ? ' selected' : ''}`}
          onClick={() => {
            if (!running) onSelect(nav.id);
          }}
        >
          {filledItems(nav).map((entry, index) => {
            const [label, target, icon] = splitItem(entry);
            return (
              <div
                key={index}
                className={target === route ? 'active' : ''}
                onClick={() => {
                  if (running && target) onNavigate(target);
                }}
              >
                <Glyph name={icon} />
                <span>{label}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
