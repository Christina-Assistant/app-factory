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
  backend_state: 'starting' | 'running' | 'completed' | 'failed' | 'stopped' | 'none';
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

export type ComponentType =
  | 'heading'
  | 'text'
  | 'input'
  | 'button'
  | 'image'
  | 'banner'
  | 'card'
  | 'list'
  | 'grid'
  | 'stats'
  | 'switch'
  | 'avatar'
  | 'search'
  | 'chips'
  | 'divider'
  | 'spacer'
  | 'bottomnav';

/** 所有组件共用一套扁平字段，各类型只用到其中几个。 */
export interface PageComponent {
  id: string;
  type: ComponentType;
  text: string;
  subtitle: string;
  items: string[];
  icon: string;
  image_url: string;
  /** 点击后跳转到的页面路由。 */
  target: string;
  variant: string;
  /** 绑定的数据：输入类组件是 `模型.字段`，列表和保存按钮是 `模型`。 */
  bind: string;
  /** 按钮动作：空（跳转）、`save`、`back`。 */
  action: string;
}

export interface DataField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'bool';
}

export interface DataModel {
  key: string;
  name: string;
  fields: DataField[];
}

export interface PageSchema {
  components: PageComponent[];
}

export interface AppPage {
  id: string;
  name: string;
  route: string;
  position: number;
  flow_x: number;
  flow_y: number;
  schema: PageSchema;
}

export interface NewPage {
  name: string;
  route: string;
  schema: PageSchema;
  flow_x: number;
  flow_y: number;
}

export interface AppDesign {
  theme_color: string;
  icon_id: string | null;
  app_name: string;
  app_id: string;
  app_version: string;
  models: DataModel[];
  pages: AppPage[];
}

export type DesignUpdate = Partial<
  Pick<AppDesign, 'theme_color' | 'app_name' | 'app_id' | 'app_version' | 'models'>
> & { icon_id?: string };

export interface Snapshot {
  id: string;
  label: string;
  page_count: number;
  created_at: string;
}

export interface CustomTemplate {
  id: string;
  name: string;
  schema: PageSchema;
}

export interface ProjectSources {
  root: string;
  files: { path: string; content: string }[];
  truncated: boolean;
}

export interface WriteRequest {
  files: { path: string; content: string }[];
  icons: { path: string; hex: string }[];
  dependencies: string[];
  package_name: string;
  app_id: string;
  app_name: string;
  app_version: string;
}

export interface BuildStatus {
  state: 'idle' | 'running' | 'success' | 'failed';
  logs: string[];
  has_apk: boolean;
}

export interface AiPages {
  pages: { name: string; route: string; components: PageComponent[] }[];
}

export interface ExportResult {
  root: string;
  created: boolean;
  written: string[];
  skipped: string[];
  notes: string[];
}

export interface IconAsset {
  id: string;
  project_id: string | null;
  name: string;
  kind: 'svg' | 'image';
  svg: string;
  image_url: string;
  tags: string[];
  created_at: string;
}

export interface IconInput {
  name: string;
  project_id: string | null;
  svg: string;
  image_url: string;
  tags: string[];
}

export interface FlowGraph {
  nodes: { id: string; name: string; x: number; y: number }[];
  edges: { from: string; to: string }[];
}
