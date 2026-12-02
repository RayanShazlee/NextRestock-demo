// Dependency-free charts for the touch counter and the Mac component.
// Values are rupees, percentage points, elapsed time or the explicit stock unit.
const escapeMap = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => escapeMap[char]);
const finite = value => typeof value === "number" && Number.isFinite(value) ? value || 0 : null;
// These charts also run inside a standalone Mac component without the browser shell.
export function chartLocale(code = "en") {
  if (!code || code === "en" || code === "hi") return "en-IN";
  if (code === "pa") return "pa-Guru-IN";
  if (code === "fr") return "fr-FR";
  if (code === "es") return "es-ES";
  if (code.includes("-")) return code;
  return code + "-IN";
}
const formatters = new Map();
function forLanguage(lang) {
  const code = chartLocale(lang);
  if (!formatters.has(code)) {
    const money = (digits) => new Intl.NumberFormat(code, {
      style: "currency", currency: "INR", minimumFractionDigits: digits, maximumFractionDigits: digits,
    });
    const dateCode = code === "en-IN" ? "en-GB" : code;
    const date = (options) => new Intl.DateTimeFormat(dateCode, {day:"numeric", month:"short", timeZone:"UTC", ...options});
    formatters.set(code, {
      number:new Intl.NumberFormat(code, {maximumFractionDigits:3}),
      compact:new Intl.NumberFormat(code, {notation:"compact",maximumFractionDigits:1}),
      exactMoney:money(2), wholeMoney:money(0),
      shortDate:date({}), fullDate:date({weekday:"short",year:"numeric"}),
    });
  }
  return formatters.get(code);
}
const X = 1000, Y = 240;
const round = n => +n.toFixed(5);
const bound = (n, min, max) => Math.max(min, Math.min(max, n));

function formatted(value, format, unit = "", axis = false, lang = "en", t = (v) => v) {
  if (finite(value) === null) return t("No data");
  const {number, compact: shortNumber, wholeMoney, exactMoney} = forLanguage(lang);
  if (axis && Math.abs(value) >= 1000) {
    return (format === "money" ? "₹" : "") + shortNumber.format(value) + (format === "percent" ? "%" : "");
  }
  if (format === "money") return Number.isInteger(value) ? wholeMoney.format(value) : exactMoney.format(value);
  const suffix = format === "percent" ? "%" : format === "minutes" ? " min" : format === "hours" ? " hr" :
    (!axis && unit ? " " + t(unit) : "");
  return number.format(value) + suffix;
}
function dateText(date, compact = false, lang="en") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return String(date || "");
  const when = new Date(date + "T00:00:00Z");
  if (Number.isNaN(when.getTime())) return String(date);
  return (compact ? forLanguage(lang).shortDate : forLanguage(lang).fullDate).format(when);
}

function scale(values, format) {
  const numbers = values.filter(v => v !== null);
  const low = Math.min(0, ...numbers);
  const high = Math.max(0, ...numbers);
  const span = high - low || 1;
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const multiple = [1, 2, 2.5, 5, 10].find(n => n * power >= raw) || 10;
  const minimum = format === "count" ? 1 : format === "money" || format === "percent" ? .01 : .001;
  const step = Math.max(minimum, multiple * power);
  const from = Math.floor(low / step + 1e-10);
  const to = Math.max(from + 1, Math.ceil((high || (low === 0 ? 1 : 0)) / step - 1e-10));
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => +(step * (from + i)).toPrecision(12));
  return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
}

/** Compact daily observations for a metric tile. Missing dates stay disconnected. */
export function sparkline({ series = [] } = {}) {
  const values = series.map(point => finite(typeof point === "number" ? point : point?.value));
  const records = values.filter(v => v !== null);
  if (!records.length) return "";
  const min = Math.min(0, ...records);
  const max = Math.max(0, ...records);
  const span = max - min || 1;
  const y = value => round(19 - 16 * (value - min) / span);
  const x = i => values.length === 1 ? 35 : round(2 + 66 * i / (values.length - 1));
  const paths = [];
  const dots = [];
  let line = [];
  const end = () => {
    if (line.length === 1) {
      const [cx, cy] = line[0];
      dots.push('<circle cx="' + cx + '" cy="' + cy + '" r="1.7" fill="currentColor"/>');
    } else if (line.length) {
      const d = line.map(([px,py], i) => (i ? "L" : "M") + px + "," + py).join(" ");
      paths.push('<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>');
    }
    line = [];
  };
  values.forEach((value,i) => { if (value === null) end(); else line.push([x(i), y(value)]); });
  end();
  const baseline = min < 0 && max > 0
    ? '<line x1="2" x2="68" y1="' + y(0) + '" y2="' + y(0) + '" stroke="currentColor" opacity=".45" stroke-dasharray="2 3"/>'
    : "";
  return '<svg class="tr-sparkline tc-sparkline" aria-hidden="true" focusable="false" viewBox="0 0 70 22" preserveAspectRatio="none">' +
    baseline + paths.join("") + dots.join("") + '</svg>';
}

function pathSegments(points, zero) {
  const paths = [];
  let run = [];
  const flush = () => {
    if (run.length > 1) {
      const line = run.map((p, i) => (i === 0 ? "M" : "L") + round(p.x) + "," + round(p.y)).join(" ");
      const area = line + " L" + round(run.at(-1).x) + "," + zero + " L" + round(run[0].x) + "," + zero + " Z";
      paths.push({ line, area, negative: run.some(p => p.value < 0) });
    }
    run = [];
  };
  for (const point of points) {
    if (point.value === null) { flush(); continue; }
    const prev = run.at(-1);
    if (prev && prev.value * point.value < 0) {
      const t = Math.abs(prev.value) / (Math.abs(prev.value) + Math.abs(point.value));
      const cross = { x: prev.x + t * (point.x - prev.x), y: zero, value: 0 };
      run.push(cross); flush(); run.push(cross);
    } else if (prev && prev.value === 0 && run.length > 1) {
      const earlier = run[run.length - 2];
      if (earlier.value * point.value < 0 || (earlier.value < 0 && point.value === 0)) {
        flush(); run.push(prev);
      }
    }
    run.push(point);
  }
  flush();
  return paths;
}
function dateIndices(count) {
  const ticks = Math.min(count, 5);
  return [...new Set(Array.from({ length: ticks }, (_, i) => Math.round(i * (count - 1) / Math.max(ticks - 1, 1))))];
}
function arrow(right) {
  return '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="' +
    (right ? 'm7 4 6 6-6 6' : 'm13 4-6 6 6 6') + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
let chartSerial = 0;
export function lineChart({ lang="en", t=(source)=>source, title = "Daily trend", series = [], format = "money", unit = "", active, empty, id, visibleValues = false, valueLabel, detailTitle = "Activity" } = {}) {
  const instance = "tc-line-" + (++chartSerial);
  const points = series.map((point, index) => ({ date: String(point.date ?? ""), label: String(point.label || dateText(point.date,false,lang)),
    value: finite(point.value), detail: String(point.detail ?? ""), x: series.length === 1 ? X / 2 : X * index / Math.max(1, series.length - 1) }));
  if (!points.length) return '<section class="tc-chart tc-line" aria-label="' + esc(title) + '"><h3>' + esc(title) +
    '</h3><p class="tc-empty">' + esc(empty || t("No dates are available for this period.")) + '</p></section>';
  const { min, max, ticks } = scale(points.map(p => p.value), format);
  const y = value => round((max - value) * Y / (max - min));
  const zero = y(0);
  for (const p of points) p.y = p.value === null ? null : y(p.value);
  const paths = pathSegments(points, zero);
  const initial = Number.isInteger(active) ? bound(active, 0, points.length - 1) : points.length - 1;
  const present = valueLabel || (value => formatted(value, format, unit, false, lang, t));
  const p = points[initial], current = present(p.value);
  const tickLines = ticks.map(value => '<line class="tc-gridline' + (value === 0 ? ' tc-zero-line' : '') +
    '" x1="0" x2="' + X + '" y1="' + y(value) + '" y2="' + y(value) + '" vector-effect="non-scaling-stroke"/>').join("");
  const widestTick = ticks.map(v => formatted(v, format, unit, true, lang, t)).reduce((a, b) => a.length >= b.length ? a : b, "");
  const labels = ticks.map(value => '<span style="top:' + round(y(value) / Y * 100) + '%">' +
    esc(formatted(value, format, unit, true, lang, t)) + '</span>').join("");
  const svgAreas = paths.map(path => '<path class="tc-area' + (path.negative ? ' tc-negative' : '') +
    '" d="' + path.area + '"/>').join("");
  const svgLines = paths.map(path => '<path class="tc-series' + (path.negative ? ' tc-negative' : '') +
    '" d="' + path.line + '" vector-effect="non-scaling-stroke"/>').join("");
  const markers = points.map((point, i) => {
    if (point.value === null || (points.length > 10 && (points[i-1]?.value != null || points[i+1]?.value != null))) return "";
    return '<i class="tc-sample' + (point.value < 0 ? ' tc-negative' : '') + '" style="left:' +
      round(point.x / X * 100) + '%;top:' + round(point.y / Y * 100) + '%"></i>';
  }).join("");
  const ix = dateIndices(points.length);
  const xLabels = ix.map((index, n) => {
    const tick = points[index];
    const side = points.length === 1 ? "mid" : n === 0 ? "first" : n === ix.length - 1 ? "last" : "mid";
    const optional = ix.length > 3 && n > 0 && n < ix.length - 1 && n !== Math.floor(ix.length / 2);
    return '<span dir="auto" class="tc-x-' + side + (optional ? " tc-x-extra" : "") + '" style="left:' + round(tick.x / X * 100) +
      '%">' + esc(dateText(tick.date, true,lang) || tick.label) + '</span>';
  }).join("");
  const rows = points.map((point, i) => {
    const text = present(point.value);
    const label = visibleValues ? '<time datetime="' + esc(point.date) + '">' + esc(point.label) + '</time>' : esc(point.label);
    const currentDate = i === initial ? ' aria-current="date"' : '';
    return '<tr data-trend-point="' + i + '" data-date="' + esc(point.date) + '" data-value="' + (point.value ?? "") +
      '" data-x="' + round(point.x / X * 100) + '" data-y="' + (point.y === null ? "" : round(point.y / Y * 100)) +
      '"' + currentDate + '><th scope="row">' + label + '</th><td>' + esc(text) + '</td><td>' + esc(point.detail) + '</td></tr>';
  }).join("");
  const showDetails = points.some(point => point.detail);
  return '<section class="tc-chart tc-line" data-trend-chart="' + esc(id || instance) + '" aria-labelledby="' + instance +
    '-title"><header class="tc-chart-head"><h3 id="' + instance + '-title">' + esc(title) + '</h3>' +
    '<div class="tc-reading" data-trend-reading role="status" aria-live="polite" aria-atomic="true">' +
    '<span data-read-date dir="auto">' + esc(p.label) + '</span><strong data-read-value dir="auto">' + esc(current) + '</strong>' +
    '<small dir="auto" data-read-detail' + (p.detail ? '' : ' hidden') + '>' + esc(p.detail) + '</small></div></header>' +
    (visibleValues ? '<div class="tc-chart-inspector">' : '') +
    '<div class="tc-graph-box" dir="ltr"><div class="tc-y-axis" aria-hidden="true"><i class="tc-axis-measure">' + esc(widestTick) + '</i>' + labels + '</div>' +
    '<div class="tc-plot-column"><div class="tc-plot" aria-hidden="true">' +
    '<svg viewBox="0 0 ' + X + ' ' + Y + '" preserveAspectRatio="none" data-trend-plot>' +
    tickLines + svgAreas + svgLines + '</svg>' + markers +
    '<i class="tc-crosshair" data-selected-line style="left:' + round(p.x / X * 100) + '%"></i>' +
    '<i class="tc-marker' + (p.value < 0 ? ' tc-negative' : '') + '" data-selected-dot style="left:' +
    round(p.x / X * 100) + '%;top:' + (p.y === null ? 0 : round(p.y / Y * 100)) + '%"' + (p.y === null ? ' hidden' : '') +
    '></i></div><div class="tc-x-axis" aria-hidden="true">' + xLabels + '</div></div></div>' +
    `<div class="tc-controls" dir="ltr"${visibleValues && points.length === 1 ? ' hidden' : ''}><button type="button" data-trend-prev aria-label="${t("Previous date")}"` + (initial === 0 ? ' disabled' : '') +
    '>' + arrow(false) + `</button><label><span dir="auto">${esc(t("Select date"))}</span><input type="range" dir="ltr" data-trend-inspector min="0" max="` +
    (points.length - 1) + '" step="1" value="' + initial + '" aria-valuetext="' + esc(p.label + ", " + current) + '"' +
    (points.length === 1 ? ' disabled' : '') + `></label><button type="button" data-trend-next aria-label="${t("Next date")}"` +
    (initial === points.length - 1 ? ' disabled' : '') + '>' + arrow(true) + '</button></div>' +
    (visibleValues ? '</div><div class="tc-data tc-visible-values">' : `<details class="tc-data"><summary>${t("View daily values")}</summary>`) +
    '<div class="tc-table-wrap"><table' +
    (showDetails ? '' : ' class="tc-no-detail"') + '><caption>' + esc(title) + `</caption><thead><tr><th scope="col">${t("Date")}</th>` +
    `<th scope="col">${t("Value")}</th><th scope="col">${esc(t(detailTitle))}</th></tr></thead><tbody>` + rows + '</tbody></table></div>' + (visibleValues ? '</div>' : '</details>') + '</section>';
}

const boundCharts = new WeakMap();
export function bindLineChart(container, { onSelect } = {}) {
  if (!container) return;
  const charts = container.matches?.(".tc-line") ? [container] : [...container.querySelectorAll(".tc-line")];
  for (const chart of charts) {
    const slider = chart.querySelector("[data-trend-inspector]");
    if (!slider) continue;
    if (boundCharts.has(chart)) { boundCharts.get(chart).onSelect = onSelect; continue; }
    const state = { onSelect };
    boundCharts.set(chart, state);
    const points = [...chart.querySelectorAll("[data-trend-point]")];
    const one = key => chart.querySelector(key);
    const plot = one("[data-trend-plot]"), line = one("[data-selected-line]"), dot = one("[data-selected-dot]");
    const prev = one("[data-trend-prev]"), next = one("[data-trend-next]");
    const date = one("[data-read-date]"), value = one("[data-read-value]"), detail = one("[data-read-detail]");
    let selected = Number(slider.value);
    function select(index) {
      index = bound(Math.round(index), 0, points.length - 1);
      if (selected === index) return;
      points[selected].removeAttribute("aria-current");
      selected = index;
      const row = points[index], { x, y } = row.dataset;
      row.setAttribute("aria-current", "date");
      const num = row.dataset.value === "" ? null : Number(row.dataset.value);
      date.textContent = row.cells[0].textContent;
      value.textContent = row.cells[1].textContent;
      detail.textContent = row.cells[2].textContent;
      detail.hidden = !detail.textContent;
      line.style.left = x + "%"; dot.style.left = x + "%"; dot.hidden = y === "";
      if (y !== "") dot.style.top = y + "%";
      dot.classList.toggle("tc-negative", num !== null && num < 0);
      slider.value = String(index);
      slider.setAttribute("aria-valuetext", date.textContent + ", " + value.textContent);
      prev.disabled = index === 0; next.disabled = index === points.length - 1;
      state.onSelect?.({ index, date: row.dataset.date, value: num, label: date.textContent, detail: detail.textContent });
    }
    const inspect = event => {
      const rect = plot.getBoundingClientRect();
      if (rect.width) select((event.clientX - rect.left) / rect.width * (points.length - 1));
    };
    plot.addEventListener("pointermove", e => { if (e.pointerType === "mouse") inspect(e); });
    plot.addEventListener("click", inspect);
    slider.addEventListener("input", () => select(Number(slider.value)));
    prev.addEventListener("click", () => select(selected - 1));
    next.addEventListener("click", () => select(selected + 1));
  }
}

function domain(values, format) {
  const finiteValues = values.filter(v => v !== null);
  const min = Math.min(0, ...finiteValues);
  const top = Math.max(0, ...finiteValues);
  const max = format === "percent" && min >= 0 && top <= 100 ? 100 : top;
  return { min, max: max === min ? max + 1 : max };
}
function bar(value, bounds, tone) {
  const zero = (0 - bounds.min) / (bounds.max - bounds.min) * 100;
  const position = value === null ? zero : (value - bounds.min) / (bounds.max - bounds.min) * 100;
  const width = Math.abs(position - zero), left = Math.min(zero, position);
  return '<span class="tc-track" dir="ltr" aria-hidden="true"><i class="tc-track-zero" style="left:' + round(zero) + '%"></i>' +
    (value === null || value === 0 ? '' : '<i class="tc-fill ' + tone + (value < 0 ? ' tc-loss' : '') + '" style="left:' +
      round(left) + '%;width:' + round(width) + '%"></i>') + '</span>';
}
export function rankedBars({ lang="en", t=(source)=>source, title = "Products by sales", rows = [], format = "money", unit = "", empty } = {}) {
  const heading = "tc-ranking-" + (++chartSerial);
  const sorted = rows.map((r, index) => ({ ...r, value: finite(r.value), index })).sort((a,b) =>
    (a.value === null) - (b.value === null) || (b.value ?? 0) - (a.value ?? 0) || a.index - b.index);
  const bounds = domain(sorted.map(r => r.value), format);
  let rank;
  const body = sorted.map((r,i) => {
    if (i === 0 || r.value !== sorted[i - 1].value) rank = i + 1;
    const start = r.id == null ? '<div class="tc-rank-item">' : '<button type="button" class="tc-rank-item" data-trend-pid="' +
      esc(r.id) + '">';
    return '<li>' + start + '<span class="tc-rank-number">' + (r.value === null ? '—' : forLanguage(lang).number.format(rank)) + '</span>' +
      '<span class="tc-rank-main"><span class="tc-rank-heading"><strong dir="auto">' + esc(r.label) + '</strong><b dir="auto">' +
      esc(formatted(r.value, format, unit, false, lang, t)) + '</b></span>' + bar(r.value, bounds, "tc-current") +
      (Array.isArray(r.detailParts) ? '<small>' + r.detailParts.map(part => '<bdi>' + esc(part) + '</bdi>').join(' · ') + '</small>' :
       r.detail ? '<small dir="auto">' + esc(r.detail) + '</small>' : '') + '</span>' +
      (r.id == null ? '</div>' : '</button>') + '</li>';
  }).join("");
  return '<section class="tc-chart tc-ranking" aria-labelledby="' + heading + '"><h3 id="' + heading + '">' + esc(title) + '</h3>' +
    (body ? '<ol>' + body + '</ol>' : '<p class="tc-empty">' + esc(empty || t("No product sales recorded in this period.")) + '</p>') + '</section>';
}

export function pairedBars({ lang="en", t=(source)=>source, title = "Period comparison", beforeLabel = "Before", duringLabel = "During", rows = [], empty } = {}) {
  const heading = "tc-pair-" + (++chartSerial);
  const body = rows.map(row => {
    const values = [finite(row.before), finite(row.during)], format = row.format || "units";
    const bounds = domain(values, format), labels = [beforeLabel, duringLabel];
    const direction = ["up", "down", "flat"].includes(row.direction) ? " tc-" + row.direction : "";
    const pair = values.map((v, i) => '<div class="tc-pair-value"><span class="tc-period-label">' + esc(labels[i]) +
      '</span><b dir="auto">' + esc(formatted(v, format, row.unit, false, lang, t)) + '</b>' +
      bar(v, bounds, i ? "tc-current" : "tc-earlier") + '</div>').join("");
    return '<article class="tc-pair-row" data-trend-pair><header><h4 dir="auto">' + esc(row.label) + '</h4>' +
      (row.delta != null && row.delta !== "" ? '<span class="tc-delta' + direction + '">' + esc(row.delta) + '</span>' : '') +
      '</header>' + pair + (row.detail ? '<p class="tc-pair-detail" dir="auto">' + esc(row.detail) + '</p>' : '') + '</article>';
  }).join("");
  return '<section class="tc-chart tc-paired" aria-labelledby="' + heading + '"><h3 id="' + heading + '">' + esc(title) + '</h3>' +
    (body ? '<div class="tc-pairs">' + body + '</div>' : '<p class="tc-empty">' + esc(empty || t("No comparable periods are available.")) + '</p>') + '</section>';
}
