const input = document.querySelector("#search");
const count = document.querySelector("#count");
const rows = [...document.querySelectorAll(".entry")].map((link) => ({
  link,
  title: link.querySelector("span").textContent.toLowerCase(),
  body: link.dataset.text.toLowerCase(),
}));

function filterArchive() {
  const terms = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let matches = 0;
  for (const { link, title, body } of rows) {
    const excerpt = link.querySelector("small");
    excerpt.textContent = "";
    link.hidden = !terms.every(
      (term) => title.includes(term) || body.includes(term),
    );
    if (link.hidden) continue;
    matches++;
    const term = terms.find((word) => !title.includes(word));
    if (!term) continue;
    const index = body.indexOf(term);
    const start = Math.max(0, index - 55);
    const end = index + term.length + 85;
    const text = link.dataset.text;
    const mark = document.createElement("mark");
    mark.textContent = text.slice(index, index + term.length);
    excerpt.append(
      (start ? "…" : "") + text.slice(start, index),
      mark,
      text.slice(index + term.length, end) + (end < text.length ? "…" : ""),
    );
  }
  for (const jump of document.querySelectorAll(".archive nav a")) {
    const group = document.querySelector(jump.hash);
    jump.hidden = group.hidden = !group.querySelector(".entry:not([hidden])");
  }
  count.textContent = matches
    ? matches + (matches === 1 ? " post" : " posts")
    : "No posts found. Try fewer words or check the spelling.";
}

document.querySelector("#filter").hidden = false;
input.addEventListener("input", filterArchive);
window.addEventListener("pageshow", filterArchive);
function focusSearch() {
  if (location.hash === "#search") input.focus({ preventScroll: true });
}
window.addEventListener("hashchange", focusSearch);
focusSearch();
