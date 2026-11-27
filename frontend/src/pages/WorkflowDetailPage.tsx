import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, GitBranch, Trash2 } from 'lucide-react';
import { api } from '../api';
import {
  STEP_STATUSES,
  STEP_STATUS_LABELS,
  WORKFLOW_STATUSES,
  WORKFLOW_STATUS_LABELS,
  formatDateTime,
} from '../constants';
import type { WorkflowDetail, WorkflowStep } from '../types';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import StatusPill from '../components/StatusPill';
import { useToast } from '../components/Toast';

interface StepEditorProps {
  workflowId: string;
  step: WorkflowStep;
  onSaved: (workflow: WorkflowDetail) => void;
}

function StepEditor({ workflowId, step, onSaved }: StepEditorProps) {
  const toast = useToast();
  const [status, setStatus] = useState(step.status);
  const [output, setOutput] = useState(step.output);
  const [notes, setNotes] = useState(step.notes);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatus(step.status);
    setOutput(step.output);
    setNotes(step.notes);
  }, [step.id, step.status, step.output, step.notes]);

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api.workflows.updateStep(workflowId, step.id, {
        status,
        output,
        notes,
      });
      onSaved(updated);
      toast('步骤已保存');
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className={`step-card s-border-${status}`}>
      <div className="step-head">
        <span className="step-number">{String(step.position).padStart(2, '0')}</span>
        <div className="step-title">
          <h3>{step.name}</h3>
          <small>更新于 {formatDateTime(step.updated_at)}</small>
        </div>
        <StatusPill status={status} kind="step" />
        <select
          className="step-status-select"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label={`${step.name}状态`}
        >
          {STEP_STATUSES.map((value) => (
            <option key={value} value={value}>
              {STEP_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
      </div>

      <div className="step-body">
        <div className="field">
          <label htmlFor={`output-${step.id}`}>产出物 / 结论</label>
          <textarea
            id={`output-${step.id}`}
            rows={3}
            value={output}
            onChange={(event) => setOutput(event.target.value)}
            placeholder="这一步产出了什么？链接、文件、决定、结论…"
          />
        </div>
        <div className="field">
          <label htmlFor={`notes-${step.id}`}>备注 / 下一步</label>
          <textarea
            id={`notes-${step.id}`}
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="卡点、待确认事项、负责人…"
          />
        </div>
      </div>

      <div className="step-actions">
        <button className="btn primary small" onClick={save} disabled={saving}>
          {saving ? '保存中…' : (
            <>
              <Check size={14} />
              保存这一步
            </>
          )}
        </button>
      </div>
    </article>
  );
}

export default function WorkflowDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const [workflow, setWorkflow] = useState<WorkflowDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      setWorkflow(await api.workflows.get(id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const progress = useMemo(() => {
    if (!workflow?.steps.length) return 0;
    const done = workflow.steps.filter((step) => step.status === 'done').length;
    return Math.round((done / workflow.steps.length) * 100);
  }, [workflow]);

  const changeStatus = async (status: string) => {
    if (!workflow) return;
    setUpdatingStatus(true);
    try {
      const updated = await api.workflows.update(workflow.id, { status });
      setWorkflow(updated);
      toast('工作流状态已更新');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const removeWorkflow = async () => {
    if (!workflow) return;
    if (!window.confirm(`删除「${workflow.name}」？`)) return;
    try {
      await api.workflows.remove(workflow.id);
      toast('工作流已删除');
      navigate('/workflows');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (loading) {
    return <div className="loading-block">加载工作流…</div>;
  }

  if (!workflow) {
    return (
      <div className="panel">
        <EmptyState
          icon={GitBranch}
          title="工作流不存在"
          description={error || '它可能已经被删除了。'}
          action={
            <Link className="btn" to="/workflows">
              返回工作流
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <Link className="back-link" to="/workflows">
        <ArrowLeft size={14} />
        返回工作流
      </Link>

      <PageHeader
        eyebrow="工作流详情"
        title={workflow.name}
        subtitle={
          <>
            项目：
            <Link className="inline-link" to={`/projects/${workflow.project_id}`}>
              {workflow.project_name}
            </Link>
          </>
        }
        actions={
          <button className="btn danger" onClick={removeWorkflow}>
            <Trash2 size={14} />
            删除
          </button>
        }
      />

      <div className="workflow-overview panel">
        <div className="workflow-overview-top">
          <div>
            <span className="eyebrow">STATUS</span>
            <div className="status-control">
              <StatusPill status={workflow.status} kind="workflow" />
              <select
                value={workflow.status}
                onChange={(event) => changeStatus(event.target.value)}
                disabled={updatingStatus}
              >
                {WORKFLOW_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {WORKFLOW_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="progress-side">
            <span>
              {workflow.steps.filter((step) => step.status === 'done').length} /{' '}
              {workflow.steps.length} 步完成
            </span>
            <strong>{progress}%</strong>
          </div>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="workflow-overview-meta">
          <span>创建 {formatDateTime(workflow.created_at)}</span>
          <span>更新 {formatDateTime(workflow.updated_at)}</span>
        </div>
      </div>

      <div className="steps-head">
        <h2>流水线步骤</h2>
        <p>每一步都记录产出物，状态会自动汇总到工作流。</p>
      </div>

      <div className="steps-list">
        {workflow.steps.map((step) => (
          <StepEditor
            key={step.id}
            workflowId={workflow.id}
            step={step}
            onSaved={setWorkflow}
          />
        ))}
      </div>
    </div>
  );
}
