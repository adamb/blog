export function getVerificationTemplate(email, verifyLink) {
  return {
    to: email,
    subject: 'Please verify your email subscription',
    text: `
Hi there!

Thanks for subscribing to Adam's Blog. Please click the link below to verify your email address:

${verifyLink}

If you didn't subscribe to this blog, you can safely ignore this email.

Best regards,
Adam's Blog
    `.trim(),
    html: `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Verify Your Email</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
<div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin-bottom: 20px;">
  <h1 style="color: #2c3e50; margin: 0 0 10px 0;">Adam's Blog</h1>
  <h2 style="color: #34495e; margin: 0; font-size: 18px;">Please verify your email subscription</h2>
</div>

<p>Hi there!</p>

<p>Thanks for subscribing to Adam's Blog. Please click the button below to verify your email address:</p>

<div style="text-align: center; margin: 30px 0;">
  <a href="${verifyLink}" style="background: #3498db; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold;">
    Verify Email Address
  </a>
</div>

<p>Or copy and paste this link into your browser:</p>
<p style="word-break: break-all; color: #666; font-size: 14px;">${verifyLink}</p>

<p style="color: #666; font-size: 14px; margin-top: 30px;">
  If you didn't subscribe to this blog, you can safely ignore this email.
</p>

<hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
<p style="color: #999; font-size: 12px; text-align: center;">
  Adam's Blog • <a href="https://blog.beguelin.com" style="color: #3498db;">blog.beguelin.com</a>
</p>
</body>
</html>
    `.trim()
  };
}

export function getWelcomeTemplate(email, unsubscribeLink) {
  return {
    to: email,
    subject: 'Welcome to Adam\'s Blog!',
    text: `
Hi there!

Welcome to Adam's Blog! Your email has been verified and you're now subscribed to receive updates.

I'll send occasional notes about:
- Technology and software development
- Creative coding and generative art
- Travel and personal reflections
- Film and culture commentary

I try to keep posts interesting and not too frequent. Thanks for joining!

Best regards,
Adam

---
To unsubscribe: ${unsubscribeLink}
    `.trim(),
    html: `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Welcome to Adam's Blog</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
<div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin-bottom: 20px;">
  <h1 style="color: #2c3e50; margin: 0 0 10px 0;">Adam's Blog</h1>
  <h2 style="color: #34495e; margin: 0; font-size: 18px;">Welcome aboard! 🎉</h2>
</div>

<p>Hi there!</p>

<p>Welcome to Adam's Blog! Your email has been verified and you're now subscribed to receive updates.</p>

<p>I'll send occasional notes about:</p>
<ul style="padding-left: 20px;">
  <li>Technology and software development</li>
  <li>Creative coding and generative art</li>
  <li>Travel and personal reflections</li>
  <li>Film and culture commentary</li>
</ul>

<p>I try to keep posts interesting and not too frequent. Thanks for joining!</p>

<p>Best regards,<br>Adam</p>

<hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
<p style="color: #999; font-size: 12px; text-align: center;">
  Adam's Blog • <a href="https://blog.beguelin.com" style="color: #3498db;">blog.beguelin.com</a><br>
  <a href="${unsubscribeLink}" style="color: #999;">Unsubscribe</a>
</p>
</body>
</html>
    `.trim()
  };
}

export function getNewsletterTemplate(email, subject, content, unsubscribeLink) {
  return {
    to: email,
    subject: subject,
    text: `
${content}

---
Adam's Blog
To unsubscribe: ${unsubscribeLink}
    `.trim(),
    html: `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${subject}</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
<div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin-bottom: 20px;">
  <h1 style="color: #2c3e50; margin: 0 0 10px 0;">Adam's Blog</h1>
  <h2 style="color: #34495e; margin: 0; font-size: 18px;">${subject}</h2>
</div>

<div style="margin-bottom: 30px;">
  ${content}
</div>

<hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
<p style="color: #999; font-size: 12px; text-align: center;">
  Adam's Blog • <a href="https://blog.beguelin.com" style="color: #3498db;">blog.beguelin.com</a><br>
  <a href="${unsubscribeLink}" style="color: #999;">Unsubscribe</a>
</p>
</body>
</html>
    `.trim()
  };
}
