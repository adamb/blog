import { validateEmail } from '../../functions/lib/email-service.js';
import { getVerificationTemplate, getWelcomeTemplate, getNewsletterTemplate } from './templates.js';

// Service binding only. The Worker controls both the sender and link origin.
export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    const kind = new URL(request.url).pathname;
    const { email, token, ip, subject, content } = await request.json();
    const newsletter = kind === '/newsletter' && env.BLOG_ORIGIN === 'https://blog.beguelin.com';
    if (!validateEmail(email) || (!/^[a-f0-9]{64}$/.test(token) && !(newsletter && token === 'test-token'))) {
      return new Response(null, { status: 400 });
    }
    const action = kind === '/verify' ? 'verify' : 'unsubscribe';
    const link = new URL('/api/' + action, env.BLOG_ORIGIN);
    link.searchParams.set('token', token);
    link.searchParams.set('email', email);
    let message;
    if (kind === '/verify') {
      const limit = await env.SIGNUPS.limit({ key: ip || 'unknown' });
      if (!limit.success) return new Response(null, { status: 429 });
      message = getVerificationTemplate(email, link.href);
    } else if (kind === '/welcome') {
      message = getWelcomeTemplate(email, link.href);
    } else if (newsletter && subject && content) {
      message = getNewsletterTemplate(email, subject, content, link.href);
    } else {
      return new Response(null, { status: 400 });
    }
    try {
      const { messageId } = await env.EMAIL.send({
        from: { name: "Adam's Blog", email: 'newsletter@notify.beguelin.com' },
        ...message
      });
      if (messageId) return Response.json({ messageId });
    } catch {
      // Never return provider details or log subscriber addresses and tokens.
    }
    return new Response(null, { status: 502 });
  }
};
