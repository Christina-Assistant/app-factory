import type {
  Project,
  ProjectInput,
  AndroidPreview,
  AndroidStatus,
  AndroidScreenshot,
  ProjectScreens,
  Stats,
  StepInput,
  UiAsset,
  UiAssetInput,
  WorkflowDetail,
  WorkflowInput,
  WorkflowSummary,
  WorkflowAiPlan,
  GeneratedWorkflowStep,
  NextStepAdvice,
  StepReview,
  AiPages,
  AppDesign,
  AppPage,
  ExportResult,
  FlowGraph,
  IconAsset,
  IconInput,
  NewPage,
  BuildStatus,
  CustomTemplate,
  DesignUpdate,
  PageSchema,
  ProjectSources,
  Snapshot,
  WriteRequest,
} from './types';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export interface HealthStatus {
  status: 'ok' | 'unavailable';
  database?: 'connected' | 'disconnected';
}

export interface AuthUser {
  id: string;
  username: string;
}

export interface AuthStatus {
  setup_required: boolean;
  user: AuthUser | null;
}

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) search.set(key, value);
  });
  const result = search.toString();
  return result ? `?${result}` : '';
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData) && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const response = await fetch(API_BASE + path, { ...options, headers });
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : typeof data === 'string' && data
          ? data
          : `请求失败（${response.status}）`;
    throw new Error(message);
  }

  return data as T;
}

export const api = {
  health: () => request<HealthStatus>('/health'),
  stats: () => request<Stats>('/stats'),

  auth: {
    status: () => request<AuthStatus>('/auth/status'),
    setup: (username: string, password: string) =>
      request<AuthStatus>('/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }),
    register: (username: string, password: string) =>
      request<AuthStatus>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }),
    login: (username: string, password: string) =>
      request<AuthStatus>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }),
    logout: () => request<void>('/auth/logout', { method: 'POST' }),
  },

  android: {
    status: () => request<AndroidStatus>('/android/status'),
    startEmulator: (avd_name: string) =>
      request<{ avd_name: string; process_id: number | null; started: boolean }>(
        '/android/emulators/start',
        { method: 'POST', body: JSON.stringify({ avd_name }) }
      ),
    runProject: (projectId: string, device_id: string) =>
      request<AndroidPreview>(`/android/projects/${projectId}/run`, {
        method: 'POST',
        body: JSON.stringify({ device_id }),
      }),
    stopPreview: () =>
      request<AndroidPreview | null>('/android/preview', { method: 'DELETE' }),
    screens: (projectId: string) =>
      request<ProjectScreens>(`/projects/${projectId}/screens`),
    captureScreen: (projectId: string, device_id: string, screen_name: string) =>
      request<AndroidScreenshot>(`/projects/${projectId}/screens/capture`, {
        method: 'POST',
        body: JSON.stringify({ device_id, screen_name }),
      }),
  },

  projects: {
    list: (params: { q?: string; status?: string } = {}) =>
      request<Project[]>(`/projects${query(params)}`),
    get: (id: string) => request<Project>(`/projects/${id}`),
    create: (input: ProjectInput) =>
      request<Project>('/projects', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    import: (repo_path: string) =>
      request<Project>('/projects/import', {
        method: 'POST',
        body: JSON.stringify({ repo_path }),
      }),
    update: (id: string, input: Partial<ProjectInput>) =>
      request<Project>(`/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    remove: (id: string) =>
      request<void>(`/projects/${id}`, { method: 'DELETE' }),
  },

  uiAssets: {
    list: (params: { project_id?: string; category?: string; q?: string } = {}) =>
      request<UiAsset[]>(`/ui-assets${query(params)}`),
    create: (input: UiAssetInput) =>
      request<UiAsset>('/ui-assets', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    remove: (id: string) =>
      request<void>(`/ui-assets/${id}`, { method: 'DELETE' }),
  },

  workflows: {
    list: (params: { project_id?: string; status?: string } = {}) =>
      request<WorkflowSummary[]>(`/workflows${query(params)}`),
    get: (id: string) => request<WorkflowDetail>(`/workflows/${id}`),
    create: (input: WorkflowInput) =>
      request<WorkflowDetail>('/workflows', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    update: (id: string, input: { name?: string; status?: string }) =>
      request<WorkflowDetail>(`/workflows/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    updateStep: (workflowId: string, stepId: string, input: StepInput) =>
      request<WorkflowDetail>(`/workflows/${workflowId}/steps/${stepId}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    aiGenerate: (id: string) =>
      request<WorkflowAiPlan>(`/workflows/${id}/ai/generate`, { method: 'POST' }),
    aiNextStep: (id: string) =>
      request<NextStepAdvice>(`/workflows/${id}/ai/next-step`, { method: 'POST' }),
    aiReviewStep: (workflowId: string, stepId: string) =>
      request<StepReview>(`/workflows/${workflowId}/ai/review/${stepId}`, {
        method: 'POST',
      }),
    replaceSteps: (id: string, steps: GeneratedWorkflowStep[]) =>
      request<WorkflowDetail>(`/workflows/${id}/steps/replace`, {
        method: 'POST',
        body: JSON.stringify({ steps }),
      }),
    remove: (id: string) =>
      request<void>(`/workflows/${id}`, { method: 'DELETE' }),
    graph: (id: string) => request<FlowGraph>(`/workflows/${id}/graph`),
    saveGraph: (id: string, graph: FlowGraph) =>
      request<{ workflow: WorkflowDetail; graph: FlowGraph }>(`/workflows/${id}/graph`, {
        method: 'PUT',
        body: JSON.stringify(graph),
      }),
  },

  icons: {
    list: (params: { project_id?: string; q?: string } = {}) =>
      request<IconAsset[]>(`/icons${query(params)}`),
    create: (input: IconInput) =>
      request<IconAsset>('/icons', { method: 'POST', body: JSON.stringify(input) }),
    remove: (id: string) => request<void>(`/icons/${id}`, { method: 'DELETE' }),
  },

  design: {
    get: (projectId: string) => request<AppDesign>(`/projects/${projectId}/design`),
    update: (projectId: string, input: DesignUpdate) =>
      request<AppDesign>(`/projects/${projectId}/design`, {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    addPages: (projectId: string, pages: NewPage[], replace = false) =>
      request<AppDesign>(`/projects/${projectId}/pages`, {
        method: 'POST',
        body: JSON.stringify({ pages, replace }),
      }),
    updatePage: (
      projectId: string,
      pageId: string,
      input: Partial<Pick<AppPage, 'name' | 'route' | 'schema' | 'flow_x' | 'flow_y'>>
    ) =>
      request<AppDesign>(`/projects/${projectId}/pages/${pageId}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    removePage: (projectId: string, pageId: string) =>
      request<AppDesign>(`/projects/${projectId}/pages/${pageId}`, { method: 'DELETE' }),
    aiGenerate: (projectId: string, description: string) =>
      request<AiPages>(`/projects/${projectId}/pages/ai-generate`, {
        method: 'POST',
        body: JSON.stringify({ description }),
      }),
    reorder: (projectId: string, ids: string[]) =>
      request<AppDesign>(`/projects/${projectId}/pages/order`, {
        method: 'PUT',
        body: JSON.stringify({ ids }),
      }),
    snapshots: (projectId: string) => request<Snapshot[]>(`/projects/${projectId}/snapshots`),
    createSnapshot: (projectId: string, label: string) =>
      request<Snapshot[]>(`/projects/${projectId}/snapshots`, {
        method: 'POST',
        body: JSON.stringify({ label }),
      }),
    restoreSnapshot: (projectId: string, snapshotId: string) =>
      request<AppDesign>(`/projects/${projectId}/snapshots/${snapshotId}/restore`, {
        method: 'POST',
      }),
    sources: (projectId: string) => request<ProjectSources>(`/projects/${projectId}/sources`),
    export: (projectId: string, input: WriteRequest) =>
      request<ExportResult>(`/projects/${projectId}/export`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    buildStatus: (projectId: string) => request<BuildStatus>(`/projects/${projectId}/build-apk`),
    buildApk: (projectId: string) =>
      request<BuildStatus>(`/projects/${projectId}/build-apk`, { method: 'POST' }),
    apkUrl: (projectId: string) => `${API_BASE}/projects/${projectId}/apk`,
  },

  templates: {
    list: () => request<CustomTemplate[]>('/page-templates'),
    create: (name: string, schema: PageSchema) =>
      request<void>('/page-templates', { method: 'POST', body: JSON.stringify({ name, schema }) }),
    remove: (id: string) => request<void>(`/page-templates/${id}`, { method: 'DELETE' }),
  },

  upload: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ url: string }>('/uploads', { method: 'POST', body: form });
  },
};
