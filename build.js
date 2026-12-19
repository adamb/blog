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

function escapeHtml(value) {
  return escapeHtmlAttr(value);
}

function absoluteUrl(pathOrUrl) {
  if (!pathOrUrl) return SITE_URL + "/";
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (pathOrUrl.startsWith("/")) return SITE_URL + pathOrUrl;
  return `${SITE_URL}/${pathOrUrl}`;
}

function markdownToPlain(markdown) {
  return String(markdown || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#>*_`~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function makeDescription(markdown, maxLength = 160) {
  let text = markdownToPlain(markdown)
    .replace(/^#.*$/gm, "")
    .trim();
  if (text.length <= maxLength) return text || DEFAULT_DESCRIPTION;
  const sliced = text.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim() + "…";
}

function extractFirstImage(content) {
  const imageMatch = content.match(/!\[[^\]]*\]\(([^)]+)\)/);
  return imageMatch ? imageMatch[1] : null;
}

function formatDisplayDate(dateStr) {
  const [year, month, day] = String(dateStr).split("-").map(Number);
  if (!year || !month || !day) return dateStr;
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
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

function applyPageShell(template, { title, description, canonicalPath, imagePath, type, mainContent, navLinks = "", extraHead = "" }) {
  let html = template;
  html = html.replace("<!-- PAGE_TITLE -->", escapeHtmlAttr(title));
  html = html.replace("<!-- SEO_HEAD -->", buildSeoHead({ title, description, canonicalPath, imagePath, type }));
  html = html.replace("<!-- NAV_LINKS -->", navLinks);
  html = html.replace("<!-- MAIN_CONTENT -->", mainContent);
  html = html.replace("<!-- EXTRA_HEAD -->", extraHead);
  html = html.replace("<!-- YEAR -->", String(new Date().getFullYear()));
  html = html.replace("<!-- GIT_INFO -->", `${gitInfo.branch}@${gitInfo.hash}`);
  return html;
}

const buildDrafts = process.argv.includes("--buildDrafts") || process.argv.includes("-D");

function getGitInfo() {
  try {
    const branch = execSync("git rev-parse --abbrev-ref HEAD", { encoding: "utf8" }).trim();
    const hash = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
    return { branch, hash };
  } catch (error) {
    console.warn("Could not get git info:", error.message);
    return { branch: "unknown", hash: "unknown" };
  }
}

const gitInfo = getGitInfo();
console.log(`Building blog${buildDrafts ? " (including drafts)" : ""} from ${gitInfo.branch}@${gitInfo.hash}...`);

function parseFrontmatter(content) {
  const frontmatterRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;
  const match = content.match(frontmatterRegex);

  if (!match) {
    return { frontmatter: {}, content };
  }

  const frontmatterText = match[1];
  const markdownContent = match[2];
  const frontmatter = {};
  frontmatterText.split("\n").forEach((line) => {
    const colonIndex = line.indexOf(":");
    if (colonIndex > 0) {
      const key = line.substring(0, colonIndex).trim();
      const value = line.substring(colonIndex + 1).trim().replace(/^["']|["']$/g, "");
      frontmatter[key] = value;
    }
  });

  return { frontmatter, content: markdownContent };
}

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const postDataList = fs
  .readdirSync(inputDir)
  .filter((f) => path.extname(f) === ".md")
  .map((file) => {
    const filePath = path.join(inputDir, file);
    const mdContent = fs.readFileSync(filePath, "utf8");
    const { frontmatter, content } = parseFrontmatter(mdContent);

    const fileStats = fs.statSync(filePath);
    const fileCreationTime = fileStats.birthtime;

    const slug = frontmatter.slug || path.basename(file, ".md");
    const title = frontmatter.title || slug;
    const date = frontmatter.date || "2025-01-01";
    const draft = frontmatter.draft === "true" || frontmatter.draft === true;
    const unlisted = frontmatter.unlisted === "true" || frontmatter.unlisted === true;

    const dateObj = new Date(date);
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, "0");

    const urlPath = `/${year}/${month}/${slug}/`;
    const dirPath = path.join(outputDir, String(year), month, slug);
    const outputFilePath = path.join(dirPath, "index.html");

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
      fileCreationTime,
    };
  })
  .filter((post) => {
    if (post.draft && !buildDrafts) {
      console.log(`Skipping draft: ${post.title}`);
      return false;
    }
    return true;
  })
  .sort((a, b) => {
    const dateDiff = b.dateObj - a.dateObj;
    if (dateDiff !== 0) {
      return dateDiff;
    }
    return b.fileCreationTime - a.fileCreationTime;
  });

const navLinks = "";
const listedPosts = postDataList.filter((p) => !p.unlisted && !p.draft);
const subscriptionForm = fs.existsSync("components/subscription-form.html")
  ? fs.readFileSync("components/subscription-form.html", "utf8")
  : "";

function generateSnippet(content, maxLength = 220) {
  const withoutTitle = String(content || "").replace(/^#.*$/gm, "");
  const snippet = markdownToPlain(withoutTitle);
  if (snippet.length <= maxLength) return snippet;
  const sliced = snippet.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim() + "…";
}

function searchFormMarkup(idPrefix = "home") {
  return `<form class="search-form" role="search" action="/search" method="get">
    <label for="${idPrefix}-search-input">Search posts</label>
    <input id="${idPrefix}-search-input" name="q" type="search" placeholder="Search titles and full post text" autocomplete="off" />
    <button type="submit">Search</button>
  </form>`;
}

function buildMorePosts(post) {
  const i = listedPosts.indexOf(post);
  const items = [];
  const seen = new Set([post]);
  const add = (p, label) => {
    if (p && !seen.has(p)) {
      seen.add(p);
      items.push(`<li>${label}<a href="${p.urlPath}">${escapeHtml(p.title)}</a></li>`);
    }
  };
  if (i >= 0) {
    add(listedPosts[i + 1], "← Previous: ");
    add(listedPosts[i - 1], "Next: ");
  }
  const y = post.dateObj.getFullYear();
  listedPosts.filter((p) => p.dateObj.getFullYear() === y && !seen.has(p)).slice(0, 3).forEach((p) => add(p, ""));
  if (!items.length) return "";
  return `<nav class="more-posts" aria-label="More posts"><h2>More posts</h2><ul>${items.join("")}</ul></nav>`;
}

const baseTemplateContent = fs.readFileSync(templatePath, "utf8");

postDataList.forEach((post) => {
  let contentWithDate = post.mdContent;
  const firstHeaderMatch = contentWithDate.match(/^(# .+)$/m);
  if (firstHeaderMatch) {
    const dateFormatted = formatDisplayDate(post.date);
    const encodedPath = encodeURIComponent(post.urlPath);
    const visitCounter = `<span class="visit-counter" hx-get="/visits?path=${encodedPath}" hx-trigger="load" hx-swap="innerHTML">
      <span class="visit-count">Loading visits…</span>
    </span>`;
    const draftIndicator = post.draft ? ' • <span class="draft-badge">DRAFT</span>' : "";
    contentWithDate = contentWithDate.replace(
      firstHeaderMatch[0],
      `${firstHeaderMatch[0]}\n*${dateFormatted} • ${visitCounter}${draftIndicator}*`
    );
  }

  const htmlBody = md.render(contentWithDate);
  const articleContent = `<article class="post-body">
    <div id="post-content">${htmlBody}</div>
  </article>
  ${buildMorePosts(post)}
  ${subscriptionForm}
  <div class="back-link"><a href="/">← Back to Home</a> · <a href="/archive">Archive</a></div>`;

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

  fs.mkdirSync(post.dirPath, { recursive: true });
  fs.writeFileSync(post.filePath, postPageHtml);
  console.log(`Built ${post.urlPath}index.html`);
});

console.log(`Built ${postDataList.length} post page(s).`);

if (fs.existsSync(pagesDir)) {
  const pageFiles = fs.readdirSync(pagesDir).filter((f) => path.extname(f) === ".md");

  pageFiles.forEach((file) => {
    const pagePath = path.join(pagesDir, file);
    const mdContent = fs.readFileSync(pagePath, "utf8");
    const { frontmatter, content } = parseFrontmatter(mdContent);

    const slug = frontmatter.slug || path.basename(file, ".md");
    const title = frontmatter.title || slug;
    const htmlBody = md.render(content);

    const articleContent = `<article class="post-body">
      <div id="post-content">${htmlBody}</div>
    </article>
    ${subscriptionForm}
    <div class="back-link"><a href="/">← Back to Home</a></div>`;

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

const assetsDir = path.join(outputDir, "assets");
if (!fs.existsSync(assetsDir)) {
  fs.mkdirSync(assetsDir, { recursive: true });
}

const sourceAssetsDir = "assets";
if (fs.existsSync(sourceAssetsDir)) {
  const assetFiles = fs
    .readdirSync(sourceAssetsDir)
    .filter((file) => !file.startsWith("."))
    .filter((file) => fs.statSync(path.join(sourceAssetsDir, file)).isFile());

  assetFiles.forEach((file) => {
    fs.copyFileSync(path.join(sourceAssetsDir, file), path.join(assetsDir, file));
  });
  console.log(`Copied ${assetFiles.length} asset files to dist/assets/`);
}

fs.copyFileSync("lib/search.js", path.join(assetsDir, "search-lib.js"));

function postCard(post, { featured = false } = {}) {
  const dateFormatted = formatDisplayDate(post.date);
  const snippet = generateSnippet(post.mdContent);
  const firstImage = extractFirstImage(post.mdContent);
  const draftIndicator = post.draft ? ' <span class="draft-badge">DRAFT</span>' : "";
  const image = firstImage
    ? `<div class="${featured ? "featured-media" : "post-card-media"}"><a href="${post.urlPath}"><img src="${escapeHtmlAttr(firstImage)}" alt="${escapeHtmlAttr(post.title)}"></a></div>`
    : "";

  if (featured) {
    return `<article class="featured panel">
      <div class="featured-copy">
        <p class="panel-kicker">Latest transmission</p>
        <h2><a href="${post.urlPath}">${escapeHtml(post.title)}${draftIndicator}</a></h2>
        <p class="post-meta">${dateFormatted}</p>
        <p>${escapeHtml(snippet)}</p>
        <p><a class="chip" href="${post.urlPath}">Read the post</a></p>
      </div>
      ${image}
    </article>`;
  }

  return `<article class="post-card panel${firstImage ? "" : " no-image"}">
    ${image}
    <div class="post-card-body">
      <p class="post-meta">${dateFormatted}</p>
      <h2><a href="${post.urlPath}">${escapeHtml(post.title)}${draftIndicator}</a></h2>
      <p>${escapeHtml(snippet)}</p>
    </div>
  </article>`;
}

const homePosts = postDataList.filter((post) => !post.unlisted);
const featuredPost = homePosts[0];
const recentPosts = homePosts.slice(1, 9);
const homeContent = `
  <section class="hero">
    <p class="hero-kicker">A night-shift notebook from the island</p>
    <h1>Field notes, machines, and small adventures.</h1>
    <p class="lede">Tech, travel, Home Assistant, and whatever else is humming on the workbench. Search the full text, or browse the archive by year.</p>
    ${searchFormMarkup("home")}
  </section>
  <div class="home-layout">
    ${featuredPost ? postCard(featuredPost, { featured: true }) : "<p>No posts yet.</p>"}
    <div class="section-head">
      <h2>Recent posts</h2>
      <a class="chip" href="/archive">Open the archive</a>
    </div>
    <div class="post-grid">
      ${recentPosts.map((post) => postCard(post)).join("\n")}
    </div>
    ${subscriptionForm}
  </div>
`;

const indexHtml = applyPageShell(baseTemplateContent, {
  title: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: homeContent,
  navLinks,
});
fs.writeFileSync(path.join(outputDir, "index.html"), indexHtml);
console.log("Rebuilt index.html with updated nav and default content.");

const searchIndex = {
  generatedAt: new Date().toISOString(),
  posts: listedPosts.map((post) => ({
    title: post.title,
    url: post.urlPath,
    date: post.date,
    excerpt: generateSnippet(post.mdContent, 180),
    text: markdownToPlain(post.mdContent),
  })),
};
fs.writeFileSync(path.join(outputDir, "search-index.json"), JSON.stringify(searchIndex));

const searchHtml = applyPageShell(baseTemplateContent, {
  title: `Search - ${SITE_NAME}`,
  description: "Search the full text of published posts on Adam's Blog.",
  canonicalPath: "/search",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  extraHead: `<script type="module" src="/assets/search.js"></script>`,
  mainContent: `<section class="search-panel">
    <p class="panel-kicker">Full-text lookup</p>
    <h1 class="page-title">Search</h1>
    <p class="lede">Find posts by title or by words buried in the article. Drafts and unlisted notes stay out of the index.</p>
    <form class="search-form" id="search-form" role="search" action="/search" method="get" data-index="/search-index.json">
      <label for="search-input">Search posts</label>
      <input id="search-input" name="q" type="search" placeholder="Try “Thread”, “Paris”, or “gas station”" autocomplete="off" />
      <button type="submit">Search</button>
    </form>
    <p id="search-status" class="search-status" aria-live="polite">Loading the search index…</p>
    <ol id="search-results" class="search-results"></ol>
    <noscript>
      <p>Search needs JavaScript. You can still <a href="/archive">browse the archive</a>.</p>
    </noscript>
  </section>`,
});
fs.writeFileSync(path.join(outputDir, "search.html"), searchHtml);

const postsByYear = new Map();
listedPosts.forEach((post) => {
  const year = String(post.date).slice(0, 4);
  if (!postsByYear.has(year)) postsByYear.set(year, []);
  postsByYear.get(year).push(post);
});
const years = [...postsByYear.keys()];
const archiveHtml = applyPageShell(baseTemplateContent, {
  title: `Archive - ${SITE_NAME}`,
  description: "Browse every listed published post on Adam's Blog, grouped by year.",
  canonicalPath: "/archive",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: `<section class="archive-panel">
    <p class="panel-kicker">${listedPosts.length} published posts</p>
    <h1 class="page-title">Archive</h1>
    <p class="lede">Every listed post, newest first. Drafts and unlisted pages are left off this shelf. Prefer hunting by phrase? <a href="/search">Search the full text</a>.</p>
    <nav class="year-jump" aria-label="Years">${years.map((year) => `<a class="chip" href="#year-${year}">${year}</a>`).join("")}</nav>
    ${years
      .map((year) => {
        const items = postsByYear
          .get(year)
          .map(
            (post) => `<li>
              <a href="${post.urlPath}">
                <span class="archive-date">${escapeHtml(formatDisplayDate(post.date))}</span>
                <span>${escapeHtml(post.title)}</span>
              </a>
            </li>`
          )
          .join("");
        return `<section class="archive-year" id="year-${year}"><h2>${year}</h2><ol class="archive-list">${items}</ol></section>`;
      })
      .join("\n")}
  </section>`,
});
fs.writeFileSync(path.join(outputDir, "archive.html"), archiveHtml);
console.log("Wrote search.html, archive.html, and search-index.json.");

const robotsTxt = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /admin/
Disallow: /stats
Disallow: /track
Disallow: /ga

Sitemap: ${SITE_URL}/sitemap.xml
`;
fs.writeFileSync(path.join(outputDir, "robots.txt"), robotsTxt);

const newestLastmod = listedPosts.length ? String(listedPosts[0].date) : new Date().toISOString().slice(0, 10);
const sitemapUrls = [
  { loc: `${SITE_URL}/`, lastmod: newestLastmod },
  { loc: `${SITE_URL}/about`, lastmod: newestLastmod },
  { loc: `${SITE_URL}/archive`, lastmod: newestLastmod },
  { loc: `${SITE_URL}/search`, lastmod: newestLastmod },
  ...listedPosts.map((post) => ({
    loc: absoluteUrl(post.urlPath),
    lastmod: post.date,
  })),
];

const sitemapEntries = sitemapUrls
  .map((u) => {
    return ["  <url>", "    <loc>" + u.loc + "</loc>", "    <lastmod>" + u.lastmod + "</lastmod>", "  </url>"].join("\n");
  })
  .join("\n");
const sitemapXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  sitemapEntries,
  "</urlset>",
  "",
].join("\n");
fs.writeFileSync(path.join(outputDir, "sitemap.xml"), sitemapXml);
console.log(`Wrote robots.txt and sitemap.xml (${sitemapUrls.length} URLs).`);

let notFoundHtml = applyPageShell(baseTemplateContent, {
  title: `Not found - ${SITE_NAME}`,
  description: "Page not found.",
  canonicalPath: "/",
  imagePath: DEFAULT_OG_IMAGE,
  type: "website",
  mainContent: `<article class="not-found"><h1>Not found</h1><p>Sorry, that page does not exist.</p><div class="back-link"><a href="/">← Back to Home</a> · <a href="/archive">Archive</a></div></article>`,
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
