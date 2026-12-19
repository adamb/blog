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

function applyPageShell(template, { title, description, canonicalPath, imagePath, type, mainContent }) {
  let html = template;
  html = html.replace("<!-- PAGE_TITLE -->", escapeHtmlAttr(title));
  html = html.replace("<!-- SEO_HEAD -->", buildSeoHead({ title, description, canonicalPath, imagePath, type }));
  html = html.replace("<!-- MAIN_CONTENT -->", () => mainContent);
  html = html.replace("<!-- YEAR -->", String(new Date().getUTCFullYear()));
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
    const year = dateObj.getUTCFullYear();
    const month = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    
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


// More-posts block: prev/next by date plus up to 3 same-year posts
const listedPosts = postDataList.filter((p) => !p.unlisted && !p.draft);
function buildMorePosts(post) {
  const i = listedPosts.indexOf(post);
  const items = [];
  const seen = new Set([post]);
  const add = (p, label) => { if (p && !seen.has(p)) { seen.add(p); items.push(`<li>${label}<a href="${p.urlPath}">${escapeHtmlAttr(p.title)}</a></li>`); } };
  if (i >= 0) { add(listedPosts[i + 1], "← Previous: "); add(listedPosts[i - 1], "Next: "); }
  const y = post.dateObj.getUTCFullYear();
  listedPosts.filter((p) => p.dateObj.getUTCFullYear() === y && !seen.has(p)).slice(0, 3).forEach((p) => add(p, ""));
  if (!items.length) return "";
  return `<nav class="more-posts"><h3>More posts</h3><ul>${items.join("")}</ul></nav>`;
}

// 3. Generate individual full HTML pages for each post
const baseTemplateContent = fs.readFileSync(templatePath, "utf8");

postDataList.forEach((post) => {
  // Add date and visit counter after first header
  let contentWithDate = post.mdContent;
  const firstHeaderMatch = contentWithDate.match(/^(# .+)$/m);
  if (firstHeaderMatch) {
    const dateFormatted = new Date(post.date).toLocaleDateString('en-US', {
      timeZone: "UTC",
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    const encodedPath = encodeURIComponent(post.urlPath);
    const visitCounter = `<span class="visit-counter" hx-get="/visits?path=${encodedPath}" hx-trigger="load" hx-swap="innerHTML">
      <span class="visit-count">👁️ Loading...</span>
    </span>`;
    const draftIndicator = post.draft ? ' • <span class="draft-badge">DRAFT</span>' : '';
    contentWithDate = contentWithDate.replace(
      firstHeaderMatch[0],
      `${firstHeaderMatch[0]}\n*${dateFormatted} • ${visitCounter}${draftIndicator}*`
    );
  }
  
  const htmlBody = md.render(contentWithDate);
  
  const articleContent = `<article>
    <div id="post-content">${htmlBody}</div>
    ${buildMorePosts(post)}
    <div class="back-link"><a href="/">← Back to Home</a></div>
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

// Render once for discovery so code, link labels and raw HTML prose are searchable.
function plainText(html) {
  return md.utils.unescapeAll(html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/?(?:a|strong|em|code|span|b|i)\b[^>]*>/gi, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

const years = new Map();
const posts = listedPosts.map(post => {
  const html = md.render(post.mdContent);
  const text = plainText(html);
  const year = post.date.slice(0, 4);
  const intro = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)]
    .map(match => plainText(match[1])).find(Boolean) || "";
  const entry = {
    title: escapeHtmlAttr(post.title),
    url: post.urlPath,
    date: post.date,
    label: post.dateObj.toLocaleDateString("en-US", {month:"short",day:"numeric",timeZone:"UTC"}),
    minutes: Math.max(1, Math.ceil(text.split(" ").length / 220)),
    image: extractFirstImage(post.mdContent),
    text: escapeHtmlAttr(text),
    intro: escapeHtmlAttr(intro.length > 160 ? intro.slice(0,160).replace(/\s+\S*$/, "") + "…" : intro),
  };
  if (!years.has(year)) years.set(year, []);
  years.get(year).push(entry);
  return entry;
});

const archive = `
  <section class="archive">
    <h1>Archive<span>.</span></h1>
    <div id="filter" hidden>
      <label for="search">Search titles and full posts</label>
      <input type="search" id="search" autocomplete="off" placeholder="Try “Home Assistant”">
    </div>
    <p role="status" id="count">${posts.length} posts</p>
    <nav aria-label="Jump to year">${[...years.keys()].map(year =>
      `<a href="#y${year}">${year}</a>`).join("")}</nav>
    ${[...years].map(([year, entries]) => `
      <section id="y${year}">
        <h2>${year}</h2>
        ${entries.map(p => `<a class="entry" href="${p.url}" data-text="${p.text}">
          <time datetime="${p.date}">${p.label}</time>
          <span>${p.title}<small></small></span>
        </a>`).join("")}
      </section>`).join("")}
  </section>
  <script src="/assets/archive.js"></script>`;
fs.writeFileSync(path.join(outputDir, "archive.html"), applyPageShell(baseTemplateContent, {
  title: "Archive - " + SITE_NAME,
  description: "Browse and search all published posts on Adam’s Blog.",
  canonicalPath: "/archive",
  type: "website",
  imagePath: DEFAULT_OG_IMAGE,
  mainContent: archive,
}));

const home = `
  <section class="hero">
    <div>
      <h1>Adam’s Blog<span>.</span></h1>
      <p>Notes on tech, travel, and life<br> in Puerto Rico.</p>
    </div>
  </section>
  <div class="section-title">
    <h2>Latest posts</h2>
    <a href="/archive">All ${posts.length} posts →</a>
  </div>
  ${posts.slice(0, 8).map(p => `
    <article class="story">
      <div class="meta"><time datetime="${p.date}">${p.label}, ${p.date.slice(0,4)}</time> · ${p.minutes} min read</div>
      <h3><a href="${p.url}">${p.title}</a></h3>
      <p>${p.intro}</p>
      ${p.image ? `<img loading="lazy" alt="" src="${escapeHtmlAttr(p.image)}">` : ""}
    </article>`).join("")}
  <a class="more" href="/archive">Explore the archive →</a>`;
const indexHtml = applyPageShell(baseTemplateContent, {
  title: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: home,
});
fs.writeFileSync(path.join(outputDir, 'index.html'), indexHtml);

console.log("Built index.html and archive.html.");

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
  ...listedPosts.map((post) => ({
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
