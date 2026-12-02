/** The operational feed for one shop. Actions and saved posts are backed by SQLite. */
import { localeTag } from "./i18n.js";
import { forecastEntry, bindForecastEntry } from "./forecast.js";
import { mountWeather } from "./weather.js";
import {
  mountSeasonal,
  seasonalCue,
  seasonalTab,
  departmentName,
  unitName,
} from "./seasonal.js";

const label = (c, en, hi, params = {}) =>
  c.tr
    ? c.tr(en, params, hi)
    : String(c.lang === "hi" && hi ? hi : en).replace(
        /\{(\w+)\}/g,
        (key, name) => params[name] ?? key,
      );
const locale = (c) =>
  c.lang === "hi" ? "en-IN" : localeTag(c.lang);

const PHOTO = {
  market: {
    src: "./img/feed-market.jpg",
    alt: "Fresh produce at a grocery shop",
  },
  pantry: {
    src: "./img/feed-pantry.jpg",
    alt: "Dry goods in a grocery pantry",
  },
  dairy: { src: "./img/feed-dairy.jpg", alt: "Dairy and chilled goods" },
  care: {
    src: "./img/feed-care.jpg",
    alt: "Personal care bottles",
  },
  fruit: { src: "./img/feed-fruit.jpg", alt: "Bananas, guavas and oranges" },
  snacks: {
    src: "./img/feed-snacks.jpg",
    alt: "Glucose biscuits and crackers",
  },
  breakfast: {
    src: "./img/feed-breakfast.jpg",
    alt: "Rolled oats in a bowl and jar",
  },
  cleaning: {
    src: "./img/feed-cleaning.jpg",
    alt: "Laundry detergent and cleaning supplies",
  },
  other: {
    src: "./img/item-case.svg",
    alt: "Stock package illustration",
    illustration: true,
  },
};
const DEPARTMENT_PHOTOS = new Map([
  ["vegetables & greens", PHOTO.market],
  ["fresh fruit", PHOTO.fruit],
  ["rice, grains & flour", PHOTO.pantry],
  ["pulses & nuts", PHOTO.pantry],
  ["oil, spices & essentials", PHOTO.pantry],
  ["dairy, eggs & chilled", PHOTO.dairy],
  ["breakfast & beverages", PHOTO.breakfast],
  ["bakery, snacks & noodles", PHOTO.snacks],
  ["household cleaning", PHOTO.cleaning],
  ["personal care", PHOTO.care],
  ["baby care", PHOTO.care],
]);
const STARTER_STORIES = [
  {
    name: "Vegetables & greens",
    label: "Produce",
    text: "Choose loose vegetables sold by the kg or greens sold by the bunch.",
  },
  {
    name: "Rice, grains & flour",
    label: "Pantry",
    text: "Set up grain and flour packs with your shop’s own costs and selling prices.",
  },
  {
    name: "Dairy, eggs & chilled",
    label: "Dairy",
    text: "Track chilled products by batch and bring the earliest expiry to the front.",
  },
  {
    name: "Personal care",
    label: "Care",
    text: "Count bottles on the shelf and in the godown, then transfer stock as needed.",
  },
];
const SHORT_NAMES = {
  "Vegetables & greens": "Produce",
  "Fresh fruit": "Fruit",
  "Rice, grains & flour": "Grains",
  "Pulses & nuts": "Pulses",
  "Oil, spices & essentials": "Spices",
  "Dairy, eggs & chilled": "Dairy",
  "Breakfast & beverages": "Breakfast",
  "Bakery, snacks & noodles": "Snacks",
  "Household cleaning": "Household",
  "Personal care": "Care",
  "Baby care": "Baby care",
};
const PATHS = {
  arrow: "M4 12h15m-6-6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  bookmark: "M6 4h12v17l-6-4-6 4z",
  close: "m6 6 12 12M18 6 6 18",
  next: "m9 5 7 7-7 7",
  prev: "m15 5-7 7 7 7",
  plus: "M12 5v14M5 12h14",
  refill: "M4 8h14l-4-4m6 12H6l4 4",
  buy: "m2 3 3 1 3 12h10l3-8H6m3 12h.5m7.5 0h.5",
  count: "M4 5h16v15H4zm4 4h2m3 0h3m-8 5h2m3 0h3",
  trends: "M4 4v15h16M7 14l4-5 4 3 5-6",
  expiry: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2",
  cash: "M3 6h18v13H3zm9 4a2 2 0 1 0 .01 0M6 12h1m10 0h1",
  price: "M3 5v6l8 8 8-8-8-6zM7 8h.3",
  shelf: "M3 19h18M4 13h16M6 7h4v6H6zm7-3h4v9h-4z",
  grid: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  receipt: "M5 3h14v18l-3-2-4 2-4-2-3 2zm3 5h8m-8 4h6",
  shop: "M2 9l3-6h14l3 6M4 10v11h16V10M8 21v-6h5v6",
};
const icon = (name, filled = false) =>
  `<svg viewBox="0 0 24 24" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name] || PATHS.grid}"/></svg>`;
function photography(category) {
  return (
    DEPARTMENT_PHOTOS.get(
      String(category || "")
        .trim()
        .toLowerCase(),
    ) || PHOTO.other
  );
}
function media(photo, extra = "") {
  const style = photo.illustration
    ? ' style="object-fit:contain;padding:7%;background:#dce6ce"'
    : "";
  return `<img class="nm-photo ${extra}" src="${photo.src}" alt="" title="${photo.alt}" decoding="async"${style}>`;
}
function command(c, key, label, opts = {}) {
  const role = opts.style || "solid";
  return `<button type="button" class="nm-btn nm-btn--${role}" data-feed-command="${key}">${opts.left ? icon(opts.left) : ""}${c.html(c.tr ? c.tr(label) : label)}${opts.arrow ? icon("arrow") : ""}</button>`;
}
function amount(c, v) {
  return v == null ? "Not set" : c.money(v);
}
function actionMark(card) {
  return (
    {
      refill: "refill",
      buy: "buy",
      count: "count",
      prices: "price",
      estimate: "trends",
      expiry: "expiry",
      trends: "trends",
      cash: "cash",
    }[card.action] || "grid"
  );
}
function actionLabel(c, card) {
  return (
    {
      refill: label(c, "Move {count} to shelf", "{count} shelf par rakhein", {
        count: c.qty(card.quantity),
      }),
      buy: "Prepare order",
      delivery: "Follow up with supplier",
      count: "Count stock",
      prices: "Set prices",
      estimate: "Set estimate",
      expiry: "Check batches",
      trends: "View forecast",
      cash: "Review cash book",
    }[card.action] || "View product"
  );
}
function advice(c, card) {
  const e = card.evidence;
  switch (card.action) {
    case "refill":
      return label(
        c,
        "Refill {qty} {unit} from the godown.",
        "Godown se {qty} {unit} shelf par rakhein.",
        {
          qty: c.qty(card.quantity),
          unit: label(c, unitName(card.unit, card.quantity)),
        },
      );
    case "buy":
      return label(c, "Order {qty} {unit}.", "{qty} {unit} order karein.", {
        qty: c.qty(e.order_qty ?? card.quantity),
        unit: label(c, unitName(card.unit, e.order_qty ?? card.quantity)),
      });
    case "cash":
      return label(c, "Review this order against your budget.");
    case "trends":
      return e.timing_gap ? label(c, "Check the incoming delivery date.") : label(c, "Hold the supplier order.");
    case "count":
      return label(c, "Check the physical count.");
    case "expiry":
      return label(c, "Check the dated batches.");
    case "estimate":
      return label(c, "Set expected sales until delivery.");
    case "prices":
      return label(c, "Add your purchase and selling prices.");
    default:
      return label(c, card.kind);
  }
}
function cashSummary(c, summary) {
  const funds = summary.funds || {};
  return `<aside class="nm-rail"><section class="nm-overview"><div class="nm-rail-head">${icon("shop")}<h2>${label(c, "Shop snapshot")}</h2></div>
    <dl><div><dt>${label(c, "Available to buy")}</dt><dd>${funds.owner_ready ? c.money(funds.available) : label(c, "Set opening cash")}</dd></div>
      <div><dt>${label(c, "Sales today")}</dt><dd>${c.money(summary.sales)}</dd></div>
      <div><dt>${label(c, "Bills today")}</dt><dd>${c.qty(summary.bills)}</dd></div>
      <div><dt>${label(c, "Products tracked")}</dt><dd>${c.qty(summary.products)}</dd></div></dl>
    ${command(c, "cash", funds.owner_ready ? "Open cash book" : "Set opening cash", { style: "rail", arrow: true })}</section>
    <section class="nm-tools"><h2>${label(c, "At the counter")}</h2>
      ${command(c, "new-bill", "New customer bill", { style: "line", left: "receipt", arrow: true })}
      ${command(c, "catalogue", "Choose shop products", { style: "line", left: "grid", arrow: true })}
      ${command(c, "custom", "Add product", { style: "line", left: "plus", arrow: true })}</section>
    ${
      c.workspace === "shared"
        ? `<section class="nm-tools"><h2>${label(c, "Shared counter")}</h2><p>Each counter uses the saved stock and bills for ${c.html(c.shopId)}.</p>${command(c, "shared-settings", "Connect another counter", { style: "line", arrow: true })}</section>
        <section class="nm-tools"><h2>${label(c, "Practise on this device")}</h2><p>${label(c, "Example bills stay in a separate practice shop.")}</p>${command(c, "shampoo", "Try the shampoo example", { style: "line", arrow: true })}${command(c, "mixed", "Try a mixed-product bill", { style: "line", arrow: true })}</section>`
        : c.workspace === "live"
          ? `<section class="nm-practice"><div>${media(PHOTO.care)}<span>${label(c, "Practice shop")}</span></div><h2>${label(c, "Try a stocked shop")}</h2>
      <p>${label(c, "Practise with separate stock and bills.")}</p>${command(c, "sample", "Explore sample feed", { style: "line", arrow: true })}
      ${summary.products ? command(c, "sample-counts", "Use sample counts", { style: "line", left: "count" }) : ""}
      ${command(c, "shampoo", "Try the shampoo example", { style: "line", arrow: true })}
      ${command(c, "mixed", "Try a mixed-product bill", { style: "line", arrow: true })}</section>`
          : c.workspace === "showcase" ? "" : `<section class="nm-practice"><div>${media(PHOTO.care)}<span>${label(c, "Practice shop")}</span></div>
      <h2>${label(c, "Shampoo, step by step")}</h2><p>${label(c, "Move bottles, save a bill and see the gross margin.")}</p>
      ${command(c, "shampoo", "Try the shampoo example", { style: "line", arrow: true })}</section>`
    }</aside>`;
}
function storyRibbon(c, categories, empty) {
  return `<section class="nm-depts" aria-labelledby="nmDeptTitle"><div class="nm-subhead"><h2 id="nmDeptTitle">${label(c, "Departments")}</h2>${empty ? `<small>${label(c, "Starter catalogue")}</small>` : ""}</div>
    <div class="nm-stories">${categories
      .map((cat, i) => {
        const photo = photography(cat.name);
        return `<button type="button" data-story="${i}" data-department="${c.html(cat.name)}" aria-label="${c.html(label(c, "Open {name} story", null, { name: departmentName(c, cat.name) }))}" aria-haspopup="dialog"><span class="nm-story-ring"><span>${media(photo)}</span></span><b>${c.html(cat.label || SHORT_NAMES[cat.name] ? label(c, cat.label || SHORT_NAMES[cat.name]) : cat.name)}</b></button>`;
      })
      .join("")}</div></section>`;
}
function openStory(c, dialog, cats, index, empty, trigger) {
  const frame = dialog.querySelector(".nm-story-stage");
  const show = () => {
    const cat = cats[index],
      photo = photography(cat.name);
    const left = index > 0,
      right = index < cats.length - 1;
    frame.innerHTML = `${media(photo)}<div class="nm-story-shade"></div>
      <div class="nm-story-progress" aria-hidden="true">${cats
        .map((_, i) => `<i class="${i <= index ? "read" : ""}"></i>`)
        .join("")}</div>
      <div class="nm-story-tools"><span>${c.html(c.workspace === "shared" && !empty ? c.shopId : label(c, empty ? "Starter catalogue" : ["sample","showcase"].includes(c.workspace) ? "Sample shop" : "My shop"))} · ${index + 1}/${cats.length}</span>
      <button type="button" data-close aria-label="${label(c, "Close story")}">${icon("close")}</button></div>
      <div class="nm-story-content"><p class="nm-kicker">${label(c, "Department")}</p><h2 id="nmStoryTitle">${c.html(departmentName(c, cat.name))}</h2>
      ${
        empty
          ? `<p>${c.html(label(c, cat.text))}</p>`
          : `<p>${c.html(label(c, cat.products === 1 ? "{count} product in the shop" : "{count} products in the shop", null, { count: c.qty(cat.products) }))}</p>
        <dl class="nm-story-counts"><div><dt>${label(c, "Count needed")}</dt><dd>${c.qty(cat.count_needed ?? 0)}</dd></div><div><dt>${label(c, "Refill actions")}</dt><dd>${c.qty(cat.refill ?? 0)}</dd></div><div><dt>${label(c, "Buy actions")}</dt><dd>${c.qty(cat.buy ?? 0)}</dd></div></dl>`
      }
      <button class="nm-btn nm-btn--lime" data-view>${c.html(label(c, empty ? "Browse starter catalogue" : "View recommendations"))}${icon("arrow")}</button>
      <div class="nm-story-nav"><button data-prev aria-label="${label(c, "Previous story")}" ${left ? "" : "disabled"}>${icon("prev")}${label(c, "Previous")}</button><button data-next aria-label="${label(c, "Next story")}" ${right ? "" : "disabled"}>${label(c, "Next")}${icon("next")}</button></div></div>`;
    frame.querySelector("[data-close]").onclick = () => dialog.close();
    frame.querySelector("[data-prev]").onclick = () => {
      if (left) {
        index--;
        show();
        (
          frame.querySelector("[data-prev]:not(:disabled)") ||
          frame.querySelector("[data-next]:not(:disabled)") ||
          frame.querySelector("[data-close]")
        ).focus();
      }
    };
    frame.querySelector("[data-next]").onclick = () => {
      if (right) {
        index++;
        show();
        (
          frame.querySelector("[data-next]:not(:disabled)") ||
          frame.querySelector("[data-prev]:not(:disabled)") ||
          frame.querySelector("[data-close]")
        ).focus();
      }
    };
    frame.querySelector("[data-view]").onclick = () => {
      dialog.close();
      return c.run(async () => {
        if (empty) {
          c.state.stockAction = "catalogue";
          c.state.starterDepartment = cat.name;
          await c.nav("stock");
        } else {
          c.state.departmentOffset = 0;
          await c.nav("department", c.workspace, {category: cat.name});
        }
      });
    };
  };
  show();
  // Keep vertical scrolling and pinch zoom native. A horizontal touch on the photo
  // turns one department page, while the explicit buttons also work by keyboard.
  let gesture;
  frame.onpointerdown = (event) => {
    gesture =
      event.isPrimary &&
      event.pointerType !== "mouse" &&
      !event.target.closest("button")
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : null;
  };
  frame.onpointercancel = () => {
    gesture = null;
  };
  frame.onpointerup = (event) => {
    const start = gesture;
    gesture = null;
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x,
      dy = event.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy) * 1.4) return;
    const nextIndex = index + (dx < 0 ? 1 : -1);
    if (nextIndex >= 0 && nextIndex < cats.length) {
      index = nextIndex;
      show();
    }
  };
  dialog.onclose = () => {
    if (trigger.isConnected) trigger.focus();
  };
  dialog.onclick = (event) => {
    if (event.target === dialog) dialog.close();
  };
  dialog.onkeydown = (event) => {
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      index--;
      show();
      frame.querySelector("[data-close]").focus();
    } else if (event.key === "ArrowRight" && index < cats.length - 1) {
      event.preventDefault();
      index++;
      show();
      frame.querySelector("[data-close]").focus();
    }
  };
  dialog.showModal();
  frame.querySelector("[data-close]").focus();
}
function graph(c, card) {
  const e = card.evidence,
    forOrder = ["buy", "cash", "trends"].includes(card.action);
  const rows = forOrder
    ? [
        [e.at_risk ? "After expiry risk" : "Usable stock", e.usable_through ?? e.usable],
        ["Incoming", e.incoming],
        ["Expected", e.demand],
      ]
    : [
        ["On shelf", e.shelf],
        ["In godown", e.godown],
        ["Expected", e.demand],
      ];
  const max = Math.max(0, ...rows.map(([, v]) => Number(v) || 0));
  return `<div class="nm-evidence" aria-label="${label(c, "Inventory evidence")}"><div class="nm-graph-title"><b>${c.html(label(c, forOrder ? "Supply & demand" : "Stock & demand"))}</b><span>${c.html(label(c, card.unit))}</span></div>
    ${rows
      .map(([label, value], i) => {
        const width =
          max > 0 && value != null ? Math.min(100, (100 * value) / max) : 0;
        const missing =
          value == null
            ? label === "On shelf" ||
              label === "In godown" ||
              label === "Usable stock"
              ? "Count needed"
              : label === "Expected"
                ? "Estimate needed"
                : "Unknown"
            : "";
        return `<div class="nm-bar-row"><span>${c.html(c.tr ? c.tr(label) : label)}</span><i class="nm-track ${missing ? "unknown" : ""}" aria-hidden="true"><i class="nm-bar-${i}" style="width:${width}%"></i></i><b>${c.html(missing ? (c.tr ? c.tr(missing) : missing) : c.qty(value))}</b></div>`;
      })
      .join("")}</div>`;
}
function history(c, e) {
  if (!e.history?.length) return "";
  const max = Math.max(0, ...e.history.map((d) => d.units));
  return `<div class="nm-history"><b>${label(c, "Sales on comparable weekdays")}</b><div>${e.history
    .map((d) => {
      const date = new Date(String(d.day) + "T12:00:00");
      const dateLabel = new Intl.DateTimeFormat(locale(c), {
        day: "numeric",
        month: "short",
      }).format(date);
      return `<div><b>${c.qty(d.units)}</b><span class="nm-history-column" aria-hidden="true"><i style="height:${max ? Math.max(0, (100 * d.units) / max) : 0}%"></i></span><small>${c.html(dateLabel)}</small></div>`;
    })
    .join("")}</div></div>`;
}
// Translate the structured recommendation at presentation time. Keep supplier names,
// product names and other shop-entered values outside the translation catalogue.
function reasonText(c, card) {
  if (!c.tr || !c.lang || ["en", "hi"].includes(c.lang)) return card.reason;
  const e = card.evidence;
  const text = (key, params) => c.tr(key, params);
  const u = label(c, unitName(card.unit, card.quantity));
  switch (card.action) {
    case "prices":
      return text("Enter purchase cost and selling price for this pack.");
    case "count":
      return text("Count needed: {location}.", {
        location: [
          e.shelf == null && text("Shelf"),
          e.godown == null && text("Godown"),
        ]
          .filter(Boolean)
          .join(" + "),
      });
    case "expiry":
      return e.expired
        ? text("{qty} expired units are excluded from usable stock.", {
            qty: c.qty(e.expired),
          })
        : text("{qty} units expire on {date}. Put this batch in front.", {
            qty: c.qty(e.expiry_quantity),
            date: e.next_expiry,
          });
    case "estimate":
      return text(
        "Too few days with available stock and bills. Estimate sales for {days} days.",
        { days: e.lead_days },
      );
    case "delivery": {
      const late = e.overdue;
      return late
        ? text(
            "{supplier} · {id}: {qty} {unit} still due from {date}. Confirm delivery before reordering.",
            {
              supplier: late.supplier,
              id: "PO-" + String(late.order_id).padStart(4, "0"),
              qty: c.qty(late.outstanding),
              unit: u,
              date: late.due,
            },
          )
        : card.reason;
    }
    case "refill":
      return text(
        "{shelf} usable on shelf and {back} in the godown. Move {move} towards {demand} expected by {date}. Moving stock costs ₹0.",
        {
          shelf: c.qty(e.usable_shelf),
          back: c.qty(e.usable_godown),
          move: c.qty(card.quantity),
          demand: c.qty(e.demand),
          date: e.through,
        },
      );
    case "buy":
    case "cash":
    case "trends": {
      let reason = text(
        "{stock} usable + {incoming} arriving by {date}; {demand} expected.",
        {
          stock: c.qty(e.usable),
          incoming: c.qty(e.incoming),
          date: e.through,
          demand: c.qty(e.demand),
        },
      );
      if (card.action === "trends")
        return reason + " " + text("Hold the supplier order.");
      if (card.action === "cash" && e.cap != null && e.order_cost > e.cap)
        reason +=
          " " + text("Per-order cap: {amount}.", { amount: c.money(e.cap) });
      return reason;
    }
    default:
      return card.reason;
  }
}

function why(c, card, feed) {
  const e = card.evidence;
  const demand =
    e.demand == null
      ? ""
      : `<p>${c.html(label(c, "Expected by {date}: {qty}", null, { date: e.through, qty: c.qty(e.demand) }))}. ${label(c, e.source === "setup" ? "Based on your product setup." : e.source === "adjustment" ? "Based on the shop’s adjusted estimate." : e.source === "history" ? "Based on comparable weekdays with saved bills." : "")}</p>`;
  const dateNote = e.date_note ? `<p>${c.html(e.date_note)}</p>` : "";
  const coverage =
    e.samples && Object.keys(e.samples).length
      ? Object.entries(e.samples)
          .map(([key, v]) => `${c.html(label(c, key))} ${c.qty(v)}`)
          .join(" · ")
      : "";
  const comp = e.comparison;
  const compare =
    comp?.after && comp?.before
      ? `<p>${c.html(label(c, "Units on comparable weekdays: {before} → {after} {unit}. Bill share: {oldShare}% → {newShare}%.", null, { before: c.qty(comp.before.units), after: c.qty(comp.after.units), unit: label(c, unitName(card.unit, comp.after.units)), oldShare: c.qty(comp.before.share), newShare: c.qty(comp.after.share) }))}</p>`
      : "";
  return `<details class="nm-why"><summary>${label(c, "Why this action")}${icon("down")}</summary><div><p>${c.html(reasonText(c, card))}</p>
    ${demand}${dateNote}${e.order_cost != null && (card.action === "buy" || card.action === "cash") ? `<p>${c.html(label(c, "{lots} supplier lots · {cost} total. {available} available after commitments.", null, { lots: c.qty(e.lots), cost: amount(c, e.order_cost), available: amount(c, e.available) }))}</p>` : ""}
    ${e.limited ? `<p>${label(c, "Limited matching sales history. Review the estimate before ordering.")}</p>` : ""}${coverage ? `<p>${label(c, "Recorded weekdays")}: ${coverage}.</p>` : ""}
    ${history(c, e)}${compare}${feed.sample_history && (e.history?.length || comp) ? `<p>${label(c, "These are example sales from the practice shop.")}</p>` : ""}</div></details>`;
}
function photoHistory(c, card, sampleHistory) {
  const history = card.evidence.history || [];
  if (history.length < 2) return "";
  const max = Math.max(...history.map((d) => d.units));
  const first = history[0].units,
    last = history[history.length - 1].units;
  return `<div class="nm-photo-trend" aria-label="${c.html(label(c, "Weekday sales: {first} → {last} {unit}", null, { first: c.qty(first), last: c.qty(last), unit: label(c, unitName(card.unit, last)) }))}"><small>${c.html(label(c, sampleHistory ? "Sample weekday sales" : "Weekday sales"))}</small>
    <div class="nm-photo-bars" aria-hidden="true">${history.map((d) => `<i style="height:${max ? (100 * d.units) / max : 0}%"></i>`).join("")}</div>
    <b>${c.qty(first)} → ${c.qty(last)} ${c.html(label(c, unitName(card.unit, last)))}</b></div>`;
}
function bookmarkLabel(c, saved, name) {
  return label(
    c,
    saved ? "Unsave {name} recommendation" : "Save {name} recommendation",
    null,
    { name },
  );
}
function post(c, card, index, feed) {
  const photo = photography(card.category),
    saved = Boolean(card.is_saved);
  return `<article class="nm-post${card.action === "refill" ? " nm-post--refill" : ""}" data-sku="${c.html(card.sku)}" data-post="${index}" tabindex="-1" aria-labelledby="nmPost${index}">
    <div class="nm-post-photo">${media(photo)}<div class="nm-photo-shade"></div>
      <div class="nm-post-top"><span class="nm-action-tag">${icon(actionMark(card))}${c.html(label(c, card.kind))}</span>
        <button type="button" data-save="${index}" aria-pressed="${saved}" aria-label="${c.html(bookmarkLabel(c, saved, card.name))}" title="${label(c, saved ? "Unsave recommendation" : "Save recommendation")}">${icon("bookmark", saved)}</button></div>
      <div class="nm-photo-caption nm-post-caption"><div><p title="${photo.illustration ? "Shop category" : "Department photography"}">${c.html(departmentName(c, card.category))} <span>·</span> <bdi>${c.html(card.pack)}</bdi></p><h3 id="nmPost${index}" dir="auto">${c.html(card.name)}</h3>
      <span class="nm-hero-advice">${c.html(advice(c, card))}</span></div>${photoHistory(c, card, feed.sample_history)}</div></div>
    <div class="nm-post-body"><div class="nm-post-foot"><button type="button" class="nm-btn nm-btn--solid" data-act="${index}">${c.html(c.tr ? c.tr(actionLabel(c, card)) : actionLabel(c, card))}${icon("arrow")}</button>
      ${card.action === "refill" ? `<span class="nm-post-note">${label(c, "₹0 to transfer")}</span>` : card.action === "buy" && card.evidence.order_cost != null ? `<span class="nm-post-note">${amount(c, card.evidence.order_cost)} ${label(c, "order")}</span>` : ""}</div>${graph(c, card)}${why(c, card, feed)}</div></article>`;
}
function welcome(c) {
  if (c.workspace === "shared") {
    return `<article class="nm-welcome"><div class="nm-welcome-art">${media(PHOTO.market)}<div class="nm-photo-shade"></div><div class="nm-photo-caption"><p>Shared shop · ${c.html(c.shopId)}</p><h2>${label(c, "Set up your first shelf.")}</h2></div></div>
    <div class="nm-welcome-body"><p>${label(c, "Add products and opening counts for this shared shop. To bring in existing records, choose a backup in Settings.")}</p>
    <div class="nm-welcome-actions">${command(c, "catalogue", "Choose shop products", { style: "solid", arrow: true })}${command(c, "shared-settings", "Open settings", { style: "light" })}${command(c, "fruit", "Try a fruit bill", { style: "light" })}</div></div></article>`;
  }
  return `<article class="nm-welcome"><div class="nm-welcome-art">${media(PHOTO.market)}<div class="nm-photo-shade"></div><div class="nm-photo-caption"><p>${label(c, "My shop")}</p><h2>${label(c, "Set up your first shelf.")}</h2></div></div>
    <div class="nm-welcome-body"><p>${label(c, "Choose the products you sell, then add your shelf and godown counts to get daily recommendations.")}</p>
    <div class="nm-welcome-actions">${command(c, "catalogue", "Choose shop products", { style: "solid", arrow: true })}${command(c, "shampoo", "Try the shampoo example", { style: "light" })}</div></div></article>
    <article class="nm-preview">${media(PHOTO.pantry)}<div><span class="nm-kicker">${label(c, "Practice shop")}</span><h3>${label(c, "Explore a stocked counter")}</h3><p>${label(c, "See recommendations calculated from sample inventory and bills.")}</p>
    ${command(c, "fruit", "Try a fruit bill", { style: "solid", arrow: true })}${command(c, "sample", "Explore sample feed", { style: "text", arrow: true })}</div></article>`;
}
function refillRef(c, card) {
  const key = card.pid + "/" + card.quantity;
  const refs = (c.state.feedRefills ||= {});
  return (refs[key] ||=
    globalThis.crypto?.randomUUID?.() ||
    "refill-" + Date.now() + "-" + Math.random().toString(36).slice(2));
}
async function runAction(c, card) {
  if (card.action === "refill") {
    await c.call("shop.refill", {
      pid: card.pid,
      quantity: card.quantity,
      reference: refillRef(c, card),
    });
    delete c.state.feedRefills[card.pid + "/" + card.quantity];
    c.notify(`Moved ${c.qty(card.quantity)} to the shelf. ₹0 spent.`);
    return c.render();
  }
  if (card.action === "delivery")
    return c.nav("buying", c.workspace, {
      deliveryId: card.evidence.overdue.order_id,
    });
  if (card.action === "cash") {
    delete c.state.focusPid;
    (c.state.planning ||= {}).buyTab = "Cash book";
    return c.nav("buying");
  }
  if (card.action === "buy")
    return c.nav("buy-review", c.workspace, { productId: card.pid });
  if (c.page === "department" && card.action === "trends") {
    c.state.pendingForecastPid = card.pid;
    return c.nav("predictions");
  }
  c.state.focusPid = card.pid;
  if (card.action === "estimate" || card.action === "trends")
    return c.nav("trends");
  c.state.stockAction = ["prices", "expiry", "count"].includes(card.action)
    ? card.action
    : "stock";
  return c.nav("stock");
}
function bind(c, feed, stories, empty) {
  const state = c.state;
  c.root.querySelectorAll("[data-feed-command]").forEach((el) => {
    el.onclick = () =>
      c.run(async () => {
        switch (el.dataset.feedCommand) {
          case "cash":
            delete state.focusPid;
            (state.planning ||= {}).buyTab = "Cash book";
            return c.nav("buying");
          case "new-bill":
            state.billTab = "counter";
            return c.nav("billing");
          case "catalogue":
            state.stockAction = "catalogue";
            return c.nav("stock");
          case "custom":
            state.stockAction = "add";
            return c.nav("stock");
          case "shampoo":
            return c.nav("today", "example");
          case "sample-counts":
            return c.nav("practice-billing", "sample");
          case "fruit":
            return c.nav("billing", "sample", { fruitPractice: true });
          case "mixed":
            return c.nav("billing", "sample", {
              newBill: true,
              mixedPractice: true,
            });
          case "sample":
            return c.nav("today", "sample");
          case "live":
            return c.nav("today", "live");
          case "shared-settings":
            return c.nav("settings");
          case "departments":
            if (globalThis.history.state?.departmentFrom === "today") return globalThis.history.back();
            return c.nav("today");
          case "all":
            state.feedFilter = "all";
            state.feedOffset = 0;
            return c.render();
          case "prev":
          case "next": {
            const step =
              el.dataset.feedCommand === "next" ? feed.limit : -feed.limit;
            state[c.page === "department" ? "departmentOffset" : "feedOffset"] = Math.max(0, feed.offset + step);
            await c.render();
            const first = document.querySelector("#view .nm-post");
            if (first) {
              first.focus({ preventScroll: true });
              first.scrollIntoView({ block: "start" });
            }
            return;
          }
        }
      });
  });
  c.root.querySelectorAll("[data-story]").forEach((trigger) => {
    trigger.onclick = () =>
      openStory(
        c,
        c.$(".nm-story"),
        stories,
        Number(trigger.dataset.story),
        empty,
        trigger,
      );
  });
  c.root.querySelectorAll("[data-filter]").forEach((el) => {
    el.onclick = () =>
      c.run(async () => {
        const mode = el.dataset.filter;
        if (mode === "seasonal") return c.nav("seasonal");
        state.feedFilter = mode;
        state.feedOffset = 0;
        return c.page !== "today" ? c.nav("today") : c.render();
      });
  });
  c.root.querySelectorAll("[data-act]").forEach((el) => {
    el.onclick = () =>
      c.run(() => runAction(c, feed.cards[Number(el.dataset.act)]));
  });
  c.root.querySelectorAll("[data-save]").forEach((el) => {
    el.onclick = () =>
      c.run(async () => {
        const card = feed.cards[Number(el.dataset.save)],
          saved = !card.is_saved;
        await c.call("shop.save", { pid: card.pid, kind: card.kind, saved });
        if (state.feedFilter === "saved") {
          await c.render();
          return;
        }
        card.is_saved = saved;
        el.innerHTML = icon("bookmark", saved);
        el.setAttribute("aria-pressed", String(saved));
        el.setAttribute("aria-label", bookmarkLabel(c, saved, card.name));
        el.title = label(
          c,
          saved ? "Unsave recommendation" : "Save recommendation",
        );
        feed.saved_total = Math.max(
          0,
          (feed.saved_total || 0) + (saved ? 1 : -1),
        );
        const count = c.$("[data-saved-count]");
        if (count)
          count.textContent = feed.saved_total ? String(feed.saved_total) : "";
      });
  });
}
/** Render into the detached route root; the shell installs it when all reads finish. */
export async function renderFeed(c) {
  const state = c.state,
    seasonal = c.page === "seasonal",
    department = c.page === "department",
    saved = !department && !seasonal && state.feedFilter === "saved",
    refills = !department && !seasonal && state.feedFilter === "refill";
  const offsetKey = department ? "departmentOffset" : "feedOffset";
  if (department && state.lastDepartment !== c.department) {
    state.lastDepartment = c.department;
    state.departmentOffset = 0;
  }
  const query = { limit: 4, offset: state[offsetKey] || 0, saved_only: saved };
  if (department) query.category = c.department;
  if (refills) query.kind = "Refill";
  const feed = await c.call("shop.feed", query);
  if (query.offset && !feed.cards.length) {
    state[offsetKey] = 0;
    return renderFeed(c);
  }
  const cards = feed.cards || [];
  const pageLinks =
    feed.offset > 0 || feed.offset + cards.length < feed.total
      ? `<div class="nm-paging">${feed.offset > 0 ? command(c, "prev", "Previous picks", { style: "light" }) : ""}<span>${c.html(label(c, "{first}–{last} of {total}", null, { first: c.qty(feed.offset + 1), last: c.qty(feed.offset + cards.length), total: c.qty(feed.total) }))}</span>${feed.offset + cards.length < feed.total ? command(c, "next", "More picks", { style: "light", arrow: true }) : ""}</div>`
      : "";
  if (department) {
    const name = departmentName(c, c.department);
    const group = feed.categories.find(cat => cat.name === c.department);
    c.root.innerHTML = `<section class="nm-feed nm-department-results" data-department-results aria-labelledby="departmentTitle">
      ${command(c, "departments", "Back to Today", {style: "light", left: "prev"})}
      <header class="nm-feed-head"><div><p class="nm-kicker">${label(c, "Shop recommendations")}</p>
      <h1 id="departmentTitle" tabindex="-1" dir="auto">${c.html(name)}</h1>
      <p class="nm-department-summary">${c.html(label(c, group?.products === 1 ? "{count} product in the shop" : "{count} products in the shop", null, {count: c.qty(group?.products ?? 0)}))}</p></div>
      <div class="nm-department-picture">${media(photography(c.department))}</div></header>
      ${cards.length ? `<div class="nm-posts">${cards.map((card, i) => post(c, card, i, feed)).join("")}</div>${pageLinks}`
        : `<div class="nm-no-posts">${icon("grid")}<h2>${label(c, "No current recommendations")}</h2>
          <p>${label(c, "New recommendations appear as your shop’s stock and sales change.")}</p></div>`}
      </section>`;
    bind(c, feed, [], false);
    return;
  }
  let calendar = state.seasonCue;
  if (seasonal) {
    calendar = await c.call("shop.seasonal", { limit: 24, days_ahead: 365 });
  } else if (!refills && calendar?.day !== feed.day) {
    calendar = await c.call("shop.seasonal", { limit: 1, compact: true });
    state.seasonCue = calendar;
  }
  const empty = !feed.products;
  const order = new Map(STARTER_STORIES.map((cat, i) => [cat.name, i]));
  const stories = empty
    ? STARTER_STORIES
    : [...feed.categories].sort(
        (a, b) => (order.get(a.name) ?? 99) - (order.get(b.name) ?? 99),
      );
  const date = new Date(feed.day + "T12:00:00");
  const dateLabel = new Intl.DateTimeFormat(locale(c), {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
  c.root.innerHTML = `<div class="nm-feed"><header class="nm-feed-head"><div><p class="nm-dateline">${c.html(dateLabel)}</p><h1>${seasonal ? label(c, "Season & festivals", "Mausam aur tyohaar") : label(c, "Today’s feed")}</h1></div>
    <div class="pred-entry-actions">${empty || seasonal ? "" : command(c, "new-bill", "New bill", { style: "header", left: "plus" })}</div></header>
    ${c.page === "today" ? forecastEntry(c) : ""}
    <div class="nm-feed-layout"><section class="nm-feed-main" aria-label="${label(c, "Shop recommendations")}">${c.page === "weather" ? "<div data-weather-mount></div>" : ""}${seasonal ? "" : storyRibbon(c, stories, empty)}
    <div class="nm-selectors" role="group" aria-label="${label(c, "Choose feed")}"><button type="button" data-filter="all" aria-pressed="${!saved && !seasonal && !refills}">${label(c, "For you", "Aapke liye")}</button>${empty ? "" : `<button type="button" data-filter="refill" aria-pressed="${refills}">${icon("refill")}${label(c, "Refill", "Shelf par rakhein")}</button>`}<button type="button" data-filter="saved" aria-pressed="${saved}">${icon("bookmark")}${label(c, "Saved", "Save kiye")} <small data-saved-count>${feed.saved_total || ""}</small></button>${seasonalTab(c, seasonal)}</div>
    ${seasonal ? '<div id="seasonSection"></div>' : refills ? "" : seasonalCue(c, calendar)}
    ${c.page === "today" && !refills ? "<div data-weather-mount></div>" : ""}
    ${
      seasonal
        ? ""
        : empty && !saved && !refills
          ? welcome(c)
          : `
      ${
        cards.length
          ? `<div class="nm-posts">${cards.map((card, i) => post(c, card, i, feed)).join("")}</div>${pageLinks}`
          : `<section class="nm-no-posts">${icon(saved ? "bookmark" : "grid")}<h2>${c.html(label(c, saved ? "No saved picks here" : "No current recommendations"))}</h2>
      <p>${c.html(label(c, saved ? "Save a recommendation with its bookmark. Saved picks appear here while the action is still relevant." : "New recommendations appear as your shop’s stock and sales change."))}</p>
      ${saved || refills ? command(c, "all", "Browse For you", { style: "light" }) : ""}</section>`
      }
      ${saved && feed.saved_stale ? `<p class="nm-stale">${feed.saved_stale} previously saved ${feed.saved_stale === 1 ? "action is" : "actions are"} no longer current.</p>` : ""}`
    }</section>
    ${cashSummary(c, feed)}</div>
    <dialog class="nm-story" aria-labelledby="nmStoryTitle"><div class="nm-story-stage"></div></dialog></div>`;
  if (c.page === "weather" || (!seasonal && !refills)) mountWeather(c, c.$("[data-weather-mount]"));
  if (seasonal) mountSeasonal(c, c.$("#seasonSection"), calendar);
  const cue = c.$("[data-season-cue]");
  if (cue)
    cue.onclick = () =>
      c.run(() => {
        const upcoming = calendar.festivals[0];
        state.seasonFestival = upcoming?.id || null;
        return c.nav("seasonal");
      });
  bindForecastEntry(c);
  bind(c, feed, stories, empty);
}
