function normalizePostcode(value) {
  const compact = value.replace(/\s/g, "");
  if (!/^[1-9][0-9]{3}[a-zA-Z]{2}$/.test(compact)) return null;
  const code = compact.toUpperCase();
  return /S[ADS]$/.test(code) ? null : code;
}

async function loadPostcodes(url) {
  if (location.protocol === "file:") {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("postcodes.js", new URL(url, document.baseURI)).href;
      script.onload = () => resolve(window.wasteStatusPostcodes);
      script.onerror = reject;
      document.head.append(script);
    });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      mode:"same-origin", redirect:"error", cache:"no-cache", signal:controller.signal
    });
    if (!response.ok) throw Error();
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

const search = document.querySelector("form");
if (search && typeof catalogReady !== "undefined") catalogReady.then(() => {
  search.hidden = false;
  const field = search.querySelector("input");
  const error = search.querySelector("[role=alert]");
  const routes = JSON.parse(search.dataset.routes);
  const submit = search.querySelector("button");
  const label = submit.textContent;
  let index;
  let revision = 0;
  let submittedCode;
  function reset() {
    revision++;
    submittedCode = null;
    submit.textContent = label;
    search.removeAttribute("aria-busy");
    error.hidden = true;
    error.replaceChildren();
    field.removeAttribute("aria-invalid");
  }
  function fail(key) {
    error.textContent = t("search." + key);
    error.hidden = false;
    field.setAttribute("aria-invalid", "true");
    field.focus();
  }
  if (location.hash === "#code") field.focus();
  field.addEventListener("input", () => {
    // Autofill can repeat input or reformat a postcode while its index is loading.
    if (!submittedCode || normalizePostcode(field.value) !== submittedCode) reset();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) reset();
  });
  search.onsubmit = async event => {
    event.preventDefault();
    reset();
    const current = revision;
    const code = normalizePostcode(field.value);
    if (!field.value.trim()) return fail("empty");
    if (!code) return fail("invalid");
    submittedCode = code;
    if (!index) {
      try {
        search.setAttribute("aria-busy", "true");
        submit.textContent = t("search.loading");
        const data = await loadPostcodes(search.dataset.index);
        if (!data || Array.isArray(data) || Object.keys(data).length !== Number(search.dataset.count) ||
          Object.entries(data).some(([k,v]) => k !== normalizePostcode(k) ||
            typeof v !== "string" || !Object.prototype.hasOwnProperty.call(routes,v))) throw Error();
        if (revision !== current) return;
        index = data;
      } catch {
        if (current === revision) fail("unavailable");
        return;
      } finally {
        if (current === revision) {
          submit.textContent = label;
          search.removeAttribute("aria-busy");
        }
      }
    }
    const slug = index[code];
    if (!slug) return fail("unsupported");
    const destination = routes[slug] + code + "/" + (location.protocol === "file:" ? "index.html" : "");
    const otherCity = search.dataset.city && search.dataset.city !== slug;
    const link = document.createElement("a");
    link.textContent = t(otherCity ? "search.other" : "search.open", {
      code: code.slice(0,4) + " " + code.slice(4)
    });
    link.href = destination;
    error.replaceChildren(link);
    error.hidden = false;
    // Keep an ordinary, actionable link if the browser blocks navigation.
    if (!otherCity) location.assign(link.href);
  };
 }).catch(showCatalogError);
