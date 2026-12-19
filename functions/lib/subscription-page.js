const signupForm = `
  <form action="/api/subscribe" method="post" data-subscribe-form>
    <label for="email">Email address</label>
    <div class="subscribe-fields">
      <input type="email" name="email" id="email" autocomplete="email" placeholder="you@example.com" required>
      <button class="btn-primary" type="submit">Subscribe</button>
    </div>
    <div class="subscribe-status" role="status" data-subscribe-status></div>
  </form>
  <script type="module" src="/assets/site.js"></script>`;

const actions = {
  signup: signupForm,
  verified: '<a class="btn-primary" href="/archive/">Browse the archive →</a>',
  retry: '<a class="btn-primary" href="/api/subscribe">Request a new link</a>',
  removed: '<p>Changed your mind? <a href="/api/subscribe">Resubscribe</a></p>',
  home: '<a class="btn-primary" href="/">Visit Blog →</a>'
};

// Only static server copy belongs here. Keep addresses and tokens out of the page.
export function subscriptionPage(title, message, action, status = 200) {
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#060c1a">
  <meta name="robots" content="noindex">
  <title>${title} · Adam's Blog</title>
  <link rel="icon" href="/assets/blogico.png">
  <link rel="stylesheet" href="/assets/style.css">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=JetBrains+Mono:wght@500;600&amp;family=Space+Grotesk:wght@500;600;700&amp;display=swap">
</head>
<body class="subscription-page">
  <div class="ambient-bg" aria-hidden="true"></div>
  <main class="subscription-card">
    <header>
      <a class="site-brand" href="/" aria-label="Adam Beguelin — home">adam<span class="surname">beguelin</span></a>
      <span class="pulse-dot" aria-hidden="true"></span>
    </header>
    <span class="eyebrow">Lab notes / Newsletter</span>
    <h1>${title}</h1>
    <p>${message}</p>
    ${actions[action]}
    <footer><a href="/">Home</a><a href="/archive/">Archive</a><a href="/about">About</a></footer>
  </main>
</body>
</html>`, {
    status,
    headers: { 'Content-Type': 'text/html', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
  });
}
