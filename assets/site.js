// Site-wide enhancements: full-text search (dialog + /search page).
(() => {
  const INDEX_URL = "/search-index.json";
  const DIALOG_LIMIT = 8;
  let indexPromise = null;

  // Case- and accent-insensitive fold that keeps string offsets aligned with the original.
  function fold(str) {
    let out = "";
    for (let i = 0; i < str.length; i++) {
      const c = str[i];
      const f = c.normalize("NFD")[0].toLowerCase();
      out += f.length === 1 ? f : c;
    }
    return out;
  }

  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch(INDEX_URL, { credentials: "same-origin" })
        .then((res) => {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then((posts) => posts.map((p) => ({ ...p, ft: fold(p.t), fb: fold(p.b) })))
        .catch((err) => {
          indexPromise = null;
          throw err;
        });
    }
    return indexPromise;
  }

  function queryTerms(q) {
    return [...new Set(fold(q).split(/[\s"'“”‘’.,;:!?()\[\]{}<>/\\|]+/).filter((t) => t.length > 0))];
  }

  function countOccurrences(haystack, needle, cap) {
    let n = 0;
    let i = haystack.indexOf(needle);
    while (i !== -1 && n < cap) {
      n++;
      i = haystack.indexOf(needle, i + needle.length);
    }
    return n;
  }

  function isWordStart(haystack, needle) {
    let i = haystack.indexOf(needle);
    while (i !== -1) {
      if (i === 0 || /[^\p{L}\p{N}]/u.test(haystack[i - 1])) return true;
      i = haystack.indexOf(needle, i + 1);
    }
    return false;
  }

  function search(posts, q) {
    const terms = queryTerms(q);
    if (!terms.length) return { terms, results: [] };
    const phrase = fold(q).trim().replace(/\s+/g, " ");
    const results = [];
    for (const p of posts) {
      let score = 0;
      let ok = true;
      for (const t of terms) {
        const inTitle = p.ft.includes(t);
        const hits = countOccurrences(p.fb, t, 25);
        if (!inTitle && !hits) {
          ok = false;
          break;
        }
        if (inTitle) score += 14 + (isWordStart(p.ft, t) ? 8 : 0);
        if (hits) score += 2 + Math.min(hits, 12) + (isWordStart(p.fb, t) ? 2 : 0);
      }
      if (!ok) continue;
      if (terms.length > 1) {
        if (p.ft.includes(phrase)) score += 20;
        else if (p.fb.includes(phrase)) score += 8;
      }
      results.push({ post: p, score });
    }
    results.sort((a, b) => b.score - a.score || (a.post.d < b.post.d ? 1 : -1));
    return { terms, results };
  }

  // Append `text` to `parent`, wrapping folded matches of `terms` in <mark>.
  function appendHighlighted(parent, text, folded, terms) {
    const ranges = [];
    for (const t of terms) {
      let i = folded.indexOf(t);
      while (i !== -1) {
        ranges.push([i, i + t.length]);
        i = folded.indexOf(t, i + t.length);
      }
    }
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const r of ranges) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push(r.slice());
    }
    let pos = 0;
    for (const [s, e] of merged) {
      if (s > pos) parent.append(text.slice(pos, s));
      const mark = document.createElement("mark");
      mark.textContent = text.slice(s, e);
      parent.append(mark);
      pos = e;
    }
    if (pos < text.length) parent.append(text.slice(pos));
  }

  function buildSnippet(parent, post, terms) {
    const body = post.b;
    let first = -1;
    for (const t of terms) {
      const i = post.fb.indexOf(t);
      if (i !== -1 && (first === -1 || i < first)) first = i;
    }
    let start = first > 70 ? first - 70 : 0;
    if (start > 0) {
      const space = body.indexOf(" ", start);
      if (space !== -1 && space < first) start = space + 1;
      while (start < first && /[^\p{L}\p{N}]/u.test(body[start])) start++;
    }
    let end = Math.min(body.length, start + 220);
    if (end < body.length) {
      const space = body.lastIndexOf(" ", end);
      if (space > start + 120) end = space;
    }
    if (start > 0) parent.append("…");
    appendHighlighted(parent, body.slice(start, end), post.fb.slice(start, end), terms);
    if (end < body.length) parent.append("…");
  }

  function initSearchRoot(root) {
    const form = root.querySelector("[data-search-form]");
    const input = root.querySelector("[data-search-input]");
    const status = root.querySelector("[data-search-status]");
    const list = root.querySelector("[data-search-results]");
    const isPage = root.dataset.searchMode === "page";
    let timer = 0;
    let runId = 0;

    function render(q, posts) {
      const { terms, results } = search(posts, q);
      list.replaceChildren();
      if (!terms.length) {
        status.textContent = isPage ? `Type to search ${posts.length} posts.` : "";
        return;
      }
      const shown = isPage ? results : results.slice(0, DIALOG_LIMIT);
      for (const { post } of shown) {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.className = "result";
        a.href = post.u;
        const meta = document.createElement("span");
        meta.className = "result-meta";
        const time = document.createElement("time");
        time.dateTime = post.d;
        time.textContent = post.dl;
        meta.append(time, ` · ${post.m} min read`);
        const title = document.createElement("span");
        title.className = "result-title";
        appendHighlighted(title, post.t, post.ft, terms);
        const snippet = document.createElement("span");
        snippet.className = "result-snippet";
        buildSnippet(snippet, post, terms);
        a.append(meta, title, snippet);
        li.append(a);
        list.append(li);
      }
      if (!isPage && results.length > shown.length) {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.className = "result result-more";
        a.href = "/search?q=" + encodeURIComponent(q);
        a.textContent = `See all ${results.length} results →`;
        li.append(a);
        list.append(li);
      }
      const label = `“${q.trim()}”`;
      status.textContent = results.length
        ? `${results.length} post${results.length === 1 ? "" : "s"} match ${label}.`
        : `No posts match ${label}. Try fewer or different words, or browse the archive.`;
    }

    function run() {
      const q = input.value;
      const id = ++runId;
      if (isPage) {
        const url = new URL(location.href);
        if (q.trim()) url.searchParams.set("q", q);
        else url.searchParams.delete("q");
        history.replaceState(null, "", url);
      }
      if (!q.trim()) {
        list.replaceChildren();
        status.textContent = "";
      }
      loadIndex().then(
        (posts) => { if (id === runId) render(q, posts); },
        () => { if (id === runId) status.textContent = "Search is unavailable right now. Try the archive instead."; }
      );
    }

    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(run, 90);
    });
    input.addEventListener("focus", () => { loadIndex().catch(() => {}); }, { once: true });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      clearTimeout(timer);
      run();
      const first = list.querySelector("a");
      if (!isPage && first) first.focus();
    });

    root.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const links = [...list.querySelectorAll("a")];
      if (!links.length) return;
      const idx = links.indexOf(document.activeElement);
      if (document.activeElement === input) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          links[0].focus();
        }
        return;
      }
      if (idx === -1) return;
      e.preventDefault();
      if (e.key === "ArrowDown") links[Math.min(idx + 1, links.length - 1)].focus();
      else if (idx === 0) input.focus();
      else links[idx - 1].focus();
    });

    if (isPage) {
      const q = new URLSearchParams(location.search).get("q") || "";
      input.value = q;
      if (q.trim()) run();
      else loadIndex().then((posts) => { status.textContent = `Type to search ${posts.length} posts.`; }, () => {});
    }
    return { input, run };
  }

  function init() {
    const roots = [...document.querySelectorAll("[data-search-root]")].map((el) => ({ el, api: initSearchRoot(el) }));
    const pageRoot = roots.find((r) => r.el.dataset.searchMode === "page");
    const dialog = document.getElementById("search-dialog");
    const dialogRoot = roots.find((r) => r.el.dataset.searchMode === "dialog");
    const canDialog = dialog && typeof dialog.showModal === "function" && dialogRoot;

    function openSearch() {
      if (pageRoot) {
        pageRoot.api.input.focus();
        pageRoot.api.input.select();
        return true;
      }
      if (!canDialog) return false;
      if (!dialog.open) dialog.showModal();
      document.documentElement.classList.add("search-open");
      dialogRoot.api.input.focus();
      dialogRoot.api.input.select();
      loadIndex().catch(() => {});
      return true;
    }

    document.querySelectorAll("[data-search-open]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        if (openSearch()) e.preventDefault();
      });
    });

    if (canDialog) {
      dialog.addEventListener("close", () => document.documentElement.classList.remove("search-open"));
      dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
      dialog.querySelector("[data-search-close]").addEventListener("click", () => dialog.close());
    }

    document.addEventListener("keydown", (e) => {
      const t = e.target;
      const editing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        if (openSearch()) e.preventDefault();
      } else if (e.key === "/" && !editing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (openSearch()) e.preventDefault();
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
