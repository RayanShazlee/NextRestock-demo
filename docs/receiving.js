import { copy, words, displayText, displayDate, stockUnit } from "./operations-i18n.js";

// Unsaved notes follow the selected order within one open workspace.
export function stagedDelivery(c, state, order, due, products) {
  const key = JSON.stringify([order.id, order.request_id]);
  const drafts = state.receiptDrafts ||= new Map();
  if (!due.length || (due.length <= 5 && !drafts.has(key))) return null;
  const draft = drafts.get(key) || { lines: new Map(), reference: "" };
  drafts.set(key, draft);
  const ordered = new Map(order.lines.map(row => [row.pid, row]));
  const searchText = row => [row.name, row.sku, row.pack_size, products.get(row.pid)?.barcode]
    .join(" ").toLowerCase();
  const fieldName = row => [displayText(c, row.name), displayText(c, row.pack_size), displayText(c, row.sku, "ltr")].join(" · ");
  const html = `<section class="card stack" id="delivery-stage">
    <h2>${copy(c,"Receive stock")}</h2>
    <p class="muted">${copy(c,"Select the items that arrived and add each quantity to the delivery note.")}</p>
    <label>${copy(c,"Find a product")}<input type="search" id="delivery-search" placeholder="${copy(c,"Name, SKU or pack")}"></label>
    <form class="stack" id="delivery-line">
      <label>${copy(c,"Delivered product")}<select required name="product"></select></label>
      <p class="muted" aria-live="polite" id="delivery-due"></p>
      <div class="grid2"><label>${copy(c,"Quantity received")}<input type="number" name="quantity" inputmode="decimal" required></label>
      <label>${copy(c,"Batch expiry (optional)")}<input type="date" name="expiry"></label></div>
      <label>${copy(c,"Invoiced unit cost (₹), optional")}<input name="invoice_cost" type="number" step="0.01" min="0" inputmode="decimal"></label>
      <button type="submit">${copy(c,"Add receipt line")}</button>
    </form>
    <div id="delivery-staged" aria-live="polite"></div>
    <form class="stack" id="p-receive"><label>${copy(c,"Delivery note reference")}<input name="reference" required value="${c.html(draft.reference)}"></label>
      <label>${copy(c,"Supplier invoice number (optional)")}<input name="invoice_reference" maxlength="160"></label>
      <label>${copy(c,"Owner PIN for supplier invoice (optional)")}<input name="invoice_pin" type="password" inputmode="numeric" autocomplete="off"></label>
      <button type="submit" class="primary">${copy(c,"Save delivery receipt")}</button></form></section>`;

  function bind() {
    const search = c.$("#delivery-search");
    const lineForm = c.$("#delivery-line");
    const { product, quantity, expiry } = lineForm.elements;
    const receipt = c.$("#p-receive");
    const staged = c.$("#delivery-staged");
    const hints = c.$("#delivery-due");
    const applySelection = () => {
      const row = ordered.get(Number(product.value));
      const edit = draft.lines.get(row?.pid);
      hints.textContent = row ? `${words(c,"Outstanding")} · ${c.qty(row.outstanding)} ${stockUnit(c,row.unit,row.outstanding)}` : "";
      quantity.value = edit?.quantity ?? "";
      quantity.step = row?.unit === "kg" ? "0.001" : "1";
      quantity.min = quantity.step;
      quantity.max = row?.outstanding ?? "";
      expiry.value = edit?.expiry ?? "";
      lineForm.elements.invoice_cost.value=edit?.invoice_unit_cost ?? "";
      lineForm.elements.invoice_cost.placeholder=row ? words(c,"Quoted unit cost")+" "+c.money(row.unit_cost) : "";
      quantity.disabled = expiry.disabled = !row;
      const button = lineForm.querySelector("button");
      button.disabled = !row;
      button.textContent = words(c, edit ? "Update receipt line" : "Add receipt line");
    };
    const results = () => {
      const selected = product.value;
      const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const matches = due.filter(row => terms.every(term => searchText(row).includes(term)));
      product.innerHTML = `<option value="">${copy(c,matches.length ? "Choose a product" : "No matching products")}</option>`
        + matches.map(row => `<option value="${row.pid}">${c.html(fieldName(row))}</option>`).join("");
      product.value = matches.length === 1 ? String(matches[0].pid) : selected;
      applySelection();
    };
    const review = () => {
      const lines = [...draft.lines.values()];
      receipt.querySelector("button").disabled = !lines.length;
      staged.innerHTML = lines.length ? `<div class="tablewrap"><table><thead><tr>${["Product","Quantity","Expiry","Invoiced unit cost",""].map(k => `<th scope="col">${k ? copy(c,k) : ""}</th>`).join("")}</tr></thead><tbody>${
        lines.map(line => {
          const row = ordered.get(line.pid);
          return `<tr><td><bdi>${c.html(fieldName(row))}</bdi></td><td>${c.html(c.qty(Number(line.quantity)))} ${c.html(stockUnit(c,row.unit,Number(line.quantity)))}</td>
            <td>${line.expiry ? c.html(displayDate(c,line.expiry)) : "—"}</td><td>${line.invoice_unit_cost!=null?c.html(c.money(Number(line.invoice_unit_cost))):copy(c,"Quoted unit cost")}</td><td><button type="button" data-remove="${line.pid}" aria-label="${copy(c,"Remove receipt line")} · ${c.html(row.name)}">${copy(c,"Remove")}</button></td></tr>`;
        }).join("")}</tbody></table></div>` : "";
    };
    search.oninput = results;
    product.onchange = applySelection;
    lineForm.onsubmit = event => {
      event.preventDefault();
      const row = ordered.get(Number(product.value));
      if (!row || !lineForm.reportValidity()) return;
      draft.lines.set(row.pid, {pid: row.pid, quantity: quantity.value, expiry: expiry.value || null,invoice_unit_cost:lineForm.elements.invoice_cost.value || null});
      review();
      applySelection();
    };
    staged.onclick = event => {
      const button = event.target.closest("button[data-remove]");
      if (!button) return;
      draft.lines.delete(Number(button.dataset.remove));
      review();
      applySelection();
    };
    receipt.elements.reference.oninput = () => { draft.reference = receipt.elements.reference.value; };
    c.submit("#p-receive", async form => {
      const lines = [...draft.lines.values()];
      await c.call("plan.receive", {
        order_id: order.id, order_reference: order.request_id, reference: form.get("reference"), invoice_reference:form.get("invoice_reference"),pin:form.get("invoice_pin"), lines,
      });
      drafts.delete(key);
      c.notify(words(c,"Delivery received into the godown."));
      await c.render();
    });
    results();
    review();
  }
  return {html, bind};
}
