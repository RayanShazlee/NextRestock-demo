import {bindBarcodeCamera} from "./barcode-scanner.js";
import {matchScannedProducts, readScaleLabel} from "./barcode-match.js";
import { icon } from "./icons.js";
import { words, copy, stockUnit, categoryName, displayText } from "./operations-i18n.js";
// The basket is a draft. Only the final cash confirmation or verified UPI flow posts a sale.
import {
  openTillDrafts,
  tillControls,
  tillLines,
  tillReview,
} from "./till-drafts.js";
import { productGlyph, productPhoto } from "./pos-art.js";
import { discountBasisPoints, pricingCommit, pricingRows, inclusiveTaxRows } from "./pos-pricing.js";
import { mountCustomerFields, mountTenderForm } from "./tender-form.js";
import { bindCheckout, startUpiCheckout, checkoutActions, collectsUpi, mountReceipt } from "./upi-ui.js";
import { unpaidBill } from "./receipt.js";
import { stockResolution } from "./pos-stock.js";

const pageSize = 24;
const normalized = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLowerCase();
const categoryOf = (p) => p.category?.trim() || "Uncategorised";
const fruit = (category) => /\bfruits?\b/i.test(category);
const shelfOf = (p) =>
  Object.hasOwn(p, "usable_shelf") ? p.usable_shelf : p.shelf;
const linesOf = (cart) =>
  Object.entries(cart).map(([pid, qty]) => [Number(pid), qty]);
const emptyQuote = () => ({ lines: [], total: 0 });
const errorText = (error) => error?.message || String(error);
const phrase = (c, en, hi) => words(c,en,{},hi);

export function indexCatalogue(products) {
  return products.map((p) => ({
    product: p,
    category: categoryOf(p),
    text: normalized(
      [
        p.name,
        p.sku,
        p.barcode,
        p.pack_size,
        String(p.pack_size || "").replace(/(\d)\s+(?=[a-z])/gi, "$1"),
        p.unit,
        categoryOf(p),
      ].join(" "),
    ),
  }));
}
export function findProducts(index, query, category = "") {
  const words = normalized(query).split(/\s+/).filter(Boolean);
  return index
    .filter(
      (row) =>
        (!category || category === row.category) &&
        words.every((word) => row.text.includes(word)),
    )
    .map((row) => row.product);
}
export function scanMatches(index, value) {
  return matchScannedProducts(index.map(row=>row.product),value);
}
export function availability(p) {
  const usable = shelfOf(p);
  if (usable == null) return "Count shelf";
  if (usable === 0 && p.shelf === 0 && p.godown == null) return "Count godown";
  if (!p.prices_set) return "Set price";
  if (usable <= 0) {
    if (p.shelf > 0) return "Check expiry";
    return p.godown > 0 ? "Refill shelf" : "Out of stock";
  }
  return "";
}
export function checkedQuantity(value, p, c) {
  if (!p)
    throw Error(
      words(c, "This product is no longer in the catalogue. Remove it from the bill."),
    );
  const raw = String(value).trim();
  if (
    !/^\d*\.?\d+$/.test(raw) ||
    !Number.isFinite(Number(raw)) ||
    Number(raw) <= 0
  )
    throw Error(words(c, "Enter a positive quantity."));
  const quantity = Number(raw);
  if (
    p.unit === "kg"
      ? Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-7
      : !Number.isInteger(quantity)
  ) {
    throw Error(
      p.unit === "kg"
        ? words(c, "Enter weight to the nearest 0.001 kg.")
        : words(c,"Use whole units for {name}.",{name:p.name}),
    );
  }
  if (availability(p)) throw Error(`${p.name} · ${words(c,availability(p))}.`);
  if (quantity > shelfOf(p))
    throw Error(
      words(c,"Only {quantity} {unit} of {name} available on the shelf.",{quantity:shelfOf(p),unit:stockUnit(c,p.unit,shelfOf(p)),name:p.name}),
    );
  return quantity;
}
export function changeInPaise(total, tendered) {
  if (tendered === "") return 0;
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(String(tendered))) return null;
  const cash = Math.round(Number(tendered) * 100),
    due = Math.round(total * 100);
  return Number.isSafeInteger(cash) ? cash - due : null;
}
function tile(c, p) {
  const photo = productPhoto(p),
    blocked = availability(p) ? words(c,availability(p)) : "";
  return `<button type="button" class="pos-tile" data-pos-pid="${p.id}" ${blocked ? 'data-pos-blocked aria-controls="posStockSetup"' : ""} aria-label="${c.html(`${displayText(c,p.name)}, ${displayText(c,p.pack_size)}, ${blocked || words(c,"{price} per {unit}",{price:c.money(p.price),unit:words(c,p.unit)})}`)}">
      <span class="pos-tile-visual" aria-hidden="true">${photo ? `<img src="${c.html(photo)}" alt="" loading="lazy" decoding="async">` : `<span>${c.html(productGlyph(p))}</span>`}</span>
      <span class="pos-tile-copy"><b><bdi>${c.html(p.name)}</bdi></b>
      <small><bdi>${c.html(p.pack_size)}</bdi> · <bdi dir="ltr">${c.html(p.sku)}</bdi></small>
      <span class="pos-price">${p.prices_set ? c.money(p.price) : "—"}</span>
      <span class="pos-stock">${c.html(blocked || words(c,"{quantity} {unit} on shelf",{quantity:c.qty(shelfOf(p)),unit:stockUnit(c,p.unit,shelfOf(p))}))}</span></span></button>`;
}
function basketLine(c, p, pid, qty, discountBp) {
  const originalName = p?.name || words(c,"Product #{id}",{id:pid}), name = c.html(originalName), originalUnit = words(c,p?.unit || "unit"), unit = c.html(originalUnit);
  return `<li class="pos-line" data-pos-line="${pid}">
      <div class="pos-line-info"><b><bdi>${name}</bdi></b>
      <small><bdi>${c.html(p?.pack_size || "")}</bdi> · <span data-pos-price>${p?.prices_set ? c.money(p.price) : "—"}</span> / ${unit}</small></div>
      <strong class="pos-line-total" data-pos-subtotal>…</strong>
      <div class="pos-qty">
      <button type="button" data-pos-minus="${pid}" aria-label="${copy(c,"Decrease {name}",{name:displayText(c,originalName)})}">−</button>
      <input type="number" aria-label="${copy(c,"Quantity of {name} in {unit}",{name:displayText(c,originalName),unit:originalUnit})}" inputmode="${p?.unit === "kg" ? "decimal" : "numeric"}" data-pos-qty="${pid}" step="${p?.unit === "kg" ? "0.001" : "1"}" min="${p?.unit === "kg" ? ".001" : "1"}" value="${qty}">
      <button type="button" data-pos-plus="${pid}" aria-label="${copy(c,"Increase {name}",{name:displayText(c,originalName)})}">+</button></div>
      <button type="button" class="pos-remove" data-pos-remove="${pid}" aria-label="${copy(c,"Remove {name}",{name:displayText(c,originalName)})}">${copy(c, "Remove")}</button>
      ${p?.discount_eligible || discountBp ? `<label class="pos-discount">${copy(c,"Discount (%)",{},"Chhoot (%)")}
        <input type="text" inputmode="decimal" dir="ltr" maxlength="6" data-pos-discount="${pid}" value="${discountBp ? discountBp / 100 : ""}" placeholder="0" aria-label="${copy(c,"Discount (%)")} · ${name}"></label>
        ${p?.discount_eligible ? "" : `<small class="pos-discount-note">${copy(c,"This product is no longer eligible. Clear its discount to continue.")}</small>`}` : ""}</li>`;
}
function fruitGuide(c, list) {
  const example = [
    ["NM-BANANA-PC", 2],
    ["NM-ORANGE-PC", 2],
    ["NM-APPLE-PC", 4],
  ];
  const pieces = example.map(([sku, quantity]) => [
    list.find((p) => p.sku === sku),
    quantity,
  ]);
  const ready = pieces.every(
    ([p, q]) => p && p.unit === "piece" && !availability(p) && shelfOf(p) >= q,
  );
  if (!ready)
    return `<p class="pos-guide">${copy(c, "Choose fruit from the sample shelf. Edit quantities in Current bill, then practise taking cash.")}</p>`;
  const total =
    pieces.reduce((sum, [p, q]) => sum + Math.round(p.price * 100) * q, 0) /
    100;
  const items = pieces.map(([p, q]) => q + " × <bdi>" + c.html(p.name) + "</bdi>").join(", ");
  return `<p class="pos-guide"><strong>${copy(c,"Try a {amount} fruit bill.",{amount:c.money(total)})}</strong> ${items}. ${copy(c,"Choose the 1-piece packs. This sale stays in the sample shop.")}</p>`;
}
export async function renderPos(c, { items: list, epoch }, box) {
  const merchant = collectsUpi(c) ? await c.call("payment.merchant") : null;
  const pending = merchant?.configured ? await c.call("payment.pending") : [];
  if (c.signal.aborted) return;
  const { state } = c,
    index = indexCatalogue(list),
    byId = new Map(list.map((p) => [p.id, p]));
  const legacy =
    state.basket &&
    !state.draftEpoch &&
    !state.reuseBasket &&
    Object.keys(state.basket).length
      ? {
          lines: tillLines(linesOf(state.basket), byId),
          reference: state.references?.sale,
        }
      : null;
  const drafts = await openTillDrafts(
    JSON.stringify(["counter", c.workspace, c.shopId || "", epoch, ...(c.user?.role === "manager" ? ["manager", c.user.id] : [])]),
    legacy,
  );
  if (c.signal.aborted) return;
  if (state.reuseBasket) {
    const reuse = state.reuseBasket, choices = state.reusePricing, expected = state.reuseEpoch;
    delete state.reuseBasket;
    delete state.reusePricing;
    delete state.reuseEpoch;
    if (expected && expected !== epoch) throw Error(words(c,"This shop changed. Refresh Billing."));
    const imported = tillLines(linesOf(reuse), byId);
    await drafts.importBill(imported, choices);
  }
  let draft = drafts.book.active;
  if (draft.lines.length) {
    const recorded = await c.call("stock.draftStatus", {
      reference: draft.reference,
    });
    if (recorded.epoch !== epoch)
      throw Error(words(c, "This shop changed. Refresh Billing."));
    if (recorded.bill_id || recorded.upi_request_id) {
      await drafts.complete(draft.reference);
      state.basket = {};
      if (recorded.bill_id) {
        state.billQuery = "#" + recorded.bill_id;
        state.billId = recorded.bill_id;
        state.billReference = draft.reference;
        state.billTab = "history";
      } else {
        state.upiRequestId = recorded.upi_request_id;
        state.upiRequestReference = recorded.upi_reference;
        state.billTab = "upi";
      }
      c.notify(words(c, "The previous checkout was already saved."));
      return c.render();
    }
  }
  state.draftEpoch = epoch;
  const cart = (state.basket = Object.fromEntries(
    draft.lines.map((l) => [l.id, l.qty]),
  ));
  let snapshots = draft.lines;
  const discounts = {...draft.pricing?.discounts_bp};
  let roundTotal = draft.pricing?.round_total === true;
  const invalidDiscounts = new Set();
  const choices = () => ({discounts_bp:{...discounts}, round_total:roundTotal});
  const draftReference = () => draft.reference;
  let storageError = "",
    savesInFlight = 0;
  const categories = [...new Set(index.map((row) => row.category))].sort(
    (a, b) => Number(fruit(b)) - Number(fruit(a)) || a.localeCompare(b),
  );
  let category = categories.includes(state.posCategory)
    ? state.posCategory
    : "";
  let query = state.posQuery || "",
    count = pageSize,
    quote = emptyQuote(),
    issue = "",
    revision = 0,
    checked = -1,
    quoting = false,
    cashOpen = false, splitOpen = false;
  let customers, paidCustomerFields, customerLoad;
  if (state.checkoutCustomer?.reference !== draft.reference || state.checkoutCustomer?.epoch !== epoch)
    state.checkoutCustomer = {reference:draft.reference,epoch};
  const customerState = state.checkoutCustomer;
  function loadCustomers() {
    if (!customerLoad) customerLoad=c.call("khata.customers",{}).then(result => customers=result)
      .catch(error=>{customerLoad=null;throw error;});
    return customerLoad;
  }
  const practice = !collectsUpi(c),
    guided = c.workspace === "sample" && state.fruitPractice;
  box.innerHTML = `<section class="pos-counter">
      <section class="pos-catalogue card">
      <h2>${phrase(c, "Products", "Samaan")}</h2>${guided ? fruitGuide(c, list) : ""}${
        list.length
          ? `<label class="pos-search" for="posSearch">${phrase(c, "Search or scan a product", "Product khojein ya scan karein")}<input id="posSearch" type="search" placeholder="${copy(c, "Name, SKU, barcode or pack size")}" autocomplete="off" enterkeyhint="search" value="${c.html(query)}"></label>
      <div class="pos-scan-actions"><button type="button" id="posCameraScan">${icon("barcode",19)} ${copy(c,"Scan barcode")}</button>
        <button type="button" id="posFocusScanner">${copy(c,"Focus scanner")}</button></div>
      <p id="posScanStatus" class="pos-scan-status" role="status" aria-live="polite"></p>
      <div id="posScanDecision" class="pos-scan-decision" hidden></div>
      <div class="pos-categories" aria-label="${copy(c, "Product categories")}"></div>
      <div id="posCountHint" class="pos-count-hint" hidden></div>
      <section id="posStockSetup" class="pos-stock-setup" aria-labelledby="posResolveName" hidden></section>
      <div class="pos-results" aria-live="polite"></div>
      <div class="pos-grid"></div>
      <button type="button" id="posMore" hidden>${copy(c, "Show more products")}</button>
      <details id="posCredits">
      <summary>${copy(c, "Product photo credits")}</summary><pre id="posCreditText"></pre></details>`
          : `<p>${copy(c, "Choose products and enter a price and shelf count to start billing.")}</p>
      <button type="button" id="setupStock">${icon("catalogue", 18)} ${copy(c, c.user?.role === "manager" ? "Add a product" : "Choose shop products")}</button>${practice ? "" : `<button type="button" id="tryFruitBill">${copy(c, "Try a fruit bill")}</button>`}`
      }</section>
      <aside class="pos-basket card" id="currentBasket" tabindex="-1">
      <div class="titleline">
      <h2>${phrase(c, "Current bill", "Abhi ka bill")}</h2>
      <span class="basket-count" id="posCount"></span></div>
      <div id="posDrafts"></div><p id="posDraftStatus" role="status"></p><p class="pos-feedback" id="posFeedback" role="status"></p>
      <ul class="pos-lines"></ul>
      <p id="posEmpty" class="empty-basket">${copy(c, "Tap a product to add it to the bill.")} ${copy(c,"Choose a payment method to save this bill.")}</p>
      <section id="posPricing" class="pos-pricing" hidden>
        <label class="check"><input type="checkbox" id="posRoundTotal" ${roundTotal ? "checked" : ""}> ${copy(c,"Round bill to nearest rupee",{},"Bill ko sabse kareeb rupaye tak round karein")}</label>
        ${c.user?.role === "owner" && c.workspace === "live" ? `<details><summary>${copy(c,"Discounts & GST")}</summary><p>${copy(c,"To offer a discount, enable it in Stock → Edit product & prices.")}</p><button type="button" id="posOpenGst">${copy(c,"Shop GSTIN & invoices")}</button></details>` : ""}
        <dl id="posPricingSummary"></dl>
      </section>
      <div class="pos-total">
      <span>${phrase(c, "Bill total", "Bill total")}</span>
      <strong id="posBasketTotal"></strong></div>
      <details id="posCustomer" class="pos-customer"><summary>${copy(c,"Customer (optional)")}<span data-selected-customer></span></summary><div data-paid-customer class="stack"></div></details>
      <div class="pos-checkout"></div><section id="posPrintArea" class="stack" hidden></section>${pending.length ? `<button type="button" id="resumeUpi">${copy(c, "Review")} ${pending.length} open UPI request${pending.length === 1 ? "" : "s"}</button>` : ""}<button id="posRefresh" class="pos-refresh" type="button">${copy(c, "Refresh stock & prices")}</button></aside>
      <div class="pos-bar" hidden>
      <span>
      <small>${copy(c, "Current bill")}</small>
      <strong id="posBarTotal"></strong></span>
      <button type="button" id="posReviewBasket">${copy(c, "Review basket")}</button></div></section>`;
  const $ = (selector) => box.querySelector(selector);
  const feedback = (msg) => {
    $("#posFeedback").textContent = msg;
  };
  const bind = (sel, fn) => {
    const el = $(sel);
    if (el) el.onclick = fn;
  };
  const customerPanel=$("#posCustomer");
  function selectedLabel() {
    customerPanel.querySelector("[data-selected-customer]").textContent=customerState.id ? " · "+(customerState.name||words(c,"New customer")) : "";
  }
  function preparePaidFields() {
    paidCustomerFields=mountCustomerFields(customerPanel.querySelector("[data-paid-customer]"),{
      customers,escape:c.html,translate:key=>words(c,key),state:customerState,onChange:selectedLabel});
    selectedLabel();
  }
  customerPanel.ontoggle=()=>{
    if(!customerPanel.open || splitOpen || paidCustomerFields) return;
    c.run(async()=>{await loadCustomers(); if(!c.signal.aborted) preparePaidFields();});
  };
  selectedLabel();
  async function customerPayload(details) {
    if (!details) return {};
    const {name,mobile,address}=details;
    let account=customers?.find(row=>row.id===details.customer_id);
    if (details.customer_id && !account) throw Error(words(c,"Refresh the customer list before saving."));
    const update=account && (name!==account.name || mobile!==(account.mobile||"") || address!==(account.address||""));
    if (!account || update) {
      const fingerprint=JSON.stringify([details.customer_id,details.expected_version,name,mobile,address]);
      if (customerState.command?.fingerprint!==fingerprint) customerState.command={fingerprint,reference:(globalThis.crypto?.randomUUID?.() || "CX-"+Date.now()+"-"+Math.random().toString(36).slice(2))};
      const base={name,mobile,address,reference:customerState.command.reference,expected_epoch:epoch};
      account=update ? await c.call("khata.update",{...base,customer_id:account.id,expected_version:details.expected_version}) :
        await c.call("khata.add",base);
      if (update) customers=customers.map(row=>row.id===account.id ? account : row);
      else customers=[...(customers||[]),account];
      customerLoad=Promise.resolve(customers);
      Object.assign(customerState,{id:String(account.id),name:account.name,mobile:account.mobile,address:account.address});
      if (paidCustomerFields && !splitOpen) preparePaidFields();
    }
    return {customer_id:account.id,...(details.due_date?{due_date:details.due_date}:{})};
  }
  async function paidCustomer() {
    if (customerState.id && !paidCustomerFields) {await loadCustomers();preparePaidFields();}
    const details=paidCustomerFields?.read(false);
    if (paidCustomerFields && details===undefined) {
      customerPanel.open=true;paidCustomerFields.read(false);return undefined;
    }
    return customerPayload(details);
  }
  function review() {
    const { missing, changed } = tillReview(snapshots, byId);
    return missing.length
      ? "Remove replaced or missing products: " +
          missing.map((l) => l.sku + " · " + l.pack).join(", ") +
          "."
      : changed.length
        ? "Prices changed: " +
          changed
            .map(
              (l) =>
                l.sku +
                " " +
                c.money(l.paise / 100) +
                " → " +
                c.money(byId.get(l.id).price),
            )
            .join(", ") +
          ". Review the current prices before collecting payment."
        : "";
  }
  function controls() {
    if (c.signal.aborted) return;
    const panel = $("#posDrafts"),
      open = panel.querySelector("details")?.open;
    const { missing, changed } = tillReview(snapshots, byId);
    panel.innerHTML =
      tillControls(drafts.book, c.html, (key,values)=>words(c,key,values), c.lang) +
      (draft.pending
        ? `<p>${copy(c, "Check the previous")} ` +
          c.html(draft.pending.toUpperCase()) +
          ` checkout before collecting again.</p><button type="button" data-review-checkout>${copy(c, "Check saved checkout")}</button>`
        : "") +
      (missing.length || changed.length
        ? '<p class="notice">' + c.html(review()) + "</p>"
        : "") +
      (changed.length && !missing.length
        ? `<button type="button" data-review-prices>${copy(c, "Use current prices")}</button>`
        : "");
    if (open) panel.querySelector("details").open = true;
    $("#posDraftStatus").textContent =
      storageError ||
      (draft.lines.length
        ? words(c,"Draft #{number} saved on this till.",{number:draft.number})
        : "");
  }
  function persist() {
    savesInFlight++;
    snapshots = tillLines(linesOf(cart), byId, snapshots);
    $("#posDraftStatus").textContent = words(c, "Saving draft…");
    drafts
      .edit(snapshots, choices())
      .then(() => {
        draft = drafts.book.active;
        if (--savesInFlight === 0) controls();
      })
      .catch((error) => {
        savesInFlight--;
        storageError = errorText(error);
        if (!c.signal.aborted) {
          controls();
          drawPayment();
        }
      });
  }
  $("#posDrafts").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    c.run(async () => {
      await drafts.flushed();
      if (b.hasAttribute("data-hold-bill")) await drafts.hold();
      else if (b.hasAttribute("data-resume-bill"))
        await drafts.resume(b.dataset.resumeBill);
      else if (b.hasAttribute("data-review-prices"))
        await drafts.edit(tillLines(linesOf(cart), byId, snapshots, true));
      else if (b.hasAttribute("data-review-checkout")) {
        const status = await c.call("stock.draftStatus", {
          reference: draft.reference,
        });
        if (!status.bill_id && !status.upi_request_id) {
          if (
            c.workspace === "shared" &&
            (await c.call("shared.status")).pending
          )
            throw Error(
              words(c, "Review the pending shared save before changing this basket."),
            );
          await drafts.release(draft.reference);
        }
      } else return;
      return c.render();
    });
  };
  function checkoutHooks() {
    return {
      epoch,
      before: async (method) => {
        closePreview();
        await drafts.begin(method);
        draft = drafts.book.active;
      },
      complete: () => drafts.complete(draft.reference),
      failed: async (err) => {
        if (!["uncertain", "pending", "offline"].includes(err?.code)) {
          await drafts.release(draft.reference);
          draft = drafts.book.active;
        }
        controls();
      },
    };
  }
  function drawCatalogue() {
    if (!list.length) return;
    const hits = findProducts(index, query, category);
    if (c.workspace === "sample" && !query && !category && state.practiceProductIds?.length) {
      const preferred = new Set(state.practiceProductIds);
      hits.sort((a,b) => Number(preferred.has(b.id)) - Number(preferred.has(a.id)));
    }
    $(".pos-categories").innerHTML = ["", ...categories]
      .map(
        (cat) =>
          `<button type="button" data-pos-category="${c.html(cat)}" aria-pressed="${category === cat}">${c.html(cat ? categoryName(c,cat) : words(c,"All"))}</button>`,
      )
      .join("");
    $(".pos-results").textContent =
      words(c,hits.length===1?"{count} product":"{count} products",{count:c.qty(hits.length)}) + (hits.length>count ? " · "+words(c,"showing {count}",{count:c.qty(count)}) : "");
    $(".pos-grid").innerHTML = hits.length
      ? hits
          .slice(0, count)
          .map((p) => tile(c, p))
          .join("")
      : `<p>${copy(c, "No matching products. Try another name or pack size.")}</p>`;
    $("#posMore").hidden = hits.length <= count;
    const needed = hits.find((p) => shelfOf(p) == null || (p.shelf === 0 && p.godown == null));
    const hint = $("#posCountHint");
    hint.hidden = !needed;
    hint.innerHTML = needed ? `<strong>${copy(c,"Count needed")}</strong><button type="button" data-count-first>${copy(c,"Enter physical count")}</button>
      ${practice || c.user?.role === "manager" ? "" : `<button type="button" data-sample-counts>${copy(c,"Use sample counts")}</button>`}` : "";
    if (needed) hint.querySelector("[data-count-first]").onclick = () => resolveProduct(needed);
    const sample = hint.querySelector("[data-sample-counts]");
    if (sample) sample.onclick = () => c.run(async () => {
      await drafts.flushed();
      await c.nav("practice-billing","sample");
    });
  }
  function closeSetup(focus = true) {
    const previous = state.posResolution?.pid;
    delete state.posResolution;
    const host = $("#posStockSetup");
    if (!host) return;
    host.hidden = true;
    host.replaceChildren();
    if (focus && previous) $(`[data-pos-pid="${previous}"]`)?.focus({preventScroll:true});
  }
  function resolveProduct(p, focus = true) {
    if (c.signal.aborted) return;
    const previous = state.posResolution;
    const session = previous?.pid === p.id && previous.epoch === epoch && previous.sku === p.sku && previous.pack === p.pack_size
      ? previous : (state.posResolution = {pid:p.id,sku:p.sku,pack:p.pack_size,epoch});
    const host = $("#posStockSetup");
    stockResolution(c,host,p,availability(p),session,{
      close:() => closeSetup(),
      add:() => { closeSetup(); update(p.id,"tile"); },
      stock:async (action) => {
        await drafts.flushed();
        Object.assign(state,{focusPid:p.id,stockAction:action,returnToBilling:true});
        return c.nav("stock");
      },
      refresh:async () => { await drafts.flushed(); return c.render(); },
    });
    if (focus) {
      host.querySelector("h3").focus({preventScroll:true});
      host.scrollIntoView({block:"nearest"});
    }
  }
  function syncLines() {
    const holder = $(".pos-lines"),
      rows = linesOf(cart);
    holder.querySelectorAll("[data-pos-line]").forEach((el) => {
      if (!Object.hasOwn(cart, el.dataset.posLine)) el.remove();
    });
    for (const [pid, qty] of rows) {
      let el = holder.querySelector(`[data-pos-line="${pid}"]`);
      if (!el) {
        const old = snapshots.find((l) => l.id === pid);
        const item =
          old && tillReview([old], byId).missing.length
            ? {
                name: old.sku,
                unit: old.unit,
                pack_size: old.pack,
                prices_set: false,
              }
            : byId.get(pid);
        holder.insertAdjacentHTML("beforeend", basketLine(c, item, pid, qty, discounts[pid]));
        continue;
      }
      const input = el.querySelector("input");
      if (document.activeElement !== input) input.value = qty;
    }
    $("#posCount").textContent =
      words(c,rows.length===1?"{count} item":"{count} items",{count:c.qty(rows.length)});
    $("#posEmpty").hidden = rows.length > 0;
    $("#posPricing").hidden = !rows.length;
    $(".pos-bar").hidden = !rows.length;
  }
  let previewLife, settledBill;
  function closePreview() {
    previewLife?.abort();
    previewLife = null;
    const area = $("#posPrintArea");
    if (area) { area.hidden = true; area.replaceChildren(); }
  }
  c.signal.addEventListener("abort", closePreview, {once:true});
  // Customer selection is independent of basket revision and may change while a preview is open.
  box.addEventListener("change", event => {
    if (event.target.matches(".customer-fields [name=customer]")) closePreview();
  });

  async function openPrintPreview() {
    closePreview();
    const target = revision, reference = draft.reference, number = draft.number;
    const expected = quote, rows = linesOf(cart);
    const selectedCustomer = customerState.id;
    const customerId = Number(selectedCustomer);
    const controller = new AbortController();
    previewLife = controller;
    const active = () => !controller.signal.aborted && !c.signal.aborted &&
      revision === target && draft.reference === reference && customerState.id === selectedCustomer;
    async function resolve() {
      if (!active()) return null;
      const result = await c.call("stock.printDraft", {reference, expected_epoch:epoch, lines:rows, ...choices(),
        ...(Number.isSafeInteger(customerId) && customerId>0 ? {customer_id:customerId} : {})});
      if (!active()) return null;
      if (result.kind === "paid") {
        if (result.bill.reference !== reference) throw Error(words(c, "This shop changed. Refresh Billing."));
        if (!settledBill) { settledBill = result.bill; drawPayment(); }
        return result.bill;
      }
      if (result.kind === "upi") {
        closePreview();
        state.upiRequestId = result.id;
        state.upiRequestReference = result.reference;
        state.billTab = "upi";
        await c.render();
        return null;
      }
      const currentPrices = {...result.quote};
      delete currentPrices.customer_name;
      if (result.kind !== "draft" || JSON.stringify(currentPrices) !== JSON.stringify(expected)) {
        closePreview();
        throw Error(words(c, "Refresh stock & prices"));
      }
      return unpaidBill(result.quote, {reference, number, day:result.day, practice});
    }
    await drafts.flushed();
    if (!active() || draft.pending || storageError || review()) return;
    const bill = await resolve();
    if (!bill || !active()) return;
    const area = $("#posPrintArea");
    area.innerHTML = `<div id="thermalReceipt"></div><button type="button" id="closeUnpaidBill">${copy(c, "Close")}</button>`;
    area.hidden = false;
    bind("#closeUnpaidBill", () => { closePreview(); $("#printUnpaidBill")?.focus(); });
    await mountReceipt({...c, signal:controller.signal}, bill, {resolveBill:resolve, openPreview:true});
    if (active()) $("#printReceipt")?.focus();
  }

  function drawPayment() {
    const rows = linesOf(cart),
      replaced = tillReview(snapshots, byId).missing.length > 0,
      quoted = checked === revision && !issue && !replaced && rows.length,
      ready = quoted && !storageError && !review() && !draft.pending && !settledBill;
    if (!quoted && previewLife) closePreview();
    const presenter = $(".pos-checkout");
    customerPanel.hidden=Boolean(splitOpen || !rows.length || settledBill);
    const total = !rows.length
      ? c.money(0)
      : issue || replaced
        ? "Review bill"
        : quoted
          ? c.money(quote.total)
          : "Updating…";
    $("#posBarTotal").textContent = $("#posBasketTotal").textContent = total;
    $("#posPricingSummary").innerHTML = [...pricingRows(quoted && quote.pricing), ...inclusiveTaxRows(quoted && quote.inclusive_tax)].map(([label, paise, included]) =>
      `<div><dt>${copy(c,label)}${included ? " (" + copy(c,"included") + ")" : ""}</dt><dd><bdi>${c.html(c.money(paise/100))}</bdi></dd></div>`).join("");
    const locked = Boolean(draft.pending || storageError || settledBill);
    $("#posRoundTotal").disabled = locked;
    for (const field of box.querySelectorAll("[data-pos-discount]")) field.disabled = locked;
    const priced = new Map(
      (quoted ? quote.lines : []).map((line) => [line.id, line]),
    );
    $(".pos-lines")
      .querySelectorAll("[data-pos-line]")
      .forEach((el) => {
        const line = priced.get(Number(el.dataset.posLine));
        el.querySelector("[data-pos-subtotal]").textContent = line
          ? c.money(line.subtotal)
          : "—";
        if (line)
          el.querySelector("[data-pos-price]").textContent = c.money(
            line.price,
          );
      });
    presenter.innerHTML = `<div class="pos-payment-options">
      <button type="button" id="payCash" class="primary" aria-expanded="${cashOpen}" ${ready ? "" : "disabled"}>${icon("cash", 20)} ${phrase(c, "Pay with cash", "Cash se payment")}</button>${practice ? `<button type="button" id="posPracticeUpi">${icon("qr", 20)} ${copy(c, "Pay online · UPI")}</button>` : checkoutActions(c, merchant, quote, !ready)}<button type="button" id="paySplit" ${ready ? "" : "disabled"} aria-expanded="${splitOpen}">${icon("wallet",20)} ${copy(c,"Split payment / Khata")}</button></div>
      <div id="splitFormHost"></div>
      <button type="button" id="printUnpaidBill" ${ready || settledBill ? "" : "disabled"}>${icon("print", 18)} ${copy(c, settledBill ? "Print receipt" : "Print unpaid bill")}</button>
      ${settledBill ? `<button type="button" id="posPaidHistory">${copy(c, "Bill history")}</button>` : ""}
      <p class="muted" id="posMethodNote">${practice ? words(c, "Practice bill · Sample stock and cash only.") : !merchant.configured && c.user?.role !== "manager" ? words(c, "Online payments use your shop’s receiving UPI ID.") : ""}</p>${
        cashOpen && ready
          ? `<form class="pos-cash-form stack" id="cashPayment">
      <h3>${copy(c, "Cash payment")}</h3>
      <p>${copy(c, "Amount due")} <strong>${c.money(quote.total)}</strong></p>
      <label>${copy(c, "Cash tendered (optional)")}<input type="number" inputmode="decimal" min="0" step="0.01" id="cashTendered" placeholder="${c.html(String(quote.total))}"></label>
      <p class="pos-change" id="posChange" role="status">${copy(c, "Exact cash · Change")} ${c.money(0)}</p>
      <button type="submit" class="primary" id="saveBill">${copy(c, "Collect cash & save bill")}</button></form>`
          : ""
      }`;
    bind("#printUnpaidBill", () => c.run(openPrintPreview));
    bind("#posPaidHistory", () => c.run(async () => {
      await drafts.complete(settledBill.reference);
      state.basket = {};
      state.billId = settledBill.id;
      state.billReference = settledBill.reference;
      state.billQuery = "#" + settledBill.id;
      state.billTab = "history";
      await c.render();
    }));
    bind("#payCash", () => {
      closePreview();
      if (splitOpen && customers) preparePaidFields();
      splitOpen = false;
      cashOpen = !cashOpen;
      drawPayment();
      if (cashOpen) $("#cashPayment")?.scrollIntoView({ block: "nearest" });
    });
    bind("#posPracticeUpi", () => {
      $("#posMethodNote").textContent =
        words(c, "Practice shop: use Pay with cash for a sample bill. Set up a receiving account in your real shop to accept UPI.");
    });
    if (!practice)
      bindCheckout(c, merchant, quote, rows, draftReference, checkoutHooks(), paidCustomer);
    bind("#paySplit", () => c.run(async () => {
      closePreview();
      cashOpen = false;
      const opening = !splitOpen;
      if (opening) { await loadCustomers(); customerPanel.open=false; }
      else if(customers) preparePaidFields();
      splitOpen = opening;
      if (!c.signal.aborted) drawPayment();
    }));
    if (splitOpen && ready) {
      mountTenderForm($("#splitFormHost"), {
        total:Math.round(quote.total * 100), customers, customerState, allowUpi:!practice && merchant.configured,
        escape:c.html, translate:key=>words(c,key), money:paise=>c.money(paise/100),
        submit:(settlement, _name, details)=>c.run(async () => {
          if (checked !== revision || draft.pending) throw Error("Review the current bill total before collecting.");
          const contact=await customerPayload(details);
          if (settlement.credit_paise) settlement.customer_id=contact.customer_id;
          if (settlement.upi_paise) return startUpiCheckout(c, merchant, quote, rows, draftReference, checkoutHooks(), settlement, contact);
          return saveCashOrCredit(rows, settlement, contact);
        })
      });
    }
    const form = $("#cashPayment");
    if (!form) return;
    const tender = $("#cashTendered");
    tender.onkeydown = (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (!$("#saveBill").disabled) $("#saveBill").focus();
      }
    };
    tender.oninput = () => {
      const change = changeInPaise(quote.total, tender.value);
      const valid = !tender.validity.badInput && change !== null && change >= 0;
      $("#saveBill").disabled = !valid;
      $("#posChange").textContent = valid
        ? words(c,"Change {amount}",{amount:c.money(change/100)})
        : change !== null && change < 0
          ? words(c,"{amount} still due",{amount:c.money(-change/100)})
          : words(c, "Enter cash to the nearest paise.");
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      if (
        !form.reportValidity() ||
        $("#saveBill").disabled ||
        checked !== revision
      )
        return;
      c.run(async () => {
        const contact=await paidCustomer();
        if (contact!==undefined) await saveCashOrCredit(rows,undefined,contact);
      });
    };
  }
  async function saveCashOrCredit(rows, settlement, contact={}) {
        let id;
        const stable = draft.reference;
        const guard = checkoutHooks();
        await guard.before("cash");
        try {
          id = await c.call("stock.sell", {
            lines: rows,
            quoted_prices: Object.fromEntries(
              quote.lines.map((line) => [String(line.id), line.price]),
            ),
            reference: stable,
            ...(settlement ? {settlement} : {}),
            ...contact,
            ...pricingCommit(quote),
            expected_epoch: epoch,
          });
        } catch (error) {
          await guard.failed(error);
          if (!c.signal.aborted)
            feedback(
              words(c, "Check the error and refresh stock & prices before collecting cash."),
            );
          throw error;
        }
        await guard.complete();
        state.basket = {};
        state.fruitPractice = false;
        state.billId = id;
        state.billReference = stable;
        state.billTab = "history";
        delete state.billQuery;
        delete state.references?.sale;
        c.notify(
          settlement?.credit_paise ? words(c,"Bill saved with customer credit.") : words(c,"Bill #{id} saved. {amount} collected.",{id,amount:c.money(quote.total)}),
          "success",
        );
        await c.render();

  }
  // Coalesce rapid taps while a quote is in flight. A slow response can never price a newer basket.
  async function refreshQuote() {
    if (quoting) return;
    quoting = true;
    try {
      while (!c.signal.aborted && checked !== revision) {
        const target = revision,
          rows = linesOf(cart);
        let result = emptyQuote(),
          error = "";
        try {
          if (invalidDiscounts.size) throw Error(words(c,"Enter a discount from 0 to 100% with up to two decimal places."));
          if (rows.length)
            result = await c.call("stock.quote", { lines: rows, ...choices() });
        } catch (err) {
          error = errorText(err);
        }
        if (c.signal.aborted) return;
        if (target !== revision) continue;
        checked = target;
        let pricesUpdated = false;
        for (const line of result.lines) {
          const p = byId.get(line.id);
          if (p && p.price !== line.price) {
            p.price = line.price;
            pricesUpdated = true;
          }
        }
        if (pricesUpdated) {
          controls();
          drawCatalogue();
        }
        quote = result;
        issue = error;
        if (issue) feedback(issue);
        drawPayment();
      }
    } finally {
      quoting = false;
    }
  }
  function update(pid, change, raw) {
    if (settledBill) { feedback(words(c, "The previous checkout was already saved.")); return; }
    if (draft.pending || storageError) {
      feedback(storageError || words(c, "Check the previous checkout before editing."));
      return;
    }
    if (c.signal.aborted) return;
    if (c.root.getAttribute("aria-busy") === "true") {
      feedback(words(c,"Check the previous checkout before editing."));
      return;
    }
    const p = byId.get(pid),
      old = cart[pid] || 0;
    const step = p?.unit === "kg" && change !== "tile" ? 0.25 : 1;
    let next =
      change === "set"
        ? raw
        : change === "remove"
          ? 0
          : change === "minus"
            ? Math.max(0, Math.round((old - step) * 1000) / 1000)
            : Math.round((old + step) * 1000) / 1000;
    if (change === "tile" && !old && p?.unit === "kg" && shelfOf(p) < 1)
      next = shelfOf(p);
    try {
      if (change === "set" || next > 0) next = checkedQuantity(next, p, c);
      if (next) cart[pid] = next;
      else {
        delete cart[pid];
        delete discounts[pid];
        invalidDiscounts.delete(pid);
        if (!Object.keys(cart).length) {
          roundTotal = false;
          $("#posRoundTotal").checked = false;
        }
      }
    } catch (error) {
      feedback(errorText(error));
      const input = $(`[data-pos-qty="${pid}"]`);
      if (input) input.value = old;
      return;
    }
    persist();
    revision++;
    cashOpen = false;
    issue = "";
    feedback(
      `${displayText(c,p?.name || words(c,"Product"))} · ${next ? words(c,"{quantity} {unit} in bill",{quantity:c.qty(next),unit:stockUnit(c,p.unit,next)}) : words(c,"removed")}`,
    );
    syncLines();
    drawPayment();
    void refreshQuote();
    return true;
  }
  const grid = $(".pos-grid");
  if (grid) {
    grid.onclick = (event) => {
      const b = event.target.closest("[data-pos-pid]");
      if (!b || b.disabled) return;
      const product = byId.get(Number(b.dataset.posPid));
      if (availability(product)) resolveProduct(product);
      else { closeSetup(false); update(product.id, "tile"); }
    };
    $(".pos-categories").onclick = (event) => {
      const b = event.target.closest("[data-pos-category]");
      if (!b) return;
      state.posCategory = category = b.dataset.posCategory;
      count = pageSize;
      drawCatalogue();
      $(".pos-categories")
        .querySelector('[aria-pressed="true"]')
        .focus({ preventScroll: true });
    };
    const search = $("#posSearch"),
      decision = $("#posScanDecision"),
      status = $("#posScanStatus");
    const scans = [];
    let current = null,
      hardware = false;
    const say = (text) => {
      status.textContent = text;
    };
    function resetSearch() {
      search.value = "";
      if (!query && !state.posQuery) return;
      state.posQuery = query = "";
      count = pageSize;
      drawCatalogue();
    }
    function focusScanner() {
      hardware = true;
      search.inputMode = "none";
      search.focus({ preventScroll: true });
      search.select();
    }
    function clearDecision() {
      current = null;
      decision.hidden = true;
      decision.replaceChildren();
      if (hardware) focusScanner();
    }
    function chooseProduct(product) {
      if (availability(product)) {
        say(product.name + " · " + words(c, availability(product)));
        resolveProduct(product, false);
        return;
      }
      closeSetup(false);
      if (product.unit === "kg") {
        current = { weight: product };
        return;
      }
      update(product.id, "tile");
      say($("#posFeedback").textContent);
    }
    function paintDecision() {
      decision.hidden = false;
      if (current.weight) {
        const p = current.weight;
        say(p.name + " · " + words(c, "Weight to add (kg)"));
        decision.innerHTML = `<form class="pos-weigh"><strong><bdi>${c.html(p.name)}</bdi> · <bdi>${c.html(p.pack_size)}</bdi></strong>
              <label>${copy(c, "Weight to add (kg)")}<input name="weight" type="number" min=".001" step=".001" inputmode="decimal" placeholder="0.250" required></label>
              <button class="primary" type="submit">${copy(c, "Add to bill")}</button><button type="button" data-scan-dismiss>${copy(c, "Cancel")}</button></form>`;
        decision.querySelector("form").onsubmit = (event) => {
          event.preventDefault();
          const raw = new FormData(event.target).get("weight");
          try {
            const add = checkedQuantity(raw, p, c);
            const total = Math.round(((cart[p.id] || 0) + add) * 1000) / 1000;
            if (!update(p.id, "set", String(total))) {
              say($("#posFeedback").textContent);
              return;
            }
            say($("#posFeedback").textContent);
            clearDecision();
            drain();
          } catch (error) {
            say(errorText(error));
          }
        };
      } else {
        say(words(c, "Choose a pack size") + " · " + current.code);
        decision.innerHTML = `<strong>${copy(c, "Choose a pack size")} · <bdi>${c.html(current.code)}</bdi></strong><div class="pos-packs">${current.matches
          .map(
            (p) =>
              `<button type="button" data-scan-product="${p.id}"><bdi>${c.html(p.name)}</bdi> · <bdi>${c.html(p.pack_size)}</bdi> · <bdi dir="ltr">${c.html(p.sku)}</bdi></button>`,
          )
          .join("")}
              <button type="button" data-scan-dismiss>${copy(c, "Cancel")}</button></div>`;
        for (const button of decision.querySelectorAll("[data-scan-product]"))
          button.onclick = () => {
            const p = byId.get(Number(button.dataset.scanProduct));
            clearDecision();
            chooseProduct(p);
            drain();
          };
      }
      decision.querySelector("[data-scan-dismiss]").onclick = () => {
        clearDecision();
        drain();
      };
      if (scans.length) {
        const count = document.createElement("small");
        count.textContent = words(c, "{count} scans waiting", {
          count: c.qty(scans.length),
        });
        count.dataset.scanQueue = "";
        decision.append(count);
      }
    }
    function drain() {
      while (!current && scans.length) {
        const record = scans.shift();
        const measured = readScaleLabel(list, record.value, record.format);
        if (measured) {
          if (measured.error) say(words(c, measured.error));
          else {
            const p = measured.product;
            const total = Math.round(((cart[p.id] || 0) + measured.kg) * 1000) / 1000;
            if (availability(p)) chooseProduct(p);
            else if (update(p.id, "set", String(total))) say(p.name + " · " + c.qty(measured.kg) + " kg");
            else say($("#posFeedback").textContent);
          }
          continue;
        }
        const matches = matchScannedProducts(list, record.value, record.format);
        if (!matches.length)
          say(words(c, "No product matches this code.") + " " + record.value);
        else if (matches.length > 1) current = { code: record.value, matches };
        else chooseProduct(matches[0]);
      }
      if (current) paintDecision();
    }
    function submitScan(record) {
      if (!record.value || c.signal.aborted) return;
      scans.push(record);
      if (!current) {
        drain();
        return;
      }
      // Preserve any partly entered weight while more hardware scans arrive.
      let queued = decision.querySelector("[data-scan-queue]");
      if (!queued) {
        queued = document.createElement("small");
        queued.dataset.scanQueue = "";
        decision.append(queued);
      }
      queued.textContent = words(c, "{count} scans waiting", {
        count: c.qty(scans.length),
      });
    }
    $("#posFocusScanner").onclick = () => {
      focusScanner();
      say(words(c, "Scanner ready. Scan a code, then press Enter."));
    };
    bindBarcodeCamera(c, $("#posCameraScan"), (record) => {
      resetSearch();
      submitScan(record);
    });
    search.onpointerdown = () => {
      hardware = false;
      search.inputMode = "search";
    };
    search.oninput = () => {
      if (hardware) return;
      state.posQuery = query = search.value;
      count = pageSize;
      drawCatalogue();
    };
    search.onkeydown = (e) => {
      if (
        e.isComposing ||
        !(e.key === "Enter" || (e.key === "Tab" && hardware && search.value))
      )
        return;
      e.preventDefault();
      const value = search.value.trim();
      if (!value) return;
      if (hardware || matchScannedProducts(list, value).length || readScaleLabel(list, value)) resetSearch();
      submitScan({ value, format: "" });
    };
    // An armed keyboard scanner can resume after a tile/button tap. Never capture
    // text intended for quantity, weight, cash tender, PIN, or another open form.
    document.addEventListener(
      "keydown",
      (e) => {
        if (
          !hardware ||
          e.defaultPrevented ||
          e.isComposing ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.key.length !== 1 ||
          e.key === " " ||
          document.querySelector("dialog[open]")
        )
          return;
        if (e.target !== document.body && !box.contains(e.target)) return;
        if (e.target.closest("input,select,textarea,[contenteditable=true]"))
          return;
        e.preventDefault();
        focusScanner();
        search.value = e.key;
      },
      { capture: true, signal: c.signal },
    );
    search.addEventListener("paste", (e) => {
      const raw = e.clipboardData?.getData("text");
      if (!raw || !/[\n\r\t]/.test(raw)) return;
      e.preventDefault();
      resetSearch();
      for (const value of raw
        .split(/[\n\r\t]+/)
        .map((s) => s.trim())
        .filter(Boolean))
        submitScan({ value, format: "" });
    });
    const credits = $("#posCredits");
    credits.ontoggle = async () => {
      if (!credits.open || credits.dataset.loaded) return;
      const content = $("#posCreditText");
      try {
        const response = await fetch("./img/pos-photo-credits.txt", {
          signal: c.signal,
        });
        if (!response.ok) throw Error("unavailable");
        content.textContent = await response.text();
        credits.dataset.loaded = "true";
      } catch {
        if (!c.signal.aborted)
          content.textContent =
            words(c, "Photo credits are in img/pos-photo-credits.txt inside the app package.");
      }
    };
    bind("#posMore", () => {
      count += pageSize;
      drawCatalogue();
    });
  }
  $(".pos-lines").onclick = (event) => {
    const b = event.target.closest("button");
    for (const [attribute, change] of [
      ["posPlus", "plus"],
      ["posMinus", "minus"],
      ["posRemove", "remove"],
    ]) {
      if (b?.dataset[attribute]) {
        update(Number(b.dataset[attribute]), change);
        break;
      }
    }
  };
  $(".pos-lines").onchange = (event) => {
    const el = event.target;
    if (el.matches("[data-pos-qty]"))
      update(Number(el.dataset.posQty), "set", el.value);
  };
  function adjustPricing(change) {
    if (c.signal.aborted || draft.pending || storageError || settledBill ||
        c.root.getAttribute("aria-busy") === "true") return;
    change();
    revision++;
    issue = "";
    cashOpen = splitOpen = false;
    closePreview();
    if (!invalidDiscounts.size) persist();
    drawPayment();
    void refreshQuote();
  }
  $(".pos-lines").oninput = (event) => {
    const input = event.target.closest("[data-pos-discount]");
    if (!input) return;
    const pid = Number(input.dataset.posDiscount);
    adjustPricing(() => {
      try {
        const bp = discountBasisPoints(input.value);
        if (bp) discounts[pid] = bp;
        else delete discounts[pid];
        invalidDiscounts.delete(pid);
        input.removeAttribute("aria-invalid");
        feedback("");
      } catch {
        invalidDiscounts.add(pid);
        input.setAttribute("aria-invalid", "true");
      }
    });
  };
  $("#posRoundTotal").onchange = (event) => adjustPricing(() => {
    roundTotal = event.target.checked;
  });
  bind("#posOpenGst", () => c.run(async () => {
    await drafts.flushed();
    state.openGst = true;
    await c.nav("settings");
  }));
  $(".pos-lines").onkeydown = (event) => {
    if (event.key === "Enter" && event.target.matches("[data-pos-qty]")) {
      event.preventDefault();
      event.target.blur();
    }
  };
  bind("#posReviewBasket", () => {
    $("#currentBasket").focus({ preventScroll: true });
    $("#currentBasket").scrollIntoView({ block: "start" });
  });
  bind("#setupStock", () => {
    state.stockAction = c.user?.role === "manager" ? "add" : "catalogue";
    return c.nav("stock");
  });
  bind("#tryFruitBill", () =>
    c.nav("billing", "sample", { fruitPractice: true }),
  );
  bind("#resumeUpi", () => {
    state.billTab = "upi";
    return c.render();
  });
  bind("#posRefresh", () => c.run(() => c.render()));
  controls();
  drawCatalogue();
  if (state.posResolution) {
    const previous = state.posResolution, p = byId.get(previous.pid);
    if (p && previous.epoch === epoch && previous.sku === p.sku && previous.pack === p.pack_size) resolveProduct(p, false);
    else delete state.posResolution;
  }
  syncLines();
  drawPayment();
  await refreshQuote();
  if (state.posResolution) requestAnimationFrame(() => {
    const heading = $("#posResolveName");
    if (!c.signal.aborted && heading?.isConnected) {
      heading.focus({preventScroll:true});
      $("#posStockSetup").scrollIntoView({block:"nearest"});
    }
  });
}
