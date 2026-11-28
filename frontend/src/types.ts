export type ProjectStatus =
  | 'idea'
  | 'design'
  | 'development'
  | 'testing'
  | 'shipped'
  | 'archived';

export type TargetStack = 'flutter' | 'react_native' | 'web' | 'other';
export type AssetCategory = 'screen' | 'component' | 'flow' | 'style' | 'other';
export type WorkflowStatus = 'draft' | 'running' | 'blocked' | 'done';
export type StepStatus = 'pending' | 'running' | 'done' | 'blocked';

export interface Project {
  id: string;
  name: string;
  description: string;
  target_stack: string;
  status: string;
  repo_path: string;
  cover_url: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectInput {
  name: string;
  description: string;
  target_stack: string;
  status: string;
  repo_path: string;
  cover_url: string;
}

export interface UiAsset {
  id: string;
  project_id: string | null;
  title: string;
  category: string;
  source_url: string;
  image_url: string;
  notes: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface UiAssetInput {
  title: string;
  project_id: string | null;
  category: string;
  source_url: string;
  image_url: string;
  notes: string;
  tags: string[];
}

export interface WorkflowSummary {
  id: string;
  project_id: string;
  project_name: string;
  name: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface WorkflowStep {
  id: string;
  workflow_id: string;
  position: number;
  name: string;
  status: string;
  output: string;
  acceptance_criteria: string;
  notes: string;
  updated_at: string;
}

export interface GeneratedWorkflowStep {
  name: string;
  deliverables: string;
  acceptance_criteria: string;
}

export interface WorkflowAiPlan {
  summary: string;
  steps: GeneratedWorkflowStep[];
}

export interface NextStepAdvice {
  summary: string;
  next_action: string;
  reasons: string[];
}

export interface StepReview {
  verdict: string;
  strengths: string[];
  gaps: string[];
  recommendations: string[];
}

export interface WorkflowDetail extends WorkflowSummary {
  steps: WorkflowStep[];
}

export interface WorkflowInput {
  project_id: string;
  name?: string;
}

export interface StepInput {
  status?: string;
  output?: string;
  acceptance_criteria?: string;
  notes?: string;
}

export interface Stats {
  projects: number;
  ui_assets: number;
  workflows: number;
  running_workflows: number;
  shipped_projects: number;
}

export interface AndroidDevice {
  serial: string;
  state: string;
  model: string | null;
}

export interface AndroidPreview {
  id: string;
  project_id: string;
  device_id: string;
  started_at: string;
  state: 'running' | 'completed' | 'failed' | 'stopped';
  exit_code: number | null;
  backend_state: 'starting' | 'running' | 'completed' | 'failed' | 'stopped';
  logs: string[];
}

export interface AndroidStatus {
  devices: AndroidDevice[];
  emulators: string[];
  preview: AndroidPreview | null;
}

export interface ScreenSource {
  name: string;
  source_path: string;
}

export interface AndroidScreenshot {
  id: string;
  project_id: string;
  device_id: string;
  screen_name: string;
  image_url: string;
  created_at: string;
}

export interface ProjectScreens {
  sources: ScreenSource[];
  screenshots: AndroidScreenshot[];
}
