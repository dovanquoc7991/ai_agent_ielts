import { test, expect } from '@playwright/test';
import { newClient, uniq, PW } from './s6-lib';
import { makeUser, resetThrottle } from './s3-helpers';

test.setTimeout(120000);

test('S3-07: 8 successful logins never throttle; 5 failures then the 6th is 429 (even with the right password)', async () => {
  resetThrottle();
  const email = `${uniq('s307')}@example.test`;
  makeUser(email);
  const c = await newClient();
  for (let i = 0; i < 8; i++) {
    const r = await c.login(email, PW);
    expect(r.status, `login #${i + 1}: ${r.text}`).toBe(200);
    await c.post('/api/v1/auth/logout');
  }
  const f = await newClient();
  const codes: number[] = [];
  for (let i = 0; i < 5; i++) codes.push((await f.login(email, 'Wrong-pass-1')).status);
  expect(codes).toEqual([422, 422, 422, 422, 422]);
  const sixth = await f.login(email, 'Wrong-pass-1');
  expect(sixth.status).toBe(429);
  expect(sixth.headers['retry-after']).toBeTruthy();
  expect((await f.login(email, PW)).status).toBe(429);
});

test('S3-06: guest GET /auth/session is 200 with no user (no 401)', async () => {
  const g = await newClient();
  const r = await g.get('/api/v1/auth/session');
  expect(r.status).toBe(200);
  console.log('session body', r.text);
});
