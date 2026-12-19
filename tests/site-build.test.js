import { describe, it, expect, beforeAll } from "vitest";
import { execSync } from "child_process";
import fs from "fs";
import path from "path";

const ROOT = path.resolve(".");
const DIST = path.join(ROOT, "dist");

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { frontmatter: {}, content };
  const frontmatter = {};
  match[1].split("\n").forEach((line) => {
    const colonIndex = line.indexOf(":");
    if (colonIndex > 0) {
      const key = line.substring(0, colonIndex).trim();
      const value = line.substring(colonIndex + 1).trim().replace(/^["']|["']$/g, "");
      frontmatter[key] = value;
    }
  });
  return { frontmatter, content: match[2] };
}

function loadPosts() {
  return fs
    .readdirSync(path.join(ROOT, "posts_src"))
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const raw = fs.readFileSync(path.join(ROOT, "posts_src", file), "utf8");
      const { frontmatter, content } = parseFrontmatter(raw);
      const slug = frontmatter.slug || path.basename(file, ".md");
      const date = frontmatter.date || "2025-01-01";
      const dateObj = new Date(date);
      const year = dateObj.getFullYear();
      const month = String(dateObj.getMonth() + 1).padStart(2, "0");
      return {
        slug,
        title: frontmatter.title || slug,
        date,
        draft: frontmatter.draft === "true",
        unlisted: frontmatter.unlisted === "true",
        urlPath: `/${year}/${month}/${slug}/`,
        content,
      };
    });
}

function readDist(rel) {
  return fs.readFileSync(path.join(DIST, rel), "utf8");
}

describe("site build: search, archive, and retired AI rewriting", () => {
  const posts = loadPosts();
  const listed = posts
    .filter((post) => !post.draft && !post.unlisted)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const drafts = posts.filter((post) => post.draft);
  const unlisted = posts.filter((post) => post.unlisted);

  beforeAll(() => {
    execSync("node build.js", { cwd: ROOT, stdio: "pipe" });
  });

  it("keeps published post URLs and still builds unlisted pages", () => {
    for (const post of listed) {
      const file = path.join(DIST, post.urlPath, "index.html");
      expect(fs.existsSync(file), file).toBe(true);
    }
    for (const post of unlisted) {
      const file = path.join(DIST, post.urlPath, "index.html");
      expect(fs.existsSync(file), file).toBe(true);
    }
  });

  it("omits draft pages from a default build", () => {
    for (const post of drafts) {
      const file = path.join(DIST, post.urlPath, "index.html");
      expect(fs.existsSync(file), file).toBe(false);
    }
  });

  it("writes a full-text search index of listed published posts only", () => {
    const index = JSON.parse(readDist("search-index.json"));
    expect(Array.isArray(index.posts)).toBe(true);
    const urls = index.posts.map((post) => post.url).sort();
    expect(urls).toEqual(listed.map((post) => post.urlPath).sort());
    for (const post of index.posts) {
      expect(post.title).toBeTruthy();
      expect(post.text.length).toBeGreaterThan(20);
      expect(post.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const blob = JSON.stringify(index);
    for (const post of [...drafts, ...unlisted]) {
      expect(blob).not.toContain(post.urlPath);
      expect(blob).not.toContain(post.title);
    }
  });

  it("publishes an accessible search page wired to the index", () => {
    const html = readDist("search.html");
    expect(html).toContain('role="search"');
    expect(html).toContain('id="search-input"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("/assets/search.js");
    expect(html).toContain("/search-index.json");
    expect(html).toContain('href="/archive"');
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/blog\.beguelin\.com\/search"/);
    expect(fs.existsSync(path.join(DIST, "assets", "search.js"))).toBe(true);
  });

  it("builds a browsable archive of every listed published post", () => {
    const html = readDist("archive.html");
    expect(html).toMatch(/<h1[^>]*>Archive<\/h1>/);
    for (const post of listed) {
      expect(html).toContain(`href="${post.urlPath}"`);
      expect(html).toContain(post.title);
    }
    for (const post of [...drafts, ...unlisted]) {
      expect(html).not.toContain(`href="${post.urlPath}"`);
    }
    expect(html).toContain('href="/search"');
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/blog\.beguelin\.com\/archive"/);
  });

  it("exposes search and archive from the home page and keeps SEO plus analytics", () => {
    const html = readDist("index.html");
    expect(html).toContain('href="/search"');
    expect(html).toContain('href="/archive"');
    expect(html).toContain('role="search"');
    expect(html).toContain('src="/ga"');
    expect(html).toContain("/track");
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/blog\.beguelin\.com\/"/);
    expect(html).toContain("subscription-form");
    for (const post of listed.slice(0, 5)) {
      expect(html).toContain(post.urlPath);
    }
    for (const post of unlisted) {
      expect(html).not.toContain(post.urlPath);
    }
  });

  it("retires AI rewriting from posts, functions, and the transform endpoint", () => {
    expect(fs.existsSync(path.join(ROOT, "functions", "transform.js"))).toBe(false);
    const sample = listed[0];
    const html = readDist(path.join(sample.urlPath, "index.html"));
    expect(html).not.toContain("tone-controls");
    expect(html).not.toContain("transformPost");
    expect(html).not.toContain("/transform");
    expect(html).toContain('src="/ga"');
    expect(html).toContain("visit-counter");
    expect(html).toContain("subscription-form");
    const robots = readDist("robots.txt");
    expect(robots).not.toContain("/transform");
    const sitemap = readDist("sitemap.xml");
    expect(sitemap).toContain("https://blog.beguelin.com/archive");
    expect(sitemap).toContain("https://blog.beguelin.com/search");
    for (const post of unlisted) {
      expect(sitemap).not.toContain(post.slug);
    }
  });
});
