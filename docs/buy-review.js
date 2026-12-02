import { icon } from "./icons.js";
import {localeTag} from "./languages.js";
import { words, stockUnit, forecastText, displayText } from "./operations-i18n.js";
import { alertArt } from "./alert-art.js";

const tr = (c, en, hi) => words(c,en,{},hi);
const known = (n) => typeof n === "number" && Number.isFinite(n);
const pictograms = {
  bottle: "bottle",
  case: "case",
  carton: "case",
  box: "case",
  cup: "cup",
  jar: "cup",
  piece: "piece",
};
const milli = (quantity) => Math.round(quantity * 1000);

export function linePaise(line) {
  const quantity = milli(line.quantity);
  const cost = line.quote[2];
  return Number((BigInt(quantity) * BigInt(cost) + 500n) / 1000n);
}

export function effectiveQuote(draft, pid, plan) {
  return draft.savedQuotes?.[pid] || plan.quote;
}

function units(c, value, unit) {
  if (!known(value)) return "—";
  return c.qty(value) + " " + stockUnit(c,unit,value);
}

function coverGraphic(c, p, through, unit) {
  const h = c.html,
    expected = p.demand;
  const groups = [
    ["in-stock", p.at_risk ? tr(c, "After expiry risk", "Expiry ke baad") : tr(c, "In stock", "Dukaan mein"), p.usable_through ?? p.usable],
    ["incoming", tr(c, "Due in time", "Samay par aayega"), p.incoming],
    ["short", tr(c, "Still needed", "Aur chahiye"), p.shortfall],
  ];
  const counted =
    unit !== "kg" &&
    groups.every(([, , n]) => Number.isInteger(n) && n >= 0) &&
    groups.reduce((total, [, , n]) => total + n, 0) <= 18;
  const maximum = Math.max(
    1,
    expected || 0,
    ...groups.map(([, , n]) => n || 0),
  );
  function row([key, label, n]) {
    let visual = "";
    if (known(n) && counted && n > 0) {
      const image = pictograms[unit] || "pack";
      visual = Array.from(
        { length: n },
        () =>
          `<img src="./img/item-${image}.svg" width="20" height="25" alt="">`,
      ).join("");
    } else if (known(n) && !counted) {
      const width = Math.round((1000 * n) / maximum) / 10;
      visual = `<svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="8" rx="2" class="br-track"/><rect width="${width}" height="8" rx="2" class="br-fill"/></svg>`;
    }
    const value = known(n) ? c.qty(n) : tr(c, "Unknown", "Maloom nahin");
    return `<div class="br-cover-row" data-cover="${key}" data-qty="${n ?? ""}"><span>${h(label)}</span><div class="br-marks" aria-hidden="true">${visual}</div><b>${h(value)}</b></div>`;
  }
  const day = new Intl.DateTimeFormat(localeTag(c.lang), {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(through + "T12:00:00Z"));
  const noIncoming = p.incoming === 0;
  const timing = `<div class="br-timing"><small>${h(words(c,"Through {date}",{date:day},"{date} tak"))}</small>${noIncoming ? `<small data-cover="incoming" data-qty="0">${h(groups[1][1])} · 0</small>` : ""}</div>`;
  const rows = groups.filter(([key]) => key !== "incoming" || !noIncoming);
  return `<figure class="br-coverage"><figcaption><div><span>${h(tr(c, "Expected sales", "Bikri ka andaza"))}</span><strong>${h(known(expected) ? units(c, expected, unit) : tr(c, "Estimate needed", "Andaza chahiye"))}</strong></div>${timing}</figcaption>${rows.map(row).join("")}</figure>`;
}

export function buyingCountPrompt(c, product) {
  if (!product || (product.shelf != null && product.godown != null)) return "";
  const h = c.html;
  const amount = value => value == null ? tr(c, "Count needed", "Ginti zaroori hai") : units(c, value, product.unit);
  return `<section class="buy-count-prompt"><strong><bdi>${h(product.name)}</bdi></strong>
    <div>${h(tr(c, "Shelf", "Shelf"))} · ${h(amount(product.shelf))} &nbsp; ${h(tr(c, "Godown", "Godown"))} · ${h(amount(product.godown))}</div>
    <div class="actions"><button type="button" class="primary" data-buy-count="${product.id}">${icon("count", 18)} ${h(tr(c, "Count stock", "Stock ginein"))}</button>
    ${c.workspace === "live" ? `<button type="button" data-buy-sample>${h(tr(c,"Use sample counts","Sample ginti istemaal karein"))}</button>` : ""}</div></section>`;
}

export function bindBuyingCounts(c, tab) {
  c.root.querySelectorAll("[data-buy-count]").forEach(button => {
    button.onclick = () => c.run(() => {
      const pid = Number(button.dataset.buyCount);
      delete c.state.returnToBilling;
      c.state.buyingReturn = {pid, tab};
      c.state.focusPid = pid;
      c.state.stockAction = "count";
      return c.nav("stock");
    });
  });
  c.root.querySelectorAll("[data-buy-sample]").forEach(button => {
    button.onclick = () => c.run(() => c.nav("practice-billing", "sample"));
  });
}

function navButtons(c) {
  return `<div class="br-nav"><button type="button" id="reviewBack">← ${c.html(c.reviewFrom === "today" ? tr(c, "Back to Today", "Aaj par lautain") : tr(c, "Back to alerts", "Alerts par lautain"))}</button>
    <button type="button" id="reviewAllBuying"><span class="buy-icon-label">${icon("order", 19)}<span>${c.html(tr(c, "All buying", "Saari kharidaari"))}</span></span></button></div>`;
}

function bindNavigation(c, s, pid) {
  c.$("#reviewBack").onclick = () =>
    c.nav(c.reviewFrom === "today" ? "today" : "alerts");
  c.$("#reviewAllBuying").onclick = () => {
    delete c.state.focusPid;
    s.buyTab = "Orders";
    s.pid = pid;
    return c.nav("buying");
  };
}

export function missingReview(c, s) {
  c.root.innerHTML = `<section id="buyReview" class="stack">${navButtons(c)}<div class="card"><h1>${c.html(tr(c, "Review buying", "Kharidaari dekhein"))}</h1><p>${c.html(tr(c, "This product is unavailable in this shop. Choose a current stock alert or open Buying.", "Is dukaan mein yeh product nahin mila. Maujooda alert ya Kharidaari kholein."))}</p></div></section>`;
  bindNavigation(c, s, null);
}

function sameProposal(a, b) {
  return (
    ["usable", "incoming", "demand", "shortfall", "quantity"].every(
      (key) => a.purchase[key] === b.purchase[key],
    ) &&
    a.purchase.overdue?.order_id === b.purchase.overdue?.order_id &&
    a.forecast.through === b.forecast.through &&
    a.quote.every((value, i) => value === b.quote[i])
  );
}

function blockedReason(c, product, p, stale) {
  if (stale)
    return tr(
      c,
      "The selected purchase draft has changed at another counter. Open Buying and reload the saved order.",
      "Doosre counter par draft badal gaya. Kharidaari mein saved order dobara kholein.",
    );
  if (p.overdue)
    return tr(
      c,
      `PO-${p.overdue.order_id} has an overdue delivery. Check the outstanding goods before adding another order.`,
      `PO-${p.overdue.order_id} ki delivery late hai. Naya order jodne se pehle baaki maal jaanchein.`,
    );
  if (p.usable == null)
    return tr(
      c,
      "Count shelf and godown stock before calculating a purchase.",
      "Kharidaari se pehle shelf aur godown ki ginti karein.",
    );
  if (p.demand == null)
    return tr(
      c,
      "A sales estimate is needed to suggest a purchase. You can enter a manual order in Buying.",
      "Salaah ke liye bikri ka andaza chahiye. Kharidaari mein apna order daal sakte hain.",
    );
  if (!product.prices_set)
    return tr(
      c,
      "Set the product’s purchase cost and selling price in Stock.",
      "Stock mein khareed aur bikri ka daam set karein.",
    );
  if (!p.shortfall && p.timing_gap) return tr(c,"Review the delivery date before placing another order.","Agla order dene se pehle delivery ki tareekh dekhein.");
  if (!p.shortfall)
    return tr(
      c,
      "Available stock and on-time deliveries cover the expected sales. No extra supplier packs are needed.",
      "Stock aur samay par aane wala maal bikri ke liye kaafi hai. Aur supplier pack nahin chahiye.",
    );
  return "";
}

export function renderBuyReview(c, s, d, draft, product, plan) {
  const { purchase: p, forecast } = plan,
    h = c.html,
    pid = product.id;
  const art = alertArt(product);
  const quote = effectiveQuote(draft, pid, plan),
    lot = quote[1] / 1000;
  const previous = draft.lines.find((line) => line.pid === pid);
  const proposed =
    p.shortfall == null ? null : Math.ceil(milli(p.shortfall) / quote[1]);
  const saved = d.orders.find((order) => order.id === draft.id);
  const stale =
    draft.id != null &&
    (!saved || saved.state !== "draft" || saved.version !== draft.version);
  const blocked = blockedReason(c, product, p, stale);
  const original = previous ? milli(previous.quantity) / quote[1] : proposed;
  const initial =
    Number.isSafeInteger(original) && original > 0 ? original : "";
  const otherTotal = draft.lines
    .filter((line) => line.pid !== pid)
    .reduce((sum, line) => sum + linePaise(line), 0);
  const lotSummary =
    p.shortfall > 0 && lot === 1
      ? words(c,"{quantity} needed before delivery.",{quantity:units(c,p.shortfall,product.unit)},"Delivery se pehle {quantity} chahiye.")
      : p.shortfall > 0 && proposed != null
        ? words(c,proposed===1?"{short} short. {lots} supplier pack brings {quantity}.":"{short} short. {lots} supplier packs bring {quantity}.",{
          short:units(c,p.shortfall,product.unit), lots:c.qty(proposed), quantity:units(c,proposed*quote[1]/1000,product.unit),
        },"{short} kam. {lots} supplier pack mein {quantity} aayega.")
        : "";
  const quoteChanged =
    previous && !previous.quote.every((v, i) => quote[i] === v);
  const oldTerms = quoteChanged
    ? `<p class="br-changed">${h(tr(c, "The supplier quote changed. Your earlier draft line used ", "Supplier quote badal gaya. Aapke purane draft mein "))}${h(units(c, previous.quote[1] / 1000, product.unit))} / ${h(tr(c, "pack", "pack"))} · ${h(c.money(previous.quote[2] / 100))} / ${h(product.unit)}. ${h(tr(c, "Review the current terms before updating this line.", "Line badalne se pehle nayi shartein dekhein."))}</p>`
    : "";
  const maxLots = Math.floor(100000000000000 / quote[1]);
  const existing = previous
    ? `<p class="muted">${h(tr(c, "Already in this draft", "Is draft mein pehle se"))} · ${h(units(c, previous.quantity, product.unit))}.</p>`
    : "";
  c.root.innerHTML = `<section id="buyReview">${navButtons(c)}<header class="br-heading"><p>${h(tr(c, "Review buying", "Kharidaari dekhein"))}</p><div class="br-identity">
    <img src="${h(art.src)}" alt="${h(art.alt)}" width="78" height="78"><div><h1><bdi>${h(product.name)}</bdi></h1><span><bdi>${h(product.pack_size)}</bdi> · <bdi dir="ltr">SKU ${h(product.sku)}</bdi></span></div></div></header>
    ${buyingCountPrompt(c, product)}
    ${coverGraphic(c, p, forecast.through, product.unit)}
    ${p.date_note ? `<p class="notice">${h(p.date_note)}</p>` : ""}
    <section class="card br-order"><h2 class="buy-section-heading"><span class="buy-section-icon">${icon("order", 21)}</span><span>${h(tr(c, "Supplier order", "Supplier ka order"))}</span></h2>
    ${blocked ? `<p class="br-decision">${h(blocked)}</p>` : `<p class="br-decision">${h(lotSummary)}</p>`}
    <p>${h(tr(c, "One supplier pack", "Ek supplier pack"))} · <b>${h(units(c, lot, product.unit))}</b>${product.prices_set ? ` · ${h(c.money(quote[2] / 100))} / ${h(product.unit)}` : ""}</p>
    ${existing}${oldTerms}
    ${
      blocked
        ? (!stale && !p.overdue && product.prices_set && (p.usable == null || p.demand == null) ? `<button type="button" id="reviewManual">${h(tr(c,"Create a manual order","Apna order banayein"))}</button>` : "")
        : `<form id="reviewPurchase" class="stack"><label for="reviewLots">${h(tr(c, "Supplier packs for this draft", "Is draft ke supplier packs"))}</label><div class="br-stepper"><button type="button" id="reviewLess" aria-label="${h(tr(c, "Remove one supplier pack", "Ek supplier pack ghataayein"))}">−</button><input id="reviewLots" name="lots" type="number" inputmode="numeric" min="1" max="${maxLots}" step="1" value="${initial}" required><button type="button" id="reviewMore" aria-label="${h(tr(c, "Add one supplier pack", "Ek supplier pack badhaayein"))}">+</button></div>
    <div class="br-quote"><div><small>${h(tr(c, "Order quantity", "Order ki ginti"))}</small><strong id="reviewQuantity"></strong></div><div><small>${h(tr(c, "Purchase cost", "Khareed ki laagat"))}</small><strong id="reviewOutlay"></strong></div></div>
    <div id="reviewBudget" class="br-budget" aria-live="polite"></div>
    <button id="reviewToDraft" class="primary"><span class="buy-icon-label">${icon(previous ? "save" : "add", 19)}<span>${h(previous ? tr(c, "Update purchase draft", "Kharidaari draft badlein") : tr(c, "Add to purchase draft", "Kharidaari draft mein jodein"))}</span></span></button></form>`
    }</section>
    ${blocked ? `<div class="br-budget"><small>${h(tr(c, "Available after bills and reserve", "Bill aur reserve ke baad"))}</small><strong>${h(c.money(d.funds.available))}</strong></div>` : ""}
    <details class="br-basis"><summary>${h(tr(c, "How sales were estimated", "Bikri ka andaza kaise bana"))}</summary><p>${h(forecastText(c,forecast))}</p></details></section>`;
  bindNavigation(c, s, pid);
  bindBuyingCounts(c, "Orders");
  const manual = c.$("#reviewManual");
  if (manual) manual.onclick = () => {
    s.buyTab = "Orders";
    s.pid = pid;
    return c.nav("buying");
  };
  if (blocked) return;
  const input = c.$("#reviewLots");
  function preview() {
    const n = input.valueAsNumber;
    const quantityMilli = n * quote[1];
    const valid =
      Number.isSafeInteger(n) &&
      n > 0 &&
      n <= maxLots &&
      Number.isSafeInteger(quantityMilli);
    c.$("#reviewLess").disabled = !(n > 1);
    c.$("#reviewMore").disabled = n >= maxLots;
    const line = valid
      ? {
          pid,
          name: quote[0],
          sku: product.sku,
          unit: product.unit,
          quantity: quantityMilli / 1000,
          quote,
        }
      : null;
    const amount = line ? linePaise(line) : null;
    const whole = amount == null ? null : (amount + otherTotal) / 100;
    c.$("#reviewQuantity").textContent = line
      ? units(c, line.quantity, product.unit)
      : "—";
    c.$("#reviewOutlay").textContent =
      amount == null ? "—" : c.money(amount / 100);
    const funds = d.funds;
    const available = c.money(funds.available);
    const over =
      whole != null &&
      (whole > funds.available || (funds.cap != null && whole > funds.cap));
    let detail =
      tr(c, "Draft total", "Draft ka kul") +
      " " +
      (whole == null ? "—" : c.money(whole));
    if (funds.cap != null)
      detail +=
        " · " + tr(c, "Order cap", "Order ki seema") + " " + c.money(funds.cap);
    if (over)
      detail +=
        " · " +
        tr(c, "Above the approval budget", "Manzoori ke budget se zyada");
    else if (!funds.owner_ready)
      detail +=
        " · " +
        tr(
          c,
          "Set up Cash book before approval",
          "Manzoori se pehle Cash book set karein",
        );
    else if (whole != null)
      detail +=
        " · " +
        c.money(funds.available - whole) +
        " " +
        tr(c, "left after approval", "manzoori ke baad baaki");
    c.$("#reviewBudget").innerHTML =
      `<small>${h(tr(c, "Available after bills and reserve", "Bill aur reserve ke baad"))}</small><strong>${h(available)}</strong><p>${h(detail)}</p>`;
    c.$("#reviewToDraft").disabled =
      !valid || amount + otherTotal > 100000000000000;
    return line;
  }
  input.oninput = preview;
  function adjust(delta) {
    const value = Number.isFinite(input.valueAsNumber)
      ? Math.trunc(input.valueAsNumber)
      : 0;
    input.value = String(Math.max(1, Math.min(maxLots, value + delta)));
    preview();
  }
  c.$("#reviewLess").onclick = () => adjust(-1);
  c.$("#reviewMore").onclick = () => adjust(1);
  preview();
  c.submit("#reviewPurchase", async () => {
    const line = preview();
    if (!line || linePaise(line) + otherTotal > 100000000000000) return;
    const [fresh, current] = await Promise.all([
      c.call("plan.suggestion", { pid }),
      c.call("plan.overview"),
    ]);
    const latest = current.items.find((candidate) => candidate.id === pid);
    const savedVersion = current.orders.find((order) => order.id === draft.id);
    const draftChanged =
      draft.id != null &&
      (!savedVersion ||
        savedVersion.state !== "draft" ||
        savedVersion.version !== draft.version);
    const fundsChanged = ["available", "cap", "owner_ready"].some(
      (key) => current.funds[key] !== d.funds[key],
    );
    if (c.signal.aborted) return;
    if (
      !latest ||
      latest.sku !== product.sku ||
      latest.pack_size !== product.pack_size ||
      !latest.prices_set ||
      draftChanged ||
      fundsChanged ||
      !sameProposal(plan, fresh)
    ) {
      c.notify(
        tr(
          c,
          "Stock or order terms changed. Review the updated figures.",
          "Stock ya order ki shartein badli hain. Naye aankde dekhein.",
        ),
      );
      await c.render();
      return;
    }
    const existingIndex = draft.lines.findIndex((row) => row.pid === pid);
    if (existingIndex === -1) draft.lines.push(line);
    else draft.lines[existingIndex] = line;
    draft.dirty = true;
    s.pid = pid;
    s.buyTab = "Orders";
    s.reviewNote = words(c,"{product} · {quantity} in the purchase draft · {amount}. Review the supplier and delivery date before saving.",{
      product:displayText(c,product.name),quantity:units(c,line.quantity,product.unit),amount:c.money(linePaise(line)/100),
    },"{product} · {quantity} kharidaari draft mein hain · {amount}. Save se pehle supplier aur delivery ki tareekh dekhein.");
    await c.nav("buying");
  });
}
