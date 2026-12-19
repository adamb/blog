/**
 * Full-text search helpers shared by the static build and tests.
 * The browser loads /assets/search.js, which mirrors this ranking.
 */

export function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokenize(query) {
  const normalized = normalizeText(query);
  if (!normalized) return [];
  return [...new Set(normalized.split(/\s+/).filter((term) => term.length > 0))];
}

export function scorePost(post, terms) {
  if (!terms.length) return 0;
  const title = normalizeText(post.title);
  const excerpt = normalizeText(post.excerpt);
  const text = normalizeText(post.text);
  let score = 0;
  for (const term of terms) {
    const inTitle = title.includes(term);
    const inExcerpt = excerpt.includes(term);
    const inText = text.includes(term);
    if (!inTitle && !inExcerpt && !inText) return 0;
    if (inTitle) score += 8;
    if (title.split(" ").includes(term)) score += 4;
    if (inExcerpt) score += 3;
    if (inText) score += 1;
  }
  return score;
}

export function searchPosts(posts, query, { limit = 20 } = {}) {
  const terms = tokenize(query);
  if (!terms.length) return [];
  return posts
    .map((post) => ({ post, score: scorePost(post, terms) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || String(b.post.date).localeCompare(String(a.post.date)))
    .slice(0, limit)
    .map((row) => row.post);
}

export function makeSnippet(text, query, maxLength = 180) {
  const source = String(text || "").replace(/\s+/g, " ").trim();
  if (!source) return "";
  const terms = tokenize(query);
  const lower = source.toLowerCase();
  let index = -1;
  for (const term of terms) {
    const found = lower.indexOf(term);
    if (found !== -1 && (index === -1 || found < index)) index = found;
  }
  if (index === -1) {
    return source.length <= maxLength ? source : source.slice(0, maxLength - 1).trim() + "…";
  }
  const start = Math.max(0, index - 40);
  const slice = source.slice(start, start + maxLength).trim();
  return (start > 0 ? "…" : "") + slice + (start + maxLength < source.length ? "…" : "");
}
