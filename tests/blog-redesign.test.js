import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

import { buildBlog, parseFrontmatter } from "../build.js";
import { tokenizeQuery, searchPosts, extractSnippetParts } from "../assets/site.js";

describe("Blog build, archive, search index & AI retirement", () => {
  let tmpDir;
  let tmpDraftsDir;
  let buildSummary;
  let draftBuildSummary;
  let allSrcPosts;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "blog-build-test-"));
    tmpDraftsDir = fs.mkdtempSync(path.join(os.tmpdir(), "blog-build-drafts-"));

    allSrcPosts = fs
      .readdirSync("posts_src")
      .filter((f) => f.endsWith(".md"))
      .map((file) => {
        const raw = fs.readFileSync(path.join("posts_src", file), "utf8");
        const { frontmatter } = parseFrontmatter(raw);
        const slug = frontmatter.slug || path.basename(file, ".md");
        const date = frontmatter.date || "2025-01-01";
        const d = new Date(date);
        const urlPath = `/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${slug}/`;
        return {
          file,
          slug,
          title: frontmatter.title || slug,
          draft: frontmatter.draft === "true" || frontmatter.draft === true,
          unlisted: frontmatter.unlisted === "true" || frontmatter.unlisted === true,
          urlPath,
        };
      });

    buildSummary = buildBlog({ outputDir: tmpDir, buildDrafts: false, silent: true });
    draftBuildSummary = buildBlog({ outputDir: tmpDraftsDir, buildDrafts: true, silent: true });
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(tmpDraftsDir, { recursive: true, force: true });
  });

  it("retires AI rewriting endpoint, UI, and obsolete test completely", () => {
    expect(fs.existsSync("functions/transform.js")).toBe(false);
    expect(fs.existsSync("tests/transform.test.js")).toBe(false);

    const samplePostHtml = fs.readFileSync(
      path.join(tmpDir, "2026/11/seven-minute-cardio/index.html"),
      "utf8"
    );
    expect(samplePostHtml).not.toContain("tone-controls");
    expect(samplePostHtml).not.toContain("transformPost");
    expect(samplePostHtml).not.toContain("/transform");

    const robotsTxt = fs.readFileSync(path.join(tmpDir, "robots.txt"), "utf8");
    expect(robotsTxt).not.toContain("/transform");
  });

  it("links every listed published post from home and includes it in search and the archive, excluding drafts and unlisted", () => {
    const expectedListed = allSrcPosts.filter((p) => !p.draft && !p.unlisted);
    const expectedExcluded = allSrcPosts.filter((p) => p.draft || p.unlisted);

    expect(expectedListed.length).toBeGreaterThan(30);
    expect(expectedExcluded.length).toBeGreaterThan(0);

    const searchIndex = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "search-index.json"), "utf8")
    );
    const archiveHtml = fs.readFileSync(path.join(tmpDir, "archive/index.html"), "utf8");
    const homeHtml = fs.readFileSync(path.join(tmpDir, "index.html"), "utf8");
    const sitemapXml = fs.readFileSync(path.join(tmpDir, "sitemap.xml"), "utf8");

    expect(searchIndex.length).toBe(expectedListed.length);
    expect(buildSummary.listedPostsCount).toBe(expectedListed.length);

    const indexedUrls = new Set(searchIndex.map((p) => p.url));

    for (const post of expectedListed) {
      expect(indexedUrls.has(post.urlPath)).toBe(true);
      expect(homeHtml).toContain(`href="${post.urlPath}"`);
      expect(archiveHtml).toContain(`href="${post.urlPath}"`);
      expect(sitemapXml).toContain(`https://blog.beguelin.com${post.urlPath}`);
    }

    for (const post of expectedExcluded) {
      expect(indexedUrls.has(post.urlPath)).toBe(false);
      expect(archiveHtml).not.toContain(post.urlPath);
      expect(homeHtml).not.toContain(post.urlPath);
      expect(sitemapXml).not.toContain(post.urlPath);
    }

    // Even in --buildDrafts mode, search-index.json and /archive/ strictly exclude drafts & unlisted
    const draftBuildIndex = JSON.parse(
      fs.readFileSync(path.join(tmpDraftsDir, "search-index.json"), "utf8")
    );
    const draftBuildArchive = fs.readFileSync(
      path.join(tmpDraftsDir, "archive/index.html"),
      "utf8"
    );
    expect(draftBuildIndex.length).toBe(expectedListed.length);
    expect(draftBuildSummary.searchIndexCount).toBe(expectedListed.length);
    for (const post of expectedExcluded) {
      expect(draftBuildArchive).not.toContain(post.urlPath);
    }
  });

  it("still builds unlisted posts at their direct URLs while keeping them out of listings", () => {
    const unlistedPost = allSrcPosts.find((p) => p.unlisted && !p.draft);
    expect(unlistedPost).toBeDefined();
    const directPath = path.join(tmpDir, unlistedPost.urlPath.replace(/^\//, ""), "index.html");
    expect(fs.existsSync(directPath)).toBe(true);
  });

  it("preserves URLs, SEO tags, GA, visit tracking, visit counter, subscriptions, and 404/redirects/headers", () => {
    const postHtml = fs.readFileSync(
      path.join(tmpDir, "2026/09/can-a-yard-camera-tell-if-my-beach-gate-is-open/index.html"),
      "utf8"
    );
    expect(postHtml).toContain(
      '<link rel="canonical" href="https://blog.beguelin.com/2026/09/can-a-yard-camera-tell-if-my-beach-gate-is-open/" />'
    );
    expect(postHtml).toContain('<meta property="og:type" content="article" />');
    expect(postHtml).toContain('<script src="/ga" defer></script>');
    expect(postHtml).toContain("fetch('/track'");
    expect(postHtml).toContain('hx-get="/visits?path=%2F2026%2F09%2Fcan-a-yard-camera-tell-if-my-beach-gate-is-open%2F"');
    expect(postHtml).toContain('action="/api/subscribe"');
    const header = postHtml.split("</header>")[0];
    expect(header).toContain('id="open-search-btn"');
    expect(header).toContain('action="/api/subscribe" method="post" data-subscribe-form');
    expect(header).toContain('type="email" name="email"');
    expect(header).toContain('type="submit">Subscribe</button>');
    expect(header).toContain('role="status" data-subscribe-status');
    expect(postHtml).toContain('<div class="table-wrap"><table>');

    const archiveHtml = fs.readFileSync(path.join(tmpDir, "archive/index.html"), "utf8");
    expect(archiveHtml).toContain('<link rel="canonical" href="https://blog.beguelin.com/archive/" />');
    expect(archiveHtml).toContain('id="search-dialog"');
    expect(archiveHtml).toContain('id="archive-search-input"');

    const aboutHtml = fs.readFileSync(path.join(tmpDir, "about.html"), "utf8");
    expect(aboutHtml).toContain('<link rel="canonical" href="https://blog.beguelin.com/about" />');

    const notFoundHtml = fs.readFileSync(path.join(tmpDir, "404.html"), "utf8");
    expect(notFoundHtml).toContain('<meta name="robots" content="noindex">');
    expect(notFoundHtml).not.toContain('rel="canonical"');

    const sitemapXml = fs.readFileSync(path.join(tmpDir, "sitemap.xml"), "utf8");
    expect(sitemapXml).toContain("https://blog.beguelin.com/archive/");
    expect(sitemapXml).toContain("https://blog.beguelin.com/about");

    const redirects = fs.readFileSync(path.join(tmpDir, "_redirects"), "utf8");
    expect(redirects).toContain("/feed.xml / 301");
    expect(redirects).toContain("/pages/interview-chief-of-staff.md /interview-chief-of-staff 301");
    expect(redirects).toContain("/2026/11/seven-minute-cardio.html /2026/11/seven-minute-cardio/ 301");

    const headers = fs.readFileSync(path.join(tmpDir, "_headers"), "utf8");
    expect(headers).toContain("X-Robots-Tag: noindex");
  });

  it("includes accessible landmarks, skip link, search dialog attributes, and full-text bodies", () => {
    const homeHtml = fs.readFileSync(path.join(tmpDir, "index.html"), "utf8");
    expect(homeHtml).toContain('class="skip-link" href="#content"');
    expect(homeHtml).toContain('aria-haspopup="dialog"');
    expect(homeHtml).toContain('role="combobox"');
    expect(homeHtml).toContain('role="listbox"');
    expect(homeHtml).toContain('aria-live="polite"');

    const searchIndex = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "search-index.json"), "utf8")
    );
    // Verify body text (not just titles/excerpts) is indexed
    const beachGate = searchIndex.find((p) => p.url.includes("beach-gate"));
    expect(beachGate).toBeDefined();
    expect(beachGate.body).toContain("MYGGBETT");
    expect(beachGate.body).not.toContain("<script");
  });
});

describe("Full-text search engine", () => {
  const sampleIndex = [
    {
      title: "Can a Yard Camera Tell If My Beach Gate Is Open?",
      url: "/2026/09/can-a-yard-camera-tell-if-my-beach-gate-is-open/",
      date: "2026-09-03",
      year: 2026,
      dateFormatted: "September 3, 2026",
      readingTime: 4,
      topics: ["AI & Agents", "Home Assistant"],
      excerpt: "Decorative wooden double gate on the beach.",
      headings: ["The setup", "Models we tried"],
      body: "Reolink Beach cam on Home Hub using qwen3.5:397b-cloud and an IKEA MYGGBETT Matter over Thread sensor.",
    },
    {
      title: "Thinking Machines Frame Buffer",
      url: "/2025/06/thinking-machines-frame-buffer/",
      date: "2025-06-25",
      year: 2025,
      dateFormatted: "June 25, 2025",
      readingTime: 5,
      topics: ["Code & Systems"],
      excerpt: "Generative art on a CM-2 supercomputer in Boulder.",
      headings: ["The Framebuffer", "My C* Program"],
      body: "Connection Machine CM-2 with 65,536 1-bit processors at NCAR in Boulder Colorado.",
    },
    {
      title: "Paris Travel Tips",
      url: "/2025/06/paris-travel-tips/",
      date: "2025-06-02",
      year: 2025,
      dateFormatted: "June 2, 2025",
      readingTime: 3,
      topics: ["Travel & PR"],
      excerpt: "Neighborhoods, bakeries, and metro passes.",
      headings: ["Getting around"],
      body: "Take the Navigo Easy card and visit Le Marais for coffee near the beach gate mention.",
    },
  ];

  it("tokenizes queries cleanly", () => {
    expect(tokenizeQuery("  CM-2  Supercomputer! ")).toEqual(["cm-2", "supercomputer"]);
    expect(tokenizeQuery("Café   Paris")).toEqual(["cafe", "paris"]);
  });

  it("ranks exact title matches above distant body matches", () => {
    const results = searchPosts(sampleIndex, "beach gate");
    expect(results.length).toBe(2);
    expect(results[0].post.url).toContain("beach-gate");
  });

  it("finds full-text body terms that are not in the title or excerpt", () => {
    const results = searchPosts(sampleIndex, "MYGGBETT Reolink");
    expect(results.length).toBe(1);
    expect(results[0].post.url).toContain("beach-gate");
  });

  it("combines topic filtering with full-text search", () => {
    const allResults = searchPosts(sampleIndex, "beach gate");
    expect(allResults.length).toBe(2);

    const travelOnly = searchPosts(sampleIndex, "beach gate", { topic: "Travel & PR" });
    expect(travelOnly.length).toBe(1);
    expect(travelOnly[0].post.url).toContain("paris-travel-tips");
  });

  it("extracts highlighted contextual snippet parts without raw HTML injection", () => {
    const parts = extractSnippetParts(
      "Using <script>alert(1)</script> MYGGBETT sensor on the ocean side.",
      ["myggbett"]
    );
    expect(parts.some((p) => p.highlight && p.text.toLowerCase() === "myggbett")).toBe(true);
    const joined = parts.map((p) => p.text).join("");
    expect(joined).toContain("MYGGBETT");
  });
});
