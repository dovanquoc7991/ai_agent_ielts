import { test, expect } from '@playwright/test';
import crypto from 'crypto';
import { Client, newClient, loggedIn, admin, uniq, PW, BASE, ADMIN, type Res } from './s6-lib';
import { makeUser, tinker, resetThrottle } from './s3-helpers';

test.describe.configure({ mode: 'serial' });
test.setTimeout(120000);

const SECRET = process.env.PAYMENTS_TEST_WEBHOOK_SECRET || 'qa-test-webhook-secret-s6';
const EXTRA = (process.env.QA_EXTRA_PORTS || '').split(',').filter(Boolean);
let adm: Client;
let pk: Record<string, any> = {};
const ids = (r: Res) => r.body?.data;

async function customer(label = 'cust') {
  const email = `${uniq(label)}@example.test`;
  makeUser(email, { name: 'QA ' + label });
  return { email, c: await loggedIn(email, PW) };
}
async function buy(c: Client, slug: string, o: { qty?: number; method?: string; coupon?: string; key?: string } = {}) {
  await c.del('/api/v1/cart');
  const a = await c.post('/api/v1/cart/items', { package_id: pk[slug].id, quantity: o.qty ?? 1 });
  expect(a.status, a.text).toBe(200);
  if (o.coupon) { const cp = await c.post('/api/v1/cart/coupon', { code: o.coupon }); expect(cp.status, cp.text).toBe(200); }
  const cart = (await c.get('/api/v1/cart')).body.data;
  return c.post('/api/v1/checkout', { payment_method: o.method ?? 'manual', accept_terms: true, expected_total: cart.total }, o.key ? { 'Idempotency-Key': o.key } : {});
}
const entCount = async (orderId: string) => (await adm.get(`/api/v1/admin/orders/${orderId}`)).body.data.entitlements.length;
function sign(body: string, ts = Math.floor(Date.now() / 1000), secret = SECRET) {
  return { 'X-Webhook-Timestamp': String(ts), 'X-Webhook-Signature': crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex'), 'Content-Type': 'application/json' };
}

test.beforeAll(async () => {
  resetThrottle();
  adm = await admin();
  const list = (await (await newClient()).get('/api/v1/packages?per_page=50')).body.data;
  for (const p of list) pk[p.slug] = p;
  // private payment instructions
  const s = await adm.patch('/api/v1/admin/settings', { settings: { payment_manual_instructions: 'QA-PRIVATE-INSTRUCTIONS pay to IBAN', payment_manual_instruction_fields: [{ label: 'IBAN', value: 'QA00 0000 0000' }] } });
  expect(s.status, s.text).toBe(200);
});

test('C01 public: payment methods list test provider in local; private settings not public', async () => {
  const g = await newClient();
  const pm = await g.get('/api/v1/payment-methods');
  expect(pm.body.data.map((m: any) => m.id)).toEqual(['manual', 'test']);
  expect(pm.text).not.toContain('IBAN');
  const sp = await g.get('/api/v1/settings/public');
  expect(sp.text).not.toContain('QA-PRIVATE');
  expect(sp.text).not.toContain('payment_manual');
  expect(sp.text).not.toContain('QA00');
});

test('C02 manual purchase: PENDING, no entitlement, instructions only for owner, tampering ignored', async () => {
  const { c } = await customer();
  await c.del('/api/v1/cart');
  const a = await c.post('/api/v1/cart/items', { package_id: pk['sample-20-tests'].id, quantity: 2, price: 1, unit_price: { amount: 1 }, total: { amount: 1 } });
  expect(a.status, a.text).toBe(200);
  const cart = a.body.data;
  expect(cart.total.amount).toBe(5900 * 2);
  // wrong expected_total -> 409 price_changed, nothing created
  let r = await c.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: true, expected_total: { amount: 100, currency: 'USD' }, total: { amount: 1 }, items: [{ package_id: 1, price: 1 }] });
  expect(r.status, r.text).toBe(409);
  expect(r.body.reason).toBe('price_changed');
  expect((await c.get('/api/v1/account/orders')).body.data.length).toBe(0);
  // terms required
  r = await c.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: false });
  expect(r.status).toBe(422);
  // OK
  r = await c.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: true, expected_total: cart.total, total: { amount: 1 }, price: 1 });
  expect(r.status, r.text).toBe(201);
  const o = r.body.data;
  expect(o.status).toBe('PENDING');
  expect(o.total.amount).toBe(11800);
  expect(o.payment.status).toBe('PENDING');
  expect(o.payment.instructions?.text).toContain('QA-PRIVATE');
  expect(o.number).toMatch(/^ORD-[A-Z0-9]{8}$/);
  expect((await c.get('/api/v1/account/packages')).body.data.length).toBe(0);
  // list payload has no instructions
  const l = await c.get('/api/v1/account/orders');
  expect(l.text).not.toContain('QA-PRIVATE');
  // other customer cannot read
  const other = await customer('other');
  expect((await other.c.get(`/api/v1/account/orders/${o.id}`)).status).toBe(404);
  expect((await other.c.post(`/api/v1/account/orders/${o.id}/cancel`)).status).toBe(404);
  // item snapshot
  expect(await entCount(o.id)).toBe(0);
});

test('C03 admin confirm: exactly one entitlement set; 10 sequential replays', async () => {
  const { c } = await customer();
  const o = (await buy(c, 'sample-20-tests', { qty: 2 })).body.data;
  const pid = o.payment.id;
  const first = await adm.post(`/api/v1/admin/payments/${pid}/confirm`, { note: 'QA' });
  expect(first.status, first.text).toBe(200);
  expect(first.body.meta.entitlements_granted).toBe(2);
  expect(first.body.data.status).toBe('CONFIRMED');
  for (let i = 0; i < 10; i++) {
    const r = await adm.post(`/api/v1/admin/payments/${pid}/confirm`, {});
    expect(r.status, r.text).toBe(200);
    expect(r.body.meta.already_confirmed).toBe(true);
    expect(r.body.meta.entitlements_granted).toBe(0);
  }
  expect(await entCount(o.id)).toBe(2);
  const pk2 = (await c.get('/api/v1/account/packages')).body.data;
  expect(pk2.length).toBe(2);
  const ov = (await c.get('/api/v1/account/overview')).body.data;
  expect(JSON.stringify(ov)).toContain('40'); // 2 x 20 tests remaining summed
  expect((await c.get(`/api/v1/account/orders/${o.id}`)).body.data.status).toBe('CONFIRMED');
});

test('C04 parallel confirm (admin API + webhook, multiple server processes): exactly one entitlement set', async () => {
  const { c } = await customer();
  const o = (await buy(c, 'sample-20-tests', { qty: 3, method: 'test' })).body.data;
  const pid = o.payment.id;
  const bases = [BASE, ...EXTRA.map((p) => `http://127.0.0.1:${p}`)];
  const clients: Client[] = [];
  for (let i = 0; i < 12; i++) { const a = await newClient(bases[i % bases.length]); const lr = await a.login(ADMIN.email, ADMIN.password); expect(lr.status).toBe(200); clients.push(a); }
  const evBody = (n: number) => JSON.stringify({ event_id: `evt-par-${pid}-${n}`, type: 'payment.succeeded', payment_id: pid });
  const reqs: Promise<Res>[] = [];
  clients.forEach((a, i) => {
    if (i < 8) reqs.push(a.post(`/api/v1/admin/payments/${pid}/confirm`, {}));
  });
  for (let i = 0; i < 8; i++) {
    const b = evBody(i);
    reqs.push(clients[i % clients.length].ctx.fetch(`${bases[i % bases.length]}/api/v1/webhooks/payments/test`, { method: 'POST', headers: sign(b), data: b }).then(async (r) => ({ status: r.status(), body: await r.json().catch(() => null), headers: {}, text: '' })));
  }
  const res = await Promise.all(reqs);
  console.log('parallel statuses', res.map((r) => r.status).join(','), 'servers', bases.length);
  for (const r of res) expect([200, 409, 429, 500]).toContain(r.status); // 500 = SQLite 'database is locked' under multi-process contention (reported as a finding)
  expect(res.filter((r) => r.status === 200).length).toBeGreaterThan(0);
  expect(await entCount(o.id)).toBe(3);
  const n = tinker(`echo DB::table("entitlements")->count();`); console.log("total entitlements in db", n);
});

test('C05 entitlement types A,B,C,D,unlimited: remaining tests and expiry', async () => {
  const cases: [string, (e: any) => void][] = [
    ['sample-5-tests', (e) => { expect(e.tests_total ?? e.tests?.total).toBe(5); }],
    ['sample-monthly-1', (e) => { expect(e.expires_at).toBeTruthy(); }],
    ['sample-yearly-1', (e) => { expect(e.expires_at).toBeTruthy(); }],
    ['sample-hybrid-10-1m', (e) => { expect(e.expires_at).toBeTruthy(); }],
    ['sample-hybrid-unlimited-1y', (e) => { expect(e.expires_at).toBeTruthy(); }],
  ];
  for (const [slug, check] of cases) {
    const { c } = await customer('t');
    const o = (await buy(c, slug)).body.data;
    expect((await c.get('/api/v1/account/packages')).body.data.length, slug).toBe(0);
    const cf = await adm.post(`/api/v1/admin/payments/${o.payment.id}/confirm`, {});
    expect(cf.status, cf.text).toBe(200);
    const list = (await c.get('/api/v1/account/packages')).body.data;
    expect(list.length, slug).toBe(1);
    console.log('ENT', slug, JSON.stringify(list[0]));
    check(list[0]);
    expect(list[0].status).toBe('ACTIVE');
  }
});

test('C06 test provider: complete test payment, replay, failure outcome, other user', async () => {
  const { c } = await customer();
  const o = (await buy(c, 'sample-5-tests', { method: 'test' })).body.data;
  expect(o.payment.is_test).toBe(true);
  const other = await customer('other');
  expect((await other.c.post(`/api/v1/payments/${o.payment.id}/test-complete`, { outcome: 'success' })).status).toBe(404);
  const r = await c.post(`/api/v1/payments/${o.payment.id}/test-complete`, { outcome: 'success' });
  expect(r.status, r.text).toBe(200);
  expect(r.body.data.status).toBe('CONFIRMED');
  const r2 = await c.post(`/api/v1/payments/${o.payment.id}/test-complete`, { outcome: 'success' });
  expect(r2.status).toBe(200);
  expect(await entCount(o.id)).toBe(1);
  expect((await c.post(`/api/v1/payments/${o.payment.id}/test-complete`, { outcome: 'bogus' })).status).toBe(422);
  // failure path
  const o2 = (await buy(c, 'sample-5-tests', { method: 'test' })).body.data;
  const f = await c.post(`/api/v1/payments/${o2.payment.id}/test-complete`, { outcome: 'failure' });
  expect(f.status, f.text).toBe(200);
  expect(f.body.data.payment.status).toBe('FAILED');
  expect(f.body.data.status).toBe('PENDING');
  // manual payment is not test-completable
  const o3 = (await buy(c, 'sample-5-tests', { method: 'manual' })).body.data;
  expect((await c.post(`/api/v1/payments/${o3.payment.id}/test-complete`, {})).status).toBe(404);
});

test('C07 webhook: signature, replay, tolerance, amount mismatch', async () => {
  const { c } = await customer();
  const o = (await buy(c, 'sample-5-tests', { method: 'test' })).body.data;
  const g = await newClient();
  const send = (b: string, h: Record<string, string>) => g.ctx.fetch('/api/v1/webhooks/payments/test', { method: 'POST', headers: h, data: b });
  const evt = uniq('evt');
  const body = JSON.stringify({ event_id: evt, type: 'payment.succeeded', payment_id: o.payment.id, amount: 1, currency: 'USD' });
  expect((await send(body, { 'Content-Type': 'application/json' })).status()).toBe(401);
  expect((await send(body, sign(body, undefined, 'wrong'))).status()).toBe(401);
  expect((await send(body, sign(body, Math.floor(Date.now() / 1000) - 4000))).status()).toBe(401);
  const mm = await send(body, sign(body));
  expect(mm.status()).toBe(422); // amount mismatch
  const body2 = JSON.stringify({ event_id: uniq('evt'), type: 'payment.succeeded', payment_id: o.payment.id, amount: o.payment.amount.amount, currency: 'USD' });
  const ok = await send(body2, sign(body2));
  expect(ok.status()).toBe(200);
  expect((await ok.json()).data.status).toBe('processed');
  const dup = await send(body2, sign(body2));
  expect((await dup.json()).data.status).toBe('duplicate');
  expect(await entCount(o.id)).toBe(1);
  expect((await g.ctx.fetch('/api/v1/webhooks/payments/manual', { method: 'POST', headers: sign(body2), data: body2 })).status()).toBe(404);
  expect((await g.ctx.fetch('/api/v1/webhooks/payments/nope', { method: 'POST', headers: sign(body2), data: body2 })).status()).toBe(404);
});

test('C08 customer cancels own pending order; idempotent; paid order not cancellable; admin cancel', async () => {
  const { c } = await customer();
  const o = (await buy(c, 'sample-5-tests')).body.data;
  const r = await c.post(`/api/v1/account/orders/${o.id}/cancel`);
  expect(r.status, r.text).toBe(200);
  expect(r.body.data.status).toBe('CANCELLED');
  expect(r.body.data.payment.status).toBe('CANCELLED');
  expect((await c.post(`/api/v1/account/orders/${o.id}/cancel`)).status).toBe(200);
  // confirming a cancelled payment is refused
  const cf = await adm.post(`/api/v1/admin/payments/${o.payment.id}/confirm`, {});
  expect(cf.status).toBe(409);
  expect(await entCount(o.id)).toBe(0);
  const p = (await buy(c, 'sample-5-tests')).body.data;
  await adm.post(`/api/v1/admin/payments/${p.payment.id}/confirm`, {});
  const rr = await c.post(`/api/v1/account/orders/${p.id}/cancel`);
  expect(rr.status).toBe(409);
  expect(rr.body.reason).toBe('order_not_cancellable');
  // admin cancel
  const q = (await buy(c, 'sample-5-tests')).body.data;
  const ac = await adm.post(`/api/v1/admin/orders/${q.id}/cancel`, { reason: 'qa' });
  expect(ac.status, ac.text).toBe(200);
  expect(ac.body.data.status).toBe('CANCELLED');
  expect((await adm.post(`/api/v1/admin/orders/${p.id}/cancel`, {})).status).toBe(409);
});

test('C09 refund: full revokes entitlements; partial unsupported; consumed needs decision; allow_consumed', async () => {
  const { c } = await customer();
  const o = (await buy(c, 'sample-5-tests')).body.data;
  await adm.post(`/api/v1/admin/payments/${o.payment.id}/confirm`, {});
  expect((await adm.post(`/api/v1/admin/orders/${o.id}/refund`, { amount: 100 })).status).toBe(409);
  const pr = await adm.post(`/api/v1/admin/orders/${o.id}/refund`, { amount: 100 });
  expect(pr.body.reason).toBe('partial_refund_unsupported');
  expect((await adm.post(`/api/v1/admin/orders/${o.id}/refund`, { amount: 99999999 })).status).toBe(422);
  expect((await adm.post(`/api/v1/admin/orders/${o.id}/refund`, { amount: 0 })).status).toBe(422);
  const rf = await adm.post(`/api/v1/admin/orders/${o.id}/refund`, { reason: 'qa full' });
  expect(rf.status, rf.text).toBe(200);
  expect(rf.body.data.status).toBe('REFUNDED');
  expect(rf.body.meta.entitlements_revoked).toBe(1);
  const mine = (await c.get('/api/v1/account/packages')).body.data;
  console.log('after refund', JSON.stringify(mine));
  expect(mine.every((e: any) => e.status !== 'ACTIVE')).toBe(true);
  const again = await adm.post(`/api/v1/admin/orders/${o.id}/refund`, {});
  expect(again.status).toBe(200);
  expect(again.body.meta.outcome).toBe('ignored');
  // consumed
  const cu = await customer();
  const o2 = (await buy(cu.c, 'sample-5-tests')).body.data;
  await adm.post(`/api/v1/admin/payments/${o2.payment.id}/confirm`, {});
  const uid = tinker(`echo App\\Models\\User::where("email","${cu.email}")->value("id");`);
  const cons = tinker(`$u=App\\Models\\User::find(${uid}); try { app(App\\Services\\Entitlements\\EntitlementService::class)->consume($u, "*"); echo "consumed"; } catch (\\Throwable $e) { echo get_class($e).":".$e->getMessage(); }`);
  expect(cons).toBe('consumed');
  const rc = await adm.post(`/api/v1/admin/orders/${o2.id}/refund`, {});
  expect(rc.status).toBe(409);
  expect(rc.body.reason).toBe('refund_requires_decision');
  const ra = await adm.post(`/api/v1/admin/orders/${o2.id}/refund`, { allow_consumed: true });
  expect(ra.status, ra.text).toBe(200);
  expect(ra.body.data.status).toBe('REFUNDED');
  // refunding unpaid order
  const o3 = (await buy(cu.c, 'sample-5-tests')).body.data;
  const ru = await adm.post(`/api/v1/admin/orders/${o3.id}/refund`, {});
  expect(ru.status).toBe(409);
});

test('C10 idempotency key replay', async () => {
  const { c } = await customer();
  const key = 'qa-idem-' + uniq('k');
  const r1 = await buy(c, 'sample-5-tests', { key });
  expect(r1.status).toBe(201);
  // refill cart, same key
  await c.post('/api/v1/cart/items', { package_id: pk['sample-20-tests'].id, quantity: 1 });
  const r2 = await c.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: true }, { 'Idempotency-Key': key });
  expect(r2.status, r2.text).toBe(200);
  expect(r2.headers['idempotent-replayed']).toBe('true');
  expect(r2.body.data.id).toBe(r1.body.data.id);
  const r3 = await c.post('/api/v1/checkout', { payment_method: 'test', accept_terms: true }, { 'Idempotency-Key': key });
  expect(r3.status).toBe(409);
  expect(r3.body.reason).toBe('idempotency_key_reuse');
  expect((await c.get('/api/v1/account/orders')).body.data.length).toBe(1);
  const bad = await c.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: true }, { 'Idempotency-Key': 'x' });
  expect(bad.status).toBe(422);
  // double submit without key -> empty cart
  await c.del('/api/v1/cart');
  const e = await c.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: true });
  expect(e.status).toBe(409);
  expect(e.body.reason).toBe('empty_cart');
});

test('C11 coupons: percent, limits, expiry, per-user, min order, applies_to, inactive', async () => {
  const code = ('QA' + uniq('c')).toUpperCase().slice(0, 12);
  const mk = async (over: any) => adm.post('/api/v1/admin/coupons', { code: ('QA' + uniq('c')).toUpperCase(), discount_type: 'PERCENT', discount_value: 20, ...over });
  const cp = await adm.post('/api/v1/admin/coupons', { code, description: 'qa', discount_type: 'PERCENT', discount_value: 20, usage_limit_total: 1, usage_limit_per_user: 1 });
  expect(cp.status, cp.text).toBe(201);
  const a = await customer('ca');
  const b = await customer('cb');
  const o = await buy(a.c, 'sample-20-tests', { coupon: code.toLowerCase() });
  expect(o.status, o.text).toBe(201);
  expect(o.body.data.total.amount).toBe(5900 - Math.floor(5900 * 0.2));
  // pending order holds the coupon for same user
  await a.c.del('/api/v1/cart'); await a.c.post('/api/v1/cart/items', { package_id: pk['sample-20-tests'].id });
  const again = await a.c.post('/api/v1/cart/coupon', { code });
  console.log('same-user second pending use ->', again.status, again.text.slice(0, 200));
  expect([422]).toContain(again.status);
  // admin confirm -> redeemed; other user hits total limit of 1
  await adm.post(`/api/v1/admin/payments/${o.body.data.payment.id}/confirm`, {});
  await b.c.del('/api/v1/cart'); await b.c.post('/api/v1/cart/items', { package_id: pk['sample-20-tests'].id });
  const lim = await b.c.post('/api/v1/cart/coupon', { code });
  expect(lim.status, lim.text).toBe(422);
  expect(lim.body.errors?.code ?? lim.body.errors).toBeTruthy();
  // paid user cannot reuse
  const au = await a.c.post('/api/v1/cart/coupon', { code });
  expect(au.status).toBe(422);
  // refund releases the redemption
  await adm.post(`/api/v1/admin/orders/${o.body.data.id}/refund`, {});
  const rel = await b.c.post('/api/v1/cart/coupon', { code });
  expect(rel.status, rel.text).toBe(200);
  // expired / not started / disabled / min order
  const exp = await mk({ starts_at: '2020-01-01T00:00:00Z', ends_at: '2020-02-01T00:00:00Z' });
  expect(exp.status, exp.text).toBe(201);
  expect((await b.c.post('/api/v1/cart/coupon', { code: exp.body.data.code })).status).toBe(422);
  const fut = await mk({ starts_at: '2099-01-01T00:00:00Z', ends_at: '2099-02-01T00:00:00Z' });
  expect((await b.c.post('/api/v1/cart/coupon', { code: fut.body.data.code })).status).toBe(422);
  const dis = await mk({ is_active: false });
  expect((await b.c.post('/api/v1/cart/coupon', { code: dis.body.data.code })).status).toBe(422);
  const min = await mk({ min_order_amount: 999999 });
  expect((await b.c.post('/api/v1/cart/coupon', { code: min.body.data.code })).status).toBe(422);
  const other = await mk({ applies_to_package_ids: [pk['sample-monthly-1'].id] });
  expect((await b.c.post('/api/v1/cart/coupon', { code: other.body.data.code })).status).toBe(422);
  expect((await b.c.post('/api/v1/cart/coupon', { code: 'NOPE-NOPE' })).status).toBe(422);
  // fixed > price never below 0 and 100% -> total 0, still PENDING
  const full = await mk({ discount_type: 'PERCENT', discount_value: 100 });
  const bb = await customer('cf');
  const fo = await buy(bb.c, 'sample-5-tests', { coupon: full.body.data.code });
  expect(fo.status, fo.text).toBe(201);
  expect(fo.body.data.total.amount).toBe(0);
  expect(fo.body.data.status).toBe('PENDING');
  expect((await bb.c.get('/api/v1/account/packages')).body.data.length).toBe(0);
  const fx = await mk({ discount_type: 'FIXED', discount_value: 999999 });
  const cc = await customer('cx');
  const fxo = await buy(cc.c, 'sample-5-tests', { coupon: fx.body.data.code });
  expect(fxo.body.data.total.amount).toBe(0);
  // coupon in use cannot be deleted; unused can
  expect((await adm.del(`/api/v1/admin/coupons/${cp.body.data.id}`)).status).toBe(409);
  expect((await adm.del(`/api/v1/admin/coupons/${min.body.data.id}`)).status).toBe(204);
  // guests have no coupon endpoint
  expect((await (await newClient()).post('/api/v1/cart/coupon', { code })).status).toBe(401);
});

test('C12 cart rules: max quantity, subscription cap, unavailable packages, cross-user items, merge', async () => {
  const { c } = await customer();
  let r = await c.post('/api/v1/cart/items', { package_id: pk['sample-5-tests'].id, quantity: 99 });
  expect(r.status).toBe(200);
  expect(r.body.data.items[0].quantity).toBe(5);
  expect(r.body.adjusted.length).toBe(1);
  r = await c.post('/api/v1/cart/items', { package_id: pk['sample-monthly-1'].id, quantity: 4 });
  expect(r.body.data.items.find((i: any) => i.package.slug === 'sample-monthly-1').quantity).toBe(1);
  // draft and inactive are 422
  const all = (await adm.get('/api/v1/admin/packages?per_page=50&status=DRAFT')).body.data;
  r = await c.post('/api/v1/cart/items', { package_id: all[0].id });
  expect(r.status).toBe(422);
  r = await c.post('/api/v1/cart/items', { package_id: 999999 });
  expect(r.status).toBe(422);
  // foreign item
  const o = await customer('o2');
  const mine = (await c.get('/api/v1/cart')).body.data.items[0].id;
  expect((await o.c.patch(`/api/v1/cart/items/${mine}`, { quantity: 1 })).status).toBe(404);
  expect((await o.c.del(`/api/v1/cart/items/${mine}`)).status).toBe(404);
  // merge
  const m = await o.c.post('/api/v1/cart/merge', { items: [{ slug: 'sample-20-tests', quantity: 2 }, { slug: 'sample-draft', quantity: 1 }, { package_id: pk['sample-20-tests'].id, quantity: 1 }] });
  expect(m.status, m.text).toBe(200);
  expect(m.body.dropped.length).toBe(1);
  const m2 = await o.c.post('/api/v1/cart/merge', { items: [{ slug: 'sample-20-tests', quantity: 2 }] });
  expect(m2.body.data.items.find((i: any) => i.package.slug === 'sample-20-tests').quantity).toBe(2);
  // guest
  const g = await newClient();
  expect((await g.get('/api/v1/cart')).status).toBe(401);
  // unverified cannot checkout
  const email = `${uniq('unv')}@example.test`;
  makeUser(email, { verified: false });
  const u = await loggedIn(email, PW);
  await u.post('/api/v1/cart/items', { package_id: pk['sample-5-tests'].id });
  const ch = await u.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: true });
  expect(ch.status).toBe(403);
});

test('C13 snapshot: package edit/archive does not change a past order or entitlement; storefront reflects', async () => {
  const slug = uniq('snap');
  const cr = await adm.post('/api/v1/admin/packages', { name: 'QA Snapshot Pack', slug, short_description: 'qa pack', type: 'TEST_QUANTITY', price_amount: 1234, tests_total: 7, status: 'ACTIVE', is_featured: true, features: [{ label: 'F1' }] });
  expect(cr.status, cr.text).toBe(201);
  const id = cr.body.data.id;
  const g = await newClient();
  expect((await g.get(`/api/v1/packages/${slug}`)).status).toBe(200);
  expect((await g.get('/api/v1/packages?per_page=50')).text).toContain(slug);
  expect((await g.get('/api/v1/sitemap-data')).text).toContain(slug);
  const { c } = await customer();
  pk[slug] = cr.body.data;
  const o = (await buy(c, slug)).body.data;
  await adm.post(`/api/v1/admin/payments/${o.payment.id}/confirm`, {});
  const up = await adm.patch(`/api/v1/admin/packages/${id}`, { name: 'Renamed', price_amount: 9999, tests_total: 99 });
  expect(up.status, up.text).toBe(200);
  const od = (await c.get(`/api/v1/account/orders/${o.id}`)).body.data;
  expect(od.total.amount).toBe(1234);
  expect(JSON.stringify(od)).toContain('QA Snapshot Pack');
  expect(JSON.stringify(od)).not.toContain('Renamed');
  const ents = (await c.get('/api/v1/account/packages')).body.data;
  expect(JSON.stringify(ents)).toContain('7');
  expect((await g.get(`/api/v1/packages/${slug}`)).body.data.price.amount).toBe(9999);
  // archive
  expect((await adm.del(`/api/v1/admin/packages/${id}`)).status).toBe(200);
  expect((await g.get(`/api/v1/packages/${slug}`)).status).toBe(404);
  expect((await g.get('/api/v1/packages?per_page=50')).text).not.toContain(slug);
  expect((await g.get('/api/v1/sitemap-data')).text).not.toContain(slug);
  expect((await c.get(`/api/v1/account/orders/${o.id}`)).status).toBe(200);
  expect((await c.get('/api/v1/account/packages')).body.data.length).toBe(1);
  // cart item for archived package unavailable
  const r = await c.post('/api/v1/cart/items', { package_id: id });
  expect(r.status).toBe(422);
  // restore
  expect((await adm.post(`/api/v1/admin/packages/${id}/restore`, {})).status).toBe(200);
  expect((await g.get(`/api/v1/packages/${slug}`)).status).toBe(200);
  // audit
  const al = await adm.get(`/api/v1/admin/audit-logs?subject_type=Package&subject_id=${id}`);
  const acts = al.body.data.map((x: any) => x.action);
  expect(acts).toEqual(expect.arrayContaining(['package.created', 'package.updated', 'package.archived', 'package.restored']));
  const upd = al.body.data.find((x: any) => x.action === 'package.updated');
  expect(upd.before).toBeTruthy(); expect(upd.after).toBeTruthy();
  // validation
  expect((await adm.post('/api/v1/admin/packages', { name: 'x', type: 'MONTHLY', price_amount: 100, status: 'ACTIVE', short_description: 'abc' })).status).toBe(422);
  expect((await adm.post('/api/v1/admin/packages', { name: 'QA Z', short_description: 'abc', type: 'TEST_QUANTITY', price_amount: 0, tests_total: 3, status: 'ACTIVE' })).status).toBe(422);
  expect((await adm.post('/api/v1/admin/packages', { name: 'QA <b>Z</b>', short_description: 'abc', type: 'TEST_QUANTITY', price_amount: 100, tests_total: 3, status: 'DRAFT', currency: 'EUR', role: 'ADMIN' })).status).toBe(201);
});
