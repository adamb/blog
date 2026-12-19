import { subscriptionPage } from '../lib/subscription-page.js';
import { EmailService, generateToken, validateEmail } from '../lib/email-service.js';

export async function onRequestPost({ request, env }) {
  try {
    const contentType = request.headers.get('content-type') || '';
    let email;

    // Handle both JSON and form data
    if (contentType.includes('application/json')) {
      const data = await request.json();
      email = data.email;
    } else {
      const formData = await request.formData();
      email = formData.get('email');
    }

    if (typeof email === 'string') email = email.trim().toLowerCase();
    // Validate email
    if (!email) {
      return new Response(JSON.stringify({ 
        error: 'Email is required' 
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (!validateEmail(email)) {
      return new Response(JSON.stringify({ 
        error: 'Please enter a valid email address' 
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (!env.BLOG_SUBS) {
      return new Response(JSON.stringify({
        error: 'Subscription service is temporarily unavailable.'
      }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Check if already subscribed
    const existingSubscriber = await env.BLOG_SUBS.get(`email:${email}`);
    if (existingSubscriber) {
      const subscriber = JSON.parse(existingSubscriber);
      
      if (subscriber.verified && subscriber.subscribed) {
        return new Response(JSON.stringify({ 
          message: 'You are already subscribed!',
          alreadySubscribed: true
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      
      // Do not rotate a link immediately after a successful signup.
      if (subscriber.subscribed && Date.now() - Date.parse(subscriber.subscribedAt) < 60000) {
        return Response.json({ error: 'Please wait a minute before requesting another email.' }, { status: 429 });
      }
    }

    // Generate tokens
    const verifyToken = generateToken();
    const unsubscribeToken = generateToken();
    const now = new Date().toISOString();

    // Only replace a previous record after the provider accepts the email.
    const subscriberData = {
      subscribed: true,
      verified: false,
      verifyToken: verifyToken,
      unsubscribeToken: unsubscribeToken,
      subscribedAt: now,
      verifiedAt: null,
      unsubscribedAt: null
    };

    // Send verification email
    const emailService = new EmailService(env);
    try {
      const result = await emailService.sendVerificationEmail(email, verifyToken, request.headers.get('cf-connecting-ip'));
      
      if (result.success) {
        await env.BLOG_SUBS.put(`email:${email}`, JSON.stringify(subscriberData), { expirationTtl: 86400 });
        return new Response(JSON.stringify({
          message: 'Please check your email to verify your subscription!',
          success: true
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } else {
        throw new Error('Failed to send verification email');
      }
    } catch (emailError) {
      if (emailError.status === 429) {
        return Response.json({ error: 'Too many signups. Please try again in a minute.' }, { status: 429 });
      }
      
      return new Response(JSON.stringify({
        error: 'Failed to send verification email. Please try again later.'
      }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }

  } catch (error) {
    console.error('Subscription error:', error);
    return new Response(JSON.stringify({
      error: 'An unexpected error occurred. Please try again later.'
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

export function onRequestGet() {
  return subscriptionPage("Subscribe to Adam's Blog",
    "Get occasional notes from Puerto Rico on what I’m building, reading, and learning. I’ll send you a link to confirm your address.",
    'signup');
}
