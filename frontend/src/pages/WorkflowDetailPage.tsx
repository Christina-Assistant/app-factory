import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, GitBranch, Trash2 } from 'lucide-react';
import { api } from '../api';
import {
  STEP_STATUSES,
  STEP_STATUS_LABELS,
  WORKFLOW_STATUSES,
  WORKFLOW_STATUS_LABELS,
  formatDateTime,
} from '../constants';
import type {
  NextStepAdvice,
  StepReview,
  WorkflowAiPlan,
  WorkflowDetail,
  WorkflowStep,
} from '../types';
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
  const [acceptanceCriteria, setAcceptanceCriteria] = useState(step.acceptance_criteria);
  const [notes, setNotes] = useState(step.notes);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatus(step.status);
    setOutput(step.output);
    setAcceptanceCriteria(step.acceptance_criteria);
    setNotes(step.notes);
  }, [step.id, step.status, step.output, step.acceptance_criteria, step.notes]);

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api.workflows.updateStep(workflowId, step.id, {
        status,
        output,
        acceptance_criteria: acceptanceCriteria,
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
          <label htmlFor={`output-${step.id}`}>预期产出 / 实际结论</label>
          <textarea
            id={`output-${step.id}`}
            rows={3}
            value={output}
            onChange={(event) => setOutput(event.target.value)}
            placeholder="预计交付什么？完成后可更新为实际结果…"
          />
        </div>
        <div className="field">
          <label htmlFor={`criteria-${step.id}`}>验收标准</label>
          <textarea
            id={`criteria-${step.id}`}
            rows={3}
            value={acceptanceCriteria}
            onChange={(event) => setAcceptanceCriteria(event.target.value)}
            placeholder="用可检查的条件说明何时算完成…"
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
  const [selectedStepId, setSelectedStepId] = useState('');
  const [aiBusy, setAiBusy] = useState('');
  const [aiPlan, setAiPlan] = useState<WorkflowAiPlan | null>(null);
  const [aiAdvice, setAiAdvice] = useState<NextStepAdvice | null>(null);
  const [aiReview, setAiReview] = useState<StepReview | null>(null);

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

  useEffect(() => {
    if (!workflow) return;
    setSelectedStepId((current) => {
      if (workflow.steps.some((step) => step.id === current)) return current;
      return (
        workflow.steps.find((step) => step.status === 'running')?.id ??
        workflow.steps.find((step) => step.status === 'pending')?.id ??
        workflow.steps[0]?.id ??
        ''
      );
    });
  }, [workflow]);

  const progress = useMemo(() => {
    if (!workflow?.steps.length) return 0;
    const done = workflow.steps.filter((step) => step.status === 'done').length;
    return Math.round((done / workflow.steps.length) * 100);
  }, [workflow]);
  const selectedStep = workflow?.steps.find((step) => step.id === selectedStepId);

  const generateAiPlan = async () => {
    if (!workflow) return;
    setAiBusy('generate');
    setAiPlan(null);
    setAiAdvice(null);
    setAiReview(null);
    try {
      setAiPlan(await api.workflows.aiGenerate(workflow.id));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setAiBusy('');
    }
  };

  const requestNextStep = async () => {
    if (!workflow) return;
    setAiBusy('next');
    setAiPlan(null);
    setAiAdvice(null);
    setAiReview(null);
    try {
      setAiAdvice(await api.workflows.aiNextStep(workflow.id));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setAiBusy('');
    }
  };

  const reviewSelectedStep = async () => {
    if (!workflow || !selectedStep) return;
    setAiBusy('review');
    setAiPlan(null);
    setAiAdvice(null);
    setAiReview(null);
    try {
      setAiReview(await api.workflows.aiReviewStep(workflow.id, selectedStep.id));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setAiBusy('');
    }
  };

  const applyAiPlan = async () => {
    if (!workflow || !aiPlan) return;
    if (
      !window.confirm(
        '应用方案会替换当前全部步骤，并清除现有步骤状态、产出和备注。确定继续吗？'
      )
    ) {
      return;
    }
    setAiBusy('apply');
    try {
      setWorkflow(await api.workflows.replaceSteps(workflow.id, aiPlan.steps));
      setAiPlan(null);
      toast('AI 工作流方案已应用');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setAiBusy('');
    }
  };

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

      <section className="workflow-ai panel" aria-labelledby="workflow-ai-title">
        <div className="workflow-ai-header">
          <div>
            <h2 id="workflow-ai-title">AI 工作流助手</h2>
            <p>结合项目说明、步骤状态和已有产出生成建议；方案需经你确认后才会保存。</p>
          </div>
          <div className="workflow-ai-actions">
            <button className="btn small" onClick={generateAiPlan} disabled={Boolean(aiBusy)}>
              {aiBusy === 'generate' ? '生成中…' : '生成流程方案'}
            </button>
            <button className="btn small" onClick={requestNextStep} disabled={Boolean(aiBusy)}>
              {aiBusy === 'next' ? '分析中…' : '建议下一步'}
            </button>
            <button
              className="btn small"
              onClick={reviewSelectedStep}
              disabled={Boolean(aiBusy) || !selectedStep}
            >
              {aiBusy === 'review' ? '检查中…' : '检查当前步骤'}
            </button>
          </div>
        </div>

        {aiBusy === 'apply' ? (
          <p className="workflow-ai-progress" aria-live="polite">正在应用方案…</p>
        ) : null}

        {aiPlan ? (
          <div className="workflow-ai-result">
            <div className="workflow-ai-result-heading">
              <h3>流程方案预览</h3>
              <p>{aiPlan.summary}</p>
            </div>
            <ol className="workflow-ai-plan">
              {aiPlan.steps.map((step, index) => (
                <li key={`${index}-${step.name}`}>
                  <strong>{step.name}</strong>
                  <p><b>预期产出：</b>{step.deliverables}</p>
                  <p><b>验收标准：</b>{step.acceptance_criteria}</p>
                </li>
              ))}
            </ol>
            <div className="workflow-ai-plan-footer">
              <span>应用将替换当前 {workflow.steps.length} 个步骤及其记录。</span>
              <div>
                <button className="btn small" onClick={() => setAiPlan(null)} disabled={Boolean(aiBusy)}>
                  放弃草案
                </button>
                <button className="btn primary small" onClick={applyAiPlan} disabled={Boolean(aiBusy)}>
                  {aiBusy === 'apply' ? '应用中…' : '替换并保存'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {aiAdvice ? (
          <div className="workflow-ai-result">
            <h3>下一步建议</h3>
            <p>{aiAdvice.summary}</p>
            <p className="workflow-ai-primary-advice">{aiAdvice.next_action}</p>
            {aiAdvice.reasons.length ? (
              <ul>{aiAdvice.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
            ) : null}
          </div>
        ) : null}

        {aiReview ? (
          <div className="workflow-ai-result">
            <h3>步骤检查 · {aiReview.verdict}</h3>
            <div className="workflow-ai-review-grid">
              <div><strong>做得好的</strong><ul>{aiReview.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
              <div><strong>待补充</strong><ul>{aiReview.gaps.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
              <div><strong>改进建议</strong><ul>{aiReview.recommendations.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
            </div>
          </div>
        ) : null}
      </section>

      <div className="steps-head">
        <h2>流水线步骤</h2>
        <p>按执行顺序连接；选择节点查看并更新产出。</p>
      </div>

      <div className="workflow-flow-scroll">
        <ol className="workflow-flow" aria-label="工作流步骤图">
          {workflow.steps.map((step, index) => (
            <li className="workflow-flow-item" key={step.id}>
              <button
                type="button"
                className={`workflow-flow-node s-node-${step.status}${selectedStepId === step.id ? ' selected' : ''}`}
                onClick={() => setSelectedStepId(step.id)}
                aria-pressed={selectedStepId === step.id}
              >
                <span className="workflow-node-top">
                  <span className="workflow-node-number">
                    {String(step.position).padStart(2, '0')}
                  </span>
                  <StatusPill status={step.status} kind="step" />
                </span>
                <strong>{step.name}</strong>
                <span className="workflow-node-output">
                  {step.output || step.notes || '尚未记录产出'}
                </span>
              </button>
              {index < workflow.steps.length - 1 ? (
                <span
                  className={`workflow-flow-connector${step.status === 'done' ? ' complete' : ''}`}
                  aria-hidden="true"
                >
                  <ArrowRight size={18} />
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </div>

      <div className="steps-head step-detail-head">
        <h2>{selectedStep ? `步骤详情 · ${selectedStep.name}` : '步骤详情'}</h2>
        <p>保存后，流程图中的状态和产出会同步更新。</p>
      </div>
      {selectedStep ? (
        <StepEditor
          workflowId={workflow.id}
          step={selectedStep}
          onSaved={setWorkflow}
        />
      ) : null}
    </div>
  );
}
