// assets/site.js — Accessible full-text search, archive filtering, CM-2 hero matrix, article polish

/**
 * Normalize and split a search query into unique non-empty terms.
 */
export function tokenizeQuery(rawQuery) {
  return String(rawQuery || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9.+#_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Extract a contextual plain-text snippet around the best matching term,
 * returning an array of { text, highlight } parts for XSS-safe DOM rendering.
 */
export function extractSnippetParts(text, terms, fallbackExcerpt = "", maxLen = 175) {
  const source = String(text || fallbackExcerpt || "").trim();
  if (!source) return [{ text: "", highlight: false }];
  if (!terms || !terms.length) {
    const trimmed = source.length > maxLen ? source.slice(0, maxLen).trim() + "…" : source;
    return [{ text: trimmed, highlight: false }];
  }

  const lower = source.toLowerCase();
  let matchIndex = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term.toLowerCase());
    if (idx !== -1 && (matchIndex === -1 || idx < matchIndex)) {
      matchIndex = idx;
    }
  }

  let sliceStart = 0;
  let sliceEnd = Math.min(source.length, maxLen);

  if (matchIndex !== -1) {
    sliceStart = Math.max(0, matchIndex - 52);
    sliceEnd = Math.min(source.length, sliceStart + maxLen);
    if (sliceStart > 0) {
      const nextSpace = source.indexOf(" ", sliceStart);
      if (nextSpace !== -1 && nextSpace < matchIndex) sliceStart = nextSpace + 1;
    }
    if (sliceEnd < source.length) {
      const lastSpace = source.lastIndexOf(" ", sliceEnd);
      if (lastSpace > matchIndex + 10) sliceEnd = lastSpace;
    }
  } else if (fallbackExcerpt) {
    return extractSnippetParts(fallbackExcerpt, terms, "", maxLen);
  }

  let excerpt = source.slice(sliceStart, sliceEnd).trim();
  if (sliceStart > 0) excerpt = "…" + excerpt;
  if (sliceEnd < source.length) excerpt = excerpt + "…";

  const uniqueTerms = [...new Set(terms.filter((t) => t.length >= 2))].sort(
    (a, b) => b.length - a.length
  );
  if (!uniqueTerms.length) {
    return [{ text: excerpt, highlight: false }];
  }

  const pattern = new RegExp(`(${uniqueTerms.map(escapeRegex).join("|")})`, "gi");
  const parts = [];
  let lastIdx = 0;
  let m;
  while ((m = pattern.exec(excerpt)) !== null) {
    if (m.index > lastIdx) {
      parts.push({ text: excerpt.slice(lastIdx, m.index), highlight: false });
    }
    parts.push({ text: m[0], highlight: true });
    lastIdx = m.index + m[0].length;
    if (m.index === pattern.lastIndex) pattern.lastIndex++;
  }
  if (lastIdx < excerpt.length) {
    parts.push({ text: excerpt.slice(lastIdx), highlight: false });
  }
  return parts.length ? parts : [{ text: excerpt, highlight: false }];
}

/**
 * Full-text ranked search over the built search-index.json array.
 */
export function searchPosts(index, rawQuery, { topic = "all", limit = 50 } = {}) {
  if (!Array.isArray(index)) return [];
  const terms = tokenizeQuery(rawQuery);
  const fullPhrase = terms.join(" ");
  const topicFilter = topic && topic !== "all" ? topic : null;

  const filtered = topicFilter
    ? index.filter((post) => Array.isArray(post.topics) && post.topics.includes(topicFilter))
    : index;

  if (!terms.length) {
    return filtered.slice(0, limit).map((post) => ({
      post,
      score: 0,
      snippetParts: [{ text: post.excerpt || "", highlight: false }],
    }));
  }

  const scored = [];
  for (const post of filtered) {
    const titleNorm = normalizeText(post.title);
    const headingsNorm = normalizeText((post.headings || []).join(" "));
    const topicsNorm = normalizeText((post.topics || []).join(" "));
    const bodyNorm = normalizeText(post.body || post.excerpt || "");
    const dateNorm = normalizeText(`${post.year || ""} ${post.dateFormatted || ""} ${post.date || ""}`);
    const combined = `${titleNorm} ${headingsNorm} ${topicsNorm} ${dateNorm} ${bodyNorm}`;

    let allMatched = true;
    let score = 0;

    for (const term of terms) {
      if (!combined.includes(term)) {
        allMatched = false;
        break;
      }
      const wordBoundary = new RegExp(`\\b${escapeRegex(term)}`, "i");

      if (titleNorm.includes(term)) {
        score += 32;
        if (wordBoundary.test(titleNorm)) score += 14;
      }
      if (topicsNorm.includes(term)) {
        score += 22;
      }
      if (headingsNorm.includes(term)) {
        score += 18;
      }
      if (dateNorm.includes(term)) {
        score += 12;
      }
      if (bodyNorm.includes(term)) {
        score += 8;
        let count = 0;
        let pos = 0;
        while ((pos = bodyNorm.indexOf(term, pos)) !== -1 && count < 12) {
          count++;
          pos += term.length;
        }
        score += Math.min(12, Math.round(Math.log2(count + 1) * 4));
      }
    }

    if (!allMatched) continue;

    if (terms.length > 1) {
      if (titleNorm.includes(fullPhrase)) score += 110;
      if (bodyNorm.includes(fullPhrase)) score += 36;
    }
    if (titleNorm.startsWith(fullPhrase)) score += 40;

    // Gentle recency tie-breaker
    const yearNum = Number(post.year) || 2013;
    score += Math.max(0, (yearNum - 2012) * 0.25);

    const snippetParts = extractSnippetParts(
      post.body || post.excerpt || "",
      terms,
      post.excerpt || ""
    );
    scored.push({ post, score, snippetParts });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(b.post.date || "").localeCompare(String(a.post.date || ""));
  });

  return scored.slice(0, limit);
}

// =========================================================================
// Browser Runtime
// =========================================================================

let cachedIndexPromise = null;

function loadSearchIndex() {
  if (!cachedIndexPromise) {
    cachedIndexPromise = fetch("/search-index.json", {
      headers: { Accept: "application/json" },
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .catch((err) => {
        cachedIndexPromise = null;
        throw err;
      });
  }
  return cachedIndexPromise;
}

function appendHighlightedParts(container, parts) {
  container.textContent = "";
  for (const part of parts) {
    if (part.highlight) {
      const mark = document.createElement("mark");
      mark.textContent = part.text;
      container.appendChild(mark);
    } else {
      container.appendChild(document.createTextNode(part.text));
    }
  }
}

function initSearchModal() {
  const dialog = document.getElementById("search-dialog");
  const input = document.getElementById("search-modal-input");
  const clearBtn = document.getElementById("search-modal-clear");
  const closeBtn = document.getElementById("search-modal-close");
  const statusEl = document.getElementById("search-modal-status");
  const resultsEl = document.getElementById("search-modal-results");
  const quickEl = document.getElementById("search-modal-quick");
  const archiveLink = document.getElementById("search-view-in-archive");

  if (!dialog || !input || !resultsEl) return;

  let indexData = null;
  let activeIndex = -1;
  let currentResults = [];
  let lastTrigger = null;
  let debounceTimer = null;

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  function updateArchiveHref(q) {
    if (!archiveLink) return;
    const trimmed = String(q || "").trim();
    archiveLink.href = trimmed ? `/archive/?q=${encodeURIComponent(trimmed)}` : "/archive/";
    archiveLink.textContent = trimmed
      ? `View "${trimmed}" in Archive →`
      : "Browse full archive →";
  }

  function updateActiveOption(nextIdx) {
    const items = resultsEl.querySelectorAll('[role="option"]');
    if (!items.length) {
      activeIndex = -1;
      input.removeAttribute("aria-activedescendant");
      return;
    }
    activeIndex = ((nextIdx % items.length) + items.length) % items.length;
    items.forEach((item, idx) => {
      const selected = idx === activeIndex;
      item.setAttribute("aria-selected", selected ? "true" : "false");
      item.classList.toggle("is-active", selected);
      if (selected) {
        input.setAttribute("aria-activedescendant", item.id);
        item.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function renderResults(query) {
    const trimmed = String(query || "").trim();
    if (clearBtn) clearBtn.hidden = !trimmed;
    updateArchiveHref(trimmed);

    if (!indexData) {
      setStatus("Loading search index…");
      return;
    }

    if (!trimmed) {
      if (quickEl) quickEl.hidden = false;
      const recent = indexData.slice(0, 6);
      currentResults = recent.map((post) => ({
        post,
        snippetParts: [{ text: post.excerpt || "", highlight: false }],
      }));
      setStatus(`Search ${indexData.length} published dispatches — showing latest 6`);
      renderListItems(currentResults, []);
      return;
    }

    if (quickEl) quickEl.hidden = true;
    const terms = tokenizeQuery(trimmed);
    const hits = searchPosts(indexData, trimmed, { limit: 15 });
    currentResults = hits;

    if (!hits.length) {
      resultsEl.textContent = "";
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      activeIndex = -1;
      setStatus(`No published posts matched "${trimmed}"`);
      const emptyLi = document.createElement("li");
      emptyLi.className = "search-empty-item";
      emptyLi.textContent = `No dispatches matched "${trimmed}". Try fewer keywords or browse the full archive.`;
      resultsEl.appendChild(emptyLi);
      return;
    }

    setStatus(
      `${hits.length} ${hits.length === 1 ? "match" : "matches"} for "${trimmed}"`
    );
    renderListItems(hits, terms);
  }

  function renderListItems(hits, terms) {
    resultsEl.textContent = "";
    activeIndex = -1;
    input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-expanded", hits.length ? "true" : "false");

    hits.forEach((hit, idx) => {
      const { post, snippetParts } = hit;
      const li = document.createElement("li");
      li.id = `search-option-${idx}`;
      li.className = "search-result-item";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");

      const link = document.createElement("a");
      link.href = post.url;
      link.className = "search-result-link";
      link.tabIndex = -1;

      const topRow = document.createElement("div");
      topRow.className = "search-result-top";

      const titleSpan = document.createElement("span");
      titleSpan.className = "search-result-title";
      if (terms.length) {
        appendHighlightedParts(titleSpan, extractSnippetParts(post.title, terms, post.title, 140));
      } else {
        titleSpan.textContent = post.title;
      }

      const dateSpan = document.createElement("span");
      dateSpan.className = "search-result-date";
      dateSpan.textContent = `${post.dateFormatted} · ${post.readingTime}m`;

      topRow.appendChild(titleSpan);
      topRow.appendChild(dateSpan);

      const snippetP = document.createElement("p");
      snippetP.className = "search-result-snippet";
      appendHighlightedParts(snippetP, snippetParts);

      link.appendChild(topRow);
      link.appendChild(snippetP);

      if (post.topics && post.topics.length) {
        const topicsRow = document.createElement("div");
        topicsRow.className = "search-result-topics";
        post.topics.forEach((topic) => {
          const pill = document.createElement("span");
          pill.className = "topic-pill topic-pill-sm";
          pill.textContent = topic;
          topicsRow.appendChild(pill);
        });
        link.appendChild(topicsRow);
      }

      li.addEventListener("mouseenter", () => updateActiveOption(idx));
      li.appendChild(link);
      resultsEl.appendChild(li);
    });

    if (hits.length) {
      updateActiveOption(0);
    }
  }

  async function ensureIndexLoaded() {
    if (indexData) return indexData;
    setStatus("Loading search index…");
    try {
      indexData = await loadSearchIndex();
      return indexData;
    } catch {
      setStatus("Could not load search index. Try the Archive page.");
      return null;
    }
  }

  async function openModal(triggerEl) {
    lastTrigger = triggerEl || document.activeElement;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    document.body.classList.add("modal-open");
    input.focus();
    input.select();
    await ensureIndexLoaded();
    renderResults(input.value);
  }

  function closeModal() {
    if (typeof dialog.close === "function") {
      if (dialog.open) dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
    document.body.classList.remove("modal-open");
    if (lastTrigger && typeof lastTrigger.focus === "function") {
      lastTrigger.focus();
    }
  }

  document.querySelectorAll("[data-open-search]").forEach((btn) => {
    btn.addEventListener("click", () => openModal(btn));
    btn.addEventListener("pointerenter", () => {
      loadSearchIndex().catch(() => {});
    }, { once: true });
  });

  if (closeBtn) closeBtn.addEventListener("click", closeModal);
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      input.value = "";
      renderResults("");
      input.focus();
    });
  }

  dialog.addEventListener("close", () => {
    document.body.classList.remove("modal-open");
  });

  // Backdrop click closes dialog
  dialog.addEventListener("click", (evt) => {
    if (evt.target === dialog) closeModal();
  });

  // Suggestion chips
  dialog.querySelectorAll("[data-search-suggest]").forEach((chip) => {
    chip.addEventListener("click", () => {
      input.value = chip.getAttribute("data-search-suggest") || "";
      renderResults(input.value);
      input.focus();
    });
  });

  input.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => renderResults(input.value), 65);
  });

  input.addEventListener("keydown", (evt) => {
    if (evt.key === "ArrowDown") {
      evt.preventDefault();
      updateActiveOption(activeIndex + 1);
    } else if (evt.key === "ArrowUp") {
      evt.preventDefault();
      updateActiveOption(activeIndex - 1);
    } else if (evt.key === "Enter") {
      const activeItem = resultsEl.querySelector('[role="option"].is-active a');
      if (activeItem) {
        evt.preventDefault();
        window.location.href = activeItem.href;
      }
    } else if (evt.key === "Escape") {
      evt.preventDefault();
      closeModal();
    }
  });

  // Global keyboard shortcuts: "/" and Cmd/Ctrl+K
  document.addEventListener("keydown", (evt) => {
    if (dialog.open) return;
    const tag = evt.target && evt.target.tagName;
    const isEditable =
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      (evt.target && evt.target.isContentEditable);

    if ((evt.metaKey || evt.ctrlKey) && evt.key.toLowerCase() === "k") {
      evt.preventDefault();
      openModal(document.getElementById("open-search-btn"));
    } else if (evt.key === "/" && !isEditable && !evt.metaKey && !evt.ctrlKey && !evt.altKey) {
      evt.preventDefault();
      openModal(document.getElementById("open-search-btn"));
    }
  });
}

function initArchivePage() {
  const input = document.getElementById("archive-search-input");
  const clearBtn = document.getElementById("archive-search-clear");
  const sortSelect = document.getElementById("archive-sort");
  const statusEl = document.getElementById("archive-status");
  const timelineEl = document.getElementById("archive-results");
  const emptyEl = document.getElementById("archive-empty");
  const resetBtn = document.getElementById("archive-reset-btn");
  const topicBtns = [...document.querySelectorAll("[data-topic-filter]")];

  if (!timelineEl || !input) return;

  const yearGroups = [...timelineEl.querySelectorAll("[data-year-group]")];
  const allRows = [...timelineEl.querySelectorAll(".archive-row")];
  const rowByUrl = new Map(allRows.map((row) => [row.getAttribute("data-url"), row]));

  let activeTopic = "all";
  let indexData = null;
  let debounceTimer = null;

  // Read initial query params
  const params = new URLSearchParams(window.location.search);
  const initialQ = params.get("q") || "";
  const initialTopic = params.get("topic") || "all";

  if (initialQ) input.value = initialQ;
  if (initialTopic && topicBtns.some((b) => b.getAttribute("data-topic-filter") === initialTopic)) {
    activeTopic = initialTopic;
  }

  function syncTopicButtons() {
    topicBtns.forEach((btn) => {
      const isSelected = btn.getAttribute("data-topic-filter") === activeTopic;
      btn.classList.toggle("is-active", isSelected);
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
    });
  }

  function syncUrl(q, topic) {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (topic && topic !== "all") next.set("topic", topic);
    const qs = next.toString();
    const targetUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", targetUrl);
  }

  function applySort() {
    const order = sortSelect ? sortSelect.value : "newest";
    const sortedGroups = [...yearGroups].sort((a, b) => {
      const ya = Number(a.getAttribute("data-year-group"));
      const yb = Number(b.getAttribute("data-year-group"));
      return order === "oldest" ? ya - yb : yb - ya;
    });
    sortedGroups.forEach((group) => {
      timelineEl.appendChild(group);
      const list = group.querySelector(".archive-list");
      if (!list) return;
      const rows = [...list.querySelectorAll(".archive-row")].sort((a, b) => {
        const da = a.getAttribute("data-date") || "";
        const db = b.getAttribute("data-date") || "";
        return order === "oldest" ? da.localeCompare(db) : db.localeCompare(da);
      });
      rows.forEach((r) => list.appendChild(r));
    });
  }

  function applyFilters() {
    const q = input.value.trim();
    if (clearBtn) clearBtn.hidden = !q;
    syncTopicButtons();
    syncUrl(q, activeTopic);

    const matchedMap = new Map();
    if (q && indexData) {
      const hits = searchPosts(indexData, q, { topic: activeTopic, limit: 500 });
      hits.forEach((h) => matchedMap.set(h.post.url, h));
    }

    let visibleTotal = 0;

    allRows.forEach((row) => {
      const url = row.getAttribute("data-url");
      const topics = (row.getAttribute("data-topics") || "").split("|");
      const excerptEl = row.querySelector(".archive-excerpt");
      const defaultExcerpt = excerptEl ? excerptEl.getAttribute("data-default-excerpt") || "" : "";

      let visible = activeTopic === "all" || topics.includes(activeTopic);

      if (visible && q) {
        if (indexData) {
          visible = matchedMap.has(url);
        } else {
          // Graceful fallback before index finishes loading
          const text = (row.textContent || "").toLowerCase();
          visible = tokenizeQuery(q).every((t) => text.includes(t));
        }
      }

      row.hidden = !visible;
      if (visible) {
        visibleTotal++;
        if (excerptEl) {
          if (q && matchedMap.has(url)) {
            appendHighlightedParts(excerptEl, matchedMap.get(url).snippetParts);
          } else {
            excerptEl.textContent = defaultExcerpt;
          }
        }
      }
    });

    yearGroups.forEach((group) => {
      const visibleInGroup = group.querySelectorAll(".archive-row:not([hidden])").length;
      group.hidden = visibleInGroup === 0;
      const countEl = group.querySelector("[data-year-count]");
      if (countEl) {
        countEl.textContent = `${visibleInGroup} ${visibleInGroup === 1 ? "post" : "posts"}`;
      }
    });

    if (emptyEl) emptyEl.hidden = visibleTotal > 0;
    if (statusEl) {
      const parts = [];
      if (q) parts.push(`matching "${q}"`);
      if (activeTopic !== "all") parts.push(`in ${activeTopic}`);
      if (!parts.length) {
        statusEl.textContent = `Showing all ${allRows.length} published posts`;
      } else {
        statusEl.textContent = `Showing ${visibleTotal} of ${allRows.length} published posts ${parts.join(" ")}`;
      }
    }
  }

  topicBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTopic = btn.getAttribute("data-topic-filter") || "all";
      applyFilters();
    });
  });

  input.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(applyFilters, 70);
  });

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      input.value = "";
      applyFilters();
      input.focus();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener("change", applySort);
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      input.value = "";
      activeTopic = "all";
      if (sortSelect) sortSelect.value = "newest";
      applySort();
      applyFilters();
      input.focus();
    });
  }

  // Initial filter pass + hydrate full-text search index
  applyFilters();
  loadSearchIndex()
    .then((data) => {
      indexData = data;
      if (input.value.trim()) applyFilters();
    })
    .catch(() => {});
}

function initCm2Matrix() {
  const grid = document.getElementById("cm2-grid");
  if (!grid) return;

  const cols = 12;
  const rows = 6;
  const cells = [];
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  grid.textContent = "";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cm2-cell";
      cell.tabIndex = -1;
      cell.setAttribute("aria-hidden", "true");
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);

      // Seed a tasteful diagonal constellation
      const seed = (r * 7 + c * 13) % 11;
      if (seed === 0) cell.dataset.level = "3";
      else if (seed === 3 || seed === 6) cell.dataset.level = "2";
      else if (seed === 1 || seed === 8) cell.dataset.level = "1";
      else cell.dataset.level = "0";

      cell.addEventListener("pointerenter", () => rippleFrom(r, c, 2));
      cell.addEventListener("click", () => rippleFrom(r, c, 5));
      grid.appendChild(cell);
      cells.push(cell);
    }
  }

  function setCellLevel(r, c, level) {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return;
    const cell = cells[r * cols + c];
    if (cell) cell.dataset.level = String(level);
  }

  function rippleFrom(originR, originC, radius = 4) {
    if (reducedMotion) {
      setCellLevel(originR, originC, "3");
      return;
    }
    for (let dist = 0; dist <= radius; dist++) {
      setTimeout(() => {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const d = Math.round(Math.hypot(r - originR, c - originC));
            if (d === dist) {
              setCellLevel(r, c, dist === 0 ? "4" : dist <= 2 ? "3" : "2");
              setTimeout(() => {
                setCellLevel(r, c, Math.random() > 0.62 ? "1" : "0");
              }, 380);
            }
          }
        }
      }, dist * 65);
    }
  }

  const pulseBtn = document.getElementById("cm2-pulse-btn");
  if (pulseBtn) {
    pulseBtn.addEventListener("click", () => {
      const originR = Math.floor(Math.random() * rows);
      const originC = Math.floor(Math.random() * cols);
      rippleFrom(originR, originC, 10);
    });
  }

  if (!reducedMotion) {
    setInterval(() => {
      if (document.hidden) return;
      for (let i = 0; i < 4; i++) {
        const idx = Math.floor(Math.random() * cells.length);
        const roll = Math.random();
        cells[idx].dataset.level =
          roll > 0.94 ? "4" : roll > 0.78 ? "3" : roll > 0.52 ? "2" : roll > 0.3 ? "1" : "0";
      }
    }, 650);
  }
}

function initArticleEnhancements() {
  // Reading progress bar
  const progressBar = document.getElementById("reading-progress-bar");
  const article = document.querySelector(".post-article");
  if (progressBar && article) {
    const updateProgress = () => {
      const rect = article.getBoundingClientRect();
      const total = Math.max(1, article.offsetHeight - window.innerHeight * 0.7);
      const scrolled = Math.min(total, Math.max(0, -rect.top + 80));
      const pct = Math.min(100, Math.max(0, (scrolled / total) * 100));
      progressBar.style.transform = `scaleX(${pct / 100})`;
    };
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress, { passive: true });
    updateProgress();
  }

  // Active TOC spy
  const tocLinks = [...document.querySelectorAll(".toc-list a")];
  if (tocLinks.length && "IntersectionObserver" in window) {
    const map = new Map();
    tocLinks.forEach((a) => {
      const id = a.getAttribute("href")?.slice(1);
      if (id) {
        const el = document.getElementById(id);
        if (el) map.set(el, a);
      }
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            tocLinks.forEach((l) => l.classList.remove("is-current"));
            const link = map.get(entry.target);
            if (link) link.classList.add("is-current");
          }
        });
      },
      { rootMargin: "-18% 0px -70% 0px", threshold: 0 }
    );
    map.forEach((_, el) => observer.observe(el));
  }

  // Copy buttons for code blocks
  document.querySelectorAll(".prose pre").forEach((pre) => {
    if (pre.querySelector(".code-copy-btn")) return;
    const code = pre.querySelector("code");
    if (!code) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "code-copy-btn";
    btn.textContent = "Copy";
    btn.setAttribute("aria-label", "Copy code block");
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent || "");
        btn.textContent = "Copied!";
        btn.classList.add("is-copied");
        setTimeout(() => {
          btn.textContent = "Copy";
          btn.classList.remove("is-copied");
        }, 1600);
      } catch {
        btn.textContent = "Failed";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1400);
      }
    });
    pre.appendChild(btn);
  });
}

function initRandomPost() {
  document.querySelectorAll("[data-random-post]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const posts = await loadSearchIndex();
        const candidates = posts.filter((p) => p.url !== window.location.pathname);
        const pool = candidates.length ? candidates : posts;
        if (pool.length) {
          const pick = pool[Math.floor(Math.random() * pool.length)];
          window.location.href = pick.url;
          return;
        }
      } catch {
        window.location.href = "/archive/";
      } finally {
        btn.disabled = false;
      }
    });
  });
}

function initSubscribeForms() {
  document.querySelectorAll("[data-subscribe-form]").forEach((form) => {
    const input = form.querySelector('input[name="email"]');
    const btn = form.querySelector('button[type="submit"]');
    const status = form.querySelector("[data-subscribe-status]");
    if (!input || !status) return;

    input.addEventListener("input", () => {
      status.textContent = "";
      status.className = "subscribe-status";
    });

    form.addEventListener("submit", async (evt) => {
      evt.preventDefault();
      const email = input.value.trim();
      if (!email) {
        status.textContent = "Please enter your email address.";
        status.className = "subscribe-status is-error";
        input.focus();
        return;
      }

      if (btn) btn.disabled = true;
      status.textContent = "Subscribing…";
      status.className = "subscribe-status is-loading";

      try {
        const res = await fetch("/api/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && (data.success || data.alreadySubscribed)) {
          status.textContent = data.message || "Please check your email to verify your subscription!";
          status.className = "subscribe-status is-success";
          if (data.success) input.value = "";
        } else {
          status.textContent = data.error || "Could not subscribe right now. Please try again later.";
          status.className = "subscribe-status is-error";
        }
      } catch {
        status.textContent = "Network error — please try again later.";
        status.className = "subscribe-status is-error";
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  });
}

if (typeof document !== "undefined") {
  const boot = () => {
    initSearchModal();
    initArchivePage();
    initCm2Matrix();
    initArticleEnhancements();
    initRandomPost();
    initSubscribeForms();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
}
