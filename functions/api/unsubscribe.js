import { subscriptionPage } from '../lib/subscription-page.js';
export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const token = url.searchParams.get('token');
    const email = url.searchParams.get('email');

    // Validate parameters
    if (!token || !email) {
      return subscriptionPage('Unsubscribe Failed',
        'Invalid unsubscribe link. Missing token or email.', 'home', 400);
    }

    // Normalize email
    const normalizedEmail = email.toLowerCase().trim();

    if (!env.BLOG_SUBS) {
      return subscriptionPage('Unsubscribe Failed',
        'Subscription service is temporarily unavailable.', 'home', 503);
    }

    // Get subscriber data
    const subscriberData = await env.BLOG_SUBS.get(`email:${normalizedEmail}`);
    if (!subscriberData) {
      return subscriptionPage('Subscription Not Found',
        'Subscription not found. You may have already unsubscribed.', 'home', 404);
    }

    const subscriber = JSON.parse(subscriberData);

    // Check if already unsubscribed
    if (!subscriber.subscribed) {
      return subscriptionPage('Already Unsubscribed',
        'You have already unsubscribed from Adam\'s Blog.', 'home');
    }

    // Verify unsubscribe token
    if (subscriber.unsubscribeToken !== token) {
      return subscriptionPage('Unsubscribe Failed',
        'Invalid unsubscribe token. Please use the link from your email.', 'home', 400);
    }

    // Mark as unsubscribed
    subscriber.subscribed = false;
    subscriber.unsubscribedAt = new Date().toISOString();

    await env.BLOG_SUBS.put(`email:${normalizedEmail}`, JSON.stringify(subscriber));

    return subscriptionPage('Unsubscribed Successfully',
        'You have been successfully unsubscribed from Adam\'s Blog.', 'removed');

  } catch (error) {
    console.error('Unsubscribe error:', error);
    return subscriptionPage('Unsubscribe Failed',
        'An unexpected error occurred. Please try again or contact support.', 'home', 500);
  }
}

// Also handle POST requests for API compatibility
export async function onRequestPost({ request, env }) {
  return await onRequestGet({ request, env });
}
