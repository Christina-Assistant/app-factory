const base = process.env.API_BASE || 'http://127.0.0.1:8091/api';

async function json(path, options) {
  const res = await fetch(base + path, options);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) throw new Error(`${options?.method || 'GET'} ${path} -> ${res.status}: ${text}`);
  return body;
}

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nXQAAAAASUVORK5CYII=',
  'base64'
);

const project = await json('/projects', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    name: 'API 冒烟测试项目',
    description: 'smoke test',
    target_stack: 'flutter',
    status: 'idea',
    repo_path: 'F:\AI\tmp'
  })
});
console.log('project', project.id, project.name);

const asset = await json('/ui-assets', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    title: '冒烟素材',
    project_id: project.id,
    category: 'screen',
    source_url: 'https://example.com',
    notes: 'smoke',
    tags: ['smoke', 'test']
  })
});
console.log('asset', asset.id, asset.tags);

const fd = new FormData();
fd.append('file', new Blob([png], { type: 'image/png' }), 'test.png');
const upload = await json('/uploads', { method: 'POST', body: fd });
console.log('upload', upload.url);
const imageRes = await fetch('http://127.0.0.1:8091' + upload.url);
console.log('image status', imageRes.status, imageRes.headers.get('content-type'));

const workflow = await json('/workflows', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ project_id: project.id, name: '冒烟工作流' })
});
console.log('workflow', workflow.id, workflow.steps.length, workflow.status);

const step = workflow.steps[0];
const updated = await json(`/workflows/${workflow.id}/steps/${step.id}`, {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ status: 'done', output: 'smoke output', notes: 'ok' })
});
console.log('step updated', updated.steps[0].status, updated.status, updated.steps[0].output);

const detail = await json(`/workflows/${workflow.id}`);
console.log('steps', detail.steps.map(s => `${s.position}:${s.status}`).join(','));

await json(`/projects/${project.id}`, { method: 'DELETE' });
console.log('project deleted');

const assets = await json('/ui-assets');
console.log('orphan asset project_id', assets.find(a => a.id === asset.id)?.project_id);

await json(`/ui-assets/${asset.id}`, { method: 'DELETE' });
console.log('asset deleted');
