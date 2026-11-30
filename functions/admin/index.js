import {
  ADMIN_SECURITY_HEADERS,
  adminNotConfiguredResponse,
  buildClearSessionCookie,
  buildSessionCookie,
  createSessionToken,
  generateLoginPage,
  getAdminPassword,
  isAuthenticated,
  isLoginRateLimited,
  recordFailedLogin,
  sanitizeNextPath,
  verifyPassword,
} from '../lib/admin-auth.js';

export async function onRequestGet({ request, env }) {
  if (!getAdminPassword(env)) {
    return adminNotConfiguredResponse();
  }

  const url = new URL(request.url);
  if (!(await isAuthenticated(request, env))) {
    const nextPath = sanitizeNextPath(url.searchParams.get('next'), '/admin');
    return generateLoginPage('', nextPath, 200);
  }

  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="robots" content="noindex, nofollow">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Admin Dashboard - Adam's Blog</title>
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
    .admin-container {
      background: rgba(0, 242, 255, 0.05);
      border: 1px solid #334;
      border-radius: 8px;
      padding: 2rem;
      max-width: 500px;
      width: 100%;
      text-align: center;
    }
    h1 {
      color: #00f2ff;
      margin-bottom: 1.5rem;
    }
    .admin-menu {
      display: grid;
      gap: 1rem;
      margin-bottom: 2rem;
    }
    .admin-link {
      background: #1a1a2e;
      color: #e0e0e0;
      border: 1px solid #334;
      padding: 1rem;
      border-radius: 4px;
      text-decoration: none;
      transition: all 0.2s ease;
      display: block;
    }
    .admin-link:hover {
      background: rgba(0, 242, 255, 0.1);
      border-color: #00f2ff;
      color: #00f2ff;
      transform: translateY(-1px);
    }
    .admin-link h3 {
      margin: 0 0 0.5rem 0;
      font-size: 1.1rem;
    }
    .admin-link p {
      margin: 0;
      font-size: 0.9rem;
      color: #888;
    }
    .logout-form {
      margin-bottom: 1rem;
    }
    .logout-btn {
      background: transparent;
      color: #888;
      border: 1px solid #334;
      padding: 0.4rem 0.9rem;
      border-radius: 4px;
      cursor: pointer;
      font-size: 0.85rem;
    }
    .logout-btn:hover {
      border-color: #ff6464;
      color: #ff6464;
    }
    .back-link {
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
  <div class="admin-container">
    <h1>🔧 Admin Dashboard</h1>
    
    <div class="admin-menu">
      <a href="/admin/subscribers" class="admin-link">
        <h3>📧 Email Subscribers</h3>
        <p>Manage newsletter subscriptions and view subscriber analytics</p>
      </a>

      <a href="/admin/newsletter" class="admin-link">
        <h3>📬 Send Newsletter</h3>
        <p>Compose and send newsletter updates to verified subscribers</p>
      </a>
      
      <a href="/stats" class="admin-link">
        <h3>📊 Site Analytics</h3>
        <p>View blog traffic and post performance statistics</p>
      </a>

      <a href="/admin-migrate" class="admin-link">
        <h3>🛠️ Stats Migration</h3>
        <p>Run or verify KV stats schema migration</p>
      </a>
    </div>

    <form method="post" action="/admin?action=logout" class="logout-form">
      <button type="submit" class="logout-btn">Log out</button>
    </form>
    
    <div class="back-link">
      <a href="/">← Back to Blog</a>
    </div>
  </div>
</body>
</html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        ...ADMIN_SECURITY_HEADERS,
      },
    }
  );
}

export async function onRequestPost({ request, env }) {
  try {
    if (!getAdminPassword(env)) {
      return adminNotConfiguredResponse();
    }

    const url = new URL(request.url);
    const action = url.searchParams.get('action');

    if (action === 'logout') {
      return new Response('', {
        status: 303,
        headers: {
          Location: '/admin',
          'Set-Cookie': buildClearSessionCookie(request.url),
          ...ADMIN_SECURITY_HEADERS,
        },
      });
    }

    let formData;
    try {
      formData = await request.formData();
    } catch {
      return new Response('Invalid form submission', {
        status: 400,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...ADMIN_SECURITY_HEADERS },
      });
    }

    const password = formData.get('password');
    const nextPath = sanitizeNextPath(formData.get('next'), '/admin');

    if (await isLoginRateLimited(request, env)) {
      return generateLoginPage('Too many failed login attempts. Please try again later.', nextPath, 429);
    }

    if (await verifyPassword(password, env)) {
      const token = await createSessionToken(env);
      return new Response('', {
        status: 303,
        headers: {
          Location: nextPath,
          'Set-Cookie': buildSessionCookie(token, request.url),
          ...ADMIN_SECURITY_HEADERS,
        },
      });
    }

    await recordFailedLogin(request, env);
    return generateLoginPage('Invalid password. Please try again.', nextPath, 401);
  } catch (error) {
    console.error('Admin login error:', error);
    return new Response('Internal server error', {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', ...ADMIN_SECURITY_HEADERS },
    });
  }
}
