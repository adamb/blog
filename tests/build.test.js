// Build output contract tests.
// Runs the real `node build.js` into dist/ and verifies:
//   - every published post page is generated with metadata and no tone UI
//   - /archive/ lists exactly the published + listed posts
//   - /assets/search-index.json covers exactly the same set (no drafts/unlisted)
//   - /search/ is accessible (labelled input, live region, search role)
//   - the retired AI transform feature leaves no traces
import { describe, it, expect, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const POSTS_SRC = 'posts_src';

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { frontmatter: {}, content };
  const frontmatter = {};
  match[1].split('\n').forEach((line) => {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      frontmatter[key] = value;
    }
  });
  return { frontmatter, content: match[2] };
}

function listedPostSlugs() {
  const listed = new Set();
  const unlisted = new Set();
  for (const file of fs.readdirSync(POSTS_SRC)) {
    if (path.extname(file) !== '.md') continue;
    const { frontmatter } = parseFrontmatter(
      fs.readFileSync(path.join(POSTS_SRC, file), 'utf8')
    );
    const slug = frontmatter.slug || path.basename(file, '.md');
    const date = frontmatter.date || '2025-01-01';
    const year = new Date(date).getFullYear();
    const month = String(new Date(date).getMonth() + 1).padStart(2, '0');
    const urlPath = `/${year}/${month}/${slug}/`;
    if (frontmatter.draft === 'true') continue;
    if (frontmatter.unlisted === 'true') {
      unlisted.add(urlPath);
    } else {
      listed.add(urlPath);
    }
  }
  return { listed, unlisted };
}

beforeAll(() => {
  execSync('node build.js', { timeout: 120_000, stdio: 'pipe' });
});

describe('build output: posts', () => {
  it('generates a page for every listed post with meta chips and visit counter', () => {
    const { listed } = listedPostSlugs();
    expect(listed.size).toBeGreaterThan(0);
    for (const urlPath of listed) {
      const file = path.join(DIST, urlPath, 'index.html');
      expect(fs.existsSync(file), `${urlPath} missing`).toBe(true);
      const html = fs.readFileSync(file, 'utf8');
      expect(html).toContain('class="post-meta"');
      expect(html).toContain('/visits?path=');
      expect(html).toContain('hx-get');
      expect(html).not.toContain('tone-btn');
    }
  });

  it('keeps article content intact on a sample post', () => {
    const html = fs.readFileSync(
      path.join(DIST, listedPostSlugs().listed.values().next().value, 'index.html'),
      'utf8'
    );
    expect(html).toContain('<articl');
    expect(html).toContain('id="post-content"');
  });
});

describe('build output: archive & search scope', () => {
  it('archive lists exactly the published, listed posts (no drafts, no unlisted)', () => {
    const { listed, unlisted } = listedPostSlugs();
    const html = fs.readFileSync(path.join(DIST, 'archive', 'index.html'), 'utf8');
    for (const urlPath of listed) {
      expect(html).toContain(`href="${urlPath}"`);
    }
    for (const urlPath of unlisted) {
      expect(html).not.toContain(urlPath);
    }
    // Draft slugs are not in the default build output at all.
  });

  it('search index covers exactly the published, listed posts', () => {
    const { listed, unlisted } = listedPostSlugs();
    const raw = fs.readFileSync(path.join(DIST, 'assets', 'search-index.json'), 'utf8');
    const index = JSON.parse(raw);
    expect(index.v).toBe(1);
    const urls = index.posts.map((p) => p.u);
    expect(new Set(urls)).toEqual(listed);
    for (const urlPath of unlisted) {
      expect(urls).not.toContain(urlPath);
    }
    // Every entry has searchable plain-text body content.
    for (const p of index.posts) {
      expect(typeof p.t).toBe('string');
      expect(p.t.length).toBeGreaterThan(0);
      expect(typeof p.b).toBe('string');
      expect(p.b).not.toMatch(/!\[|^#|\*\*/);
    }
  });

  it('search page is accessible and scriptable', () => {
    const html = fs.readFileSync(path.join(DIST, 'search', 'index.html'), 'utf8');
    expect(html).toContain('role="search"');
    expect(html).toMatch(/<label[^>]+for="q"/);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('/assets/search.js');
    expect(html).toContain('/archive/');
  });

  it('search client script exists and is dependency-free', () => {
    const js = fs.readFileSync('assets/search.js', 'utf8');
    expect(js).not.toMatch(/\bimport\b|\brequire\(/);
    expect(js).toContain('search-index.json');
    expect(js).toContain('statusEl');
  });
});

describe('build output: home, SEO, and removed features', () => {
  it('home page has hero, featured post, and ledger, without tone controls', () => {
    const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
    expect(html).toContain('hero-title');
    expect(html).toContain('featured-card');
    expect(html).toContain('post-list');
    expect(html).not.toContain('tone-controls');
    expect(html).not.toContain('transformPost');
    expect(html).not.toContain('transformed-content');
    const { unlisted } = listedPostSlugs();
    for (const urlPath of unlisted) {
      expect(html).not.toContain(urlPath);
    }
  });

  it('no trace of the transform endpoint remains', () => {
    expect(fs.existsSync('functions/transform.js')).toBe(false);
    expect(fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8')).not.toContain('/transform');
    const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
    expect(sitemap).not.toContain('/transform');
    expect(sitemap).toContain('/archive');
    const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
    expect(indexHtml).not.toContain('/transform');
  });

  it('404 page is noindex and links to home', () => {
    const html = fs.readFileSync(path.join(DIST, '404.html'), 'utf8');
    expect(html).toContain('noindex');
    expect(html).toContain('href="/"');
  });

  it('fonts are self-hosted and referenced', () => {
    expect(fs.existsSync('assets/fonts/atkinson-hyperlegible-400.woff2')).toBe(true);
    expect(fs.existsSync(path.join(DIST, 'assets', 'fonts', 'space-grotesk-var.woff2'))).toBe(true);
    const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
    expect(html).toContain('/assets/fonts/space-grotesk-var.woff2');
    expect(html).not.toContain('fonts.googleapis.com');
  });
});
