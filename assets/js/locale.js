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
function preferred(defaultLanguage) {
  let saved;
  try { saved = localStorage.getItem(preference); } catch {}
  const candidates = [saved, ...(navigator.languages || []), navigator.language];
  const wanted = candidates.map(x => x?.toLowerCase().split("-")[0]).find(x => links.has(x));
  return wanted || defaultLanguage;
}

const gateway = document.querySelector("[data-redirect]");
if (gateway) {
  const destination = links.get(preferred(gateway.dataset.redirect));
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
  button.addEventListener("click", () => {
    // WebKit may leave focus outside a clicked button, losing Escape handling.
    button.focus({preventScroll:true});
    expand(list.hidden);
  });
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

// GitHub Pages serves 404.html at the original path. Never redirect canonical URLs.
async function recover(page) {
  const prefix = page.dataset.recovery;
  if (!location.pathname.startsWith(prefix)) return;
  const path = location.pathname.slice(prefix.length).replace(/\/(index\.html)?$/, "");
  const parts = path.split("/");
  let lang = preferred(page.dataset.default);
  const cities = JSON.parse(page.dataset.cities);
  let target;
  if (path === "about") {
    target = "about/";
  } else {
    if (parts.length > 2) return;
    const code = parts.pop();
    if (!/^[1-9][0-9]{3}[A-Z]{2}$/.test(code)) return;
    const scope = parts[0];
    if (links.has(scope)) lang = scope;
    else if (parts.length && !cities.includes(scope)) return;
    const response = await fetch(prefix+"data/postcodes.json", {mode:"same-origin",redirect:"error"});
    if (!response.ok) return;
    const city = (await response.json())[code];
    if (!cities.includes(city) || (cities.includes(scope) && scope !== city)) return;
    target = city+"/"+code+"/";
  }
  const url = new URL(target, links.get(lang).href);
  url.hash = location.hash;
  location.replace(url.href);
}

const recovery = document.querySelector("[data-recovery]");
if (recovery) recover(recovery).catch(() => { /* Keep manual navigation available. */ });
