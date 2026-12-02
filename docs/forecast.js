import { predictionEntry, bindPredictionEntry } from "./predictions.js";
import { icon } from "./icons.js";
import { localeTag } from "./i18n.js";
import { copy, words, stockUnit, displayText } from "./operations-i18n.js";
import { lineChart, bindLineChart, pairedBars } from "./trend-charts.js";
import { alertArt } from "./alert-art.js";

// These names belong to the generated ledger. An owner's edited names are displayed verbatim.
const fixtureNames = {
  "NM-TOMATO":"Tomato", "NM-ONION":"Onion", "NM-BANANA":"Yelakki banana",
  "NM-RICE-SONA":"Sona masoori rice", "NM-TOOR":"Toor dal", "NM-MILK":"Toned milk",
  "NM-CURD":"Curd", "NM-TEA":"Tea leaves", "NM-GLUCOSE":"Glucose biscuits",
  "NM-DETERGENT":"Detergent powder", "NM-SHAMPOO":"Shampoo", "NM-SOAP":"Bath soap",
};
const evidenceLabels = {
  available:"In stock", sales_only:"Sales recorded", stockout:"Shelf unavailable",
  unrecorded:"No bills recorded", unknown:"Shelf availability unknown",
};
const periods = [1, 3, 7, 14];

function nameOf(c, product) {
  return c.workspace === "showcase" && fixtureNames[product.sku] === product.name
    ? words(c, product.name) : product.name;
}
function dayFormatter(c, weekday = false) {
  const fmt = new Intl.DateTimeFormat(localeTag(c.lang), {
    day:"numeric", month:"short", year:"numeric", timeZone:"UTC", ...(weekday ? {weekday:"short"} : {}),
  });
  return day => fmt.format(new Date(day + "T12:00:00Z"));
}
function amount(c, value, unit) {
  return value == null ? words(c, "No data") : c.qty(value) + " " + stockUnit(c,unit,value);
}
function caption(c, days) {
  return days === 1 ? copy(c, "Tomorrow") : copy(c, "{count} days", {count:c.qty(days)});
}

export function forecastEntry(c) {
  const demo = c.workspace === "showcase";
  return `<div class="fc-entry">
    <div class="fc-entry-copy"><span class="fc-entry-icon" aria-hidden="true">${icon("trends",23)}</span>
    <div><strong>${copy(c,"Expected sales by day")}</strong>
    <p>${copy(c,"Forecast demand starting tomorrow, using this shop’s recorded sales.")}</p></div></div>
    <div class="fc-entry-actions">${predictionEntry(c)}
    ${demo ? "" : `<button type="button" data-forecast-demo>${copy(c,"Forecast demo")}</button>`}</div></div>`;
}
export function bindForecastEntry(c) {
  bindPredictionEntry(c);
  const demo = c.$("[data-forecast-demo]");
  if (demo) demo.onclick = () => c.nav("predictions","showcase");
}

function historyActions(c) {
  return `<div class="fc-entry-actions fc-history-actions"><button type="button" data-forecast-stock>${copy(c,"Add products")}</button>
    <button type="button" data-forecast-import>${copy(c,"Import bills")}</button>
    <button type="button" data-forecast-sale>${copy(c,"New customer bill")}</button></div>`;
}
function bindHistoryActions(c) {
  const add = c.$("[data-forecast-stock]"), csv = c.$("[data-forecast-import]"), sale = c.$("[data-forecast-sale]");
  if (add) add.onclick = () => {c.state.stockAction="catalogue"; return c.nav("stock");};
  if (csv) csv.onclick = () => {c.state.billTab="billCSV"; return c.nav("billing");};
  if (sale) sale.onclick = () => {c.state.billTab="counter"; return c.nav("billing");};
}
function ledger(c, book, date) {
  if (!book) return "";
  const numbers = [
    ["Sample bills",book.bills,"forecastReceiptCount"], ["Bill lines",book.lines,"forecastLineCount"],
    ["Products",book.products,"forecastProductCount"],
  ];
  return `<section id="forecastLedger" aria-label="${copy(c,"A year of sample bills")}">
    <div class="fc-ledger-metrics">${numbers.map(([key,n,id])=>`<div><strong id="${id}" data-count="${n}">${c.html(c.qty(n))}</strong><span>${copy(c,key)}</span></div>`).join("")}</div>
    <div class="fc-ledger-footer"><small>${copy(c,"Sales history: {start} – {end}",{start:date(book.start),end:date(book.end)})}</small>
    <button type="button" data-forecast-bills>${icon("receipt",15)} ${copy(c,"View sample bills")}</button></div>
  </section>`;
}

function reportTop(c, report, item, date, weekdayDate) {
  const {forecast, tomorrow} = report;
  const dailyAverage = amount(c, tomorrow.units, item.unit);
  const shareValue = report.days === 1 && tomorrow.units === forecast.baseline;
  const heroValue = shareValue
    ? `<bdi id="forecastEstimate" data-quantity="${forecast.baseline ?? ""}">${c.html(dailyAverage)}</bdi>`
    : `<bdi>${c.html(dailyAverage)}</bdi>`;
  const totalTitle = report.days === 1 ? copy(c,"Period total") : copy(c,"Next {count} days",{count:c.qty(report.days)});
  const total = shareValue ? "" : `<div class="fc-period-total"><span>${totalTitle}</span>
    <strong id="forecastEstimate" data-quantity="${forecast.baseline ?? ""}"><bdi>${c.html(amount(c,forecast.baseline,item.unit))}</bdi></strong>
    <small>${copy(c,"Forecast for {start} – {end}",{start:date(report.plan_day),end:date(report.last_day)})}</small></div>`;
  const rounding = item.unit !== "kg" && report.daily.some(d=>Number.isFinite(d.units) && !Number.isInteger(d.units));
  return `<section class="fc-hero" aria-labelledby="fcProductName"><div class="fc-hero-copy">
    <div class="fc-hero-ident"><h2 id="fcProductName"><bdi>${c.html(nameOf(c,item))}</bdi></h2>
      <small><bdi dir="ltr">${c.html(item.sku)}</bdi> · <bdi>${c.html(item.pack_size)}</bdi></small></div>
    <div class="fc-hero-number"><p>${copy(c,"Tomorrow")} · ${copy(c,"Daily average")}</p>
      <strong id="forecastTomorrow" data-date="${tomorrow.day}" data-quantity="${tomorrow.units ?? ""}">${heroValue}</strong>
      <time datetime="${tomorrow.day}">${c.html(weekdayDate(tomorrow.day))}</time></div>
    ${total}</div><img src="${c.html(alertArt(item).src)}" alt=""></section>
    ${forecast.baseline == null ? `<p class="fc-note"><strong>${copy(c,"Not enough sales history")}</strong> ${copy(c,"Save bills and record shelf counts to build a weekday forecast.")}</p>` : ""}
    ${rounding ? `<p class="fc-note">${copy(c,"Average daily sales can be fractional. The period total rounds up to whole units.")}</p>` : ""}`;
}
function noPrediction(c, r, item, date) {
  return `<section id="predictionEmpty" class="fc-empty" aria-labelledby="fcProductName">
    <div class="fc-empty-identity"><img src="${c.html(alertArt(item).src)}" alt=""><div>
      <h2 id="fcProductName"><bdi>${c.html(nameOf(c,item))}</bdi></h2>
      <small><bdi dir="ltr">${c.html(item.sku)}</bdi> · <bdi>${c.html(item.pack_size)}</bdi></small></div></div>
    <p><strong>${copy(c,"Not enough sales history")}</strong></p>
    <p>${copy(c,"Forecast for {start} – {end}",{start:date(r.plan_day),end:date(r.last_day)})}</p>
    <p>${copy(c,"Save bills and record shelf counts to build a weekday forecast.")}</p>
    ${r.bills ? `<p>${copy(c,"{productBills} of {bills} bills included this product in the last 28 days.",{productBills:c.qty(r.product_bills),bills:c.qty(r.bills)})}</p>` : ""}
    <button type="button" class="primary" data-forecast-sale>${copy(c,"New customer bill")}</button></section>`;
}
function historyChart(c, r, weekly, date, empty) {
  if (empty && !weekly && !r.history.some(row => row.units != null)) {
    const unavailable = r.history.filter(row => row.state === "stockout");
    return unavailable.length ? `<ul>${unavailable.map(row =>
      `<li><time datetime="${row.day}">${c.html(date(row.day))}</time> · ${copy(c,"Shelf unavailable")}</li>`).join("")}</ul>` : "";
  }
  const key = weekly ? "Weekly sales · 52 weeks" : "Recorded sales · last 28 days";
  const matched = new Set(r.forecast.matched_dates);
  const series = weekly ? r.weeks.map(w => ({
    date:w.end, label:words(c,"Week ending {date}",{date:date(w.end)}), value:w.units,
    detail:words(c,"{count} bills",{count:c.qty(w.bills)}),
  })) : r.history.map(row => ({
    date:row.day, value:row.units, detail:[words(c,evidenceLabels[row.state] || "No data"),
      ...(matched.has(row.day) ? [words(c,"Used in forecast")] : [])].join(" · "),
  }));
  const label = (key, ...args) => weekly && key === "View daily values" ? words(c,"View weekly values") : c.tr(key,...args);
  return lineChart({lang:c.lang,t:label,title:words(c,key),series,format:"units",unit:stockUnit(c,r.product.unit,2)});
}
function matchingDays(c, count) {
  return count === 1 ? words(c,"1 matching day") : words(c,"{count} matching days",{count:c.qty(count)});
}
function observedRange(c, day, unit) {
  if (day.low == null || day.high == null) return words(c,"No data");
  return day.low === day.high ? amount(c,day.low,unit)
    : c.qty(day.low) + "–" + amount(c,day.high,unit);
}
function outlook(c, r, weekdayDate, predictions) {
  return lineChart({lang:c.lang,t:c.tr,title:words(c,"Expected sales by day"),series:r.daily.map(d=>({
    date:d.day, label:weekdayDate(d.day), value:d.units,
    detail:predictions ? observedRange(c,d,r.product.unit) + " · " + matchingDays(c,d.sample_count) : "",
  })), format:"units",unit:stockUnit(c,r.product.unit,2),active:0,visibleValues:true,
    valueLabel:value=>amount(c,value,r.product.unit), detailTitle:predictions ? "Observed range and matches" : "Activity"});
}
function tomorrowEvidence(c, r, weekdayDate) {
  const row = r.tomorrow, unit = r.product.unit;
  return `<section class="fc-past-range" id="predictionRange" data-min="${row.low ?? ""}" data-max="${row.high ?? ""}" data-count="${row.sample_count}">
    <div><h2>${copy(c,"Observed range")}</h2><strong><bdi>${c.html(observedRange(c,row,unit))}</bdi></strong>
    <span> · ${c.html(matchingDays(c,row.sample_count))}</span></div>
    <p>${copy(c,row.sample_count < 2 ? "At least two matching days are needed for a range." : "Lowest and highest sales on the earlier matching weekdays.")}</p>
    ${row.samples.length ? `<details id="predictionComparables"><summary>${copy(c,"Sales used for tomorrow’s prediction")}</summary>
      <ul>${row.samples.map(d=>`<li><time datetime="${d.day}">${c.html(weekdayDate(d.day))}</time>
        <bdi>${c.html(amount(c,d.units,unit))}</bdi></li>`).join("")}</ul></details>` : ""}</section>`;
}
function predictionReplay(c, r, date) {
  const replay = r.backtest, unit = r.product.unit;
  const amountText = n => c.html(amount(c,n,unit));
  const compared = replay.daily.filter(d=>d.absolute_error != null);
  const total = field => compared.reduce((sum,d)=>sum+d[field],0);
  const columns = ["Day","Predicted sales","Actual sales"];
  return `<section id="predictionReplay" class="fc-panel fc-replay" data-mae="${replay.mae ?? ""}" data-count="${replay.evaluated_days}">
    <header><h2>${copy(c,"Past prediction error")}</h2><span>${c.html(date(replay.start))} – ${c.html(date(replay.end))}</span></header>
    <div class="fc-replay-metrics"><div><h3>${copy(c,"Average absolute error")}</h3><strong><bdi>${amountText(replay.mae)}</bdi></strong></div>
    ${compared.length ? `<div><h3>${copy(c,"Predicted sales")}</h3><strong><bdi>${amountText(total("predicted"))}</bdi></strong></div>
    <div><h3>${copy(c,"Actual sales")}</h3><strong><bdi>${amountText(total("actual"))}</bdi></strong></div>` : ""}</div>
    <p>${copy(c,"Compared {count} of 28 days.",{count:c.qty(replay.evaluated_days)})}
    ${copy(c,compared.length ? "Average distance between the prediction and recorded sales on the days compared." : "No earlier days have both a prediction and recorded sales.")}</p>
    <details><summary>${copy(c,"View daily values")}</summary><table id="predictionReplayTable">
      <thead><tr>${columns.map(k=>`<th scope="col">${copy(c,k)}</th>`).join("")}</tr></thead><tbody>
      ${replay.daily.map(d=>`<tr data-date="${d.day}" data-predicted="${d.predicted ?? ""}" data-actual="${d.actual ?? ""}">
       <th scope="row"><time datetime="${d.day}">${c.html(date(d.day))}</time></th><td>${amountText(d.predicted)}</td><td>${amountText(d.actual)}</td></tr>`).join("")}
      </tbody></table></details></section>`;
}
function comparison(c, r, date) {
  const v = r.review;
  const heading = words(c,"Previous forecast check");
  return `<section id="forecastReview" class="fc-panel" data-forecast="${v.forecast ?? ""}" data-actual="${v.actual ?? ""}">
    ${pairedBars({lang:c.lang,t:c.tr,title:heading,beforeLabel:words(c,"Forecast"),duringLabel:words(c,"Actual sales"),rows:[{
      label:date(v.start)+" – "+date(v.end),before:v.forecast,during:v.actual,format:"units",unit:stockUnit(c,r.product.unit,2),
    }]})}
    <p class="fc-footnote">${copy(c,"Forecast using only records before {date}.",{date:date(v.as_of)})}
    ${copy(c,"Recorded on {observed} of {days} days.",{observed:c.qty(v.observed_days),days:c.qty(r.days)})}
    ${v.actual == null ? copy(c,"Insufficient coverage") : ""}</p></section>`;
}

export async function renderForecast(c, from) {
  const demo = c.workspace === "showcase";
  const book = demo ? await c.call("shop.showcase") : null;
  if (c.signal.aborted) return;
  const products = await c.call("stock.list");
  if (c.signal.aborted) return;
  const select = c.state.salesForecast ||= {days:7, window:demo ? 52 : 28};
  const requestedPid = c.state.pendingForecastPid;
  delete c.state.pendingForecastPid;
  const selected = products.find(p=>p.id === requestedPid) || products.find(p=>p.id === select.pid)
    || products.find(p=>p.id === book?.focus_pid) || products[0];
  const date = dayFormatter(c), weekdayDate = dayFormatter(c,true);
  const predictions = c.page === "predictions";
  const title = copy(c, predictions ? "Predictions" : demo ? "Forecast demo" : "Sales forecast");
  const back = from === "trends" ? "trends" : "today";
  c.root.innerHTML = `<section class="fc-page" id="forecastDashboard" aria-labelledby="forecastTitle">
    ${demo ? "" : `<button type="button" id="forecastBack" class="pred-back">${copy(c,back === "trends" ? "Back to Trends" : "Back to Today")}</button>`}
    <header class="fc-page-head"><div>${demo ? `<span class="fc-eyebrow">${copy(c,"Sample data only")}</span>` : ""}
    <h1 id="forecastTitle">${title}</h1></div><div class="fc-entry-actions">
    ${demo ? "" : `<button type="button" data-forecast-demo>${copy(c,"Forecast demo")}</button>`}
    ${predictions ? `<button type="button" data-practice-exercise>${icon("compare",16)} ${copy(c,"Practice exercise")}</button>` : ""}</div></header>
    ${selected ? `<div class="fc-controls"><label for="forecastProduct">${copy(c,"Product")}<select id="forecastProduct">
    ${products.map(p => `<option value="${p.id}" ${p.id === selected.id ? "selected" : ""}>${c.html([nameOf(c,p),p.pack_size,p.sku].map(s=>displayText(c,s)).join(" · "))}</option>`).join("")}</select></label>
    <fieldset><legend>${copy(c,"Forecast period")}</legend><div class="fc-strip">${periods.map(n=>`<button type="button" data-forecast-days="${n}" aria-pressed="${n === select.days}">${caption(c,n)}</button>`).join("")}</div></fieldset></div>
    <div id="forecastReport" aria-busy="true"></div>` : `<section class="fc-empty"><h2>${copy(c,"Not enough sales history")}</h2><p>${copy(c,"Save bills and record shelf counts to build a weekday forecast.")}</p>
    ${historyActions(c)}</section>`}
    ${ledger(c,book,date)}</section>`;
  const practice = c.$("[data-practice-exercise]");
  if (practice) practice.onclick = () => c.nav("prediction-practice");
  const backButton = c.$("#forecastBack");
  if (backButton) backButton.onclick = () => c.nav(back);
  const bills = c.$("[data-forecast-bills]");
  if (bills) bills.onclick = () => {c.state.billTab="history"; return c.nav("billing");};
  bindForecastEntry(c);
  if (!selected) {
    bindHistoryActions(c);
    return;
  }
  const selector = c.$("#forecastProduct"), target = c.$("#forecastReport");
  const controls = [...c.root.querySelectorAll("[data-forecast-days]")];
  let serial = 0, wantedDays = select.days;
  function paintHistory(r, empty) {
    const panel = c.$("#forecastHistory");
    const weekly = select.window === 52 && r.weeks?.length > 0;
    panel.querySelector("[data-fc-chart]").innerHTML = historyChart(c,r,weekly,date,empty);
    for (const el of panel.querySelectorAll("[data-history-window]")) {
      el.setAttribute("aria-pressed",String(Number(el.dataset.historyWindow) === (weekly ? 52 : 28)));
      el.onclick = () => {select.window = Number(el.dataset.historyWindow); paintHistory(r,empty);};
    }
    bindLineChart(panel);
  }
  async function load() {
    const request = ++serial;
    const pid = Number(selector.value), days = wantedDays;
    target.setAttribute("aria-busy","true");
    try {
      const r = await c.call(predictions ? "trends.predictions" : "trends.salesForecast",{pid,days});
      if (request !== serial || c.signal.aborted) return;
      const item = {...products.find(p=>p.id === pid), ...r.product};
      Object.assign(select,{pid,days});
      c.root.dataset.feedDay = r.as_of;
      const historyToggle = r.weeks?.length ? `<div class="fc-strip fc-history-period" role="group" aria-label="${copy(c,"Sales history")}">
      <button type="button" data-history-window="52">${copy(c,"52 weeks")}</button><button type="button" data-history-window="28">${copy(c,"28 days")}</button></div>` : "";
      const evidenceOpen = c.$("#forecastEvidence")?.open;
      const empty = predictions && r.daily.every(day => day.units == null);
      const showReplay = predictions && (!empty || r.backtest.daily.some(day => day.predicted != null || day.actual != null));
      const showReview = !empty || r.review.forecast != null || r.review.actual != null;
      const showHistory = !empty || r.history.some(day => day.units != null || day.state === "stockout") ||
        r.weeks?.some(week => week.bills > 0) || showReview;
      const upcoming = empty ? noPrediction(c,r,item,date) : `${reportTop(c,r,item,date,weekdayDate)}
        ${!demo && r.forecast.baseline == null ? historyActions(c) : ""}
        ${predictions ? tomorrowEvidence(c,r,weekdayDate) : ""}
        <section id="forecastOutlook" class="fc-panel">${outlook(c,r,weekdayDate,predictions)}</section>`;
      target.innerHTML = `${upcoming}
      ${showReplay ? predictionReplay(c,r,date) : ""}
      ${showHistory ? `<details id="forecastEvidence" class="fc-evidence"${evidenceOpen ? " open" : ""}>
      <summary>${copy(c,"Sales history and forecast check")}</summary>
      <section id="forecastHistory" class="fc-panel">
      <p class="fc-note">${copy(c,"History through {date}",{date:date(r.history.at(-1).day)})} ·
      ${copy(c,"Based on {count} matching dates.",{count:c.qty(r.forecast.matched_dates.length)})}
      ${r.forecast.limited ? ` <strong>${copy(c,"Limited history")}</strong>` : ""}</p>
      ${historyToggle}<div data-fc-chart></div>${empty ? "" : `<p class="fc-footnote">${copy(c,"{productBills} of {bills} bills included this product in the last 28 days.",{productBills:c.qty(r.product_bills),bills:c.qty(r.bills)})}</p>`}</section>
      ${showReview ? comparison(c,r,date) : ""}</details>` : ""}`;
      bindHistoryActions(c);
      if (showHistory) paintHistory(r,empty);
      bindLineChart(c.$("#forecastOutlook"));
    } catch (error) {
      if (request !== serial || c.signal.aborted) return;
      if (!target.hasChildNodes()) throw error;
      selector.value = String(select.pid);
      wantedDays = select.days;
      c.notify(error.message || String(error),"error");
    } finally {
      if (request === serial && !c.signal.aborted) {
        target.removeAttribute("aria-busy");
        for (const el of controls) el.setAttribute("aria-pressed",String(select.days === Number(el.dataset.forecastDays)));
      }
    }
  }
  selector.onchange = load;
  for (const btn of controls) btn.onclick = () => {wantedDays=Number(btn.dataset.forecastDays); return load();};
  await load();
}
