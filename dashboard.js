"use strict";

// %% Local snapshot files and display conventions
const catalog = window.DASHBOARD_CATALOG;
const payloads = new Map();
const loading = new Map();
window.registerDistrict = (key, data) => payloads.set(key, data);

const colors = {
  phl_mfg: "#006c76", ny_mfg: "#ad4a16", ric_mfg: "#66519c",
  kc_mfg: "#35639d", dal_mfg: "#68752d",
};
const componentColors = ["#257de0", "#f47230", "#191919"];
const questions = {
  shipments: "Shipments", orders: "New orders", activity: "General activity",
  backlog: "Unfilled orders", delivery: "Delivery times", inventories: "Inventories",
  paid: "Prices paid", received: "Prices received", employment: "Employment", hours: "Average workweek",
};
const questionOverrides = {
  kc_mfg: {activity: "Plant production", delivery: "Supplier delivery time", inventories: "Finished goods inventories"},
  dal_mfg: {activity: "General business activity", inventories: "Finished goods inventories"},
  ric_mfg: {delivery: "Vendor lead time", inventories: "Finished goods inventory adequacy"},
};
const bankLinks = {
  phl_mfg: "https://www.philadelphiafed.org/surveys-and-data/regional-economic-analysis/manufacturing-business-outlook-survey",
  ny_mfg: "https://www.newyorkfed.org/survey/empire/empiresurvey_overview.html",
  ric_mfg: "https://www.richmondfed.org/region_communities/regional_data_analysis/business_surveys/about",
  kc_mfg: "https://www.kansascityfed.org/surveys/manufacturing-survey/",
  dal_mfg: "https://www.dallasfed.org/research/surveys/tmos/data",
};
const factorUnit = "Standard deviations of a monthly shock";
const fmtMonth = new Intl.DateTimeFormat("en-US", {month: "short", year: "numeric", timeZone: "UTC"});
const fmtFullDate = new Intl.DateTimeFormat("en-US", {month: "long", day: "numeric", year: "numeric", timeZone: "UTC"});
const $ = id => document.getElementById(id);
const monthIndex = text => Number(text.slice(0, 4)) * 12 + Number(text.slice(5, 7)) - 1;
const monthKey = n => String(Math.floor(n / 12)) + "-" + String(n % 12 + 1).padStart(2, "0");
const monthName = n => fmtMonth.format(new Date(Date.UTC(Math.floor(n / 12), n % 12, 1)));
const valueText = value => Number.isFinite(value) ? (Math.abs(value) < .005 ? "0.00" : value.toFixed(2).replace("-", "−")) : "—";
const questionName = (id, key) => questionOverrides[id]?.[key] || questions[key] || key;
const keyOf = path => path.split("/").pop().replace(/\.js$/, "");
const dataFor = path => payloads.get(keyOf(path));

function loadFile(path) {
  if (!path) return Promise.reject(new Error("Missing snapshot file path."));
  const key = keyOf(path);
  if (payloads.has(key)) return Promise.resolve();
  if (!loading.has(path)) {
    loading.set(path, new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = path;
      script.onload = () => payloads.has(key) ? resolve() : reject(new Error("Could not read " + path));
      script.onerror = () => reject(new Error("Could not load " + path));
      document.head.append(script);
    }).catch(error => { loading.delete(path); throw error; }));
  }
  return loading.get(path);
}

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function swatch(color, bar = false) {
  const el = node("i", undefined, "swatch" + (bar ? " bar-swatch" : ""));
  el.style.setProperty("--color", color);
  el.setAttribute("aria-hidden", "true");
  return el;
}
function option(value, label) {
  return new Option(label, value);
}

// %% Snapshot and filter controls
let snapshot, request = 0, tab = "factors", district = "phl_mfg", question = "shipments";
const rangeByTab = {factors: "common", contributions: "5"};
let wantedMonth = null, currentMonth = null, first, last;
let selected = new Set(), plots = [];
const ids = () => Object.keys(snapshot.districts);
const selectedIds = () => ids().filter(id => selected.has(id));
const detailsOf = id => snapshot.districts[id];
const factors = id => dataFor(detailsOf(id).path);
const componentData = () => dataFor(detailsOf(district).contributionsPath).contributions;
const isFactor = () => tab === "factors";

function setSnapshot(newSnapshot) {
  snapshot = newSnapshot;
  selected = new Set(ids().filter(id => selected.has(id)));
  if (!ids().includes(district)) district = ids()[0];
  wantedMonth = null;
  $("district").replaceChildren(...ids().map(id => option(id, detailsOf(id).label)));
  $("district").value = district;
  const chips = ids().map(id => {
    const button = node("button", undefined, "chip");
    button.setAttribute("aria-pressed", String(selected.has(id)));
    button.style.setProperty("--color", colors[id]);
    button.append(swatch(colors[id]), document.createTextNode(detailsOf(id).label));
    button.addEventListener("click", () => {
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      button.setAttribute("aria-pressed", String(selected.has(id)));
      updateAll();
    });
    return button;
  });
  const allButton = node("button", "Show all", "chip all");
  allButton.id = "all";
  allButton.addEventListener("click", () => {
    selected = new Set(ids());
    chips.forEach(b => b.setAttribute("aria-pressed", "true"));
    updateAll();
  });
  $("district-chips").replaceChildren(...chips, allButton);
  $("report").textContent = snapshot.report;
  $("update-date").textContent = fmtFullDate.format(new Date(snapshot.id.slice(0, 10) + "T00:00:00Z"));
  const lines = snapshot.reportLines || [];
  $("report-lines").replaceChildren(...lines.map(line => node("li", line)));
  $("report-details").hidden = !lines.length;
  $("report-details").open = false;
  renderLatestCheck();
  updateAll();
}

function addLink(parent, url, label) {
  if (!/^https?:\/\//.test(url || "")) return;
  const link = node("a", label);
  link.href = url;
  parent.append(link);
}

function releaseLabel(date) {
  return date ? "Release of " + fmtFullDate.format(new Date(date + "T00:00:00Z")) : "Dated release";
}

function renderLatestCheck() {
  const receipt = window.DASHBOARD_LAST_CHECK;
  const active = snapshot.id === catalog.snapshots.at(-1).id && receipt?.snapshot === snapshot.id;
  $("latest-check").hidden = !active;
  if (!active) return;
  $("check-details").open = false;
  const stamp = new Date(receipt.checked_at);
  const time = new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: "UTC", timeZoneName: "short",
  });
  $("check-time").textContent = time.format(stamp);
  $("check-time").dateTime = stamp.toISOString();
  const names = {unchanged: "Inputs unchanged", updated: "Fit updated", reused: "Existing fit reused",
    source_error: "Source check failed", fit_error: "Estimation failed"};
  const problems = [];
  const rows = ids().map(id => {
    const result = receipt.districts?.[id], stored = detailsOf(id);
    const status = result?.status;
    const row = node("li");
    row.append(node("strong", stored.label + ". "), document.createTextNode((names[status] || "No check recorded") + "."));
    if (!["unchanged", "updated", "reused"].includes(status)) {
      problems.push(stored.label + " (" + (names[status] || "no check recorded").toLowerCase() + ", estimates through " +
        monthName(monthIndex(stored.through)) + ")");
      if (result?.error) row.append(document.createTextNode(" " + result.error));
    }
    if (result?.release_url) {
      row.append(document.createTextNode(" "));
      addLink(row, result.release_url, releaseLabel(result.release_date));
    }
    return row;
  });
  $("check-results").replaceChildren(...rows);
  $("check-summary").classList.toggle("attention", Boolean(problems.length));
  $("check-summary").textContent = problems.length ? "Previous estimates retained for " + problems.join(", ") + "." :
    "All five districts checked successfully.";
}
function chooseTab(name) {
  tab = name;
  document.querySelectorAll("[data-tab]").forEach(button => {
    const active = button.dataset.tab === name;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  $("explorer").setAttribute("aria-labelledby", name + "-tab");
  $("factor-filters").hidden = !isFactor();
  $("contribution-filters").hidden = isFactor();
  updateRangeButtons();
  updateAll();
}

function updateRangeButtons() {
  for (const button of document.querySelectorAll("[data-range]")) {
    button.hidden = button.dataset.range === "common" && !isFactor();
    button.setAttribute("aria-pressed", String(button.dataset.range === rangeByTab[tab]));
  }
}

function showStatus(message) {
  $("status").textContent = message;
  $("status").hidden = !message;
}
async function updateAll() {
  const token = ++request;
  // A snapshot is small. Its factor files supply the source and diagnostic table
  // for all five districts. Question histories load only when requested.
  const paths = ids().map(id => detailsOf(id).path);
  if (!isFactor()) paths.push(detailsOf(district).contributionsPath);
  try {
    if (paths.some(path => !path || !payloads.has(keyOf(path)))) {
      showStatus("Loading snapshot…");
      $("explorer").setAttribute("aria-busy", "true");
      $("content").hidden = true;
    }
    await Promise.all(paths.map(loadFile));
    if (token !== request) return;
    showStatus("");
    $("explorer").removeAttribute("aria-busy");
    $("content").hidden = false;
    $("all").hidden = selected.size === ids().length;
    if (!isFactor()) {
      const available = Object.keys(componentData());
      if (!available.includes(question)) question = available.includes("shipments") ? "shipments" : available[0];
      $("question").replaceChildren(...available.map(q => option(q, questionName(district, q))));
      $("question").value = question;
    }
    renderSources();
    renderPlots();
  } catch (error) {
    if (token !== request) return;
    $("content").hidden = true;
    $("explorer").removeAttribute("aria-busy");
    showStatus("Snapshot unavailable. " + error.message);
  }
}

function renderSources() {
  $("source-body").replaceChildren(...ids().map(id => {
    const desc = detailsOf(id), row = node("tr"), bank = node("a", desc.label);
    bank.href = bankLinks[id];
    const name = node("th");
    name.scope = "row";
    name.append(bank);
    const d = factors(id).diagnostics;
    const diagnostic = d.chains + " chains, " + d.keep + " draws per chain after " + d.burn + " burn-in sweeps. " +
      "Maximum R̂ " + valueText(d.maxRhat) + ", minimum ESS " + valueText(d.minEss) + ".";
    const provenance = node("td", desc.basis || "");
    const links = node("div", undefined, "source-links");
    if (desc.source_url !== desc.release_url) addLink(links, desc.source_url, "Publisher data source");
    addLink(links, desc.release_url, releaseLabel(desc.release_date));
    if (desc.input?.startsWith("data/inputs/")) {
      const saved = node("a", "Saved model input (CSV)");
      saved.href = desc.input;
      saved.download = "";
      links.append(saved);
    }
    provenance.append(links);
    row.append(name, node("td", monthName(monthIndex(desc.through))), provenance, node("td", diagnostic));
    return row;
  }));
}

// %% Chart data and monthly readout
function series(id, values, label, color, extra = {}) {
  // Each fit contains a complete monthly window, so calendar dates align by offset.
  return {start: monthIndex(factors(id).dates[0]), values, label, color, ...extra};
}
function getValue(s, month) {
  return s.values[month - s.start];
}
function chartWindow(active, range) {
  if (!active.length) return null;
  // Verified factor histories have one estimate per month after initialization.
  const common = range === "common";
  const histories = (common ? ids() : active).map(id => factors(id).dates);
  const starts = histories.map(dates => monthIndex(dates[0]));
  const ends = histories.map(dates => monthIndex(dates.at(-1)));
  let start = common ? Math.max(...starts) : Math.min(...starts);
  const end = common ? Math.min(...ends) : Math.max(...ends);
  if (range === "2" || range === "5") start = Math.max(start, end - Number(range) * 12 + 1);
  return start <= end ? [start, end] : null;
}

function renderPlots() {
  plots = [];
  $("plots").replaceChildren();
  const active = isFactor() ? selectedIds() : [district];
  const coverage = new Map();
  for (const id of active) {
    const {through, label} = detailsOf(id);
    if (!coverage.has(through)) coverage.set(through, []);
    coverage.get(through).push(label);
  }
  $("coverage").textContent = [...coverage].map(([through, labels]) => {
    const districtNames = labels.length === ids().length ? "All districts" : labels.join(", ");
    return districtNames + " through " + monthName(monthIndex(through)) + ".";
  }).join(" ");
  $("intervals").hidden = true;
  const period = chartWindow(active, rangeByTab[tab]);
  if (!period) {
    const message = active.length ? "The five districts have no months in common in this snapshot." :
      "Select a district to see its estimates.";
    $("plots").append(node("p", message, "empty"));
    $("period").textContent = "";
    $("chart-note").textContent = "";
    $("reading-table").replaceChildren();
    $("read-unit").textContent = "";
    $("read-month").value = "";
    $("read-month").disabled = true;
    return;
  }
  [first, last] = period;
  currentMonth = Math.max(first, Math.min(last, wantedMonth ?? last));
  $("period").textContent = monthName(first) + " – " + monthName(last);
  $("read-month").disabled = false;
  $("read-month").min = monthKey(first);
  $("read-month").max = monthKey(last);
  if (isFactor()) {
    for (const metric of ["demand", "supply"]) {
      const seriesList = active.map(id => {
        const fit = factors(id);
        const band = active.length === 1 ? {lo: fit[metric + "Lo"], hi: fit[metric + "Hi"]} : {};
        return series(id, fit[metric], detailsOf(id).label, colors[id], band);
      });
      addPlot(metric === "demand" ? "Demand factor" : "Supply factor", factorUnit, seriesList);
    }
    const factorNote = active.length === 1 ?
      "Line shows the posterior mean. Shading shows the pointwise 90% credible band." :
      "Lines show posterior means. Select one district to see its 90% credible band.";
    $("chart-note").textContent = (rangeByTab.factors === "common" ?
      "All five districts have estimates throughout this period. " : "") + factorNote;
    $("read-unit").textContent = factorUnit;
  } else {
    const c = componentData()[question];
    const total = c.demand.map((d, i) => d + c.supply[i]);
    const seriesList = [
      series(district, c.demand, "Demand", componentColors[0], {bar: true}),
      series(district, c.supply, "Supply", componentColors[1], {bar: true}),
      series(district, total, "Two-factor sum", componentColors[2]),
    ];
    const richmondPrice = district === "ric_mfg" && ["paid","received"].includes(question);
    const unit = richmondPrice ? "Percentage points of price change" : "Diffusion index points";
    addPlot(questionName(district, question) + " · " + detailsOf(district).label, unit, seriesList, true);
    $("chart-note").textContent = "Bars show the posterior mean contributions of demand and supply. Positive contributions stack above zero and negative contributions below. The black line shows their sum." +
      (richmondPrice ? " Richmond currently asks about price changes over the previous twelve months. Early reports described an annualized rate. The date of the transition is undocumented." : "");
    $("read-unit").textContent = unit;
  }
  const bounds = findBounds(plots);
  plots.forEach(plot => { plot.bounds = bounds; });
  refreshMonth(currentMonth);
}

function addPlot(title, unit, lines, contribution = false) {
  const figure = node("figure", undefined, "plot" + (contribution ? " contribution" : ""));
  const caption = node("figcaption");
  const head = node("div", undefined, "chart-head");
  head.append(node("h3", title), node("span", unit, "unit"));
  caption.append(head);
  if (contribution) {
    const key = node("div", undefined, "chart-legend");
    for (const s of lines) {
      const entry = node("span");
      entry.append(swatch(s.color, s.bar), document.createTextNode(s.label));
      key.append(entry);
    }
    caption.append(key);
  }
  const canvas = node("canvas", undefined, "graph");
  canvas.setAttribute("role", "img");
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", title + (contribution ? ". Stacked monthly demand and supply contributions with their sum." : ".") +
    " Use left and right arrow keys to read estimates in the monthly readings table.");
  const tip = node("div", undefined, "tooltip");
  tip.hidden = true;
  tip.setAttribute("aria-hidden", "true");
  figure.append(caption, canvas, tip);
  $("plots").append(figure);
  const plot = {figure, canvas, tip, lines, contribution};
  plots.push(plot);
  canvas.addEventListener("pointermove", event => hover(plot, event));
  canvas.addEventListener("pointerdown", event => hover(plot, event));
  canvas.addEventListener("pointerleave", () => { tip.hidden = true; });
  canvas.addEventListener("keydown", event => {
    const step = {ArrowLeft: -1, ArrowRight: 1, Home: first - currentMonth, End: last - currentMonth}[event.key];
    if (step !== undefined) {
      event.preventDefault();
      selectMonth(Math.min(last, Math.max(first, currentMonth + step)));
      $("keyboard-readout").textContent = monthName(currentMonth) + ". " + lines.map(s =>
        s.label + " " + valueText(getValue(s, currentMonth))).join(", ") + ".";
    }
  });
}
function findBounds(plotList) {
  let min = 0, max = 0;
  for (const {lines} of plotList) {
    for (const s of lines) {
      for (let m = Math.max(first, s.start); m <= Math.min(last, s.start + s.values.length - 1); m++) {
        const i = m - s.start;
        min = Math.min(min, s.lo ? s.lo[i] : s.values[i], s.values[i]);
        max = Math.max(max, s.hi ? s.hi[i] : s.values[i], s.values[i]);
      }
    }
  }
  const rough = Math.max(0.02, (max - min) / 4);
  const exp = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find(n => n >= rough / exp) * exp;
  return {low: Math.min(-step, Math.floor(min / step) * step), high: Math.max(step, Math.ceil(max / step) * step), step};
}

function refreshMonth(month) {
  currentMonth = month;
  $("read-month").value = monthKey(month);
  const table = node("table");
  const header = table.createTHead().insertRow();
  const names = isFactor() ? ["District", "Demand", "Supply"] : ["Component", "Contribution"];
  for (const name of names) {
    const th = node("th", name);
    th.scope = "col";
    header.append(th);
  }
  const body = table.createTBody();
  plots[0].lines.forEach((s, i) => {
    const row = body.insertRow();
    const label = node("th");
    label.scope = "row";
    label.append(swatch(s.color, s.bar), document.createTextNode(s.label));
    row.append(label, node("td", valueText(getValue(s, month))));
    if (isFactor()) row.append(node("td", valueText(getValue(plots[1].lines[i], month))));
  });
  $("reading-table").replaceChildren(table);
  const single = isFactor() && plots[0].lines.length === 1;
  $("intervals").hidden = !single;
  if (single) {
    const fit = factors(selectedIds()[0]);
    const i = month - monthIndex(fit.dates[0]);
    $("intervals").textContent = "90% bands · Demand " + valueText(fit.demandLo[i]) + " to " +
      valueText(fit.demandHi[i]) + ", supply " + valueText(fit.supplyLo[i]) + " to " + valueText(fit.supplyHi[i]) + ".";
  }
  plots.forEach(draw);
}
function selectMonth(month) {
  wantedMonth = month;
  if (month !== currentMonth) refreshMonth(month);
}

function hover(plot, event) {
  const rect = plot.canvas.getBoundingClientRect();
  const localX = event.clientX - rect.left;
  const month = Math.max(first, Math.min(last, first + Math.round((localX - plot.firstX) / plot.spacing)));
  selectMonth(month);
  const tip = plot.tip;
  tip.replaceChildren(node("strong", monthName(month)));
  for (const s of plot.lines) {
    const line = node("div");
    line.append(swatch(s.color, s.bar), document.createTextNode(s.label), node("b", valueText(getValue(s, month))));
    tip.append(line);
  }
  tip.hidden = false;
  let x = localX + 10;
  if (x + tip.offsetWidth > rect.width) x = localX - 10 - tip.offsetWidth;
  tip.style.left = Math.max(0, x) + "px";
  tip.style.top = Math.max(0, plot.canvas.offsetTop + 4) + "px";
}

// %% Canvas charts. The selected month and values are also available in the table.
function draw(plot) {
  const {canvas, lines, bounds} = plot;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height || !bounds) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const left = 39, right = 12, top = 14, bottom = height - 25;
  // Center each monthly bar in its own slot, including the first and last.
  plot.spacing = (width - left - right) / Math.max(1, last - first + (plot.contribution ? 1 : 0));
  plot.firstX = left + (plot.contribution ? plot.spacing / 2 : 0);
  const x = m => plot.firstX + (m - first) * plot.spacing;
  const y = v => bottom - (bottom - top) * (v - bounds.low) / (bounds.high - bounds.low);
  ctx.font = '12px "Helvetica Neue", Arial, sans-serif';
  ctx.textBaseline = "middle"; ctx.textAlign = "right";
  for (let v = bounds.low; v <= bounds.high + bounds.step / 10; v += bounds.step) {
    const zero = Math.abs(v) < bounds.step / 100;
    ctx.strokeStyle = zero ? "#9aafb3" : "#e0e7e8";
    ctx.lineWidth = zero ? 1.3 : 1;
    ctx.beginPath(); ctx.moveTo(left, y(v)); ctx.lineTo(width - right, y(v)); ctx.stroke();
    ctx.fillStyle = "#4b6068";
    ctx.fillText(String(Number(v.toFixed(3))).replace("-", "−"), left - 7, y(v));
  }
  const numTicks = Math.min(last - first + 1, width < 420 ? 3 : 5);
  for (let t = 0; t < numTicks; t++) {
    const month = first + Math.round((last - first) * t / Math.max(1, numTicks - 1));
    const label = (last - first > 12 * 9) ? String(Math.floor(month / 12)) : monthName(month);
    ctx.textAlign = t === 0 ? "left" : t === numTicks - 1 ? "right" : "center";
    ctx.fillText(label, x(month), bottom + 16);
  }
  ctx.save(); ctx.beginPath(); ctx.rect(left - 3, top - 3, width - left - right + 6, bottom - top + 6); ctx.clip();
  let traces = lines;
  if (plot.contribution) {
    const bars = lines.filter(s => s.bar);
    traces = lines.filter(s => !s.bar);
    const gap = plot.spacing >= 3 ? Math.min(1, plot.spacing * .15) : 0;
    const barWidth = plot.spacing - gap;
    for (let m = first; m <= last; m++) {
      let positive = 0, negative = 0;
      for (const s of bars) {
        const value = getValue(s, m);
        const base = value >= 0 ? positive : negative;
        const end = base + value;
        if (value >= 0) positive = end; else negative = end;
        ctx.fillStyle = s.color;
        ctx.fillRect(x(m) - barWidth / 2, y(Math.max(base, end)), barWidth, Math.abs(y(end) - y(base)));
      }
    }
    ctx.beginPath(); ctx.moveTo(left, y(0)); ctx.lineTo(width - right, y(0));
    ctx.strokeStyle = "#464646"; ctx.lineWidth = .8; ctx.stroke();
  }
  for (const s of traces) {
    const start = Math.max(first, s.start);
    const end = Math.min(last, s.start + s.values.length - 1);
    if (end < start) continue;
    if (s.lo && s.hi) {
      ctx.beginPath();
      for (let m = start; m <= end; m++) {
        const py = y(s.hi[m - s.start]);
        if (m === start) ctx.moveTo(x(m), py); else ctx.lineTo(x(m), py);
      }
      for (let m = end; m >= start; m--) ctx.lineTo(x(m), y(s.lo[m - s.start]));
      ctx.closePath(); ctx.globalAlpha = .17; ctx.fillStyle = s.color; ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    for (let m = start; m <= end; m++) {
      const py = y(getValue(s, m));
      if (m === start) ctx.moveTo(x(m), py); else ctx.lineTo(x(m), py);
    }
    ctx.strokeStyle = s.color; ctx.lineWidth = 1.85;
    ctx.lineJoin = "round"; ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(x(currentMonth), top); ctx.lineTo(x(currentMonth), bottom);
  ctx.strokeStyle = "#75898d"; ctx.lineWidth = 1; ctx.setLineDash([2,4]); ctx.stroke(); ctx.setLineDash([]);
  for (const s of traces) {
    const value = getValue(s, currentMonth);
    if (!Number.isFinite(value)) continue;
    ctx.beginPath(); ctx.arc(x(currentMonth), y(value), 2.8, 0, 2 * Math.PI);
    ctx.fillStyle = s.color; ctx.fill(); ctx.strokeStyle = "white"; ctx.lineWidth = .8; ctx.stroke();
  }
  ctx.restore();
}

// %% Start from the most recent snapshot. Navigation also works from file://.
if (!catalog?.snapshots?.length) {
  showStatus("No snapshot is available. Build the dashboard data using the update workflow.");
} else {
  const snapshots = catalog.snapshots;
  $("snapshot").replaceChildren(...[...snapshots].reverse().map(s => option(s.id, s.label)));
  $("snapshot").disabled = false;
  $("snapshot").addEventListener("change", e => setSnapshot(snapshots.find(s => s.id === e.target.value)));
  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => chooseTab(button.dataset.tab));
    button.addEventListener("keydown", event => {
      const tabs = [...document.querySelectorAll("[data-tab]")];
      const index = tabs.indexOf(button);
      const next = {ArrowLeft: 1-index, ArrowRight: 1-index, Home: 0, End: 1}[event.key];
      if (next !== undefined) {
        event.preventDefault();
        chooseTab(tabs[next].dataset.tab);
        tabs[next].focus();
      }
    });
  });
  $("district").addEventListener("change", event => {district = event.target.value; updateAll();});
  $("question").addEventListener("change", event => {question = event.target.value; renderPlots();});
  document.querySelectorAll("[data-range]").forEach(button => button.addEventListener("click", () => {
    rangeByTab[tab] = button.dataset.range;
    updateRangeButtons();
    renderPlots();
  }));
  $("read-month").addEventListener("change", event => {
    const value = event.target.value;
    if (/^\d{4}-\d{2}$/.test(value)) selectMonth(Math.min(last, Math.max(first, monthIndex(value))));
    event.target.value = monthKey(currentMonth);
  });
  window.addEventListener("resize", () => { for (const plot of plots) {plot.tip.hidden = true; draw(plot);} });
  const latest = snapshots.at(-1);
  selected = new Set(Object.keys(latest.districts));
  setSnapshot(latest);
}
