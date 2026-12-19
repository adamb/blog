import { describe, it, expect, vi } from 'vitest';
import { EmailService, generateToken, validateEmail } from '../functions/lib/email-service.js';
import { getVerificationTemplate, getWelcomeTemplate, getNewsletterTemplate } from '../workers/blog-mail/templates.js';
import worker from '../workers/blog-mail/index.js';
import { onRequestPost as signup } from '../functions/api/subscribe.js';
import { onRequestGet as verify } from '../functions/api/verify.js';
import { onRequestGet as unsubscribe } from '../functions/api/unsubscribe.js';

function fixture() {
  const records = new Map();
  const send = vi.fn().mockResolvedValue({ messageId: 'accepted' });
  const limit = vi.fn().mockResolvedValue({ success: true });
  const mail = { EMAIL: { send }, SIGNUPS: { limit }, BLOG_ORIGIN: 'https://preview.example.com' };
  const env = {
    BLOG_MAIL: { fetch: (url, options) => worker.fetch(new Request(url, options), mail) },
    BLOG_SUBS: { get: key => records.get(key), put: (key, value) => records.set(key, value) }
  };
  const post = () => signup({ env, request: new Request('https://preview.example.com/api/subscribe', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '192.0.2.1' },
    body: JSON.stringify({ email: ' Reader+test@Example.com ' })
  }) });
  return { env, records, send, limit, post, mail };
}

describe('Cloudflare newsletter', () => {
  it('requires confirmation, sends a welcome link and supports unsubscribe and resubscribe', async () => {
    const { env, records, send, post } = fixture();
    const record = () => JSON.parse(records.get('email:reader+test@example.com'));
    expect((await post()).status).toBe(200);
    expect(record().verified).toBe(false);
    expect((await post()).status).toBe(429);
    const confirmation = send.mock.calls[0][0];
    expect(confirmation.to).toBe('reader+test@example.com');
    expect(confirmation.from.email).toBe('newsletter@notify.beguelin.com');
    const link = confirmation.text.match(/https:\/\/preview.example.com\/api\/verify\?\S+/)[0];
    expect((await verify({ env, request: new Request(link) })).status).toBe(200);
    expect(record().verified).toBe(true);
    expect(record().verifyToken).toBeUndefined();
    const remove = send.mock.calls[1][0].text.match(/https:\/\/preview.example.com\/api\/unsubscribe\?\S+/)[0];
    await unsubscribe({ env, request: new Request(remove) });
    expect(record().subscribed).toBe(false);
    expect((await post()).status).toBe(200);
    expect(record().verified).toBe(false);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('fails closed without a binding or provider acceptance', async () => {
    const { env, send, post, records } = fixture();
    send.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('delivery failed'));
    expect((await post()).status).toBe(500);
    expect((await post()).status).toBe(500);
    delete env.BLOG_MAIL;
    expect((await post()).status).toBe(500);
    expect(records.size).toBe(0);
  });

  it('limits signup mail by client IP', async () => {
    const { limit, send, post } = fixture();
    limit.mockResolvedValueOnce({ success: false });
    expect((await post()).status).toBe(429);
    expect(limit).toHaveBeenCalledWith({ key: '192.0.2.1' });
    expect(send).not.toHaveBeenCalled();
  });

  it('only allows newsletter delivery from the production binding', async () => {
    const { env, mail, send } = fixture();
    const service = new EmailService(env);
    const deliver = () => service.sendNewsletterEmail('reader@example.com', 'News', 'Hello', 'a'.repeat(64));
    await expect(deliver()).rejects.toThrow();
    mail.BLOG_ORIGIN = 'https://blog.beguelin.com';
    await expect(deliver()).resolves.toEqual({ success: true, messageId: 'accepted' });
    expect(send.mock.calls[0][0].text).toContain('https://blog.beguelin.com/api/unsubscribe?');
  });

  describe('email templates', () => {
    it('shares the blog branding and preserves encoded links without scripts', () => {
      const url = 'https://blog.beguelin.com/api/verify?token=123&email=a%2Bb%40example.com';
      for (const message of [
        getVerificationTemplate('a+b@example.com', url),
        getWelcomeTemplate('a+b@example.com', url),
        getNewsletterTemplate('a+b@example.com', 'Test <subject>', 'Notes', url)
      ]) {
        expect(message.html).toContain('LAB NOTES / NEWSLETTER');
        expect(message.html).toContain('href="' + url.replace('&', '&amp;') + '"');
        expect(message.html).not.toMatch(/<script|<subject>/i);
        expect(message.text).toContain(url);
      }
    });

    it('should generate verification template with correct structure', () => {
      const template = getVerificationTemplate('test@example.com', 'http://example.com/verify');
      
      expect(template.to).toBe('test@example.com');
      expect(template.subject).toBe('Please verify your email subscription');
      expect(template.text).toContain('http://example.com/verify');
      expect(template.html).toContain('http://example.com/verify');
      expect(template.html).toContain('Verify Email Address');
    });

    it('should generate welcome template with unsubscribe link', () => {
      const template = getWelcomeTemplate('test@example.com', 'http://example.com/unsubscribe');
      
      expect(template.to).toBe('test@example.com');
      expect(template.subject).toBe('Welcome to Adam\'s Blog!');
      expect(template.text).toContain('http://example.com/unsubscribe');
      expect(template.html).toContain('http://example.com/unsubscribe');
    });

    it('should generate newsletter template with custom content', () => {
      const template = getNewsletterTemplate(
        'test@example.com', 
        'Custom Subject', 
        '<h2>Custom Content</h2>', 
        'http://example.com/unsubscribe'
      );
      
      expect(template.to).toBe('test@example.com');
      expect(template.subject).toBe('Custom Subject');
      expect(template.html).toContain('<h2>Custom Content</h2>');
      expect(template.html).toContain('http://example.com/unsubscribe');
    });
  });
});

describe('generateToken', () => {
  it('should generate a 64-character hex token', () => {
    const token = generateToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('should generate unique tokens', () => {
    const token1 = generateToken();
    const token2 = generateToken();
    expect(token1).not.toBe(token2);
  });
});

describe('validateEmail', () => {
  it('should validate correct email addresses', () => {
    expect(validateEmail('test@example.com')).toBe(true);
    expect(validateEmail('user.name+tag@domain.co.uk')).toBe(true);
    expect(validateEmail('simple@domain.org')).toBe(true);
  });

  it('should reject invalid email addresses', () => {
    expect(validateEmail('invalid')).toBe(false);
    expect(validateEmail('invalid@')).toBe(false);
    expect(validateEmail('@invalid.com')).toBe(false);
    expect(validateEmail('invalid.com')).toBe(false);
    expect(validateEmail('')).toBe(false);
    expect(validateEmail('spaces @example.com')).toBe(false);
  });
});
