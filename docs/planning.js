import { icon } from "./icons.js";
import { words, copy, stockUnit, forecastText, displayText, displayDate } from "./operations-i18n.js";
// Mobile purchase planning, deliveries and reports use the same SQLite commands as the Mac counter.
import { bindBuyingCounts, buyingCountPrompt, effectiveQuote, linePaise, missingReview, renderBuyReview } from "./buy-review.js";
import { stagedDelivery } from "./receiving.js";
import { renderTrendDashboard } from "./trend-dashboard.js";
const actions = (c, action, payload = {}) => c.call("plan." + action, payload);
const esc = (c, v) => c.html(v == null ? "" : String(v));
const qty = (c, v) => (v == null ? "—" : c.qty(v));
const money = (c, v) => (v == null ? "—" : c.money(v));
const field = (c, label, name, type = "text", value = "", attrs = "") =>
  `<label>${copy(c,label)}<input name="${name}" type="${type}" value="${esc(c, value)}" ${attrs}></label>`;
const number = (c, label, name, value = "", step = "0.01", required = false) =>
  field(
    c,
    label,
    name,
    "number",
    value,
    `min="0" step="${step}" inputmode="decimal" ${required ? "required" : ""}`,
  );
const pin = (c) =>
  field(
    c,
    "Owner PIN",
    "pin",
    "password",
    "",
    'inputmode="numeric" pattern="[0-9]{4,12}" autocomplete="off" required',
  );
function settlementFields(c, balance = "") {
  return number(c, "Amount recorded (₹)", "amount", balance, "0.01", true) +
    `<label>${copy(c,"Payment method")}<select name="tender">${[["cash","Cash"],["bank","Bank transfer"],["upi","UPI"]]
      .map(([value,label])=>`<option value="${value}">${copy(c,label)}</option>`).join("")}</select></label>` +
    field(c,"Bank / UPI transaction reference (required for digital payments)","bank_reference","text","","maxlength=160") +
    `<p class="muted">${copy(c,"Only cash changes the physical till. Record payments after the money changes hands.")}</p>`;
}
function invoiceFields(c) {
  return field(c,"Supplier invoice number (optional)","invoice_reference") +
    field(c,"Owner PIN for supplier invoice (optional)","invoice_pin","password","","inputmode=numeric autocomplete=off");
}
const buyingActionIcons = {
  "Add to draft": "add", "Update order line": "save",
  "Save draft": "save", "Save draft changes": "save", "Approve saved order": "approve",
  "Export saved order CSV": "export", "Export order CSV": "export",
  "Save delivery receipt": "receive", "Save revised delivery date": "delivery",
  "Record order payment": "cash", "Record supplier bill payment": "cash", "Match supplier invoice": "order",
  "Save cash settings": "wallet", "Set owner PIN and opening cash": "wallet",
  "Save till close": "wallet", "Record bill due": "order", "Record supplier refund": "cash",
};
function actionLabel(c, label) {
  const name = buyingActionIcons[label];
  return name
    ? `<span class="buy-icon-label">${icon(name, 19)}<span>${copy(c,label)}</span></span>`
    : copy(c,label);
}
function buyingHeading(c, label, name) {
  return `<h2 class="buy-section-heading"><span class="buy-section-icon">${icon(name, 21)}</span><span>${copy(c,label)}</span></h2>`;
}
const button = (c, label, attrs = "", primary = false) =>
  `<button type="button" ${primary ? 'class="primary"' : ""} ${attrs}>${actionLabel(c,label)}</button>`;
const submit = (c, label, disabled = false) =>
  `<button class="primary" type="submit" ${disabled ? "disabled" : ""}>${actionLabel(c,label)}</button>`;
const opt = (c, id, text, current) =>
  `<option value="${esc(c, id)}" ${String(id) === String(current) ? "selected" : ""}>${esc(c, text)}</option>`;
const metric = (c, label, value) =>
  `<div class="metric"><small>${copy(c,label)}</small><strong>${esc(c, value)}</strong></div>`;
const hint = (c, text) => `<p class="muted">${esc(c, text)}</p>`;
const ref = () =>
  "M-" +
  Array.from(crypto.getRandomValues(new Uint32Array(3)), (x) =>
    x.toString(16),
  ).join("");
const optional = (v) => (v === "" || v == null ? null : v);

function table(c, headers, rows) {
  return `<div class="tablewrap"><table><thead><tr>${headers.map((x) => `<th scope="col">${copy(c,x)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((x) => `<td><bdi>${esc(c, x)}</bdi></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function bind(c, selector, event, handler) {
  c.root
    .querySelectorAll(selector)
    .forEach((el) =>
      el.addEventListener(event, (e) => c.run(() => handler(el, e))),
    );
}

function buyingTabs(c, current) {
  const sections = [["Orders", "order"], ["Deliveries", "delivery"], ["Cash book", "wallet"]];
  return `<div class="view-tabs buying-tabs" role="group" aria-label="${copy(c, "Buying")}">${sections.map(([label, name]) => `
    <button type="button" id="buy-tab-${name}" data-plan-tab="${label}" aria-pressed="${current === label}">${icon(name, 23)}<span>${copy(c, label)}</span></button>`).join("")}</div>`;
}

function picker(c, items, current, title) {
  return `<div class="grid2">
    ${field(c, "Find a product", "product-search", "search", "", "placeholder='Name, category, SKU or barcode'")}
    <label>${copy(c,title)}<select name="plan-product"></select></label></div>`;
}

function bindPicker(c, items, current, choose) {
  const search = c.$('[name="product-search"]');
  const select = c.$('[name="plan-product"]');
  if (!search || !select) return;
  const refresh = () => {
    const tokens = search.value
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const matches = items.filter((row) => {
      const text = [row.name, row.sku, row.barcode, row.pack_size, row.category]
        .join(" ")
        .toLowerCase();
      return tokens.every((t) => text.includes(t));
    });
    const choices = matches.slice(0, 100);
    const selected = matches.find((row) => row.id === current);
    if (selected && !choices.includes(selected)) choices.unshift(selected);
    select.innerHTML =
      opt(
        c,
        "",
        words(c,matches.length ? "Choose a product" : "No matching products"),
        current,
      ) +
      choices
        .map((r) =>
          opt(c, r.id, [displayText(c,r.name),displayText(c,r.pack_size),displayText(c,r.sku,"ltr")].join(" · "), current),
        )
        .join("");
  };
  search.addEventListener("input", refresh);
  select.addEventListener("change", () =>
    c.run(() => choose(Number(select.value) || null)),
  );
  refresh();
}

function openOrder(c, order) {
  return `PO-${order.id} · ${displayText(c,order.supplier)} · ${money(c, order.amount)}`;
}

function draftModel(saved, date) {
  if (!saved)
    return {
      id: null,
      version: null,
      reference: ref(),
      supplier: "",
      date,
      lines: [],
      dirty: true,
    };
  return {
    id: saved.id,
    version: saved.version,
    reference: saved.request_id,
    supplier: saved.supplier,
    date: saved.delivery_day,
    lines: saved.lines.map((l) => ({ ...l })),
    savedQuotes: Object.fromEntries(saved.lines.map(line=>[line.pid,line.quote])),
    dirty: false,
  };
}

async function buyingView(c, s) {
  const d = await actions(c, "overview");
  const section = s.buyTab || "Orders";
  const f = d.funds;
  const head = `<header class="pagehead"><h1>${copy(c, "Buying")}</h1></header>
    <section class="finance-summary"><div class="funds-main">${metric(c, "Available to buy", money(c, f.available))}${metric(c, "Cash on hand", money(c, f.cash))}</div>
    <div class="funds-breakdown"><span>${copy(c, "Bills due")} <b>${money(c, f.due)}</b></span><span>${copy(c, "Committed")} <b>${money(c, f.committed)}</b></span><span>${copy(c, "Reserve")} <b>${money(c, f.reserve)}</b></span></div></section>
    ${["sample","showcase"].includes(c.workspace) ? hint(c, words(c, "Practice owner PIN · 2468")) : ""}
    ${buyingTabs(c, section)}`;
  let details;
  if (section === "Cash book") details = await cashBook(c, d);
  else if (section === "Deliveries") details = await deliveries(c, s, d);
  else details = await orderDesk(c, s, d);
  const note=s.reviewNote;
  delete s.reviewNote;
  const confirmation = note ? '<div class="notice" role="status">'+esc(c,note)+'</div>' : '';
  c.root.innerHTML = confirmation + head + details.content;
  bind(c, "[data-plan-tab]", "click", async (el) => {
    s.buyTab = el.dataset.planTab;
    await c.render();
  });
  details.bind();
}

async function cashBook(c, d) {
  const preview = await actions(c, "till_preview");
  const past = await actions(c, "closes");
  const closeForm = !d.funds.owner_ready
    ? ""
    : `<section class="card stack">${buyingHeading(c, "Close till", "wallet")}
    <p>${esc(c, displayDate(c,preview.day))} · Physical cash expected <strong>${money(c, preview.expected)}</strong> ${copy(c, "· Today's net UPI in the bank")} ${money(c, preview.upi)}</p>
    ${
      preview.closed
        ? `<p>${copy(c, "Count saved ·")} ${money(c, preview.closed.counted)} counted · ${money(c, preview.closed.variance)} difference.</p>`
        : `<form class="stack" id="p-close">${number(c, "Physical cash counted (₹)", "counted", "", "0.01", true)}
      ${field(c, "Reason for any difference", "reason")}<label class="check"><input type="checkbox" name="post">${copy(c, "Post the difference to physical cash")}</label>
      <p class="muted">${copy(c, "Leave unchecked to save the count without changing cash.")}</p>${pin(c)}${submit(c, "Save till close")}</form>`
    }
    ${
      past.length
        ? `<details><summary>${copy(c, "Till close history")}</summary>${table(
            c,
            [
              "Date",
              "Expected",
              "Counted",
              "Difference",
              "Cash adjustment",
              "Net UPI",
              "Reason",
            ],
            past.map((r) => [
              displayDate(c,r.day),
              money(c, r.expected),
              money(c, r.counted),
              money(c, r.variance),
              money(c, r.adjustment),
              money(c, r.upi),
              r.reason,
            ]),
          )}</details>`
        : ""
    }</section>`;
  const f = d.funds,
    unpaid = d.bills.filter((b) => !b.paid_on);
  const setup = `<section class="card">${buyingHeading(c, f.owner_ready ? "Cash settings" : "Set up the cash book", "wallet")}
    ${hint(c, words(c, "Opening cash is fixed after the first cash entry or count. Use Close till to record a difference."))}
    <form id="p-funds" class="stack"><div class="grid2">
      ${field(c, "Opening cash (₹)", "opening", "number", f.opening, `min="0" step="0.01" required ${f.opening_locked ? "readonly" : ""}`)}
      ${number(c, "Cash reserve (₹)", "reserve", f.reserve, "0.01", true)}
      ${number(c, "Per-order spending cap (₹, optional)", "cap", f.cap ?? "")}
      ${pin(c)}${f.owner_ready ? "" : field(c, "Confirm owner PIN", "confirm_pin", "password", "", 'inputmode="numeric" pattern="[0-9]{4,12}" autocomplete="new-password" required')}</div>${submit(c, f.owner_ready ? "Save cash settings" : "Set owner PIN and opening cash")}</form></section>`;
  const bills = f.owner_ready
    ? `<section class="card">${buyingHeading(c, "Supplier bills", "order")}
    <form id="p-newbill" class="stack">
      ${field(c, "Supplier bill reference", "reference", "text", "", "required")}${number(c, "Amount due (₹)", "amount", "", "0.01", true)}
      ${pin(c)}${submit(c, "Record bill due")}</form></section>
    ${
      unpaid.length
        ? `<section class="card">${buyingHeading(c, "Record a bill payment", "cash")}<form class="stack" id="p-billpay">
      <label>${copy(c, "Unpaid bill")}<select name="bill_id">${unpaid.map((b) => opt(c, b.id, `${displayText(c,b.reference,"ltr")} · ${money(c, b.balance)}`)).join("")}</select></label>
      ${settlementFields(c,unpaid[0]?.balance)}${pin(c)}${submit(c, "Record supplier bill payment")}</form></section>`
        : ""
    }
    ${
      d.bills.length
        ? `<section class="card"><h2>${copy(c, "Bill history")}</h2>${table(
            c,
            ["Reference","Amount","Net paid","Outstanding","Payment"],
            d.bills.map((b) => [
              displayText(c,b.reference,"ltr"),
              money(c,b.amount),money(c,b.paid),money(c,b.balance),
              displayDate(c,b.paid_on) || words(c,"Due"),
            ]),
          )}</section>`
        : ""
    }${d.bill_payments?.length ? `<details class="card"><summary>${copy(c,"Recent supplier bill payments")}</summary>${table(c,["Bill","Day","Payment method","Amount","Bank reference"],d.bill_payments.map(e=>[displayText(c,e.bill),displayDate(c,e.day),e.tender,money(c,e.amount),displayText(c,e.external_ref,"ltr")]))}</details>` : ""}`
    : "";
  return {
    content:
      setup +
      closeForm +
      (c.workspace === "live" || c.workspace === "shared"
        ? `<section class="card stack"><h2>${copy(c, "UPI collections")}</h2>
      <div class="grid2">${metric(c, "Recorded UPI net", money(c, f.upi_net ?? 0))}${metric(c, "Received, awaiting fulfilment", money(c, f.upi_unfulfilled ?? 0))}</div>
      <p class="muted">${copy(c, "Verified credits less recorded UPI refunds. The cash drawer tracks physical cash separately.")}</p></section>`
        : "") +
      bills,
    bind() {
      c.submit("#p-close", async (form) => {
        await actions(c, "close_till", {
          day: preview.day,
          expected: preview.expected,
          counted: form.get("counted"),
          reason: form.get("reason"),
          post_adjustment: form.has("post"),
          pin: form.get("pin"),
          reference: "close-" + preview.day,
        });
        c.notify(words(c, "Till count recorded."));
        await c.render();
      });
      c.submit("#p-funds", async (data) => {
        if (!f.owner_ready && data.get("pin") !== data.get("confirm_pin")) {
          throw new Error(words(c, "Both owner PIN entries must match."));
        }
        await actions(c, f.owner_ready ? "configure" : "setup", {
          opening: data.get("opening"), reserve: data.get("reserve"), pin: data.get("pin"),
          cap: optional(data.get("cap")),
        });
        c.notify(words(c, "Cash book saved."));
        await c.render();
      });
      if (!f.owner_ready) return;
      c.submit("#p-newbill", async (data) => {
        await actions(c, "add_bill", Object.fromEntries(data));
        c.notify(words(c, "Supplier bill recorded."));
        await c.render();
      });
      if (unpaid.length) {
        const billForm=c.$("#p-billpay");
        billForm.elements.bill_id.onchange=()=>{billForm.elements.amount.value=unpaid.find(b=>b.id===Number(billForm.elements.bill_id.value)).balance;};
      }
      if (unpaid.length)
        c.submit("#p-billpay", async (data) => {
          const bill = unpaid.find(b=>b.id===Number(data.get("bill_id")));
          await actions(c,"pay_bill",{...Object.fromEntries(data),bill_reference:bill.reference,
                                     reference:`bill-payment-${bill.id}-${Math.round(bill.paid*100)}`});
          c.notify(words(c,"Supplier bill payment recorded."));
          await c.render();
        });
    },
  };
}

async function currentDraft(c,s,date) {
  const key=s.draftId || "new";
  s.drafts ||= {};
  if(!s.drafts[key]) {
    const saved=s.draftId ? await actions(c,"order",{order_id:s.draftId}) : null;
    s.drafts[key]=draftModel(saved,date);
  }
  return s.drafts[key];
}

async function orderDesk(c, s, d) {
  const drafts = d.orders.filter((o) => o.state === "draft");
  const key = s.draftId || "new";
  const draft = await currentDraft(c,s,d.today);
  if (d.items.length === 1) s.pid = d.items[0].id;
  const pid = s.pid;
  const product = d.items.find((item) => item.id === pid);
  const plan = product ? await actions(c, "suggestion", { pid }) : null;
  const previous = draft.lines.find((line) => line.pid === pid);
  const quote = plan ? effectiveQuote(draft,pid,plan) : null;
  const lot = quote ? quote[1] / 1000 : null;
  const ready = Boolean(product && (product.prices_set || previous));
  const funds = d.funds;
  const total = draft.lines.reduce((sum,line)=>sum+linePaise(line),0)/100;
  const lineForm = product
    ? `${buyingCountPrompt(c, product)}<p class="muted">${esc(c, forecastText(c,plan.forecast))}</p>
    ${plan.purchase.date_note ? `<p class="notice">${c.html(plan.purchase.date_note)}</p>` : ""}
    <div class="grid3">${metric(c, "Expected", qty(c, plan.purchase.demand))}${metric(c, "Usable", qty(c, plan.purchase.usable))}
    ${metric(c, words(c,"Incoming by") + " " + displayDate(c,plan.forecast.through), qty(c, plan.purchase.incoming))}</div>
    ${hint(
      c,
      plan.purchase.overdue
        ? `PO-${plan.purchase.overdue.order_id} · ${qty(c, plan.purchase.overdue.outstanding)} still due from ${plan.purchase.overdue.supplier}. Follow up before reordering.`
        : plan.purchase.lots == null
          ? words(c, "Enter supplier lots manually or complete counts and a sales estimate.")
          : (c.lang==="en"||c.lang==="hi" ? `Suggested ${plan.purchase.lots} supplier lot(s) · ${qty(c, plan.purchase.quantity)} ${product.unit}` : words(c,"Suggested supplier lots: {lots} · {quantity}", {lots:qty(c,plan.purchase.lots),quantity:qty(c,plan.purchase.quantity)+" "+stockUnit(c,product.unit,plan.purchase.quantity)})),
    )}
    ${
      ready
        ? `<form id="p-addline" class="stack">${number(
            c,
            words(c,"Supplier lots · {quantity} each @ {price} per {unit}",{quantity:qty(c,lot)+" "+stockUnit(c,product.unit,lot),price:money(c,quote[2]/100),unit:stockUnit(c,product.unit)}),
            "lots",
            previous
              ? (Number.isInteger(Math.round(previous.quantity*1000)/quote[1]) ? Math.round(previous.quantity*1000)/quote[1] : "")
              : plan.purchase.lots || "",
            "1",
            true,
          )}
      ${submit(c, previous ? "Update order line" : "Add to draft")}</form>`
        : `<p class="notice">${copy(c, "Set purchase and selling prices in Stock before ordering this item.")}</p>${button(c,"Set prices",'id="p-prices"')}`
    }`
    : "";
  const lineList = draft.lines
    .map(
      (l) => `<div class="card"><strong><bdi>${esc(c, l.name)}</bdi></strong>
    ${hint(c, `${displayText(c,l.sku,"ltr")} · ${qty(c, l.quantity)} ${stockUnit(c,l.unit,l.quantity)} × ${money(c, l.quote[2] / 100)}`)}
    <div class="actions">${button(c, "Edit quantity", `data-pedit="${Number(l.pid)}"`)}
    ${button(c, "Remove", `data-premove="${Number(l.pid)}"`)}</div></div>`,
    )
    .join("");
  const form = `<section class="card">${buyingHeading(c, "Supplier order", "order")}
    ${!d.orders.length && !funds.owner_ready ? hint(c, words(c, "You can order before your first customer bill.")) : ""}
    <label>${copy(c, "Draft")}<select id="p-draft">${opt(c, "", words(c,"New order"), s.draftId || "")}
    ${drafts.map((o) => opt(c, o.id, openOrder(c, o), s.draftId)).join("")}</select></label>
    <div class="grid2">
      ${field(c, "Supplier", "supplier", "text", draft.supplier, "required")}
      ${field(c, "Expected delivery", "delivery_day", "date", draft.date, "required")}</div></section>
    <section class="card"><h2>${copy(c, "Add products")}</h2>
      ${d.items.length ? picker(c, d.items, pid, "Product to order") + lineForm : hint(c, words(c, "Add a shop product under Stock to begin an order.")) + button(c, "Add a product", 'id="p-new-product"')}</section>
    <section class="card"><h2>${copy(c, "Order lines ·")} ${esc(c, money(c, total))}</h2>${lineList || hint(c, words(c, "Choose a product and enter the supplier lots."))}
    ${hint(
      c,
      words(c,"After approval, available cash will be {amount}.",{amount:money(c,funds.available-total)}) + " " +
        (funds.cap == null ? "" : words(c,"Owner cap: {amount}.",{amount:money(c,funds.cap)})),
    )}
    ${button(c, draft.id ? "Save draft changes" : "Save draft", 'id="p-save" ' + (!draft.lines.length ? "disabled" : ""), true)}</section>
    ${
      draft.id
        ? `<section class="card"><h2>${copy(c, "Review saved order")}</h2><div class="actions">${button(c, "Export saved order CSV", 'id="p-export"')}
      ${button(c, "Reload saved draft", 'id="p-reload"')}</div>
      ${
        funds.owner_ready
          ? `<form id="p-approve" class="stack">${pin(c)}${submit(c, "Approve saved order", draft.dirty)}</form>
        ${hint(c, words(c, "Save any changes before approval. Approval commits the quoted total. Cash changes on payment."))}`
          : hint(
              c,
              words(c, "Set an owner PIN and opening balance in Cash book to approve orders."),
            ) + button(c, "Open cash book", 'id="p-open-cash"')
      }</section>`
        : ""
    }`;
  return {
    content: form,
    bind() {
      bindBuyingCounts(c, "Orders");
      bind(c, "#p-new-product", "click", () => { c.state.stockAction = "add"; return c.nav("stock"); });
      bind(c, "#p-prices", "click", () => {
        delete c.state.returnToBilling;
        c.state.buyingReturn = {pid, tab: "Orders"};
        c.state.focusPid = pid;
        c.state.stockAction = "prices";
        return c.nav("stock");
      });
      bind(c, "#p-open-cash", "click", () => {
        s.buyTab = "Cash book";
        return c.render();
      });
      bind(c, "#p-draft", "change", async (el) => {
        s.draftId = Number(el.value) || null;
        s.pid = null;
        await c.render();
      });
      for (const [name, keyName] of [
        ["supplier", "supplier"],
        ["delivery_day", "date"],
      ]) {
        c.$(`[name="${name}"]`).addEventListener("input", (e) => {
          draft[keyName] = e.target.value;
          draft.dirty = true;
          const approval = c.$("#p-approve button");
          if (approval) approval.disabled = true;
        });
      }
      bindPicker(c, d.items, pid, async (id) => {
        s.pid = id;
        await c.render();
      });
      if (ready)
        c.submit("#p-addline", async (data) => {
          const n = Number(data.get("lots"));
          if (!Number.isSafeInteger(n) || n <= 0)
            throw new Error("Enter a positive whole number of supplier lots.");
          const line = {
            pid,
            name: quote[0],
            unit: product.unit,
            sku: product.sku,
            quote,
            quantity: (n * quote[1]) / 1000,
          };
          draft.lines = draft.lines.filter((l) => l.pid !== pid);
          draft.lines.push(line);
          draft.dirty = true;
          await c.render();
        });
      bind(c, "[data-pedit]", "click", async (el) => {
        s.pid = Number(el.dataset.pedit);
        await c.render();
        c.$("#p-addline input")?.focus();
      });
      bind(c, "[data-premove]", "click", async (el) => {
        draft.lines = draft.lines.filter(
          (l) => l.pid !== Number(el.dataset.premove),
        );
        draft.dirty = true;
        await c.render();
      });
      bind(c, "#p-save", "click", async () => {
        const saved = await actions(c, "save_draft", {
          supplier: draft.supplier,
          delivery_day: draft.date,
          lines: draft.lines,
          request_id: draft.reference,
          order_id: draft.id,
          order_reference: draft.id ? draft.reference : undefined,
          version: draft.version,
        });
        delete s.drafts[key];
        s.draftId = saved.id;
        s.drafts[saved.id] = draftModel(saved, d.today);
        c.notify(words(c, "Supplier draft saved."));
        await c.render();
      });
      if (!draft.id) return;
      bind(c, "#p-reload", "click", async () => {
        if (
          draft.dirty &&
          !confirm(words(c, "Discard unsaved edits and reload the saved order?"))
        )
          return;
        const saved = await actions(c, "order", { order_id: draft.id });
        if (saved.state === "approved") {
          s.buyTab = "Deliveries";
          s.deliveryId = saved.id;
          s.draftId = null;
        }
        delete s.drafts[key];
        await c.render();
      });
      bind(c, "#p-export", "click", () => exportOrder(c, draft.id));
      if (funds.owner_ready)
        c.submit("#p-approve", async (data) => {
          if (draft.dirty)
            throw new Error("Save the draft changes before approval.");
          await actions(c, "approve", {
            order_id: draft.id,
            order_reference: draft.reference,
            version: draft.version,
            pin: data.get("pin"),
          });
          s.deliveryId = draft.id;
          s.draftId = null;
          delete s.drafts[key];
          s.buyTab = "Deliveries";
          c.notify(words(c, "Order approved. Spending is committed."));
          await c.render();
        });
    },
  };
}

async function exportOrder(c, id) {
  const file = await actions(c, "export", { order_id: id });
  await c.saveFile(`NextRestock-${file.filename}`, file.mime, file.text);
}

async function deliveries(c, s, d) {
  const approved = d.orders.filter((o) => o.state === "approved");
  if (!approved.length)
    return {
      content:
        `<section class="card">${buyingHeading(c, "Deliveries", "delivery")}<p>${copy(c, "Approve a supplier order to receive stock and record payment.")}</p></section>`,
      bind() {},
    };
  if (!approved.some((o) => o.id === s.deliveryId))
    s.deliveryId = approved[0].id;
  const o = await actions(c, "order", { order_id: s.deliveryId });
  const due = o.lines.filter((l) => l.outstanding > 0);
  const stockById = new Map(d.items.map(item => [item.id, item]));
  const receivedCounts = o.lines.filter(line => line.received > 0)
    .map(line => buyingCountPrompt(c, stockById.get(line.pid))).join("");
  const needsRefund = o.refund_due > 0;
  const following =
    due.length || needsRefund
      ? `<section class="card stack"><h2>${copy(c, "Supplier follow-up")}</h2>
    ${
      due.length
        ? `${o.delivery_day < d.today ? hint(c, words(c, "The delivery date has passed. Ask the supplier before reordering.")) : ""}
      <details><summary>${copy(c, "Revise confirmed delivery date")}</summary><form id="p-eta" class="stack">
        ${field(c, "New confirmed delivery date", "delivery_day", "date", "", `min="${esc(c, d.today)}" required`)}
        ${field(c, "Supplier confirmation or note", "reason", "text", "", "required")}${pin(c)}${submit(c, "Save revised delivery date")}</form></details>
      <details><summary>${copy(c, "Cancel undelivered balance")}</summary><form id="p-cancel" class="stack">
        ${hint(c, words(c, "Only quantities still due will be cancelled. Any prepaid balance stays due back until the supplier returns the money."))}
        ${field(c, "Reason for cancellation", "reason", "text", "", "required")}<label class="check"><input type="checkbox" required>${copy(c, "I confirm this cancellation")}</label>
        ${pin(c)}${submit(c, "Cancel undelivered balance")}</form></details>`
        : ""
    }
    ${
      needsRefund
        ? `<form class="stack" id="p-supplier-refund"><p>${copy(c, "Supplier refund due")} <strong>${money(c, o.refund_due)}</strong></p>
      ${field(c, "Supplier cash refund receipt or reference", "reason", "text", "", "required")}
      ${settlementFields(c,o.refund_due)}${pin(c)}${submit(c, "Record supplier refund")}</form>`
        : ""
    }</section>`
      : "";
  const audit = o.followups.length
    ? `<details class="card"><summary>${copy(c, "Supplier follow-up history")}</summary>
    ${table(
      c,
      ["Day", "Action", "Prior date", "Revised date", "Value", "Supplier note"],
      o.followups.map((r) => [
        displayDate(c,r.day),
        r.action,
        r.prior_day,
        displayDate(c,r.delivery_day),
        money(c, r.amount),
        r.reason,
      ]),
    )}</details>`
    : "";
  const staged = stagedDelivery(c, s, o, due, stockById);
  const receiveForm = staged ? staged.html : due.length
    ? `<section class="card">${buyingHeading(c, "Receive stock", "receive")}
    ${hint(c, words(c, "Enter only quantities that arrived. Use the same delivery note reference if you retry this receipt."))}
    <form id="p-receive" class="stack">
    ${field(c, "Delivery note reference", "reference", "text", "", "required")}
    ${invoiceFields(c)}
    ${due
      .map(
        (
          l,
        ) => `<details class="card" ${due.length === 1 ? "open" : ""}><summary><bdi>${esc(c, l.name)}</bdi> · ${esc(c, qty(c, l.outstanding))} ${esc(c, l.unit)} due</summary>
      ${field(c, `Received quantity · ${displayText(c,l.sku,"ltr")}`, "q-" + l.pid, "number", "", `min="0" max="${Number(l.outstanding)}" step="${l.unit === "kg" ? "0.001" : "1"}" inputmode="decimal"`)}
      ${field(c, "Batch expiry (optional)", "e-" + l.pid, "date")}
      ${field(c,"Invoiced unit cost (₹), optional","cost-"+l.pid,"number","","min=0 step=0.01 inputmode=decimal")}
      <small>${copy(c,"Quoted unit cost")}: ${money(c,l.unit_cost)}</small></details>`,
      )
      .join("")}
    ${submit(c, "Save delivery receipt")}</form></section>`
    : hint(
        c,
        o.cancelled
          ? words(c, "Undelivered quantities cancelled.")
          : words(c, "All ordered quantities have arrived."),
      );
  const unmatched=o.notes.filter(n=>!n.invoice_reference);
  const selectedNote=unmatched.find(n=>n.reference===s.invoiceDeliveryReference) || unmatched[0];
  const matchInvoice=selectedNote ? `<details class="card"><summary>${copy(c,"Match invoice to a recorded delivery")}</summary>
    <label>${copy(c,"Recorded delivery")}<select id="p-invoice-note">${unmatched.map(n=>opt(c,n.reference,displayText(c,n.reference,"ltr"),selectedNote.reference)).join("")}</select></label>
    ${hint(c,words(c,"Check each invoiced unit cost. Stock quantities and earlier bills stay unchanged."))}
    <form class="stack" id="p-late-invoice">${field(c,"Supplier invoice number","invoice_reference","text","","required maxlength=160")}
    ${selectedNote.lines.map(l=>field(c,`${displayText(c,l.name)} · ${c.qty(l.quantity)} ${displayText(c,l.unit)} · ${words(c,"Invoiced unit cost (₹)")}`,
      "cost-"+l.pid,"number",l.quoted_cost,"required min=0 step=0.01 inputmode=decimal")).join("")}
    ${pin(c)}${submit(c,"Match supplier invoice")}</form></details>` : "";
  const content = `<section class="card">${buyingHeading(c, "Approved orders", "delivery")}<label>${copy(c, "Supplier order")}<select id="p-delivery">
    ${approved.map((row) => opt(c, row.id, openOrder(c, row), o.id)).join("")}</select></label>
    ${hint(c, `${words(c,"Expected")} ${displayDate(c,o.delivery_day)} · ${o.paid_on ? words(c,"Paid")+" "+displayDate(c,o.paid_on) : words(c,o.obligation ? "Payment outstanding" : "Nothing payable")}`)}
    <p>${copy(c,"Quoted order")} ${money(c,o.amount)} · ${copy(c,"Reconciled order")} ${money(c,o.obligation)} ·
    ${copy(c,"Net paid")} ${money(c,o.paid)} · ${copy(c,"Outstanding")} ${money(c,o.balance)}</p>
    ${table(
      c,
      ["Product", "Ordered", "Received", "Outstanding", "Cancelled"],
      o.lines.map((l) => [
        `${displayText(c,l.name)} · ${displayText(c,l.pack_size)}`,
        qty(c, l.quantity),
        qty(c, l.received),
        qty(c, l.outstanding),
        qty(c, l.cancelled),
      ]),
    )}
    ${button(c, "Export order CSV", 'id="p-export"')}</section>${following}${receiveForm}${receivedCounts}${matchInvoice}${audit}
    ${
      o.notes.length
        ? `<details class="card"><summary>${copy(c, "Recorded delivery notes")}</summary>${table(
            c,
            ["Reference", "Received"],
            o.notes.map((n) => [displayText(c,n.reference,"ltr"), displayDate(c,n.received_on)]),
          )}</details>`
        : ""
    }
    ${o.invoices?.length ? `<details class="card"><summary>${copy(c,"Supplier invoice reconciliation")}</summary>${table(c,
        ["Invoice","Product","Quantity","Quoted unit cost","Invoiced unit cost","Variance"],o.invoices.map(r=>[displayText(c,r.invoice_reference,"ltr"),displayText(c,r.name),qty(c,r.quantity),money(c,r.quoted_cost),money(c,r.unit_cost),money(c,r.variance)]))}</details>` : ""}
    ${o.payments?.length ? `<details class="card"><summary>${copy(c,"Supplier payments and refunds")}</summary>${table(c,
        ["Day","Action","Payment method","Amount","Bank reference"],o.payments.map(r=>[displayDate(c,r.day),r.direction,r.tender,money(c,r.amount),displayText(c,r.external_ref,"ltr")]))}</details>` : ""}
    ${
      o.balance > 0
        ? `<section class="card">${buyingHeading(c, "Record order payment", "cash")}<form id="p-orderpay" class="stack">
      ${settlementFields(c,o.balance)}${pin(c)}${submit(c, "Record order payment")}</form></section>`
        : ""
    }`;
  return {
    content,
    bind() {
      bindBuyingCounts(c, "Deliveries");
      bind(c, "#p-delivery", "change", async (el) => {
        s.deliveryId = Number(el.value);
        await c.render();
      });
      bind(c, "#p-export", "click", () => exportOrder(c, o.id));
      if (selectedNote) {
        bind(c,"#p-invoice-note","change",async el=>{s.invoiceDeliveryReference=el.value;await c.render();});
        c.submit("#p-late-invoice",async form=>{
          await actions(c,"invoice",{order_id:o.id,order_reference:o.request_id,delivery_reference:selectedNote.reference,
            invoice_reference:form.get("invoice_reference"),pin:form.get("pin"),
            lines:selectedNote.lines.map(l=>({pid:l.pid,invoice_unit_cost:form.get("cost-"+l.pid)}))});
          c.notify(words(c,"Supplier invoice reconciled."));await c.render();
        });
      }
      if (staged) staged.bind();
      else if (due.length)
        c.submit("#p-receive", async (form) => {
          const lines = due
            .filter((l) => Number(form.get("q-" + l.pid)) > 0)
            .map((l) => ({
              pid: l.pid,
              quantity: form.get("q-" + l.pid),
              expiry: optional(form.get("e-" + l.pid)), invoice_unit_cost:optional(form.get("cost-"+l.pid)),
            }));
          await actions(c, "receive", {
            order_id: o.id,
            order_reference: o.request_id,
            reference: form.get("reference"), invoice_reference:form.get("invoice_reference"), pin:form.get("invoice_pin"),
            lines,
          });
          c.notify(words(c, "Delivery received into the godown."));
          await c.render();
        });
      for (const [selector, kind] of [
        ["#p-eta", "reschedule"],
        ["#p-cancel", "cancel"],
        ["#p-supplier-refund", "refund"],
      ]) {
        c.submit(selector, async (form) => {
          await actions(
            c,
            kind === "refund" ? "supplier_refund" : "follow_up",
            {
              ...Object.fromEntries(form),
              action: kind,
              order_id: o.id,
              version: o.version,
              order_reference: o.request_id,
              reference: `${kind}-${o.id}-${o.version}`,
            },
          );
          c.notify(words(c, "Supplier follow-up recorded."));
          await c.render();
        });
      }
      if (o.balance > 0)
        c.submit("#p-orderpay", async (form) => {
          await actions(c, "pay_order", {
            ...Object.fromEntries(form),reference:`order-payment-${o.id}-${o.version}`,order_id: o.id,
            order_reference: o.request_id,
            pin: form.get("pin"),
            version: o.version,
          });
          c.notify(words(c, "Supplier order payment recorded."));
          await c.render();
        });
    },
  };
}

function selectReportProduct(data, s) {
  const p = data.items.find((i) => i.id === s.trendPid) || data.items[0];
  s.trendPid = p?.id || null;
  return p;
}

async function demand(c, s, data) {
  const p = selectReportProduct(data, s);
  if (!p)
    return {
      content: hint(c, words(c, "Add a product under Stock to estimate demand.")),
      bind() {},
    };
  const { forecast: f } = await actions(c, "suggestion", { pid: p.id });
  const content = `<section class="stack">
    <div class="grid2">${metric(c, "Expected " + p.unit, qty(c, f.demand))}${metric(c, "Next delivery", displayDate(c,f.through))}</div>
    <p>${esc(c, forecastText(c,f))}</p>
    ${hint(
      c,
      (f.limited ? "Limited history. " : "") +
        "Matching days with bills: " +
        Object.entries(f.samples)
          .map(([d, n]) => `${d} ${n}`)
          .join(" · "),
    )}
    </section><section class="stack"><h3>${copy(c, "Adjust today’s estimate")}</h3>
    <form id="p-adjust" class="stack">${number(c, `Expected quantity (${p.unit})`, "quantity", f.demand ?? "", p.unit === "kg" ? "0.001" : "1", true)}
    ${field(c, "Reason", "reason", "text", f.reason || "", "required")}${submit(c, "Save adjusted estimate")}</form>
    ${f.source === "adjustment" ? button(c, "Remove today’s adjustment", 'id="p-clear"') : ""}</section>`;
  return {
    shown: f,
    content,
    bind() {
      c.submit("#p-adjust", async (form) => {
        await actions(c, "adjust", { pid: p.id, ...Object.fromEntries(form) });
        c.notify(words(c, "Adjusted estimate saved."));
        await c.render();
      });
      bind(c, "#p-clear", "click", async () => {
        await actions(c, "clear_adjustment", { pid: p.id });
        c.notify(words(c, "Adjustment removed."));
        await c.render();
      });
    },
  };
}

function trialEditor(c, data) {
  const values = data.trial?.settings || data.defaults;
  const periods = ["before", "during"]
    .map(
      (
        k,
      ) => `<fieldset><legend>${k === "before" ? words(c, "Before the trial") : words(c, "During the trial")}</legend><div class="grid2">
    ${field(c, "Start", k + "_start", "date", values[k + "_start"], "required")}${field(c, "End", k + "_end", "date", values[k + "_end"], "required")}
    ${number(c, "Ordering minutes", k + "_minutes", values[k + "_minutes"] ?? "")}${number(c, "Empty-shelf hours", k + "_empty_hours", values[k + "_empty_hours"] ?? "")}
    </div></fieldset>`,
    )
    .join("");
  return {
    content: `<section class="tr-card"><h2>${copy(c, "Trial periods and costs")}</h2>
    ${hint(c, words(c, "Sales and waste come from shop records. Enter measured time for each period. Leave unmeasured time blank."))}
    <form id="p-trial" class="stack">${periods}${number(c, "Planner cost for trial (₹)", "planner_cost", values.planner_cost ?? 0, "0.01", true)}
    ${submit(c, "Save shop trial")}</form></section>
    <details class="tr-card"><summary>${copy(c, "Monthly value example")}</summary><p>${copy(c, "50 extra packs at ₹8 contribution plus 10 fewer wasted cups at ₹30 gives ₹700. A ₹500 planner cost leaves ₹200.")}</p></details>`,
    bind() {
      c.submit("#p-trial", async (form) => {
        const payload = Object.fromEntries(
          Array.from(form, ([k, v]) => [k, optional(v)]),
        );
        await actions(c, "save_trial", payload);
        c.notify(words(c, "Trial saved."));
        await c.render();
      });
    },
  };
}

export async function renderPlanning(ctx) {
  const state = (ctx.state.planning ||= {});
  if (ctx.page==="buy-review") {
    const pid=ctx.reviewProductId;
    const data=await actions(ctx,"overview");
    const product=data.items.find(item=>item.id===pid);
    if (!product) return missingReview(ctx,state);
    const [draft,plan]=await Promise.all([currentDraft(ctx,state,data.today),actions(ctx,"suggestion",{pid})]);
    return renderBuyReview(ctx,state,data,draft,product,plan);
  }
  if (ctx.state.focusPid != null) {
    if (ctx.page === "buying") {
      state.pid = Number(ctx.state.focusPid);
      state.buyTab = "Orders";
    } else {
      state.trendPid = Number(ctx.state.focusPid);
      state.trendTab = "product";
      state.openDemand = true;
    }
    delete ctx.state.focusPid;
  }
  if (ctx.page === "buying") await buyingView(ctx, state);
  else await renderTrendDashboard(ctx, state, { demand, trialEditor });
}
