// Only commit the enhanced view after every option has a matching group
// and the listener is attached. Removing one marker restores all labels.
function enhanceAddresses() {
  const picker = document.querySelector("#picker");
  if (!picker) return;
  const number = picker.querySelector("select");
  const groups = [...document.querySelectorAll("#variants [data-variant]")];
  const values = new Set([...number.options].map(option => option.value).filter(Boolean));
  if (!values.size || values.size !== groups.length ||
      groups.some(group => !values.has(group.dataset.variant))) return;
  function selectGroup() {
    for (const group of groups) {
      group.toggleAttribute("data-selected", group.dataset.variant === number.value);
    }
  }
  number.value = "";
  number.addEventListener("change", selectGroup);
  selectGroup();
  picker.hidden = false;
}

function enableInspection(calendar) {
  const days = [...calendar.querySelectorAll("[data-detail]")];
  const slider = calendar.querySelector("input");
  const controls = calendar.querySelector(".inspect");
  const [back, forward] = controls.querySelectorAll("button");
  const output = controls.querySelector("output");
  slider.setAttribute("aria-valuetext", days[slider.valueAsNumber].dataset.detail);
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

// Dates are civil labels. Formatting in UTC keeps them stable across DST and time zones.
const historyDate = new Intl.DateTimeFormat(document.documentElement.dataset.format, {
  day:"numeric", month:"short", year:"numeric", timeZone:"UTC"
});
function cell(row, text) {
  const value = row.insertCell();
  value.textContent = text;
  return value;
}
function note(parent, text) {
  const label = document.createElement("small");
  label.textContent = text;
  parent.append(label);
}
function recordedDay(day, table, label) {
  const row = table.insertRow(0);
  const date = cell(row, label);
  if (day.revised) note(date, t("ui.corrected"));
  const times = day.collection_times.map(stamp => stamp.split("T")[1]);
  const clocks = day.source_clocks_without_zone;
  const time = cell(row, "");
  day.collection_times.forEach((stamp, i) => {
    const tag = document.createElement("time");
    tag.dateTime = stamp;
    tag.textContent = times[i];
    if (i) time.append(", ");
    time.append(tag);
  });
  if (times.length && clocks.length) time.append(", ");
  time.append(clocks.join(", "));
  if (clocks.length) time.append("*");
  const weight = t("weight", {value:decimal.format(day.weight_kg)});
  cell(row, weight);
  cell(row, day.qualifying_records).dataset.label = t("history.count");
  return [label, weight, t("weighings", {count:day.qualifying_records}), ...times,
    clocks.length && clocks.join(", ") + " (" + t("ui.source_time") + ")",
    day.revised && t("ui.record_corrected")].filter(Boolean).join(" · ");
}

async function drawHistory(panel, supplied) {
  const {history, start, latest, records} = panel.dataset;
  const fragment = document.querySelector("#timeline").content.cloneNode(true);
  const calendar = fragment.querySelector(".calendar");
  const track = calendar.querySelector(".track");
  const slider = track.querySelector("input");
  slider.setAttribute("aria-label", panel.dataset.label);
  let data=supplied;
  if (!data) {
  const url = new URL(history, document.baseURI);
  url.searchParams.set("from", start);
  const response = await fetch(url, {
    mode:"same-origin", redirect:"error", cache:"no-cache", signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) throw Error();
  data = await response.json();
  }
  if (data.schema_version !== 2 || data.start !== start ||
      data.anchor !== panel.closest("article").id ||
      data.days !== Number(slider.max)+1 || data.records.length !== Number(records)) throw Error();
  const events = new Map(data.records.map(day => [day.date, day]));
  const table = fragment.querySelector("tbody");
  const bars = document.createDocumentFragment();
  for (let i=0; i<data.days; i++) {
    const date = new Date(Date.parse(start) + i*86400000);
    const iso = date.toISOString().slice(0,10);
    const day = events.get(iso);
    const label = historyDate.format(date);
    const unknown = !latest || iso > latest;
    const bar = document.createElement("i");
    bar.setAttribute("aria-hidden", "true");
    bar.className = day ? "hit" : unknown ? "unknown" : "blank";
    if (date.getUTCDate()===1) bar.classList.add("boundary");
    if (day?.revised) bar.classList.add("revised");
    bar.dataset.detail = day ? recordedDay(day, table, label) :
      label+" · "+t(unknown ? "ui.coverage_unknown" : "ui.no_record");
    bars.append(bar);
  }
  track.prepend(bars);
  if (!data.records.some(day => day.revised)) calendar.querySelector(".legend .revised").parentElement.remove();
  const details = panel.querySelector(".records");
  if (events.size) {
    if (data.records.some(day => day.source_clocks_without_zone.length)) note(details, t("ui.clock_note"));
    details.append(fragment.querySelector("table"));
  }
  panel.insertBefore(calendar, details);
  enableInspection(calendar);
  calendar.hidden = false;
  details.hidden = false;
  panel.querySelector("[role=status]").hidden = true;
}

// A broken selector must not affect history or hide the static instructions.
if (typeof catalogReady !== "undefined") catalogReady.then(enhanceAddresses).catch(() => {
  const picker = document.querySelector("#picker");
  if (picker) picker.hidden = true;
});

if (typeof catalogReady !== "undefined") catalogReady.then(() => {
  if (document.querySelector("#shared")) return;
  for (const panel of document.querySelectorAll("[data-history]")) {
    if (location.protocol === "file:") continue;
    drawHistory(panel).catch(() => {
      panel.querySelector("[role=status]").textContent = t("history.unavailable");
    });
  }
}).catch(showCatalogError);
