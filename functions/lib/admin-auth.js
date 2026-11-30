// Shared authentication, signed session cookie, and HTML escaping helpers for admin routes.
// Requires the Cloudflare Pages secret ADMIN_PASSWORD to be configured.

const COOKIE_NAME = 'admin_session';
const SESSION_TTL_SECONDS = 3600; // 1 hour
const SESSION_CONTEXT = 'blog-admin-session-v1';

export const ADMIN_SECURITY_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
};

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqualBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Bytes(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(digest);
}

export function getAdminPassword(env) {
  const pwd = env?.ADMIN_PASSWORD;
  return typeof pwd === 'string' && pwd.length > 0 ? pwd : null;
}

export async function verifyPassword(submitted, env) {
  const expected = getAdminPassword(env);
  if (!expected || typeof submitted !== 'string' || submitted.length === 0) {
    return false;
  }
  const [a, b] = await Promise.all([sha256Bytes(submitted), sha256Bytes(expected)]);
  return constantTimeEqualBytes(a, b);
}

async function getSigningKey(env) {
  const secret = env?.ADMIN_SESSION_SECRET || getAdminPassword(env);
  if (!secret) return null;
  const keyMaterial = new TextEncoder().encode(`${SESSION_CONTEXT}:${secret}`);
  return crypto.subtle.importKey(
    'raw',
    keyMaterial,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function signPayload(payload, env) {
  const key = await getSigningKey(env);
  if (!key) return null;
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return toHex(sig);
}

export async function createSessionToken(env, nowMs = Date.now()) {
  const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);
  const nonce = toHex(nonceBytes);
  const payload = `${exp}.${nonce}`;
  const sig = await signPayload(payload, env);
  if (!sig) return null;
  return `${payload}.${sig}`;
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const name = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      cookies[name] = val;
    }
  }
  return cookies;
}

export async function isAuthenticated(request, env, nowMs = Date.now()) {
  if (!getAdminPassword(env)) {
    return false;
  }
  const cookies = parseCookies(request.headers.get('Cookie'));
  const token = cookies[COOKIE_NAME];
  if (!token) return false;

  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, providedSig] = parts;
  if (!/^\d+$/.test(expStr) || !/^[0-9a-f]{32}$/i.test(nonce)) return false;

  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Math.floor(nowMs / 1000)) {
    return false;
  }

  const expectedSig = await signPayload(`${expStr}.${nonce}`, env);
  if (!expectedSig) return false;

  return constantTimeEqualBytes(fromHex(providedSig), fromHex(expectedSig));
}

export function buildSessionCookie(token, requestUrl) {
  let isHttps = true;
  try {
    isHttps = new URL(requestUrl).protocol === 'https:';
  } catch {
    isHttps = true;
  }
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(requestUrl) {
  let isHttps = true;
  try {
    isHttps = new URL(requestUrl).protocol === 'https:';
  } catch {
    isHttps = true;
  }
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function sanitizeNextPath(nextPath, fallback = '/admin') {
  if (typeof nextPath !== 'string') return fallback;
  // Allow only strict ASCII same-origin /admin or /admin-migrate paths (prevents open redirects & header errors)
  if (/^\/admin(?:-migrate|(?:\/[A-Za-z0-9._~/-]*)?)(?:\?[A-Za-z0-9._~=&%-]*)?$/.test(nextPath)) {
    return nextPath;
  }
  return fallback;
}

const LOGIN_RATE_LIMIT_MAX = 10;
const LOGIN_RATE_LIMIT_WINDOW_SECONDS = 900; // 15 minutes

function loginRateLimitKey(request, nowMs = Date.now()) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const bucket = Math.floor(nowMs / (LOGIN_RATE_LIMIT_WINDOW_SECONDS * 1000));
  return `ratelimit:admin_login:${ip}:${bucket}`;
}

export async function isLoginRateLimited(request, env, nowMs = Date.now()) {
  if (!env?.VISIT_LOG) return false;
  try {
    const raw = await env.VISIT_LOG.get(loginRateLimitKey(request, nowMs));
    const attempts = Number.parseInt(raw || '0', 10);
    return Number.isFinite(attempts) && attempts >= LOGIN_RATE_LIMIT_MAX;
  } catch {
    return false;
  }
}

export async function recordFailedLogin(request, env, nowMs = Date.now()) {
  if (!env?.VISIT_LOG) return;
  try {
    const key = loginRateLimitKey(request, nowMs);
    const raw = await env.VISIT_LOG.get(key);
    const attempts = Number.parseInt(raw || '0', 10);
    const next = (Number.isFinite(attempts) ? attempts : 0) + 1;
    await env.VISIT_LOG.put(key, String(next), { expirationTtl: LOGIN_RATE_LIMIT_WINDOW_SECONDS });
  } catch {
    // Non-fatal
  }
}

export function adminNotConfiguredResponse() {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="robots" content="noindex, nofollow">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Admin Not Configured - Adam's Blog</title>
  <style>
    body { font-family: Arial, sans-serif; background: #0a0a1a; color: #e0e0e0; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; }
    .box { background: rgba(255, 100, 100, 0.08); border: 1px solid #ff6464; border-radius: 8px; padding: 2rem; max-width: 480px; text-align: center; }
    h1 { color: #ff6464; margin-top: 0; }
    code { background: #1a1a2e; color: #00f2ff; padding: 0.15rem 0.4rem; border-radius: 3px; }
    a { color: #00f2ff; text-decoration: none; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Admin Not Configured</h1>
    <p>Set the <code>ADMIN_PASSWORD</code> secret in Cloudflare Pages environment variables to enable admin access.</p>
    <p><a href="/">← Back to Blog</a></p>
  </div>
</body>
</html>`,
    {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        ...ADMIN_SECURITY_HEADERS,
      },
    }
  );
}

export function generateLoginPage(errorMessage = '', nextPath = '/admin', status = 200) {
  const safeNext = sanitizeNextPath(nextPath, '/admin');
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="robots" content="noindex, nofollow">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Admin Login - Adam's Blog</title>
  <style>
    body {
      font-family: Arial, sans-serif;
      background: #0a0a1a;
      color: #e0e0e0;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
      margin: 0;
    }
    .login-container {
      background: rgba(0, 242, 255, 0.05);
      border: 1px solid #334;
      border-radius: 8px;
      padding: 2rem;
      max-width: 400px;
      width: 100%;
    }
    h1 {
      color: #00f2ff;
      text-align: center;
      margin-bottom: 1.5rem;
    }
    .form-group {
      margin-bottom: 1rem;
    }
    label {
      display: block;
      margin-bottom: 0.5rem;
      color: #e0e0e0;
    }
    input[type="password"] {
      width: 100%;
      padding: 0.75rem;
      border: 1px solid #334;
      border-radius: 4px;
      background: #1a1a2e;
      color: #e0e0e0;
      font-size: 1rem;
      box-sizing: border-box;
    }
    input[type="password"]:focus {
      outline: none;
      border-color: #00f2ff;
      box-shadow: 0 0 5px rgba(0, 242, 255, 0.3);
    }
    .login-btn {
      width: 100%;
      background: #1a1a2e;
      color: #e0e0e0;
      border: 1px solid #334;
      padding: 0.75rem;
      border-radius: 4px;
      cursor: pointer;
      font-size: 1rem;
      transition: all 0.2s ease;
    }
    .login-btn:hover {
      background: rgba(0, 242, 255, 0.1);
      border-color: #00f2ff;
      color: #00f2ff;
    }
    .error {
      background: rgba(255, 100, 100, 0.1);
      color: #ff6464;
      border: 1px solid #ff6464;
      padding: 0.75rem;
      border-radius: 4px;
      margin-bottom: 1rem;
      text-align: center;
    }
    .back-link {
      text-align: center;
      margin-top: 1rem;
    }
    .back-link a {
      color: #888;
      text-decoration: none;
      font-size: 0.9rem;
    }
    .back-link a:hover {
      color: #00f2ff;
    }
  </style>
</head>
<body>
  <div class="login-container">
    <h1>🔐 Admin Access</h1>
    ${errorMessage ? `<div class="error">${escapeHtml(errorMessage)}</div>` : ''}
    <form method="post" action="/admin?action=login">
      <input type="hidden" name="next" value="${escapeHtml(safeNext)}">
      <div class="form-group">
        <label for="password">Password:</label>
        <input type="password" id="password" name="password" autocomplete="current-password" required autofocus>
      </div>
      <button type="submit" class="login-btn">Login</button>
    </form>
    <div class="back-link">
      <a href="/">← Back to Blog</a>
    </div>
  </div>
</body>
</html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        ...ADMIN_SECURITY_HEADERS,
      },
    }
  );
}

export async function listAllKvKeys(kv, options = {}, maxPages = 100) {
  const allKeys = [];
  const seenCursors = new Set();
  let cursor;
  let pages = 0;
  do {
    const page = await kv.list(cursor ? { ...options, cursor } : options);
    if (!page || !Array.isArray(page.keys)) {
      break;
    }
    allKeys.push(...page.keys);
    pages++;
    const nextCursor = page.list_complete ? undefined : page.cursor;
    if (!nextCursor || seenCursors.has(nextCursor) || pages >= maxPages) {
      break;
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  } while (cursor);
  return allKeys;
}
