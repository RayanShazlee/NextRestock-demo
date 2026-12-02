import { words, stockUnit } from "./operations-i18n.js";
import { formatMoney, formatQuantity, localeTag } from "./i18n.js";
// Quantitative alert graphics. All lengths share a scale within each chart.
const known = (n) => typeof n === "number" && Number.isFinite(n);
const pluralRules = new Map();
const dateFormats = new Map();
function singular(c, value) {
  const tag = localeTag(c.lang);
  if (!pluralRules.has(tag)) pluralRules.set(tag, new Intl.PluralRules(tag));
  return pluralRules.get(tag).select(value) === "one";
}
function amount(c, n) {
  return known(n) ? (c.qty ? c.qty(n) : formatQuantity(c.lang, n)) : "—";
}
export function alertMeasure(c, value, unit) {
  if (!known(value)) return "—";
  return (
    amount(c, value) +
    (unit ? " " + stockUnit(c, unit, singular(c, value) ? 1 : value) : "")
  );
}
const pick = (c, en, hi) => words(c, en, {}, hi);
const dec = (n) => Number(n.toFixed(3));
const hues = {
  shelf: "#267461",
  incoming: "#4383a1",
  gap: "#c14e30",
  reserve: "#d4a03c",
  waiting: "#b4c2c3",
};
export function alertDate(c, day, includeWeekday = false) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "—";
  const value = new Date(day + "T12:00:00Z");
  if (isNaN(value.getTime()) || value.toISOString().slice(0, 10) !== day)
    return "—";
  const tag = localeTag(c.lang),
    key = tag + ":" + includeWeekday;
  if (!dateFormats.has(key)) {
    const options = { day: "numeric", month: "short", timeZone: "UTC" };
    if (includeWeekday) options.weekday = "short";
    dateFormats.set(key, new Intl.DateTimeFormat(tag, options));
  }
  return dateFormats.get(key).format(value);
}
const severityLevels = ["critical", "warning", "info"];

export function priorityPlot(c, rows, selected, mode) {
  const h = c.html;
  const labels = [
    pick(c, "Urgent", "Zaroori"),
    pick(c, "Attention", "Dhyaan dein"),
    pick(c, "Check", "Jaanch"),
  ];
  const counts = severityLevels.map(
    (level) => rows.filter((r) => r.severity === level).length,
  );
  const colors = ["#fc9175", "#f1bb5f", "#83cbd7"];
  const total = rows.length;
  let offset = 0;
  const arcs = counts
    .map((n, i) => {
      if (!n) return "";
      const start = offset;
      const length = (100 * n) / total;
      offset += length;
      return `<circle cx="54" cy="54" r="44" pathLength="100" fill="none" stroke="${colors[i]}" stroke-width="11" stroke-dasharray="${dec(length)} 100" stroke-dashoffset="${dec(-start)}" transform="rotate(-90 54 54)"/>`;
    })
    .join("");
  const countLabel =
    mode === "snoozed"
      ? pick(c, "Snoozed", "Baad mein")
      : mode === "new"
        ? pick(c, "Unread", "Naye")
        : pick(c, "Open", "Khule");
  return `<div class="av-priorities"><div class="av-donut"><svg aria-hidden="true" viewBox="0 0 108 108"><circle cx="54" cy="54" r="44" fill="none" stroke="#426457" stroke-width="11"/>${arcs}</svg><div><strong>${amount(c, total)}</strong><small>${h(countLabel)}</small></div></div><div class="av-priority-keys" role="group" aria-label="${h(pick(c, "Filter by priority", "Priority se chunein"))}">${severityLevels.map((level, i) => `<button type="button" data-priority="${level}" aria-pressed="${selected === level}" ${!counts[i] && selected !== level ? "disabled" : ""}><i class="av-key av-${level}" aria-hidden="true"></i><span>${h(labels[i])}</span><b>${amount(c, counts[i])}</b></button>`).join("")}</div></div>`;
}

// Use SVG presentation attributes so offline Android's packaged CSP can render the same charts.
function meter(parts, maximum, marker = null) {
  const full = Math.max(maximum, 0.001);
  const x = (n) => dec(2 + (296 * Math.max(0, Math.min(n, full))) / full);
  let pos = 0;
  let rects =
    '<rect x="2" y="7" width="296" height="15" rx="4" fill="#e0e5dd"/>';
  for (const [value, color, striped] of parts) {
    if (!known(value) || value <= 0) continue;
    const a = x(pos),
      b = x(pos + value);
    pos += value;
    rects += `<rect x="${a}" y="7" width="${dec(b - a)}" height="15" fill="${color}"/>`;
    if (striped) {
      // Bounded by the width of the bar, regardless of the quantity being graphed.
      for (let t = a + 4; t < b - 3; t += 8) {
        rects += `<path d="M${dec(t)} 20l3 -11" stroke="#fff" opacity=".65" stroke-width="1.4"/>`;
      }
    }
  }
  if (known(marker)) {
    const t = x(marker);
    rects += `<path d="M${t} 3v22" stroke="#182f29" stroke-width="2.4"/><path d="m${dec(t - 3.6)} 2h7.2l-3.6 4z" fill="#182f29"/>`;
  }
  return `<svg class="av-meter" aria-hidden="true" viewBox="0 0 300 27" preserveAspectRatio="none">${rects}</svg>`;
}

function legend(c, items) {
  return `<div class="av-legend">${items
    .map(([cls, label, value, cover, quantity]) => {
      const group = cover
        ? ` data-cover="${cover}" data-qty="${known(quantity) ? quantity : ""}"`
        : "";
      return `<span${group}><i class="av-key av-${cls}" aria-hidden="true"></i>${c.html(label)} <b>${c.html(value)}</b></span>`;
    })
    .join("")}</div>`;
}
function panel(c, title, value, caption, graph, keys = "", variant = "") {
  return `<figure class="av-panel ${variant}"><figcaption><span>${c.html(title)}</span><strong>${c.html(value)}</strong></figcaption>${graph}${keys}${caption ? `<div class="av-caption">${c.html(caption)}</div>` : ""}</figure>`;
}
function stockUnitIcon(unit) {
  return (
    {
      bottle: "bottle",
      pack: "pack",
      jar: "cup",
      cup: "cup",
      case: "case",
      carton: "case",
      box: "case",
      piece: "piece",
    }[unit] || null
  );
}
function locationPair(c, r) {
  const shelf = pick(c, "Shelf", "Shelf"),
    back = pick(c, "Godown", "Godown");
  const unit = r.unit || "";
  const places = [
    [shelf, r.shelf],
    [back, r.godown],
  ];
  const icon = stockUnitIcon(unit);
  const showIcons =
    icon &&
    places.every(
      ([, v]) => v === null || (Number.isInteger(v) && v >= 0 && v <= 6),
    );
  function tile(label, value) {
    let visual, tally;
    if (!known(value)) {
      visual = '<div class="av-unmeasured" aria-hidden="true">?</div>';
      tally = pick(c, "Count needed", "Ginti karein");
    } else {
      tally = alertMeasure(c, value, unit);
      if (showIcons) {
        visual = `<div class="av-shelf-pictures" aria-hidden="true">${value ? Array.from({ length: value }, () => `<img src="./img/item-${icon}.svg" alt="">`).join("") : "<i></i>"}</div>`;
      } else {
        visual = meter(
          [[value, hues.shelf]],
          Math.max(1, r.shelf || 0, r.godown || 0),
        );
      }
    }
    return `<div><small>${c.html(label)}</small>${visual}<strong>${c.html(tally)}</strong></div>`;
  }
  return `<figure class="av-locations" aria-label="${c.html(pick(c, "Stock by location", "Jagah ke hisaab se stock"))}">${places.map(([l, v]) => tile(l, v)).join("")}</figure>`;
}
function shelfPlot(c, r) {
  const t = r.threshold,
    s = r.shelf,
    unit = r.unit || "";
  const maximum = Math.max(s, t) * 1.25 || 1;
  const icon = stockUnitIcon(unit);
  let pictures = "";
  if (icon && Number.isInteger(s) && s > 0 && s <= 8 && maximum <= 12) {
    const images = Array.from({ length: s }, (_, i) => {
      const x = dec(2 + ((i + 0.5) * 296) / maximum - 10);
      return `<image href="./img/item-${icon}.svg" x="${x}" y="1" width="20" height="28"/>`;
    }).join("");
    pictures = `<svg class="av-counted-stock" viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true">${images}</svg>`;
  }
  return panel(
    c,
    pick(c, "On the shelf", "Shelf par"),
    alertMeasure(c, s, unit),
    words(
      c,
      "Godown {quantity}",
      { quantity: alertMeasure(c, r.godown, unit) },
      "Godown {quantity}",
    ),
    pictures + meter([[s, hues.shelf]], maximum, t),
    legend(c, [
      ["shelf", pick(c, "Shelf", "Shelf"), amount(c, s)],
      ["mark", pick(c, "Minimum", "Seema"), amount(c, t)],
    ]),
  );
}
// Silhouettes trace the bundled shop illustrations. A hatch means stock is still
// on its way. Empty outlines represent demand for which no stock is available.
const silhouettes = {
  pack: "M4 3l3 1 3-1 3 1 3-1 3 1 3-1 3 1 3-1-1 6 2 24 1 4-4-1-3 1-3-1-3 1-3-1-3 1-3-1-4 1 1-6 1-21z",
  bottle:
    "M12 2h8v6h-1v2c0 3 6 4 6 9v15q0 4-4 4H11q-4 0-4-4V19c0-5 6-6 6-9V8h-1z",
  cup: "M3 13q0-4 13-4t13 4l-4 20q-9 6-18 0z",
  case: "M2 13l17-7 11 5-1 20-16 7-11-7z",
  piece: "M6 11l14-5 7 4v23l-14 5-7-5z",
  unit: "M16 6a14 14 0 1 1 0 28 14 14 0 1 1 0-28z",
};
const countableShapes = new Map(
  Object.entries({
    pack: "pack",
    pouch: "pack",
    bag: "pack",
    bottle: "bottle",
    jar: "cup",
    cup: "cup",
    case: "case",
    carton: "case",
    box: "case",
    piece: "piece",
    bar: "unit",
    bunch: "unit",
    roll: "unit",
    tube: "unit",
    tin: "unit",
    can: "unit",
  }),
);

export function demandPictures(unit, usable, incoming, gap, expected) {
  const shape = countableShapes.get(unit);
  if (
    !shape ||
    !Number.isInteger(expected) ||
    expected < 1 ||
    expected > 12 ||
    ![usable, incoming, gap].every(
      (value) => Number.isInteger(value) && value >= 0,
    ) ||
    usable + incoming + gap !== expected
  )
    return "";

  function picture(state) {
    const attrs = `class="av-demand-unit" data-slot="${state}"`;
    if (state === "in-stock" && shape !== "unit") {
      return `<img ${attrs} src="./img/item-${shape}.svg" alt="">`;
    }
    const hatch =
      state === "incoming"
        ? '<path class="av-hatch" d="m10 23 6-8m-4 14 9-12m-4 12 5-7"/>'
        : "";
    return `<svg ${attrs} viewBox="0 0 32 40" aria-hidden="true" focusable="false"><path class="av-outline" d="${silhouettes[shape]}"/>${hatch}</svg>`;
  }
  return `<div class="av-demand-pictures" aria-hidden="true">${picture("in-stock").repeat(usable)}${picture("incoming").repeat(incoming)}${picture("short").repeat(gap)}</div>`;
}

export function demandPlot(c, r) {
  const hasLocations = "shelf" in r || "godown" in r;
  const current = !hasLocations
    ? r.usable
    : known(r.shelf) && known(r.godown)
      ? dec(r.shelf + r.godown)
      : null;
  const incoming = r.incoming,
    expected = r.demand;
  const usable = known(current) && known(r.usable_through) ? r.usable_through : current;
  const measured = [usable, incoming, expected].every(
    (value) => known(value) && value >= 0,
  );
  const gap = measured ? Math.max(0, dec(expected - usable - incoming)) : null;
  const unknown = pick(c, "Unknown", "Maloom nahin");
  const keys = [
    [
      "shelf",
      r.at_risk ? pick(c,"After expiry risk","Expiry ke baad") : pick(c, "In stock", "Stock"),
      known(usable)
        ? amount(c, usable)
        : pick(c, "Count needed", "Ginti karein"),
      "in-stock",
      usable,
    ],
    [
      "incoming",
      pick(c, "On time", "Samay par"),
      known(incoming) ? amount(c, incoming) : unknown,
      "incoming",
      incoming,
    ],
    [
      "gap",
      pick(c, "Short", "Kami"),
      known(gap) ? amount(c, gap) : unknown,
      "short",
      gap,
    ],
  ];
  const expectedLabel = pick(c, "Expected sales", "Bikri ka andaza");
  const pictures = demandPictures(r.unit, usable, incoming, gap, expected);
  const bar =
    !pictures && measured
      ? meter(
          [
            [usable, hues.shelf],
            [incoming, hues.incoming],
            [gap, hues.gap, true],
          ],
          Math.max(expected, usable + incoming),
          expected,
        )
      : "";
  return panel(
    c,
    expectedLabel,
    known(expected)
      ? alertMeasure(c, expected, r.unit)
      : pick(c, "Estimate needed", "Andaza chahiye"),
    r.through
      ? words(
          c,
          "Through {date}",
          { date: alertDate(c, r.through) },
          "Is din tak {date}",
        )
      : "",
    pictures || bar,
    legend(c, keys),
    pictures ? "av-counted-demand" : "",
  );
}
function deliveryPlot(c, r) {
  const d = r.delivery;
  if (!d) return "";
  const rows = d.lines
    .map((line) => {
      const values =
        amount(c, line.received) +
        " / " +
        alertMeasure(c, line.ordered, line.unit);
      return `<div class="av-del-line"><div><span><bdi>${c.html(line.name)}</bdi>${line.pack_size ? ` · <bdi>${c.html(line.pack_size)}</bdi>` : ""}</span><b>${c.html(values)}</b></div>${meter(
        [
          [line.received, hues.shelf],
          [line.outstanding, hues.waiting, true],
        ],
        line.ordered,
      )}</div>`;
    })
    .join("");
  const days = words(
    c,
    singular(c, d.days_overdue) ? "{count} day" : "{count} days",
    { count: amount(c, d.days_overdue) },
    "{count} din",
  );
  const lines = words(
    c,
    singular(c, d.outstanding_line_count)
      ? "{count} line outstanding"
      : "{count} lines outstanding",
    { count: amount(c, d.outstanding_line_count) },
    "{count} lines baaki",
  );
  const due = words(
    c,
    "Due {date}",
    { date: alertDate(c, d.due_day) },
    "Tareekh {date}",
  );
  return panel(
    c,
    pick(c, "Delivery overdue", "Delivery mein deri"),
    days,
    due + " · " + lines,
    rows,
    legend(c, [
      ["shelf", pick(c, "Received", "Mila"), ""],
      ["waiting", pick(c, "Outstanding", "Baaki"), ""],
    ]),
  );
}
function budgetPlot(c, r) {
  const b = r.budget;
  if (
    !b?.owner_ready ||
    ![b.cash, b.bills_due, b.committed, b.reserve, b.shortfall].every(known)
  )
    return "";
  const money = (n) => (c.money ? c.money(n) : formatMoney(c.lang, n));
  const needed = b.bills_due + b.committed + b.reserve;
  const base = Math.max(1, Math.max(0, b.cash), needed);
  const keys = [
    [
      "shelf",
      pick(c, "Supplier bills", "Supplier ke bill"),
      money(b.bills_due),
    ],
    ["incoming", pick(c, "Orders", "Order"), money(b.committed)],
    ["reserve", pick(c, "Reserve", "Reserve"), money(b.reserve)],
    ["mark", pick(c, "Cash", "Cash"), money(b.cash)],
  ];
  return panel(
    c,
    pick(c, "Budget shortfall", "Budget ki kami"),
    money(b.shortfall),
    "",
    meter(
      [
        [b.bills_due, hues.shelf],
        [b.committed, hues.incoming],
        [b.reserve, hues.reserve],
      ],
      base,
      Math.max(b.cash, 0),
    ),
    legend(c, keys),
  );
}
export function alertPlot(c, r, compact = false) {
  if (r.kind === "overdue_delivery") return deliveryPlot(c, r);
  if (r.kind === "budget") return budgetPlot(c, r);
  if (r.pid == null) return "";
  if (!known(r.shelf) || !known(r.godown)) return locationPair(c, r);
  if (r.kind === "expiry") {
    const usable = dec(r.shelf + r.godown),
      expired = r.quantity;
    return panel(
      c,
      pick(c, "Past expiry", "Expiry nikal gayi"),
      alertMeasure(c, expired, r.unit),
      "",
      meter(
        [
          [usable, hues.shelf],
          [expired, hues.gap, true],
        ],
        usable + expired,
      ),
      legend(c, [
        ["shelf", pick(c, "Usable", "Use kar sakte hain"), amount(c, usable)],
        ["gap", pick(c, "Expired", "Expired"), amount(c, expired)],
      ]),
    );
  }
  const insufficient =
    known(r.demand) &&
    known(r.incoming) &&
    r.demand > dec(r.shelf + r.godown + r.incoming);
  if (r.kind === "order_shortfall") return demandPlot(c, r);
  if (
    known(r.threshold) &&
    ["empty_shelf", "low_shelf", "out_of_stock"].includes(r.kind)
  ) {
    return shelfPlot(c, r) + (insufficient && !compact ? demandPlot(c, r) : "");
  }
  if (r.kind === "out_of_stock" && insufficient) return demandPlot(c, r);
  return locationPair(c, r);
}

export function alertDelta(c, item) {
  if (
    item.kind === "order_shortfall" &&
    known(item.demand) &&
    known(item.shelf) &&
    known(item.godown) &&
    known(item.incoming)
  ) {
    const gap = Math.max(
      0,
      dec(item.demand - item.shelf - item.godown - item.incoming),
    );
    return words(
      c,
      "{quantity} short before delivery",
      { quantity: alertMeasure(c, gap, item.unit) },
      "{quantity} delivery tak kam",
    );
  }
  if (item.kind === "low_shelf" && known(item.threshold) && known(item.shelf)) {
    const gap = dec(item.threshold - item.shelf);
    return gap > 0
      ? words(
          c,
          "{quantity} below minimum",
          { quantity: alertMeasure(c, gap, item.unit) },
          "{quantity} seema se kam",
        )
      : pick(c, "At the shelf minimum", "Shelf seema par");
  }
  if (item.kind === "forecast_refill" && known(item.quantity)) {
    return words(
      c,
      "Refill {quantity}",
      { quantity: alertMeasure(c, item.quantity, item.unit) },
      "Shelf par rakhein {quantity}",
    );
  }
  return "";
}
