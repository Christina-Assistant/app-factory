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
} from './types';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export interface HealthStatus {
  status: 'ok' | 'unavailable';
  database?: 'connected' | 'disconnected';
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
    remove: (id: string) =>
      request<void>(`/workflows/${id}`, { method: 'DELETE' }),
  },

  upload: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ url: string }>('/uploads', { method: 'POST', body: form });
  },
};
