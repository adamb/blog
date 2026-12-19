import { subscriptionPage } from '../lib/subscription-page.js';
import { EmailService } from '../lib/email-service.js';

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const token = url.searchParams.get('token');
    const email = url.searchParams.get('email');

    // Validate parameters
    if (!token || !email) {
      return subscriptionPage('Verification Failed',
        'Invalid verification link. Missing token or email.', 'retry', 400);
    }

    // Normalize email
    const normalizedEmail = email.toLowerCase().trim();

    if (!env.BLOG_SUBS) {
      return subscriptionPage('Verification Failed',
        'Subscription service is temporarily unavailable.', 'retry', 503);
    }

    // Get subscriber data
    const subscriberData = await env.BLOG_SUBS.get(`email:${normalizedEmail}`);
    if (!subscriberData) {
      return subscriptionPage('Verification Failed',
        'Subscription not found. You may need to subscribe again.', 'retry', 404);
    }

    const subscriber = JSON.parse(subscriberData);

    // Check if already verified
    if (!subscriber.subscribed) {
      return subscriptionPage('Verification Failed',
        'Please subscribe again to request a new link.', 'retry', 400);
    }
    if (subscriber.verified) {
      return subscriptionPage('Already Verified',
        'Your email is already verified! You\'re all set to receive updates.', 'verified');
    }

    // Verify token
    if (subscriber.verifyToken !== token) {
      return subscriptionPage('Verification Failed',
        'Invalid verification token. Please check your email for the correct link.', 'retry', 400);
    }

    // Mark as verified
    subscriber.verified = true;
    subscriber.verifiedAt = new Date().toISOString();
    // Clear the verification token as it's no longer needed
    delete subscriber.verifyToken;

    await env.BLOG_SUBS.put(`email:${normalizedEmail}`, JSON.stringify(subscriber));

    // Send welcome email
    try {
      const emailService = new EmailService(env);
      await emailService.sendWelcomeEmail(normalizedEmail, subscriber.unsubscribeToken);
    } catch (emailError) {
      console.error('Failed to send welcome email:', emailError);
      // Don't fail the verification if welcome email fails
    }

    return subscriptionPage('Email Verified!',
        'Welcome to Adam\'s Blog. You’re on the list.', 'verified');

  } catch (error) {
    console.error('Verification error:', error);
    return subscriptionPage('Verification Failed',
        'An unexpected error occurred during verification. Please try again or contact support.', 'retry', 500);
  }
}
