/* Adam's Blog — client-side search + archive filter.
   Reads the build-time index at `window.__BLOG_SEARCH__` (search-index.js).
   Accessible combobox/listbox pattern for the search overlay, plus a
   lightweight title filter for the /archive/ page. */
(function () {
  'use strict';

  var INDEX = (window.__BLOG_SEARCH__ || []).map(function (p) {
    return {
      title: p.t || '',
      url: p.u || '/',
      date: p.d || '',
      excerpt: p.e || '',
      text: String(p.t + '\n' + p.s).toLowerCase()
    };
  });

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function highlight(text, terms) {
    var out = escapeHtml(text);
    terms.forEach(function (t) {
      if (!t) return;
      var re = new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
      out = out.replace(re, '<mark>$1</mark>');
    });
    return out;
  }

  function tokenize(q) {
    return q.toLowerCase().split(/\s+/).filter(Boolean);
  }

  function makeSnippet(text, terms, len) {
    len = len || 150;
    var flat = text.replace(/\s+/g, ' ').trim();
    var idx = -1;
    for (var i = 0; i < terms.length; i++) {
      var found = flat.toLowerCase().indexOf(terms[i]);
      if (found !== -1 && (idx === -1 || found < idx)) idx = found;
    }
    if (idx === -1) return flat.slice(0, len) + (flat.length > len ? '…' : '');
    var start = Math.max(0, idx - 40);
    var pre = start > 0 ? '…' : '';
    return pre + flat.slice(start, start + len) + '…';
  }

  // -------- Search overlay --------
  var overlay = document.getElementById('search-overlay');
  var input = document.getElementById('search-input');
  var results = document.getElementById('search-results');
  var status = document.getElementById('search-status');
  var openBtns = document.querySelectorAll('[data-search-open]');
  var closeBtn = document.querySelector('[data-search-close]');
  var activeIndex = -1;
  var currentResults = [];
  var lastFocused = null;

  function openSearch() {
    if (!overlay || !input) return;
    lastFocused = document.activeElement;
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    input.value = '';
    renderResults('');
    activeIndex = -1;
    input.focus();
  }

  function closeSearch() {
    if (!overlay) return;
    overlay.hidden = true;
    document.body.style.overflow = '';
    if (lastFocused && lastFocused.focus) lastFocused.focus();
  }

  function renderResults(query) {
    if (!results) return;
    var terms = tokenize(query);
    currentResults = [];
    results.innerHTML = '';
    input.setAttribute('aria-expanded', 'false');

    if (!terms.length) {
      if (status) status.textContent = 'Type to search across every post.';
      return;
    }

    var scored = [];
    INDEX.forEach(function (p, i) {
      var score = 0;
      var titleLower = p.title.toLowerCase();
      terms.forEach(function (t) {
        if (titleLower.indexOf(t) !== -1) score += 5;
        if (p.text.indexOf(t) !== -1) score += 1;
      });
      if (score > 0) scored.push({ p: p, i: i, score: score });
    });
    scored.sort(function (a, b) { return b.score - a.score; });

    currentResults = scored.slice(0, 12);

    if (!currentResults.length) {
      results.innerHTML = '<li class="search-empty" role="status">No posts match “' + escapeHtml(query) + '”.</li>';
      if (status) status.textContent = 'No results.';
      return;
    }

    input.setAttribute('aria-expanded', 'true');
    var html = '';
    currentResults.forEach(function (r, idx) {
      var title = highlight(r.p.title, terms);
      var excerpt = makeSnippet(r.p.text, terms);
      html +=
        '<li class="search-result" id="search-result-' + idx + '" role="option" aria-selected="false" data-url="' +
        escapeHtml(r.p.url) + '">' +
        '<a class="search-result-link" href="' + escapeHtml(r.p.url) + '" tabindex="-1">' +
        '<div class="search-result-title">' + title + '</div>' +
        '<div class="search-result-meta">' + escapeHtml(r.p.date) + '</div>' +
        '<div class="search-result-excerpt">' + highlight(excerpt, terms) + '</div>' +
        '</a></li>';
    });
    results.innerHTML = html;
    if (status) status.textContent = currentResults.length + ' result' + (currentResults.length === 1 ? '' : 's') + '.';
    setActive(0);
  }

  function setActive(idx) {
    if (!results) return;
    var items = results.querySelectorAll('.search-result');
    items.forEach(function (el, i) {
      var on = i === idx;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    activeIndex = idx;
    if (idx >= 0 && items[idx]) {
      input.setAttribute('aria-activedescendant', 'search-result-' + idx);
      items[idx].scrollIntoView({ block: 'nearest' });
    } else {
      input.setAttribute('aria-activedescendant', '');
    }
  }

  if (overlay && input && results) {
    input.addEventListener('input', function () { renderResults(input.value); });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentResults.length) setActive((activeIndex + 1) % currentResults.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentResults.length) setActive((activeIndex - 1 + currentResults.length) % currentResults.length);
      } else if (e.key === 'Enter') {
        if (activeIndex >= 0 && currentResults[activeIndex]) {
          e.preventDefault();
          window.location.href = currentResults[activeIndex].p.url;
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeSearch();
      }
    });

    results.addEventListener('click', function (e) {
      var item = e.target.closest('.search-result');
      if (item && item.dataset.url) window.location.href = item.dataset.url;
    });

    openBtns.forEach(function (btn) {
      btn.addEventListener('click', openSearch);
    });
    if (closeBtn) closeBtn.addEventListener('click', closeSearch);

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closeSearch();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== '/') return;
      if (isTyping(e.target)) return;
      if (overlay && !overlay.hidden) return;
      e.preventDefault();
      openSearch();
    });
  }

  function isTyping(el) {
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  // -------- Archive filter --------
  var archiveFilter = document.getElementById('archive-filter');
  if (archiveFilter) {
    var listItems = document.querySelectorAll('.archive-list li');
    var yearSections = document.querySelectorAll('.archive-year');
    archiveFilter.addEventListener('input', function () {
      var q = archiveFilter.value.toLowerCase().trim();
      var anyVisible = false;
      listItems.forEach(function (li) {
        var title = (li.querySelector('.t') || {}).textContent || '';
        var show = !q || title.toLowerCase().indexOf(q) !== -1;
        li.classList.toggle('is-hidden', !show);
        if (show) anyVisible = true;
      });
      yearSections.forEach(function (sec) {
        var hasVisible = Array.prototype.some.call(sec.querySelectorAll('.archive-list li'), function (li) {
          return !li.classList.contains('is-hidden');
        });
        sec.classList.toggle('is-filtered', !hasVisible);
      });
    });
  }

  // -------- Reading progress (articles) --------
  var progress = document.querySelector('.reading-progress');
  if (progress && document.querySelector('article')) {
    var ticking = false;
    function updateProgress() {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var pct = max > 0 ? (window.scrollY / max) * 100 : 0;
      progress.style.width = Math.min(100, Math.max(0, pct)) + '%';
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { window.requestAnimationFrame(updateProgress); ticking = true; }
    });
    updateProgress();
  }
})();
