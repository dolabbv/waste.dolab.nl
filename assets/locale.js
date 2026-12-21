// A directory opened from disk shows a listing instead of its default document.
if (location.protocol === "file:") {
  for (const link of document.querySelectorAll("a[href]")) {
    const url = new URL(link.href);
    if (url.protocol === "file:" && url.pathname.endsWith("/")) {
      url.pathname += "index.html";
      link.href = url.href;
    }
  }
}

// Only neutral and legacy entries may redirect automatically.
const preference = "waste-status.locale";
const links = new Map();
for (const link of document.querySelectorAll("[data-language]")) {
  const language = link.dataset.language;
  links.set(language, link);
  const target = new URL(link.href);
  function preserve() {
    target.hash = location.hash;
    link.href = target.href;
  }
  preserve();
  window.addEventListener("hashchange", preserve);
  link.addEventListener("click", () => {
    try { localStorage.setItem(preference, language); } catch {}
  });
}
const gateway = document.querySelector("[data-redirect]");
if (gateway) {
  let saved;
  try { saved = localStorage.getItem(preference); } catch {}
  const candidates = [saved, ...(navigator.languages || []), navigator.language];
  const wanted = candidates.map(x => x?.toLowerCase().split("-")[0]).find(x => links.has(x));
  const destination = links.get(gateway.dataset.forced || wanted || gateway.dataset.redirect);
  if (destination && destination.pathname !== location.pathname) location.replace(destination.href);
}

// Keep the trigger's accessible name separate from the language links.
// Without JavaScript each language remains a normal navigation link.
const chooser = document.querySelector(".language-switch");
if (chooser) {
  const button = chooser.querySelector(".languages");
  const list = chooser.querySelector("#language-options");
  function expand(open) {
    button.setAttribute("aria-expanded", String(open));
    list.hidden = !open;
  }
  expand(false);
  button.hidden = false;
  button.addEventListener("click", () => expand(list.hidden));
  chooser.addEventListener("keydown", event => {
    if (event.key === "Escape" && !list.hidden) {
      expand(false);
      button.focus();
    }
  });
  document.addEventListener("focusin", event => {
    if (!chooser.contains(event.target)) expand(false);
  });
  document.addEventListener("click", event => {
    if (!chooser.contains(event.target)) expand(false);
  });
  window.addEventListener("pageshow", () => expand(false));
}
