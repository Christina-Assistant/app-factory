import type {
  AssetCategory,
  ProjectStatus,
  StepStatus,
  TargetStack,
  WorkflowStatus,
} from './types';

export const PROJECT_STATUSES: ProjectStatus[] = [
  'idea',
  'design',
  'development',
  'testing',
  'shipped',
  'archived',
];

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  idea: '想法',
  design: '设计',
  development: '开发',
  testing: '测试',
  shipped: '已上线',
  archived: '归档',
};

export const TARGET_STACKS: TargetStack[] = ['flutter', 'react_native', 'web', 'other'];

export const STACK_LABELS: Record<string, string> = {
  flutter: 'Flutter',
  react_native: 'React Native',
  web: 'Web React',
  other: '其他',
};

export const ASSET_CATEGORIES: AssetCategory[] = [
  'screen',
  'component',
  'flow',
  'style',
  'other',
];

export const ASSET_CATEGORY_LABELS: Record<string, string> = {
  screen: '页面',
  component: '组件',
  flow: '流程',
  style: '风格',
  other: '其他',
};

export const WORKFLOW_STATUSES: WorkflowStatus[] = ['draft', 'running', 'blocked', 'done'];

export const WORKFLOW_STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  running: '进行中',
  blocked: '受阻',
  done: '完成',
};

export const STEP_STATUSES: StepStatus[] = ['pending', 'running', 'done', 'blocked'];

export const STEP_STATUS_LABELS: Record<string, string> = {
  pending: '待开始',
  running: '进行中',
  done: '完成',
  blocked: '受阻',
};

export function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function statusLabel(
  kind: 'project' | 'workflow' | 'step',
  status: string
): string {
  if (kind === 'project') return PROJECT_STATUS_LABELS[status] ?? status;
  if (kind === 'workflow') return WORKFLOW_STATUS_LABELS[status] ?? status;
  return STEP_STATUS_LABELS[status] ?? status;
}
