# Adam's Blog

A static blog built with HTMX that generates HTML from markdown files, with full-text search, a year-by-year archive, and email subscriptions.

## Core Features

- **Static Site Generation**: Converts markdown files to HTML with a distinctive dark navy/cyan design
- **Full-text Search**: Client-side search across every published post (accessible combobox, keyboard navigable)
- **Archive**: A browsable `/archive/` page grouping all published posts by year
- **Email Subscriptions**: HTMX-powered subscribe form with email verification and one-click unsubscribe
- **Visit Tracking**: Cloudflare KV (`VISIT_LOG`) plus optional GA4 via `/ga`
- **SEO**: Per-page title/description/canonical/Open Graph/Twitter tags, plus `robots.txt` and `sitemap.xml` from `build.js`
- **Static Pages**: Support for non-blog pages like About

## Architecture

### File Structure
```
blog/
├── index_template.html     ← Base template (header, search overlay, footer, subscribe)
├── build.js                ← Build script that processes markdown → HTML, search index, archive
├── package.json            ← Dependencies (markdown-it)
├── posts_src/              ← Source markdown files for blog posts (use "# Title" as first line)
├── pages/                  ← Source markdown files for static pages (like about)
├── assets/style.css        ← Styling ("Deep Signal" theme)
├── assets/search.js        ← Client-side search + archive filter
├── components/             ← Reusable fragments (subscription form)
├── functions/              ← Cloudflare Pages Functions (track, visits, ga, api/*)
└── wrangler.toml           ← Cloudflare configuration
```

### Build Process

1. **Content Creation**:
   - Write blog posts as markdown in `posts_src/`
   - Write static pages as markdown in `pages/`
2. **Build**: `npm run build` converts markdown to HTML using markdown-it
3. **Outputs**: post pages, the home page (hero + grid), `/archive/`, `search-index.js`, `sitemap.xml`, `robots.txt`

### Search

The build writes `search-index.js` containing every published, listed post's title, URL, date, excerpt, and full plain text. `assets/search.js` reads it and provides an accessible search overlay (open with `/` or the header button): type to filter, arrow keys to move, Enter to open, Esc to close.

### Archive

`/archive/` lists every published post grouped by year with a jump-nav and a live title filter. Drafts and `unlisted: true` posts are excluded.

### HTMX Integration

HTMX is used for:
- The visit counter on each post (`hx-get="/visits?path=…"`)
- The email subscription form (`hx-post="/api/subscribe"`)

### Cloudflare Pages Setup

- **Functions**: Serverless endpoints in `/functions/`
- **KV Storage**: `VISIT_LOG` namespace for analytics; `BLOG_SUBS` for subscribers
- **Environment**: Separate preview/production configurations

## Development

### Build Commands
- `npm run build` - Converts markdown files to HTML and regenerates index/archive/search index
- `npm run build:drafts` - Same as build but includes draft posts (equivalent to `node build.js --buildDrafts`)

### Deployment
- Deploy to Cloudflare Pages
- Requires KV namespaces configured in wrangler.toml


## Analytics (GA4)

Public pages load `/ga` (see `functions/ga.js`). That Pages Function emits the GA4 gtag loader **only** when the Cloudflare Pages secret `GA_MEASUREMENT_ID` is set and matches `/^G-[A-Z0-9]+$/`. Otherwise it returns a no-op script.

- Do **not** commit a measurement ID.
- Create a dedicated GA4 property/data stream for `blog.beguelin.com` (do not reuse other sites).
- Set the secret in the Cloudflare Pages project: `GA_MEASUREMENT_ID=G-XXXXXXXX`.
- Admin/stats HTML responses are `noindex` and do not load `/ga`.
- Existing `VISIT_LOG` KV tracking (`/track`, `/visits`) is unchanged.
