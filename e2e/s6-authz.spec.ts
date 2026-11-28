import { test, expect } from '@playwright/test';
import fs from 'fs';
import { execFileSync } from 'child_process';
import path from 'path';
import { newClient, loggedIn, admin, uniq, PW } from './s6-lib';
import { makeUser, resetThrottle } from './s3-helpers';

test.setTimeout(240000);

type R = { method: string; uri: string; middleware: string[] };
function routes(): R[] {
  const out = execFileSync('php', ['artisan', 'route:list', '--json'], { cwd: path.resolve(__dirname, '../backend'), encoding: 'utf8', env: process.env, maxBuffer: 20_000_000 });
  return (JSON.parse(out) as R[]).filter((r) => /^(api\/v1|api\/health)/.test(r.uri));
}
const fill = (uri: string) => '/' + uri.replace(/{publicId}/g, '01ZZZZZZZZZZZZZZZZZZZZZZZZ').replace(/{slug}/g, 'nope').replace(/{key}/g, 'site_name').replace(/{provider}/g, 'test').replace(/{hash}/g, 'abc').replace(/{(id|item)}/g, '999999');

test('AUTHZ matrix over the real route list (guest / customer / admin)', async () => {
  resetThrottle();
  const rs: R[] = [];
  for (const r of routes()) for (const m of r.method.split('|')) if (!['HEAD', 'OPTIONS'].includes(m)) rs.push({ ...r, method: m });
  // collapse PUT|PATCH duplicates are already split; keep PATCH and PUT both
  const email = `${uniq('az')}@example.test`;
  makeUser(email);
  const guest = await newClient();
  const cust = await loggedIn(email, PW);
  const adm = await admin();
  const rows: string[] = ['| Method | Route | Class | Guest | Customer | Admin | Result |', '|---|---|---|---|---|---|---|'];
  const fails: string[] = [];
  for (const r of rs) {
    const url = fill(r.uri);
    const isAdmin = r.uri.startsWith('api/v1/admin');
    const mw = r.middleware.join(',');
    const needsAuth = /Authenticate:sanctum/.test(mw);
    const isLogout = r.uri.endsWith('auth/logout');
    const body = r.method === 'GET' || r.method === 'DELETE' ? undefined : {};
    const g = await guest.call(r.method, url, body);
    const c = isLogout ? { status: -1 } : await cust.call(r.method, url, body);
    const a = isAdmin ? await adm.call(r.method, url, body) : { status: -1 };
    let ok = true;
    if (isAdmin) ok = g.status === 401 && c.status === 403 && ![401, 403, 419, 500].includes(a.status);
    else if (needsAuth) ok = g.status === 401 && ![401, 403, 500].includes(c.status);
    else ok = ![401, 403, 500].includes(g.status) || ['api/v1/auth/logout'].includes(r.uri);
    if (!ok) fails.push(`${r.method} ${r.uri}: guest ${g.status} cust ${c.status} admin ${a.status}`);
    rows.push(`| ${r.method} | /${r.uri} | ${isAdmin ? 'admin' : needsAuth ? 'auth' : 'public'} | ${g.status} | ${c.status === -1 ? '-' : c.status} | ${a.status === -1 ? '-' : a.status} | ${ok ? 'PASS' : 'FAIL'} |`);
    if (r.uri.includes('auth/login') || r.uri.includes('forgot')) resetThrottle();
  }
  fs.mkdirSync(path.resolve(__dirname, '../docs/qa/sprint-6'), { recursive: true });
  fs.writeFileSync(path.resolve(__dirname, '../docs/qa/sprint-6/authz-matrix.md'), rows.join('\n') + '\n');
  console.log(rows.length - 2, 'route/method pairs;', fails.length, 'failures');
  expect(fails).toEqual([]);
});

test('AUTHZ extra: suspended admin, unauthenticated CSRF, role claims', async () => {
  const email = `${uniq('sa')}@example.test`;
  makeUser(email, { role: 'ADMIN' });
  const a = await loggedIn(email, PW);
  expect((await a.get('/api/v1/admin/ping')).status).toBe(200);
  const adm = await admin();
  const users = (await adm.get(`/api/v1/admin/users?q=${email}`)).body.data;
  const st = await adm.patch(`/api/v1/admin/users/${users[0].id}/status`, { status: 'SUSPENDED', reason: 'qa suspend' });
  expect(st.status, st.text).toBe(200);
  expect((await a.get('/api/v1/admin/ping')).status).toBeGreaterThanOrEqual(401); // session killed
  expect((await a.get('/api/v1/me')).status).toBe(401);
  const l = await (await newClient()).login(email, PW);
  console.log('suspended login ->', l.status, l.text.slice(0, 160));
  expect([403, 422]).toContain(l.status);
});
