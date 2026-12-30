import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Minus, Plus, X } from 'lucide-react';

export interface FlowNode {
  id: string;
  x: number;
  y: number;
  title: string;
  subtitle?: string;
  tone?: 'pending' | 'running' | 'done' | 'blocked';
  badge?: string;
}

export interface FlowEdge {
  from: string;
  to: string;
}

interface Props {
  nodes: FlowNode[];
  edges: FlowEdge[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  onConnect: (from: string, to: string) => void;
  onDeleteEdge: (from: string, to: string) => void;
}

const WIDTH = 200;
const HEIGHT = 76;

type Drag =
  | { kind: 'node'; id: string; startX: number; startY: number; x: number; y: number; moved: boolean }
  | { kind: 'link'; from: string; x: number; y: number };

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const bend = Math.max(40, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
}

/** 可拖拽的流程图：拖节点移动，从节点右侧圆点拖到另一个节点上连线，点连线可删除。 */
export default function FlowCanvas({
  nodes,
  edges,
  selectedId,
  onSelect,
  onMove,
  onConnect,
  onDeleteEdge,
}: Props) {
  const surface = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [edge, setEdge] = useState<FlowEdge | null>(null);

  const toCanvas = (clientX: number, clientY: number) => {
    const rect = surface.current!.getBoundingClientRect();
    return { x: (clientX - rect.left) / zoom, y: (clientY - rect.top) / zoom };
  };

  // 拖动期间监听 window，指针移出画布也不丢。
  useEffect(() => {
    if (!drag) return;
    const move = (event: PointerEvent) => {
      const point = toCanvas(event.clientX, event.clientY);
      if (drag.kind === 'link') {
        setDrag({ ...drag, x: point.x, y: point.y });
        return;
      }
      const node = nodes.find((item) => item.id === drag.id);
      if (!node) return;
      const x = Math.max(0, Math.round(node.x + point.x - drag.startX));
      const y = Math.max(0, Math.round(node.y + point.y - drag.startY));
      const moved = drag.moved || Math.abs(x - node.x) + Math.abs(y - node.y) > 4;
      setDrag({ ...drag, x, y, moved });
    };
    const up = (event: PointerEvent) => {
      if (drag.kind === 'link') {
        const target = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest('[data-node-id]')
          ?.getAttribute('data-node-id');
        if (target && target !== drag.from) onConnect(drag.from, target);
      } else if (drag.moved) {
        onMove(drag.id, drag.x, drag.y);
      } else {
        onSelect(drag.id);
      }
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  });

  const positionOf = (node: FlowNode) =>
    drag?.kind === 'node' && drag.id === node.id && drag.moved
      ? { x: drag.x, y: drag.y }
      : { x: node.x, y: node.y };

  const startNode = (event: ReactPointerEvent, node: FlowNode) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const point = toCanvas(event.clientX, event.clientY);
    setEdge(null);
    setDrag({
      kind: 'node',
      id: node.id,
      startX: point.x,
      startY: point.y,
      x: node.x,
      y: node.y,
      moved: false,
    });
  };

  const startLink = (event: ReactPointerEvent, node: FlowNode) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const point = toCanvas(event.clientX, event.clientY);
    setEdge(null);
    setDrag({ kind: 'link', from: node.id, x: point.x, y: point.y });
  };

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const width = Math.max(900, ...nodes.map((node) => positionOf(node).x + WIDTH + 200));
  const height = Math.max(460, ...nodes.map((node) => positionOf(node).y + HEIGHT + 160));

  const anchors = (item: FlowEdge) => {
    const from = byId.get(item.from);
    const to = byId.get(item.to);
    if (!from || !to) return null;
    const a = positionOf(from);
    const b = positionOf(to);
    return { x1: a.x + WIDTH, y1: a.y + HEIGHT / 2, x2: b.x, y2: b.y + HEIGHT / 2 };
  };

  const selectedEdge =
    edge && edges.some((item) => item.from === edge.from && item.to === edge.to)
      ? anchors(edge)
      : null;

  return (
    <div className="flow">
      <div className="flow-tools">
        <button
          type="button"
          className="icon-btn"
          aria-label="缩小"
          onClick={() => setZoom((value) => Math.max(0.5, value - 0.1))}
        >
          <Minus size={14} />
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="icon-btn"
          aria-label="放大"
          onClick={() => setZoom((value) => Math.min(1.5, value + 0.1))}
        >
          <Plus size={14} />
        </button>
        <em>拖节点移动 · 从右侧圆点拖到另一节点连线 · 点连线可删除</em>
      </div>
      <div className="flow-scroll">
        <div style={{ width: width * zoom, height: height * zoom }}>
          <div
            ref={surface}
            className="flow-surface"
            style={{ width, height, transform: `scale(${zoom})` }}
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) setEdge(null);
            }}
          >
            <svg className="flow-lines" width={width} height={height}>
              <defs>
                <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0 0 L10 5 L0 10 z" />
                </marker>
              </defs>
              {edges.map((item) => {
                const points = anchors(item);
                if (!points) return null;
                const path = curve(points.x1, points.y1, points.x2, points.y2);
                const active = edge?.from === item.from && edge.to === item.to;
                return (
                  <g key={`${item.from}>${item.to}`} className={active ? 'flow-edge active' : 'flow-edge'}>
                    <path d={path} className="flow-edge-hit" onClick={() => setEdge(item)} />
                    <path d={path} className="flow-edge-line" markerEnd="url(#flow-arrow)" />
                  </g>
                );
              })}
              {drag?.kind === 'link' && byId.get(drag.from) ? (
                <path
                  className="flow-edge-draft"
                  d={curve(
                    positionOf(byId.get(drag.from)!).x + WIDTH,
                    positionOf(byId.get(drag.from)!).y + HEIGHT / 2,
                    drag.x,
                    drag.y
                  )}
                />
              ) : null}
            </svg>

            {nodes.map((node) => {
              const position = positionOf(node);
              return (
                <div
                  key={node.id}
                  data-node-id={node.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selectedId === node.id}
                  className={`flow-node tone-${node.tone ?? 'pending'}${selectedId === node.id ? ' selected' : ''}`}
                  style={{ left: position.x, top: position.y, width: WIDTH, height: HEIGHT }}
                  onPointerDown={(event) => startNode(event, node)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') onSelect(node.id);
                  }}
                >
                  <strong>{node.title}</strong>
                  <span>{node.subtitle}</span>
                  {node.badge ? <b>{node.badge}</b> : null}
                  <i
                    className="flow-port"
                    title="拖到另一个节点上连线"
                    onPointerDown={(event) => startLink(event, node)}
                  />
                </div>
              );
            })}

            {edge && selectedEdge ? (
              <button
                type="button"
                className="flow-edge-delete"
                aria-label="删除连线"
                style={{
                  left: (selectedEdge.x1 + selectedEdge.x2) / 2,
                  top: (selectedEdge.y1 + selectedEdge.y2) / 2,
                }}
                onClick={() => {
                  onDeleteEdge(edge.from, edge.to);
                  setEdge(null);
                }}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
