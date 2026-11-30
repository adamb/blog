import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { webcrypto } from 'node:crypto';
import { URL as NodeURL } from 'node:url';

import {
  ADMIN_SECURITY_HEADERS,
  createSessionToken,
  escapeHtml,
  isAuthenticated,
  isLoginRateLimited,
  listAllKvKeys,
  recordFailedLogin,
  sanitizeNextPath,
  verifyPassword,
} from '../functions/lib/admin-auth.js';
import { onRequestGet as adminIndexGet, onRequestPost as adminIndexPost } from '../functions/admin/index.js';
import { onRequestGet as subscribersGet, onRequestPost as subscribersPost } from '../functions/admin/subscribers.js';
import { onRequestGet as newsletterGet, onRequestPost as newsletterPost } from '../functions/admin/newsletter.js';
import { onRequestGet as migrateGet, onRequestPost as migratePost } from '../functions/admin-migrate.js';
import { onRequestGet as statsGet } from '../functions/stats.js';
import { onRequestPost as transformPost, onRequestOptions as transformOptions } from '../functions/transform.js';
import { validateEmail } from '../functions/lib/email-service.js';
import { onRequestPost as subscribePost } from '../functions/api/subscribe.js';
import { onRequestGet as verifyGet } from '../functions/api/verify.js';
import { onRequestGet as unsubscribeGet } from '../functions/api/unsubscribe.js';

function makeKv(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      const all = [...store.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .map((name) => ({ name }));
      const start = cursor ? Number(cursor) : 0;
      const slice = all.slice(start, start + limit);
      const next = start + slice.length;
      const list_complete = next >= all.length;
      return {
        keys: slice,
        list_complete,
        cursor: list_complete ? undefined : String(next),
      };
    },
  };
}

function makeFormData(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    get(key) {
      return map.has(key) ? map.get(key) : null;
    },
  };
}

function makeRequest(url, { method = 'GET', headers = {}, jsonBody, formBody, rawBody } = {}) {
  const headerMap = new Map();
  for (const [k, v] of Object.entries(headers)) {
    headerMap.set(k.toLowerCase(), v);
  }
  return {
    url,
    method,
    headers: {
      get(name) {
        return headerMap.get(String(name).toLowerCase()) ?? null;
      },
    },
    async json() {
      if (rawBody !== undefined) {
        return JSON.parse(rawBody);
      }
      if (jsonBody !== undefined) {
        return jsonBody;
      }
      throw new Error('No JSON body');
    },
    async formData() {
      if (formBody !== undefined) {
        return makeFormData(formBody);
      }
      throw new Error('Body is not FormData');
    },
  };
}

let prevCrypto;
let prevURL;

beforeAll(() => {
  prevCrypto = globalThis.crypto;
  prevURL = globalThis.URL;
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
      writable: true,
    });
  }
  Object.defineProperty(globalThis, 'URL', {
    value: NodeURL,
    configurable: true,
    writable: true,
  });
});

afterAll(() => {
  if (prevCrypto !== undefined) {
    Object.defineProperty(globalThis, 'crypto', {
      value: prevCrypto,
      configurable: true,
      writable: true,
    });
  }
  if (prevURL !== undefined) {
    Object.defineProperty(globalThis, 'URL', {
      value: prevURL,
      configurable: true,
      writable: true,
    });
  }
});

describe('admin-auth', () => {
  it('fails closed when ADMIN_PASSWORD is missing', async () => {
    const req = makeRequest('https://blog.beguelin.com/admin?authenticated=true', {
      headers: { Cookie: 'admin_session=authenticated' },
    });
    expect(await verifyPassword('anything', {})).toBe(false);
    expect(await isAuthenticated(req, {})).toBe(false);
  });

  it('rejects legacy cookie, query bypass, forged, expired, and cross-secret tokens', async () => {
    const env = { ADMIN_PASSWORD: 'super-secret-password' };
    const now = 1_700_000_000_000;
    const validToken = await createSessionToken(env, now);
    expect(validToken).toMatch(/^\d+\.[0-9a-f]{32}\.[0-9a-f]{64}$/);

    // Valid token works within TTL
    const okReq = makeRequest('https://blog.beguelin.com/admin', {
      headers: { Cookie: `admin_session=${validToken}` },
    });
    expect(await isAuthenticated(okReq, env, now + 1000)).toBe(true);

    // Expired token fails
    expect(await isAuthenticated(okReq, env, now + 3_700_000)).toBe(false);

    // Legacy static cookie fails
    const legacyReq = makeRequest('https://blog.beguelin.com/admin?authenticated=true', {
      headers: { Cookie: 'admin_session=authenticated' },
    });
    expect(await isAuthenticated(legacyReq, env, now)).toBe(false);

    // Forged expiry fails
    const [, nonce, sig] = validToken.split('.');
    const forgedReq = makeRequest('https://blog.beguelin.com/admin', {
      headers: { Cookie: `admin_session=9999999999.${nonce}.${sig}` },
    });
    expect(await isAuthenticated(forgedReq, env, now)).toBe(false);

    // Signed with different password fails
    const otherToken = await createSessionToken({ ADMIN_PASSWORD: 'different-password' }, now);
    const otherReq = makeRequest('https://blog.beguelin.com/admin', {
      headers: { Cookie: `admin_session=${otherToken}` },
    });
    expect(await isAuthenticated(otherReq, env, now)).toBe(false);
  });

  it('sanitizes next paths against open redirects and non-ASCII headers', () => {
    expect(sanitizeNextPath('/admin')).toBe('/admin');
    expect(sanitizeNextPath('/admin/subscribers')).toBe('/admin/subscribers');
    expect(sanitizeNextPath('/admin-migrate')).toBe('/admin-migrate');
    expect(sanitizeNextPath('/admin/subscribers?action=export')).toBe('/admin/subscribers?action=export');

    expect(sanitizeNextPath('//evil.com')).toBe('/admin');
    expect(sanitizeNextPath('https://evil.com')).toBe('/admin');
    expect(sanitizeNextPath('/\\evil.com')).toBe('/admin');
    expect(sanitizeNextPath('/admin.evil.com')).toBe('/admin');
    expect(sanitizeNextPath('/admin\r\nSet-Cookie: x=1')).toBe('/admin');
    expect(sanitizeNextPath('/admin✓')).toBe('/admin');
    expect(sanitizeNextPath('/')).toBe('/admin');
  });

  it('rate limits failed logins at 10 attempts per 15-minute bucket', async () => {
    const kv = makeKv();
    const env = { ADMIN_PASSWORD: 'pw', VISIT_LOG: kv };
    const req = makeRequest('https://blog.beguelin.com/admin', {
      headers: { 'cf-connecting-ip': '203.0.113.10' },
    });
    const now = 1_700_000_000_000;

    for (let i = 0; i < 9; i++) {
      await recordFailedLogin(req, env, now);
      expect(await isLoginRateLimited(req, env, now)).toBe(false);
    }
    await recordFailedLogin(req, env, now);
    expect(await isLoginRateLimited(req, env, now)).toBe(true);
    // Different IP is unaffected
    const otherReq = makeRequest('https://blog.beguelin.com/admin', {
      headers: { 'cf-connecting-ip': '203.0.113.11' },
    });
    expect(await isLoginRateLimited(otherReq, env, now)).toBe(false);
  });

  it('paginates listAllKvKeys and stops on repeated cursors', async () => {
    const kv = makeKv({ 'k:1': '1', 'k:2': '2', 'k:3': '3' });
    const keys = await listAllKvKeys(kv, { prefix: 'k:', limit: 2 });
    expect(keys.map((k) => k.name)).toEqual(['k:1', 'k:2', 'k:3']);

    const loopingKv = {
      async list() {
        return { keys: [{ name: 'a' }], list_complete: false, cursor: 'stuck' };
      },
    };
    const looped = await listAllKvKeys(loopingKv);
    expect(looped).toEqual([{ name: 'a' }, { name: 'a' }]);
  });
});

describe('admin endpoints & migration', () => {
  const envBase = () => ({
    ADMIN_PASSWORD: 'test-admin-password',
    BLOG_SUBS: makeKv({
      'email:<img src=x onerror=alert(1)>@evil.com': JSON.stringify({
        subscribed: true,
        verified: true,
        subscribedAt: '2026-01-01T00:00:00.000Z',
        verifiedAt: '2026-01-01T00:01:00.000Z',
        unsubscribeToken: 'tok1',
      }),
      'email: =cmd|calc@evil.com': JSON.stringify({
        subscribed: true,
        verified: false,
        subscribedAt: '2026-01-02T00:00:00.000Z',
        unsubscribeToken: 'tok2',
      }),
    }),
    VISIT_LOG: makeKv({
      'visit:2026-01-01T00:00:00.000Z': JSON.stringify({
        ip: '198.51.100.7',
        country: 'US',
        path: '/about',
        ts: '2026-01-01T00:00:00.000Z',
      }),
    }),
  });

  it('blocks unauthenticated access and ?authenticated=true bypass on all admin routes', async () => {
    const env = envBase();

    const idxRes = await adminIndexGet({
      request: makeRequest('https://blog.beguelin.com/admin?authenticated=true'),
      env,
    });
    expect(idxRes.status).toBe(200);
    expect(await idxRes.text()).toContain('Admin Access');
    expect(idxRes.headers.get('x-robots-tag')).toBe(ADMIN_SECURITY_HEADERS['X-Robots-Tag']);

    const subBypass = await subscribersGet({
      request: makeRequest('https://blog.beguelin.com/admin/subscribers?action=export&authenticated=true'),
      env,
    });
    expect(subBypass.status).toBe(200);
    expect(await subBypass.text()).toContain('Admin Access');

    const delBypass = await subscribersPost({
      request: makeRequest('https://blog.beguelin.com/admin/subscribers?action=delete&authenticated=true', {
        method: 'POST',
        formBody: { email: '<img src=x onerror=alert(1)>@evil.com' },
      }),
      env,
    });
    expect(delBypass.status).toBe(401);
    expect(env.BLOG_SUBS.store.has('email:<img src=x onerror=alert(1)>@evil.com')).toBe(true);

    const newsRes = await newsletterPost({
      request: makeRequest('https://blog.beguelin.com/admin/newsletter?authenticated=true', {
        method: 'POST',
        formBody: { subject: 'Hi', content: 'Body' },
      }),
      env,
    });
    expect(newsRes.status).toBe(401);

    const migGet = await migrateGet({
      request: makeRequest('https://blog.beguelin.com/admin-migrate?authenticated=true'),
      env,
    });
    expect(migGet.status).toBe(401);

    const migPost = await migratePost({
      request: makeRequest('https://blog.beguelin.com/admin-migrate', { method: 'POST' }),
      env,
    });
    expect(migPost.status).toBe(401);
  });

  it('returns 400 on malformed non-form POST to login', async () => {
    const env = envBase();
    const res = await adminIndexPost({
      request: makeRequest('https://blog.beguelin.com/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        rawBody: '{"password":"x"}',
      }),
      env,
    });
    expect(res.status).toBe(400);
  });

  it('supports login, XSS escaping, CSV formula neutralization, and subscriber deletion', async () => {
    const env = envBase();

    // Login
    const loginRes = await adminIndexPost({
      request: makeRequest('https://blog.beguelin.com/admin?action=login', {
        method: 'POST',
        formBody: { password: 'test-admin-password', next: '/admin/subscribers' },
      }),
      env,
    });
    expect(loginRes.status).toBe(303);
    expect(loginRes.headers.get('location')).toBe('/admin/subscribers');
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    // Dashboard escapes XSS email
    const dashRes = await subscribersGet({
      request: makeRequest('https://blog.beguelin.com/admin/subscribers', {
        headers: { Cookie: cookie },
      }),
      env,
    });
    const dashHtml = await dashRes.text();
    expect(dashHtml).not.toContain('<img src=x onerror=alert(1)>');
    expect(dashHtml).toContain('&lt;img src=x onerror=alert(1)&gt;@evil.com');

    // CSV export neutralizes leading-whitespace formula trigger
    const csvRes = await subscribersGet({
      request: makeRequest('https://blog.beguelin.com/admin/subscribers?action=export', {
        headers: { Cookie: cookie },
      }),
      env,
    });
    const csv = await csvRes.text();
    expect(csv).toContain('"\' =cmd|calc@evil.com"');

    // Delete works end-to-end
    const delRes = await subscribersPost({
      request: makeRequest('https://blog.beguelin.com/admin/subscribers?action=delete', {
        method: 'POST',
        headers: { Cookie: cookie },
        formBody: { email: '<img src=x onerror=alert(1)>@evil.com' },
      }),
      env,
    });
    expect(delRes.status).toBe(303);
    expect(env.BLOG_SUBS.store.has('email:<img src=x onerror=alert(1)>@evil.com')).toBe(false);
  });

  it('allows authenticated migration POST', async () => {
    const env = envBase();
    const token = await createSessionToken(env);
    const res = await migratePost({
      request: makeRequest('https://blog.beguelin.com/admin-migrate', {
        method: 'POST',
        headers: { Cookie: `admin_session=${token}` },
      }),
      env,
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.visitRecordsProcessed).toBe(1);
  });
});

describe('stats.js security', () => {
  it('escapes HTML, removes visitor IP column, and uses prefixed KV lists', async () => {
    const listPrefixes = [];
    const kv = makeKv({
      schema_version: 'v1',
      total_visits: '1',
      unique_ips_count: '1',
      'path:/<script>alert(1)</script>': '1',
      'country:US': '1',
      'day:2026-01-01': '1',
      'visit:2026-01-01T00:00:00.000Z': JSON.stringify({
        ip: '203.0.113.99',
        country: '<svg onload=alert(1)>',
        path: '/<img src=x onerror=alert(1)>',
        ts: '2026-01-01T00:00:00.000Z',
      }),
    });
    const origList = kv.list.bind(kv);
    kv.list = async (opts = {}) => {
      listPrefixes.push(opts.prefix ?? null);
      return origList(opts);
    };

    const res = await statsGet({ env: { VISIT_LOG: kv } });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');

    const html = await res.text();
    expect(html).not.toContain('203.0.113.99');
    expect(html).not.toContain('<th>IP</th>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<svg onload=alert(1)>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(listPrefixes.sort()).toEqual(['country:', 'day:', 'path:', 'visit:']);
  });
});

describe('transform.js hardening', () => {
  it('rejects arbitrary *.pages.dev origins and missing origin when AI is bound', async () => {
    const env = { AI: { run: async () => 'ok' }, VISIT_LOG: makeKv() };

    const evilOrigin = await transformPost({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'POST',
        headers: { Origin: 'https://evil-site.pages.dev', 'Content-Type': 'application/json' },
        jsonBody: { tone: 'sarcastic', content: 'hello' },
      }),
      env,
    });
    expect(evilOrigin.status).toBe(403);

    const noOrigin = await transformPost({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { tone: 'sarcastic', content: 'hello' },
      }),
      env,
    });
    expect(noOrigin.status).toBe(403);

    const optEvil = await transformOptions({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil-site.pages.dev' },
      }),
    });
    expect(optEvil.status).toBe(403);

    const optAllowed = await transformOptions({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'OPTIONS',
        headers: { Origin: 'https://preview.blog.pages.dev' },
      }),
    });
    expect(optAllowed.status).toBe(204);
    expect(optAllowed.headers.get('access-control-allow-origin')).toBe('https://preview.blog.pages.dev');
  });

  it('validates body, tone, length, and enforces 20/hr uncached rate limit while allowing cache hits', async () => {
    let aiCalls = 0;
    const env = {
      AI: {
        run: async () => {
          aiCalls++;
          return 'Transformed #' + aiCalls;
        },
      },
      VISIT_LOG: makeKv(),
    };

    const badJson = await transformPost({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'POST',
        headers: { Origin: 'https://blog.beguelin.com', 'Content-Type': 'application/json' },
        rawBody: '{bad json',
      }),
      env,
    });
    expect(badJson.status).toBe(400);

    const nullJson = await transformPost({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'POST',
        headers: { Origin: 'https://blog.beguelin.com', 'Content-Type': 'application/json' },
        jsonBody: null,
      }),
      env,
    });
    expect(nullJson.status).toBe(400);

    const badTone = await transformPost({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'POST',
        headers: { Origin: 'https://blog.beguelin.com', 'Content-Type': 'application/json' },
        jsonBody: { tone: 'toString', content: 'hello' },
      }),
      env,
    });
    expect(badTone.status).toBe(400);

    const tooLong = await transformPost({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'POST',
        headers: { Origin: 'https://blog.beguelin.com', 'Content-Type': 'application/json' },
        jsonBody: { tone: 'sarcastic', content: 'a'.repeat(30001) },
      }),
      env,
    });
    expect(tooLong.status).toBe(413);

    // Exhaust 20 uncached AI calls
    for (let i = 0; i < 20; i++) {
      const res = await transformPost({
        request: makeRequest('https://blog.beguelin.com/transform', {
          method: 'POST',
          headers: {
            Origin: 'https://blog.beguelin.com',
            'Content-Type': 'application/json',
            'cf-connecting-ip': '198.51.100.42',
          },
          jsonBody: { tone: 'sarcastic', content: `post body ${i}` },
        }),
        env,
      });
      expect(res.status).toBe(200);
    }

    // 21st uncached call is rate-limited
    const limited = await transformPost({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'POST',
        headers: {
          Origin: 'https://blog.beguelin.com',
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.42',
        },
        jsonBody: { tone: 'sarcastic', content: 'uncached post 21' },
      }),
      env,
    });
    expect(limited.status).toBe(429);

    // Cached content still succeeds
    const cachedHit = await transformPost({
      request: makeRequest('https://blog.beguelin.com/transform', {
        method: 'POST',
        headers: {
          Origin: 'https://blog.beguelin.com',
          'Content-Type': 'application/json',
          'cf-connecting-ip': '198.51.100.42',
        },
        jsonBody: { tone: 'sarcastic', content: 'post body 0' },
      }),
      env,
    });
    expect(cachedHit.status).toBe(200);
    expect(aiCalls).toBe(20);
  });
});

describe('email validation & BLOG_SUBS guards', () => {
  it('accepts normal addresses and rejects XSS payloads', () => {
    expect(validateEmail('test@example.com')).toBe(true);
    expect(validateEmail('user.name+tag@domain.co.uk')).toBe(true);
    expect(validateEmail('simple@domain.org')).toBe(true);

    expect(validateEmail('"><img src=x onerror=alert(1)>@evil.com')).toBe(false);
    expect(validateEmail("a'b@evil.com")).toBe(false);
    expect(validateEmail('a`b@evil.com')).toBe(false);
    expect(validateEmail('a;b@evil.com')).toBe(false);
    expect(validateEmail(`${'a'.repeat(250)}@x.com`)).toBe(false);
  });

  it('returns 503 cleanly when BLOG_SUBS binding is missing', async () => {
    const subRes = await subscribePost({
      request: makeRequest('https://blog.beguelin.com/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { email: 'reader@example.com' },
      }),
      env: {},
    });
    expect(subRes.status).toBe(503);

    const verRes = await verifyGet({
      request: makeRequest('https://blog.beguelin.com/api/verify?token=t&email=reader@example.com'),
      env: {},
    });
    expect(verRes.status).toBe(503);

    const unsubRes = await unsubscribeGet({
      request: makeRequest('https://blog.beguelin.com/api/unsubscribe?token=t&email=reader@example.com'),
      env: {},
    });
    expect(unsubRes.status).toBe(503);
  });
});
