export interface Edge {
  from: string;
  to: string;
}

/** 沿连线能否从 `from` 走到 `to`。用于在连线前挡掉环。 */
export function hasPath(edges: Edge[], from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const node = stack.pop() as string;
    if (node === to) return true;
    if (seen.has(node)) continue;
    seen.add(node);
    for (const edge of edges) if (edge.from === node) stack.push(edge.to);
  }
  return false;
}

export const COLUMN_WIDTH = 260;
export const ROW_HEIGHT = 130;

/**
 * 分层布局：从没有入边的节点开始广度优先，层数决定列，同层依次往下排。
 * 图里有环（页面互相跳转很常见）也能排，每个节点只放一次。
 */
export function autoLayout(ids: string[], edges: Edge[]): Map<string, { x: number; y: number }> {
  const depth = new Map<string, number>();
  const hasIncoming = new Set(edges.filter((e) => e.from !== e.to).map((e) => e.to));
  const roots = ids.filter((id) => !hasIncoming.has(id));
  const queue: string[] = roots.length ? [...roots] : ids.slice(0, 1);
  queue.forEach((id) => depth.set(id, 0));

  const walk = () => {
    while (queue.length) {
      const id = queue.shift() as string;
      for (const edge of edges) {
        if (edge.from !== id || depth.has(edge.to)) continue;
        depth.set(edge.to, (depth.get(id) ?? 0) + 1);
        queue.push(edge.to);
      }
    }
  };
  walk();
  // 只在环里、从起点走不到的部分。
  for (const id of ids) {
    if (depth.has(id)) continue;
    depth.set(id, 0);
    queue.push(id);
    walk();
  }

  const used = new Map<number, number>();
  const positions = new Map<string, { x: number; y: number }>();
  for (const id of ids) {
    const column = depth.get(id) ?? 0;
    const row = used.get(column) ?? 0;
    used.set(column, row + 1);
    positions.set(id, { x: 40 + column * COLUMN_WIDTH, y: 40 + row * ROW_HEIGHT });
  }
  return positions;
}
