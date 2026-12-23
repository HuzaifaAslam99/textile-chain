import { test, expect } from '@playwright/test';

/*
 * Textile Chain has no public REST API that accepts PUT, PATCH or DELETE:
 * ledger entries are append-only by design, so they can never be edited or deleted.
 * To show all five HTTP methods, these tests use JSONPlaceholder, a public practice API.
 */
const API = 'https://jsonplaceholder.typicode.com';

test.describe('HTTP methods (practice API)', { tag: '@api' }, () => {
  test('API-10 GET reads a resource', async ({ request }) => {
    const res = await request.get(`${API}/posts/1`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('id', 1);
  });

  test('API-11 POST creates a resource', async ({ request }) => {
    const res = await request.post(`${API}/posts`, { data: { title: 'Batch TC-1', body: 'Cotton lot', userId: 1 } });
    expect(res.status()).toBe(201);
    expect(await res.json()).toMatchObject({ title: 'Batch TC-1' });
  });

  test('API-12 PUT replaces a resource', async ({ request }) => {
    const res = await request.put(`${API}/posts/1`, { data: { id: 1, title: 'Replaced', body: 'x', userId: 1 } });
    expect(res.status()).toBe(200);
    expect((await res.json()).title).toBe('Replaced');
  });

  test('API-13 PATCH updates part of a resource', async ({ request }) => {
    const res = await request.patch(`${API}/posts/1`, { data: { title: 'Patched' } });
    expect(res.status()).toBe(200);
    expect((await res.json()).title).toBe('Patched');
  });

  test('API-14 DELETE removes a resource', async ({ request }) => {
    const res = await request.delete(`${API}/posts/1`);
    expect(res.status()).toBe(200);
  });
});
