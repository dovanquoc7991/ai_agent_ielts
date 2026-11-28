import { request, type APIRequestContext, type APIResponse } from '@playwright/test';

export const BASE = process.env.QA_API || 'http://127.0.0.1:8000';
export const ORIGIN = 'http://localhost:5173';
export const ADMIN = { email: 'qa-admin@example.test', password: 'QaAdminPass#2026x' };
export const DEMO = { email: 'qa-demo@example.test', password: 'QaDemoPass#2026x' };
export const PW = 'QaPassw0rd!2026';

export interface Res { status: number; body: any; headers: Record<string, string>; text: string }

export class Client {
  ctx!: APIRequestContext;
  constructor(public base = BASE) {}
  async init() {
    this.ctx = await request.newContext({
      baseURL: this.base,
      extraHTTPHeaders: { Origin: ORIGIN, Referer: ORIGIN + '/', Accept: 'application/json' },
    });
    await this.ctx.get('/sanctum/csrf-cookie');
    return this;
  }
  async xsrf(): Promise<string> {
    const st = await this.ctx.storageState();
    const c = st.cookies.find((x) => x.name === 'XSRF-TOKEN');
    return c ? decodeURIComponent(c.value) : '';
  }
  async call(method: string, path: string, data?: any, headers: Record<string, string> = {}): Promise<Res> {
    const h: Record<string, string> = { 'X-XSRF-TOKEN': await this.xsrf(), ...headers };
    const opts: any = { headers: h };
    if (data !== undefined) {
      if (data instanceof FormData) opts.multipart = data; else opts.data = data;
    }
    const r: APIResponse = await this.ctx.fetch(path, { method, ...opts });
    const text = await r.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status(), body, headers: r.headers(), text };
  }
  get = (p: string, h?: Record<string, string>) => this.call('GET', p, undefined, h);
  post = (p: string, d?: any, h?: Record<string, string>) => this.call('POST', p, d ?? {}, h);
  patch = (p: string, d?: any) => this.call('PATCH', p, d ?? {});
  put = (p: string, d?: any) => this.call('PUT', p, d ?? {});
  del = (p: string) => this.call('DELETE', p);
  async login(email: string, password: string) {
    const r = await this.post('/api/v1/auth/login', { email, password });
    return r;
  }
  async close() { await this.ctx.dispose(); }
}

export async function newClient(base = BASE) { return new Client(base).init(); }
export async function loggedIn(email: string, password: string) {
  const c = await newClient();
  const r = await c.login(email, password);
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${r.text}`);
  return c;
}
export const admin = () => loggedIn(ADMIN.email, ADMIN.password);

let n = 0;
export const uniq = (p = 'u') => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;

/** Register + verify (via DB tinker-free path: admin cannot verify; use the signed link from server log) */
