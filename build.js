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

// ---------- New design helpers ----------

const READ_WORDS_PER_MINUTE = 220;

function countWords(markdown) {
  return markdown.split(/\s+/).filter(Boolean).length;
}

function readingMinutes(markdown) {
  return Math.max(1, Math.round(countWords(markdown) / READ_WORDS_PER_MINUTE));
}

function fmtLongDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function fmtShortDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: '2-digit' });
}

function fmtMonthDay(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
}

// Markdown -> plain text for the search index (keeps words, drops syntax)
function stripMarkdownForIndex(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/[*_`]/g, ' ')
    .replace(/&[a-z]+;|&#\d+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
    const dateObj = new Date(date);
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
      readMins: readingMinutes(content),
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
  return `<nav class="more-posts"><h3>Keep reading</h3><ul>${items.join("")}</ul></nav>`;
}

// 3. Generate individual full HTML pages for each post
const baseTemplateContent = fs.readFileSync(templatePath, "utf8");

postDataList.forEach((post) => {
  // Inject a metadata chip line right after the first H1 heading
  let contentWithDate = post.mdContent;
  const firstHeaderMatch = contentWithDate.match(/^(# .+)$/m);
  if (firstHeaderMatch) {
    const dateFormatted = fmtLongDate(post.date);
    const encodedPath = encodeURIComponent(post.urlPath);
    const visitCounter = `<span class="visit-counter" hx-get="/visits?path=${encodedPath}" hx-trigger="load" hx-swap="innerHTML">
      <span class="visit-count">👁️ Loading...</span>
    </span>`;
    const draftBadge = post.draft ? '<span class="draft-badge">Draft</span>' : '';
    const metaLine = `<p class="post-meta"><time datetime="${post.date}">${dateFormatted}</time><span class="sep">/</span>${post.readMins} min read<span class="sep">/</span>${visitCounter}${draftBadge}</p>`;
    contentWithDate = contentWithDate.replace(
      firstHeaderMatch[0],
      `${firstHeaderMatch[0]}\n\n${metaLine}`
    );
  }

  const htmlBody = md.render(contentWithDate);

  // Subscription form temporarily disabled
  const subscriptionForm = '';

  const articleContent = `<article class="post">
    <div id="post-content">${htmlBody}</div>
    ${subscriptionForm}
    ${buildMorePosts(post)}
    <div class="back-link"><a href="/">← Back to Home</a><a href="/archive/">Browse archive</a><a href="/search/">Search</a></div>
  </article>`;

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
    
    const articleContent = `<article>
      <div id="post-content">${htmlBody}</div>
      <div class="back-link"><a href="/">← Back to Home</a></div>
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

// Copy assets (recursively — handles subdirectories like assets/fonts/)
const sourceAssetsDir = 'assets';
function copyAssetsRecursive(srcDir, destDir) {
  let copied = 0;
  for (const entry of fs.readdirSync(srcDir)) {
    if (entry.startsWith('.')) continue; // Skip hidden files/directories
    const srcPath = path.join(srcDir, entry);
    const destPath = path.join(destDir, entry);
    if (fs.statSync(srcPath).isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      copied += copyAssetsRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
      copied += 1;
    }
  }
  return copied;
}
if (fs.existsSync(sourceAssetsDir)) {
  const assetFileCount = copyAssetsRecursive(sourceAssetsDir, assetsDir);
  console.log(`Copied ${assetFileCount} asset files to dist/assets/`);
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

// Home page: hero + featured latest post + chronological ledger
const heroPosts = postDataList.filter((post) => !post.unlisted);
const totalWords = listedPosts.reduce((sum, p) => sum + countWords(p.mdContent), 0);
const totalWordsLabel = totalWords >= 1000 ? `${Math.round(totalWords / 1000)}k` : String(totalWords);
const latestPost = listedPosts[0] || heroPosts[0];

const heroWave = `<svg class="hero-wave" viewBox="0 0 700 70" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M0 35 Q 35 0, 70 35 T 140 35 T 210 35 T 280 35 T 350 35 T 420 35 T 490 35 T 560 35 T 630 35 T 700 35" stroke="rgba(0,242,255,0.55)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="6 10"/>
      <path d="M0 35 Q 35 14, 70 35 T 140 35 T 210 35 T 280 35 T 350 35 T 420 35 T 490 35 T 560 35 T 630 35 T 700 35" stroke="rgba(0,242,255,0.18)" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`;

const hero = `
  <section class="hero wrap">
    <p class="hero-kicker"><b>&gt;_</b> tech · travel · home automation · ai</p>
    <h1 class="hero-title">Adam's <span class="accent">Blog</span><span class="hero-underscore" aria-hidden="true">_</span></h1>
    <p class="hero-sub">${DEFAULT_DESCRIPTION}</p>
    <div class="hero-stats">
      <span><b>${listedPosts.length}</b> posts</span>
      <span><b>${totalWordsLabel}</b> words</span>
      <span>updated <b>${latestPost ? fmtShortDate(latestPost.date) : "—"}</b></span>
      <span>puerto rico → everywhere</span>
    </div>
    <div class="hero-cta">
      <a class="btn" href="/archive/">Browse the archive →</a>
      <a class="btn btn-ghost" href="/search/">🔍 Full-text search</a>
    </div>
    ${heroWave}
  </section>`;

const featured = heroPosts[0];
let featuredHtml = '';
if (featured) {
  const featuredImage = extractFirstImage(featured.mdContent);
  const mediaBlock = featuredImage
    ? `<div class="featured-media"><img src="${featuredImage}" alt="" loading="eager"></div>`
    : '';
  featuredHtml = `
  <section class="featured wrap">
    <h2 class="sr-only">Latest post</h2>
    <a class="featured-card${featuredImage ? '' : ' solo'}" href="${featured.urlPath}">
      ${mediaBlock}
      <div class="featured-body">
        <p class="featured-tag"><span class="live-dot" aria-hidden="true"></span>Latest</p>
        <h3 class="featured-title">${escapeHtmlAttr(featured.title)}</h3>
        <p class="featured-excerpt">${escapeHtmlAttr(generateSnippet(featured.mdContent, 260))}</p>
        <p class="post-meta"><time datetime="${featured.date}">${fmtLongDate(featured.date)}</time><span class="sep">/</span>${featured.readMins} min read</p>
      </div>
    </a>
  </section>`;
}

const ledgerEntries = heroPosts.slice(1).map((post, i) => {
  const snippet = generateSnippet(post.mdContent, 220);
  const firstImage = extractFirstImage(post.mdContent);
  const draftBadge = post.draft ? '<span class="draft-badge">Draft</span>' : '';
  return `
    <li class="post-entry">
      <a class="post-entry-link" href="${post.urlPath}">
        <span class="post-idx" aria-hidden="true">${String(i + 2).padStart(2, '0')}</span>
        <span class="post-entry-body">
          <span class="post-entry-meta"><time datetime="${post.date}">${fmtShortDate(post.date)}</time> · ${post.readMins} min read${draftBadge ? ' · ' + draftBadge : ''}</span>
          <span class="post-entry-title">${escapeHtmlAttr(post.title)}</span>
          <span class="post-entry-excerpt">${escapeHtmlAttr(snippet)}</span>
        </span>
        ${firstImage ? `<span class="post-entry-thumb" aria-hidden="true"><img src="${firstImage}" alt="" loading="lazy"></span>` : ''}
      </a>
    </li>
  `;
}).join('\n');

const indexMainContent = `${hero}
${featuredHtml}
<section class="post-list-section wrap">
  <div class="section-head"><h2 class="section-title">Recent posts</h2><span class="section-note">${listedPosts.length} published</span></div>
  <ol class="post-list">${ledgerEntries}</ol>
  <div class="hero-cta"><a class="btn" href="/archive/">Full archive (${listedPosts.length} posts) →</a><a class="btn btn-ghost" href="/search/">🔍 Search all posts</a></div>
</section>`;

const indexHtml = applyPageShell(baseTemplateContent, {
  title: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: indexMainContent,
  navLinks,
});
fs.writeFileSync(path.join(outputDir, 'index.html'), indexHtml);

console.log("Rebuilt index.html with hero, featured post, and ledger.");

// 6b. Archive page: every listed published post, grouped by year
const archiveGroups = new Map();
listedPosts.forEach((post) => {
  const year = String(post.dateObj.getFullYear());
  if (!archiveGroups.has(year)) archiveGroups.set(year, []);
  archiveGroups.get(year).push(post);
});
const archiveYearKeys = [...archiveGroups.keys()].sort((a, b) => Number(b) - Number(a));

const archiveYearsHtml = archiveYearKeys.map((year) => {
  const postsInYear = archiveGroups.get(year);
  const rows = postsInYear.map((post) => `
      <li><a href="${post.urlPath}">
        <span class="archive-date mono">${fmtMonthDay(post.date)}</span>
        <span class="archive-item-title">${escapeHtmlAttr(post.title)}</span>
        <span class="archive-time">${post.readMins} min</span>
      </a></li>
    `).join('\n');
  return `
  <section class="archive-year-block">
    <h2 class="archive-year-title">${year} <b>· ${postsInYear.length} post${postsInYear.length === 1 ? '' : 's'}</b></h2>
    <ul class="archive-list">${rows}
    </ul>
  </section>`;
}).join('\n');

const archiveMainContent = `<article class="archive">
  <header class="archive-head">
    <h1 class="archive-title-large">The <span class="accent">Archive</span></h1>
    <p class="archive-stats">${listedPosts.length} published posts · ${archiveYearKeys.length ? `${archiveYearKeys[archiveYearKeys.length - 1]} – ${archiveYearKeys[0]}` : ''} · words and waves</p>
  </header>
  ${archiveYearsHtml}
  <div class="back-link"><a href="/">← Back to Home</a><a href="/search/">🔍 Full-text search</a></div>
</article>`;

const archiveHtml = applyPageShell(baseTemplateContent, {
  title: `Archive - ${SITE_NAME}`,
  description: `Every published post on ${SITE_NAME}, grouped by year — tech, travel, Home Assistant, and AI experiments.`,
  canonicalPath: "/archive",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: archiveMainContent,
  navLinks,
});
fs.mkdirSync(path.join(outputDir, 'archive'), { recursive: true });
fs.writeFileSync(path.join(outputDir, 'archive', 'index.html'), archiveHtml);
console.log(`Built archive page (${listedPosts.length} posts).`);

// 6c. Search page + full-text search index (listed, published posts only)
const searchEntries = listedPosts.map((post) => ({
  u: post.urlPath,
  t: post.title,
  d: post.date,
  m: post.readMins,
  b: stripMarkdownForIndex(post.mdContent).slice(0, 100000),
}));
fs.writeFileSync(
  path.join(outputDir, 'assets', 'search-index.json'),
  JSON.stringify({ v: 1, posts: searchEntries })
);

const searchMainContent = `<article class="search-page">
  <header class="search-head">
    <h1 class="archive-title-large">Search<span class="accent">_</span></h1>
    <p class="archive-stats">full text across ${listedPosts.length} published posts</p>
  </header>
  <form class="search-box" action="/search/" method="get" role="search" id="search-form">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path></svg>
    <label class="sr-only" for="q">Search all posts</label>
    <input id="q" name="q" type="search" placeholder="Type to search the archive…" autocomplete="off" spellcheck="false" />
    <kbd class="search-key-hint" aria-hidden="true">press /</kbd>
  </form>
  <p class="search-status" id="search-status" role="status" aria-live="polite">Loading search index…</p>
  <ol class="search-results" id="search-results"></ol>
  <noscript><p class="search-noscript">JavaScript is off, so search can't run here. Every post is listed in the <a href="/archive/">archive</a>.</p></noscript>
  <script src="/assets/search.js" defer></script>
  <div class="back-link"><a href="/">← Back to Home</a><a href="/archive/">Browse archive</a></div>
</article>`;

const searchHtml = applyPageShell(baseTemplateContent, {
  title: `Search - ${SITE_NAME}`,
  description: `Full-text search across every published post on ${SITE_NAME}.`,
  canonicalPath: "/search",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: searchMainContent,
  navLinks,
});
fs.mkdirSync(path.join(outputDir, 'search'), { recursive: true });
fs.writeFileSync(path.join(outputDir, 'search', 'index.html'), searchHtml);
console.log(`Built search page (index: ${searchEntries.length} posts, ${Math.round(JSON.stringify(searchEntries).length / 1024)} KB).`);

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

// 8. 404 page (noindex, no canonical), _redirects, _headers
let notFoundHtml = applyPageShell(baseTemplateContent, {
  title: `Not found - ${SITE_NAME}`,
  description: "Page not found.",
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: `<article class="not-found">
    <p class="code-404" aria-hidden="true">404</p>
    <h1 class="sr-only">Not found</h1>
    <p>Signal lost — that page drifted out of orbit. Try the archive or search instead.</p>
    <div class="back-link"><a href="/">← Back to Home</a><a href="/archive/">Browse archive</a><a href="/search/">Search</a></div>
  </article>`,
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
