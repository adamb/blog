import { describe, it, expect, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function readPosts() {
  return fs.readdirSync('posts_src')
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const src = fs.readFileSync(path.join('posts_src', f), 'utf8');
      const fm = (src.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [, ''])[1];
      const get = (k) => ((fm.match(new RegExp(`^${k}:\\s*["']?(.*?)["']?\\s*$`, 'm')) || [])[1]);
      return {
        slug: get('slug') || f.replace(/\.md$/, ''),
        draft: get('draft') === 'true',
        unlisted: get('unlisted') === 'true',
      };
    });
}

describe('build output', () => {
  let posts;
  let index;
  let archive;

  beforeAll(() => {
    execSync('node build.js', { stdio: 'pipe' });
    posts = readPosts();
    index = JSON.parse(fs.readFileSync('dist/search-index.json', 'utf8'));
    archive = fs.readFileSync('dist/archive.html', 'utf8');
  }, 60000);

  it('search index and archive include every listed, published post', () => {
    const listed = posts.filter((p) => !p.draft && !p.unlisted);
    expect(index).toHaveLength(listed.length);
    for (const p of listed) {
      expect(index.some((e) => e.u.endsWith(`/${p.slug}/`))).toBe(true);
      expect(archive).toContain(`/${p.slug}/"`);
    }
    for (const e of index) {
      expect(e.t).toBeTruthy();
      expect(e.b.length).toBeGreaterThan(0);
      expect(e.b).not.toMatch(/<script/i);
    }
  });

  it('excludes drafts and unlisted posts from search and archive', () => {
    const hidden = posts.filter((p) => p.draft || p.unlisted);
    expect(hidden.length).toBeGreaterThan(0);
    for (const p of hidden) {
      expect(index.some((e) => e.u.endsWith(`/${p.slug}/`))).toBe(false);
      expect(archive).not.toContain(`/${p.slug}/"`);
    }
  });

  it('ships no AI rewrite UI and keeps analytics hooks', () => {
    const home = fs.readFileSync('dist/index.html', 'utf8');
    expect(fs.existsSync('functions/transform.js')).toBe(false);
    for (const html of [home, archive]) {
      expect(html).not.toMatch(/tone-controls|transformPost/);
      expect(html).toContain('<script src="/ga" defer></script>');
      expect(html).toContain("fetch('/track'");
    }
  });

  it('search page is noindex and the archive is in the sitemap', () => {
    const search = fs.readFileSync('dist/search.html', 'utf8');
    expect(search).toContain('<meta name="robots" content="noindex">');
    expect(search).not.toContain('rel="canonical"');
    expect(fs.readFileSync('dist/sitemap.xml', 'utf8')).toContain('https://blog.beguelin.com/archive</loc>');
  });
});
