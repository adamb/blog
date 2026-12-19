import { searchPosts, makeSnippet } from "./search-lib.js";

const INDEX_URL = "/search-index.json";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(dateStr) {
  const [year, month, day] = String(dateStr).split("-").map(Number);
  if (!year || !month || !day) return dateStr;
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

async function loadIndex() {
  const response = await fetch(INDEX_URL);
  if (!response.ok) throw new Error("Search index unavailable");
  const data = await response.json();
  return Array.isArray(data.posts) ? data.posts : [];
}

function renderResults(results, query, posts) {
  const status = document.getElementById("search-status");
  const list = document.getElementById("search-results");
  if (!status || !list) return;

  if (!query.trim()) {
    status.textContent = `${posts.length} published posts are ready to search. Type a word or phrase.`;
    list.innerHTML = "";
    return;
  }

  if (!results.length) {
    status.textContent = `No posts matched “${query}”. Try a shorter phrase, or browse the archive.`;
    list.innerHTML = "";
    return;
  }

  status.textContent = `${results.length} ${results.length === 1 ? "post" : "posts"} matched “${query}”.`;
  list.innerHTML = results
    .map((post) => {
      const snippet = makeSnippet(post.text || post.excerpt || "", query);
      return `<li class="search-hit">
        <a href="${escapeHtml(post.url)}">
          <span class="search-hit-title">${escapeHtml(post.title)}</span>
          <span class="search-hit-date">${escapeHtml(formatDate(post.date))}</span>
          <span class="search-hit-snippet">${escapeHtml(snippet)}</span>
        </a>
      </li>`;
    })
    .join("");
}

async function boot() {
  const input = document.getElementById("search-input");
  const form = document.getElementById("search-form");
  if (!input || !form) return;

  let posts = [];
  try {
    posts = await loadIndex();
  } catch (error) {
    const status = document.getElementById("search-status");
    if (status) status.textContent = "Search is unavailable right now. Browse the archive instead.";
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const initial = params.get("q") || "";
  if (initial) input.value = initial;

  const run = () => {
    const query = input.value;
    const results = searchPosts(posts, query, { limit: 30 });
    renderResults(results, query, posts);
    const url = new URL(window.location.href);
    if (query.trim()) url.searchParams.set("q", query.trim());
    else url.searchParams.delete("q");
    window.history.replaceState({}, "", url);
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    run();
  });
  input.addEventListener("input", run);
  run();
  input.focus();
}

boot();
