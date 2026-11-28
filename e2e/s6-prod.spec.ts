import { test, expect } from '@playwright/test';
import crypto from 'crypto';
import { loggedIn, admin, uniq, PW, newClient, ADMIN } from './s6-lib';
import { makeUser, resetThrottle } from './s3-helpers';

// Requires a second server on :8010 started with APP_ENV=production APP_DEBUG=false (same temp DB, test provider flag still ON).
const PROD = 'http://127.0.0.1:8010';
test.setTimeout(120000);

test('PROD: test provider unavailable and not listed under APP_ENV=production', async () => {
  resetThrottle();
  const email = `${uniq('pr')}@example.test`;
  makeUser(email);
  const dev = await loggedIn(email, PW);
  const pk = (await dev.get('/api/v1/packages?per_page=50')).body.data.find((p: any) => p.slug === 'sample-5-tests');
  await dev.post('/api/v1/cart/items', { package_id: pk.id });
  const o = (await dev.post('/api/v1/checkout', { payment_method: 'test', accept_terms: true })).body.data; // created on the dev server
  expect(o.payment.is_test).toBe(true);

  const pm = await (await newClient(PROD)).get('/api/v1/payment-methods');
  expect(pm.body.data.map((m: any) => m.id)).toEqual(['manual']);

  const p = await loggedIn(email, PW).then(async () => { const c = await newClient(PROD); expect((await c.login(email, PW)).status).toBe(200); return c; });
  expect((await p.post(`/api/v1/payments/${o.payment.id}/test-complete`, { outcome: 'success' })).status).toBe(404);
  await p.post('/api/v1/cart/items', { package_id: pk.id });
  const co = await p.post('/api/v1/checkout', { payment_method: 'test', accept_terms: true });
  expect(co.status, co.text).toBe(422);
  expect(co.body.errors.payment_method).toBeTruthy();
  const body = JSON.stringify({ event_id: uniq('e'), type: 'payment.succeeded', payment_id: o.payment.id });
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', process.env.PAYMENTS_TEST_WEBHOOK_SECRET || 'qa-test-webhook-secret-s6').update(`${ts}.${body}`).digest('hex');
  const g = await newClient(PROD);
  const w = await g.ctx.fetch('/api/v1/webhooks/payments/test', { method: 'POST', headers: { 'X-Webhook-Timestamp': String(ts), 'X-Webhook-Signature': sig, 'Content-Type': 'application/json' }, data: body });
  expect(w.status()).toBe(404);
  // admin confirm of a test-provider payment in production
  const a = await newClient(PROD);
  expect((await a.login(ADMIN.email, ADMIN.password)).status).toBe(200);
  const cf = await a.post(`/api/v1/admin/payments/${o.payment.id}/confirm`, {});
  console.log('prod admin confirm of test payment ->', cf.status, cf.text.slice(0, 200));
  expect(cf.status).toBe(409);
  // debug off: no stack traces
  const err = await g.get('/api/v1/packages/nope');
  expect(err.text).not.toContain('vendor/laravel');
  // dev server still lists test
  void admin;
});
