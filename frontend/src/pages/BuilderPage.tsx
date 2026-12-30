import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDown, ArrowLeft, ArrowUp, Code2, Copy, Database, FileSearch, Flag, History, LayoutGrid, Play,
  Plus, Redo2, Smartphone, Square, Trash2, Undo2, Wand2, Workflow,
} from 'lucide-react';
import { api } from '../api';
import { autoLayout } from '../builder/graph';
import {
  COMPONENT_META, COMPONENT_TYPES, isValidRoute, newComponent, splitItem, targetsOf, uid,
} from '../builder/schema';
import { PAGE_TEMPLATES } from '../builder/templates';
import CodePanel from '../components/CodePanel';
import ComponentProperties from '../components/ComponentProperties';
import DataPanel from '../components/DataPanel';
import FlowCanvas, { type FlowEdge } from '../components/FlowCanvas';
import GenerateAppModal from '../components/GenerateAppModal';
import ImportFlutterModal from '../components/ImportFlutterModal';
import PageHeader from '../components/PageHeader';
import PhonePreview, { DRAG_NEW, EMPTY_RUN_DATA, type RunData } from '../components/PhonePreview';
import SnapshotsModal from '../components/SnapshotsModal';
import { useToast } from '../components/Toast';
import type {
  AppDesign, AppPage, ComponentType, CustomTemplate, DataModel, DesignUpdate, IconAsset, NewPage,
  PageComponent, PageSchema, Project,
} from '../types';

type Tab = 'pages' | 'data' | 'flow' | 'code';
type Modal = '' | 'generate' | 'import' | 'history';
type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

interface Edit {
  pageId: string;
  components: PageComponent[];
}

const SAVE_LABELS: Record<SaveState, string> = {
  saved: '已保存',
  dirty: '待保存…',
  saving: '保存中…',
  error: '保存失败',
};

/** 路由被占用时依次加 -2、-3…… */
function freeRoute(base: string, taken: Set<string>): string {
  let route = base;
  for (let n = 2; taken.has(route); n += 1) route = `${base.slice(0, 37)}-${n}`;
  return route;
}

/** 追加页面时避开已有路由，并同步改掉这批页面之间的跳转。 */
function avoidRoutes(pages: NewPage[], existing: AppPage[]): NewPage[] {
  const taken = new Set(existing.map((page) => page.route));
  const renamed = new Map<string, string>();
  for (const page of pages) {
    const route = freeRoute(page.route, taken);
    taken.add(route);
    renamed.set(page.route, route);
  }
  const lowest = Math.max(0, ...existing.map((page) => page.flow_y + 140));
  return pages.map((page) => ({
    ...page,
    route: renamed.get(page.route)!,
    flow_y: page.flow_y + lowest,
    schema: { components: page.schema.components.map((item) => retarget(item, renamed)) },
  }));
}

function retarget(item: PageComponent, renamed: Map<string, string>): PageComponent {
  if (item.type === 'bottomnav') {
    const items = item.items.map((entry) => {
      const [label, route = '', icon = ''] = splitItem(entry);
      return renamed.has(route) ? `${label}|${renamed.get(route)}|${icon}` : entry;
    });
    return { ...item, items };
  }
  return renamed.has(item.target) ? { ...item, target: renamed.get(item.target)! } : item;
}

/** 新组件插在底部导航之前。 */
function appendBeforeNav(components: PageComponent[], item: PageComponent): PageComponent[] {
  const nav = components.findIndex((entry) => entry.type === 'bottomnav');
  if (nav < 0) return [...components, item];
  return [...components.slice(0, nav), item, ...components.slice(nav)];
}

export default function BuilderPage() {
  const { id: projectId = '' } = useParams<{ id: string }>();
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const [project, setProject] = useState<Project | null>(null);
  const [design, setDesign] = useState<AppDesign | null>(null);
  const [icons, setIcons] = useState<IconAsset[]>([]);
  const [templates, setTemplates] = useState<CustomTemplate[]>([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('pages');
  const [modal, setModal] = useState<Modal>('');
  const [pageId, setPageId] = useState('');
  const [componentId, setComponentId] = useState('');
  const [running, setRunning] = useState(false);
  const [runData, setRunData] = useState<RunData>(EMPTY_RUN_DATA);
  const [trail, setTrail] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [showNavEdges, setShowNavEdges] = useState(false);
  const [template, setTemplate] = useState('blank');
  const [saveState, setSaveState] = useState<SaveState>('saved');

  // 页面内容的改动先放进队列，停手 0.7 秒后按顺序保存。
  const pending = useRef(new Map<string, PageSchema>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef(0);
  const colorTimer = useRef(0);

  // 撤销 / 重做。连续改同一个组件（打字）合并成一步。
  const past = useRef<Edit[]>([]);
  const future = useRef<Edit[]>([]);
  const lastEdit = useRef({ key: '', at: 0 });
  const shortcuts = useRef({ undo: () => {}, redo: () => {} });

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      while (pending.current.size) {
        const [id, schema] = Array.from(pending.current)[0];
        pending.current.delete(id);
        setSaveState('saving');
        try {
          await api.design.updatePage(projectId, id, { schema });
        } catch (err) {
          if (!pending.current.has(id)) pending.current.set(id, schema);
          setSaveState('error');
          toast((err as Error).message, 'error');
          return;
        }
      }
      setSaveState('saved');
    });
    return queue.current;
  }, [projectId, toast]);

  useEffect(() => () => void flush(), [flush]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current.size) event.preventDefault();
    };
    const keys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      // 输入框里保留浏览器自带的撤销。
      if (!(event.ctrlKey || event.metaKey) || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) shortcuts.current.redo();
      else shortcuts.current.undo();
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('keydown', keys);
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.projects.get(projectId),
      api.design.get(projectId),
      api.icons.list(),
      api.templates.list(),
    ])
      .then(([nextProject, nextDesign, nextIcons, nextTemplates]) => {
        if (!active) return;
        setProject(nextProject);
        setDesign(nextDesign);
        setIcons(nextIcons);
        setTemplates(nextTemplates);
        setPageId(nextDesign.pages[0]?.id ?? '');
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  // 从“导入 Flutter 项目”进来时直接打开导入窗口。
  useEffect(() => {
    if (params.get('import') !== '1' || !design) return;
    setModal('import');
    setParams({}, { replace: true });
  }, [params, design, setParams]);

  if (error) return <div className="panel builder-empty">{error}</div>;
  if (!project || !design) return <div className="loading-block">加载设计稿…</div>;

  const pages = design.pages;
  const page = pages.find((item) => item.id === pageId) ?? pages[0];
  const pageIndex = page ? pages.indexOf(page) : -1;
  const selected = page?.schema.components.find((item) => item.id === componentId);
  const icon = icons.find((item) => item.id === design.icon_id) ?? null;

  /** 改结构（增删页面、改路由等）：先保存队列，再用服务端返回的结果整体替换。 */
  const run = async (action: () => Promise<AppDesign>, done?: string) => {
    setBusy(true);
    try {
      await flush();
      if (pending.current.size) {
        toast('还有页面改动没保存成功，先解决它再继续', 'error');
        return null;
      }
      const next = await action();
      setDesign(next);
      if (done) toast(done);
      return next;
    } catch (err) {
      toast((err as Error).message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const applyComponents = (targetId: string, components: PageComponent[]) => {
    const schema = { components };
    setDesign((current) =>
      current && {
        ...current,
        pages: current.pages.map((item) => (item.id === targetId ? { ...item, schema } : item)),
      }
    );
    pending.current.set(targetId, schema);
    setSaveState('dirty');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 700);
  };

  const setComponents = (target: AppPage, components: PageComponent[], editKey = '') => {
    const now = Date.now();
    const merged = editKey && editKey === lastEdit.current.key && now - lastEdit.current.at < 1000;
    if (!merged) {
      past.current = [...past.current.slice(-49), { pageId: target.id, components: target.schema.components }];
    }
    lastEdit.current = { key: editKey, at: now };
    future.current = [];
    applyComponents(target.id, components);
  };

  const stepHistory = (from: typeof past, to: typeof future) => {
    const entry = from.current.pop();
    const target = pages.find((item) => item.id === entry?.pageId);
    if (!entry || !target) return;
    to.current.push({ pageId: target.id, components: target.schema.components });
    lastEdit.current = { key: '', at: 0 };
    applyComponents(target.id, entry.components);
    setPageId(target.id);
    setComponentId('');
  };
  shortcuts.current = {
    undo: () => stepHistory(past, future),
    redo: () => stepHistory(future, past),
  };

  const clearHistory = () => {
    past.current = [];
    future.current = [];
  };

  const insert = (type: ComponentType, index?: number) => {
    if (!page) return;
    const list = page.schema.components;
    if (type === 'bottomnav' && list.some((item) => item.type === 'bottomnav')) {
      toast('每个页面只能有一个底部导航', 'error');
      return;
    }
    if (list.length >= 60) {
      toast('单个页面最多 60 个组件', 'error');
      return;
    }
    const item = newComponent(type);
    if (index === undefined) {
      setComponents(page, type === 'bottomnav' ? [...list, item] : appendBeforeNav(list, item));
    } else {
      setComponents(page, [...list.slice(0, index), item, ...list.slice(index)]);
    }
    setComponentId(item.id);
  };

  const move = (from: number, to: number) => {
    if (!page) return;
    const list = [...page.schema.components];
    if (from < 0 || from >= list.length) return;
    const [item] = list.splice(from, 1);
    list.splice(to > from ? to - 1 : to, 0, item);
    setComponents(page, list);
  };

  // ---- 页面操作 ----

  const createPage = async (name: string, baseRoute: string, components: PageComponent[]) => {
    const route = freeRoute(baseRoute, new Set(pages.map((item) => item.route)));
    const next = await run(() =>
      api.design.addPages(projectId, [
        {
          name,
          route,
          schema: { components },
          flow_x: 40,
          flow_y: Math.max(-90, ...pages.map((item) => item.flow_y)) + 130,
        },
      ])
    );
    const created = next?.pages.find((item) => item.route === route);
    if (created) {
      setPageId(created.id);
      setComponentId('');
    }
  };

  const copyComponents = (components: PageComponent[]) =>
    components.map((item) => ({ ...item, id: uid(), items: [...item.items] }));

  const addPage = () => {
    const custom = templates.find((item) => `custom:${item.id}` === template);
    if (custom) {
      void createPage(custom.name, '/page', copyComponents(custom.schema.components));
      return;
    }
    const source = PAGE_TEMPLATES.find((item) => item.key === template) ?? PAGE_TEMPLATES[0];
    void createPage(source.name, source.route, source.build());
  };

  const reorder = (index: number) => {
    if (!page || index < 0 || index >= pages.length || index === pageIndex) return;
    const ids = pages.map((item) => item.id).filter((itemId) => itemId !== page.id);
    ids.splice(index, 0, page.id);
    void run(() => api.design.reorder(projectId, ids));
  };

  const saveTemplate = async () => {
    if (!page) return;
    const name = window.prompt('模板名称', page.name)?.trim();
    if (!name) return;
    try {
      await api.templates.create(name, page.schema);
      setTemplates(await api.templates.list());
      toast('已存为模板');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const removeTemplate = async () => {
    const custom = templates.find((item) => `custom:${item.id}` === template);
    if (!custom || !window.confirm(`删除模板「${custom.name}」？`)) return;
    try {
      await api.templates.remove(custom.id);
      setTemplates(await api.templates.list());
      setTemplate('blank');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const renamePage = async (name: string, route: string) => {
    if (!page) return;
    if (!isValidRoute(route)) {
      toast('路由应形如 /user-profile（小写字母、数字、中划线）', 'error');
      return;
    }
    const oldRoute = page.route;
    const next = await run(() => api.design.updatePage(projectId, page.id, { name, route }), '页面已更新');
    if (!next || oldRoute === route) return;
    // 其他页面指向旧路由的跳转一起改掉。
    const renamed = new Map([[oldRoute, route]]);
    for (const item of next.pages) {
      if (!item.schema.components.some((entry) => targetsOf(entry).includes(oldRoute))) continue;
      setComponents(item, item.schema.components.map((entry) => retarget(entry, renamed)));
    }
  };

  const removePage = async () => {
    if (!page || !window.confirm(`删除页面「${page.name}」？可以在“历史版本”里恢复。`)) return;
    const next = await run(() => api.design.removePage(projectId, page.id), '页面已删除');
    if (next) {
      setPageId(next.pages[0]?.id ?? '');
      setComponentId('');
    }
  };

  const generate = async (
    generated: NewPage[],
    replace: boolean,
    themeColor?: string,
    models?: DataModel[]
  ) => {
    const list = replace ? generated : avoidRoutes(generated, pages);
    const added = models?.filter((model) => !design.models.some((item) => item.key === model.key)) ?? [];
    const next = await run(async () => {
      const result = await api.design.addPages(projectId, list, replace);
      if (!themeColor && !added.length) return result;
      return api.design.update(projectId, {
        theme_color: themeColor,
        models: added.length ? [...design.models, ...added] : undefined,
      });
    }, `已生成 ${list.length} 个页面`);
    if (next) {
      clearHistory();
      setModal('');
      setPageId((next.pages.find((item) => item.route === list[0].route) ?? next.pages[0])?.id ?? '');
      setComponentId('');
    }
  };

  const restore = async (snapshotId: string) => {
    const next = await run(() => api.design.restoreSnapshot(projectId, snapshotId), '已恢复');
    if (next) {
      clearHistory();
      setModal('');
      setPageId(next.pages[0]?.id ?? '');
      setComponentId('');
    }
  };

  const saveSettings = (values: DesignUpdate) => void run(() => api.design.update(projectId, values), '已保存');

  const changeColor = (themeColor: string) => {
    setDesign({ ...design, theme_color: themeColor });
    window.clearTimeout(colorTimer.current);
    colorTimer.current = window.setTimeout(() => {
      api.design
        .update(projectId, { theme_color: themeColor })
        .catch((err: Error) => toast(err.message, 'error'));
    }, 500);
  };

  // ---- 页面流程 ----
  const byRoute = new Map(pages.map((item) => [item.route, item]));
  const edges: FlowEdge[] = [];
  const seen = new Set<string>();
  for (const item of pages) {
    for (const component of item.schema.components) {
      if (component.type === 'bottomnav' && !showNavEdges) continue;
      for (const route of targetsOf(component)) {
        const target = byRoute.get(route);
        const key = `${item.id}>${target?.id}`;
        if (!target || target.id === item.id || seen.has(key)) continue;
        seen.add(key);
        edges.push({ from: item.id, to: target.id });
      }
    }
  }

  const movePage = (id: string, x: number, y: number) => {
    setDesign({
      ...design,
      pages: pages.map((item) => (item.id === id ? { ...item, flow_x: x, flow_y: y } : item)),
    });
    void run(() => api.design.updatePage(projectId, id, { flow_x: x, flow_y: y }));
  };

  const connect = (fromId: string, toId: string) => {
    const from = pages.find((item) => item.id === fromId);
    const to = pages.find((item) => item.id === toId);
    if (!from || !to) return;
    if (from.schema.components.some((item) => targetsOf(item).includes(to.route))) {
      toast('这两个页面之间已经有跳转了', 'error');
      return;
    }
    const button = newComponent('button', { text: `前往${to.name}`, target: to.route });
    setComponents(from, appendBeforeNav(from.schema.components, button));
    toast(`已在「${from.name}」添加跳转按钮`);
  };

  const disconnect = (fromId: string, toId: string) => {
    const from = pages.find((item) => item.id === fromId);
    const to = pages.find((item) => item.id === toId);
    if (!from || !to) return;
    if (!window.confirm(`取消「${from.name}」到「${to.name}」的跳转？`)) return;
    setComponents(
      from,
      from.schema.components.map((item) => {
        if (item.type === 'bottomnav') {
          return showNavEdges
            ? { ...item, items: item.items.filter((entry) => splitItem(entry)[1] !== to.route) }
            : item;
        }
        return item.target === to.route ? { ...item, target: '' } : item;
      })
    );
  };

  const arrange = () => {
    const positions = autoLayout(pages.map((item) => item.id), edges);
    void run(async () => {
      let latest = design;
      for (const item of pages) {
        const position = positions.get(item.id);
        if (!position) continue;
        latest = await api.design.updatePage(projectId, item.id, { flow_x: position.x, flow_y: position.y });
      }
      return latest;
    });
  };

  const openPage = (route: string) => {
    const target = byRoute.get(route);
    if (!target || !page) return;
    setTrail((list) => [...list, page.id]);
    setPageId(target.id);
  };

  const goBack = () => {
    if (!trail.length) return;
    setPageId(trail[trail.length - 1]);
    setTrail(trail.slice(0, -1));
  };

  const tabs: { key: Tab; label: string; icon: typeof Smartphone }[] = [
    { key: 'pages', label: '页面设计', icon: Smartphone },
    { key: 'data', label: '数据', icon: Database },
    { key: 'flow', label: '页面流程', icon: Workflow },
    { key: 'code', label: '代码与打包', icon: Code2 },
  ];

  return (
    <div>
      <Link className="back-link" to={`/projects/${projectId}`}>
        <ArrowLeft size={14} />
        返回项目
      </Link>
      <PageHeader
        eyebrow="应用构建"
        title={design.app_name || project.name}
        subtitle={`${pages.length} 个页面 · ${SAVE_LABELS[saveState]}`}
        actions={
          <>
            <label className="theme-pick">
              主题色
              <input type="color" value={design.theme_color} onChange={(event) => changeColor(event.target.value)} />
            </label>
            <select
              aria-label="应用图标"
              value={design.icon_id ?? ''}
              onChange={(event) => saveSettings({ icon_id: event.target.value })}
            >
              <option value="">未选图标</option>
              {icons.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <Link className="btn" to="/icons">
              图标库
            </Link>
            <button className="btn" onClick={() => setModal('history')}>
              <History size={14} />
              历史版本
            </button>
            <button className="btn" onClick={() => setModal('import')}>
              <FileSearch size={14} />
              导入 Flutter
            </button>
            <button className="btn primary" onClick={() => setModal('generate')}>
              <Wand2 size={14} />
              一键生成应用
            </button>
          </>
        }
      />

      <div className="tabs" role="tablist">
        {tabs.map(({ key, label, icon: TabIcon }) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? 'active' : ''}
            onClick={() => {
              setTab(key);
              setRunning(false);
              if (key === 'code') void flush();
            }}
          >
            <TabIcon size={14} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'pages' ? (
        <div className="builder">
          <aside className="panel builder-side">
            <h3>页面</h3>
            <ul className="page-list">
              {pages.map((item, index) => (
                <li key={item.id}>
                  <button
                    className={item.id === page?.id ? 'active' : ''}
                    onClick={() => {
                      setPageId(item.id);
                      setComponentId('');
                    }}
                  >
                    <strong>{item.name}</strong>
                    <span>{index === 0 ? '启动页' : item.route}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="page-add">
              <select aria-label="页面模板" value={template} onChange={(event) => setTemplate(event.target.value)}>
                {PAGE_TEMPLATES.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.name}
                  </option>
                ))}
                {templates.length ? (
                  <optgroup label="我的模板">
                    {templates.map((item) => (
                      <option key={item.id} value={`custom:${item.id}`}>
                        {item.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
              <button className="btn small" disabled={busy} onClick={addPage}>
                <Plus size={13} />
                添加
              </button>
              {template.startsWith('custom:') ? (
                <button className="icon-btn" title="删除这个模板" onClick={() => void removeTemplate()}>
                  <Trash2 size={13} />
                </button>
              ) : null}
            </div>

            <h3>组件</h3>
            <div className="palette">
              {COMPONENT_TYPES.map((type) => (
                <button
                  key={type}
                  draggable={Boolean(page) && !running}
                  disabled={!page || running}
                  onDragStart={(event) => event.dataTransfer.setData(DRAG_NEW, type)}
                  onClick={() => insert(type)}
                >
                  {COMPONENT_META[type].label}
                </button>
              ))}
            </div>
          </aside>

          <section className="builder-stage">
            {page ? (
              <>
                <div className="stage-tools">
                  <button
                    className="btn small"
                    onClick={() => {
                      setRunning(!running);
                      setTrail([]);
                      setRunData(EMPTY_RUN_DATA);
                      setComponentId('');
                    }}
                  >
                    {running ? <Square size={13} /> : <Play size={13} />}
                    {running ? '停止试运行' : '试运行'}
                  </button>
                  {running && trail.length ? (
                    <button className="btn small" onClick={goBack}>
                      <ArrowLeft size={13} />
                      返回
                    </button>
                  ) : null}
                  {!running ? (
                    <>
                      <button className="icon-btn" title="撤销 (Ctrl+Z)" disabled={!past.current.length} onClick={shortcuts.current.undo}>
                        <Undo2 size={14} />
                      </button>
                      <button className="icon-btn" title="重做 (Ctrl+Y)" disabled={!future.current.length} onClick={shortcuts.current.redo}>
                        <Redo2 size={14} />
                      </button>
                    </>
                  ) : null}
                </div>
                <PhonePreview
                  title={page.name}
                  route={page.route}
                  components={page.schema.components}
                  themeColor={design.theme_color}
                  selectedId={componentId}
                  running={running}
                  models={design.models}
                  data={runData}
                  onData={setRunData}
                  onBack={goBack}
                  onSelect={setComponentId}
                  onMove={move}
                  onInsert={insert}
                  onNavigate={openPage}
                />
              </>
            ) : (
              <div className="panel builder-empty">
                <p>还没有页面。</p>
                <button className="btn primary" onClick={() => setModal('generate')}>
                  <Wand2 size={14} />
                  一键生成应用
                </button>
                <button className="btn" onClick={() => setModal('import')}>
                  <FileSearch size={14} />
                  从 Flutter 项目导入
                </button>
              </div>
            )}
          </section>

          <aside className="panel builder-side">
            {page && selected ? (
              <>
                <ComponentProperties
                  component={selected}
                  pages={pages}
                  models={design.models}
                  currentRoute={page.route}
                  onChange={(next) =>
                    setComponents(
                      page,
                      page.schema.components.map((item) => (item.id === next.id ? next : item)),
                      next.id
                    )
                  }
                  onMove={(step) => {
                    const from = page.schema.components.findIndex((item) => item.id === selected.id);
                    const to = from + step;
                    if (to >= 0 && to < page.schema.components.length) move(from, step > 0 ? to + 1 : to);
                  }}
                  onDuplicate={() => {
                    if (selected.type === 'bottomnav') return;
                    const [copy] = copyComponents([selected]);
                    const list = page.schema.components;
                    const at = list.findIndex((item) => item.id === selected.id) + 1;
                    setComponents(page, [...list.slice(0, at), copy, ...list.slice(at)]);
                    setComponentId(copy.id);
                  }}
                  onDelete={() => {
                    setComponents(page, page.schema.components.filter((item) => item.id !== selected.id));
                    setComponentId('');
                  }}
                />
                <button className="text-btn" onClick={() => setComponentId('')}>
                  返回页面设置
                </button>
              </>
            ) : page ? (
              <form
                className="props"
                key={`${page.id}-${page.name}-${page.route}`}
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  void renamePage(String(data.get('name')).trim(), String(data.get('route')).trim());
                }}
              >
                <div className="props-head">
                  <h3>页面设置</h3>
                  <div>
                    <button type="button" className="icon-btn" title="设为启动页" disabled={busy || pageIndex === 0} onClick={() => reorder(0)}>
                      <Flag size={14} />
                    </button>
                    <button type="button" className="icon-btn" title="上移" disabled={busy || pageIndex === 0} onClick={() => reorder(pageIndex - 1)}>
                      <ArrowUp size={14} />
                    </button>
                    <button type="button" className="icon-btn" title="下移" disabled={busy || pageIndex === pages.length - 1} onClick={() => reorder(pageIndex + 1)}>
                      <ArrowDown size={14} />
                    </button>
                    <button type="button" className="icon-btn" title="复制页面" disabled={busy} onClick={() => void createPage(`${page.name} 副本`, page.route, copyComponents(page.schema.components))}>
                      <Copy size={14} />
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="page-name">名称</label>
                  <input id="page-name" name="name" defaultValue={page.name} maxLength={120} required />
                </div>
                <div className="field">
                  <label htmlFor="page-route">路由</label>
                  <input id="page-route" name="route" defaultValue={page.route} maxLength={41} required />
                </div>
                <button className="btn primary small" type="submit" disabled={busy}>
                  保存页面设置
                </button>
                <button className="btn small" type="button" onClick={() => void saveTemplate()}>
                  存为模板
                </button>
                <button className="btn danger small" type="button" disabled={busy} onClick={() => void removePage()}>
                  删除页面
                </button>
              </form>
            ) : null}
          </aside>
        </div>
      ) : null}

      {tab === 'data' ? (
        <DataPanel
          key={JSON.stringify(design.models)}
          models={design.models}
          busy={busy}
          onSave={(models) => saveSettings({ models })}
        />
      ) : null}

      {tab === 'flow' ? (
        <div className="panel flow-panel">
          <div className="flow-bar">
            <label className="check-line">
              <input type="checkbox" checked={showNavEdges} onChange={(event) => setShowNavEdges(event.target.checked)} />
              显示底部导航连线
            </label>
            <button className="btn small" disabled={busy || !pages.length} onClick={arrange}>
              <LayoutGrid size={13} />
              自动排列
            </button>
            <button
              className="btn small"
              disabled={!page}
              onClick={() => {
                setTab('pages');
                setComponentId('');
              }}
            >
              编辑选中页面
            </button>
          </div>
          <FlowCanvas
            nodes={pages.map((item, index) => ({
              id: item.id,
              x: item.flow_x,
              y: item.flow_y,
              title: item.name,
              subtitle: item.route,
              badge: index === 0 ? '启动页' : undefined,
            }))}
            edges={edges}
            selectedId={page?.id}
            onSelect={setPageId}
            onMove={movePage}
            onConnect={connect}
            onDeleteEdge={disconnect}
          />
        </div>
      ) : null}

      {tab === 'code' ? (
        <CodePanel
          project={project}
          design={design}
          icon={icon}
          onSettings={saveSettings}
          onBeforeExport={flush}
          onExported={() => {
            api.projects
              .get(projectId)
              .then(setProject)
              .catch((err: Error) => toast(err.message, 'error'));
          }}
        />
      ) : null}

      {modal === 'generate' ? (
        <GenerateAppModal
          projectId={projectId}
          hasPages={pages.length > 0}
          busy={busy}
          onClose={() => setModal('')}
          onGenerate={(list, replace, color, models) => void generate(list, replace, color, models)}
        />
      ) : null}
      {modal === 'import' ? (
        <ImportFlutterModal
          project={project}
          hasPages={pages.length > 0}
          busy={busy}
          onClose={() => setModal('')}
          onProject={setProject}
          onImport={(list, replace, color) => void generate(list, replace, color)}
        />
      ) : null}
      {modal === 'history' ? (
        <SnapshotsModal
          projectId={projectId}
          busy={busy}
          onClose={() => setModal('')}
          onRestore={(snapshotId) => void restore(snapshotId)}
          onBeforeSave={flush}
        />
      ) : null}
    </div>
  );
}
