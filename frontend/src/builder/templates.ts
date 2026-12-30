import type { ComponentType, DataModel, NewPage, PageComponent } from '../types';
import { autoLayout, type Edge } from './graph';
import { newComponent, targetsOf } from './schema';

const c = (type: ComponentType, values: Partial<PageComponent> = {}) => newComponent(type, values);

export interface PageTemplate {
  key: string;
  name: string;
  route: string;
  build: () => PageComponent[];
}

export const PAGE_TEMPLATES: PageTemplate[] = [
  { key: 'blank', name: '空白页', route: '/page', build: () => [] },
  {
    key: 'login',
    name: '登录',
    route: '/login',
    build: () => [
      c('spacer'),
      c('avatar', { text: '欢迎回来', subtitle: '登录后继续' }),
      c('input', { text: '手机号', variant: 'phone' }),
      c('input', { text: '密码', variant: 'password' }),
      c('button', { text: '登录', target: '/home' }),
      c('button', { text: '注册新账号', variant: 'text', target: '/register' }),
    ],
  },
  {
    key: 'register',
    name: '注册',
    route: '/register',
    build: () => [
      c('heading', { text: '创建账号' }),
      c('input', { text: '手机号', variant: 'phone' }),
      c('input', { text: '密码', subtitle: '至少 8 位', variant: 'password' }),
      c('input', { text: '确认密码', variant: 'password' }),
      c('switch', { text: '同意用户协议与隐私政策' }),
      c('button', { text: '注册', target: '/home' }),
    ],
  },
  {
    key: 'home',
    name: '首页',
    route: '/home',
    build: () => [
      c('search', { subtitle: '搜点什么' }),
      c('banner', { text: '今日推荐', subtitle: '看看有什么新内容', target: '/list' }),
      c('grid', { items: ['分类', '收藏', '消息', '活动'], target: '/list' }),
      c('heading', { text: '最新' }),
      c('list', { items: ['第一条内容|刚刚', '第二条内容|1 小时前'], target: '/detail' }),
      c('bottomnav', { items: ['首页|/home|home', '列表|/list|list', '我的|/profile|person'] }),
    ],
  },
  {
    key: 'list',
    name: '列表',
    route: '/list',
    build: () => [
      c('search'),
      c('chips'),
      c('list', {
        items: ['项目一|一句话说明', '项目二|一句话说明', '项目三|一句话说明', '项目四|一句话说明'],
        target: '/detail',
      }),
    ],
  },
  {
    key: 'detail',
    name: '详情',
    route: '/detail',
    build: () => [
      c('image'),
      c('heading', { text: '详情标题' }),
      c('chips', { items: ['标签一', '标签二'] }),
      c('text', { text: '这里是详细介绍。' }),
      c('button', { text: '立即操作' }),
    ],
  },
  {
    key: 'profile',
    name: '个人中心',
    route: '/profile',
    build: () => [
      c('avatar'),
      c('stats'),
      c('card', { text: '我的收藏', subtitle: '看过喜欢的内容', icon: 'heart', target: '/list' }),
      c('card', { text: '设置', subtitle: '账号、通知与隐私', icon: 'settings', target: '/settings' }),
      c('bottomnav', { items: ['首页|/home|home', '列表|/list|list', '我的|/profile|person'] }),
    ],
  },
  {
    key: 'settings',
    name: '设置',
    route: '/settings',
    build: () => [
      c('heading', { text: '通知' }),
      c('switch', { text: '接收推送' }),
      c('switch', { text: '夜间免打扰', subtitle: '22:00 - 8:00' }),
      c('divider'),
      c('card', { text: '账号与安全', subtitle: '密码与登录设备', icon: 'lock' }),
      c('card', { text: '关于', subtitle: '版本与协议', icon: 'info' }),
      c('button', { text: '退出登录', variant: 'outlined', target: '/login' }),
    ],
  },
  {
    key: 'form',
    name: '表单',
    route: '/form',
    build: () => [
      c('input', { text: '标题' }),
      c('input', { text: '详细描述', variant: 'multiline' }),
      c('chips', { items: ['日常', '重要', '紧急'] }),
      c('button', { text: '提交' }),
    ],
  },
  {
    key: 'onboarding',
    name: '引导页',
    route: '/welcome',
    build: () => [
      c('spacer'),
      c('image'),
      c('heading', { text: '三步开始使用' }),
      c('text', { text: '挑选你关心的内容，我们会优先展示它们。' }),
      c('button', { text: '开始体验', target: '/login' }),
    ],
  },
];

interface KitPage {
  template: string;
  name?: string;
  route?: string;
  build?: () => PageComponent[];
}

export interface AppKit {
  key: string;
  name: string;
  description: string;
  themeColor: string;
  /** 套装用到的数据结构。 */
  models?: DataModel[];
  pages: KitPage[];
}

const nav = (items: string[]) => () => c('bottomnav', { items });

const shopNav = nav(['首页|/home|home', '购物车|/cart|cart', '我的|/profile|person']);
const ledgerNav = nav(['总览|/home|money', '明细|/list|list', '设置|/settings|settings']);
const bookingNav = nav(['首页|/home|home', '订单|/orders|calendar', '我的|/profile|person']);

export const APP_KITS: AppKit[] = [
  {
    key: 'community',
    name: '社区内容',
    description: '引导、登录注册、首页、列表、详情、个人中心、设置',
    themeColor: '#1868C2',
    pages: [
      { template: 'onboarding' },
      { template: 'login' },
      { template: 'register' },
      { template: 'home' },
      { template: 'list' },
      { template: 'detail' },
      { template: 'profile' },
      { template: 'settings' },
    ],
  },
  {
    key: 'shop',
    name: '电商',
    description: '首页、商品列表、商品详情、购物车、登录、我的',
    themeColor: '#E4572E',
    pages: [
      {
        template: 'home',
        build: () => [
          c('search', { subtitle: '搜索商品' }),
          c('banner', { text: '限时特惠', subtitle: '全场满 99 包邮', target: '/list' }),
          c('grid', { items: ['数码', '服饰', '食品', '家居'], icon: 'cart', target: '/list' }),
          c('heading', { text: '猜你喜欢' }),
          c('list', { items: ['商品一|¥99', '商品二|¥199'], icon: 'image', target: '/detail' }),
          shopNav(),
        ],
      },
      { template: 'list', name: '商品列表' },
      {
        template: 'detail',
        name: '商品详情',
        build: () => [
          c('image'),
          c('heading', { text: '商品名称' }),
          c('stats', { items: ['¥99|价格', '1280|销量', '4.9|评分'] }),
          c('text', { text: '商品介绍与规格说明。' }),
          c('button', { text: '加入购物车', target: '/cart' }),
        ],
      },
      {
        template: 'blank',
        name: '购物车',
        route: '/cart',
        build: () => [
          c('list', { items: ['商品一|¥99 × 1', '商品二|¥199 × 2'], icon: 'cart' }),
          c('divider'),
          c('stats', { items: ['¥497|合计', '3|件数'] }),
          c('button', { text: '去结算', target: '/login' }),
          shopNav(),
        ],
      },
      { template: 'login' },
      { template: 'register' },
      {
        template: 'profile',
        name: '我的',
        build: () => [
          c('avatar'),
          c('card', { text: '我的订单', subtitle: '待付款、待收货', icon: 'list' }),
          c('card', { text: '收货地址', subtitle: '管理常用地址', icon: 'location' }),
          c('button', { text: '登录 / 注册', variant: 'outlined', target: '/login' }),
          shopNav(),
        ],
      },
    ],
  },
  {
    key: 'ledger',
    name: '记账工具',
    description: '总览、记一笔、明细、设置（记录会保存在手机上）',
    themeColor: '#1BAF7A',
    models: [
      {
        key: 'record',
        name: '账目',
        fields: [
          { key: 'amount', label: '金额', type: 'number' },
          { key: 'category', label: '分类', type: 'text' },
          { key: 'note', label: '备注', type: 'text' },
        ],
      },
    ],
    pages: [
      {
        template: 'home',
        name: '总览',
        build: () => [
          c('stats', { items: ['¥3,280|本月支出', '¥8,000|本月收入'] }),
          c('button', { text: '记一笔', target: '/form' }),
          c('heading', { text: '最近记录' }),
          c('list', { bind: 'record', icon: 'money' }),
          ledgerNav(),
        ],
      },
      {
        template: 'form',
        name: '记一笔',
        build: () => [
          c('input', { text: '金额', variant: 'phone', bind: 'record.amount' }),
          c('chips', { items: ['餐饮', '交通', '购物', '娱乐'], bind: 'record.category' }),
          c('input', { text: '备注', variant: 'multiline', bind: 'record.note' }),
          c('button', { text: '保存', action: 'save', bind: 'record', target: '/home' }),
        ],
      },
      {
        template: 'list',
        name: '明细',
        build: () => [
          c('chips', { items: ['本周', '本月', '全年'] }),
          c('list', { bind: 'record', icon: 'money' }),
          ledgerNav(),
        ],
      },
      {
        template: 'settings',
        build: () => [
          c('switch', { text: '每天提醒记账' }),
          c('card', { text: '分类管理', subtitle: '增删记账分类', icon: 'list' }),
          c('card', { text: '关于', subtitle: '版本信息', icon: 'info' }),
          ledgerNav(),
        ],
      },
    ],
  },
  {
    key: 'booking',
    name: '预约服务',
    description: '首页、服务详情、预约表单、订单、我的',
    themeColor: '#7C5CD6',
    pages: [
      {
        template: 'home',
        build: () => [
          c('search', { subtitle: '搜索服务' }),
          c('banner', { text: '上门服务', subtitle: '最快 30 分钟到达', target: '/detail' }),
          c('list', { items: ['深度保洁|¥168 起', '家电清洗|¥88 起'], icon: 'star', target: '/detail' }),
          bookingNav(),
        ],
      },
      {
        template: 'detail',
        name: '服务详情',
        build: () => [
          c('image'),
          c('heading', { text: '深度保洁' }),
          c('text', { text: '服务内容、时长与收费说明。' }),
          c('button', { text: '立即预约', target: '/form' }),
        ],
      },
      {
        template: 'form',
        name: '预约',
        build: () => [
          c('input', { text: '联系电话', variant: 'phone' }),
          c('input', { text: '服务地址' }),
          c('chips', { items: ['今天', '明天', '周末'] }),
          c('button', { text: '提交预约', target: '/orders' }),
        ],
      },
      {
        template: 'blank',
        name: '订单',
        route: '/orders',
        build: () => [
          c('list', { items: ['深度保洁|待上门', '家电清洗|已完成'], icon: 'calendar' }),
          bookingNav(),
        ],
      },
      {
        template: 'profile',
        name: '我的',
        build: () => [
          c('avatar'),
          c('card', { text: '常用地址', subtitle: '管理服务地址', icon: 'location' }),
          c('card', { text: '联系客服', subtitle: '工作日 9:00-18:00', icon: 'phone' }),
          bookingNav(),
        ],
      },
    ],
  },
];

/** 给页面排好流程图坐标：按跳转关系分列。 */
export function layoutPages(pages: Omit<NewPage, 'flow_x' | 'flow_y'>[]): NewPage[] {
  const routes = new Set(pages.map((page) => page.route));
  const edges: Edge[] = [];
  for (const page of pages) {
    for (const component of page.schema.components) {
      // 底部导航是平级切换，不参与分层。
      if (component.type === 'bottomnav') continue;
      for (const route of targetsOf(component)) {
        if (routes.has(route) && route !== page.route) edges.push({ from: page.route, to: route });
      }
    }
  }
  const positions = autoLayout(pages.map((page) => page.route), edges);
  return pages.map((page) => {
    const position = positions.get(page.route) ?? { x: 40, y: 40 };
    return { ...page, flow_x: position.x, flow_y: position.y };
  });
}

/** 一键生成整套应用。指向套装里不存在页面的跳转会被清掉。 */
export function buildKit(kit: AppKit): NewPage[] {
  const pages = kit.pages.map((entry) => {
    const template = PAGE_TEMPLATES.find((item) => item.key === entry.template) ?? PAGE_TEMPLATES[0];
    return {
      name: entry.name ?? template.name,
      route: entry.route ?? template.route,
      schema: { components: (entry.build ?? template.build)() },
    };
  });
  const routes = new Set(pages.map((page) => page.route));
  for (const page of pages) {
    for (const component of page.schema.components) {
      if (component.target && !routes.has(component.target)) component.target = '';
    }
  }
  return layoutPages(pages);
}
