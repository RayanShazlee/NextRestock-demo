import { forecastEntry, bindForecastEntry } from "./forecast.js";
import { icon } from "./icons.js";
// Product and trial data are read from the active shop. The Overview is also used on Mac.
import {
  mountOverview,
  dayLabel,
  html,
  forecastReviewHtml,
} from "./trend-overview.js";
import { pairedBars } from "./trend-charts.js";

const viewIcons = { overview: "trends", product: "stock", trial: "compare" };
const labels = {
  overview: ["Overview", "Dukaan ka haal"],
  product: ["Product", "Product"],
  trial: ["Trial", "Trial"],
};
const tr = (c, en, hi, params = {}) =>
  c.tr
    ? c.tr(en, params, hi)
    : String(c.lang === "hi" && hi ? hi : en).replace(
        /\{(\w+)\}/g,
        (key, name) => params[name] ?? key,
      );
const optional = (c, n, format) =>
  n == null ? tr(c, "Not recorded") : format(n);
const qty = (c, n) => optional(c, n, c.qty);
const percent = (c, n) =>
  optional(c, n, (v) => c.qty(Math.round(v * 100) / 100) + "%");
const signed = (c, n, suffix) =>
  n == null
    ? tr(c, "No comparable baseline")
    : (n > 0 ? "+" : n < 0 ? "−" : "") +
      c.qty(Math.round(Math.abs(n) * 100) / 100) +
      suffix;
const opt = (id, label, current) =>
  `<option dir="auto" value="${html(id)}" ${String(id) === String(current) ? "selected" : ""}>${html(label)}</option>`;
const dataTable = (c, heads, rows) =>
  `<div class="tablewrap tr-table"><table><thead><tr>${heads.map((h) => `<th scope="col">${html(tr(c, h))}</th>`).join("")}</tr></thead><tbody>${rows.map(([label, ...values]) => `<tr><th scope="row">${html(tr(c, label))}</th>${values.map((v) => `<td>${html(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

export function weekdayPair(days, selectedLater, selectedEarlier) {
  const seen = new Set(),
    laterOptions = [];
  // Data lists completed dates newest first. A 'later' day must have an older match.
  for (const d of [...days].reverse()) {
    if (seen.has(d.weekday)) laterOptions.push(d);
    seen.add(d.weekday);
  }
  laterOptions.reverse();
  const later =
    laterOptions.find((d) => d.day === selectedLater) || laterOptions[0];
  const earlierOptions = later
    ? days.filter((d) => d.day < later.day && d.weekday === later.weekday)
    : [];
  const earlier =
    earlierOptions.find((d) => d.day === selectedEarlier) || earlierOptions[0];
  return { laterOptions, earlierOptions, later, earlier };
}
function oatsExample(c) {
  return `<details class="tr-card tr-oats"><summary>${tr(c, "Oats example")}</summary>
    <p>${tr(c, "Worked example · Separate from this shop’s records.")}</p>
    ${pairedBars({
      lang: c.lang,
      t: c.tr,
      title: tr(c, "Oats on two comparable weekdays"),
      beforeLabel: tr(c, "Earlier"),
      duringLabel: tr(c, "Later"),
      rows: [
        {
          label: tr(c, "Packs sold"),
          before: 30,
          during: 54,
          format: "units",
          unit: "packs",
          delta: "+80%",
        },
        {
          label: tr(c, "Share of bills"),
          before: 20,
          during: 18,
          format: "percent",
          delta: "−2 pp",
          detail: tr(c, "20 of 100 bills → 27 of 150 bills"),
        },
      ],
    })}<p>${tr(c, "The quantity rose 80% while the share of bills fell from 20% to 18%. Packs per oats bill rose from 1.5 to 2.")}</p></details>`;
}
function productChooser(c, items, p) {
  return `<section class="tr-card tr-picker"><h2>${tr(c, "Product performance")}</h2><div class="grid2">
    <label>${tr(c, "Find a product")}<input id="trendProductSearch" name="product-search" type="search" dir="auto" autocomplete="off" placeholder="${tr(c, "Name, SKU, barcode or pack size")}"></label>
    <label>${tr(c, "Product")}<select dir="auto" id="trendProduct" name="plan-product"></select></label></div>
    <p class="tr-note"><bdi>${html(p.category || "Uncategorised")}</bdi> · <bdi>${html(p.pack_size)}</bdi> · <bdi>SKU ${html(p.sku)}</bdi></p></section>`;
}
function bindProductChooser(c, data, p, onProduct) {
  const search = c.$("#trendProductSearch"),
    sel = c.$("#trendProduct");
  function refresh() {
    const tokens = search.value
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const hits = data.items.filter((item) => {
      const text = [
        item.name,
        item.sku,
        item.barcode,
        item.pack_size,
        item.category,
      ]
        .join(" ")
        .toLocaleLowerCase();
      return tokens.every((token) => text.includes(token));
    });
    const choices = hits.slice(0, 100);
    if (hits.includes(p) && !choices.includes(p)) choices.unshift(p);
    sel.innerHTML =
      opt(
        "",
        tr(c, hits.length ? "Choose a product" : "No matching products"),
        p.id,
      ) +
      choices
        .map((item) =>
          opt(
            item.id,
            [item.name, item.pack_size, item.sku]
              .map(part => c.lang === "ur" ? "\u2068" + part + "\u2069" : part)
              .join(" · "),
            p.id,
          ),
        )
        .join("");
  }
  search.oninput = refresh;
  sel.onchange = () => {
    if (sel.value) onProduct(Number(sel.value));
  };
  refresh();
}
async function products(c, s, host, data, demand) {
  const p = data.items.find((x) => x.id === s.trendPid) || data.items[0];
  if (!p) {
    host.innerHTML = `<section class="tr-card tr-empty"><h2>${tr(c, "No products to compare yet")}</h2><p>${tr(c, "Add a product and save bills on two completed dates of the same weekday to compare its sales.")}</p><div class="actions"><button type="button" id="trendAddProduct">${tr(c, "Open stock")}</button>${["sample","showcase"].includes(c.workspace) ? "" : `<button type="button" id="trendSample" class="primary">${tr(c, "Explore sample trends")}</button>`}</div></section>${oatsExample(c)}`;
    c.$("#trendAddProduct").onclick = () => c.nav("stock");
    if (c.$("#trendSample"))
      c.$("#trendSample").onclick = () =>
        c.nav("trends", "sample", { trendSample: true });
    return;
  }
  s.trendPid = p.id;
  const pair = weekdayPair(data.days, s.later, s.earlier);
  const { earlier, later } = pair;
  const r =
    earlier && later
      ? await c.call("plan.compare", {
          pid: p.id,
          earlier: earlier.day,
          later: later.day,
        })
      : null;
  const [forecast, review] = await Promise.all([
    demand(c, s, data),
    c.call("plan.review_forecasts", { pid: p.id }),
  ]);
  const savedPlan = forecast.shown;
  if (c.signal.aborted) return;
  let comparison = `<p>${tr(c, "Save bills on two completed dates of the same weekday to compare this product. Today is excluded.")} ${tr(c, "Customer bills saved today are included in Overview.", "Aaj save kiye gaye customer bills Overview mein shaamil hain.")}</p>`;
  if (r) {
    const a = r.before,
      b = r.after,
      earlierLabel = dayLabel(earlier.day, c.lang),
      laterLabel = dayLabel(later.day, c.lang);
    comparison = `<div class="tr-periods grid2"><label>${tr(c, "Earlier weekday")}<select id="p-earlier">${pair.earlierOptions.map((d) => opt(d.day, dayLabel(d.day, c.lang), earlier.day)).join("")}</select></label>
      <label>${tr(c, "Later weekday")}<select id="p-later">${pair.laterOptions.map((d) => opt(d.day, tr(c, d.weekday) + " · " + dayLabel(d.day, c.lang), later.day)).join("")}</select></label></div>
      ${pairedBars({
        lang: c.lang,
        t: c.tr,
        title: p.name + " · " + tr(c, later.weekday),
        beforeLabel: earlierLabel,
        duringLabel: laterLabel,
        rows: [
          {
            label: tr(c, "Units sold"),
            format: "units",
            unit: p.unit,
            before: a.units,
            during: b.units,
            delta: signed(c, r.units_change, "%"),
          },
          {
            label: tr(c, "Share of bills"),
            format: "percent",
            before: a.share,
            during: b.share,
            delta: signed(c, r.share_points, " pp"),
            detail: [a, b]
              .map((row) =>
                tr(c, "{product_bills} of {all_bills} bills", null, row),
              )
              .join(" → "),
          },
        ],
      })}<p class="tr-note">${tr(c, "Each measure has its own scale. Quantities use issued bills before returns. Share counts a bill once when it contains this product.")}</p>
      <details><summary>${tr(c, "Weekday figures")}</summary>${dataTable(
        c,
        ["Measure", earlierLabel, laterLabel],
        [
          ["Units sold (" + p.unit + ")", qty(c, a.units), qty(c, b.units)],
          ["Bills with this product", a.product_bills, b.product_bills],
          ["All bills", a.all_bills, b.all_bills],
          ["Share of bills", percent(c, a.share), percent(c, b.share)],
          [
            "Units per matching bill",
            a.per_bill == null ? "No matching bills" : c.qty(a.per_bill),
            b.per_bill == null ? "No matching bills" : c.qty(b.per_bill),
          ],
        ],
      )}</details>`;
  }
  host.innerHTML =
    productChooser(c, data.items, p) +
    `<section class="tr-card tr-product" id="trendWeekdays"><h2>${tr(c, "Matching weekdays", "Milte-julte din")}</h2>${comparison}</section>
    <details class="tr-card tr-tools" id="trendDemand" ${s.openDemand ? "open" : ""}><summary>${tr(c, "Expected sales until delivery")}</summary>${forecast.content}</details>
    <section class="tr-card" id="trendForecastReview"><h2>${tr(c, "Forecast review", "Andaze ki jaanch")}</h2>
    <p>${tr(c, "Current estimate", "Aaj ka andaza")} · ${savedPlan.demand == null ? tr(c, "Estimate needed", "Andaza likhein") : html(c.qty(savedPlan.demand) + " " + p.unit)} · ${tr(c, "Delivery", "Delivery")} ${html(dayLabel(savedPlan.through, c.lang))}</p>
    <button type="button" id="saveForecast" ${savedPlan.demand == null ? "disabled" : ""}>${tr(c, "Save this forecast", "Yeh andaza save karein")}</button>
    ${forecastReviewHtml(review, c.lang, c.tr)}</section>${oatsExample(c)}`;
  bindProductChooser(c, data, p, (id) => {
    s.trendPid = id;
    return c.run(() => c.render());
  });
  for (const [id, key] of [
    ["#p-earlier", "earlier"],
    ["#p-later", "later"],
  ]) {
    const el = c.$(id);
    if (el)
      el.onchange = () =>
        c.run(() => {
          s[key] = el.value;
          if (key === "later") delete s.earlier;
          return c.render();
        });
  }
  const panel = c.$("#trendDemand");
  panel.ontoggle = () => {
    s.openDemand = panel.open;
  };
  c.$("#saveForecast").onclick = () =>
    c.run(async () => {
      const saved = await c.call("plan.capture_forecast", {
        pid: p.id,
        token: savedPlan.capture_token,
      });
      c.notify(
        saved.saved
          ? tr(c, "Forecast saved.", "Andaza save hua.")
          : tr(
              c,
              "This forecast is already saved.",
              "Yeh andaza pehle se save hai.",
            ),
      );
      await c.render();
    });
  forecast.bind();
}
function trialSummary(c, r) {
  if (!r)
    return `<section class="tr-card tr-empty"><h2>${tr(c, "Compare a shop trial")}</h2><p>${tr(c, "Choose a before period and a during period below to compare recorded sales, gross margin and waste. Enter ordering time only when measured.")}</p></section>`;
  const a = r.before,
    b = r.during,
    v = r.settings;
  const rows = [
    ["Net sales", a.revenue, b.revenue, "money"],
    ["Gross margin", a.margin, b.margin, "money"],
    ["Waste at cost", a.waste, b.waste, "money"],
    ["Ordering time", v.before_minutes, v.during_minutes, "minutes"],
    ["Empty-shelf time", v.before_empty_hours, v.during_empty_hours, "hours"],
  ];
  const before =
      dayLabel(v.before_start, c.lang) + " – " + dayLabel(v.before_end, c.lang),
    during =
      dayLabel(v.during_start, c.lang) + " – " + dayLabel(v.during_end, c.lang);
  return `<section class="tr-card" id="trendTrialComparison"><h2>${tr(c, "Shop trial results", "Dukaan trial ke natije")}</h2>
    <div class="tr-trial-stats grid2"><div class="metric"><small>${tr(c, "Net value")}</small><strong>${c.money(r.net_value)}</strong></div><div class="metric"><small>${tr(c, "Ordering minutes saved")}</small><strong>${qty(c, r.minutes_saved)}</strong></div></div>
    <p>${tr(c, "Before")} · ${html(before)} · ${tr(c, "Days with bills")}: ${a.bill_days}<br>${tr(c, "During")} · ${html(during)} · ${tr(c, "Days with bills")}: ${b.bill_days}</p>
    ${pairedBars({ lang: c.lang, t: c.tr, title: tr(c, "Before and during the trial"), beforeLabel: tr(c, "Before"), duringLabel: tr(c, "During"), rows: rows.map(([label, before, during, format]) => ({ label: tr(c, label), before, during, format })) })}
    <p class="tr-note">${html(tr(c, "Recorded margin change {margin} + waste reduction {waste} − planner cost {cost}.", null, { margin: c.money(r.margin_change), waste: c.money(r.less_waste), cost: c.money(v.planner_cost) }))}</p>
    ${r.before_days !== r.during_days ? `<p class="tr-note">${html(tr(c, "The bars show actual period totals. Net value and minutes saved scale the earlier {early} days to the {later}-day trial.", null, { early: r.before_days, later: r.during_days }))}</p>` : ""}
    <details><summary>${tr(c, "Trial figures and coverage")}</summary>${dataTable(
      c,
      ["Measure", "Before", "During"],
      [
        ["Days with bills", a.bill_days, b.bill_days],
        ...rows.map(([name, x, y, f]) => [
          name,
          optional(c, x, f === "money" ? c.money : c.qty),
          optional(c, y, f === "money" ? c.money : c.qty),
        ]),
        ["Packs sold", qty(c, a.packs), qty(c, b.packs)],
        ["Kg sold", qty(c, a.kg), qty(c, b.kg)],
      ],
    )}</details></section>`;
}
export async function renderTrendDashboard(c, s, { demand, trialEditor }) {
  const tab = Object.hasOwn(labels, s.trendTab) ? s.trendTab : "overview";
  c.root.innerHTML = `<div class="tr-dashboard"><header class="tr-head pagehead"><h1>${tr(c, "Trends")}</h1></header>
    ${forecastEntry(c)}
    <nav class="tr-tabs" aria-label="${tr(c, "Trend views")}">${Object.entries(
      labels,
    )
      .map(
        ([key, [en, hi]]) =>
          `<button type="button" data-trend-tab="${key}" aria-pressed="${tab === key}">${icon(viewIcons[key], 17)} ${tr(c, en, hi)}</button>`,
      )
      .join("")}</nav>
    <div class="tr-view" id="trendView"></div></div>`;
  bindForecastEntry(c);
  const host = c.$("#trendView");
  c.root.querySelector(".tr-tabs").onclick = (event) => {
    const el = event.target.closest("[data-trend-tab]");
    if (el && el.dataset.trendTab !== tab)
      c.run(() => {
        s.trendTab = el.dataset.trendTab;
        return c.render();
      });
  };
  if (tab === "overview") {
    const report = await c.call("plan.performance", {
      days: [7, 28, 90].includes(s.trendDays) ? s.trendDays : 7,
    });
    if (c.signal.aborted) return;
    // Refresh an open Overview when its saved-bill day rolls over in Bengaluru.
    c.root.dataset.feedDay = report.as_of;
    mountOverview(host, {
      report,
      metric: s.trendMetric,
      lang: c.lang,
      t: c.tr,
      onRange: (days) =>
        c.run(() => {
          s.trendDays = days;
          return c.render();
        }),
      onMetric: (key) => {
        s.trendMetric = key;
      },
      onProduct: (id) =>
        c.run(() => {
          s.trendPid = id;
          s.trendTab = "product";
          s.openDemand = false;
          return c.render();
        }),
      onSample:
        ["sample","showcase"].includes(c.workspace)
          ? null
          : () => c.nav("trends", "sample", { trendSample: true }),
      onBilling: () => c.nav("billing", c.workspace, { newBill: true }),
    });
    return;
  }
  const data = await c.call("plan.trends");
  if (c.signal.aborted) return;
  if (tab === "product") return products(c, s, host, data, demand);
  const editor = trialEditor(c, data);
  host.innerHTML = trialSummary(c, data.trial) + editor.content;
  editor.bind();
}
