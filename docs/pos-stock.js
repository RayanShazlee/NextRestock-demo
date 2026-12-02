// Resolve an unsellable item without abandoning or charging the current basket.
import { copy, words, stockUnit } from "./operations-i18n.js";

import {bindCountReview, reviewedCount} from "./count-audit.js";
export {countedLocations} from "./count-audit.js";

const locations = ["shelf", "godown"];
const labels = { shelf: "Shelf", godown: "Godown" };

function countFields(c, p) {
  const step = p.unit === "kg" ? ".001" : "1";
  const inputs = locations
    .map(
      (location) =>
        `<label>${copy(c, labels[location])} · ${copy(c, p.unit)}
    <input name="${location}" type="number" min="0" step="${step}" inputmode="${p.unit === "kg" ? "decimal" : "numeric"}" autocomplete="off"></label>`,
    )
    .join("");
  return `<form id="posCountForm" class="stack"><p>${copy(c, "Count the units you can see. Leave any location you did not count blank.")}</p>
    <div class="grid2">${inputs}</div><section data-count-review class="notice stack" hidden></section>
    <label>${copy(c, "Expiry for additional units (optional)")}<input name="expiry" type="date"></label>
    <button class="primary">${copy(c, "Save physical count")}</button></form>`;
}

export function stockResolution(c, el, p, reason, session, actions) {
  const count = ["Count shelf", "Count godown", "Out of stock"].includes(
    reason,
  );
  const refill = reason === "Refill shelf";
  const price = reason === "Set price";
  const qty = (location) =>
    p[location] == null
      ? copy(c, "Count needed")
      : c.html(c.qty(p[location]) + " " + stockUnit(c, p.unit, p[location]));
  const title = count
    ? "Enter physical count"
    : refill
      ? "Move to shelf"
      : price
        ? "Set price"
        : reason
          ? "Review expiry"
          : "Ready to add to this bill.";
  el.hidden = false;
  el.innerHTML = `<div class="pos-resolution-head"><div><h3 tabindex="-1" id="posResolveName"><bdi>${c.html(p.name)}</bdi></h3>
      <small><bdi dir="ltr">${c.html(p.sku)}</bdi> · <bdi>${c.html(p.pack_size)}</bdi></small></div>
      <button type="button" id="posCloseSetup">${copy(c, "Close")}</button></div>
    <dl class="pos-stock-locations"><div><dt>${copy(c, "Shelf")}</dt><dd>${qty("shelf")}</dd></div><div><dt>${copy(c, "Godown")}</dt><dd>${qty("godown")}</dd></div></dl>
    <strong>${copy(c, title)}</strong>
    ${
      count
        ? (p.shelf === 0 ? `<p>${copy(c, "No sellable units on the shelf.")}</p>` : "") + countFields(c, p)
        : refill
          ? `<form id="posRefillForm" class="stack"><p>${copy(c, "No sellable units on the shelf.")}</p><label>${copy(c, "Quantity ({unit})", { unit: stockUnit(c, p.unit, 1) })}<input name="qty" type="number" inputmode="${p.unit === "kg" ? "decimal" : "numeric"}" step="${p.unit === "kg" ? ".001" : 1}" min="${p.unit === "kg" ? ".001" : 1}" max="${Number(p.godown)}" required></label><button class="primary">${copy(c, "Move to shelf")}</button></form>`
          : reason
            ? c.user?.role === "manager" ? `<p>${copy(c, price ? "Ask the owner to set the selling price." : "Ask the owner to review expired stock.")}</p>` : `<button class="primary" type="button" id="posSetupStock">${copy(c, title)}</button>`
            : `<button class="primary" type="button" id="posAddReady">${copy(c, "Add to bill")}</button>`
    }
    ${reason === "Out of stock" ? `<button type="button" id="posSetupDetails">${copy(c, "Review stock")}</button>` : ""}
    <div id="posSetupMessage" role="status"></div>`;
  const bind = (key, fn) => {
    const node = el.querySelector(key);
    if (node) node.onclick = fn;
  };
  bind("#posCloseSetup", actions.close);
  bind("#posAddReady", actions.add);
  bind("#posSetupStock", () => c.run(() => actions.stock(price ? "prices" : "expiry")));
  bind("#posSetupDetails", () => c.run(() => actions.stock("overview")));
  const form = el.querySelector("form");
  if (!form) return;
  if (count) bindCountReview(c, form, p);
  form.onsubmit = (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const payload = count
      ? reviewedCount(data, p)
      : { source: "godown", qty: data.get("qty") };
    if (count && !Object.keys(payload.expected_counts).length) {
      el.querySelector("#posSetupMessage").textContent = words(
        c,
        "Enter at least one counted quantity.",
      );
      form.elements.shelf.focus();
      return;
    }
    if (count) payload.expiry = data.get("expiry") || null;
    const op = count ? "stock.count" : "stock.transfer";
    const signature = JSON.stringify([op, p.id, session.epoch, payload]);
    if (session.signature !== signature) {
      session.signature = signature;
      session.reference =
        crypto.randomUUID?.() ||
        Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    }
    c.run(async () => {
      try {
        await c.call(op, {
          ...payload,
          pid: p.id,
          reference: session.reference,
          expected_epoch: session.epoch,
        });
      } catch (error) {
        if (!c.signal.aborted)
          el.querySelector("#posSetupMessage").textContent = words(
            c,
            error.message || String(error),
          );
        throw error;
      }
      c.notify(
        words(c, count ? "Physical count saved." : "Stock moved. ₹0 spent."),
        "success",
      );
      await actions.refresh();
    });
  };
}
