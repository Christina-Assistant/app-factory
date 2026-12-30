import { useEffect, useRef, useState } from 'react';
import { LayoutGrid, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { api } from '../api';
import { autoLayout, hasPath } from '../builder/graph';
import { uid } from '../builder/schema';
import { STEP_STATUS_LABELS } from '../constants';
import type { FlowGraph, WorkflowDetail } from '../types';
import FlowCanvas from './FlowCanvas';
import { useToast } from './Toast';

interface Props {
  workflow: WorkflowDetail;
  selectedStepId: string;
  onSelect: (stepId: string) => void;
  onSaved: (workflow: WorkflowDetail) => void;
}

export default function WorkflowGraphPanel({ workflow, selectedStepId, onSelect, onSaved }: Props) {
  const toast = useToast();
  const [graph, setGraph] = useState<FlowGraph | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState('');
  const [reloads, setReloads] = useState(0);
  const loadedKey = useRef('');

  // 步骤集合变了（例如应用了 AI 方案）才重新取图，改状态和产出不打断正在编辑的布局。
  const stepKey = `${workflow.id}:${reloads}:${workflow.steps.map((step) => step.id).sort().join(',')}`;

  useEffect(() => {
    if (loadedKey.current === stepKey) return;
    let active = true;
    api.workflows
      .graph(workflow.id)
      .then((next) => {
        if (!active) return;
        loadedKey.current = stepKey;
        setGraph(next);
        setDirty(false);
      })
      .catch((error: Error) => toast(error.message, 'error'));
    return () => {
      active = false;
    };
  }, [stepKey, workflow.id, toast]);

  if (!graph) return <div className="loading-block">加载流程图…</div>;

  const change = (next: FlowGraph) => {
    setGraph(next);
    setDirty(true);
  };

  const steps = new Map(workflow.steps.map((step) => [step.id, step]));
  const current = selected || selectedStepId;
  const node = graph.nodes.find((item) => item.id === current);

  const nodes = graph.nodes.map((item) => {
    const step = steps.get(item.id);
    const waiting = graph.edges.some(
      (edge) => edge.to === item.id && steps.get(edge.from)?.status !== 'done'
    );
    const status = (step?.status ?? 'pending') as 'pending' | 'running' | 'done' | 'blocked';
    return {
      id: item.id,
      x: item.x,
      y: item.y,
      title: item.name,
      subtitle: step ? step.output || step.notes || '尚未记录产出' : '新节点，保存后可编辑详情',
      tone: status,
      badge: status === 'pending' && !waiting ? '可开始' : STEP_STATUS_LABELS[status],
    };
  });

  const connect = (from: string, to: string) => {
    if (graph.edges.some((edge) => edge.from === from && edge.to === to)) return;
    if (hasPath(graph.edges, to, from)) {
      toast('这样连会形成环路', 'error');
      return;
    }
    change({ ...graph, edges: [...graph.edges, { from, to }] });
  };

  const addNode = () => {
    const id = `new-${uid()}`;
    const bottom = Math.max(-110, ...graph.nodes.map((item) => item.y));
    change({ ...graph, nodes: [...graph.nodes, { id, name: '新步骤', x: 40, y: bottom + 130 }] });
    setSelected(id);
  };

  const removeNode = () => {
    if (!node) return;
    if (steps.has(node.id) && !window.confirm(`删除步骤「${node.name}」？保存后它的产出和备注会一起删除。`)) {
      return;
    }
    change({
      nodes: graph.nodes.filter((item) => item.id !== node.id),
      edges: graph.edges.filter((edge) => edge.from !== node.id && edge.to !== node.id),
    });
    setSelected('');
  };

  const arrange = () => {
    const positions = autoLayout(graph.nodes.map((item) => item.id), graph.edges);
    change({
      ...graph,
      nodes: graph.nodes.map((item) => ({ ...item, ...positions.get(item.id) })),
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const result = await api.workflows.saveGraph(workflow.id, graph);
      // 记下保存后的步骤集合，避免紧接着又拉一次。
      loadedKey.current = `${result.workflow.id}:${reloads}:${result.workflow.steps
        .map((step) => step.id)
        .sort()
        .join(',')}`;
      setGraph(result.graph);
      setDirty(false);
      setSelected('');
      onSaved(result.workflow);
      toast('流程已保存');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="panel flow-panel">
      <div className="flow-bar">
        <button className="btn small" onClick={addNode} disabled={graph.nodes.length >= 40}>
          <Plus size={13} />
          添加节点
        </button>
        {node ? (
          <>
            <input
              aria-label="节点名称"
              value={node.name}
              maxLength={120}
              onChange={(event) =>
                change({
                  ...graph,
                  nodes: graph.nodes.map((item) =>
                    item.id === node.id ? { ...item, name: event.target.value } : item
                  ),
                })
              }
            />
            <button className="btn small" onClick={removeNode} disabled={graph.nodes.length <= 1}>
              <Trash2 size={13} />
              删除节点
            </button>
          </>
        ) : null}
        <button className="btn small" onClick={arrange}>
          <LayoutGrid size={13} />
          自动排列
        </button>
        <span className="flow-spacer" />
        {dirty ? (
          <button className="btn small" onClick={() => setReloads((value) => value + 1)} disabled={saving}>
            <RotateCcw size={13} />
            放弃改动
          </button>
        ) : null}
        <button className="btn primary small" onClick={() => void save()} disabled={!dirty || saving}>
          <Save size={13} />
          {saving ? '保存中…' : dirty ? '保存流程' : '已保存'}
        </button>
      </div>
      <FlowCanvas
        nodes={nodes}
        edges={graph.edges}
        selectedId={current}
        onSelect={(id) => {
          setSelected(id);
          if (steps.has(id)) onSelect(id);
        }}
        onMove={(id, x, y) =>
          change({ ...graph, nodes: graph.nodes.map((item) => (item.id === id ? { ...item, x, y } : item)) })
        }
        onConnect={connect}
        onDeleteEdge={(from, to) =>
          change({ ...graph, edges: graph.edges.filter((edge) => edge.from !== from || edge.to !== to) })
        }
      />
    </div>
  );
}
