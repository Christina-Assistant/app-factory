/**
 * 从现有 Flutter 源码里还原页面设计。
 *
 * 这不是 Dart 编译器：只做分词和括号配对，再按常见的组件写法识别界面。
 * 认得的组件会变成设计器组件，认不出的容器会继续往里找；动态数据显示成 `{变量名}`。
 */
import type { NewPage, PageComponent } from '../types';
import { newComponent } from './schema';
import { layoutPages } from './templates';

// ---- 分词与括号树 ----

interface Token {
  kind: 'id' | 'str' | 'num' | 'punct';
  value: string;
}

interface Group {
  kind: 'group';
  value: '(' | '[' | '{';
  children: Node[];
}

type Node = Token | Group;

function readString(source: string, start: number, raw: boolean): { value: string; end: number } {
  const quote = source[start];
  const triple = source.startsWith(quote.repeat(3), start);
  const close = triple ? quote.repeat(3) : quote;
  let index = start + close.length;
  let value = '';
  while (index < source.length && !source.startsWith(close, index)) {
    const char = source[index];
    if (!raw && char === '\\') {
      const next = source[index + 1] ?? '';
      value += next === 'n' ? '\n' : next === 't' ? ' ' : next;
      index += 2;
    } else if (!raw && char === '$' && source[index + 1] === '{') {
      let depth = 1;
      let at = index + 2;
      while (at < source.length && depth > 0) {
        const inner = source[at];
        if (inner === "'" || inner === '"') {
          at = readString(source, at, false).end;
          continue;
        }
        if (inner === '{') depth += 1;
        if (inner === '}') depth -= 1;
        at += 1;
      }
      const names = source.slice(index + 2, at - 1).match(/[A-Za-z_]\w*/g);
      value += `{${names ? names[names.length - 1] : ''}}`;
      index = at;
    } else if (!raw && char === '$') {
      const name = /^[A-Za-z_]\w*/.exec(source.slice(index + 1, index + 60))?.[0] ?? '';
      value += name ? `{${name}}` : '$';
      index += 1 + name.length;
    } else {
      value += char;
      index += 1;
    }
  }
  return { value, end: index + close.length };
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const pushString = (value: string) => {
    // 相邻的字符串字面量会被 Dart 拼在一起。
    const last = tokens[tokens.length - 1];
    if (last?.kind === 'str') last.value += value;
    else tokens.push({ kind: 'str', value });
  };
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) {
      index += 1;
    } else if (source.startsWith('//', index)) {
      const end = source.indexOf('\n', index);
      index = end < 0 ? source.length : end;
    } else if (source.startsWith('/*', index)) {
      const end = source.indexOf('*/', index + 2);
      index = end < 0 ? source.length : end + 2;
    } else if (char === "'" || char === '"') {
      const text = readString(source, index, false);
      pushString(text.value);
      index = text.end;
    } else if (char === 'r' && (source[index + 1] === "'" || source[index + 1] === '"')) {
      const text = readString(source, index + 1, true);
      pushString(text.value);
      index = text.end;
    } else if (/[A-Za-z_$]/.test(char)) {
      let end = index + 1;
      while (end < source.length && /[\w$]/.test(source[end])) end += 1;
      tokens.push({ kind: 'id', value: source.slice(index, end) });
      index = end;
    } else if (/\d/.test(char)) {
      let end = index + 1;
      while (end < source.length && /[\dA-Fa-fxX._]/.test(source[end])) end += 1;
      tokens.push({ kind: 'num', value: source.slice(index, end) });
      index = end;
    } else if (source.startsWith('=>', index)) {
      tokens.push({ kind: 'punct', value: '=>' });
      index += 2;
    } else {
      tokens.push({ kind: 'punct', value: char });
      index += 1;
    }
  }
  return tokens;
}

function buildTree(tokens: Token[]): Node[] {
  const root: Node[] = [];
  const stack: Node[][] = [root];
  for (const token of tokens) {
    const top = stack[stack.length - 1];
    if (token.kind === 'punct' && (token.value === '(' || token.value === '[' || token.value === '{')) {
      const group: Group = { kind: 'group', value: token.value, children: [] };
      top.push(group);
      stack.push(group.children);
    } else if (token.kind === 'punct' && (token.value === ')' || token.value === ']' || token.value === '}')) {
      if (stack.length > 1) stack.pop();
    } else {
      top.push(token);
    }
  }
  return root;
}

const isGroup = (node: Node | undefined, open: string): node is Group =>
  node?.kind === 'group' && node.value === open;
const isPunct = (node: Node | undefined, value: string) => node?.kind === 'punct' && node.value === value;
const isId = (node: Node | undefined, value?: string): node is Token =>
  node?.kind === 'id' && (value === undefined || node.value === value);

/** 把树摊平回记号序列，括号组前后补上括号。 */
function flatten(nodes: Node[], out: Token[] = []): Token[] {
  for (const node of nodes) {
    if (node.kind === 'group') {
      out.push({ kind: 'punct', value: node.value });
      flatten(node.children, out);
      out.push({ kind: 'punct', value: node.value === '(' ? ')' : node.value === '[' ? ']' : '}' });
    } else {
      out.push(node);
    }
  }
  return out;
}

// ---- 类与方法 ----

interface DartClass {
  name: string;
  superclass: string;
  stateFor: string;
  methods: Map<string, Node[]>;
}

const WIDGET_BASES = [
  'StatelessWidget', 'StatefulWidget', 'ConsumerWidget', 'ConsumerStatefulWidget',
  'HookWidget', 'HookConsumerWidget',
];

function parseMethods(body: Node[]): Map<string, Node[]> {
  const methods = new Map<string, Node[]>();
  /** 取 `{ ... }` 方法体，或 `=> 表达式;`。 */
  const bodyAt = (start: number): Node[] | null => {
    let index = start;
    while (isId(body[index], 'async') || isId(body[index], 'sync') || isPunct(body[index], '*')) index += 1;
    const node = body[index];
    if (isGroup(node, '{')) return node.children;
    if (!isPunct(node, '=>')) return null;
    let end = index + 1;
    while (end < body.length && !isPunct(body[end], ';')) end += 1;
    return body.slice(index + 1, end);
  };
  for (let index = 0; index < body.length; index += 1) {
    const node = body[index];
    if (!isId(node)) continue;
    const next = body[index + 1];
    if (node.value === 'get' && isId(next)) {
      const content = bodyAt(index + 2);
      if (content) methods.set(next.value, content);
    } else if (isGroup(next, '(')) {
      const content = bodyAt(index + 2);
      if (content) methods.set(node.value, content);
    }
  }
  return methods;
}

function parseClasses(tree: Node[]): DartClass[] {
  const classes: DartClass[] = [];
  for (let index = 0; index < tree.length; index += 1) {
    const name = tree[index + 1];
    if (!isId(tree[index], 'class') || !isId(name)) continue;
    let at = index + 2;
    let superclass = '';
    let stateFor = '';
    while (at < tree.length && !isGroup(tree[at], '{') && !isPunct(tree[at], ';')) {
      if (isId(tree[at], 'extends')) {
        const base = tree[at + 1];
        const argument = tree[at + 3];
        if (isId(base)) superclass = base.value;
        if (superclass.endsWith('State') && isPunct(tree[at + 2], '<') && isId(argument)) {
          stateFor = argument.value;
        }
      }
      at += 1;
    }
    const body = tree[at];
    if (isGroup(body, '{')) {
      classes.push({ name: name.value, superclass, stateFor, methods: parseMethods(body.children) });
    }
    index = at;
  }
  return classes;
}

// ---- 取参数与文字 ----

interface Args {
  named: Map<string, Node[]>;
  positional: Node[][];
}

function parseArgs(group: Group): Args {
  const parts: Node[][] = [[]];
  let angle = 0;
  for (const node of group.children) {
    if (isPunct(node, '<')) angle += 1;
    if (isPunct(node, '>') && angle > 0) angle -= 1;
    if (isPunct(node, ',') && angle === 0) parts.push([]);
    else parts[parts.length - 1].push(node);
  }
  const args: Args = { named: new Map(), positional: [] };
  for (const part of parts) {
    if (!part.length) continue;
    const head = part[0];
    if (isId(head) && isPunct(part[1], ':')) args.named.set(head.value, part.slice(2));
    else args.positional.push(part);
  }
  return args;
}

const allValues = (args: Args) => [...args.positional, ...args.named.values()];

/** 表达式对应的显示文字：有字符串用字符串，否则用变量名占位。 */
function labelOf(nodes: Node[] | undefined): string {
  if (!nodes) return '';
  const tokens = flatten(nodes);
  const text = tokens.find((token) => token.kind === 'str');
  if (text) return text.value.slice(0, 200);
  const names = tokens.filter((token) => token.kind === 'id' && token.value !== 'const');
  return names.length ? `{${names[names.length - 1].value}}` : '';
}

/** 表达式里 `Text(...)` 的内容；没有 Text 时退回 [labelOf]。 */
function textOf(nodes: Node[] | undefined): string {
  if (!nodes) return '';
  const find = (list: Node[]): string => {
    for (let index = 0; index < list.length; index += 1) {
      const node = list[index];
      const next = list[index + 1];
      if (isId(node, 'Text') && isGroup(next, '(')) return labelOf(parseArgs(next).positional[0]);
      if (node.kind === 'group') {
        const found = find(node.children);
        if (found) return found;
      }
    }
    return '';
  };
  return find(nodes) || (flatten(nodes).some((token) => token.kind === 'str') ? labelOf(nodes) : '');
}

/** 在任意深度找 `key: 值`。 */
function namedIn(nodes: Node[] | undefined, key: string): string {
  if (!nodes) return '';
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (isId(node, key) && isPunct(nodes[index + 1], ':')) {
      let end = index + 2;
      while (end < nodes.length && !isPunct(nodes[end], ',')) end += 1;
      return labelOf(nodes.slice(index + 2, end));
    }
    if (node.kind === 'group') {
      const found = namedIn(node.children, key);
      if (found) return found;
    }
  }
  return '';
}

const MATERIAL_ICONS: [RegExp, string][] = [
  [/home/, 'home'], [/person|account|face/, 'person'], [/settings|tune/, 'settings'],
  [/search/, 'search'], [/favorite|heart/, 'heart'], [/star|grade/, 'star'], [/cart|shop|store/, 'cart'],
  [/notif|bell|alarm/, 'bell'], [/chat|message|forum|comment/, 'chat'], [/camera/, 'camera'],
  [/image|photo|collections/, 'image'], [/calendar|event|date|schedule/, 'calendar'],
  [/location|place|map|pin/, 'location'], [/lock|security|key/, 'lock'], [/phone|call/, 'phone'],
  [/mail|email/, 'mail'], [/edit|create/, 'edit'], [/add|plus/, 'add'], [/info|help/, 'info'],
  [/money|wallet|payment|attach/, 'money'], [/book|menu_book|article/, 'book'],
  [/music|audio/, 'music'], [/video|movie|play/, 'video'], [/list|menu|order|receipt/, 'list'],
];

function iconOf(nodes: Node[] | undefined): string {
  if (!nodes) return '';
  const tokens = flatten(nodes);
  const at = tokens.findIndex((token) => token.kind === 'id' && /^(Icons|CupertinoIcons)$/.test(token.value));
  const name = at >= 0 ? tokens[at + 2]?.value : undefined;
  if (!name) return '';
  return MATERIAL_ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? 'star';
}

// ---- 组件识别 ----

interface Context {
  out: PageComponent[];
  title: string;
  classes: Map<string, DartClass>;
  screens: Set<string>;
  methods: Map<string, Node[]>;
  stack: Set<string>;
}

const NAV_CALLS = new Set([
  'pushNamed', 'pushReplacementNamed', 'pushNamedAndRemoveUntil', 'popAndPushNamed', 'go', 'push',
  'goNamed', 'pushReplacement', 'toNamed', 'offNamed', 'offAllNamed',
]);

/** 找点击回调要去哪：返回路由，或 `class:页面类名`。 */
function findTarget(nodes: Node[] | undefined, context: Context, depth = 0): string {
  if (!nodes) return '';
  const tokens = flatten(nodes);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind !== 'id') continue;
    if (NAV_CALLS.has(token.value)) {
      const route = tokens.slice(index + 1, index + 8).find((item) => item.kind === 'str' && item.value.startsWith('/'));
      if (route) return route.value;
    }
    if (context.screens.has(token.value) && tokens[index + 1]?.value === '(') return `class:${token.value}`;
    const method = context.methods.get(token.value);
    if (method && depth < 2 && token.value !== 'build') {
      const found = findTarget(method, context, depth + 1);
      if (found) return found;
    }
  }
  return '';
}

function add(context: Context, type: PageComponent['type'], values: Partial<PageComponent> = {}) {
  if (context.out.length < 60) context.out.push(newComponent(type, values));
}

const TAPPABLE_TYPES = new Set(['button', 'card', 'banner', 'list', 'grid']);

/** 包在 InkWell / GestureDetector 里的内容：把跳转挂到里面的组件上，纯文字图片则合成一张卡片。 */
function tappable(context: Context, start: number, target: string) {
  const added = context.out.slice(start);
  const actionable = added.filter((item) => TAPPABLE_TYPES.has(item.type));
  if (actionable.length) {
    for (const item of actionable) item.target ||= target;
    return;
  }
  const texts = added.filter((item) => item.type === 'text' || item.type === 'heading');
  if (texts.length) {
    context.out.length = start;
    add(context, 'card', { text: texts[0].text, subtitle: texts[1]?.text ?? '', icon: 'star', target });
  }
}

function call(name: string, group: Group, context: Context): void {
  const args = parseArgs(group);
  const named = (key: string) => args.named.get(key);
  const walkAll = () => allValues(args).forEach((value) => walk(value, context));
  const head = name.split('.')[0];

  switch (head) {
    case 'AppBar':
    case 'SliverAppBar':
    case 'CupertinoNavigationBar':
      context.title ||= textOf(named('title') ?? named('middle'));
      return;
    case 'Scaffold':
      // 按屏幕上的上下顺序走，和源码里参数顺序无关。
      for (const key of ['appBar', 'body', 'floatingActionButton', 'bottomNavigationBar']) {
        const value = named(key);
        if (value) walk(value, context);
      }
      return;
    case 'Text':
    case 'SelectableText': {
      const value = labelOf(args.positional[0]);
      if (!value) return;
      const style = flatten(named('style') ?? []);
      const big = style.some(
        (token, index) =>
          /^(headline|title|display)/.test(token.value) ||
          (token.value === 'fontSize' && Number(style[index + 2]?.value) >= 18)
      );
      add(context, big ? 'heading' : 'text', { text: value });
      return;
    }
    case 'TextField':
    case 'TextFormField':
    case 'CupertinoTextField': {
      const decoration = named('decoration');
      const label = namedIn(decoration, 'labelText');
      const hint = namedIn(decoration, 'hintText') || labelOf(named('placeholder'));
      const obscure = named('obscureText');
      const lines = Number(flatten(named('maxLines') ?? [])[0]?.value);
      const keyboard = flatten(named('keyboardType') ?? []).map((token) => token.value);
      add(context, 'input', {
        text: label || hint || '输入',
        subtitle: label ? hint : '',
        variant:
          obscure && flatten(obscure)[0]?.value !== 'false'
            ? 'password'
            : lines > 1
              ? 'multiline'
              : keyboard.includes('phone')
                ? 'phone'
                : 'text',
      });
      return;
    }
    case 'ElevatedButton':
    case 'FilledButton':
    case 'OutlinedButton':
    case 'TextButton':
    case 'CupertinoButton':
      add(context, 'button', {
        text: textOf(named('child') ?? named('label')) || '按钮',
        variant: head === 'OutlinedButton' ? 'outlined' : head === 'TextButton' ? 'text' : 'filled',
        target: findTarget(named('onPressed'), context),
      });
      return;
    case 'FloatingActionButton':
      add(context, 'button', {
        text: textOf(named('label')) || labelOf(named('tooltip')) || '添加',
        target: findTarget(named('onPressed'), context),
      });
      return;
    case 'IconButton':
    case 'PopupMenuButton':
      return;
    case 'Image':
    case 'CachedNetworkImage': {
      const url = labelOf(args.positional[0] ?? named('imageUrl'));
      add(context, 'image', { image_url: /^https?:\/\//.test(url) ? url : '', text: '' });
      return;
    }
    case 'ListTile':
    case 'CupertinoListTile':
      add(context, 'card', {
        text: textOf(named('title')),
        subtitle: textOf(named('subtitle')),
        icon: iconOf(named('leading')) || 'list',
        target: findTarget(named('onTap'), context),
      });
      return;
    case 'SwitchListTile':
    case 'CheckboxListTile':
      add(context, 'switch', { text: textOf(named('title')) || '开关', subtitle: textOf(named('subtitle')) });
      return;
    case 'Switch':
    case 'Checkbox':
    case 'CupertinoSwitch': {
      // 常见写法是一行文字加一个开关，合并成一个组件。
      const last = context.out[context.out.length - 1];
      const label = last?.type === 'text' ? context.out.pop()!.text : '开关';
      add(context, 'switch', { text: label, subtitle: '' });
      return;
    }
    case 'Chip':
    case 'ChoiceChip':
    case 'FilterChip':
    case 'ActionChip':
    case 'InputChip': {
      const label = textOf(named('label'));
      if (!label) return;
      const last = context.out[context.out.length - 1];
      if (last?.type === 'chips' && last.items.length < 30) last.items.push(label);
      else add(context, 'chips', { items: [label] });
      return;
    }
    case 'Divider':
      add(context, 'divider');
      return;
    case 'SizedBox':
      if (!named('child') && Number(flatten(named('height') ?? [])[0]?.value) >= 24) {
        if (context.out[context.out.length - 1]?.type !== 'spacer') add(context, 'spacer');
        return;
      }
      walkAll();
      return;
    case 'CircleAvatar':
      add(context, 'avatar', { text: '', subtitle: '' });
      return;
    case 'SearchBar':
      add(context, 'search', { subtitle: labelOf(named('hintText')) || '搜索' });
      return;
    case 'DropdownButtonFormField':
    case 'DropdownButton':
      add(context, 'input', { text: namedIn(named('decoration'), 'labelText') || '选择', variant: 'text' });
      return;
    case 'NavigationBar':
    case 'BottomNavigationBar':
    case 'CupertinoTabBar': {
      const items: string[] = [];
      const collect = (nodes: Node[]) => {
        nodes.forEach((node, index) => {
          const next = nodes[index + 1];
          if (isId(node) && /^(NavigationDestination|BottomNavigationBarItem)$/.test(node.value) && isGroup(next, '(')) {
            const entry = parseArgs(next);
            const label = labelOf(entry.named.get('label'));
            if (label) items.push(`${label}||${iconOf(entry.named.get('icon'))}`);
          } else if (node.kind === 'group') {
            collect(node.children);
          }
        });
      };
      allValues(args).forEach(collect);
      if (items.length >= 2) add(context, 'bottomnav', { items: items.slice(0, 5) });
      return;
    }
    case 'GridView':
    case 'SliverGrid': {
      const labels: string[] = [];
      const collect = (nodes: Node[]) => {
        nodes.forEach((node, index) => {
          const next = nodes[index + 1];
          if (isId(node, 'Text') && isGroup(next, '(')) {
            const label = labelOf(parseArgs(next).positional[0]);
            if (label && !labels.includes(label)) labels.push(label);
          } else if (node.kind === 'group') {
            collect(node.children);
          }
        });
      };
      allValues(args).forEach(collect);
      if (labels.length >= 2) {
        add(context, 'grid', {
          items: labels.slice(0, 30),
          icon: 'star',
          target: findTarget(group.children, context),
        });
      } else {
        walkAll();
      }
      return;
    }
    case 'InkWell':
    case 'GestureDetector': {
      const start = context.out.length;
      const child = named('child');
      if (child) walk(child, context);
      const target = findTarget(named('onTap'), context);
      if (target) tappable(context, start, target);
      return;
    }
    default:
      break;
  }

  // 动态列表：用第一项的样子造几行示例。
  const builder = named('itemBuilder');
  if (builder && /^(ListView|SliverList|AnimatedList)$/.test(head)) {
    const start = context.out.length;
    walk(builder, context);
    const added = context.out.splice(start);
    const card = added.find((item) => item.type === 'card');
    if (card) {
      add(context, 'list', {
        items: [1, 2, 3].map((n) => `${card.text} ${n}|${card.subtitle}`),
        icon: card.icon,
        target: card.target,
      });
    } else {
      context.out.push(...added);
    }
    return;
  }

  // 同一个类里的方法，或项目里自定义的组件。
  const method = context.methods.get(name);
  const widget = context.classes.get(name);
  if (method || (widget && !context.screens.has(name))) {
    if (context.stack.has(name) || context.stack.size >= 4) return;
    const body = method ?? widget?.methods.get('build');
    if (!body) return;
    const strings = [
      ...args.positional,
      ...['title', 'label', 'text', 'name', 'subtitle'].flatMap((key) => {
        const value = named(key);
        return value ? [value] : [];
      }),
    ]
      .filter((value) => value.length === 1 && value[0].kind === 'str')
      .map((value) => (value[0] as Token).value);
    // 「标题作为参数传进来」的小组件：内部只能看到变量名，直接合成卡片。
    const looksTappable = flatten(body).some((token) => /^(ListTile|Card|InkWell|GestureDetector)$/.test(token.value));
    if (strings.length && looksTappable) {
      add(context, 'card', {
        text: strings[0],
        subtitle: strings[1] ?? '',
        icon: iconOf(group.children) || 'star',
        target: findTarget(group.children, context),
      });
      return;
    }
    const outer = context.methods;
    if (!method && widget) context.methods = widget.methods;
    context.stack.add(name);
    walk(body, context);
    context.stack.delete(name);
    context.methods = outer;
    return;
  }
  if (context.screens.has(name)) return;
  walkAll();
}

function walk(nodes: Node[], context: Context): void {
  let index = 0;
  while (index < nodes.length) {
    const node = nodes[index];
    if (node.kind === 'group') {
      walk(node.children, context);
      index += 1;
      continue;
    }
    if (node.kind !== 'id') {
      index += 1;
      continue;
    }
    // 读出 `A.b` 形式的名字，跳过泛型参数。
    let name = node.value;
    let at = index + 1;
    while (isPunct(nodes[at], '.') && isId(nodes[at + 1])) {
      name += `.${(nodes[at + 1] as Token).value}`;
      at += 2;
    }
    if (isPunct(nodes[at], '<')) {
      let depth = 0;
      let end = at;
      while (end < nodes.length && end < at + 24) {
        if (isPunct(nodes[end], '<')) depth += 1;
        if (isPunct(nodes[end], '>')) depth -= 1;
        end += 1;
        if (depth === 0) break;
      }
      // 配不上说明是小于号，不是泛型。
      if (depth === 0) at = end;
    }
    const next = nodes[at];
    if (isGroup(next, '(')) {
      call(name, next, context);
      index = at + 1;
    } else {
      index = at;
    }
  }
}

// ---- 路由、主题、页面 ----

const NAMED_COLORS: Record<string, string> = {
  red: '#F44336', pink: '#E91E63', purple: '#9C27B0', deepPurple: '#673AB7', indigo: '#3F51B5',
  blue: '#2196F3', lightBlue: '#03A9F4', cyan: '#00BCD4', teal: '#009688', green: '#4CAF50',
  lightGreen: '#8BC34A', lime: '#CDDC39', yellow: '#FFEB3B', amber: '#FFC107', orange: '#FF9800',
  deepOrange: '#FF5722', brown: '#795548', blueGrey: '#607D8B',
};

interface AppInfo {
  /** 页面类名 → 源码里的路由。 */
  routes: Map<string, string>;
  home: string;
  initialRoute: string;
  themeColor: string;
}

function scanApp(tokens: Token[], screens: Set<string>, info: AppInfo) {
  const screenAfter = (from: number, limit: number) => {
    for (let index = from; index < Math.min(tokens.length, from + limit); index += 1) {
      const token = tokens[index];
      if (token.value === 'path' && tokens[index + 1]?.value === ':') return '';
      if (token.kind === 'id' && screens.has(token.value)) return token.value;
    }
    return '';
  };
  tokens.forEach((token, index) => {
    const next = tokens[index + 1];
    if (token.kind === 'str' && token.value.startsWith('/') && next?.value === ':') {
      const screen = screenAfter(index + 2, 14);
      if (screen) info.routes.set(screen, token.value);
    }
    if (next?.value !== ':') return;
    const value = tokens[index + 2];
    if ((token.value === 'path' || token.value === 'name') && value?.kind === 'str' && value.value.startsWith('/')) {
      const screen = screenAfter(index + 3, 50);
      if (screen && !info.routes.has(screen)) info.routes.set(screen, value.value);
    }
    if (token.value === 'home') info.home ||= screenAfter(index + 2, 6);
    if (token.value === 'initialRoute' && value?.kind === 'str') info.initialRoute ||= value.value;
    if (/^(colorSchemeSeed|seedColor|primarySwatch|primaryColor)$/.test(token.value) && !info.themeColor) {
      const span = tokens.slice(index + 2, index + 10);
      const hex = span.find((item) => item.kind === 'num' && /^0x[\dA-Fa-f]{8}$/.test(item.value));
      const colors = span.findIndex((item) => item.value === 'Colors');
      if (hex) info.themeColor = `#${hex.value.slice(4).toUpperCase()}`;
      else if (colors >= 0) info.themeColor = NAMED_COLORS[span[colors + 2]?.value] ?? '';
    }
  });
}

function cleanRoute(value: string): string {
  let body = value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!body) body = 'home';
  if (!/^[a-z]/.test(body)) body = `p-${body}`;
  return `/${body.slice(0, 36).replace(/-+$/g, '')}`;
}

const className = (name: string) => name.replace(/(Screen|Page|View)$/, '') || name;

export interface ImportResult {
  pages: NewPage[];
  themeColor: string;
  warnings: string[];
}

export function importFlutter(files: { path: string; content: string }[]): ImportResult {
  const parsed = files.map((file) => ({ path: file.path, tree: buildTree(tokenize(file.content)) }));
  const classes = new Map<string, DartClass>();
  const states = new Map<string, DartClass>();
  for (const file of parsed) {
    for (const item of parseClasses(file.tree)) {
      if (item.stateFor) states.set(item.stateFor, item);
      else if (WIDGET_BASES.includes(item.superclass)) classes.set(item.name, item);
    }
  }
  // StatefulWidget 的界面写在对应的 State 类里。
  for (const [name, state] of states) {
    const widget = classes.get(name);
    if (widget) widget.methods = new Map([...widget.methods, ...state.methods]);
  }

  const screens = new Set<string>();
  for (const item of classes.values()) {
    const build = item.methods.get('build');
    if (item.name.startsWith('_') || !build) continue;
    const named = /(Screen|Page|View)$/.test(item.name);
    if (named || flatten(build).some((token) => token.value === 'Scaffold')) screens.add(item.name);
  }

  const info: AppInfo = { routes: new Map(), home: '', initialRoute: '', themeColor: '' };
  for (const file of parsed) scanApp(flatten(file.tree), screens, info);
  if (!info.home && info.initialRoute) {
    info.home = [...info.routes].find(([, route]) => route === info.initialRoute)?.[0] ?? '';
  }
  info.home ||= [...screens].find((name) => /Home/.test(name)) ?? '';

  const warnings: string[] = [];
  const ordered = [...screens].sort((a, b) => Number(b === info.home) - Number(a === info.home) || a.localeCompare(b));
  if (ordered.length > 40) warnings.push(`页面超过 40 个，只导入前 40 个（共 ${ordered.length} 个）`);

  const used = new Set<string>();
  const routeByClass = new Map<string, string>();
  const routeBySource = new Map<string, string>();
  for (const name of ordered.slice(0, 40)) {
    const source = info.routes.get(name);
    const base = cleanRoute(source && source !== '/' ? source : className(name));
    let route = base;
    for (let n = 2; used.has(route); n += 1) route = `${base}-${n}`;
    used.add(route);
    routeByClass.set(name, route);
    if (source) routeBySource.set(source, route);
  }
  const homeRoute = routeByClass.get(info.home);
  if (homeRoute && !routeBySource.has('/')) routeBySource.set('/', homeRoute);

  const pages = ordered.slice(0, 40).map((name) => {
    const item = classes.get(name)!;
    const context: Context = {
      out: [],
      title: '',
      classes,
      screens,
      methods: item.methods,
      stack: new Set(),
    };
    walk(item.methods.get('build') ?? [], context);
    if (!context.out.length) warnings.push(`${name}：没有识别出组件`);
    const title = context.title && !context.title.startsWith('{') ? context.title : '';
    return {
      name: (title || className(name).replace(/([a-z])([A-Z])/g, '$1 $2')).slice(0, 120),
      route: routeByClass.get(name)!,
      schema: { components: context.out },
    };
  });

  // 把源码里的跳转目标换成导入后的路由。
  let unresolved = 0;
  for (const page of pages) {
    for (const component of page.schema.components) {
      component.items = component.items.map((entry) => entry.slice(0, 200));
      component.text = component.text.slice(0, 500);
      component.subtitle = component.subtitle.slice(0, 500);
      if (component.target) {
        const resolved = component.target.startsWith('class:')
          ? routeByClass.get(component.target.slice(6))
          : routeBySource.get(component.target);
        if (!resolved) unresolved += 1;
        component.target = resolved ?? '';
      }
      if (component.type === 'bottomnav') {
        component.items = component.items.map((entry) => {
          const [label, , icon] = entry.split('|');
          const match = pages.find((other) => other.name === label || other.name.includes(label));
          return `${label}|${match?.route ?? ''}|${icon}`;
        });
      }
    }
  }
  if (unresolved) warnings.push(`${unresolved} 处跳转没能对应到页面`);
  if (!pages.length) warnings.push('没有找到页面类（名字以 Screen / Page / View 结尾，或 build 里用了 Scaffold）');

  return { pages: layoutPages(pages), themeColor: info.themeColor, warnings };
}
