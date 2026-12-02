// Shared by the mobile counter and Mac dashboard. Only the host opens shop data.
import {
  chartLocale,
  lineChart,
  bindLineChart,
  rankedBars,
  pairedBars,
  sparkline,
} from "./trend-charts.js";

export const trendMetrics = {
  sales_paise: { en: "Net sales", hi: "Net bikri", format: "money" },
  margin_paise: { en: "Gross margin", hi: "Gross margin", format: "money" },
  waste_paise: { en: "Waste at cost", hi: "Waste ki laagat", format: "money" },
  bills: { en: "Bills", hi: "Bill", format: "count" },
};
const formats = new Map();
function forLanguage(lang) {
  const code = chartLocale(lang);
  if (!formats.has(code)) {
    const currency = (digits) =>
      new Intl.NumberFormat(code, {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
    formats.set(code, {
      whole: currency(0),
      paise: currency(2),
      number: new Intl.NumberFormat(code, { maximumFractionDigits: 3 }),
      day: new Intl.DateTimeFormat(code, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
    });
  }
  return formats.get(code);
}
export const overviewAmount = (paise, lang = "en") => {
  const formats = forLanguage(lang);
  return (paise % 100 === 0 ? formats.whole : formats.paise).format(
    paise / 100,
  );
};
export const html = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
export const dayLabel = (iso, lang = "en") =>
  forLanguage(lang).day.format(new Date(iso + "T00:00:00Z"));
const formatMetric = (key, n, lang) =>
  n == null
    ? "—"
    : key === "bills"
      ? forLanguage(lang).number.format(n)
      : overviewAmount(n, lang);
const translator =
  (lang, translate) =>
  (en, hi, params = {}) =>
    translate
      ? translate(en, params, hi)
      : String(lang === "hi" && hi ? hi : en).replace(
          /\{(\w+)\}/g,
          (key, name) => params[name] ?? key,
        );
export function overviewSeries(report, key, lang = "en", translate) {
  const t = translator(lang, translate);
  if (!Object.hasOwn(trendMetrics, key)) throw Error("Choose a Trends metric.");
  return report.current.daily.map((row) => ({
    date: row.day,
    label:
      dayLabel(row.day, lang) +
      (row.day === report.as_of
        ? " · " + t("today so far", "aaj, ab tak")
        : ""),
    detail:
      [
        [row.bills, "bill", "bills", "bill"],
        [row.returns, "return entry", "return entries", "return"],
        [row.waste_events, "waste entry", "waste entries", "waste entry"],
      ]
        .filter(([n]) => n > 0)
        .map(
          ([n, singular, plural, hi]) =>
            forLanguage(lang).number.format(n) + " " + t(n === 1 ? singular : plural, hi),
        )
        .join(" · ") || t("No recorded entries", "Koi entry nahin"),
    value:
      row[key] == null ? null : key === "bills" ? row[key] : row[key] / 100,
  }));
}
function delta(rate, t, lang) {
  if (!Number.isFinite(rate))
    return t("No comparable baseline", "Tulna uplabdh nahin");
  if (rate === 0) return t("No change", "Koi badlav nahin");
  return (
    (rate > 0 ? "+" : "−") +
    forLanguage(lang).number.format(Math.abs(rate)) +
    "%"
  );
}
export function mountOverview(
  host,
  {
    report,
    metric = "sales_paise",
    lang = "en",
    t: translate,
    onMetric,
    onRange,
    onProduct,
    onSample,
    onBilling,
  },
) {
  const t = translator(lang, translate);
  if (!Object.hasOwn(trendMetrics, metric)) metric = "sales_paise";
  let active = report.current.daily.length - 1;
  const num = forLanguage(lang).number.format;
  const now = report.current,
    prior = report.previous;
  const range = (p) => dayLabel(p.start, lang) + " – " + dayLabel(p.end, lang);
  const today = now.daily.find((row) => row.day === report.as_of);
  host.innerHTML = `<section class="tr-counter-today" aria-label="${html(t("Bills today", "Aaj ke bill"))}">
    <div><span>${html(t("Bills today", "Aaj ke bill"))}</span><strong id="trendTodayBills">${num(today.bills)}</strong>
      <time dir="auto" datetime="${html(report.as_of)}">${html(dayLabel(report.as_of, lang))}</time></div>
    ${onBilling ? `<button type="button" class="primary" id="trendBilling">${html(t("New bill", "Naya bill"))}</button>` : ""}
    </section><section class="tr-period" aria-label="${t("Reporting period")}">
    <div><h2>${t("Shop performance", "Dukaan ka performance")}</h2><p>${html(range(now))}</p></div>
    <div class="tr-range" role="group" aria-label="${t("Date range")}">${[7, 28, 90].map((days) => `<button type="button" data-trend-days="${days}" aria-pressed="${days === report.days}">${num(days)} ${t("days", "din")}</button>`).join("")}</div>
    </section>${report.unfilled_requests?.length ? `<section class="tr-card"><h2>${html(t("Unfilled customer requests","Grahak ki adhoori maang"))}</h2>
    <p>${html(t("Each request is one enquiry while the shop had no usable stock.","Har entry ek grahak ki poochh hai jab dukaan ka stock khatam tha."))}</p>
    <div class="tablewrap tr-table"><table><thead><tr><th>${html(t("Product"))}</th><th>${html(t("Units sold"))}</th><th>${html(t("Requests"))}</th></tr></thead><tbody>
    ${report.unfilled_requests.map(r=>`<tr><th scope="row"><bdi>${html(r.name)} · ${html(r.pack_size)} · ${html(r.sku)}</bdi></th><td>${num(r.units_sold)} ${html(t(r.unit))}</td><td>${num(r.requests)}</td></tr>`).join("")}</tbody></table></div></section>` : ""}<div class="tr-dashboard-body"></div>`;
  const billing = host.querySelector("#trendBilling");
  if (billing) billing.onclick = onBilling;
  const body = host.querySelector(".tr-dashboard-body");
  host.querySelector(".tr-range").onclick = (event) => {
    const button = event.target.closest("[data-trend-days]");
    if (button && Number(button.dataset.trendDays) !== report.days)
      onRange?.(Number(button.dataset.trendDays));
  };
  if (!now.active_days) {
    body.innerHTML = `<section class="tr-card tr-empty"><h2>${report.unfilled_requests?.length ? t("No sales or stock losses recorded","Bikri ya stock loss darj nahi hua") : t("No activity in this period", "Is daur mein koi entry nahin")}</h2>
      <p>${html(t("Adding products sets up your stock. Complete a customer sale in Billing to record a bill.", "Products jodne se stock set hota hai. Bill darj karne ke liye Billing mein customer ki bikri poori karein."))}</p>
      ${onSample ? `<div class="actions"><button type="button" id="trendSample">${html(t("Explore sample trends"))}</button></div>` : ""}</section>`;
    const sample = body.querySelector("#trendSample");
    if (sample) sample.onclick = onSample;
    return;
  }
  const series = Object.fromEntries(
    Object.keys(trendMetrics).map((key) => [
      key,
      overviewSeries(report, key, lang, translate),
    ]),
  );
  const ranking = report.products.slice(0, 8).map((p) => ({
    id: p.pid,
    label: p.name,
    detailParts: [p.sku,p.pack_size],
    value: p.sales_paise / 100,
  }));
  const baseline =
    t("Compared with", "Pichhle daur se tulna") + " " + range(prior) + ".";
  body.innerHTML = `<div class="tr-kpis" role="group" aria-label="${t("Daily chart metric")}"></div>
    <p class="tr-note tr-baseline">${html(baseline)} ${t("Days with bills: {current}/{days} this period, {previous}/{days} previously.", "Bill waale din: is daur mein {current}/{days}, pichhle daur mein {previous}/{days}.", { current: num(now.bill_days), previous: num(prior.bill_days), days: num(report.days) })} ${report.sample_history ? t("Includes sample bills.", "Sample bill shaamil hain.") : ""}</p>
    <div class="tr-overview-charts"><section class="tr-card" id="trendTimeline"><h2>${t("Daily performance", "Roz ka performance")}</h2><div data-timeline></div>
    <p class="tr-note">${t("Today is still in progress in Bengaluru. Dates with no entries show zero.", "Bengaluru mein aaj ka din abhi chal raha hai. Bina entry waale din zero dikhte hain.")}</p></section>
    <section class="tr-card" id="trendRanking"><h2>${t("Top products by net sales", "Net bikri ke top product")}</h2>
    ${rankedBars({ lang, t: translate, title: t("Net sales by product", "Product ki net bikri"), format: "money", rows: ranking, empty: t("No product sales or returns in this period.", "Is daur mein koi product ki bikri ya return nahin.") })}
    <p class="tr-note">${t("Net sales include refunds on the date of return. Select a product to compare weekdays.", "Return ki tareekh par refund bikri se ghatta hai. Hafte ke din milane ke liye product chunen.")}</p></section></div>
    <details class="tr-card tr-data"><summary>${t("Period totals and coverage", "Daur ke total aur coverage")}</summary><div class="tablewrap tr-table"><table><thead><tr><th>${t("Measure")}</th><th>${t("Previous {days} days", null, { days: num(report.days) })}</th><th>${t("Current {days} days", null, { days: num(report.days) })}</th></tr></thead>
    <tbody>${[
      ["Net sales", "sales_paise"],
      ["Cost of goods sold", "cogs_paise"],
      ["Gross margin", "margin_paise"],
      ["Waste at cost", "waste_paise"],
      ["Bills", "bills"],
    ]
      .map(
        ([label, k]) =>
          `<tr><th scope="row">${html(t(label))}</th><td>${formatMetric(k, prior[k], lang)}</td><td>${formatMetric(k, now[k], lang)}</td></tr>`,
      )
      .join("")}
    <tr><th scope="row">${t("Days with bills")}</th><td>${num(prior.bill_days)}</td><td>${num(now.bill_days)}</td></tr></tbody></table></div></details>`;
  const kpis = body.querySelector(".tr-kpis");
  const panel = body.querySelector("[data-timeline]");
  function drawMetric() {
    kpis.innerHTML = Object.entries(trendMetrics)
      .map(
        ([
          key,
          info,
        ]) => `<button type="button" class="tr-kpi" data-trend-metric="${key}" aria-pressed="${key === metric}">
      <small>${html(t(info.en, info.hi))}</small><strong>${formatMetric(key, now[key], lang)}</strong><em>${html(delta(report.change_percent[key], t, lang))}</em>${sparkline({ series: series[key] })}</button>`,
      )
      .join("");
    const definition = trendMetrics[metric];
    panel.innerHTML = lineChart({
      id: "daily-performance",
      title: t(definition.en, definition.hi),
      lang,
      t: translate,
      format: definition.format,
      series: series[metric],
      active,
    });
    bindLineChart(panel, {
      onSelect: (point) => {
        active = point.index;
      },
    });
  }
  drawMetric();
  kpis.onclick = (event) => {
    const button = event.target.closest("[data-trend-metric]");
    if (!button || button.dataset.trendMetric === metric) return;
    metric = button.dataset.trendMetric;
    drawMetric();
    kpis.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    onMetric?.(metric);
  };
  body.querySelector("#trendRanking").onclick = (event) => {
    const button = event.target.closest("[data-trend-pid]");
    if (button) onProduct?.(Number(button.dataset.trendPid));
  };
}

// Compare the estimate exactly as saved with issued quantities in its original window.
export function forecastReviewHtml(report, lang = "en", translate) {
  const t = translator(lang, translate);
  const num = (value) => forLanguage(lang).number.format(value);
  if (!report.rows.length) {
    return (
      '<p class="tr-note">' +
      t(
        "Save the current estimate to compare it with bills after delivery.",
        "Delivery ke baad bill se milaane ke liye aaj ka andaza save karein.",
      ) +
      "</p>"
    );
  }
  const rows = report.rows.map((row) => {
    const p = row.original,
      c = row.coverage;
    const source = {
      history: t("Matching weekdays", "Milte din"),
      adjustment: t("Owner adjustment", "Owner ka badlav"),
      setup: t("Product setup", "Product setup"),
    }[p.source];
    const status = row.closed
      ? t("Window complete", "Daur poora")
      : t("In progress", "Daur jaari");
    const comparison =
      row.actual == null
        ? "<p>" +
          t(
            "No issued bills on completed days yet.",
            "Poore hue dinon mein koi bill darj nahin hai.",
          ) +
          "</p>"
        : pairedBars({
            lang,
            t: translate,
            title: t("Estimate and recorded sales", "Andaza aur darj bikri"),
            beforeLabel: t("Saved estimate", "Save kiya andaza"),
            duringLabel: t("Recorded so far", "Ab tak darj"),
            rows: [
              {
                label: p.name,
                before: p.demand,
                during: row.actual,
                format: "units",
                unit: p.unit,
              },
            ],
          });
    const gaps = [];
    if (!row.closed)
      gaps.push(
        t(
          "The delivery window is still open.",
          "Delivery ka daur abhi jaari hai.",
        ),
      );
    if (c.missing)
      gaps.push(
        t(
          "Some completed days have no issued bills.",
          "Kuch poore dinon mein bill darj nahin hain.",
        ),
      );
    if (c.stockout)
      gaps.push(
        t(
          "The shelf was empty or its stock had expired.",
          "Shelf khaali thi ya maal expire ho gaya tha.",
        ),
      );
    if (c.unknown)
      gaps.push(
        t(
          "Shelf availability was unknown on some days.",
          "Kuch din shelf par bikau stock maaloom nahin tha.",
        ),
      );
    if (row.sold_at_save)
      gaps.push(
        t(
          "This estimate was saved after the first sale of the day.",
          "Yeh andaza din ki pehli bikri ke baad save hua.",
        ),
      );
    const error = row.comparable
      ? t("Actual minus estimate", "Bikri ghata andaza") +
        " · " +
        (row.error > 0 ? "+" : "") +
        num(row.error) +
        " " +
        html(p.unit)
      : gaps.join(" ");
    const coverage =
      t("Days with bills", "Bill waale din") +
      " " +
      c.billed +
      "/" +
      c.window +
      " · " +
      t("In stock", "Stock tha") +
      " " +
      c.in_stock +
      " · " +
      t("Stockout", "Shelf khaali") +
      " " +
      c.stockout +
      " · " +
      t("Availability unknown", "Stock maaloom nahin") +
      " " +
      c.unknown +
      " · " +
      t("Completed days without bills", "Poore din bina bill") +
      " " +
      c.missing;
    const glossary = t(
      "Recorded sales use issued units on completed days before delivery, before returns.",
      "Darj bikri mein delivery se pehle ke poore dinon par bill ki units hain, return se pehle.",
    );
    const stock = (v) =>
      v == null ? t("Count needed", "Ginti karein") : num(v);
    return (
      '<article class="tr-forecast-record"><h3>' +
      html(dayLabel(p.plan_day, lang)) +
      " · " +
      status +
      "</h3><p>" +
      t("Saved estimate", "Save kiya andaza") +
      " <strong>" +
      num(p.demand) +
      " " +
      html(t(p.unit)) +
      "</strong> · " +
      t("Delivery", "Delivery") +
      " " +
      html(dayLabel(p.through, lang)) +
      "</p>" +
      comparison +
      "<p>" +
      error +
      "</p><details><summary>" +
      t("Coverage and original estimate", "Coverage aur asli andaza") +
      "</summary><p>" +
      coverage +
      "</p><p>" +
      glossary +
      "</p><p>" +
      html(source) +
      (p.reason ? " · " + html(p.reason) : "") +
      "</p><p>" +
      html(p.explanation) +
      "</p><p>" +
      "<bdi>" + html(p.sku) + "</bdi>" +
      " · " +
      "<bdi>" + html(p.pack_size) + "</bdi>" +
      " · " +
      t("Shelf", "Shelf") +
      " " +
      stock(p.shelf) +
      " · " +
      t("Godown") +
      " " +
      stock(p.godown) +
      "</p></details></article>"
    );
  });
  return '<div class="tr-forecast-list">' + rows.join("") + "</div>";
}
