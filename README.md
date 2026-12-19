# HTMX Static Blog (Neon Tide theme)

A static blog built with HTMX that generates HTML from markdown files. Dark navy/cyan "Neon Tide" visual identity with self-hosted fonts (Space Grotesk, Atkinson Hyperlegible, JetBrains Mono), an accessible client-side full-text search, and a browsable by-year archive.

## Core Features

- **Static Site Generation**: Converts markdown files to HTML with dynamic navigation
- **HTMX Integration**: Visit counters (per-post, via KV) without page reloads
- **Full-text Search**: `/search/` scores a build-time index (`/assets/search-index.json`) client-side — accessible, shareable `?q=` URLs, works during typing
- **Archive**: `/archive/` lists every published, listed post grouped by year (drafts and unlisted posts excluded)
- **Visit Tracking**: Cloudflare KV (`VISIT_LOG`) plus optional GA4 via `/ga`
- **SEO**: Per-page title/description/canonical/Open Graph/Twitter tags, plus `robots.txt` and `sitemap.xml` from `build.js`
- **Static Pages**: Support for non-blog pages like About

## Architecture

### File Structure
```
blog/
├── index_template.html     ← Base template with NAV_LINKS and MAIN_CONTENT placeholders
├── build.js               ← Build script that processes markdown → HTML (posts, index, archive, search, sitemap, robots, 404, redirects)
├── package.json           ← Dependencies (markdown-it)
├── posts_src/             ← Source markdown files for blog posts (use "# Title" as first line)
├── pages/                 ← Source markdown files for static pages (like about)
├── posts/                 ← Generated HTML files (auto-created)
├── assets/style.css       ← "Neon Tide" theme
├── assets/search.js       ← Client-side full-text search
├── assets/fonts/          ← Self-hosted woff2 fonts
├── functions/             ← Cloudflare Pages Functions
│   ├── track.js           ← Visit tracking
│   ├── visits.js          ← Visit counter API
│   └── stats.js           ← Analytics endpoint
└── wrangler.toml          ← Cloudflare configuration
```

### Build Process

1. **Content Creation**: 
   - Write blog posts as markdown in `posts_src/`
   - Write static pages as markdown in `pages/`
2. **Build**: `npm run build` converts markdown to HTML using markdown-it
3. **Template Processing**: 
   - Generates full HTML pages using `index_template.html` with sticky header, skip-link, and footer chrome
   - Emits post pages, home (hero + featured + ledger), `/archive/`, `/search/` + search index, 404, `robots.txt`, `sitemap.xml`, `_redirects`, `_headers`
4. **Search Index**: Built from published, listed posts only (drafts and `unlisted` posts excluded)

### Cloudflare Pages Setup

- **Functions**: Serverless endpoints in `/functions/`
- **KV Storage**: `VISIT_LOG` namespace for analytics
- **Environment**: Separate preview/production configurations

## Development

### Build Commands
- `npm run build` - Converts markdown files to HTML and regenerates index.html
- `npm run build:drafts` - Same as build but includes draft posts (equivalent to `node build.js --buildDrafts`)

## Analytics (GA4)

Public pages load `/ga` (see `functions/ga.js`). That Pages Function emits the GA4 gtag loader **only** when the Cloudflare Pages secret `GA_MEASUREMENT_ID` is set and matches `/^G-[A-Z0-9]+$/`. Otherwise it returns a no-op script.

- Do **not** commit a measurement ID.
- Create a dedicated GA4 property/data stream for `blog.beguelin.com` (do not reuse other sites).
- Set the secret in the Cloudflare Pages project: `GA_MEASUREMENT_ID=G-XXXXXXXX`.
- Admin/stats HTML responses are `noindex` and do not load `/ga`.
- Existing `VISIT_LOG` KV tracking (`/track`, `/visits`) is unchanged.
