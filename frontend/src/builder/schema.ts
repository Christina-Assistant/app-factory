import type { ComponentType, PageComponent } from '../types';

export type FieldKey =
  | 'text'
  | 'subtitle'
  | 'items'
  | 'icon'
  | 'image_url'
  | 'target'
  | 'variant'
  | 'bind'
  | 'action';

export interface Field {
  key: FieldKey;
  label: string;
  hint?: string;
  options?: { value: string; label: string }[];
}

export interface ComponentMeta {
  label: string;
  fields: Field[];
  defaults: Partial<PageComponent>;
}

export const ICON_NAMES = [
  'home', 'person', 'settings', 'search', 'star', 'heart', 'cart', 'bell', 'chat', 'camera',
  'image', 'list', 'calendar', 'location', 'lock', 'phone', 'mail', 'edit', 'add', 'info',
  'money', 'book', 'music', 'video',
] as const;

const icon: Field = { key: 'icon', label: '图标' };
const target: Field = { key: 'target', label: '点击跳转' };
/** 输入类组件绑定到某个数据字段。 */
const bindField: Field = { key: 'bind', label: '保存到字段' };

export const COMPONENT_META: Record<ComponentType, ComponentMeta> = {
  heading: { label: '标题', fields: [{ key: 'text', label: '文字' }], defaults: { text: '标题' } },
  text: { label: '文本', fields: [{ key: 'text', label: '文字' }], defaults: { text: '一段说明文字' } },
  input: {
    label: '输入框',
    fields: [
      { key: 'text', label: '标签' },
      { key: 'subtitle', label: '占位提示' },
      {
        key: 'variant',
        label: '类型',
        options: [
          { value: 'text', label: '文本' },
          { value: 'password', label: '密码' },
          { value: 'phone', label: '手机号' },
          { value: 'multiline', label: '多行' },
        ],
      },
      bindField,
    ],
    defaults: { text: '输入项', variant: 'text' },
  },
  button: {
    label: '按钮',
    fields: [
      { key: 'text', label: '文字' },
      {
        key: 'variant',
        label: '样式',
        options: [
          { value: 'filled', label: '实心' },
          { value: 'outlined', label: '描边' },
          { value: 'text', label: '文字' },
        ],
      },
      {
        key: 'action',
        label: '点击动作',
        options: [
          { value: '', label: '跳转页面' },
          { value: 'save', label: '保存数据' },
          { value: 'back', label: '返回上一页' },
        ],
      },
      { key: 'bind', label: '保存哪种数据' },
      target,
    ],
    defaults: { text: '确定', variant: 'filled' },
  },
  image: {
    label: '图片',
    fields: [
      { key: 'image_url', label: '图片地址', hint: '留空显示占位块；http 开头的地址会写进代码' },
      { key: 'text', label: '说明' },
    ],
    defaults: {},
  },
  banner: {
    label: '横幅',
    fields: [{ key: 'text', label: '主文案' }, { key: 'subtitle', label: '副文案' }, target],
    defaults: { text: '欢迎使用', subtitle: '点这里了解更多' },
  },
  card: {
    label: '卡片',
    fields: [{ key: 'text', label: '标题' }, { key: 'subtitle', label: '说明' }, icon, target],
    defaults: { text: '卡片标题', subtitle: '卡片说明', icon: 'star' },
  },
  list: {
    label: '列表',
    fields: [
      { key: 'bind', label: '显示哪种数据' },
      { key: 'items', label: '固定列表项', hint: '每行一项：标题|副标题；绑定数据后不使用' },
      icon,
      target,
    ],
    defaults: { items: ['第一项|说明', '第二项|说明', '第三项|说明'], icon: 'list' },
  },
  grid: {
    label: '宫格',
    fields: [{ key: 'items', label: '格子', hint: '每行一个名称' }, icon, target],
    defaults: { items: ['功能一', '功能二', '功能三', '功能四'], icon: 'star' },
  },
  stats: {
    label: '数据',
    fields: [{ key: 'items', label: '数据项', hint: '每行一项：数值|名称' }],
    defaults: { items: ['128|关注', '56|收藏', '9|订单'] },
  },
  switch: {
    label: '开关',
    fields: [{ key: 'text', label: '标题' }, { key: 'subtitle', label: '说明' }, bindField],
    defaults: { text: '接收通知' },
  },
  avatar: {
    label: '头像',
    fields: [{ key: 'text', label: '名称' }, { key: 'subtitle', label: '简介' }],
    defaults: { text: '用户昵称', subtitle: '这个人很神秘' },
  },
  search: {
    label: '搜索框',
    fields: [{ key: 'subtitle', label: '占位提示' }],
    defaults: { subtitle: '搜索' },
  },
  chips: {
    label: '标签组',
    fields: [{ key: 'items', label: '标签', hint: '每行一个' }, bindField],
    defaults: { items: ['推荐', '最新', '热门'] },
  },
  divider: { label: '分割线', fields: [], defaults: {} },
  spacer: { label: '间距', fields: [], defaults: {} },
  bottomnav: {
    label: '底部导航',
    fields: [{ key: 'items', label: '导航项', hint: '每行一项：名称|路由|图标，至少 2 项' }],
    defaults: { items: ['首页|/home|home', '我的|/profile|person'] },
  },
};

export const COMPONENT_TYPES = Object.keys(COMPONENT_META) as ComponentType[];

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function newComponent(type: ComponentType, values: Partial<PageComponent> = {}): PageComponent {
  const merged = { ...COMPONENT_META[type].defaults, ...values };
  return {
    text: '',
    subtitle: '',
    icon: '',
    image_url: '',
    target: '',
    variant: '',
    bind: '',
    action: '',
    ...merged,
    items: [...(merged.items ?? [])],
    id: uid(),
    type,
  };
}

/** `"a|b|c"` → `["a", "b", "c"]`，各段去掉首尾空白。 */
export function splitItem(item: string): string[] {
  return item.split('|').map((part) => part.trim());
}

export function isValidRoute(route: string): boolean {
  return (
    /^\/[a-z][a-z0-9-]{0,39}$/.test(route) && !route.endsWith('-') && !route.includes('--')
  );
}

/** 去掉空行后的列表项（编辑时按回车会暂时留下空行）。 */
export function filledItems(component: PageComponent): string[] {
  return component.items.filter((item) => item.trim());
}

/** 一个组件里指向的所有页面路由。 */
export function targetsOf(component: PageComponent): string[] {
  if (component.type === 'bottomnav') {
    return component.items.map((item) => splitItem(item)[1] ?? '').filter(Boolean);
  }
  return component.target ? [component.target] : [];
}
