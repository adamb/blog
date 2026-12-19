# HTMX Static Blog

A static blog built with HTMX that generates HTML from markdown files.

## Core Features

- **Static Site Generation**: Converts markdown files to HTML with dynamic navigation
- **HTMX Integration**: SPA-like navigation without page reloads
- Full-text search and an archive grouped by year
- **Visit Tracking**: Cloudflare KV (`VISIT_LOG`) plus optional GA4 via `/ga`
- **SEO**: Per-page title/description/canonical/Open Graph/Twitter tags, plus `robots.txt` and `sitemap.xml` from `build.js`
- **Static Pages**: Support for non-blog pages like About

## Architecture

### File Structure
```
blog/
├── index_template.html     ← Base template with NAV_LINKS and MAIN_CONTENT placeholders
├── build.js               ← Build script that processes markdown → HTML
├── package.json           ← Dependencies (markdown-it)
├── posts_src/             ← Source markdown files for blog posts (use "# Title" as first line)
├── pages/                 ← Source markdown files for static pages (like about)
├── posts/                 ← Generated HTML files (auto-created)
├── assets/style.css       ← Styling
├── functions/             ← Cloudflare Pages Functions
│   ├── track.js           ← Visit tracking
│   └── visits.js          ← Visit counter API
└── wrangler.toml          ← Cloudflare configuration
```

### Build Process

1. **Content Creation**: 
   - Write blog posts as markdown in `posts_src/`
   - Write static pages as markdown in `pages/`
2. **Build**: `npm run build` converts markdown to HTML using markdown-it
3. **Template Processing**: 
   - Wraps blog posts in `<article>` tags
   - Generates static pages at root level (e.g., `/about.html`)
   - Creates full HTML pages using `index_template.html`
4. **Navigation**: Creates dynamic nav links with HTMX attributes

### HTMX Navigation

Links use HTMX for seamless content loading:
- `hx-get` for fetching content
- `hx-select="article"` to extract article content
- `hx-target="#content"` for content replacement
- `hx-push-url="true"` for URL updates

### Cloudflare Pages Setup

- **Functions**: Serverless endpoints in `/functions/`
- **KV Storage**: `VISIT_LOG` namespace for caching and analytics
- **Environment**: Separate preview/production configurations

## Development

### Build Commands
- `npm run build` - Converts markdown files to HTML and regenerates index.html
- `npm run build:drafts` - Same as build but includes draft posts (equivalent to `node build.js --buildDrafts`)

### Local Development
- Functions run locally with mock responses when AI binding unavailable
- KV storage provides caching in both preview and production environments

### Deployment
- Deploy to Cloudflare Pages
- Requires KV namespace bindings configured in wrangler.toml


## Analytics (GA4)

Public pages load `/ga` (see `functions/ga.js`). That Pages Function emits the GA4 gtag loader **only** when the Cloudflare Pages secret `GA_MEASUREMENT_ID` is set and matches `/^G-[A-Z0-9]+$/`. Otherwise it returns a no-op script.

- Do **not** commit a measurement ID.
- Create a dedicated GA4 property/data stream for `blog.beguelin.com` (do not reuse other sites).
- Set the secret in the Cloudflare Pages project: `GA_MEASUREMENT_ID=G-XXXXXXXX`.
- Admin/stats HTML responses are `noindex` and do not load `/ga`.
- Existing `VISIT_LOG` KV tracking (`/track`, `/visits`) is unchanged.
