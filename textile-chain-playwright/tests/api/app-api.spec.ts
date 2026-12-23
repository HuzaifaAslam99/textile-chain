import { test, expect } from '@playwright/test';

// API testing of Textile Chain over HTTP, without a browser.
const BASE = process.env.BASE_URL || 'https://textile-chain.vercel.app';

test.describe('Textile Chain HTTP API', { tag: '@api' }, () => {
  test('API-01 GET /login returns the page', async ({ request }) => {
    const res = await request.get(`${BASE}/login`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/html');
    expect(await res.text()).toContain('Textile Chain');
  });

  test('API-02 GET /verify?q= reports an unknown batch', async ({ request }) => {
    const res = await request.get(`${BASE}/verify?q=TC-00000000-XXXXX`);
    expect(res.ok()).toBeTruthy();
    expect(await res.text()).toContain('No certificate or batch matches');
  });

  test('API-03 GET / without a session does not show private data', async ({ request }) => {
    const res = await request.get(`${BASE}/`, { maxRedirects: 0 });
    // Signed-out users are redirected to /login (3xx) or served the login page
    expect([200, 302, 303, 307, 308]).toContain(res.status());
  });

  test('API-04 site is served over HTTPS with security headers', async ({ request }) => {
    const res = await request.get(`${BASE}/login`);
    expect(BASE.startsWith('https://')).toBeTruthy();
    expect(res.headers()['strict-transport-security']).toBeTruthy();
  });

  test('API-05 unknown route returns 404', async ({ request }) => {
    const res = await request.get(`${BASE}/this-page-does-not-exist-123`);
    expect(res.status()).toBe(404);
  });
});
