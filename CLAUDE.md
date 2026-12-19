# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build Commands

- `npm run build` - Converts markdown files in `posts_src/` to HTML in `dist/` and regenerates `index.html`
- `npm run build:drafts` - Same as build but includes draft posts (equivalent to `node build.js --buildDrafts`)

## Draft Posts

Posts can be marked as drafts by adding `draft: true` to the frontmatter. Draft posts are excluded from builds by default but can be included using the `--buildDrafts` or `-D` flag. Draft posts are visually marked with a "DRAFT" badge when included in builds.

## Architecture

This is a static blog built with HTMX and deployed on Cloudflare Pages. The core workflow:

1. **Content Creation**: Write posts as markdown files in `posts_src/` (static pages go in `pages/`)
2. **Build Process**: `build.js` converts markdown to HTML using markdown-it, generates individual post pages, the editorial home page, the browsable `/archive/` page, and a full-text `/search-index.json` (excluding drafts and unlisted posts) using `index_template.html` as the base template
3. **Search & Archive**: Accessible full-text search modal (keyboard shortcuts `/` and `Cmd/Ctrl+K`) plus a filterable, chronological `/archive/` index of all listed published posts
4. **Deployment**: Uses Cloudflare Pages with KV storage for visit tracking and email subscriptions

### Key Files

- `build.js` - Main build script that processes markdown and generates HTML, `/archive/`, and `/search-index.json`
- `index_template.html` - Base template with `<!-- NAV_LINKS -->` and `<!-- MAIN_CONTENT -->` placeholders and accessible search dialog
- `assets/style.css` - Dark navy/cyan design system and responsive layout
- `assets/site.js` - Client-side accessible search, archive filtering, interactive CM-2 hero matrix, reading progress, and progressive subscription handling
- `posts_src/*.md` - Source markdown files for blog posts (use `# Title` for the first line to set page title)
- `pages/*.md` - Source markdown files for static pages (like about)
- `dist/` - Generated HTML files and assets (auto-created, don't edit directly)
- `functions/track.js` - Cloudflare Pages function for visit tracking
- `functions/visits.js` - Visit counter API
- `functions/stats.js` - Analytics endpoint
- `admin.js` - Analytics worker (separate from main blog)

### HTMX Integration

Visit counters and optional subscription flows use HTMX:
- Article pages load visit counts via `hx-get="/visits?path=..."` with `hx-trigger="load"`
- All pages work directly by URL and without JavaScript

### Cloudflare Pages Setup

- Uses `wrangler.toml` for configuration
- KV namespace `VISIT_LOG` for visit tracking (different bindings for preview/production)
- Functions at `/functions/` provide API endpoints for tracking, analytics, and email subscriptions

## Email Subscription System

Forms submit to `/api/subscribe`. Pages calls the private `BLOG_MAIL` Worker through a service binding. The Worker sends via Cloudflare Email Sending from `newsletter@notify.beguelin.com`. Preview uses its own Worker and KV namespace. No portal data or mail credentials are shared.

- After Cloudflare accepts a verification email, Pages stores a pending `email:<address>` record in `BLOG_SUBS` for 24 hours.
- `/api/verify` consumes the token, saves a permanent verified record and sends a welcome email with a separate unsubscribe link.
- `/api/unsubscribe` opts out. Signing up again requires a fresh verification.
- Newsletter sends are manual through `/admin/newsletter` in production. Only verified, subscribed readers receive them.
- Run `npm run test:run` for the in-memory signup flow. Missing delivery bindings fail closed.
- Deploy Worker changes separately from Pages with `wrangler deploy -c workers/blog-mail/wrangler.toml --env preview` and `wrangler deploy -c workers/blog-mail/wrangler.toml --env=""`. Keep the preview origin aligned with the branch alias in the Worker config.

### Analytics

- Public templates load `/ga`; `functions/ga.js` emits gtag only when secret `GA_MEASUREMENT_ID` matches `/^G-[A-Z0-9]+$/`.
- Never commit a GA measurement ID. Admin HTML must stay noindex and must not load `/ga`.
