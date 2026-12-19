// Client-side full-text search for Adam's Blog.
// Loads the build-time index (/assets/search-index.json) and scores
// published posts client-side — no server round-trips, no dependencies.
// Accessible: labelled input, live status region, keyboard shortcuts,
// shareable ?q= URLs.
(function () {
  'use strict';

  var input = document.getElementById('q');
  var statusEl = document.getElementById('search-status');
  var listEl = document.getElementById('search-results');
  var formEl = document.getElementById('search-form');
  if (!input || !statusEl || !listEl) return;

  var posts = null;
  var timer = null;
  var MAX_RESULTS = 25;
  var LOADED_MSG = 'Loading search index…';

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function reEscape(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      });
    } catch (e) {
      return String(iso);
    }
  }

  // Escaped text with tokens wrapped in <mark>.
  function highlight(escapedText, tokens) {
    var out = escapedText;
    tokens.forEach(function (t) {
      var re = new RegExp('(' + reEscape(t) + ')', 'gi');
      out = out.replace(re, '<mark>$1</mark>');
    });
    return out;
  }

  // Raw text -> escaped snippet centered on the first match.
  function snippet(text, tokens) {
    var lower = text.toLowerCase();
    var first = -1;
    tokens.forEach(function (t) {
      var i = lower.indexOf(t);
      if (i >= 0 && (first < 0 || i < first)) first = i;
    });
    var start = first < 0 ? 0 : Math.max(0, first - 90);
    var end = Math.min(text.length, start + 250);
    var piece =
      (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
    return esc(piece);
  }

  function runSearch(rawQuery) {
    var q = String(rawQuery == null ? '' : rawQuery).trim();
    listEl.innerHTML = '';

    if (!posts) {
      statusEl.textContent = LOADED_MSG;
      return;
    }
    if (!q) {
      statusEl.textContent =
        'Index loaded · ' + posts.length + ' posts · type to search';
      return;
    }

    var tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
    var results = [];

    for (var i = 0; i < posts.length; i++) {
      var p = posts[i];
      var title = String(p.t).toLowerCase();
      var body = String(p.b).toLowerCase();
      var score = 0;
      var matches = true;
      for (var j = 0; j < tokens.length; j++) {
        var tk = tokens[j];
        var inTitle = title.split(tk).length - 1;
        var inBody = body.split(tk).length - 1;
        if (inTitle === 0 && inBody === 0) {
          matches = false;
          break;
        }
        score += inTitle * 12 + Math.min(inBody, 40);
      }
      if (matches) results.push({ p: p, score: score });
    }

    if (!results.length) {
      statusEl.textContent = 'No matches for "' + q + '" — try fewer or different words.';
      return;
    }

    results.sort(function (a, b) {
      return b.score - a.score || String(b.p.d).localeCompare(String(a.p.d));
    });

    var shown = results.slice(0, MAX_RESULTS);
    var label = results.length === 1 ? '1 result' : results.length + ' results';
    if (results.length > MAX_RESULTS) label += ' (showing top ' + MAX_RESULTS + ')';
    statusEl.innerHTML = '<b>' + esc(label) + '</b> for "' + esc(q) + '"';

    var html = '';
    shown.forEach(function (r) {
      var p = r.p;
      html +=
        '<li><a class="result-card" href="' + esc(p.u) + '">' +
        '<span class="result-title">' + highlight(esc(String(p.t)), tokens) + '</span>' +
        '<span class="result-snippet">' + highlight(snippet(String(p.b), tokens), tokens) + '</span>' +
        '<span class="result-meta">' + esc(fmtDate(p.d)) + ' · ' + p.m + ' min read</span>' +
        '</a></li>';
    });
    listEl.innerHTML = html;
  }

  function readQueryFromUrl() {
    try {
      return new URLSearchParams(window.location.search).get('q') || '';
    } catch (e) {
      return '';
    }
  }

  function writeQueryToUrl(q) {
    try {
      window.history.replaceState(
        null,
        '',
        q ? '/search/?q=' + encodeURIComponent(q) : '/search/'
      );
    } catch (e) {
      /* ignore (e.g. restricted origins) */
    }
  }

  input.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      runSearch(input.value);
      writeQueryToUrl(input.value.trim());
    }, 130);
  });

  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      input.value = '';
      clearTimeout(timer);
      runSearch('');
      writeQueryToUrl('');
    }
  });

  if (formEl) {
    formEl.addEventListener('submit', function (e) {
      e.preventDefault();
      clearTimeout(timer);
      runSearch(input.value);
      writeQueryToUrl(input.value.trim());
    });
  }

  // "/" anywhere focuses the box (unless the user is already in a field).
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/') return;
    var active = document.activeElement;
    var tag = active && active.tagName ? active.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (active && active.isContentEditable) return;
    e.preventDefault();
    input.focus();
  });

  var initialQuery = input.value || readQueryFromUrl();
  input.value = initialQuery;

  fetch('/assets/search-index.json', { credentials: 'same-origin' })
    .then(function (r) {
      if (!r.ok) throw new Error('index ' + r.status);
      return r.json();
    })
    .then(function (json) {
      posts = (json && json.posts) || [];
      runSearch(input.value);
      if (document.activeElement !== input) input.focus();
      var len = input.value.length;
      try {
        input.setSelectionRange(len, len);
      } catch (e) {
        /* not fatal */
      }
    })
    .catch(function () {
      statusEl.textContent = 'Search index failed to load — meanwhile, browse the archive instead.';
    });
})();
