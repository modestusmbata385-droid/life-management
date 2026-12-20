const BASE = (import.meta as any).env.VITE_API_URL || '';
export const session = {
  get token() { return localStorage.getItem('lms_token'); },
  set token(v: string | null) { v ? localStorage.setItem('lms_token', v) : localStorage.removeItem('lms_token'); },
  get ws() { return localStorage.getItem('lms_ws'); },
  set ws(v: string | null) { v ? localStorage.setItem('lms_ws', v) : localStorage.removeItem('lms_ws'); },
};
export async function api(path: string, o: { method?: string; body?: any; idem?: boolean } = {}) {
  const headers: any = { 'Content-Type': 'application/json' };
  if (session.token) headers.Authorization = 'Bearer ' + session.token;
  if (session.ws) headers['x-workspace-id'] = session.ws;
  if (o.idem) headers['Idempotency-Key'] = crypto.randomUUID();
  const res = await fetch(BASE + '/api/v1' + path, { method: o.method || 'GET', headers, body: o.body ? JSON.stringify(o.body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 401) { session.token = null; } throw new Error(j?.error?.message || 'Error'); }
  return j;
}
