const blog = 'https://blog.beguelin.com';

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function button(url, label) {
  return `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background-color:#00e5ff;color:#041120;font:bold 16px/22px Arial,sans-serif;text-decoration:none;padding:13px 20px;border-radius:8px">${label}</a></p>`;
}

// Use inline styles, a table layout and a static cursor for mail clients.
function emailLayout({ title, body, unsubscribeLink }) {
  const heading = escapeHtml(title);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading}</title>
  <style>
    .note a:not([style]) { color:#4ceeff; }
    .note img { max-width:100%; height:auto; }
    .note pre { white-space:pre-wrap; }
    @media (max-width:480px) {
      .panel { padding:22px 18px !important; }
      .heading { font-size:27px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#060c1a">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#060c1a" style="table-layout:fixed">
<tr><td align="center" style="padding:32px 12px">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#0b1426" style="max-width:576px;table-layout:fixed;border:1px solid #243d58;border-radius:20px">
  <tr><td align="left" class="panel" style="padding:36px;color:#d2def0;font:16px/1.65 Arial,sans-serif;overflow-wrap:anywhere">
    <div style="padding-bottom:20px;border-bottom:1px solid #203650;margin-bottom:30px">
      <a href="${blog}/" style="font:bold 19px Arial,sans-serif;color:#e9f0ff;text-decoration:none">adam<span style="font-weight:normal;color:#93a8c7">beguelin</span><span style="color:#00f2ff">&nbsp;▮</span></a>
    </div>
    <div style="color:#00f2ff;font:bold 12px/18px 'Courier New',monospace;letter-spacing:1.4px">LAB NOTES / NEWSLETTER</div>
    <h1 class="heading" style="font:bold 34px/1.15 Arial,sans-serif;letter-spacing:-1px;color:#f0f6ff;margin:10px 0 18px">${heading}</h1>
    <div class="note">${body}</div>
    <div style="border-top:1px solid #203650;margin-top:30px;padding-top:20px;color:#93a8c7;font:13px/1.8 'Courier New',monospace">
      <a href="${blog}/" style="color:#4ceeff">blog.beguelin.com</a>
      ${unsubscribeLink ? `&nbsp; · &nbsp;<a href="${escapeHtml(unsubscribeLink)}" style="color:#b2c4dd">Unsubscribe</a>` : ''}
    </div>
  </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

export function getVerificationTemplate(email, verifyLink) {
  const intro = "Thanks for signing up for Adam's Blog. Confirm your address within 24 hours to get my occasional lab notes from Puerto Rico.";
  const ignore = "If you didn’t sign up, you can ignore this email.";
  return {
    to: email,
    subject: 'Please verify your email subscription',
    text: `${intro}\n\n${verifyLink}\n\n${ignore}`,
    html: emailLayout({
      title: 'Confirm your email',
      body: `<p>${intro}</p>
        ${button(verifyLink, 'Verify Email Address')}
        <p style="color:#aabdda;font-size:14px">${ignore}</p>
        <p style="color:#aabdda;font-size:13px">If the button doesn’t work, copy this link into your browser.<br>
        <a href="${escapeHtml(verifyLink)}" style="color:#4ceeff;word-break:break-all">${escapeHtml(verifyLink)}</a></p>`
    })
  };
}

export function getWelcomeTemplate(email, unsubscribeLink) {
  const intro = "You’re on the list. I’ll send occasional notes about my projects, travels, and experiments with AI and home automation.";
  return {
    to: email,
    subject: "Welcome to Adam's Blog!",
    text: `${intro}\n\nBrowse the archive: ${blog}/archive/\n\nThanks for joining!\nAdam\n\nUnsubscribe: ${unsubscribeLink}`,
    html: emailLayout({
      title: "Welcome to Adam's Blog!",
      body: `<p>${intro}</p>${button(blog + '/archive/', 'Browse the archive →')}<p>Thanks for joining!<br>Adam</p>`,
      unsubscribeLink
    })
  };
}

export function getNewsletterTemplate(email, subject, content, unsubscribeLink) {
  return {
    to: email,
    subject,
    text: `${content}\n\nAdam's Blog\nUnsubscribe: ${unsubscribeLink}`,
    html: emailLayout({ title: subject, body: content, unsubscribeLink })
  };
}
