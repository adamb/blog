# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build Commands

- `npm run build` - Converts markdown files in `posts_src/` to HTML in `dist/` and regenerates `index.html`
- `npm run build:drafts` - Same as build but includes draft posts (equivalent to `node build.js --buildDrafts`)

## Draft Posts

Posts can be marked as drafts by adding `draft: true` to the frontmatter. Draft posts are excluded from builds by default but can be included using the `--buildDrafts` or `-D` flag. Draft posts are visually marked with a "DRAFT" badge when included in builds. Drafts and `unlisted: true` posts are always excluded from `/archive/` and `/search/`.

## Architecture

This is a static blog built with HTMX that generates HTML from markdown files ("Neon Tide" theme: dark navy + cyan, Space Grotesk / Atkinson Hyperlegible / JetBrains Mono — self-hosted in `assets/fonts/`). The core workflow:

1. **Content Creation**: Write posts as markdown files in `posts_src/` (static pages go in `pages/`)
2. **Build Process**: `build.js` converts markdown to HTML using markdown-it, wraps content in `<article>` tags, and generates full HTML pages using `index_template.html` as the base template
3. **Navigation**: Header/footer links to home, `/search/`, `/archive/`, and `/about`; post pages get prev/next "keep reading" links
4. **Search & Archive**: `build.js` emits `/archive/index.html` (all listed published posts by year) and `/search/index.html` plus `/assets/search-index.json` (full-text index of the same set — excludes drafts and unlisted)
5. **Deployment**: Uses Cloudflare Pages with KV storage for visit tracking

### Key Files

- `build.js` - Main build script that processes markdown and generates HTML (posts, index, archive, search, sitemap, robots, 404, redirects)
- `index_template.html` - Base template with `<!-- NAV_LINKS -->` and `<!-- MAIN_CONTENT -->` placeholders
- `assets/style.css` - "Neon Tide" design system
- `assets/search.js` - Client-side full-text search (loaded by the `/search/` page)
- `posts_src/*.md` - Source markdown files for blog posts (use `# Title` for the first line to set page title)
- `pages/*.md` - Source markdown files for static pages (like about)
- `dist/` - Generated HTML files and assets (auto-created, don't edit directly)
- `functions/track.js` - Cloudflare Pages function for visit tracking
- `functions/visits.js` - Visit counter API
- `functions/stats.js` - Analytics endpoint
- `admin.js` - Analytics worker (separate from main blog)

### Search & Archive

- The archive (`/archive/`) is static HTML listing every published, listed post grouped by year. Drafts and unlisted posts are never included.
- Search (`/search/`) loads `/assets/search-index.json` — build-time JSON with title, date, read time, and plain-text body of each published post — and scores it client-side in `assets/search.js`.
- Search accessibility: labelled input, `role="search"` form (GET fallback), `role="status"` live region for result counts, keyboard `/` focus shortcut, `Esc` to clear, and shareable `?q=` URLs.

### Cloudflare Pages Setup

- Uses `wrangler.toml` for configuration
- KV namespace `VISIT_LOG` for visit tracking (different bindings for preview/production)
- Functions at `/functions/` provide API endpoints for tracking, analytics, and subscriptions

## Email Subscription System

The blog includes an HTMX-powered email subscription system with email verification:

### Components
- `functions/api/subscribe.js` - Handles email subscription and sends verification email
- `functions/api/verify.js` - Handles email verification from verification links
- `functions/api/unsubscribe.js` - Handles one-click unsubscribe via secure tokens
- Uses `BLOG_SUBS` KV namespace for subscriber management
- Email verification system with separate verification and unsubscribe tokens

### KV Storage Structure
- Key: `email:user@example.com`
- Value: `{subscribed: boolean, verified: boolean, verifyToken: string, unsubscribeToken: string, subscribedAt: string, verifiedAt: string|null, unsubscribedAt: string|null}`

### Flow
1. User submits email → stored as unverified with verification token
2. Verification email sent with link to `/api/verify?token=abc123&email=user@example.com`
3. User clicks verification link → email marked as verified
4. Only verified subscribers receive newsletter emails
5. All emails include unsubscribe link with separate unsubscribe token

### Integration
- Subscription forms use HTMX for seamless UX
- Forms can be embedded in any page/post template
- Verification and unsubscribe links work without JavaScript
- No additional verification needed for unsubscribe (one-click compliance)

### Testing
- Uses Vitest with mocked email services
- Local development uses mock email sending
- KV operations tested with in-memory mocks

### Analytics

- Public templates load `/ga`; `functions/ga.js` emits gtag only when secret `GA_MEASUREMENT_ID` matches `/^G-[A-Z0-9]+$/`.
- Never commit a GA measurement ID. Admin HTML must stay noindex and must not load `/ga`.
