function freshness(hours, delay, stale) {
  if (!Number.isFinite(hours) || hours < 0) return "unknown";
  return hours <= delay ? "current" : hours <= stale ? "delayed" : "stale";
}

const locale = document.documentElement.dataset?.format || document.documentElement.lang;
const messages = JSON.parse(document.querySelector("#messages")?.textContent || "{}");
const plurals = new Intl.PluralRules(locale);
const decimal = new Intl.NumberFormat(locale, {useGrouping:false});
function t(key, args = {}) {
  const value = messages[key];
  const text = typeof value === "string" ? value : value[plurals.select(args.count)];
  return text.replace(/\{([a-z_]+)\}/g, (_, field) =>
    field === "count" ? decimal.format(args.count) : args[field]);
}
const localDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit"
});

// Subtract calendar labels mapped onto a uniform UTC axis, including short and long days.
function calendarDays(today, earlier) {
  return (Date.parse(today) - Date.parse(earlier)) / 86400000;
}

function ago(days) {
  return days === 0 ? t("ui.today") : t("ago", {count:days});
}

function estimate(today, end, stale, wide) {
  if (today > end) return t("estimate.expired", {count:calendarDays(today,end)});
  if (wide) return t("ui.estimate_too_broad");
  if (stale) return t("ui.data_may_be_outdated");
  return "";
}

function phase(entry, now, today) {
  if (!entry.end) return entry.day < today ? "expired" : entry.day === today ? "today" : "upcoming";
  if (now >= Date.parse(entry.end)) return "expired";
  return now >= Date.parse(entry.start) ? "active" : "upcoming";
}

function noticeVisible(today, from, until) {
  return (!from || today >= from) && (!until || today <= until);
}

function updateDates(now, stale) {
  const today = localDate.format(now);
  for (const el of document.querySelectorAll("[data-age]")) {
    const days = calendarDays(today, el.dataset.age);
    el.textContent = days < 0 ? "" : days === 0 ? el.dataset.today : ago(days);
  }
  for (const el of document.querySelectorAll("[data-estimate]")) {
    const reason = estimate(today, el.dataset.through, stale, el.dataset.wide === "1");
    el.querySelector("b").textContent = reason ? t("ui.unknown") : el.dataset.estimate;
    el.querySelector("small").textContent = reason || t("ui.estimated");
    const original = el.parentElement.querySelector("[data-original]");
    if (original) original.hidden = !reason;
  }
  for (const el of document.querySelectorAll("[data-notice]")) {
    el.hidden = !noticeVisible(today, el.dataset.from, el.dataset.until);
  }
  for (const el of document.querySelectorAll("[data-list-date]")) {
    el.hidden = el.dataset.listDate < today;
  }
  for (const list of document.querySelectorAll("details[data-dates]")) {
    list.hidden = !list.querySelector("[data-list-date]:not([hidden])");
  }
  for (const group of document.querySelectorAll("[data-schedule]")) {
    const entries = [...group.querySelectorAll("[data-day]")];
    const current = entries.find(el => phase(el.dataset, now, today) !== "expired") || entries.at(-1);
    for (const el of entries) el.hidden = el !== current;
    const state = phase(current.dataset, now, today);
    const label = t("phase." + state);
    group.querySelector("[data-phase]").textContent = stale ? t("phase.check", {phase:label}) : label;
  }
}

const badge = document.querySelector("#freshness");
if (badge) {
  const sync = Date.parse(document.querySelector("#sync").dateTime);
  let timer;
  function refresh() {
    const now = Date.now();
    const state = freshness((now - sync) / 3600000, Number(badge.dataset.delay), Number(badge.dataset.stale));
    updateDates(now, state === "stale" || state === "unknown");
    clearTimeout(timer);
    timer = setTimeout(refresh, 60000 - now % 60000);
    if (badge.dataset.state !== state) {
      badge.dataset.state = state;
      badge.textContent = t("fresh." + state);
    }
  }
  refresh();
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
}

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
if (search) {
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
}

const number = document.querySelector("#number");
if (number) {
  const groups = document.querySelectorAll("[data-variant]");
  function selectGroup() {
    for (const group of groups) group.hidden = group.dataset.variant !== number.value;
  }
  number.value = "";
  number.addEventListener("change", selectGroup);
  selectGroup();
  document.querySelector("#picker").hidden = false;
}
for (const calendar of document.querySelectorAll(".calendar")) {
  const days = [...calendar.querySelectorAll("[data-detail]")];
  const slider = calendar.querySelector("input");
  const controls = calendar.querySelector(".inspect");
  const [back, forward] = controls.querySelectorAll("button");
  const output = controls.querySelector("output");
  slider.hidden = false;
  function show() {
    controls.hidden = false;
    const index = slider.valueAsNumber;
    days.forEach((day, i) => day.classList.toggle("selected", i === index));
    output.textContent = days[index].dataset.detail;
    slider.setAttribute("aria-valuetext", output.textContent);
    back.disabled = index === 0;
    forward.disabled = index === days.length - 1;
  }
  slider.onfocus = slider.oninput = slider.onclick = show;
  back.onclick = () => { slider.stepDown(); show(); };
  forward.onclick = () => { slider.stepUp(); show(); };
}
