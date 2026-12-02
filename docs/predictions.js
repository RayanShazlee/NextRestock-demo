import { icon } from "./icons.js";
import { localeTag } from "./i18n.js";
import { copy, stockUnit, words } from "./operations-i18n.js";
import { lineChart, bindLineChart } from "./trend-charts.js";

const productStyle = {
  MILK: { photo: "feed-dairy.jpg", pattern: "Steady sales" },
  BISCUIT: { photo: "feed-snacks.jpg", pattern: "Busier weekends" },
  RICE: { photo: "feed-pantry.jpg", pattern: "Sold by weight" },
  MANGO: { photo: "feed-fruit.jpg", pattern: "Recently introduced" },
};
const horizons = [[1, "One day"], [3, "Three days"], [7, "Seven days"]];

export function predictionEntry(c) {
  return `<button type="button" class="fc-emphasis" data-test-predictions data-sales-forecast>${copy(c, "Predictions")}</button>`;
}
export function bindPredictionEntry(c) {
  const entry = c.$("[data-test-predictions]");
  if (entry) entry.onclick = () => c.nav("predictions");
}

function dateFormat(c) {
  return new Intl.DateTimeFormat(localeTag(c.lang), {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}
function dateLabel(format, iso) {
  return format.format(new Date(iso + "T12:00:00Z"));
}
function measure(c, quantity, unit) {
  return c.qty(quantity) + " " + stockUnit(c, unit, quantity);
}
function option(c, value, label, selected) {
  return `<option value="${c.html(value)}"${selected ? " selected" : ""}>${c.html(label)}</option>`;
}

function metrics(c, report, format) {
  const {forecast, actual, product} = report;
  const amount = (value) => c.html(measure(c, value, product.unit));
  const window = report.horizon === 1
    ? copy(c, "Sales on {date}", {date: dateLabel(format, report.cutoff)})
    : copy(c, "Sales from {start} to {end}", {start: dateLabel(format, report.cutoff), end: dateLabel(format, report.last_day)});
  const max = Math.max(forecast.quantity, actual?.quantity || 0, 1);
  const bar = (value) => `<div aria-hidden="true" class="pred-track"><i style="inline-size:${100 * value / max}%"></i></div>`;
  const qty = (id, value) => `<strong id="${id}" data-quantity="${value}"><bdi>${amount(value)}</bdi></strong>`;
  const difference = actual?.difference;
  let detail = "";
  if (actual) {
    const label = difference === 0 ? "Sales matched the forecast."
      : difference > 0 ? "Sales were {quantity} above the forecast." : "Sales were {quantity} below the forecast.";
    detail = `<p class="pred-difference" id="predictionDifference" data-quantity="${difference}" role="status">
      ${icon("compare", 18)} <span>${copy(c, label, {quantity: measure(c, Math.abs(difference), product.unit)})}</span></p>`;
  }
  return `<section class="pred-comparison" aria-labelledby="predictionComparison">
    <header><h2 id="predictionComparison">${copy(c, "Forecast and actual sales")}</h2><p>${window}</p></header>
    <div class="pred-values">
      <div class="pred-value"><h3>${copy(c, "Forecast")}</h3>${qty("predictionForecast", forecast.quantity)}${bar(forecast.quantity)}</div>
      <div class="pred-value pred-result"><h3>${copy(c, "Actual sales")}</h3>
        ${actual ? qty("predictionActual", actual.quantity) + bar(actual.quantity) : `<button type="button" id="predictionReveal" class="primary">${copy(c, "Reveal actual sales")}</button>`}</div>
    </div>${detail}</section>`;
}

function evidence(c, report, format) {
  const past = report.history;
  const beforeIntro = past.filter(day => !day.available).length;
  const used = past.filter(day => day.matched).length;
  const available = past.length - beforeIntro;
  const unit = stockUnit(c, report.product.unit, 2);
  const sampleSeries = past.map(day => ({
    date: day.day,
    value: day.available ? day.units : null,
    detail: words(c, !day.available ? "Before product introduction" : day.matched ? "Used in forecast" : "Recorded sales"),
  }));
  const note = `<p>${copy(c, "The forecast uses sales from matching weekdays before {cutoff}.", {cutoff: dateLabel(format, report.cutoff)})}
      ${copy(c, "Forecast used {used} of {available} days with product history.", {used: c.qty(used), available: c.qty(available)})}</p>`;
  const cautions = [];
  if (beforeIntro) cautions.push(copy(c, "{count} earlier days had no product history. They are excluded.", {count: c.qty(beforeIntro)}));
  if (report.forecast.limited) cautions.push(copy(c, "Fewer than four matching weekdays were available for this product."));
  return `<section class="pred-history" aria-label="${copy(c, "Previous sales")}">
    ${lineChart({lang: c.lang, t: c.tr, title: words(c, "Previous sales"), series: sampleSeries, format: "units", unit})}
    <div class="pred-explanation"><h3>${copy(c, "Days used in this forecast")}</h3>${note}${cautions.length ? `<p class="pred-caution">${cautions.join(" ")}</p>` : ""}</div>
  </section>`;
}

function actualDays(c, report, format) {
  if (!report.actual) return "";
  return `<details class="pred-daily"><summary>${copy(c, "Daily sales after the cutoff")}</summary>
    <table><thead><tr><th scope="col">${copy(c, "Day")}</th><th scope="col">${copy(c, "Actual sales")}</th></tr></thead>
    <tbody>${report.actual.daily.map(d => `<tr><th scope="row">${c.html(dateLabel(format, d.day))}</th>
      <td><bdi>${c.html(measure(c, d.units, report.product.unit))}</bdi></td></tr>`).join("")}</tbody></table></details>`;
}

export async function renderPredictions(c, from, leave) {
  const choice = c.state.predictionLesson ||= {sku: "MILK", horizon: 3, reveal: false};
  let serial = 0;
  const format = dateFormat(c);
  async function load(next, focus) {
    const version = ++serial;
    const report = await c.call("practice.prediction", next);
    if (c.signal.aborted || version !== serial) return;
    Object.assign(choice, next);
    const art = productStyle[report.product.sku];
    const product = words(c, report.product.name);
    const pack = words(c, report.product.pack);
    c.root.innerHTML = `<section class="pred-page" id="predictionPractice" aria-labelledby="predictionTitle">
      <button type="button" class="pred-back" id="predictionBack"><span aria-hidden="true">‹</span> ${copy(c, from === "predictions" ? "Back to Predictions" : from === "trends" ? "Back to Trends" : "Back to Today")}</button>
      <header class="pred-heading"><div><p class="pred-kicker">${copy(c, "Sample data only")}</p><h1 id="predictionTitle">${copy(c, "Practice exercise")}</h1>
        <p>${copy(c, "See how a forecast compares with later sales in a fictional Bengaluru shop.")}</p></div></header>
      <div class="pred-layout"><div class="pred-main">
        <section class="pred-product" aria-label="${copy(c, "Sample product")}">
          <img src="./img/${art.photo}" alt=""><div class="pred-product-name"><p>${copy(c, art.pattern)}</p>
          <h2><bdi>${c.html(product)}</bdi></h2><span><bdi>${c.html(pack)}</bdi></span></div></section>
        <div class="pred-controls"><label>${copy(c, "Sample product")}<select id="predictionProduct">
          ${report.products.map(p => option(c,p.sku,words(c,p.name),p.sku === report.product.sku)).join("")}</select></label>
          <label>${copy(c, "Forecast period")}<select id="predictionHorizon">${horizons.map(([n,key]) => option(c,n,words(c,key),n === report.horizon)).join("")}</select></label></div>
        <p class="pred-cutoff">${icon("history", 16)} ${copy(c, "History through {date}", {date: dateLabel(format, report.history_end)})}</p>
        ${metrics(c,report,format)}${actualDays(c,report,format)}
      </div>${evidence(c,report,format)}</div></section>`;
    bindLineChart(c.$(".pred-history"));
    c.$("#predictionBack").onclick = leave;
    const selectProduct = c.$("#predictionProduct"), selectDays = c.$("#predictionHorizon");
    const update = (id, reveal) => {
      const selection = {sku:selectProduct.value, horizon:Number(selectDays.value), reveal};
      const request = serial + 1;
      c.root.setAttribute("aria-busy","true");
      c.root.classList.add("pred-updating");
      load(selection,id)
        .catch(err => {
          if (c.signal.aborted || request !== serial) return;
          selectProduct.value = choice.sku;
          selectDays.value = String(choice.horizon);
          c.notify(err.message || String(err), "error");
        })
        .finally(() => {
          if (!c.signal.aborted && request === serial) {
            c.root.classList.remove("pred-updating");
            c.root.removeAttribute("aria-busy");
          }
        });
    };
    selectProduct.onchange = () => update("predictionProduct", false);
    selectDays.onchange = () => update("predictionHorizon", false);
    const reveal = c.$("#predictionReveal");
    if (reveal) reveal.onclick = () => update("predictionActual", true);
    if (focus) {
      c.root.classList.remove("pred-updating");
      c.root.removeAttribute("aria-busy");
      const target = c.root.querySelector("#" + focus);
      if (focus === "predictionActual") target.setAttribute("tabindex","-1");
      target?.focus({preventScroll:true});
    }
  }
  await load({...choice});
}
