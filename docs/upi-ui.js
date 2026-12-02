import { pricingCommit } from "./pos-pricing.js";
import { appleBridge } from "./apple-bridge.js";
import { pricingRows, inclusiveTaxRows, repeatBasket } from "./pos-pricing.js";
import { icon } from "./icons.js";
import {localeTag} from "./languages.js";
import { words, copy, displayText, displayDate, stockUnit } from "./operations-i18n.js";
// Payment settings and cashier actions operate only on the currently selected real shop.
const label = (c, en, hi) => words(c,en,{},hi);
export const collectsUpi = (c) =>
  c.workspace === "live" || c.workspace === "shared";

const paymentFormats = new Map();
export function exactAmount(paise, lang = "en") {
  if (!Number.isSafeInteger(paise) || paise < 0)
    throw Error("Invalid saved payment amount.");
  const tag = localeTag(lang);
  if (!paymentFormats.has(tag)) {
    paymentFormats.set(tag,new Intl.NumberFormat(tag, {
      style:"currency", currency:"INR", currencyDisplay:"narrowSymbol",
      minimumFractionDigits:2, maximumFractionDigits:2,
    }));
  }
  return paymentFormats.get(tag).format(paise / 100);
}
const pinField = (c) =>
  `<label>${copy(c, "Shop owner PIN")}<input name="pin" type="password" inputmode="numeric" autocomplete="off" required></label>`;
const bankField = (c, title) =>
  `<label>${copy(c,title)}<input name="bank_reference" dir="ltr" minlength="6" maxlength="64" autocomplete="off" spellcheck="false" required></label>`;
function bind(c, el, action) {
  if (el) el.onclick = () => c.run(action);
}

export async function merchantSettings(c) {
  const mount = c.$("#upiSettings");
  const current = await c.call("payment.merchant");
  if (c.signal.aborted) return;
  mount.innerHTML = `<h2>${label(c, "UPI payments", "UPI payment")}</h2>
    ${c.state.returnToBasket ? `<button type="button" id="upiBackToBasket">${copy(c, "Back to current bill")}</button>` : ""}
    ${current.configured ? `<p>${copy(c, "Customers pay")} <strong><bdi>${c.html(current.payee_name)}</bdi></strong><br><bdi dir="ltr" class="upi-address">${c.html(current.upi_id)}</bdi></p>` : `<p>${copy(c, "Set the account that receives customer UPI payments. Each bill gets its own QR with the exact amount.")}</p>`}
    ${
      current.owner_ready
        ? `<form id="upiPayeeForm" class="stack">
      <label>${copy(c, "Read a merchant QR image (optional)")}<input id="upiMerchantQr" type="file" accept="image/png,image/jpeg,image/webp"></label>
      <p class="muted" id="upiReadStatus" role="status">${copy(c, "Use a PNG, JPEG or WebP image, or enter your UPI ID below. The image is read on this device.")}</p>
      <label>${copy(c, "Merchant UPI ID")}<input name="upi_id" dir="ltr" value="${c.html(current.upi_id || "")}" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="yourshop@bank" required></label>
      <label>${copy(c, "Payee name (optional)")}<input name="payee_name" dir="auto" maxlength="80" value="${c.html(current.payee_name || "")}"></label>
      <label>${copy(c, "Merchant category code (optional)")}<input name="merchant_code" dir="ltr" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" value="${c.html(current.merchant_code || "")}" placeholder="4 digits"></label>
      ${pinField(c)}
      <label class="check"><input id="upiPayeeConfirm" type="checkbox" required>${copy(c, "I checked this payee name and UPI ID against my receiving account.")}</label>
      <button>${label(c, "Save UPI settings", "UPI settings save karein")}</button></form>`
        : `<p>${copy(c, "Set the owner PIN in Buying → Cash book to protect this account.")}</p><button type="button" id="upiCashSetup">${copy(c, "Open cash book")}</button>`
    }`;
  bind(c, c.$("#upiBackToBasket"), () => {
    delete c.state.returnToBasket;
    c.state.billTab = "counter";
    return c.nav("billing");
  });
  bind(c, c.$("#upiCashSetup"), () => {
    (c.state.planning ||= {}).buyTab = "Cash book";
    return c.nav("buying");
  });
  const form = c.$("#upiPayeeForm");
  if (!form) return;
  const id = form.elements.upi_id,
    name = form.elements.payee_name,
    code = form.elements.merchant_code;
  let revision = 0;
  let reviewed = current;
  function changed() {
    revision++;
    c.$("#upiPayeeConfirm").checked = false;
  }
  name.oninput = code.oninput = changed;
  id.oninput = () => {
    changed();
    if (reviewed && id.value.trim().toLowerCase() !== reviewed.upi_id) {
      if (name.value === reviewed.payee_name) name.value = "";
      if (code.value === reviewed.merchant_code) code.value = "";
      reviewed = null;
    }
  };
  c.$("#upiMerchantQr").onchange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    changed();
    const myRevision = revision,
      status = c.$("#upiReadStatus");
    id.value = name.value = code.value = "";
    status.textContent = words(c, "Reading QR on this device…");
    try {
      const { readMerchantQr } = await import("./upi.js");
      const merchant = await readMerchantQr(file);
      if (c.signal.aborted || myRevision !== revision) return;
      reviewed = merchant;
      id.value = merchant.upi_id;
      name.value = merchant.payee_name || "";
      code.value = merchant.merchant_code || "";
      status.textContent =
        words(c, "QR read. Check the receiving account below before saving.");
    } catch (error) {
      if (!c.signal.aborted && myRevision === revision)
        status.textContent =
          error.message ||
          words(c, "Could not read this merchant QR. Enter the UPI ID and payee name.");
    }
  };
  c.submit("#upiPayeeForm", async (fd) => {
    const { normalizeUpiId } = await import("./upi.js");
    await c.call("payment.configure", {
      upi_id: normalizeUpiId(fd.get("upi_id")),
      payee_name: fd.get("payee_name"),
      merchant_code: fd.get("merchant_code"),
      pin: fd.get("pin"),
      version: current.version,
    });
    c.notify(words(c, "UPI receiving account saved for this shop."));
    await c.render();
  });
}

const statusLabels = {
  pending: "Awaiting payment",
  received_unfulfilled: "Payment received · stock needed",
  paid: "Payment received · bill saved",
  cancelled: "Request cancelled",
  refunded: "External refund recorded",
};

export function checkoutActions(c, merchant, quote, issue) {
  if (!collectsUpi(c)) return "";
  if (!merchant.configured && c.user?.role === "manager") return "";
  if (!merchant.configured)
    return `<button type="button" id="upiSetupCheckout" ${issue ? "disabled" : ""}>${icon("qr", 20)} ${copy(c, "Pay online · UPI")}</button>`;
  return `<button type="button" id="showUpiQr" ${issue || quote.total <= 0 ? "disabled" : ""}>${icon("qr", 20)} ${label(c, "Pay online · UPI", "Online payment · UPI")}</button>`;
}

export function bindCheckout(c, merchant, quote, rows, reference, drafts, customerPayload) {
  bind(c, c.$("#upiSetupCheckout"), async () => {
    c.state.returnToBasket = true;
    await c.nav("settings");
    document.querySelector("#upiSettings")?.scrollIntoView({ block: "start" });
  });
  bind(c, c.$("#showUpiQr"), async () => {
    if (!customerPayload) return startUpiCheckout(c, merchant, quote, rows, reference, drafts);
    const contact=await customerPayload();
    if (contact!==undefined) await startUpiCheckout(c, merchant, quote, rows, reference, drafts, undefined, contact);
  });
}

export async function startUpiCheckout(c, merchant, quote, rows, reference, drafts, settlement, contact={}) {
    let result;
    if (drafts) await drafts.before("upi");
    try {
      result = await c.call("payment.create", {
        reference: reference(),
        ...(drafts ? { expected_epoch: drafts.epoch } : {}),
        lines: rows,
        quoted_prices: Object.fromEntries(
          quote.lines.map((line) => [String(line.id), line.price]),
        ),
        merchant_version: merchant.version,
        ...pricingCommit(quote),
        ...contact,
        ...(settlement ? {settlement} : {}),
      });
    } catch (error) {
      if (drafts) await drafts.failed(error);
      throw error;
    }
    if (drafts) await drafts.complete();
    c.state.basket = {};
    delete c.state.references?.sale;
    selectRequest(c.state, result);
    c.state.billTab = "upi";
    await c.render();
    document.querySelector("#upiRequest")?.focus();
}

function lines(c, request) {
  const rows = [...pricingRows(request.pricing), ...inclusiveTaxRows(request.inclusive_tax)];
  return `<ul class="upi-lines">${request.lines.map((item) => `<li><span><b><bdi>${c.html(item.name)}</bdi></b><small><bdi>${c.html(item.pack_size)}</bdi> · ${c.qty(item.qty)} ${c.html(stockUnit(c,item.unit,item.qty))} × ${exactAmount(item.unit_price_paise,c.lang)}${item.discount_bp ? " · " + copy(c,"Discount") + " " + c.qty(item.discount_bp/100) + "%" : ""}</small></span><strong>${exactAmount(item.subtotal_paise,c.lang)}</strong></li>`).join("")}</ul>` +
    (rows.length ? `<dl class="pos-pricing-readout">${rows.map(([key,paise,included])=>`<div><dt>${copy(c,key)}${included ? " (" + copy(c,"included") + ")" : ""}</dt><dd>${c.html(c.money(paise/100))}</dd></div>`).join("")}</dl>` : "");
}

function cashVerification(c, request) {
  const cash = request.settlement?.cash_paise;
  return cash ? `<label class="check"><input type="checkbox" required name="cash_received">${copy(c,"I collected the cash shown.")} <strong>${exactAmount(cash,c.lang)}</strong></label>` : "";
}
function proposedAmounts(c, request) {
  const s = request.settlement;
  const customer=request.customer?.name || s?.customer_name;
  const identity=(customer ? '<p>'+copy(c,"Customer")+' · <bdi>'+c.html(customer)+'</bdi></p>' : "")+
    (request.due_date ? '<p>'+copy(c,"Payment due date")+' · '+c.html(displayDate(c,request.due_date))+'</p>' : "");
  if (!s) return identity;
  const part = (key, n) => `<p>${copy(c,key)} · <strong>${exactAmount(n,c.lang)}</strong></p>`;
  return '<div class="upi-parts">' + part("Bill total", s.total_paise) +
    part("Cash to collect",s.cash_paise) + part("UPI requested",s.upi_paise) +
    (s.credit_paise ? part("On customer credit", s.credit_paise) : "") + identity + '</div>';
}

function creditForm(c, request) {
  if (request.status === "received_unfulfilled")
    return `<section class="card stack"><h3>${copy(c, "Save the bill after correcting stock")}</h3><p>${copy(c, "The payment has already been recorded as received.")} ${c.html(request.reason || "Check the usable shelf stock.")} ${copy(c,"Keep the original amount and bank reference.")}</p>
      <label>${copy(c, "Stock to check")}<select id="upiStockItem">${request.lines.map((item) => `<option value="${item.id}">${c.html(displayText(c,item.name))} · ${c.html(displayText(c,item.pack_size))}</option>`).join("")}</select></label><button type="button" id="upiFixStock">${copy(c, "Open stock")}</button>
      ${request.settlement ? '<p>' + copy(c,"The bill is still open. Return any cash handed over until the stock is ready. Do not pay UPI again.") + '</p>' : ""}
      <form id="retryUpi" class="stack">${cashVerification(c,request)}${pinField(c)}<button>${copy(c, "Retry bill with original payment")}</button></form>
      <details><summary>${copy(c, "Record an external refund instead")}</summary><form id="refundUnfulfilled" class="stack"><p>${copy(c,"Return {amount} to the customer in your bank or UPI app, then record its refund reference here.",{amount:exactAmount(request.amount_paise,c.lang)})}</p>
        ${bankField(c, "Bank refund reference")}${pinField(c)}
        <label class="check"><input type="checkbox" name="refund_verified" required>${copy(c, "I checked that the full refund was sent.")}</label><button>${copy(c, "Record external refund")}</button></form></details></section>`;
  if (request.status !== "pending") return "";
  return `<section class="card stack"><h3>${label(c, "Confirm money received", "Paisa mila confirm karein")}</h3><p>${copy(c, "Check your own bank or UPI app for the credit to")} <bdi dir="ltr">${c.html(request.upi_id)}</bdi>. ${copy(c,"A scan, customer screenshot or return to this screen cannot confirm payment.")}</p>
    <form id="receiveUpi" class="stack"><label>${copy(c, "Amount actually received (₹)")}<input name="received_amount" type="number" min="0.01" step="0.01" inputmode="decimal" required></label>
      ${bankField(c, "Bank transaction reference")}${cashVerification(c,request)}${pinField(c)}
      <label class="check"><input id="upiVerified" name="received" type="checkbox" required>${copy(c, "I verified this credit in the receiving account.")}</label><button id="confirmUpi" class="primary">${label(c, "Confirm payment received", "Payment mila confirm karein")}</button></form>
    <details><summary>${copy(c, "Cancel unpaid request")}</summary><form id="cancelUpi" class="stack"><p>${copy(c, "Check the receiving account before cancelling. This action does not send a refund or stop a customer from paying a previously scanned QR.")}</p><label class="check"><input name="unpaid" type="checkbox" required>${copy(c, "I checked that this payment has not been received.")}</label><button>${copy(c, "Cancel unpaid request")}</button></form></details></section>`;
}

const requestChanged =
  "This payment request changed or was removed. Check the current requests and select the one you intend to use.";
const missingRequest = (error) =>
  /Choose a saved UPI request/i.test(String(error?.message || error));
function selectRequest(state, request) {
  state.upiRequestId = request.id;
  state.upiRequestReference = request.reference;
  delete state.upiSelectionNotice;
}
function clearRequest(state) {
  delete state.upiRequestId;
  delete state.upiRequestReference;
  delete state.upiSelectionNotice;
}
function discardReplacedRequest(c) {
  clearRequest(c.state);
  c.state.upiSelectionNotice = words(c,requestChanged);
  c.$("#upiDetail")?.replaceChildren();
}
function watchPending(c, request) {
  const shared = c.workspace === "shared";
  const note = c.$("#upiScanStatus"),
    code = c.$("#upiCode"),
    launch = c.$("#openUpiApp");
  const intervalMs = 15000;
  let check = 0,
    reading = false,
    nextCheck = 0,
    delay = intervalMs;
  function show(usable) {
    code.hidden = launch.hidden = !usable;
    note.textContent = usable
      ? words(c, "Scan with a UPI app. Check the payee and amount before paying.")
      : words(c, "Reconnect and refresh this request to check its status before collecting payment.");
  }
  async function recheck() {
    if (
      document.visibilityState !== "visible" ||
      c.signal.aborted ||
      reading ||
      c.root.getAttribute("aria-busy") === "true" ||
      Date.now() < nextCheck
    )
      return;
    const ticket = ++check;
    if (shared && !navigator.onLine) {
      show(false);
      return;
    }
    reading = true;
    try {
      const current = await c.call("payment.get", { id: request.id });
      if (
        c.signal.aborted ||
        ticket !== check ||
        c.root.getAttribute("aria-busy") === "true"
      )
        return;
      delay = intervalMs;
      nextCheck = 0;
      if (!current.reference || request.reference !== current.reference) {
        show(false);
        discardReplacedRequest(c);
        await c.render();
      } else if (current.status !== "pending") {
        show(false);
        await c.render();
      } else show(true);
    } catch (error) {
      if (!c.signal.aborted && ticket === check) {
        show(false);
        if (missingRequest(error)) {
          discardReplacedRequest(c);
          await c.render();
          return;
        }
        delay = Math.min(120000, delay * 2);
        nextCheck = Date.now() + delay;
      }
    } finally {
      reading = false;
    }
  }
  function lostConnection() {
    check++;
    show(false);
  }
  function wake() {
    if (shared) show(false);
    nextCheck = 0;
    return recheck();
  }
  document.addEventListener("visibilitychange", wake);
  const interval = shared ? window.setInterval(recheck, intervalMs) : null;
  if (shared) {
    window.addEventListener("offline", lostConnection);
    window.addEventListener("online", wake);
    if (!navigator.onLine) lostConnection();
  }
  c.signal.addEventListener(
    "abort",
    () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("offline", lostConnection);
      window.removeEventListener("online", wake);
    },
    { once: true },
  );
}

export async function paymentRequests(c, box) {
  const pending = await c.call("payment.pending");
  let selectedId = c.state.upiRequestId;
  let request = null;
  if (selectedId) {
    try {
      request = await c.call("payment.get", { id: selectedId });
    } catch (error) {
      if (!missingRequest(error)) throw error;
    }
    if (c.signal.aborted) return;
    if (
      !request?.reference ||
      c.state.upiRequestReference !== request.reference
    ) {
      discardReplacedRequest(c);
      selectedId = request = null;
    }
  }
  if (c.signal.aborted) return;
  box.innerHTML = `<section class="card stack"><div class="titleline"><h2>${copy(c, "UPI requests")}</h2><button id="refreshUpi" type="button">${copy(c, "Refresh requests")}</button></div>
    ${c.state.upiSelectionNotice ? `<p class="notice" role="alert" id="upiSelectionNotice">${c.html(c.state.upiSelectionNotice)}</p>` : ""}
    ${pending.length ? `<p>${copy(c, "Open a request to show its QR or check the payment.")}</p><div class="upi-requests">${pending.map((r) => `<button type="button" data-upi-id="${r.id}" ${r.id === selectedId ? 'aria-current="true"' : ""}><span><b>${copy(c, "Request #")}${r.id} · <bdi>${c.html(r.lines[0]?.name || r.reference)}</bdi>${r.lines.length > 1 ? ` +${r.lines.length - 1}` : ""}</b><small>${copy(c,statusLabels[r.status] || r.status)} · <bdi dir="ltr">${c.html(r.reference)}</bdi></small></span><strong>${exactAmount(r.amount_paise,c.lang)}</strong></button>`).join("")}</div>` : `<p>${copy(c, "No UPI payments awaiting action.")}</p>`}
    <button type="button" id="upiBackToBill">${copy(c, "Back to new bill")}</button></section><div id="upiDetail"></div>`;
  bind(c, c.$("#refreshUpi"), () => c.render());
  bind(c, c.$("#upiBackToBill"), () => {
    c.state.billTab = "counter";
    clearRequest(c.state);
    return c.render();
  });
  box.querySelectorAll("[data-upi-id]").forEach((el) =>
    bind(c, el, async () => {
      const selected = pending.find((r) => r.id === Number(el.dataset.upiId));
      if (!selected?.reference) throw Error(requestChanged);
      selectRequest(c.state, selected);
      await c.render();
      c.root.ownerDocument
        .querySelector("#upiRequest")
        ?.focus({ preventScroll: false });
    }),
  );
  if (!request) return;
  const amount = exactAmount(request.amount_paise,c.lang);
  const detail = c.$("#upiDetail");
  detail.innerHTML = `<section class="card stack upi-checkout" id="upiRequest" tabindex="-1"><p class="upi-eyebrow">${copy(c,statusLabels[request.status] || request.status)}</p>
    <h2>${request.settlement ? copy(c,"UPI") + " · " : ""}${amount}</h2>${proposedAmounts(c,request)}<p><strong><bdi>${c.html(request.payee_name)}</bdi></strong><br><bdi dir="ltr" class="upi-address">${c.html(request.upi_id)}</bdi></p>
    ${request.status === "pending" ? `<div id="upiCode" class="upi-code"></div><p id="upiScanStatus" role="status">${copy(c, "Scan with a UPI app. Check the payee and amount before paying.")}</p><button type="button" id="openUpiApp">${copy(c, "Open a UPI app on this device")}</button>` : ""}
    <p class="muted">${copy(c, "Payment request #")}${request.id}<br><strong><bdi dir="ltr">${c.html(request.reference)}</bdi></strong>${request.bank_reference ? `<br>${copy(c, "Bank transaction")} <strong><bdi dir="ltr">${c.html(request.bank_reference)}</bdi></strong>` : ""}</p>
    ${lines(c, request)}${request.status === "pending" ? `<button type="button" id="printPendingBill">${icon("print",18)} ${copy(c,"Print unpaid bill")}</button><div class="stack" id="pendingPrintArea"></div>` : ""}${request.bill_id ? `<button type="button" id="upiViewBill">${copy(c, "Open bill #")}${request.bill_id} &amp; receipt</button>` : ""}
    ${request.status === "cancelled" && !Object.keys(c.state.basket || {}).length ? `<button type="button" id="upiReuse">${copy(c, "Use these items on a new bill")}</button>` : ""}</section>${c.user?.role === "manager" ? `<p class="notice">${copy(c,"Ask the owner to verify the payment in the receiving account.")}</p>` : creditForm(c, request)}`;
  if (request.status === "pending") {
    const { paymentQrSvg, openUpiApp } = await import("./upi.js");
    if (c.signal.aborted) return;
    c.$("#upiCode").innerHTML = paymentQrSvg(request.uri);
    c.$("#upiCode").setAttribute("role", "img");
    c.$("#upiCode").setAttribute(
      "aria-label",
      `UPI QR to pay ${amount} to ${displayText(c,request.upi_id,"ltr")}`,
    );
    c.$("#openUpiApp").onclick = () => {
      try {
        openUpiApp(request.uri);
      } catch (error) {
        c.notify(error.message, "error");
      }
    };
    let printLife;
    c.signal.addEventListener("abort", () => printLife?.abort(), {once:true});
    bind(c, c.$("#printPendingBill"), async () => {
      printLife?.abort();
      const controller = new AbortController();
      printLife = controller;
      const area = c.$("#pendingPrintArea");
      area.replaceChildren();
      const {unpaidRequest} = await import("./receipt.js");
      async function resolve() {
        if (c.signal.aborted || controller.signal.aborted) return null;
        const result = await c.call("stock.printDraft", {request_id:request.id, expected_reference:request.reference});
        if (c.signal.aborted || controller.signal.aborted) return null;
        if (result.kind === "pending") return unpaidRequest(result.request);
        if (result.kind === "paid") return result.bill;
        await c.render();
        return null;
      }
      const document = await resolve();
      if (!document || controller.signal.aborted) return;
      area.innerHTML = `<div id="thermalReceipt"></div><button type="button" id="closePendingPrint">${copy(c,"Close")}</button>`;
      c.$("#closePendingPrint").onclick = () => {
        controller.abort(); area.replaceChildren(); c.$("#printPendingBill")?.focus();
      };
      await mountReceipt({...c,signal:controller.signal}, document, {resolveBill:resolve,openPreview:true});
      if (!controller.signal.aborted) c.$("#printReceipt")?.focus();
    });
    watchPending(c, request);
  }
  bind(c, c.$("#upiViewBill"), () => openBill(c, request));
  bind(c, c.$("#upiReuse"), async () => {
    await repeatBasket(c, request, true);
  });
  bind(c, c.$("#upiFixStock"), () => {
    c.state.stockTab = "list";
    c.state.detailTab = "overview";
    c.state.stockPid = Number(c.$("#upiStockItem").value);
    return c.nav("stock");
  });
  async function confirm(payload) {
    const result = await c.call("payment.confirm", {
      id: request.id,
      expected_reference: request.reference,
      received: true,
      ...payload,
    });
    if (result.status === "paid" && result.bill_id) {
      c.notify(`UPI payment recorded. Bill #${result.bill_id} saved.`);
      await openBill(c, result);
    } else {
      c.notify(
        words(c, "Credit recorded. Review the stock issue before handing over the goods."),
      );
      await c.render();
    }
  }
  c.submit("#receiveUpi", (fd) =>
    confirm({
      received: fd.has("received"),
      received_amount: fd.get("received_amount"),
      bank_reference: fd.get("bank_reference"),
      pin: fd.get("pin"),
      ...(request.settlement?.cash_paise ? {cash_received:fd.has("cash_received")} : {}),
    }),
  );
  c.submit("#retryUpi", (fd) =>
    confirm({
      received_amount: request.amount,
      bank_reference: request.bank_reference,
      ...(request.settlement?.cash_paise ? {cash_received:fd.has("cash_received")} : {}),
      pin: fd.get("pin"),
    }),
  );
  c.submit("#cancelUpi", async () => {
    await c.call("payment.cancel", {
      id: request.id,
      expected_reference: request.reference,
    });
    c.notify(words(c, "Unpaid request cancelled."));
    await c.render();
  });
  c.submit("#refundUnfulfilled", async (fd) => {
    await c.call("payment.refund_unfulfilled", {
      id: request.id,
      expected_reference: request.reference,
      refund_verified: fd.has("refund_verified"),
      bank_reference: fd.get("bank_reference"),
      pin: fd.get("pin"),
    });
    c.notify(words(c, "External refund recorded."));
    await c.render();
  });
}

function openBill(c, request) {
  c.state.billId = request.bill_id;
  c.state.billReference = request.bill_reference;
  c.state.billTab = "history";
  c.state.billQuery = "#" + request.bill_id;
  clearRequest(c.state);
  return c.render();
}

export function returnFields(bill, c, hasDigital = bill.payment_method === "upi") {
  if (!hasDigital) return "";
  return `<label>${copy(c,"Amount actually refunded (₹)")}<input name="paid_amount" type="number" inputmode="decimal" min="0" step=".01" required></label>${bankField(c, "Bank refund reference")}
    <label class="check"><input type="checkbox" name="refund_verified" required>${copy(c,"I checked the successful outgoing refund in the merchant account.")}</label>`;
}

export function bindReturnQuote(c, bill, nextReference, finish) {
  const form = c.$("#returnForm"), box = c.$("#returnReview");
  const item = form.elements.pid, quantity = form.elements.qty, goods = form.elements.disposition;
  const holds = bill.pending_returns || [];
  let version = 0;
  const invalidate = () => { version++; box.replaceChildren(); };
  const applyItem = () => {
    invalidate();
    const line = bill.lines.find(row => row.product_id === Number(item.value));
    const held = holds.find(h => h.product_id === Number(item.value));
    quantity.step = line.unit === "kg" ? ".001" : "1";
    quantity.min = quantity.step;
    quantity.max = line.returnable;
    quantity.value = held ? held.qty : Math.min(1, line.returnable);
    quantity.readOnly = Boolean(held);
    goods.value = held?.disposition || "shelf";
    goods.disabled = Boolean(held);
    if (held) box.textContent = words(c, "An outgoing UPI refund is reserved. Review it and check the merchant account before taking action.");
  };
  if (holds.length) {
    item.value = holds[0].product_id;
    form.closest("details").open = true;
  }
  item.onchange = applyItem;
  quantity.oninput = invalidate;
  goods.onchange = invalidate;
  applyItem();
  c.submit("#returnForm", async () => {
    invalidate();
    const target = version;
    const params = {bill_id:bill.id, expected_bill_reference:bill.reference, pid:Number(item.value),
      qty:quantity.value, disposition:goods.value};
    const q = await c.call("stock.returnQuote",params);
    if (target !== version || c.signal.aborted) return;
    const cash = q.refund_cash_paise ?? (q.payment_method === "cash" ? q.refund_paise : 0);
    const digital = q.refund_upi_paise ?? (q.payment_method === "upi" ? q.refund_paise : 0);
    const credit = q.refund_credit_paise ?? 0, amount = exactAmount(q.refund_paise,c.lang);
    const needsPin = Boolean(digital || bill.payment_method === "upi");
    const refundParts = [[cash,"Cash refund"], [digital,"UPI refund"], [credit,"Credit balance reduction"]]
      .filter(([v])=>v>0).map(([v,key])=>`<p>${copy(c,key)} · <strong>${exactAmount(v,c.lang)}</strong></p>`).join("");
    const held = holds.find(h => h.product_id === params.pid);
    if ((held?.reference || null) !== q.pending_reference) {
      box.textContent = "A refund reservation changed at another counter. Reopen this bill before paying.";
      return;
    }
    box.innerHTML = `<p><b>${copy(c,"Return total")} · ${amount}</b></p>${refundParts}
      <p>${copy(c, "Up to")} ${c.qty(q.max_qty)} ${c.html(q.unit)} eligible · original price ${exactAmount(Math.round(q.original_price*100),c.lang)} per ${c.html(q.unit)}.</p>
      <p>${q.disposition === "shelf" ? "To shelf: "+c.qty(q.shelf_add)+" "+c.html(q.unit) : "Record as waste: "+c.qty(q.qty)+" "+c.html(q.unit)+" at "+exactAmount(q.waste_paise,c.lang)+". Shelf stays the same."}</p>`;
    if (q.expired_qty && q.disposition === "shelf")
      box.insertAdjacentHTML("beforeend",`<p>${c.qty(q.expired_qty)} ${c.html(q.unit)} within the return has expired and cannot be sold.</p>`);
    const common = {...params,reference:held?.reference || nextReference(),quote_key:q.quote_key};
    if (q.cash_shortfall_paise) {
      const till = exactAmount(q.cash_paise,c.lang);
      box.insertAdjacentHTML("beforeend",`<p role="alert">${copy(c, "Till")} ${till} · short by ${exactAmount(q.cash_shortfall_paise,c.lang)}. Refund blocked.</p>`);
      return;
    }
    if (digital > 0 && !held) {
      box.insertAdjacentHTML("beforeend",`<form class="stack" id="prepareReturn"><p>${copy(c, "Reserve this refund once across counters before making an external payment.")}</p>${pinField(c)}<button>${copy(c, "Reserve UPI refund")}</button></form>`);
      c.submit("#prepareReturn",async fd => {
        const reserved = await c.call("stock.prepareReturn",{...common,pin:fd.get("pin")});
        await finish(reserved.status === "pending"
          ? "Refund reserved. Check the merchant account before making one transfer."
          : "The original reservation is closed. Check the saved bill and the bank before taking any action.");
      });
      return;
    }
    const payment = (cash ? `<p>${copy(c, "Physical till:")} ${exactAmount(q.cash_paise,c.lang)} → ${exactAmount(q.cash_after_paise,c.lang)}. ${copy(c,"Record once before handing back cash.")}</p>` : "") +
      (digital && held ? `<p>${copy(c, "Reserved amount")} ${exactAmount(digital,c.lang)}. ${copy(c,"If this transfer already appears in the bank, record its reference here. Do not send it again.")}</p>${returnFields(bill,c,true)}` : "") +
      (needsPin ? pinField(c) : "");
    const action = digital ? "Record verified return" : credit ? "Record return" : "Record cash refund";
    box.insertAdjacentHTML("beforeend",`<form class="stack" id="postReturn">${payment}<button class="primary">${copy(c,action)}</button></form>`);
    c.submit("#postReturn",async fd => {
      await c.call("stock.return",{...common, ...Object.fromEntries(fd), refund_verified:fd.has("refund_verified")});
      await finish(`Return recorded on bill #${bill.id} · ${amount}.`);
    });
    if (held) {
      box.insertAdjacentHTML("beforeend",`<details><summary>${copy(c, "Cancel an unpaid reservation")}</summary><form class="stack" id="cancelReturn">${pinField(c)}
        <label class="check"><input type="checkbox" name="unpaid_verified" required>${copy(c, "I checked the bank. No outgoing payment is pending or completed.")}</label>
        <button>${copy(c, "Cancel unpaid reservation")}</button></form></details>`);
      c.submit("#cancelReturn",async fd => {
        await c.call("stock.cancelReturn",{...common,pin:fd.get("pin"),unpaid_verified:fd.has("unpaid_verified")});
        await finish("Unpaid refund reservation cancelled.");
      });
    }
  });
}

export async function mountReceipt(c, bill, {resolveBill, openPreview = false} = {}) {
  const wrap = c.$("#thermalReceipt");
  if (!wrap || !bill) return;
  if (!resolveBill && bill.settlement && bill.document_type !== "unpaid_bill") {
    const {id, reference, epoch} = bill;
    resolveBill = async () => {
      if (epoch) {
        const result = await c.call("stock.printDraft", {reference, expected_epoch:epoch});
        if (result.kind === "paid" && result.bill.id === id && result.bill.reference === reference &&
            result.bill.epoch === epoch) return result.bill;
      }
      throw Error(words(c,"The selected bill changed or was removed. Choose a saved bill to review it before printing or processing a return."));
    };
  }
  const { receiptHtml, receiptDocument, receiptPrintRequest, printReceipt } = await import("./receipt.js");
  const { mountWebPrinter } = await import("./thermal-printer.js");
  if (c.signal.aborted || c.$("#thermalReceipt") !== wrap) return;
  const paper = c.state.receiptPaper === "80" ? "80" : "58";
  wrap.innerHTML = `<h3 id="printHeading"></h3><label>${copy(c, "Thermal paper width")}<select id="receiptPaper"><option value="58">58 mm</option><option value="80">80 mm</option></select></label>
    <details ${openPreview ? "open" : ""}><summary>${copy(c, "Receipt preview")}</summary><div id="receiptPreview"></div></details>
    <button type="button" id="printReceipt">${icon("print", 18)} ${copy(c, "Print receipt")}</button><p class="muted">${copy(c, "Choose your printer or save a PDF in your device’s print dialog.")}</p><div id="thermalDestinations"></div>`;
  const select = c.$("#receiptPaper");
  select.value = paper;
  function options() {
    return { paper: select.value, workspace: c.workspace, tr:c.tr, lang:c.lang };
  }
  function redraw() {
    c.state.receiptPaper = select.value;
    c.$("#printHeading").textContent = words(c,bill.document_type === "unpaid_bill" ? "UNPAID" : bill.settlement?.due_paise ? (bill.settlement.credit_paise===bill.settlement.total_paise ? "ON CREDIT" : "PART PAID") : bill.settlement?.credit_paise ? "SETTLED" : "PAID");
    c.$("#receiptPreview").innerHTML = receiptHtml(bill, options());
  }
  async function verify() {
    if (c.signal.aborted) return null;
    const next = resolveBill ? await resolveBill() : bill;
    if (!next || c.signal.aborted || c.$("#thermalReceipt") !== wrap) return null;
    bill = next;
    redraw();
    return bill;
  }
  const request = () => receiptPrintRequest(bill, options());
  const direct = mountWebPrinter(c.$("#thermalDestinations"), request, c.tr, c.signal,
    resolveBill ? async () => await verify() && request() : undefined);
  select.onchange = () => { redraw(); direct.reset?.(); };
  redraw();
  let printing = false;
  c.$("#printReceipt").onclick = async () => {
    if (printing || c.signal.aborted) return;
    printing = true;
    try {
      if (resolveBill && !await verify()) return;
      const apple = appleBridge();
      if (apple) {
        apple.postMessage({
          action: "print", name: bill.document_type === "unpaid_bill" ? `NextRestock-unpaid-${bill.request_number ? "request-" + bill.request_number : "draft-" + bill.draft_number}.pdf` : `NextRestock-bill-${bill.id}.pdf`,
          html: receiptDocument(bill, options()),
          ...(window.MarketLaneCapabilities?.receiptPrinter ? { request: receiptPrintRequest(bill, options()) } : {}),
        });
      } else {
        await printReceipt(bill, options());
      }
    } catch (error) {
      c.notify(error.message, "error");
    } finally { printing = false; }
  };
}
