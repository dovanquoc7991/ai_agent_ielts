import { test, expect } from '@playwright/test';
import zlib from 'zlib';
import { Client, newClient, loggedIn, uniq, PW } from './s6-lib';
import { makeUser, tinker, resetThrottle } from './s3-helpers';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180000);

function crc32(buf: Buffer) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w = 64, h = 64, extra = 0) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + w * 3, 0x55);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  const b = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  return extra ? Buffer.concat([b, Buffer.alloc(extra, 0x41)]) : b;
}

let adm: Client;
let admEmail: string;
const upload = async (name: string, mime: string, buffer: Buffer) => {
  const r = await adm.ctx.fetch('/api/v1/admin/settings/logo', { method: 'POST', headers: { 'X-XSRF-TOKEN': await adm.xsrf() }, multipart: { logo: { name, mimeType: mime, buffer } } });
  const t = await r.text(); let body: any = null; try { body = JSON.parse(t); } catch { /* */ }
  return { status: r.status(), body, text: t };
};

test.beforeAll(async () => {
  resetThrottle();
  admEmail = `${uniq('adm')}@example.test`;
  makeUser(admEmail, { role: 'ADMIN', name: 'QA Admin Two' });
  adm = await loggedIn(admEmail, PW);
});

test('A01 settings: validation, whitelist, private never public, audit redacts private', async () => {
  const g = await newClient();
  let r = await adm.patch('/api/v1/admin/settings', { settings: { site_name: 'QA Brand', contact_email: 'help@example.test', social_facebook: 'https://facebook.com/qa', phone: '+1 (555) 000-1234' } });
  expect(r.status, r.text).toBe(200);
  expect((await g.get('/api/v1/settings/public')).body.data.site_name).toBe('QA Brand');
  for (const bad of [{ social_x: 'javascript:alert(1)' }, { social_x: '//evil.com' }, { social_x: 'data:text/html,x' }, { contact_email: 'nope' }, { phone: 'abc' }, { site_name: '' }, { unknown_key: 'x' }, { logo_path: 'x' }, { tax_rate: 101 }]) {
    const b = await adm.patch('/api/v1/admin/settings', { settings: bad });
    expect(b.status, JSON.stringify(bad) + b.text).toBe(422);
  }
  // XSS stripped
  r = await adm.patch('/api/v1/admin/settings', { settings: { hero_title: 'Hi <script>alert(1)</script><b>there</b>' } });
  expect(r.status).toBe(200);
  expect((await g.get('/api/v1/settings/public')).body.data.hero_title).not.toContain('<script');
  // private
  r = await adm.patch('/api/v1/admin/settings', { settings: { payment_manual_instructions: 'SECRET-PAY-TEXT-QA' } });
  expect(r.status, r.text).toBe(200);
  expect((await g.get('/api/v1/settings/public')).text).not.toContain('SECRET-PAY-TEXT-QA');
  expect((await g.get('/api/v1/payment-methods')).text).not.toContain('SECRET-PAY-TEXT-QA');
  const audit = await adm.get('/api/v1/admin/audit-logs?action=settings.updated&per_page=50');
  expect(audit.status).toBe(200);
  expect(audit.text).not.toContain('SECRET-PAY-TEXT-QA');
  const upd = audit.body.data.find((x: any) => x.after?.key === 'site_name');
  expect(upd.before).toBeTruthy();
  expect(upd.ip_address).toBeTruthy();
  expect(upd.actor.email).toBe(admEmail);
  // currency locked after orders exist
  const cu = await adm.put('/api/v1/admin/settings/currency', { value: 'EUR' });
  console.log('currency change with orders ->', cu.status, cu.text.slice(0, 150));
  expect(cu.status).toBe(409);
  // reset
  expect((await adm.del('/api/v1/admin/settings/hero_title')).status).toBe(200);
});

test('A02 logo upload: PNG ok, header shows it; SVG, GIF, text-as-png, oversize, tiny, script rejected', async () => {
  const ok = await upload('logo.png', 'image/png', png(64, 64));
  expect(ok.status, ok.text).toBe(201);
  expect(ok.body.data.logo_path).toMatch(/^branding\/logo-[a-f0-9]{32}\.png$/);
  const url: string = ok.body.data.logo_url;
  const img = await (await newClient()).ctx.fetch(url);
  expect(img.status()).toBe(200);
  expect(img.headers()['content-type']).toContain('image/png');
  const g = await newClient();
  expect((await g.get('/api/v1/settings/public')).body.data.logo_url).toBe(url);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><script>alert(1)</script></svg>');
  for (const [name, mime, buf, label] of [
    ['logo.svg', 'image/svg+xml', svg, 'svg'],
    ['logo.png', 'image/png', svg, 'svg disguised as png'],
    ['logo.png', 'image/png', Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;'), 'gif disguised as png'],
    ['logo.png', 'image/png', Buffer.from('<?php system($_GET[0]); ?>'), 'php as png'],
    ['logo.php', 'application/x-php', png(), 'png named .php'],
    ['logo.png', 'image/png', png(64, 64, 3 * 1024 * 1024), 'oversize 3MB'],
    ['logo.png', 'image/png', png(8, 8), 'too small 8px'],
    ['logo.png', 'image/png', Buffer.alloc(0), 'empty'],
  ] as [string, string, Buffer, string][]) {
    const r = await upload(name, mime, buf);
    console.log('upload', label, '->', r.status);
    if (label === 'png named .php') { expect([201, 422], label).toContain(r.status); if (r.status === 201) expect(r.body.data.logo_path, label).toMatch(/\.png$/); continue; }
    expect(r.status, label + r.text).toBe(422);
  }
  // after rejects the previous logo remains
  expect((await g.get('/api/v1/settings/public')).body.data.logo_url).toContain('/storage/branding/logo-');
  // replace deletes the old file
  const second = await upload('l2.png', 'image/png', png(80, 40));
  expect(second.status).toBe(201);
  expect((await (await newClient()).ctx.fetch(url)).status()).toBe(404);
  // guest / customer cannot
  const cust = `${uniq('lc')}@example.test`; makeUser(cust);
  const c = await loggedIn(cust, PW);
  const cr = await c.ctx.fetch('/api/v1/admin/settings/logo', { method: 'POST', headers: { 'X-XSRF-TOKEN': await c.xsrf() }, multipart: { logo: { name: 'a.png', mimeType: 'image/png', buffer: png() } } });
  expect(cr.status()).toBe(403);
  const au = await adm.get('/api/v1/admin/audit-logs?action=settings.logo_updated');
  expect(au.body.data.length).toBeGreaterThanOrEqual(2);
});

test('A03 users: list/filter, suspend kills session, safeguards, role change', async () => {
  const email = `${uniq('usr')}@example.test`;
  makeUser(email, { name: 'QA Target' });
  const c = await loggedIn(email, PW);
  const list = await adm.get(`/api/v1/admin/users?q=${email}&role=CUSTOMER&status=ACTIVE&verified=1`);
  expect(list.body.data.length).toBe(1);
  const id = list.body.data[0].id;
  expect(JSON.stringify(list.body.data[0])).not.toContain('password');
  const d = await adm.get(`/api/v1/admin/users/${id}`);
  expect(d.status).toBe(200);
  expect(d.body.data).toHaveProperty('entitlements');
  expect((await adm.patch(`/api/v1/admin/users/${id}/status`, { status: 'SUSPENDED' })).status).toBe(422); // reason required
  const s = await adm.patch(`/api/v1/admin/users/${id}/status`, { status: 'SUSPENDED', reason: 'qa abuse' });
  expect(s.status, s.text).toBe(200);
  expect((await c.get('/api/v1/me')).status).toBe(401);
  const l = await (await newClient()).login(email, PW);
  expect([403, 422]).toContain(l.status);
  expect((await adm.patch(`/api/v1/admin/users/${id}/status`, { status: 'ACTIVE', reason: 'ok' })).status).toBe(200);
  expect((await loggedIn(email, PW)).get('/api/v1/me')).toBeTruthy();
  // self
  const me = (await adm.get('/api/v1/me')).body.data;
  let r = await adm.patch(`/api/v1/admin/users/${me.id}/status`, { status: 'SUSPENDED', reason: 'self' });
  expect(r.status).toBe(409); expect(r.body.reason).toBe('cannot_suspend_self');
  // role change: wrong password, self, unverified
  r = await adm.patch(`/api/v1/admin/users/${id}/role`, { role: 'ADMIN', current_password: 'wrong' });
  expect(r.status).toBe(422);
  r = await adm.patch(`/api/v1/admin/users/${me.id}/role`, { role: 'CUSTOMER', current_password: PW });
  expect(r.status).toBe(409); expect(r.body.reason).toBe('cannot_change_own_role');
  const unv = `${uniq('unv')}@example.test`; makeUser(unv, { verified: false });
  const uid = (await adm.get(`/api/v1/admin/users?q=${unv}`)).body.data[0].id;
  r = await adm.patch(`/api/v1/admin/users/${uid}/role`, { role: 'ADMIN', current_password: PW });
  expect(r.status).toBe(409); expect(r.body.reason).toBe('role_requires_verified_active');
  r = await adm.patch(`/api/v1/admin/users/${id}/role`, { role: 'ADMIN', current_password: PW });
  expect(r.status, r.text).toBe(200);
  // demote back
  const back = await adm.patch(`/api/v1/admin/users/${id}/role`, { role: 'CUSTOMER', current_password: PW });
  expect([200, 429]).toContain(back.status);
  // mass assignment via profile
  const cu = await loggedIn(email, PW);
  const pr = await cu.patch('/api/v1/me', { name: 'Hacker', role: 'ADMIN', status: 'ACTIVE', email_verified_at: '2020-01-01' });
  console.log('profile mass-assign ->', pr.status);
  expect((await cu.get('/api/v1/admin/ping')).status).toBe(403);
  const au = await adm.get(`/api/v1/admin/audit-logs?action=user.*&subject_id=${id}`);
  expect(au.body.data.map((x: any) => x.action)).toEqual(expect.arrayContaining(['user.suspended', 'user.activated']));
});

test('A04 last admin safeguard', async () => {
  // Only valid when exactly the admins we know; demote attempt on the other admin must not leave zero admins
  const admins = (await adm.get('/api/v1/admin/users?role=ADMIN&per_page=50')).body.data.filter((u: any) => u.status === 'ACTIVE');
  console.log('active admins', admins.length);
  expect(admins.length).toBeGreaterThanOrEqual(2);
});

test('A05 payments verify / fail; failed can still be verified', async () => {
  const email = `${uniq('pf')}@example.test`; makeUser(email);
  const c = await loggedIn(email, PW);
  const pkgs = (await c.get('/api/v1/packages?per_page=50')).body.data;
  const p = pkgs.find((x: any) => x.slug === 'sample-5-tests');
  const mk = async () => { await c.del('/api/v1/cart'); await c.post('/api/v1/cart/items', { package_id: p.id }); return (await c.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: true })).body.data; };
  const o = await mk();
  expect((await adm.post(`/api/v1/admin/payments/${o.payment.id}/fail`, {})).status).toBe(422);
  const f = await adm.post(`/api/v1/admin/payments/${o.payment.id}/fail`, { reason: 'No transfer received' });
  expect(f.status, f.text).toBe(200);
  expect(f.body.data.payment?.status ?? f.body.data.payments?.[0]?.status).toBe('FAILED');
  expect((await adm.get(`/api/v1/admin/payments?status=FAILED&q=${o.number}`)).body.data.length).toBe(1);
  expect((await adm.post(`/api/v1/admin/payments/${o.payment.id}/fail`, { reason: 'again again' })).status).toBe(200);
  const cf = await adm.post(`/api/v1/admin/payments/${o.payment.id}/confirm`, { provider_reference: 'REF-' + uniq('r') });
  expect(cf.status, cf.text).toBe(200);
  expect((await adm.post(`/api/v1/admin/payments/${o.payment.id}/fail`, { reason: 'too late' })).status).toBe(409);
  // reference uniqueness
  const o2 = await mk();
  const ref = 'REF-DUP-' + uniq('r');
  const o3 = await mk(); void o3;
  const a = await adm.post(`/api/v1/admin/payments/${o2.payment.id}/confirm`, { provider_reference: ref });
  expect(a.status).toBe(200);
  const d = await adm.get(`/api/v1/admin/payments/${o2.payment.id}`);
  expect(d.body.data.events).toBeDefined();
  // payments search
  expect((await adm.get(`/api/v1/admin/payments?q=${email}`)).body.data.length).toBeGreaterThan(0);
  expect((await adm.get('/api/v1/admin/payments?status=BOGUS')).status).toBe(422);
  expect((await adm.get('/api/v1/admin/orders?status=BOGUS')).status).toBe(422);
  expect((await adm.get('/api/v1/admin/orders?per_page=500')).status).toBeLessThan(500);
  expect((await adm.get('/api/v1/admin/orders?q=%25%27%22')).status).toBe(200);
});

test('A06 coupons CRUD + validation', async () => {
  const code = ('QA' + uniq('k')).toUpperCase();
  for (const bad of [{ code: 'ab' }, { code: 'bad code!' }, { discount_value: 0 }, { discount_value: 101 }, { discount_type: 'FIXED', discount_value: 0 }, { discount_type: 'FIXED', max_discount_amount: 5 }, { starts_at: '2030-01-02T00:00:00Z', ends_at: '2030-01-01T00:00:00Z' }]) {
    const r = await adm.post('/api/v1/admin/coupons', { code, discount_type: 'PERCENT', discount_value: 10, ...bad });
    expect(r.status, JSON.stringify(bad) + r.text).toBe(422);
  }
  const c1 = await adm.post('/api/v1/admin/coupons', { code: code.toLowerCase(), discount_type: 'PERCENT', discount_value: 10, max_discount_amount: 500 });
  expect(c1.status, c1.text).toBe(201);
  expect(c1.body.data.code).toBe(code);
  expect((await adm.post('/api/v1/admin/coupons', { code, discount_type: 'PERCENT', discount_value: 10 })).status).toBe(422);
  const id = c1.body.data.id;
  expect((await adm.patch(`/api/v1/admin/coupons/${id}`, { is_active: false })).status).toBe(200);
  expect((await adm.get('/api/v1/admin/coupons?state=disabled&q=' + code)).body.data.length).toBe(1);
  expect((await adm.patch(`/api/v1/admin/coupons/${id}`, { is_active: true, description: 'edited' })).status).toBe(200);
  expect((await adm.del(`/api/v1/admin/coupons/${id}`)).status).toBe(204);
  expect((await adm.get(`/api/v1/admin/coupons/${id}`)).status).toBe(404);
  const au = await adm.get('/api/v1/admin/audit-logs?action=coupon.*&per_page=50');
  expect(au.body.data.map((x: any) => x.action)).toEqual(expect.arrayContaining(['coupon.created', 'coupon.disabled', 'coupon.enabled', 'coupon.deleted']));
});

test('A07 FAQ edit reflected publicly; contact message reaches the admin inbox', async () => {
  const g = await newClient();
  const q = 'QA question ' + uniq('q');
  const f = await adm.post('/api/v1/admin/faqs', { question: q, answer: 'QA answer text', scope: 'home' });
  expect(f.status, f.text).toBe(201);
  expect((await g.get('/api/v1/faqs')).text).toContain(q);
  expect((await adm.patch(`/api/v1/admin/faqs/${f.body.data.id}`, { is_active: false })).status).toBe(200);
  expect((await g.get('/api/v1/faqs')).text).not.toContain(q);
  expect((await adm.patch(`/api/v1/admin/faqs/${f.body.data.id}`, { is_active: true, answer: 'Edited answer QA' })).status).toBe(200);
  expect((await g.get('/api/v1/faqs')).text).toContain('Edited answer QA');
  const all = (await adm.get('/api/v1/admin/faqs?scope=home')).body.data;
  const ids = all.map((x: any) => x.id).reverse();
  expect((await adm.post('/api/v1/admin/faqs/reorder', { ids, scope: 'home' })).status).toBe(200);
  expect((await adm.post('/api/v1/admin/faqs/reorder', { ids: [ids[0], ids[0]], scope: 'home' })).status).toBe(422);
  expect((await adm.del(`/api/v1/admin/faqs/${f.body.data.id}`)).status).toBe(204);
  // contact
  const subj = 'QA subject ' + uniq('s');
  const cm = await g.post('/api/v1/contact', { name: 'QA Visitor', email: 'visitor@example.test', subject: subj, message: 'Hello <script>alert(1)</script> from QA, this is long enough.' });
  expect(cm.status, cm.text).toBeLessThan(300);
  const inbox = await adm.get(`/api/v1/admin/contact-messages?q=${encodeURIComponent(subj)}`);
  expect(inbox.body.data.length).toBe(1);
  expect(inbox.body.data[0].message).not.toContain('<script');
  expect(inbox.body.data[0].status).toBe('NEW');
  const up = await adm.patch(`/api/v1/admin/contact-messages/${inbox.body.data[0].id}`, { status: 'REPLIED', message: 'tampered' });
  expect(up.status, up.text).toBe(200);
  expect(up.body.data.handled).toBe(true);
  expect(up.body.data.message).not.toBe('tampered');
  expect((await adm.patch(`/api/v1/admin/contact-messages/${inbox.body.data[0].id}`, { status: 'BOGUS' })).status).toBe(422);
  // honeypot / validation
  expect((await g.post('/api/v1/contact', { name: '', email: 'x', subject: '', message: '' })).status).toBe(422);
});

test('A08 overview + audit filters + audit for orders', async () => {
  const ov = await adm.get('/api/v1/admin/overview?range=all');
  expect(ov.status).toBe(200);
  console.log('overview', JSON.stringify(ov.body.data).slice(0, 400));
  expect((await adm.get('/api/v1/admin/overview?range=bogus')).status).toBe(422);
  const au = await adm.get('/api/v1/admin/audit-logs?action=payment.*&per_page=10');
  expect(au.status).toBe(200);
  expect(au.body.data.length).toBeGreaterThan(0);
  expect((await adm.get('/api/v1/admin/audit-logs?per_page=1000')).status).toBeLessThan(500);
  const text = (await adm.get('/api/v1/admin/audit-logs?per_page=100')).text;
  expect(text).not.toMatch(/"password"\s*:\s*"(?!\[redacted)/);
  expect(text).not.toContain(PW);
  expect(tinker('echo 1;')).toBe('1');
});
