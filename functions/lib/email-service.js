// Cloudflare Pages talks only to the private blog mail Worker.
export class EmailService {
  constructor(env) {
    this.mail = env.BLOG_MAIL;
  }

  sendVerificationEmail(email, token, ip) {
    return this.send('verify', { email, token, ip });
  }

  sendWelcomeEmail(email, token) {
    return this.send('welcome', { email, token });
  }

  sendNewsletterEmail(email, subject, content, token) {
    return this.send('newsletter', { email, subject, content, token });
  }

  async send(kind, payload) {
    if (!this.mail) throw new Error('Mail service unavailable');
    const response = await this.mail.fetch('https://blog-mail/' + kind, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      const error = new Error('Mail delivery failed');
      error.status = response.status;
      throw error;
    }
    const { messageId } = await response.json();
    if (!messageId) throw new Error('Missing email acceptance ID');
    return { success: true, messageId };
  }
}

export function generateToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function validateEmail(email) {
  if (typeof email !== 'string' || email.length === 0 || email.length > 254) {
    return false;
  }
  // Reject whitespace, control characters, and HTML/script-breaking characters
  if (/[\s\u0000-\u001f\u007f<>"'\\`;]/.test(email)) {
    return false;
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}