// Cloudflare Pages Function: POST /transform
// Uses Workers AI (free/cheap Neurons tier) + VISIT_LOG KV cache.

const MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
const CACHE_TTL_SECONDS = 604800; // 1 week
const MAX_CONTENT_LENGTH = 30000;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_TTL_SECONDS = 3600;

const TONE_PROMPTS = {
  sarcastic:
    "Rewrite this blog post in a sarcastic tone. Make it dripping with sarcasm while keeping the main points intact. Use eye-rolling phrases and subtle mockery.",
  techbro:
    "Rewrite this blog post like a Silicon Valley tech bro. Use buzzwords like 'disrupting', 'synergy', 'paradigm shift', 'scale', 'iterate', 'MVP', 'growth hacking'. Be overly enthusiastic about technology and mention AI everywhere.",
  ubersnarky:
    "Rewrite this blog post with maximum snark and attitude. Be brutally sarcastic, condescending, and dismissive. Use phrases like 'Oh please', 'How original', 'Shocking revelation'. Make every sentence drip with disdain and eye-rolling contempt.",
  pirate:
    "Rewrite this blog post like a pirate. Use 'arrr', 'matey', 'ye', 'treasure', 'ship', 'sail the seven seas'. Make it adventurous and nautical.",
  academic:
    "Rewrite this blog post in an overly academic tone. Use complex vocabulary, cite imaginary studies, add unnecessary footnotes references, and make simple concepts sound impossibly complex.",
  clickbait:
    "Rewrite this blog post as clickbait. Use phrases like 'You Won't Believe', 'This One Trick', 'Number 7 Will Shock You', lots of caps and exclamation points.",
};

function generateSarcasticMock() {
  return [
    '# Oh, *Another* Blog Post 🙄',
    '',
    '*Because the internet definitely needed more of my thoughts...*',
    '',
    'So apparently I decided to write about stuff. **Shocking**, I know.',
    '',
    "*[Mock transformation for local development — Workers AI binding not available.]*",
  ].join('\n');
}

function generateTechBroMock() {
  return [
    '# 🚀 DISRUPTING THE BLOG SPACE WITH NEXT-GEN CONTENT',
    '',
    "*Leveraging synergistic paradigms to optimize thought leadership at scale*",
    '',
    "Hey **rockstars**! 💪 Ready to **10X** your understanding?",
    '',
    '*[Mock transformation for local development — Workers AI binding not available.]*',
  ].join('\n');
}

function generateUberSnarkyMock() {
  return [
    '# Oh Please, *Another* Groundbreaking Blog Post 🙄',
    '',
    '*Because the world was absolutely DYING for more of this riveting content...*',
    '',
    "How *original*. Shocking revelation, really.",
    '',
    '*[Mock transformation for local development — Workers AI binding not available.]*',
  ].join('\n');
}

function mockForTone(tone) {
  switch (tone) {
    case 'techbro':
      return generateTechBroMock();
    case 'ubersnarky':
      return generateUberSnarkyMock();
    default:
      return generateSarcasticMock();
  }
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

function isAllowedOrigin(originOrUrl) {
  if (typeof originOrUrl !== 'string' || originOrUrl.length === 0) {
    return false;
  }

  let parsed;
  try {
    parsed = new URL(originOrUrl);
  } catch {
    return false;
  }

  const { protocol, hostname } = parsed;

  if (protocol === 'https:' && hostname === 'blog.beguelin.com') {
    return true;
  }

  // Only this blog's Cloudflare Pages project hostnames (blog.pages.dev and *.blog.pages.dev)
  if (
    protocol === 'https:' &&
    (hostname === 'blog.pages.dev' || hostname.endsWith('.blog.pages.dev'))
  ) {
    return true;
  }

  if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) {
    return true;
  }

  return false;
}

function rejectDisallowedBrowserOrigin(request, requireOriginHeader = false) {
  const origin = request.headers.get('Origin');
  if (origin !== null) {
    if (!isAllowedOrigin(origin)) {
      return jsonResponse({ error: 'Forbidden origin' }, 403);
    }
    return null;
  }

  const referer = request.headers.get('Referer');
  if (referer !== null) {
    if (!isAllowedOrigin(referer)) {
      return jsonResponse({ error: 'Forbidden origin' }, 403);
    }
    return null;
  }

  if (requireOriginHeader) {
    return jsonResponse({ error: 'Forbidden origin' }, 403);
  }

  return null;
}

function isValidTone(tone) {
  return typeof tone === 'string' && Object.prototype.hasOwnProperty.call(TONE_PROMPTS, tone);
}

async function cacheKeyFor(tone, content) {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${tone}::${content}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return 'ai_transform_' + hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function consumeUncachedRateLimit(request, visitLog) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const hourBucket = Math.floor(Date.now() / 3600000);
  const key = `ratelimit:transform:${ip}:${hourBucket}`;
  const raw = await visitLog.get(key);
  const parsed = Number.parseInt(raw || '0', 10);
  const current = Number.isFinite(parsed) ? parsed : 0;

  if (current >= RATE_LIMIT_MAX) {
    return jsonResponse(
      { error: 'Rate limit exceeded. Please try again later.' },
      429,
      { 'Retry-After': String(RATE_LIMIT_TTL_SECONDS) }
    );
  }

  await visitLog.put(key, String(current + 1), { expirationTtl: RATE_LIMIT_TTL_SECONDS });
  return null;
}

export async function onRequestPost({ request, env }) {
  try {
    const originRejection = rejectDisallowedBrowserOrigin(request, Boolean(env?.AI));
    if (originRejection) {
      return originRejection;
    }

    let tone;
    let content;
    const contentType = request.headers.get('content-type') || '';

    try {
      if (contentType.includes('application/json')) {
        const data = await request.json();
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          return jsonResponse({ error: 'Invalid request body' }, 400);
        }
        tone = data.tone;
        content = data.content;
      } else {
        const formData = await request.formData();
        tone = formData.get('tone');
        content = formData.get('content');
      }
    } catch {
      return jsonResponse({ error: 'Invalid request body' }, 400);
    }

    if (typeof content === 'string' && content.length > MAX_CONTENT_LENGTH) {
      return jsonResponse({ error: 'Content exceeds maximum allowed length' }, 413);
    }

    if (typeof content !== 'string' || content.length === 0) {
      return jsonResponse({ error: 'Tone and content are required' }, 400);
    }

    if (!isValidTone(tone)) {
      return jsonResponse({ error: 'Invalid tone' }, 400);
    }

    // Local / preview without AI binding: return mock
    if (!env.AI) {
      return jsonResponse({
        originalContent: content,
        transformedContent: mockForTone(tone),
        tone,
      });
    }

    const cacheKey = await cacheKeyFor(tone, content);

    // Cache hits must not consume the per-IP rate-limit quota.
    if (env.VISIT_LOG) {
      const cached = await env.VISIT_LOG.get(cacheKey);
      if (cached) {
        const cachedResponse = JSON.parse(cached);
        return jsonResponse({
          originalContent: content,
          transformedContent: cachedResponse.transformedContent,
          tone,
        });
      }
    }

    if (env.AI && env.VISIT_LOG) {
      const limited = await consumeUncachedRateLimit(request, env.VISIT_LOG);
      if (limited) {
        return limited;
      }
    }

    const systemPrompt = TONE_PROMPTS[tone];
    const fullPrompt = `${systemPrompt}

Original post:
${content}

Please rewrite the entire post maintaining the same structure and key information, but completely change the tone as requested. Keep any code blocks or technical details accurate.`;

    console.log(`Starting AI transformation model=${MODEL} tone=${tone} len=${content.length}`);
    const startTime = Date.now();

    const aiResponse = await env.AI.run(MODEL, {
      messages: [
        {
          role: 'system',
          content:
            'You are a helpful assistant that transforms text into different tones and styles.',
        },
        { role: 'user', content: fullPrompt },
      ],
      max_tokens: 2048,
    });

    const transformed =
      typeof aiResponse === 'string'
        ? aiResponse
        : aiResponse?.response ?? '';

    if (!transformed) {
      throw new Error('Empty response from Workers AI');
    }

    if (env.VISIT_LOG) {
      await env.VISIT_LOG.put(
        cacheKey,
        JSON.stringify({
          transformedContent: transformed,
          cachedAt: new Date().toISOString(),
          model: MODEL,
        }),
        { expirationTtl: CACHE_TTL_SECONDS }
      );
    }

    console.log(`AI transformation completed in ${Date.now() - startTime}ms`);

    return jsonResponse({
      originalContent: content,
      transformedContent: transformed,
      tone,
    });
  } catch (error) {
    console.error('AI transformation error:', error);
    return jsonResponse({ error: 'Failed to transform content' }, 500);
  }
}

export async function onRequestOptions({ request }) {
  const origin = request.headers.get('Origin');
  if (!isAllowedOrigin(origin)) {
    return jsonResponse({ error: 'Forbidden origin' }, 403);
  }

  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
