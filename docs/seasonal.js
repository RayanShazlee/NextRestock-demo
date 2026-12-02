/** Local calendar cues, stock and recorded sales for the currently selected shop. */
import { localeTag } from "./i18n.js";
const SEASON_PHOTOS = {
  "cool-season": "./img/season-winter.jpg",
  "pre-monsoon": "./img/season-summer.jpg",
  "southwest-monsoon": "./img/season-monsoon.jpg",
  "retreating-monsoon": "./img/season-postmonsoon.jpg",
};
const ICONS = {
  calendar: "M3.5 5.5h17v15h-17zM7 3v5m10-5v5M4 10h16m-12 4h2m3 0h2",
  next: "m8 4 8 8-8 8",
  prev: "m16 4-8 8 8 8",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  stock: "m3 8 9-5 9 5-9 5-9-5zm0 0v9l9 5 9-5V8m-9 5v9",
  leaf: "M20 4C10 3 4 7 4 13.5a6 6 0 0 0 6.5 6C17 19 20 12 20 4ZM3 21l12-12",
  down: "m6 9 6 6 6-6",
};
const icon = (name) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`;
const label = (c, en, hi, params = {}) =>
  c.tr
    ? c.tr(en, params, hi)
    : String(c.lang === "hi" && hi ? hi : en).replace(
        /\{(\w+)\}/g,
        (key, name) => params[name] ?? key,
      );
const locale = (c) =>
  c.lang === "hi" ? "en-IN" : localeTag(c.lang);
const standardDepartments = new Set([
  "Vegetables & greens",
  "Fresh fruit",
  "Rice, grains & flour",
  "Pulses & nuts",
  "Oil, spices & essentials",
  "Dairy, eggs & chilled",
  "Breakfast & beverages",
  "Bakery, snacks & noodles",
  "Household cleaning",
  "Personal care",
  "Baby care",
]);
export function departmentName(c, name) {
  return standardDepartments.has(name) ? label(c, name) : name;
}
const date = (c, iso, options = { day: "numeric", month: "short" }) =>
  new Intl.DateTimeFormat(locale(c), options).format(
    new Date(iso + "T12:00:00"),
  );
const month = (c, n) =>
  new Intl.DateTimeFormat(locale(c), { month: "short" }).format(
    new Date(2020, n - 1, 15),
  );
function monthRange(c, months) {
  if (!months?.length) return "";
  return months.length === 1
    ? month(c, months[0])
    : month(c, months[0]) + " – " + month(c, months[months.length - 1]);
}
function countdown(c, days) {
  if (days === 0) return label(c, "Today", "Aaj");
  if (days === 1) return label(c, "Tomorrow", "Kal");
  return label(c, "In {days} days", "{days} din mein", { days: c.qty(days) });
}
function sourceLink(c, festival) {
  if (!festival.source_url || !festival.source_name) return "";
  try {
    if (new URL(festival.source_url).protocol !== "https:") return "";
  } catch {
    return "";
  }
  return `<a class="sf-source" href="${c.html(festival.source_url)}" ${window.NammaFiles ? "" : 'target="_blank" rel="noopener noreferrer"'}>${c.html(festival.source_name)} ↗</a>`;
}
const range = (c, window) =>
  window?.start && window?.end
    ? date(c, window.start) + " – " + date(c, window.end)
    : "";
const percentage = (c, n) =>
  n == null ? "—" : c.qty(Number(n.toFixed(1))) + "%";
export function unitName(unit, quantity) {
  const plural = {
    pack: "packs",
    piece: "pieces",
    bottle: "bottles",
    box: "boxes",
    unit: "units",
    bunch: "bunches",
    case: "cases",
    carton: "cartons",
    jar: "jars",
    can: "cans",
    bag: "bags",
    tin: "tins",
    litre: "litres",
    bundle: "bundles",
    bar: "bars",
    pouch: "pouches",
  };
  return quantity === 1 ? unit : plural[unit] || unit;
}
function change(c, number, unit) {
  if (number == null) return null;
  const rounded = Number(number.toFixed(1));
  return (rounded > 0 ? "+" : "") + c.qty(rounded) + unit;
}

export function seasonalTab(c, on) {
  return `<button type="button" class="sf-tab" data-filter="seasonal" aria-pressed="${on}">${icon("calendar")}${label(c, "Season & festivals", "Mausam aur tyohaar")}</button>`;
}
export function seasonalCue(c, model) {
  const first = model.festivals[0],
    season = model.season;
  return `<button type="button" class="sf-cue" data-season-cue aria-label="${c.html(label(c, "Open Season & festivals", "Mausam aur tyohaar kholein") + ": " + label(c, season.name) + (first ? " · " + label(c, first.name) : ""))}">
    ${icon("leaf")}<span>${c.html(label(c, season.name))}</span>${first ? `<i aria-hidden="true"></i><strong>${c.html(label(c, first.name))}</strong><small>${c.html(countdown(c, first.days_away))}</small>` : ""}${icon("next")}</button>`;
}
function hero(c, model, seasonSelected) {
  const season = model.season;
  const months = monthRange(c, season.months);
  const art = SEASON_PHOTOS[season.id] || "./img/feed-market.jpg";
  return `<section class="sf-hero" aria-label="${label(c, "Current Bengaluru season", "Bengaluru ka mausam")}">
    <img src="${art}" alt="" decoding="async"><div class="sf-hero-shade"></div>
    <div class="sf-hero-content"><p class="sf-overline">${icon("leaf")}${label(c, "Bengaluru season", "Bengaluru ka mausam")}</p>
    <h2>${c.html(label(c, season.name))}</h2><p class="sf-months">${c.html(months)}</p></div>
    </section><section class="sf-seasonline"><p>${c.html(label(c, season.description))}</p>
    <button type="button" class="sf-season-pick" data-season-overview aria-pressed="${seasonSelected}">${label(c, "Seasonal picks", "Mausam ke items")}${icon("arrow")}</button></section>`;
}
function calendar(c, model, selected) {
  const festivals = model.festivals;
  return `<section class="sf-calendar" aria-labelledby="sfCalendarTitle">
    <div class="sf-hrow"><h2 id="sfCalendarTitle">${label(c, "Upcoming festivals", "Aane wale tyohaar")}</h2>
      ${festivals.length > 1 ? `<div class="sf-scroll-actions"><button type="button" data-calendar-dir="-1" aria-label="${label(c, "Scroll to earlier festivals", "Pichhle tyohaar dekhein")}">${icon("prev")}</button><button type="button" data-calendar-dir="1" aria-label="${label(c, "Scroll to later festivals", "Agle tyohaar dekhein")}">${icon("next")}</button></div>` : ""}
    </div>${
      festivals.length
        ? `<div class="sf-dates" role="group" aria-label="${label(c, "Choose a festival", "Tyohaar chunein")}">${festivals
            .map(
              (f, index) =>
                `<button type="button" data-festival="${c.html(f.id)}" data-date-index="${index}" aria-pressed="${selected === f.id}" aria-label="${c.html(label(c, f.name) + ", " + date(c, f.date, { day: "numeric", month: "long", year: "numeric" }) + ", " + countdown(c, f.days_away))}">
        <span class="sf-date"><small>${date(c, f.date, { month: "short" })}</small><b>${date(c, f.date, { day: "numeric" })}</b></span>
        <span class="sf-date-label"><strong>${c.html(label(c, f.name))}</strong><small>${c.html(countdown(c, f.days_away))}</small></span></button>`,
            )
            .join("")}</div>
    <label class="sf-jump">${label(c, "Jump to a festival", "Tyohaar chunein")}
    <select data-festival-select><option value="">${label(c, "Seasonal picks", "Mausam ke items")}</option>${festivals
      .map(
        (f, i) =>
          `<option value="${i}">${c.html(label(c, f.name))} · ${date(c, f.date, { day: "numeric", month: "short", year: "numeric" })}</option>`,
      )
      .join("")}</select></label>`
        : `<p class="sf-empty">${label(c, "The local calendar has no upcoming dated festivals.", "Local calendar mein aage ke tyohaaron ki tareekh nahi hai.")} ${model.calendar_end ? c.html(label(c, "Calendar coverage through ", "Calendar ki aakhri tareekh ") + date(c, model.calendar_end, { day: "numeric", month: "long", year: "numeric" }) + ".") : ""}</p>`
    }${model.movable_through ? `<p class="sf-coverage">${c.html(label(c, "Movable festival dates through {movable_through}. Later entries use fixed annual dates.", "Tyohaaron ki badalti tareekhein {movable_through} tak hain. Iske baad nishchit saalana tareekhein hain.", { movable_through: model.movable_through }))}</p>` : ""}</section>`;
}
function periodLine(c, period, days) {
  const inactive = period.all_bills == null || period.all_bills === 0;
  const observed = period.bill_days || 0;
  const coverage = label(
    c,
    "Bills on {observed} of {days} days.",
    "{days} mein se {observed} din ke bill hain.",
    { observed: c.qty(observed), days: days },
  );
  return `<p><b>${c.html(range(c, period))}</b> · ${c.html(coverage)} ${
    inactive
      ? label(c, "No recorded shop bills.", "Dukaan ka koi bill darj nahi hai.")
      : c.html(
          label(
            c,
            "This item appeared on {product_bills} of {all_bills} bills ({share}).",
            "{all_bills} bill mein se {product_bills} mein yeh item tha ({share}).",
            {
              product_bills: c.qty(period.product_bills),
              all_bills: c.qty(period.all_bills),
              share: percentage(c, period.share),
            },
          ),
        )
  }</p>`;
}
function evidence(c, item, model) {
  const ev = item.evidence;
  if (!ev?.recent || !ev?.previous)
    return `<p class="sf-hint">${label(c, "A comparison needs saved bills from completed days.", "Tulna ke liye pichhle poore dinon ke bill chahiye.")}</p>`;
  const r = ev.recent,
    p = ev.previous;
  const days = model.periods?.recent?.days || r.days || 7;
  const sold = r.units == null ? "—" : c.qty(r.units);
  const soldBefore = p.units == null ? "—" : c.qty(p.units);
  const delta = change(c, ev.units_change, "%");
  const shareDelta = change(c, ev.share_points, " pp");
  const recentLabel = label(c, "Latest {days} days", "Haal ke {days} din", {
    days: days,
  });
  const beforeLabel = label(c, "Previous {days} days", "Pehle ke {days} din", {
    days: days,
  });
  const subject = model.sample_history
    ? label(c, "Practice shop bills", "Practice dukaan ke bill")
    : label(c, "Your shop’s bills", "Aapki dukaan ke bill");
  return `<div class="sf-proof"><div class="sf-proof-label"><b>${subject}</b><small>${label(c, "Completed days", "Poore din")}</small></div>
    <div class="sf-periods"><div><small>${recentLabel}</small><strong>${sold}${r.units == null ? "" : ` <em>${c.html(label(c, unitName(item.unit, r.units)))}</em>`}</strong></div>
    <div><small>${beforeLabel}</small><strong>${soldBefore}${p.units == null ? "" : ` <em>${c.html(label(c, unitName(item.unit, p.units)))}</em>`}</strong></div></div>
    ${
      delta == null && r.units == null && p.units == null
        ? `<p class="sf-hint">${label(c, "No bills recorded in either period.", "Dono avadhi mein koi bill darj nahi hai.")}</p>`
        : `<p class="sf-measure">${delta != null ? `${label(c, "Units sold", "Biki matra")} <b>${c.html(delta)}</b> · ` : ""}${label(c, "Bill share", "Bill mein hissa")} <b>${percentage(c, r.share)}</b>${shareDelta != null ? ` (${c.html(shareDelta)})` : ""}</p>`
    }
    ${ev.limited && (r.all_bills || p.all_bills) ? `<p class="sf-hint">${label(c, "Partial bill history. Check both periods before planning.", "Kuchh dinon ke bill nahi hain. Planning se pehle dono avadhi dekhein.")}</p>` : ""}
    <details><summary>${label(c, "See bill evidence", "Bill ka hisaab dekhein")}${icon("down")}</summary>
    ${periodLine(c, r, days)}${periodLine(c, p, days)}</details></div>`;
}
function priorFestival(c, item, event) {
  const e = item.festival_evidence;
  if (!event || !e) return "";
  function period(p) {
    return `<p><b>${c.html(range(c, p))}</b> · ${c.qty(p.units)} ${c.html(label(c, unitName(item.unit, p.units)))} · ${c.html(label(c, "{product_bills} of {all_bills} bills", "{all_bills} bill mein se {product_bills}", { product_bills: p.product_bills, all_bills: p.all_bills }))} (${percentage(c, p.share)}).</p>`;
  }
  return `<details class="sf-history" data-prior-festival><summary>${c.html(label(c, "Last {name} in your shop", "Pichhla {name} aapki dukaan mein", { name: label(c, event.name) }))}${icon("down")}</summary>
    <p>${label(c, "Festival week and the preceding week", "Tyohaar ka hafta aur usse pehle ka hafta")} · ${date(c, event.previous_date, { year: "numeric" })}.</p>
    ${period(e.recent)}${period(e.previous)}
    <p>${c.html(label(c, "Days with bills: {bill_days}/{days}, previously {previous}/{previous_days}.", "Bill waale din: {bill_days}/{days}, pehle {previous}/{previous_days}.", { bill_days: e.recent.bill_days, days: e.recent.days, previous: e.previous.bill_days, previous_days: e.previous.days }))}</p></details>`;
}
function shopMatch(c, item, model, festival) {

  return `<section class="sf-shop-item"><div class="sf-item-header"><div><h4><bdi>${c.html(item.name)}</bdi> · <bdi>${c.html(item.pack)}</bdi></h4><small>${c.html(departmentName(c, item.category))} · <bdi>${c.html(item.sku)}</bdi></small></div>
    <button type="button" data-season-product="${Number(item.pid)}" class="sf-open" aria-label="${c.html(label(c, "Open stock for ", "Stock kholein: ") + item.name)}">${label(c, "Open stock", "Stock dekhein")}${icon("arrow")}</button></div>
    <dl class="sf-levels"><div><dt>${label(c, "Shelf", "Shelf")}</dt><dd>${item.shelf == null ? label(c, "Count needed", "Ginti baaki") : c.qty(item.shelf)}</dd></div>
    <div><dt>${label(c, "Godown", "Godown")}</dt><dd>${item.godown == null ? label(c, "Count needed", "Ginti baaki") : c.qty(item.godown)}</dd></div><div><dt>${label(c, "Stock unit", "Stock unit")}</dt><dd>${c.html(label(c, item.unit))}</dd></div></dl>
    ${evidence(c, item, model)}${priorFestival(c, item, festival)}</section>`;
}
function strongest(idea) {
  const items = idea.matches || [];
  if (!items.length) return 0;
  if (
    items.some(
      (p) =>
        (p.evidence?.recent?.product_bills || 0) +
          (p.evidence?.previous?.product_bills || 0) >
        0,
    )
  )
    return 2;
  return 1;
}
function ideaCards(c, ideas, model, festival) {
  if (!ideas.length)
    return `<p class="sf-empty">${label(c, "No grocery ideas in this calendar entry.", "Is entry mein grocery ideas nahi hain.")}</p>`;
  return [...ideas]
    .map((idea, index) => ({ idea, index }))
    .sort((a, b) => strongest(b.idea) - strongest(a.idea))
    .map(({ idea, index }) => {
      const matches = idea.matches || [];
      const single =
        matches.length === 1 &&
        String(matches[0].name).toLowerCase() ===
          String(idea.name).toLowerCase();
      return `<article class="sf-idea"><div class="sf-idea-top"><div class="sf-idea-context">${icon("leaf")} ${label(c, "Calendar idea", "Calendar ka sujhaav")}</div><h3>${c.html(label(c, idea.name))}</h3><p>${c.html(label(c, idea.reason))}</p></div>
      ${
        matches.length
          ? `<div class="sf-matches${single ? " sf-single" : ""}">${matches.map((p) => shopMatch(c, p, model, festival)).join("")}</div>`
          : `<div class="sf-untracked"><span>${label(c, "Not in your shop yet", "Abhi aapki dukaan mein nahi hai")}</span><button type="button" data-season-catalogue="${index}">${label(c, "Find in catalogue", "Catalogue mein dekhein")}${icon("arrow")}</button></div>`
      }</article>`;
    })
    .join("");
}
function selection(c, model, festival) {
  const period = model.periods?.recent;
  const observed = period?.bill_days || 0;
  return `<section class="sf-selection" aria-labelledby="sfSelectionTitle"><div class="sf-selection-heading">
    <p class="sf-overline">${festival ? label(c, "Festival shopping", "Tyohaar ki kharidari") : label(c, "Seasonal shopping", "Mausam ki kharidari")}</p>
    <h2 id="sfSelectionTitle" tabindex="-1">${c.html(festival ? label(c, festival.name) : label(c, model.season.name) + " · " + label(c, "grocery ideas", "grocery sujhaav"))}</h2>
    ${
      festival
        ? `<p class="sf-event-date">${icon("calendar")}<time datetime="${c.html(festival.date)}">${date(c, festival.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</time> · ${countdown(c, festival.days_away)}</p>
      <p>${c.html(label(c, festival.description))}</p>${sourceLink(c, festival)}`
        : sourceLink(c, model.season)
    }
    <p class="sf-note">${label(
      c,
      "Use these calendar cues to review your shelves. Sales comparisons use bills saved in this shop.",
      "Calendar ke sujhaav se shelf dekhein. Bikri ki tulna is dukaan ke darj bill se hai.",
    )}</p>
    ${observed === 0 ? `<p class="sf-hint">${label(c, "No shop bills recorded in the latest comparison period.", "Haal ki tulna avadhi mein dukaan ka koi bill darj nahi hai.")}</p>` : ""}
    ${festival?.previous_date && !festival.products.some((idea) => idea.matches.some((p) => p.festival_evidence)) ? `<p class="sf-hint">${c.html(label(c, "No comparable product bill history for the last observance on {value}.", "Pichhle tyohaar ({value}) ke liye product ke bill ki tulna uplabdh nahi hai.", { value: date(c, festival.previous_date, { day: "numeric", month: "short", year: "numeric" }) }))}</p>` : ""}
    </div><div class="sf-ideas">${ideaCards(c, festival ? festival.products : model.season.products, model, festival)}</div></section>`;
}
export function mountSeasonal(c, target, model) {
  const events = model.festivals;
  const initial = events.find((f) => f.id === c.state.seasonFestival);
  target.innerHTML = `<div class="sf-panel">${hero(c, model, !initial)}${calendar(c, model, initial?.id)}<div data-season-selection></div></div>`;
  const detail = target.querySelector("[data-season-selection]");
  const dates = target.querySelector(".sf-dates");
  const select = target.querySelector("[data-festival-select]");
  const seasonButton = target.querySelector("[data-season-overview]");
  const eventButtons = [...target.querySelectorAll("[data-date-index]")];
  function draw(festival, focus = false) {
    c.state.seasonFestival = festival?.id || null;
    if (select) select.value = festival ? String(events.indexOf(festival)) : "";
    seasonButton.setAttribute("aria-pressed", String(!festival));
    eventButtons.forEach((btn, i) =>
      btn.setAttribute("aria-pressed", String(events[i]?.id === festival?.id)),
    );
    detail.innerHTML = selection(c, model, festival);
    detail.querySelectorAll("[data-season-product]").forEach(
      (el) =>
        (el.onclick = () =>
          c.run(() => {
            c.state.focusPid = Number(el.dataset.seasonProduct);
            c.state.stockAction = "overview";
            return c.nav("stock");
          })),
    );
    const ideas = festival ? festival.products : model.season.products;
    detail.querySelectorAll("[data-season-catalogue]").forEach(
      (el) =>
        (el.onclick = () =>
          c.run(() => {
            const idea = ideas[Number(el.dataset.seasonCatalogue)];
            c.state.catalogueQuery = { name: idea.name, skus: idea.skus || [] };
            c.state.stockAction = "catalogue";
            return c.nav("stock");
          })),
    );
    if (focus) {
      const h = detail.querySelector("#sfSelectionTitle");
      h.focus({ preventScroll: true });
      h.scrollIntoView({ block: "nearest" });
    }
  }
  seasonButton.onclick = () => draw(null, true);
  if (select)
    select.onchange = () =>
      draw(select.value === "" ? null : events[Number(select.value)], true);
  eventButtons.forEach((el, i) => (el.onclick = () => draw(events[i], true)));
  if (dates) {
    const controls = [...target.querySelectorAll("[data-calendar-dir]")];
    // The route is mounted after handlers are bound, so resolve direction at use.
    const advance = () => getComputedStyle(dates).direction === "rtl" ? -1 : 1;
    function scrollState() {
      const distance = dates.scrollLeft * advance();
      const overflow = dates.scrollWidth - dates.clientWidth;
      controls.forEach((btn) => {
        const prev = Number(btn.dataset.calendarDir) < 0;
        btn.disabled = prev
          ? distance <= 1
          : distance >= overflow - 1;
      });
    }
    controls.forEach(
      (btn) =>
        (btn.onclick = () =>
          dates.scrollBy({
            left:
              advance() * Number(btn.dataset.calendarDir) *
              Math.max(135, dates.clientWidth * 0.72),
          })),
    );
    dates.addEventListener("scroll", scrollState, { passive: true });
    requestAnimationFrame(scrollState);
  }
  draw(initial || null);
}
