import crypto from 'crypto';
// build.js
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import MarkdownIt from "markdown-it";
import { execSync } from "child_process";

const SITE_URL = "https://blog.beguelin.com";
const DEFAULT_OG_IMAGE = `${SITE_URL}/assets/blogico.png`;
const SITE_NAME = "Adam's Blog";
const DEFAULT_DESCRIPTION =
  "Adam Beguelin's personal blog — tech, travel, Home Assistant, AI experiments, and life between Puerto Rico and elsewhere.";

const TOPIC_RULES = [
  {
    name: "AI & Agents",
    slug: "ai-agents",
    patterns: [
      /\b(claude|chatgpt|grok|grokbot|hermes|ollama|comfyui|vlm|llm|wan 2\.2|flux|qwen|openai)\b/i,
      /\b(ai voices?|ai-powered|agent fleet|agents?|vision model|generative art)\b/i,
    ],
  },
  {
    name: "Home Assistant",
    slug: "home-assistant",
    patterns: [
      /\b(home assistant|ha news|hanews|thread network|matter over thread|esphome|gree|spiderplant|reolink|beach gate|remootio|gated community)\b/i,
    ],
  },
  {
    name: "Code & Systems",
    slug: "code-systems",
    patterns: [
      /\b(htmx|cloudflare|tailscale|magicdns|mysql|p5\.js|frame buffer|cm-2|thinking machines|programming languages|improvmx|usb tethering|blogging|build a new blog|more blog details|local gpu|4090|cardio)\b/i,
    ],
  },
  {
    name: "Travel & PR",
    slug: "travel-pr",
    patterns: [
      /\b(paris|travel|puerto rico|global entry|great barrier reef|east africa|finca del mar|rio grande|condado|gas station)\b/i,
    ],
  },
  {
    name: "Books, Film & Money",
    slug: "culture-money",
    patterns: [
      /\b(starter villain|scalzi|room next door|libby|library|meaning of life|favorite things|vanguard|schwab|lending club|growth hacking|virtual assistants|von neumann)\b/i,
    ],
  },
];

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeHtmlAttr(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function absoluteUrl(pathOrUrl) {
  if (!pathOrUrl) return SITE_URL + "/";
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (pathOrUrl.startsWith("/")) return SITE_URL + pathOrUrl;
  return `${SITE_URL}/${pathOrUrl}`;
}

export function slugifyHeading(text) {
  return (
    String(text || "")
      .toLowerCase()
      .replace(/<[^>]+>/g, "")
      .replace(/&[a-z0-9#]+;/gi, "")
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-") || "section"
  );
}

export function extractPlainText(markdown) {
  return String(markdown || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
    .replace(/```[\s\S]*?```/g, (block) => {
      // Keep non-mermaid code words lightly searchable without fence punctuation
      return block.replace(/```[a-z0-9_-]*\n?/gi, " ").replace(/```/g, " ");
    })
    .replace(/\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, " $1 ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~`>|]/g, " ")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function makeDescription(markdown, maxLength = 160) {
  let text = String(markdown || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/^#.*$/gm, "")
    .replace(/\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)/g, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[\]\([^)]+\)/g, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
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

export function generateSnippet(content, maxLength = 220) {
  const cleaned = String(content || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/^#.*$/gm, "")
    .replace(/\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)/g, "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "")
    .replace(/\[\]\([^)]+\)/g, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .trim();

  // Pick the first substantive paragraph (skip short italic photo captions)
  const paragraphs = cleaned
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0);

  const chosen =
    paragraphs.find((p) => p.length >= 45 && !/^By\s+/i.test(p) && !/CC BY/i.test(p)) ||
    paragraphs[0] ||
    "";

  if (chosen.length <= maxLength) return chosen;
  const sliced = chosen.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 100 ? sliced.slice(0, lastSpace) : sliced).trim() + "…";
}

export function extractFirstImage(content) {
  const mdMatch = String(content || "").match(/!\[([^\]]*)\]\(([^)]+)\)/);
  if (mdMatch) return mdMatch[2];
  const htmlMatch = String(content || "").match(/<img[^>]+src=["']([^"']+)["']/i);
  return htmlMatch ? htmlMatch[1] : null;
}

export function estimateReadingTime(markdown) {
  const plain = extractPlainText(markdown);
  const words = plain ? plain.split(/\s+/).length : 0;
  return Math.max(1, Math.round(words / 225));
}

export function classifyTopics(title, markdown, frontmatterTags = "") {
  if (frontmatterTags) {
    const manual = String(frontmatterTags)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (manual.length) return manual.slice(0, 3);
  }
  const haystack = `${title}\n${String(markdown || "").slice(0, 1800)}`;
  const matched = [];
  for (const rule of TOPIC_RULES) {
    if (rule.patterns.some((re) => re.test(haystack))) {
      matched.push(rule.name);
    }
  }
  if (!matched.length) matched.push("Notes");
  return matched.slice(0, 2);
}

export function formatDateLong(dateStr) {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateShort(dateStr) {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  });
}

export function parseFrontmatter(content) {
  const frontmatterRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;
  const match = String(content || "").match(frontmatterRegex);

  if (!match) {
    return { frontmatter: {}, content: String(content || "") };
  }

  const frontmatterText = match[1];
  const markdownContent = match[2];

  const frontmatter = {};
  frontmatterText.split("\n").forEach((line) => {
    const colonIndex = line.indexOf(":");
    if (colonIndex > 0) {
      const key = line.substring(0, colonIndex).trim();
      const value = line
        .substring(colonIndex + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
      frontmatter[key] = value;
    }
  });

  return { frontmatter, content: markdownContent };
}

export function buildSeoHead({ title, description, canonicalPath, imagePath, type = "article" }) {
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

function createMarkdownRenderer() {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: false });
  const state = { headings: [], seenIds: new Map(), imageCount: 0 };

  const defaultHeadingOpen =
    md.renderer.rules.heading_open ||
    ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token.tag === "h2" || token.tag === "h3") {
      const inlineToken = tokens[idx + 1];
      const text = inlineToken ? inlineToken.content : "";
      let id = slugifyHeading(text);
      const count = state.seenIds.get(id) || 0;
      state.seenIds.set(id, count + 1);
      if (count > 0) id = `${id}-${count + 1}`;
      token.attrSet("id", id);
      state.headings.push({
        level: token.tag === "h2" ? 2 : 3,
        id,
        text: text.replace(/`([^`]+)`/g, "$1").replace(/\*\*(.*?)\*\*/g, "$1").replace(/\*(.*?)\*/g, "$1"),
      });
    }
    return defaultHeadingOpen(tokens, idx, options, env, self);
  };

  const defaultTableOpen =
    md.renderer.rules.table_open ||
    ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  const defaultTableClose =
    md.renderer.rules.table_close ||
    ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.table_open = (tokens, idx, options, env, self) =>
    `<div class="table-wrap">${defaultTableOpen(tokens, idx, options, env, self)}`;
  md.renderer.rules.table_close = (tokens, idx, options, env, self) =>
    `${defaultTableClose(tokens, idx, options, env, self)}</div>`;

  const defaultImage =
    md.renderer.rules.image ||
    ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    state.imageCount += 1;
    if (state.imageCount > 1 && !token.attrGet("loading")) {
      token.attrSet("loading", "lazy");
    }
    if (!token.attrGet("decoding")) {
      token.attrSet("decoding", "async");
    }
    return defaultImage(tokens, idx, options, env, self);
  };

  return {
    render(markdown) {
      state.headings = [];
      state.seenIds = new Map();
      state.imageCount = 0;
      const html = md.render(markdown);
      return { html, headings: [...state.headings] };
    },
  };
}

function buildTopicPills(topics, linkToArchive = false) {
  return topics
    .map((topic) => {
      const label = escapeHtml(topic);
      if (linkToArchive) {
        return `<a class="topic-pill" href="/archive/?topic=${encodeURIComponent(topic)}">${label}</a>`;
      }
      return `<span class="topic-pill">${label}</span>`;
    })
    .join("");
}

function buildSubscribeSection(idSuffix = "home") {
  const inputId = `subscribe-email-${idSuffix}`;
  const statusId = `subscribe-status-${idSuffix}`;
  return `
    <section class="subscribe-band" aria-labelledby="subscribe-heading-${idSuffix}">
      <div class="subscribe-copy">
        <span class="eyebrow">DISPATCHES BY EMAIL</span>
        <h2 id="subscribe-heading-${idSuffix}">Get new lab notes in your inbox</h2>
        <p>Occasional posts on AI agents, Home Assistant, local GPUs, creative code, and life in Puerto Rico. No spam, one-click unsubscribe.</p>
      </div>
      <form class="subscribe-form" action="/api/subscribe" method="post" data-subscribe-form novalidate>
        <div class="subscribe-fields">
          <label for="${inputId}" class="sr-only">Email address</label>
          <input
            id="${inputId}"
            type="email"
            name="email"
            placeholder="you@domain.com"
            autocomplete="email"
            inputmode="email"
            required
          />
          <button type="submit" class="btn-primary">Subscribe</button>
        </div>
        <div id="${statusId}" class="subscribe-status" role="status" aria-live="polite" data-subscribe-status></div>
      </form>
    </section>
  `;
}

export function buildSearchIndexData(listedPosts) {
  return listedPosts
    .filter((post) => !post.draft && !post.unlisted)
    .map((post) => ({
      title: post.title,
      url: post.urlPath,
      date: post.date,
      year: post.year,
      dateFormatted: post.dateFormatted,
      readingTime: post.readingTime,
      topics: post.topics,
      excerpt: post.excerpt,
      image: post.firstImage || null,
      headings: post.headings.map((h) => h.text),
      body: post.plainText,
    }));
}

export function buildBlog({
  inputDir = "posts_src",
  pagesDir = "pages",
  outputDir = "dist",
  templatePath = "index_template.html",
  sourceAssetsDir = "assets",
  buildDrafts = false,
  silent = false,
} = {}) {
  const log = silent ? () => {} : console.log;
  const gitInfo = getGitInfo();
  const renderer = createMarkdownRenderer();
  const styleCssPath = path.join(path.dirname(templatePath), "assets", "style.css");
  const styleVersion = fs.existsSync(styleCssPath)
    ? crypto.createHash("sha256").update(fs.readFileSync(styleCssPath)).digest("hex").slice(0, 8)
    : gitInfo.hash;
  const baseTemplateContent = fs
    .readFileSync(templatePath, "utf8")
    .replace("/assets/style.css", "/assets/style.css?v=" + styleVersion);

  log(`Building blog${buildDrafts ? " (including drafts)" : ""} from ${gitInfo.branch}@${gitInfo.hash}...`);

  function applyPageShell(
    template,
    { title, description, canonicalPath, imagePath, type, mainContent, navLinks = "", activeNav = "", pageClass = "" }
  ) {
    let html = template;
    html = html.replace("<!-- PAGE_TITLE -->", escapeHtmlAttr(title));
    html = html.replace(
      "<!-- SEO_HEAD -->",
      buildSeoHead({ title, description, canonicalPath, imagePath, type })
    );
    html = html.replace("<!-- NAV_LINKS -->", navLinks);
    html = html.replace("<!-- MAIN_CONTENT -->", mainContent);
    html = html.replace("<!-- YEAR -->", String(new Date().getFullYear()));
    html = html.replace("<!-- GIT_INFO -->", escapeHtml(`${gitInfo.branch}@${gitInfo.hash}`));
    html = html.replace("<!-- PAGE_CLASS -->", escapeHtmlAttr(pageClass));

    // Mark active nav link for accessibility (aria-current="page")
    if (activeNav) {
      html = html.replace(
        new RegExp(`data-nav="${activeNav}"`),
        `data-nav="${activeNav}" aria-current="page" class="nav-link is-active"`
      );
    }
    return html;
  }

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 1. Read all markdown posts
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

      // Preserve exact URL generation behavior
      const dateObj = new Date(date);
      const year = dateObj.getFullYear();
      const month = String(dateObj.getMonth() + 1).padStart(2, "0");

      const urlPath = `/${year}/${month}/${slug}/`;
      const dirPath = path.join(outputDir, String(year), month, slug);
      const outputFilePath = path.join(dirPath, "index.html");

      // Extract leading H1 if present (preserves custom markdown H1 like CM-2 post)
      const firstHeaderMatch = content.match(/^# (.+)$/m);
      const displayTitle = firstHeaderMatch ? firstHeaderMatch[1].trim() : title;
      const bodyWithoutH1 = firstHeaderMatch
        ? content.replace(/^# .+\r?\n?/m, "")
        : content;

      const { html: renderedBody, headings } = renderer.render(bodyWithoutH1);
      const firstImage = extractFirstImage(content);
      const excerpt = generateSnippet(content, 210);
      const readingTime = estimateReadingTime(content);
      const topics = classifyTopics(title, content, frontmatter.tags);
      const plainText = extractPlainText(content);

      return {
        slug,
        title,
        displayTitle,
        date,
        year,
        month,
        dateFormatted: formatDateLong(date),
        dateShort: formatDateShort(date),
        draft,
        unlisted,
        mdContent: content,
        renderedBody,
        headings,
        firstImage,
        excerpt,
        readingTime,
        topics,
        plainText,
        urlPath,
        dirPath,
        filePath: outputFilePath,
        dateObj,
        fileCreationTime,
      };
    })
    .filter((post) => {
      if (post.draft && !buildDrafts) {
        log(`Skipping draft: ${post.title}`);
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const dateDiff = b.dateObj - a.dateObj;
      if (dateDiff !== 0) return dateDiff;
      return b.fileCreationTime - a.fileCreationTime;
    });

  // Strict listed published posts (always excludes drafts & unlisted)
  const listedPosts = postDataList.filter((p) => !p.unlisted && !p.draft);
  const homeFeedPosts = buildDrafts
    ? postDataList.filter((p) => !p.unlisted)
    : listedPosts;

  function buildMorePosts(post) {
    const idx = listedPosts.indexOf(post);
    const prevPost = idx >= 0 ? listedPosts[idx + 1] : null;
    const nextPost = idx >= 0 ? listedPosts[idx - 1] : null;
    const seen = new Set([post, prevPost, nextPost].filter(Boolean));
    const related = listedPosts
      .filter(
        (p) =>
          !seen.has(p) &&
          (p.topics.some((t) => post.topics.includes(t)) || p.year === post.year)
      )
      .slice(0, 3);

    if (!prevPost && !nextPost && !related.length) return "";

    const prevNextCards =
      prevPost || nextPost
        ? `<div class="post-pager">
            ${
              prevPost
                ? `<a class="pager-card pager-prev" href="${prevPost.urlPath}">
                    <span class="pager-label">← Older dispatch</span>
                    <span class="pager-title">${escapeHtml(prevPost.title)}</span>
                    <span class="pager-meta">${escapeHtml(prevPost.dateFormatted)}</span>
                  </a>`
                : `<div class="pager-spacer" aria-hidden="true"></div>`
            }
            ${
              nextPost
                ? `<a class="pager-card pager-next" href="${nextPost.urlPath}">
                    <span class="pager-label">Newer dispatch →</span>
                    <span class="pager-title">${escapeHtml(nextPost.title)}</span>
                    <span class="pager-meta">${escapeHtml(nextPost.dateFormatted)}</span>
                  </a>`
                : `<div class="pager-spacer" aria-hidden="true"></div>`
            }
          </div>`
        : "";

    const relatedHtml = related.length
      ? `<div class="related-block">
          <h3>More from the lab</h3>
          <ul class="related-list">
            ${related
              .map(
                (p) =>
                  `<li>
                    <a href="${p.urlPath}">
                      <span class="related-title">${escapeHtml(p.title)}</span>
                      <span class="related-date">${escapeHtml(p.dateFormatted)}</span>
                    </a>
                  </li>`
              )
              .join("")}
          </ul>
        </div>`
      : "";

    return `<nav class="more-posts" aria-label="Continue reading">${prevNextCards}${relatedHtml}</nav>`;
  }

  // 2. Generate individual post pages (exact preserved URLs)
  postDataList.forEach((post) => {
    const encodedPath = encodeURIComponent(post.urlPath);
    const visitCounter = `<span class="visit-counter" hx-get="/visits?path=${encodedPath}" hx-trigger="load" hx-swap="innerHTML"><span class="visit-count">👁️ Loading…</span></span>`;
    const draftBadge = post.draft ? `<span class="draft-badge">DRAFT</span>` : "";
    const unlistedBadge = post.unlisted ? `<span class="unlisted-badge">UNLISTED</span>` : "";

    const showToc = post.headings.length >= 3;
    const tocHtml = showToc
      ? `<aside class="article-toc" aria-label="Table of contents">
          <div class="toc-inner">
            <div class="toc-label">On this page</div>
            <ol class="toc-list">
              ${post.headings
                .map(
                  (h) =>
                    `<li class="toc-item toc-level-${h.level}"><a href="#${escapeHtmlAttr(h.id)}">${escapeHtml(h.text)}</a></li>`
                )
                .join("")}
            </ol>
          </div>
        </aside>`
      : "";

    const articleContent = `
      <div class="reading-progress" aria-hidden="true"><div class="reading-progress-bar" id="reading-progress-bar"></div></div>
      <div class="article-shell${showToc ? " has-toc" : ""}">
        <article class="post-article">
          <header class="article-header">
            <nav class="breadcrumb" aria-label="Breadcrumb">
              <a href="/">Home</a>
              <span aria-hidden="true">/</span>
              <a href="/archive/">Archive</a>
              <span aria-hidden="true">/</span>
              <a href="/archive/#year-${post.year}">${post.year}</a>
            </nav>
            <div class="article-badges">
              ${buildTopicPills(post.topics, true)}
              ${draftBadge}
              ${unlistedBadge}
            </div>
            <h1>${escapeHtml(post.displayTitle)}</h1>
            <div class="article-meta">
              <time datetime="${escapeHtmlAttr(post.date)}">${escapeHtml(post.dateFormatted)}</time>
              <span class="meta-sep" aria-hidden="true">•</span>
              <span>${post.readingTime} min read</span>
              <span class="meta-sep" aria-hidden="true">•</span>
              ${visitCounter}
            </div>
          </header>

          <div id="post-content" class="prose">
            ${post.renderedBody}
          </div>

          <footer class="article-footer">
            ${buildMorePosts(post)}
            ${buildSubscribeSection("article")}
            <div class="back-link">
              <a href="/">← Back to Home</a>
              <a href="/archive/">Browse Full Archive →</a>
            </div>
          </footer>
        </article>
        ${tocHtml}
      </div>
    `;

    const postTitle = `${post.title} - ${SITE_NAME}`;
    const postDescription = makeDescription(post.mdContent);
    const postPageHtml = applyPageShell(baseTemplateContent, {
      title: postTitle,
      description: postDescription,
      canonicalPath: post.urlPath,
      imagePath: post.firstImage,
      type: "article",
      mainContent: articleContent,
      pageClass: "page-article",
    });

    fs.mkdirSync(post.dirPath, { recursive: true });
    fs.writeFileSync(post.filePath, postPageHtml);
    log(`Built ${post.urlPath}index.html`);
  });

  log(`Built ${postDataList.length} post page(s).`);

  // 3. Generate static pages (about, interview-chief-of-staff, etc.)
  if (fs.existsSync(pagesDir)) {
    const pageFiles = fs.readdirSync(pagesDir).filter((f) => path.extname(f) === ".md");

    pageFiles.forEach((file) => {
      const pagePath = path.join(pagesDir, file);
      const mdContent = fs.readFileSync(pagePath, "utf8");
      const { frontmatter, content } = parseFrontmatter(mdContent);

      const slug = frontmatter.slug || path.basename(file, ".md");
      const title = frontmatter.title || slug;
      const firstHeaderMatch = content.match(/^# (.+)$/m);
      const displayTitle = firstHeaderMatch ? firstHeaderMatch[1].trim() : title;
      const bodyWithoutH1 = firstHeaderMatch
        ? content.replace(/^# .+\r?\n?/, "")
        : content;
      const { html: htmlBody } = renderer.render(bodyWithoutH1);

      const articleContent = `
        <div class="article-shell">
          <article class="post-article static-page">
            <header class="article-header">
              <nav class="breadcrumb" aria-label="Breadcrumb">
                <a href="/">Home</a>
                <span aria-hidden="true">/</span>
                <span>${escapeHtml(displayTitle)}</span>
              </nav>
              <h1>${escapeHtml(displayTitle)}</h1>
            </header>
            <div id="post-content" class="prose">
              ${htmlBody}
            </div>
            <footer class="article-footer">
              ${slug === "about" ? buildSubscribeSection("about") : ""}
              <div class="back-link">
                <a href="/">← Back to Home</a>
                <a href="/archive/">Browse Full Archive →</a>
              </div>
            </footer>
          </article>
        </div>
      `;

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
        activeNav: slug === "about" ? "about" : "",
        pageClass: "page-static",
      });

      const pageOutputPath = path.join(outputDir, `${slug}.html`);
      fs.writeFileSync(pageOutputPath, pageHtml);
      log(`Built page: /${slug}.html`);
    });
  }

  // 4. Generate search-index.json (ONLY listed published posts)
  const searchIndex = buildSearchIndexData(listedPosts);
  fs.writeFileSync(
    path.join(outputDir, "search-index.json"),
    JSON.stringify(searchIndex)
  );
  log(`Wrote search-index.json (${searchIndex.length} listed published posts).`);

  // 5. Generate browsable /archive/index.html (ONLY listed published posts)
  const yearsMap = new Map();
  const topicCounts = new Map();
  listedPosts.forEach((post) => {
    if (!yearsMap.has(post.year)) yearsMap.set(post.year, []);
    yearsMap.get(post.year).push(post);
    post.topics.forEach((t) => topicCounts.set(t, (topicCounts.get(t) || 0) + 1));
  });

  const sortedYears = [...yearsMap.keys()].sort((a, b) => b - a);
  const sortedTopics = [...topicCounts.entries()].sort((a, b) => b[1] - a[1]);

  const archiveYearSections = sortedYears
    .map((year) => {
      const postsInYear = yearsMap.get(year);
      const itemsHtml = postsInYear
        .map((post) => {
          const thumbHtml = post.firstImage
            ? `<div class="archive-thumb"><img src="${escapeHtmlAttr(post.firstImage)}" alt="" loading="lazy" decoding="async" /></div>`
            : "";
          return `
            <li class="archive-row" data-url="${escapeHtmlAttr(post.urlPath)}" data-year="${post.year}" data-date="${escapeHtmlAttr(post.date)}" data-topics="${escapeHtmlAttr(post.topics.join("|"))}">
              <a class="archive-card" href="${post.urlPath}">
                <div class="archive-date-col">
                  <time datetime="${escapeHtmlAttr(post.date)}">${escapeHtml(post.dateShort)}</time>
                  <span class="archive-read-time">${post.readingTime} min</span>
                </div>
                <div class="archive-main-col">
                  <h3 class="archive-title">${escapeHtml(post.title)}</h3>
                  <p class="archive-excerpt" data-default-excerpt="${escapeHtmlAttr(post.excerpt)}">${escapeHtml(post.excerpt)}</p>
                  <div class="archive-topics">${buildTopicPills(post.topics, false)}</div>
                </div>
                ${thumbHtml}
              </a>
            </li>
          `;
        })
        .join("");

      return `
        <section class="archive-year-group" id="year-${year}" data-year-group="${year}" aria-labelledby="heading-year-${year}">
          <div class="archive-year-rail">
            <h2 id="heading-year-${year}">${year}</h2>
            <span class="year-count" data-year-count="${year}">${postsInYear.length} ${postsInYear.length === 1 ? "post" : "posts"}</span>
          </div>
          <ol class="archive-list">
            ${itemsHtml}
          </ol>
        </section>
      `;
    })
    .join("");

  const archiveContent = `
    <section class="archive-hero">
      <div class="archive-hero-top">
        <span class="eyebrow">COMPLETE INDEX • ${sortedYears[sortedYears.length - 1] || ""}—${sortedYears[0] || ""}</span>
        <h1>Archive &amp; Full-Text Search</h1>
        <p class="archive-subtitle">Every listed published post from Adam's lab notebook (${listedPosts.length} dispatches). Search full article text, filter by topic, or jump by year.</p>
      </div>

      <div class="archive-controls" role="search" aria-label="Filter and search archive">
        <div class="archive-search-box">
          <label for="archive-search-input" class="sr-only">Search all published posts</label>
          <svg class="search-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input
            type="search"
            id="archive-search-input"
            placeholder="Full-text search across titles, code, places, and ideas…"
            autocomplete="off"
            spellcheck="false"
          />
          <button type="button" id="archive-search-clear" class="clear-btn" aria-label="Clear search" hidden>Clear</button>
        </div>

        <div class="archive-filter-bar">
          <div class="filter-group" role="group" aria-label="Filter by topic">
            <button type="button" class="filter-pill is-active" data-topic-filter="all" aria-pressed="true">
              All <span class="pill-count">${listedPosts.length}</span>
            </button>
            ${sortedTopics
              .map(
                ([topic, count]) =>
                  `<button type="button" class="filter-pill" data-topic-filter="${escapeHtmlAttr(topic)}" aria-pressed="false">
                    ${escapeHtml(topic)} <span class="pill-count">${count}</span>
                  </button>`
              )
              .join("")}
          </div>

          <div class="archive-sort-wrap">
            <label for="archive-sort" class="sr-only">Sort order</label>
            <select id="archive-sort" class="archive-sort-select">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
            <button type="button" class="btn-ghost btn-random" data-random-post>
              <span aria-hidden="true">🎲</span> Surprise me
            </button>
          </div>
        </div>

        <div class="year-jump-bar" aria-label="Jump to year">
          <span class="year-jump-label">Jump:</span>
          ${sortedYears
            .map(
              (year) =>
                `<a class="year-chip" href="#year-${year}">${year}<span>${yearsMap.get(year).length}</span></a>`
            )
            .join("")}
        </div>
      </div>

      <div id="archive-status" class="archive-status" role="status" aria-live="polite">
        Showing all ${listedPosts.length} published posts
      </div>
    </section>

    <div id="archive-results" class="archive-timeline">
      ${archiveYearSections}
    </div>

    <div id="archive-empty" class="archive-empty" hidden>
      <h2>No matching dispatches</h2>
      <p>Nothing in the published archive matched those terms. Try fewer words or reset your filters.</p>
      <button type="button" id="archive-reset-btn" class="btn-primary">Reset filters</button>
    </div>

    ${buildSubscribeSection("archive")}
  `;

  const archiveDir = path.join(outputDir, "archive");
  fs.mkdirSync(archiveDir, { recursive: true });
  const archiveHtml = applyPageShell(baseTemplateContent, {
    title: `Archive - ${SITE_NAME}`,
    description: `Browse and search all ${listedPosts.length} published posts on ${SITE_NAME}.`,
    canonicalPath: "/archive/",
    imagePath: DEFAULT_OG_IMAGE,
    type: "website",
    mainContent: archiveContent,
    activeNav: "archive",
    pageClass: "page-archive",
  });
  fs.writeFileSync(path.join(archiveDir, "index.html"), archiveHtml);
  log(`Built /archive/index.html (${listedPosts.length} listed published posts).`);

  // 6. Generate curated editorial homepage (index.html)
  const featuredPost = homeFeedPosts[0] || null;
  const cardLimit = 13; // One featured post and twelve recent cards.
  const recentPosts = homeFeedPosts.slice(1, cardLimit);
  const olderPosts = homeFeedPosts.slice(cardLimit);
  const oldestYear = sortedYears[sortedYears.length - 1] || 2013;
  const newestYear = sortedYears[0] || new Date().getFullYear();

  const featuredHtml = featuredPost
    ? `
      <section class="featured-section" aria-label="Latest dispatch">
        <article class="featured-card${featuredPost.draft ? " draft-post" : ""}${featuredPost.firstImage ? "" : " featured-no-image"}">
          ${
            featuredPost.firstImage
              ? `<a class="featured-media" href="${featuredPost.urlPath}" tabindex="-1" aria-hidden="true">
                  <img src="${escapeHtmlAttr(featuredPost.firstImage)}" alt="${escapeHtmlAttr(featuredPost.title)}" decoding="async" />
                </a>`
              : ""
          }
          <div class="featured-body">
            <div class="card-kicker-row">
              <span class="kicker-live"><span class="pulse-dot" aria-hidden="true"></span> LATEST DISPATCH</span>
              ${featuredPost.draft ? `<span class="draft-badge">DRAFT</span>` : ""}
              <span class="card-meta-inline">${escapeHtml(featuredPost.dateFormatted)} · ${featuredPost.readingTime} min read</span>
            </div>
            <h2><a href="${featuredPost.urlPath}">${escapeHtml(featuredPost.title)}</a></h2>
            <p class="featured-excerpt">${escapeHtml(featuredPost.excerpt)}</p>
            <div class="featured-footer">
              <div class="card-topics">${buildTopicPills(featuredPost.topics, true)}</div>
              <a class="read-cta" href="${featuredPost.urlPath}">Read dispatch <span aria-hidden="true">→</span></a>
            </div>
          </div>
        </article>
      </section>
    `
    : "";

  const recentCardsHtml = recentPosts
    .map((post, idx) => {
      const spanClass = idx === 0 || idx === 1 ? "card-wide" : "card-std";
      const hasImg = Boolean(post.firstImage);
      const mediaHtml = hasImg
        ? `<a class="post-card-media" href="${post.urlPath}" tabindex="-1" aria-hidden="true">
            <img src="${escapeHtmlAttr(post.firstImage)}" alt="${escapeHtmlAttr(post.title)}" loading="lazy" decoding="async" />
          </a>`
        : `<div class="post-card-signal-bar" aria-hidden="true">
            <span class="signal-code">${post.year}.${post.month}</span>
            <span class="signal-dots"><i></i><i></i><i></i></span>
          </div>`;

      return `
        <article class="post-card ${spanClass}${hasImg ? " has-media" : " text-only"}${post.draft ? " draft-post" : ""}">
          ${mediaHtml}
          <div class="post-card-body">
            <div class="post-card-meta">
              <time datetime="${escapeHtmlAttr(post.date)}">${escapeHtml(post.dateFormatted)}</time>
              <span aria-hidden="true">·</span>
              <span>${post.readingTime} min</span>
              ${post.draft ? `<span class="draft-badge">DRAFT</span>` : ""}
            </div>
            <h3><a href="${post.urlPath}">${escapeHtml(post.title)}</a></h3>
            <p class="post-card-excerpt">${escapeHtml(post.excerpt)}</p>
            <div class="post-card-foot">
              <div class="card-topics">${buildTopicPills(post.topics, false)}</div>
              <a class="card-arrow" href="${post.urlPath}" aria-label="Read ${escapeHtmlAttr(post.title)}">→</a>
            </div>
          </div>
        </article>
      `;
    })
    .join("\n");

  const olderPostsHtml = olderPosts.length ? `
    <section id="older-posts" class="older-section" aria-labelledby="older-heading">
      <div class="section-header">
        <h2 id="older-heading">Older posts</h2>
      </div>
      <ul class="older-posts">
        ${olderPosts.map((post) => `
          <li>
            <a href="${escapeHtmlAttr(post.urlPath)}">
              <time datetime="${escapeHtmlAttr(post.date)}">${escapeHtml(post.dateShort)} ${post.year}</time>
              <span>${escapeHtml(post.title)}${post.draft ? ' <span class="draft-badge">DRAFT</span>' : ''}</span>
            </a>
          </li>`).join("")}
      </ul>
    </section>` : "";

  const homeContent = `
    <section class="hero-deck">
      <div class="hero-copy">
        <div class="hero-eyebrow">
          <span class="pulse-dot" aria-hidden="true"></span>
          <span>RIO GRANDE, PR · LAB NOTEBOOK</span>
        </div>
        <h1 class="hero-title">Building, breaking &amp; learning in public.</h1>
        <p class="hero-lead">
          AI agents, Home Assistant hacks, local GPUs, creative code, travel dispatches, and occasional glitches in the Matrix — by Adam Beguelin.
        </p>
        <div class="hero-actions">
          <button type="button" class="hero-search-cta" data-open-search>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <span>Search ${listedPosts.length} dispatches…</span>
            <kbd>/</kbd>
          </button>
          <a class="btn-primary" href="/archive/">Full Archive →</a>
          <button type="button" class="btn-ghost" data-random-post>
            <span aria-hidden="true">🎲</span> Random
          </button>
        </div>
      </div>

      <div class="hero-console" aria-label="Connection Machine inspired interactive LED telemetry panel">
        <div class="console-header">
          <span class="console-title">CM-2 SIGNAL MATRIX</span>
          <div class="console-actions">
            <button type="button" class="console-btn" id="cm2-pulse-btn" title="Trigger cellular pulse">Pulse</button>
            <a class="console-link" href="/2025/06/thinking-machines-frame-buffer/" title="Read about Adam's 1989 CM-2 supercomputer art">1989 ↗</a>
          </div>
        </div>
        <div class="cm2-grid" id="cm2-grid" role="img" aria-label="Interactive decorative 12 by 6 cyan LED matrix"></div>
        <div class="console-stats">
          <div class="stat-cell">
            <span class="stat-value">${listedPosts.length}</span>
            <span class="stat-label">Dispatches</span>
          </div>
          <div class="stat-cell">
            <span class="stat-value">${oldestYear}–${newestYear}</span>
            <span class="stat-label">Log Span</span>
          </div>
          <div class="stat-cell">
            <span class="stat-value">${sortedTopics.length}</span>
            <span class="stat-label">Topics</span>
          </div>
        </div>
      </div>
    </section>

    ${featuredHtml}

    <section class="recent-section" aria-labelledby="recent-heading">
      <div class="section-header">
        <div>
          <span class="eyebrow">RECENT TRANSMISSIONS</span>
          <h2 id="recent-heading">Latest from the notebook</h2>
        </div>
        <a class="section-more-link" href="/archive/">Browse all ${listedPosts.length} posts →</a>
      </div>
      <div id="post-list" class="bento-grid">
        ${recentCardsHtml}
      </div>
    </section>

    ${olderPostsHtml}

    <section class="archive-callout" aria-labelledby="archive-callout-heading">
      <div class="archive-callout-copy">
        <span class="eyebrow">TIME MACHINE</span>
        <h2 id="archive-callout-heading">Explore the complete archive</h2>
        <p>Every published dispatch back to ${oldestYear} — searchable by full text, grouped by year, and filterable by topic.</p>
      </div>
      <div class="archive-callout-years">
        ${sortedYears
          .map(
            (year) =>
              `<a class="callout-year-pill" href="/archive/#year-${year}"><strong>${year}</strong><span>${yearsMap.get(year).length}</span></a>`
          )
          .join("")}
        <a class="btn-primary callout-all-btn" href="/archive/">Open Archive →</a>
      </div>
    </section>

    ${buildSubscribeSection("home")}
  `;

  const indexHtml = applyPageShell(baseTemplateContent, {
    title: SITE_NAME,
    description: DEFAULT_DESCRIPTION,
    canonicalPath: "/",
    imagePath: DEFAULT_OG_IMAGE,
    type: "website",
    mainContent: homeContent,
    activeNav: "home",
    pageClass: "page-home",
  });
  fs.writeFileSync(path.join(outputDir, "index.html"), indexHtml);
  log("Rebuilt dist/index.html.");

  // 7. Copy static assets to dist/assets
  const assetsDir = path.join(outputDir, "assets");
  if (!fs.existsSync(assetsDir)) {
    fs.mkdirSync(assetsDir, { recursive: true });
  }
  if (fs.existsSync(sourceAssetsDir)) {
    const assetFiles = fs
      .readdirSync(sourceAssetsDir)
      .filter((file) => !file.startsWith("."))
      .filter((file) => fs.statSync(path.join(sourceAssetsDir, file)).isFile());

    assetFiles.forEach((file) => {
      fs.copyFileSync(path.join(sourceAssetsDir, file), path.join(assetsDir, file));
    });
    log(`Copied ${assetFiles.length} asset files to ${assetsDir}/`);
  }

  // 8. robots.txt + sitemap.xml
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

  const newestLastmod = listedPosts.length
    ? String(listedPosts[0].date)
    : new Date().toISOString().slice(0, 10);
  const sitemapUrls = [
    { loc: `${SITE_URL}/`, lastmod: newestLastmod },
    { loc: `${SITE_URL}/archive/`, lastmod: newestLastmod },
    { loc: `${SITE_URL}/about`, lastmod: newestLastmod },
    ...listedPosts.map((post) => ({
      loc: absoluteUrl(post.urlPath),
      lastmod: post.date,
    })),
  ];

  const sitemapEntries = sitemapUrls
    .map((u) =>
      ["  <url>", "    <loc>" + u.loc + "</loc>", "    <lastmod>" + u.lastmod + "</lastmod>", "  </url>"].join("\n")
    )
    .join("\n");
  const sitemapXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    sitemapEntries,
    "</urlset>",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outputDir, "sitemap.xml"), sitemapXml);
  log(`Wrote robots.txt and sitemap.xml (${sitemapUrls.length} URLs).`);

  // 9. 404 page (noindex, no canonical), _redirects, _headers
  let notFoundHtml = applyPageShell(baseTemplateContent, {
    title: `Not found - ${SITE_NAME}`,
    description: "Page not found.",
    canonicalPath: "/",
    imagePath: DEFAULT_OG_IMAGE,
    type: "website",
    mainContent: `
      <section class="not-found-panel">
        <span class="eyebrow">SIGNAL LOST · HTTP 404</span>
        <h1>Nothing at this coordinate</h1>
        <p>The page you're looking for moved, never existed, or vanished into the Matrix.</p>
        <div class="not-found-actions">
          <a class="btn-primary" href="/">← Back to Home</a>
          <a class="btn-ghost" href="/archive/">Browse Archive</a>
          <button type="button" class="btn-ghost" data-open-search>Search Posts</button>
        </div>
      </section>
    `,
    pageClass: "page-404",
  });
  notFoundHtml = notFoundHtml
    .replace(/\s*<link rel="canonical"[^>]*>/, "")
    .replace(/\s*<meta property="og:url"[^>]*>/, "")
    .replace("</head>", `  <meta name="robots" content="noindex">\n</head>`);
  fs.writeFileSync(path.join(outputDir, "404.html"), notFoundHtml);

  const redirectLines = [
    "/feed.xml / 301",
    "/rss.xml / 301",
    "/pages/interview-chief-of-staff.md /interview-chief-of-staff 301",
    ...postDataList
      .filter((p) => !p.draft)
      .map((p) => `${p.urlPath.replace(/\/$/, "")}.html ${p.urlPath} 301`),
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
  log(`Wrote 404.html, _redirects (${redirectLines.length} rules), _headers.`);

  return {
    postsBuilt: postDataList.length,
    listedPostsCount: listedPosts.length,
    searchIndexCount: searchIndex.length,
    sitemapUrlCount: sitemapUrls.length,
  };
}

// Run when invoked directly via CLI
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const buildDrafts = process.argv.includes("--buildDrafts") || process.argv.includes("-D");
  buildBlog({ buildDrafts });
}
