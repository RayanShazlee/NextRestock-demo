// Physical-count controls are shared by the inventory screen and the till.
import {copy} from "./operations-i18n.js";

const locations = ["shelf", "godown"];
const names = {shelf:"Shelf", godown:"Godown"};
const reasons = ["Miscount", "Damaged or spoiled stock", "Missing stock", "Unrecorded stock", "Other count correction"];

export function countedLocations(form, product) {
  const entered = {};
  for (const loc of locations) {
    const raw = String(form.get(loc) ?? "").trim();
    if (raw !== "") entered[loc] = raw;
  }
  return {...entered, expected_counts:Object.fromEntries(Object.keys(entered).map(loc => [loc, product[loc]]))};
}

export function reviewedCount(data, product) {
  const input = countedLocations(data, product);
  const changed = Object.keys(input.expected_counts).filter(loc =>
    product[loc] != null && Number(input[loc]) !== product[loc]);
  if (changed.length) {
    input.recount = Object.fromEntries(changed.map(loc => [loc, data.get("recount_" + loc)]));
    input.reason = data.get("count_reason");
  }
  return input;
}

export function bindCountReview(c, form, product) {
  const panel = form.querySelector("[data-count-review]");
  if (!panel) return;
  const unit = copy(c, product.unit);
  const step = product.unit === "kg" ? ".001" : "1";
  const inputmode = product.unit === "kg" ? "decimal" : "numeric";
  let previous;
  function update() {
    const inputs = countedLocations(new FormData(form), product);
    const changed = Object.keys(inputs.expected_counts).filter(loc =>
      product[loc] != null && Number(inputs[loc]) !== product[loc]);
    // A changed first count always invalidates its old confirmation.
    const key = JSON.stringify(changed.map(loc => [loc, inputs[loc]]));
    if (key === previous) return;
    previous = key;
    panel.hidden = !changed.length;
    panel.innerHTML = changed.length ? `<h3>${copy(c,"Review count difference")}</h3>
      ${changed.map(loc => `<p>${copy(c,names[loc])} · ${copy(c,"Recorded")} ${c.html(c.qty(product[loc]))} ·
        ${copy(c,"Counted")} ${c.html(c.qty(Number(inputs[loc])))} · ${copy(c,"Difference")}
        ${c.html(c.qty(Number((Number(inputs[loc])-product[loc]).toFixed(3))))} ${unit}</p>
        <label>${copy(c,"Recount")} · ${copy(c,names[loc])}<input required name="recount_${loc}" type="number" min="0"
        step="${step}" inputmode="${inputmode}" autocomplete="off"></label>`).join("")}
      <label>${copy(c,"Reason for difference")}<select required name="count_reason"><option value=""></option>
      ${reasons.map(reason => `<option value="${c.html(reason)}">${copy(c,reason)}</option>`).join("")}</select></label>` : "";
  }
  for (const loc of locations) form.elements[loc]?.addEventListener("input", update);
  update();
}

export async function countHistory(c, container) {
  let offset = 0, differences = false, serial = 0;
  async function draw() {
    const request = ++serial;
    const {rows,total,valuation} = await c.call("stock.countReport",{offset,limit:25,differences_only:differences});
    if (c.signal?.aborted || request !== serial) return;
    container.innerHTML = `<section class="card stack"><h2>${copy(c,"Count history")}</h2>
      <label><input type="checkbox" data-count-differences ${differences ? "checked":""}> ${copy(c,"Differences only")}</label>
      ${valuation ? `<div class="grid2"><div class="metric"><small>${copy(c,"Recorded shortage value")}</small>
        <strong>${c.html(c.money(valuation.shortage_paise/100))}</strong></div><div class="metric">
        <small>${copy(c,"Recorded surplus value")}</small><strong>${c.html(c.money(valuation.surplus_paise/100))}</strong></div></div>
        ${valuation.unvalued ? `<p>${copy(c,"Differences without a known cost")} · ${c.qty(valuation.unvalued)}</p>` : ""}` : ""}
      ${rows.map(row => {
        const value = (key, fallback="—") => row[key] == null ? fallback : c.html(c.qty(row[key]));
        const metric = (key, text) => `<div><small>${copy(c,key)}</small><br><strong>${text}</strong></div>`;
        return `<article class="card stack"><h3><bdi>${c.html(row.name)}</bdi> · ${copy(c,names[row.location])}</h3>
          <small><bdi dir="ltr">${c.html(row.sku)}</bdi> · ${c.html(row.pack_size)} · ${copy(c,row.unit)}</small>
          <div class="grid3">${metric("Recorded",value("recorded",copy(c,"First count")))}${metric("Counted",value("counted"))}${metric("Difference",value("difference"))}</div>
          ${row.recount == null ? "" : `<p>${copy(c,"Recount")} ${value("recount")} · ${copy(c,row.reason)}</p>`}
          ${Object.hasOwn(row,"value_paise") ? `<p>${copy(c,"Stock value change")} · ${row.value_paise == null ? "—" : c.html(c.money(row.value_paise/100))}</p>` : ""}
          <small>${copy(c,"Counted by")} <bdi>${c.html(row.staff)}</bdi> · ${c.html(row.counted_at.slice(0,19).replace("T"," "))} IST</small></article>`;
      }).join("") || `<p>${copy(c,"No matching physical counts.")}</p>`}
      <div class="actions">${offset ? `<button data-count-prev>${copy(c,"Previous")}</button>` : ""}
      ${offset+25 < total ? `<button data-count-next>${copy(c,"Next")}</button>` : ""}</div></section>`;
    container.querySelector("[data-count-differences]").onchange = event => {differences=event.target.checked; offset=0; c.run(draw);};
    const prev=container.querySelector("[data-count-prev]"), next=container.querySelector("[data-count-next]");
    if(prev) prev.onclick=()=>{offset=Math.max(0,offset-25); c.run(draw);};
    if(next) next.onclick=()=>{offset+=25; c.run(draw);};
  }
  await draw();
}
