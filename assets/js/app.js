function freshness(hours, delay, stale) {
  if (!Number.isFinite(hours) || hours < 0) return "unknown";
  return hours <= delay ? "current" : hours <= stale ? "delayed" : "stale";
}

const locale = document.documentElement.dataset?.format || document.documentElement.lang;
const messages = {};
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
  if (!entry.end) {
    const day = entry.day || entry.listDate;
    return day < today ? "expired" : day === today ? "today" : "upcoming";
  }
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
    el.textContent = days < 0 ? "" : ago(days);
  }
  for (const el of document.querySelectorAll("[data-estimate]")) {
    const reason = estimate(today, el.dataset.through, stale, el.dataset.wide === "1");
    el.querySelector("b").textContent = reason ? t("estimate.unavailable") : el.dataset.estimate;
    el.querySelector("small").textContent = reason || t(today >= el.dataset.from ? "estimate.active" : "ui.estimated");
    const original = el.parentElement.querySelector("[data-original]");
    if (original) original.hidden = !reason;
  }
}

// Expiration does not depend on the browser translation catalog.
function updateSchedules(now, stale) {
  const today = localDate.format(now);
  for (const el of document.querySelectorAll("[data-notice]")) {
    el.hidden = !noticeVisible(today, el.dataset.from, el.dataset.until);
  }
  for (const el of document.querySelectorAll("[data-list-date]")) {
    el.hidden = phase(el.dataset, now, today) === "expired";
  }
  for (const list of document.querySelectorAll("details[data-dates]")) {
    list.hidden = !list.querySelector("[data-list-date]:not([hidden])");
  }
  for (const group of document.querySelectorAll("[data-schedule]")) {
    const entries = [...group.querySelectorAll("[data-day]")];
    const current = entries.find(el => phase(el.dataset, now, today) !== "expired");
    for (const el of entries) el.hidden = el !== current;
    group.querySelector("[data-ended]").hidden = Boolean(current);
    const status = group.querySelector("[data-phase]");
    if (!current || !messages["phase.check"]) {
      status.textContent = "";
      continue;
    }
    const state = phase(current.dataset, now, today);
    const label = t("phase." + state);
    status.textContent = stale ? t("phase.check", {phase:label}) : label;
  }
}

async function loadMessages(url) {
  if (location.protocol === "file:") {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url.replace(".json?", ".js?");
      script.onload = () => resolve(window.wasteMessages);
      script.onerror = reject;
      document.head.append(script);
    });
  }
  const response = await fetch(url, {redirect:"error", signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error();
  return response.json();
}

function showCatalogError() {
  document.querySelector("#catalog-error").hidden = false;
}

const catalog = document.querySelector("#messages");
const catalogReady = catalog?.href
  ? loadMessages(catalog.href).then(data => {
      // Install a catalog only after all temporal labels can be evaluated.
      const keys = ["ui.today", "estimate.active", "estimate.unavailable", "ui.estimated",
        "ui.estimate_too_broad", "ui.data_may_be_outdated", "phase.check", "phase.today",
        "phase.upcoming", "phase.active", "fresh.current", "fresh.delayed", "fresh.stale", "fresh.unknown"];
      if (!data || keys.some(k => typeof data[k] !== "string" || !data[k].trim()) ||
          ["ago", "estimate.expired"].some(k => plurals.resolvedOptions().pluralCategories
            .some(form => typeof data[k]?.[form] !== "string"))) throw Error("Incomplete catalog");
      return Object.assign(messages, data);
    })
  : Promise.resolve(messages);
catalogReady.catch(showCatalogError);

const badge = document.querySelector("#freshness");
if (badge) {
  const sync = Date.parse(document.querySelector("#sync").dateTime);
  let timer;
  function refresh() {
    const now = Date.now();
    const state = freshness((now - sync) / 3600000, Number(badge.dataset.delay), Number(badge.dataset.stale));
    const stale = state === "stale" || state === "unknown";
    clearTimeout(timer);
    timer = setTimeout(refresh, 60000 - now % 60000);
    updateSchedules(now, stale);
    if (!messages["fresh.current"]) return;
    updateDates(now, stale);
    document.querySelector("#as-of")?.remove();
    if (badge.dataset.state !== state) {
      badge.dataset.state = state;
      badge.textContent = t("fresh." + state);
    }
  }
  refresh();
  catalogReady.then(refresh).catch(showCatalogError);
  window.addEventListener("dashboardready", refresh);
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
}
