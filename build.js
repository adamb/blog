// build.js
import fs from "fs";
import path from "path";
import MarkdownIt from "markdown-it";
import { execSync } from "child_process";

const md = new MarkdownIt({ html: true });
const inputDir = "posts_src";
const pagesDir = "pages";
const outputDir = "dist";
const templatePath = "index_template.html";
const indexOut = "index.html";
const SITE_URL = "https://blog.beguelin.com";
const DEFAULT_OG_IMAGE = `${SITE_URL}/assets/blogico.png`;
const SITE_NAME = "Adam's Blog";
const DEFAULT_DESCRIPTION =
  "Adam Beguelin's personal blog — tech, travel, Home Assistant, AI experiments, and life between Puerto Rico and elsewhere.";
const HOME_POST_LIMIT = 13;

function escapeHtmlAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function absoluteUrl(pathOrUrl) {
  if (!pathOrUrl) return SITE_URL + "/";
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (pathOrUrl.startsWith("/")) return SITE_URL + pathOrUrl;
  return `${SITE_URL}/${pathOrUrl}`;
}

function makeDescription(markdown, maxLength = 160) {
  let text = markdown
    .replace(/^#.*$/gm, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= maxLength) return text || DEFAULT_DESCRIPTION;
  const sliced = text.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim() + "…";
}

function extractFirstImage(content) {
  const imageMatch = content.match(/!\[([^\]]*)\]\(([^)]+)\)/);
  return imageMatch ? imageMatch[2] : null;
}

function decodeEntities(text) {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function formatDate(date, opts = { year: "numeric", month: "long", day: "numeric" }) {
  return new Date(date).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
}

function isoDate(date) {
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? String(date) : d.toISOString().slice(0, 10);
}

function readingMinutes(text) {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 230));
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic "signal" cover art for posts without an image.
function signalArt(seed) {
  const rand = seededRandom(hashString(seed));
  const W = 400;
  const H = 240;
  const waves = [];
  const count = 4 + Math.floor(rand() * 3);
  for (let k = 0; k < count; k++) {
    const amp = 8 + rand() * 38;
    const freq = 1 + rand() * 3.5;
    const phase = rand() * Math.PI * 2;
    const y0 = 40 + (k * (H - 80)) / Math.max(1, count - 1);
    const pts = [];
    for (let x = 0; x <= W; x += 8) {
      const env = 0.35 + 0.65 * Math.sin((x / W) * Math.PI);
      const y = y0 + amp * env * Math.sin((freq * x * Math.PI * 2) / W + phase);
      pts.push(`${x},${y.toFixed(1)}`);
    }
    const opacity = (0.25 + rand() * 0.6).toFixed(2);
    waves.push(`<polyline points="${pts.join(" ")}" fill="none" stroke="currentColor" stroke-width="${(1 + rand() * 1.6).toFixed(1)}" stroke-linecap="round" opacity="${opacity}"/>`);
  }
  const cx = (60 + rand() * 280).toFixed(0);
  const cy = (40 + rand() * 160).toFixed(0);
  const rings = [28, 58, 92]
    .map((r, i) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="currentColor" stroke-width="1" opacity="${(0.4 - i * 0.12).toFixed(2)}"/>`)
    .join("");
  const hue = 182 + Math.floor(rand() * 34);
  return `<svg class="signal-art" style="--hue:${hue}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${rings}${waves.join("")}<circle cx="${cx}" cy="${cy}" r="4" fill="currentColor"/></svg>`;
}

function buildSeoHead({ title, description, canonicalPath, imagePath, type = "article" }) {
  const canonical = absoluteUrl(canonicalPath);
  const image = absoluteUrl(imagePath || DEFAULT_OG_IMAGE);
  const t = escapeHtmlAttr(title);
  const d = escapeHtmlAttr(description || DEFAULT_DESCRIPTION);
  return `
  <meta name="description" content="${d}" />
  <link rel="canonical" href="${canonical}" />
  <meta property="og:type" content="${escapeHtmlAttr(type)}" />
  <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
  <meta property="og:title" content="${t}" />
  <meta property="og:description" content="${d}" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:image" content="${image}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${t}" />
  <meta name="twitter:description" content="${d}" />
  <meta name="twitter:image" content="${image}" />
`.trim();
}

function applyPageShell(template, { title, description, canonicalPath, imagePath, type, mainContent, navLinks = "", current = "", bodyClass = "", extraHead = "" }) {
  let html = template;
  html = html.replace("<!-- PAGE_TITLE -->", escapeHtmlAttr(title));
  html = html.replace("<!-- SEO_HEAD -->", buildSeoHead({ title, description, canonicalPath, imagePath, type }) + (extraHead ? "\n  " + extraHead : ""));
  html = html.replace("<!-- NAV_LINKS -->", navLinks);
  html = html.replace("<!-- MAIN_CONTENT -->", mainContent);
  html = html.replace("<!-- BODY_CLASS -->", bodyClass);
  html = html.replace("<!-- YEAR -->", String(new Date().getFullYear()));
  html = html.replace("<!-- GIT_INFO -->", `${gitInfo.branch}@${gitInfo.hash}`);
  if (current) {
    html = html.replaceAll(`data-nav="${current}"`, `data-nav="${current}" aria-current="page"`);
  }
  return html;
}

function noindex(html) {
  return html
    .replace(/\s*<link rel="canonical"[^>]*>/, "")
    .replace(/\s*<meta property="og:url"[^>]*>/, "")
    .replace("</head>", `  <meta name="robots" content="noindex">\n</head>`);
}

// Check for build drafts flag
const buildDrafts = process.argv.includes('--buildDrafts') || process.argv.includes('-D');

// Get git information
function getGitInfo() {
  try {
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim();
    const hash = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    return { branch, hash };
  } catch (error) {
    console.warn('Could not get git info:', error.message);
    return { branch: 'unknown', hash: 'unknown' };
  }
}

const gitInfo = getGitInfo();
console.log(`Building blog${buildDrafts ? ' (including drafts)' : ''} from ${gitInfo.branch}@${gitInfo.hash}...`);

// Function to parse frontmatter
function parseFrontmatter(content) {
  const frontmatterRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;
  const match = content.match(frontmatterRegex);
  
  if (!match) {
    return { frontmatter: {}, content };
  }
  
  const frontmatterText = match[1];
  const markdownContent = match[2];
  
  // Simple YAML parser for our needs
  const frontmatter = {};
  frontmatterText.split('\n').forEach(line => {
    const colonIndex = line.indexOf(':');
    if (colonIndex > 0) {
      const key = line.substring(0, colonIndex).trim();
      const value = line.substring(colonIndex + 1).trim().replace(/^["']|["']$/g, '');
      frontmatter[key] = value;
    }
  });
  
  return { frontmatter, content: markdownContent };
}

// Pull the first "# Title" out of the markdown so the article header can render it.
function splitTitle(markdown, fallbackTitle) {
  const match = markdown.match(/^# (.+)$/m);
  if (!match) return { titleHtml: escapeHtmlAttr(fallbackTitle), body: markdown };
  return {
    titleHtml: md.renderInline(match[1].trim()),
    body: markdown.replace(match[0], ""),
  };
}

// Ensure output folder exists
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// 1. Read all markdown files and collect initial post data
const postDataList = fs
  .readdirSync(inputDir)
  .filter((f) => path.extname(f) === ".md")
  .map((file) => {
    const filePath = path.join(inputDir, file);
    const mdContent = fs.readFileSync(filePath, "utf8");
    const { frontmatter, content } = parseFrontmatter(mdContent);
    
    // Get file creation time for secondary sorting
    const fileStats = fs.statSync(filePath);
    const fileCreationTime = fileStats.birthtime;
    
    // Use frontmatter data or fallbacks
    const slug = frontmatter.slug || path.basename(file, ".md");
    const title = frontmatter.title || slug;
    const date = frontmatter.date || "2025-01-01";
    const draft = frontmatter.draft === 'true' || frontmatter.draft === true;
    const unlisted = frontmatter.unlisted === 'true' || frontmatter.unlisted === true;
    
    // Parse date to create directory structure
    const dateObj = new Date(date);
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    
    // Create the URL path and file path
    const urlPath = `/${year}/${month}/${slug}/`;
    const dirPath = path.join(outputDir, String(year), month, slug);
    const outputFilePath = path.join(dirPath, 'index.html');

    const { titleHtml, body } = splitTitle(content, title);
    const htmlBody = md.render(body);
    const plainText = htmlToText(htmlBody);
    
    return { 
      slug, 
      title, 
      titleHtml,
      date, 
      draft,
      unlisted,
      mdContent: content, 
      htmlBody,
      plainText,
      readMinutes: readingMinutes(plainText),
      image: extractFirstImage(content),
      urlPath,
      dirPath,
      filePath: outputFilePath,
      dateObj,
      fileCreationTime
    };
  })
  .filter(post => {
    // Filter out drafts unless buildDrafts flag is set
    if (post.draft && !buildDrafts) {
      console.log(`Skipping draft: ${post.title}`);
      return false;
    }
    return true;
  })
  .sort((a, b) => {
    // Primary sort: by frontmatter date (newest first)
    const dateDiff = b.dateObj - a.dateObj;
    if (dateDiff !== 0) {
      return dateDiff;
    }
    // Secondary sort: by file creation time for same dates (newer files first)
    return b.fileCreationTime - a.fileCreationTime;
  });

// 2. Extra nav links injected into the header (none for now)
const navLinks = "";

// Listed, published posts power the archive, search, numbering and "more posts".
const listedPosts = postDataList.filter((p) => !p.unlisted && !p.draft);
listedPosts.forEach((p, i) => { p.number = listedPosts.length - i; });

function postNumber(post) {
  return post.number ? `No. ${String(post.number).padStart(3, "0")}` : post.draft ? "Draft" : "Off the record";
}

function shortDate(post) {
  return formatDate(post.date, { year: "numeric", month: "short", day: "numeric" });
}

function buildMorePosts(post) {
  const i = listedPosts.indexOf(post);
  const seen = new Set([post]);
  const pager = [];
  if (i >= 0) {
    const older = listedPosts[i + 1];
    const newer = listedPosts[i - 1];
    if (older) {
      seen.add(older);
      pager.push(`<a class="pager-card pager-older" href="${older.urlPath}" rel="prev"><span class="pager-label">← Older</span><span class="pager-title">${escapeHtmlAttr(older.title)}</span><span class="pager-date">${shortDate(older)}</span></a>`);
    }
    if (newer) {
      seen.add(newer);
      pager.push(`<a class="pager-card pager-newer" href="${newer.urlPath}" rel="next"><span class="pager-label">Newer →</span><span class="pager-title">${escapeHtmlAttr(newer.title)}</span><span class="pager-date">${shortDate(newer)}</span></a>`);
    }
  }
  const y = post.dateObj.getFullYear();
  const sameYear = listedPosts.filter((p) => p.dateObj.getFullYear() === y && !seen.has(p)).slice(0, 3);
  if (!pager.length && !sameYear.length) return "";
  const also = sameYear.length
    ? `<h3 class="also-title">Also from ${y}</h3><ul class="also-list">${sameYear
        .map((p) => `<li><a href="${p.urlPath}">${escapeHtmlAttr(p.title)}</a><time datetime="${isoDate(p.date)}">${shortDate(p)}</time></li>`)
        .join("")}</ul>`
    : "";
  return `<nav class="more-posts" aria-labelledby="more-posts-title"><h2 id="more-posts-title" class="more-title">Keep reading</h2>${pager.length ? `<div class="pager">${pager.join("")}</div>` : ""}${also}</nav>`;
}

function articleJsonLd(post, description) {
  const data = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    datePublished: isoDate(post.date),
    url: absoluteUrl(post.urlPath),
    mainEntityOfPage: absoluteUrl(post.urlPath),
    description,
    image: absoluteUrl(post.image || DEFAULT_OG_IMAGE),
    author: { "@type": "Person", name: "Adam Beguelin", url: `${SITE_URL}/about` },
    publisher: { "@type": "Person", name: "Adam Beguelin" },
  };
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

// 3. Generate individual full HTML pages for each post
const baseTemplateContent = fs.readFileSync(templatePath, "utf8");

postDataList.forEach((post) => {
  const encodedPath = encodeURIComponent(post.urlPath);
  const visitCounter = `<span class="visit-counter" hx-get="/visits?path=${encodedPath}" hx-trigger="load" hx-swap="innerHTML">
      <span class="visit-count">👁️ Loading...</span>
    </span>`;
  const draftIndicator = post.draft ? '<span class="draft-badge">DRAFT</span>' : '';
  const y = post.dateObj.getFullYear();

  // Subscription form temporarily disabled
  const subscriptionForm = '';

  const articleContent = `<div class="read-progress" aria-hidden="true"></div>
  <article class="post">
    <header class="post-hero">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><a href="/archive#y${y}">${y}</a></nav>
      <p class="post-kicker">${postNumber(post)}</p>
      <h1 class="post-title">${post.titleHtml}</h1>
      <p class="post-meta">
        <time datetime="${isoDate(post.date)}">${formatDate(post.date)}</time>
        <span class="meta-sep" aria-hidden="true">•</span>
        <span>${post.readMinutes} min read</span>
        <span class="meta-sep" aria-hidden="true">•</span>
        ${visitCounter}
        ${draftIndicator}
      </p>
    </header>
    <div id="post-content" class="prose">${post.htmlBody}</div>
    ${subscriptionForm}
    ${buildMorePosts(post)}
    <div class="back-link"><a href="/">← Back to Home</a><a href="/archive">Browse the archive</a></div>
  </article>`;

  const postTitle = `${post.title} - ${SITE_NAME}`;
  const postDescription = makeDescription(post.mdContent);
  const postPageHtml = applyPageShell(baseTemplateContent, {
    title: postTitle,
    description: postDescription,
    canonicalPath: post.urlPath,
    imagePath: post.image,
    type: "article",
    mainContent: articleContent,
    navLinks,
    bodyClass: "is-post",
    extraHead: `<meta property="article:published_time" content="${isoDate(post.date)}" />\n  ${articleJsonLd(post, postDescription)}`,
  });

  // Ensure the directory exists
  fs.mkdirSync(post.dirPath, { recursive: true });
  
  // Write the file
  fs.writeFileSync(post.filePath, postPageHtml);
  console.log(`Built ${post.urlPath}index.html`);
});

console.log(`Built ${postDataList.length} post page(s).`);

// 4. Generate static pages (like about)
if (fs.existsSync(pagesDir)) {
  const pageFiles = fs.readdirSync(pagesDir)
    .filter(f => path.extname(f) === ".md");
  
  pageFiles.forEach(file => {
    const pagePath = path.join(pagesDir, file);
    const mdContent = fs.readFileSync(pagePath, "utf8");
    const { frontmatter, content } = parseFrontmatter(mdContent);
    
    const slug = frontmatter.slug || path.basename(file, ".md");
    const title = frontmatter.title || slug;
    
    const htmlBody = md.render(content);
    
    const articleContent = `<article class="page">
      <div id="post-content" class="prose page-prose">${htmlBody}</div>
      <div class="back-link"><a href="/">← Back to Home</a><a href="/archive">Browse the archive</a></div>
    </article>`;

    const pageTitle = `${title} - ${SITE_NAME}`;
    const pageDescription = makeDescription(content);
    const pageImage = extractFirstImage(content);
    const pageHtml = applyPageShell(baseTemplateContent, {
      title: pageTitle,
      description: pageDescription,
      canonicalPath: `/${slug}`,
      imagePath: pageImage,
      type: "website",
      mainContent: articleContent,
      navLinks: "",
      current: slug,
      bodyClass: "is-page",
    });

    const pageOutputPath = path.join(outputDir, `${slug}.html`);
    fs.writeFileSync(pageOutputPath, pageHtml);
    console.log(`Built page: /${slug}.html`);
  });
}

// 5. Copy static assets to dist
const assetsDir = path.join(outputDir, 'assets');
if (!fs.existsSync(assetsDir)) {
  fs.mkdirSync(assetsDir, { recursive: true });
}

// Copy assets
const sourceAssetsDir = 'assets';
if (fs.existsSync(sourceAssetsDir)) {
  const assetFiles = fs.readdirSync(sourceAssetsDir)
    .filter(file => !file.startsWith('.')) // Skip hidden files/directories
    .filter(file => {
      const stat = fs.statSync(path.join(sourceAssetsDir, file));
      return stat.isFile(); // Only copy regular files
    });
  
  assetFiles.forEach(file => {
    fs.copyFileSync(
      path.join(sourceAssetsDir, file),
      path.join(assetsDir, file)
    );
  });
  console.log(`Copied ${assetFiles.length} asset files to dist/assets/`);
}

// 6. Generate index page with post cards
function generateSnippet(content, maxLength = 300) {
  // Remove markdown formatting for snippet
  let snippet = content
    .replace(/^#.*$/gm, '') // Remove headers
    .replace(/\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)/g, '') // Remove linked images
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '') // Remove images
    .replace(/\[\]\([^)]+\)/g, '') // Remove leftover empty markdown links
    .replace(/\*\*(.*?)\*\*/g, '$1') // Remove bold
    .replace(/\*(.*?)\*/g, '$1') // Remove italic
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Remove links, keep text
    .replace(/```[\s\S]*?```/g, '') // Remove code blocks
    .replace(/^\s*[-*+]\s+/gm, '') // Remove list markers
    .replace(/^\s*\d+\.\s+/gm, '') // Remove numbered list markers
    .replace(/\n\s*\n/g, '\n') // Remove extra newlines
    .trim();
  
  // Get first paragraph or truncate
  const firstParagraph = snippet.split('\n')[0];
  if (firstParagraph.length > maxLength) {
    return firstParagraph.substring(0, maxLength).trim() + '...';
  }
  return firstParagraph;
}

postDataList.forEach((post) => {
  post.excerpt = htmlToText(md.renderInline(generateSnippet(post.mdContent)));
});

// Repeating 6-column bento rhythm; every row sums to 6.
const BENTO_SPANS = [4, 2, 2, 2, 2, 3, 3, 2, 4, 2, 2, 2];

function postCard(post, index) {
  const featured = index === 0;
  const span = featured ? 6 : BENTO_SPANS[(index - 1) % BENTO_SPANS.length];
  const media = post.image
    ? `<img src="${escapeHtmlAttr(post.image)}" alt="" loading="${index < 3 ? "eager" : "lazy"}" decoding="async">`
    : signalArt(post.slug);
  const draftIndicator = post.draft ? ' <span class="draft-badge">DRAFT</span>' : '';
  const excerpt = post.excerpt.length > 220 && !featured ? post.excerpt.slice(0, 200).replace(/\s+\S*$/, "") + "…" : post.excerpt;
  return `
    <article class="card span-${span}${featured ? " card-feature" : ""}${post.image ? " has-image" : " has-art"}${post.draft ? " draft-post" : ""}">
      <div class="card-media">${media}</div>
      <div class="card-body">
        <p class="card-meta"><span class="card-no">${postNumber(post)}</span><time datetime="${isoDate(post.date)}">${shortDate(post)}</time><span>${post.readMinutes} min</span></p>
        <h2 class="card-title"><a href="${post.urlPath}">${escapeHtmlAttr(post.title)}${draftIndicator}</a></h2>
        <p class="card-excerpt">${escapeHtmlAttr(excerpt)}</p>
        <span class="card-cta" aria-hidden="true">Read the post <span class="arrow">→</span></span>
      </div>
    </article>`;
}

const homePosts = postDataList.filter((post) => !post.unlisted);
const cardsHtml = homePosts.slice(0, HOME_POST_LIMIT).map(postCard).join('\n');
const oldestYear = listedPosts.length ? listedPosts[listedPosts.length - 1].dateObj.getFullYear() : new Date().getFullYear();
const latestLabel = listedPosts.length ? formatDate(listedPosts[0].date, { month: "short", year: "numeric" }) : "—";

const homeContent = `
<section class="hero" aria-labelledby="hero-title">
  <div class="hero-copy">
    <p class="eyebrow"><span class="pulse-dot" aria-hidden="true"></span>Broadcasting from a finca by the sea, Puerto Rico</p>
    <h1 id="hero-title" class="hero-title">Notes from the <span class="glow">edge</span> of tech, travel &amp; tinkering.</h1>
    <p class="hero-lede">Adam Beguelin's lab notebook: Home Assistant hacks, AI agents, Cloudflare builds, travel tricks, and the occasional philosophical detour.</p>
    <form class="hero-search" role="search" action="/search" method="get">
      <label for="hero-q" class="visually-hidden">Search all posts</label>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="hero-q" name="q" type="search" placeholder="Search ${listedPosts.length} posts…" autocomplete="off" spellcheck="false">
      <button type="submit">Search</button>
    </form>
    <dl class="hero-stats">
      <div><dt>Posts</dt><dd>${listedPosts.length}</dd></div>
      <div><dt>Since</dt><dd>${oldestYear}</dd></div>
      <div><dt>Latest</dt><dd>${latestLabel}</dd></div>
    </dl>
  </div>
  <div class="hero-sonar" aria-hidden="true">
    <div class="sonar-sweep"></div>
    <span class="ring r1"></span><span class="ring r2"></span><span class="ring r3"></span><span class="ring r4"></span>
    <span class="blip b1"></span><span class="blip b2"></span><span class="blip b3"></span>
    <span class="sonar-label">AB-${String(listedPosts.length).padStart(3, "0")}</span>
  </div>
</section>
<section class="latest" aria-labelledby="latest-title">
  <div class="section-head">
    <h2 id="latest-title" class="section-title">Latest transmissions</h2>
    <a class="section-link" href="/archive">Full archive →</a>
  </div>
  <div id="post-list" class="bento">${cardsHtml}</div>
</section>
<section class="archive-cta" aria-label="Archive">
  <p>There's more where that came from.</p>
  <a class="cta-button" href="/archive">Browse all ${listedPosts.length} posts in the archive <span aria-hidden="true">→</span></a>
</section>`;

const indexHtml = applyPageShell(baseTemplateContent, {
  title: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: homeContent,
  navLinks,
  current: "home",
  bodyClass: "is-home",
});
fs.writeFileSync(path.join(outputDir, 'index.html'), indexHtml);

console.log("Rebuilt index.html with updated nav and default content.");

// 7. Archive page: every listed, published post grouped by year
const postsByYear = new Map();
listedPosts.forEach((p) => {
  const y = p.dateObj.getFullYear();
  if (!postsByYear.has(y)) postsByYear.set(y, []);
  postsByYear.get(y).push(p);
});
const archiveYears = [...postsByYear.keys()];
const yearJump = archiveYears
  .map((y) => `<a href="#y${y}">${y}<span class="visually-hidden">,</span> <span class="count">${postsByYear.get(y).length}</span></a>`)
  .join("");
const archiveSections = archiveYears.map((y) => {
  const items = postsByYear.get(y).map((p) => `
      <li>
        <a class="archive-item" href="${p.urlPath}">
          <time datetime="${isoDate(p.date)}">${formatDate(p.date, { month: "short", day: "numeric" })}</time>
          <span class="archive-title">${escapeHtmlAttr(p.title)}</span>
          <span class="archive-read">${p.readMinutes} min</span>
        </a>
      </li>`).join("");
  const n = postsByYear.get(y).length;
  return `
  <section class="archive-year" id="y${y}" aria-labelledby="y${y}-h">
    <h2 id="y${y}-h" class="year-label"><span class="year-num">${y}</span><span class="year-count">${n} post${n === 1 ? "" : "s"}</span></h2>
    <ol class="archive-list" reversed>${items}
    </ol>
  </section>`;
}).join("");

const archiveContent = `
<div class="archive">
  <header class="page-hero">
    <p class="eyebrow"><span class="pulse-dot" aria-hidden="true"></span>The archive</p>
    <h1 class="page-title">Every transmission, <span class="glow">ever</span>.</h1>
    <p class="page-lede">${listedPosts.length} posts across ${archiveYears.length} years, newest first. Looking for something specific? <a href="/search">Search everything</a>.</p>
    <nav class="year-jump" aria-label="Jump to year">${yearJump}</nav>
  </header>
  ${archiveSections}
</div>`;

const archiveHtml = applyPageShell(baseTemplateContent, {
  title: `Archive - ${SITE_NAME}`,
  description: `Every post on ${SITE_NAME}, grouped by year.`,
  canonicalPath: "/archive",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: archiveContent,
  navLinks,
  current: "archive",
  bodyClass: "is-archive",
});
fs.writeFileSync(path.join(outputDir, "archive.html"), archiveHtml);

// 8. Search page + index (listed, published posts only)
const searchIndex = listedPosts.map((p) => ({
  t: p.title,
  u: p.urlPath,
  d: isoDate(p.date),
  dl: shortDate(p),
  m: p.readMinutes,
  b: p.plainText,
}));
fs.writeFileSync(path.join(outputDir, "search-index.json"), JSON.stringify(searchIndex));

const searchContent = `
<div class="search-page">
  <header class="page-hero">
    <p class="eyebrow"><span class="pulse-dot" aria-hidden="true"></span>Search</p>
    <h1 class="page-title">Find <span class="glow">anything</span> Adam has written.</h1>
    <p class="page-lede">Full-text search across all ${listedPosts.length} posts. Prefer to wander? <a href="/archive">Browse the archive</a>.</p>
  </header>
  <div class="search-root" data-search-root data-search-mode="page">
    <form class="search-form" role="search" action="/search" method="get" data-search-form>
      <label for="search-page-q" class="search-label">Search posts</label>
      <div class="search-field">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="search-page-q" name="q" type="search" autocomplete="off" spellcheck="false" placeholder="Try “home assistant” or “paris”" aria-describedby="search-page-status" aria-controls="search-page-results" data-search-input>
        <button type="submit">Search</button>
      </div>
    </form>
    <p id="search-page-status" class="search-status" role="status" aria-live="polite" data-search-status></p>
    <ol id="search-page-results" class="search-results" data-search-results></ol>
    <noscript><p class="search-status">Search needs JavaScript. You can still <a href="/archive">browse every post in the archive</a>.</p></noscript>
  </div>
</div>`;

const searchHtml = noindex(applyPageShell(baseTemplateContent, {
  title: `Search - ${SITE_NAME}`,
  description: `Search every post on ${SITE_NAME}.`,
  canonicalPath: "/search",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: searchContent,
  navLinks,
  current: "search",
  bodyClass: "is-search",
}));
fs.writeFileSync(path.join(outputDir, "search.html"), searchHtml);
console.log(`Wrote archive.html, search.html and search-index.json (${searchIndex.length} posts).`);

// 9. robots.txt + sitemap.xml
const robotsTxt = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /admin/
Disallow: /stats
Disallow: /track
Disallow: /ga

Sitemap: ${SITE_URL}/sitemap.xml
`;
fs.writeFileSync(path.join(outputDir, 'robots.txt'), robotsTxt);

const newestLastmod = listedPosts.length ? String(listedPosts[0].date) : new Date().toISOString().slice(0, 10);
const sitemapUrls = [
  { loc: `${SITE_URL}/`, lastmod: newestLastmod },
  { loc: `${SITE_URL}/about`, lastmod: newestLastmod },
  { loc: `${SITE_URL}/archive`, lastmod: newestLastmod },
  ...postDataList.filter((post) => !post.unlisted).map((post) => ({
    loc: absoluteUrl(post.urlPath),
    lastmod: post.date,
  })),
];

const sitemapEntries = sitemapUrls.map((u) => {
  return ["  <url>", "    <loc>" + u.loc + "</loc>", "    <lastmod>" + u.lastmod + "</lastmod>", "  </url>"].join("\n");
}).join("\n");
const sitemapXml = [
  "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
  "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">",
  sitemapEntries,
  "</urlset>",
  ""
].join("\n");
fs.writeFileSync(path.join(outputDir, 'sitemap.xml'), sitemapXml);
console.log(`Wrote robots.txt and sitemap.xml (${sitemapUrls.length} URLs).`);

// 10. 404 page (noindex, no canonical), _redirects, _headers
const notFoundHtml = noindex(applyPageShell(baseTemplateContent, {
  title: `Not found - ${SITE_NAME}`,
  description: "Page not found.",
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: `<div class="lost">
    <p class="lost-code" aria-hidden="true">404</p>
    <h1 class="page-title">Signal <span class="glow">lost</span>.</h1>
    <p class="page-lede">Sorry, that page does not exist. Maybe it drifted out to sea.</p>
    <form class="hero-search" role="search" action="/search" method="get">
      <label for="lost-q" class="visually-hidden">Search all posts</label>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="lost-q" name="q" type="search" placeholder="Search posts…" autocomplete="off">
      <button type="submit">Search</button>
    </form>
    <div class="back-link"><a href="/">← Back to Home</a><a href="/archive">Browse the archive</a></div>
  </div>`,
  navLinks,
  bodyClass: "is-404",
}));
fs.writeFileSync(path.join(outputDir, "404.html"), notFoundHtml);

const redirectLines = [
  "/feed.xml / 301",
  "/rss.xml / 301",
  ...postDataList.filter((p) => !p.draft).map((p) => `${p.urlPath.replace(/\/$/, "")}.html ${p.urlPath} 301`),
];
fs.writeFileSync(path.join(outputDir, "_redirects"), redirectLines.join("\n") + "\n");

const headersTxt = `https://:project.pages.dev/*
  X-Robots-Tag: noindex

https://:version.:project.pages.dev/*
  X-Robots-Tag: noindex

/stats
  X-Robots-Tag: noindex

/admin
  X-Robots-Tag: noindex

/admin/*
  X-Robots-Tag: noindex

/admin-migrate
  X-Robots-Tag: noindex

/api/*
  X-Robots-Tag: noindex

/search-index.json
  X-Robots-Tag: noindex
`;
fs.writeFileSync(path.join(outputDir, "_headers"), headersTxt);
console.log(`Wrote 404.html, _redirects (${redirectLines.length} rules), _headers.`);
