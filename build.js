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

// Strip markdown down to plain text for the full-text search index.
function plainText(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, " $1 ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, " ")
    .replace(/^\s*[-*+]\s+/gm, " ")
    .replace(/^\s*\d+\.\s+/gm, " ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wordCount(markdown) {
  const text = plainText(markdown);
  return text ? text.split(/\s+/).length : 0;
}

function readMinutes(markdown) {
  return Math.max(1, Math.round(wordCount(markdown) / 220));
}

// Parse a YYYY-MM-DD frontmatter date as a local calendar date so that
// display and year-grouping are stable regardless of the build timezone.
function parseDate(dateStr) {
  const parts = String(dateStr || "").slice(0, 10).split("-").map(Number);
  return new Date(parts[0] || 1970, (parts[1] || 1) - 1, parts[2] || 1);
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

function applyPageShell(template, { title, description, canonicalPath, imagePath, type, mainContent, navLinks = "" }) {
  let html = template;
  html = html.replace("<!-- PAGE_TITLE -->", escapeHtmlAttr(title));
  html = html.replace("<!-- SEO_HEAD -->", buildSeoHead({ title, description, canonicalPath, imagePath, type }));
  html = html.replace("<!-- NAV_LINKS -->", navLinks);
  html = html.replace("<!-- MAIN_CONTENT -->", mainContent);
  html = html.replace("<!-- YEAR -->", String(new Date().getFullYear()));
  html = html.replace("<!-- GIT_INFO -->", `${gitInfo.branch}@${gitInfo.hash}`);
  return html;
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
    const dateObj = parseDate(date);
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    
    // Create the URL path and file path
    const urlPath = `/${year}/${month}/${slug}/`;
    const dirPath = path.join(outputDir, String(year), month, slug);
    const outputFilePath = path.join(dirPath, 'index.html');
    
    return { 
      slug, 
      title, 
      date, 
      draft,
      unlisted,
      mdContent: content, 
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

// 2. Build the nav HTML from the postDataList (now empty since we show snippets on index)
const navLinks = "";

// More-posts block: prev/next by date plus up to 3 same-year posts
const listedPosts = postDataList.filter((p) => !p.unlisted && !p.draft);
function buildMorePosts(post) {
  const i = listedPosts.indexOf(post);
  const items = [];
  const seen = new Set([post]);
  const add = (p, label) => { if (p && !seen.has(p)) { seen.add(p); items.push(`<li>${label}<a href="${p.urlPath}">${escapeHtmlAttr(p.title)}</a></li>`); } };
  if (i >= 0) { add(listedPosts[i + 1], "← Previous: "); add(listedPosts[i - 1], "Next: "); }
  const y = post.dateObj.getFullYear();
  listedPosts.filter((p) => p.dateObj.getFullYear() === y && !seen.has(p)).slice(0, 3).forEach((p) => add(p, ""));
  if (!items.length) return "";
  return `<nav class="more-posts"><h3>More posts</h3><ul>${items.join("")}</ul></nav>`;
}

// 3. Generate individual full HTML pages for each post
const baseTemplateContent = fs.readFileSync(templatePath, "utf8");

postDataList.forEach((post) => {
  // Add date, read time and visit counter after the first header
  let contentWithDate = post.mdContent;
  const firstHeaderMatch = contentWithDate.match(/^(# .+)$/m);
  if (firstHeaderMatch) {
    const dateFormatted = post.dateObj.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    const minutes = readMinutes(post.mdContent);
    const encodedPath = encodeURIComponent(post.urlPath);
    const visitCounter = `<span class="visit-counter" hx-get="/visits?path=${encodedPath}" hx-trigger="load" hx-swap="innerHTML">
      <span class="visit-count">👁 Loading…</span>
    </span>`;
    const draftIndicator = post.draft ? ' <span class="draft-badge">DRAFT</span>' : '';
    const meta = `<p class="article-meta">${dateFormatted} · ${minutes} min read${draftIndicator} · ${visitCounter}</p>`;
    contentWithDate = contentWithDate.replace(
      firstHeaderMatch[0],
      `${firstHeaderMatch[0]}\n\n${meta}`
    );
  }

  const htmlBody = md.render(contentWithDate);

  const articleContent = `<div class="reading-progress" aria-hidden="true"></div>
<div class="article-wrap">
  <article>
    <div id="post-content">${htmlBody}</div>
    ${buildMorePosts(post)}
    <div class="back-link"><a href="/">← Back to Home</a></div>
  </article>
</div>`;

  const postTitle = `${post.title} - ${SITE_NAME}`;
  const postDescription = makeDescription(post.mdContent);
  const postImage = extractFirstImage(post.mdContent);
  const postPageHtml = applyPageShell(baseTemplateContent, {
    title: postTitle,
    description: postDescription,
    canonicalPath: post.urlPath,
    imagePath: postImage,
    type: "article",
    mainContent: articleContent,
    navLinks,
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
    
    const articleContent = `<div class="article-wrap">
  <article>
    <div id="post-content">${htmlBody}</div>
    <div class="back-link"><a href="/">← Back to Home</a></div>
  </article>
</div>`;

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

// 6. Generate index page with post snippets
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

const homePosts = postDataList.filter((post) => !post.unlisted);

const postCards = homePosts.map((post) => {
  const dateFormatted = post.dateObj.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  const snippet = generateSnippet(post.mdContent, 240);
  const minutes = readMinutes(post.mdContent);
  const draftIndicator = post.draft ? ' <span class="draft-badge">DRAFT</span>' : '';

  return `
    <article class="post-card${post.draft ? ' draft-post' : ''}">
      <a class="post-card-link" href="${post.urlPath}">
        <div class="post-card-meta"><time datetime="${post.date}">${dateFormatted}</time><span class="dot">·</span><span>${minutes} min read</span></div>
        <h2 class="post-card-title">${post.title}${draftIndicator}</h2>
        <p class="post-card-excerpt">${snippet}</p>
        <span class="post-card-cta">Read →</span>
      </a>
    </article>
  `;
}).join('\n');

const distinctYears = [...new Set(homePosts.map((p) => p.dateObj.getFullYear()))].sort((a, b) => b - a);

const hero = `
  <section class="hero">
    <p class="hero-eyebrow">Notes from the lab</p>
    <h1 class="hero-title">Tech, travel &amp; tinkering — from Puerto Rico and everywhere in between.</h1>
    <p class="hero-sub">I&rsquo;m Adam Beguelin. I write about AI experiments, Home Assistant, home-lab tinkering, travel, and the occasional philosophical detour. <a href="/about">More about me →</a></p>
    <div class="hero-stats">
      <span class="hero-stat"><b>${homePosts.length}</b> posts</span>
      <span class="hero-stat"><b>${distinctYears.length}</b> years of notes</span>
      <span class="hero-stat">Press <b>/</b> to search</span>
      <span class="hero-stat"><a href="/archive/">Browse the archive →</a></span>
    </div>
  </section>
`;

const indexMain = `
  ${hero}
  <div class="posts-heading">
    <h2>Latest posts</h2>
    <span class="count">${homePosts.length} total</span>
  </div>
  <div class="post-grid">${postCards}</div>
`;

const indexHtml = applyPageShell(baseTemplateContent, {
  title: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: indexMain,
  navLinks,
});
fs.writeFileSync(path.join(outputDir, 'index.html'), indexHtml);

console.log("Rebuilt index.html with hero, grid and archive link.");

// 6b. Generate the full-text search index (published + listed posts only)
const searchEntries = homePosts.map((post) => ({
  t: post.title,
  u: post.urlPath,
  d: post.dateObj.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }),
  e: generateSnippet(post.mdContent, 220),
  s: plainText(post.mdContent),
}));
const searchIndexJs = `window.__BLOG_SEARCH__ = ${JSON.stringify(searchEntries)};\n`;
fs.writeFileSync(path.join(outputDir, 'search-index.js'), searchIndexJs);
console.log(`Wrote search-index.js (${searchEntries.length} entries).`);

// 6c. Generate the archive page (grouped by year)
const archiveYearsNav = distinctYears
  .map((year) => `<a href="#year-${year}">${year}</a>`)
  .join('\n');

// Add anchors for the year jump links
const archiveYearsHtmlAnchored = distinctYears
  .map((year) => {
    const posts = homePosts.filter((p) => p.dateObj.getFullYear() === year);
    const items = posts
      .map((post) => {
        const day = post.dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return `<li><a href="${post.urlPath}"><time datetime="${post.date}">${day}</time><span class="t">${post.title}</span></a></li>`;
      })
      .join('\n');
    return `<section class="archive-year" id="year-${year}" data-year="${year}">
      <h2>${year} <span class="year-count">${posts.length} post${posts.length === 1 ? '' : 's'}</span></h2>
      <ul class="archive-list">${items}</ul>
    </section>`;
  })
  .join('\n');

const archiveContent = `
  <div class="archive">
    <header class="archive-head">
      <h1>Archive</h1>
      <p>Every published post, newest first. ${homePosts.length} in total across ${distinctYears.length} years.</p>
      <label class="sr-only" for="archive-filter">Filter the archive by title</label>
      <input type="search" id="archive-filter" class="archive-filter" placeholder="Filter by title…" autocomplete="off" spellcheck="false" />
    </header>
    <nav class="archive-years" aria-label="Jump to a year">${archiveYearsNav}</nav>
    <div class="archive-body">${archiveYearsHtmlAnchored}</div>
  </div>
`;

const archiveHtml = applyPageShell(baseTemplateContent, {
  title: `Archive - ${SITE_NAME}`,
  description: "Browse every post on Adam Beguelin's blog, grouped by year.",
  canonicalPath: "/archive/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: archiveContent,
  navLinks,
});
const archiveDir = path.join(outputDir, 'archive');
fs.mkdirSync(archiveDir, { recursive: true });
fs.writeFileSync(path.join(archiveDir, 'index.html'), archiveHtml);
console.log("Built archive page: /archive/index.html");

// 7. robots.txt + sitemap.xml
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
  { loc: `${SITE_URL}/archive/`, lastmod: newestLastmod },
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

// 8. 404 page (noindex, no canonical), _redirects, _headers
let notFoundHtml = applyPageShell(baseTemplateContent, {
  title: `Not found - ${SITE_NAME}`,
  description: "Page not found.",
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: `<article><h1>Not found</h1><p>Sorry, that page does not exist.</p><div class="back-link"><a href="/">← Back to Home</a></div></article>`,
  navLinks,
});
notFoundHtml = notFoundHtml
  .replace(/\s*<link rel="canonical"[^>]*>/, "")
  .replace(/\s*<meta property="og:url"[^>]*>/, "")
  .replace("</head>", `  <meta name="robots" content="noindex">\n</head>`);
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
`;
fs.writeFileSync(path.join(outputDir, "_headers"), headersTxt);
console.log(`Wrote 404.html, _redirects (${redirectLines.length} rules), _headers.`);
