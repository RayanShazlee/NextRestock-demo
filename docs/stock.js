import { productGst } from "./gst-settings.js";
import { pricingRows, repeatBasket } from "./pos-pricing.js";
import {bindCountReview, countHistory, reviewedCount} from "./count-audit.js";
import {bindBarcodeCamera} from "./barcode-scanner.js";
import { icon } from "./icons.js";
import { words, copy, categoryName, displayText, displayDate } from "./operations-i18n.js";
// Touch-friendly shop and till views over the shared Python inventory engine.
import {
  collectsUpi,
  paymentRequests,
  bindReturnQuote,
  mountReceipt,
} from "./upi-ui.js";
import {renderKhata,settlementSummary} from "./khata-ui.js";
import { renderPos } from "./pos.js";
const stockTabs = {
  list: "My stock",
  catalogue: "Starter catalogue",
  add: "Add product",
  productCSV: "Product CSV",
  deleted: "Deleted products",
  countHistory: "Count history",
};
const billTabs = {
  counter: "New bill",
  history: "Bill history",
  khata: "Customer khata",
  billCSV: "Import bills",
};
const viewIcons = {
  countHistory: "history", deleted: "trash", list: "stock", catalogue: "catalogue", add: "add", productCSV: "import",
  counter: "receipt", upi: "qr", history: "history", khata:"wallet", billCSV: "import",
};
const detailIcons = {count: "count", refill: "transfer", prices: "edit", expiry: "expiry", remove: "trash"};
const units = [
  "pack",
  "piece",
  "bottle",
  "case",
  "cup",
  "kg",
  "bar",
  "bunch",
  "jar",
  "roll",
  "tube",
];
const ref = () =>
  globalThis.crypto?.randomUUID?.() ||
  Date.now().toString(36) + Math.random().toString(36).slice(2);
const entries = (form) => Object.fromEntries(form.entries());
const heading = (c, title, body = "") =>
  `<div class="pagehead"><h1>${copy(c,title)}</h1>${body ? `<p class="muted">${copy(c,body)}</p>` : ""}</div>`;

function tabs(c, choices, current) {
  return `<div class="actions view-tabs stock-views" role="group" aria-label="${copy(c, "Workspace views")}">${Object.entries(
    choices,
  )
    .map(
      ([key, label]) =>
        `<button type="button" data-tab="${key}" aria-pressed="${key === current}" class="${key === current ? "primary" : ""}">${icon(viewIcons[key], 17)} <span>${copy(c,label)}</span></button>`,
    )
    .join("")}</div>`;
}
function handlers(c, selector, fn) {
  c.root
    .querySelectorAll(selector)
    .forEach((el) => el.addEventListener("click", () => c.run(() => fn(el))));
}
function field(c, name, label, value = "", extra = "") {
  return `<label>${copy(c,label)}<input name="${name}" value="${c.html(value ?? "")}" ${extra}></label>`;
}
function numeric(c, name, label, value = "", step = "0.001", required = false) {
  return field(
    c,
    name,
    label,
    value,
    `type="number" inputmode="decimal" min="0" step="${step}" ${required ? "required" : ""}`,
  );
}
function options(c, pairs, chosen) {
  return pairs
    .map(
      ([id, label]) =>
        `<option value="${c.html(String(id))}" ${String(chosen) === String(id) ? "selected" : ""}>${c.html(label)}</option>`,
    )
    .join("");
}
function productLabel(c,p) {
  return [displayText(c,p.name),displayText(c,p.pack_size),displayText(c,p.sku,"ltr")].join(" · ");
}
function filterPicker(c, search, select, rows, choose) {
  const input = c.$(search),
    picker = c.$(select);
  if (!input || !picker) return;
  input.oninput = () => {
    const term = input.value.toLocaleLowerCase().trim();
    const hits = rows.filter((item) =>
      [item.name, item.sku, item.barcode, item.category, item.pack_size]
        .join(" ")
        .toLocaleLowerCase()
        .includes(term),
    );
    picker.innerHTML = options(
      c,
      hits.map((item) => [item.id, productLabel(c,item)]),
      picker.value,
    );
    if (choose) choose();
  };
}
const stockCount = (c, value) =>
  value == null ? words(c, "Count needed") : c.qty(value);
function unitPicture(unit) {
  const icons = ["bottle", "cup", "case", "pack", "kg"];
  return "./img/item-" + (icons.includes(unit) ? unit : "piece") + ".svg";
}
function categoryPicture(category) {
  const value = String(category || "").toLowerCase();
  if (/vegetabl|green|fruit|produce/.test(value))
    return "./img/feed-market.jpg";
  if (/dairy|milk|egg/.test(value)) return "./img/feed-dairy.jpg";
  if (/clean|household|personal|care/.test(value)) return "./img/feed-care.jpg";
  if (/grain|rice|flour|pulse|oil|spice|snack|pantry|biscuit/.test(value))
    return "./img/feed-pantry.jpg";
  return "";
}
function draw(c, p, location) {
  const n = p[location];
  if (n == null || n <= 0) return "";
  const picture = `<img src="${unitPicture(p.unit)}" width="17" height="24" alt="">`;
  if (p.unit === "kg")
    return `<span class="unit-strip weight">${picture} kg</span>`;
  if (!Number.isInteger(n)) return "";
  return `<span class="unit-strip" aria-hidden="true">${picture.repeat(Math.min(n, 8))}${n > 8 ? `<small>+${c.qty(n - 8)}</small>` : ""}</span>`;
}
function tokens(state, name) {
  state.references ||= {};
  return (state.references[name] ||= ref());
}
async function done(c, msg, key) {
  if (key && c.state.references) delete c.state.references[key];
  c.notify(msg, "success");
  await c.render();
}
function table(c, heads, rows) {
  return `<div class="tablewrap"><table><thead><tr>${heads.map((h) => `<th scope="col">${copy(c,h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((x) => `<td><bdi>${c.html(String(x ?? "—"))}</bdi></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function productField(c, name, label, {value, example, help, describedBy, attrs = "", step} = {}) {
  const id = "product-" + name;
  const hintId = help ? id + "-help" : describedBy;
  const placeholder = example == null ? "" : `placeholder="${copy(c,"e.g. {example}",{example})}"`;
  const number = step ? `type="number" inputmode="decimal" min="0" step="${step}"` : "";
  return `<div class="product-field"><label for="${id}">${copy(c,label)}</label>
    <input id="${id}" name="${name}" value="${c.html(value ?? "")}" ${number} ${attrs} ${placeholder}
      ${hintId ? `aria-describedby="${hintId}"` : ""}>
    ${help ? `<small id="${hintId}">${copy(c,help)}</small>` : ""}</div>`;
}

function editForm(c, p = null) {
  const edit = Boolean(p);
  const priceHelp = p?.prices_set
    ? "Prices apply to one stock unit. Keep both saved prices or enter two new amounts."
    : "Prices apply to one stock unit. Enter your purchase cost and selling price together. Blank prices can be set later.";
  const identity = edit
    ? `<dl class="product-identity">${[
        ["Product code (SKU)",p.sku,"ltr"], ...(p.barcode ? [["Barcode (optional)",p.barcode,"ltr"]] : []),
        ["Retail pack size",p.pack_size,"auto"], ["Stock unit",words(c,p.unit),"auto"],
      ].map(([label,v,dir])=>`<div><dt>${copy(c,label)}</dt><dd><bdi dir="${dir}">${c.html(v)}</bdi></dd></div>`).join("")}</dl>`
    : `<div class="grid2">
        ${productField(c,"sku","Product code (SKU)",{example:"SHAMPOO-200ML",attrs:'required dir="ltr" spellcheck="false"',
          help:"Choose your own code for this product and pack size. Use it again when importing bills."})}
        <div class="product-field-group">${productField(c,"barcode","Barcode (optional)",{example:"8901234567890",attrs:'dir="ltr" spellcheck="false"',
          help:"Copy the barcode on the pack, including any leading zeros."})}<button type="button" id="productScanBarcode">${icon("barcode",16)} ${copy(c,"Scan barcode")}</button></div></div>
      <div class="grid2">
        ${productField(c,"pack_size","Retail pack size",{example:"200 ml",attrs:"required",help:"Amount in one retail unit, such as 200 ml of shampoo."})}
        <div class="product-field"><label for="product-unit">${copy(c,"Stock unit")}</label>
          <select id="product-unit" name="unit" aria-describedby="product-unit-help">${options(c,units.map(v=>[v,words(c,v)]),"pack")}</select>
          <small id="product-unit-help">${copy(c,"What you sell and count. Choose bottle for shampoo or kg for loose rice.")}</small></div></div>`;
  return `<form class="card stack" id="productForm"><h2>${copy(c,edit ? "Edit product & prices" : "Add a product")}</h2>
    <div class="grid2">
      ${productField(c,"name","Product name",{value:p?.name,example:words(c,"Shampoo")+" 200 ml",attrs:"required"})}
      ${productField(c,"category","Category",{value:p?.category,example:categoryName(c,"Personal care"),attrs:'list="shopCats"'})}
      <datalist id="shopCats"></datalist></div>
    ${identity}
    ${c.user?.role === "manager" ? `<p class="muted">${copy(c,"The owner sets the selling price before this product can be billed.")}</p>` : `<div class="product-field-group"><div class="grid2">
      ${productField(c,"cost","Purchase cost (₹)",{value:p?.prices_set ? p.cost : "",example:c.qty(50),step:".01",describedBy:"product-price-help"})}
      ${productField(c,"price","Selling price (₹)",{value:p?.prices_set ? p.price : "",example:c.qty(70),step:".01",describedBy:"product-price-help"})}
    </div><small id="product-price-help">${copy(c,priceHelp)}</small></div>
    <label class="check" for="product-discount-eligible"><input id="product-discount-eligible" name="discount_eligible" type="checkbox" ${p?.discount_eligible ? "checked" : ""}>
      ${copy(c,"Allow discounts at checkout",{},"Billing mein is product par chhoot dene dein")}</label>
    <div class="grid2">
      ${productField(c,"supplier_pack","Units per supplier pack",{value:p?.supplier_pack ?? 1,example:c.qty(12),step:".001",attrs:"required",
        help:"How many stock units arrive in one supplier pack. Enter 12 for a case of 12 bottles."})}
      <div class="product-field-group">
        ${productField(c,"lead_days","Days until delivery",{value:p?.lead_days ?? 1,example:c.qty(3),step:"1",attrs:"required",describedBy:"product-delivery-help"})}
        <small id="product-delivery-help">${copy(c,"Number of days from placing an order to receiving it.")} ${copy(c,"e.g. {example}",{example:c.qty(3)})}</small></div></div>
    ${productField(c,"expected","Expected sales until delivery (optional)",{value:p?.expected,example:c.qty(5),step:".001",
      help:"How many stock units you expect to sell before the next delivery."})}`}
    ${edit ? "" : `<div class="product-field-group">
      <div class="grid2">${productField(c,"shelf","Opening shelf count",{example:c.qty(3),step:".001",describedBy:"product-count-help"})}
      ${productField(c,"godown","Opening godown count",{example:c.qty(6),step:".001",describedBy:"product-count-help"})}</div>
      <small id="product-count-help">${copy(c,"Count the sales shelf and the godown (backroom) separately.")}
        ${copy(c,"Leave a count blank if unknown. Enter 0 for a confirmed empty location.")}</small></div>
      ${productField(c,"expiry","Opening stock expiry (optional)",{attrs:'type="date"',help:"Use the date printed on the opening stock, if known."})}`}
    <button type="submit" class="primary">${copy(c,edit ? "Save product details" : "Save product")}</button></form>`;
}
function bindEdit(c, p, list) {
  if (!p) bindBarcodeCamera(c,c.$("#productScanBarcode"),record=>{
    const input=c.$("#product-barcode");
    input.value=record.value;input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();
  });
  c.$("#shopCats").innerHTML = [...new Set(list.map((item) => item.category))]
    .map((cat) => `<option value="${c.html(cat)}"></option>`)
    .join("");
  c.submit("#productForm", async (data) => {
    const value = entries(data);
    if (c.user?.role !== "manager") value.discount_eligible = data.has("discount_eligible");
    if (p) await c.call("stock.edit", { ...value, pid: p.id });
    else c.state.stockPid = await c.call("stock.add", value);
    c.state.stockTab = "list";
    c.state.detailTab = p && c.state.wastePricePid === p.id ? "expiry" : "overview";
    delete c.state.wastePricePid;
    await done(c, p ? words(c, "Product details saved.") : words(c, "Product added."));
  });
}
async function starter(c, box) {
  const info = await c.call("stock.catalogue");
  const initialCategory = info.categories.includes(c.state.starterDepartment) ? c.state.starterDepartment : "";
  delete c.state.starterDepartment;
  const selected = new Set();
  box.innerHTML = `<section class="card stack"><div class="catalogue-cover"><div><h2>${copy(c, "Starter catalogue")}</h2>
    <p>${info.items.length} Bengaluru grocery products. Choose what you stock, then set your counts and prices.</p></div>
    <img src="./img/feed-pantry.jpg" width="360" height="220" alt=""></div>
    <label>${copy(c, "Search starter products")}<input type="search" id="templateSearch" placeholder="${copy(c, "Name, SKU or pack")}"></label>
    <label>${copy(c, "Category")}<select id="templateCat">${options(c, [["", "All categories"], ...info.categories.map((v) => [v, categoryName(c,v)])], initialCategory)}</select></label>
    <div class="actions"><button type="button" id="selectShown">${copy(c, "Select matching products")}</button><button type="button" id="addTemplates" class="primary">${copy(c, "Add selected")}</button></div>
    <div id="templateRows" class="stack"></div></section>`;
  let filtered = [];
  function refresh() {
    const terms = c
      .$("#templateSearch")
      .value.trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const group = c.$("#templateCat").value;
    filtered = info.items.filter(
      (p) =>
        (!group || group === p.category) &&
        terms.every((term) =>
          [p.name, p.sku, p.category, p.pack_size]
            .join(" ")
            .toLowerCase()
            .includes(term),
        ),
    );
    c.$("#templateRows").innerHTML =
      filtered
        .map(
          (
            p,
          ) => `<label class="catalogue-row"><input type="checkbox" data-template="${c.html(p.sku)}" ${info.existing[p.sku] ? "disabled checked" : selected.has(p.sku) ? "checked" : ""}>
      <span><b><bdi>${c.html(p.name)}</bdi></b> · <bdi>${c.html(p.pack_size)}</bdi><br><small>${c.html(categoryName(c,p.category))}${info.existing[p.sku] ? " · Already in shop" : ""}</small></span></label>`,
        )
        .join("") || `<p>${copy(c, "No matching products.")}</p>`;
    c.$("#addTemplates").textContent = `Add selected (${selected.size})`;
    c.$("#addTemplates").disabled = !selected.size;
    c.root.querySelectorAll("[data-template]").forEach(
      (el) =>
        (el.onchange = () => {
          if (el.checked) selected.add(el.dataset.template);
          else selected.delete(el.dataset.template);
          c.$("#addTemplates").textContent = `Add selected (${selected.size})`;
          c.$("#addTemplates").disabled = !selected.size;
        }),
    );
  }
  c.$("#templateSearch").oninput = refresh;
  c.$("#templateCat").onchange = refresh;
  c.$("#selectShown").onclick = () => {
    filtered
      .filter((p) => !info.existing[p.sku])
      .forEach((p) => selected.add(p.sku));
    refresh();
  };
  handlers(c, "#addTemplates", async () => {
    const result = await c.call("stock.templates", { skus: [...selected] });
    c.state.stockPid = result.added[0] || result.existing[0];
    c.state.stockTab = "list";
    c.state.detailTab = "overview";
    await done(
      c,
      `Added ${result.added.length} products. ${result.existing.length} already in your shop.`,
    );
  });
  const hint = c.state.catalogueQuery;
  delete c.state.catalogueQuery;
  if (hint) {
    const matched =
      info.items.find((p) => hint.skus?.includes(p.sku)) ||
      info.items.find((p) => p.name.toLowerCase() === hint.name?.toLowerCase());
    if (matched) {
      c.$("#templateSearch").value = matched.name;
    } else {
      const search = c.$("#templateSearch").closest("label");
      search.insertAdjacentHTML(
        "beforebegin",
        `<div class="notice">${copy(c, "No starter item matches")} ${c.html(hint.name)}. <button type="button" id="seasonCustom">${copy(c, "Add a custom product")}</button></div>`,
      );
      c.$("#seasonCustom").onclick = () =>
        c.run(() => {
          c.state.stockAction = "add";
          return c.render();
        });
    }
  }
  refresh();
}
function returnToBuying(c) {
  const destination = c.state.buyingReturn;
  delete c.state.buyingReturn;
  c.state.planning ||= {};
  c.state.planning.buyTab = destination.tab;
  if (destination.tab === "Orders") c.state.planning.pid = destination.pid;
  return c.nav("buying");
}

async function deletedProducts(c, box) {
  const items = await c.call("stock.deletedProducts");
  box.innerHTML = `<section class="card stack"><h2>${copy(c, "Deleted products")}</h2>${
    items.length ? items.map(p => `<div class="card stack">
      <strong><bdi>${c.html(p.name)}</bdi></strong>
      <small><bdi>SKU ${c.html(p.sku)} · ${c.html(p.pack_size)}</bdi></small>
      <div>${copy(c,"Shelf")} ${stockCount(c,p.shelf)} · ${copy(c,"Godown")} ${stockCount(c,p.godown)}</div>
      <button data-restore="${p.id}">${icon("refresh", 18)} ${copy(c, "Restore product")}</button></div>`).join("")
    : `<p class="muted">${copy(c, "No deleted products.")}</p>`
  }</section>`;
  handlers(c, "[data-restore]", async (button) => {
    const p = items.find(item => item.id === Number(button.dataset.restore));
    await c.call("stock.restoreProduct", {pid: p.id, sku: p.sku, pack_size: p.pack_size});
    c.state.stockPid = p.id;
    c.state.stockTab = "list";
    c.state.detailTab = "overview";
    await done(c, words(c, "Product restored."));
  });
}

async function detail(c, list, box) {
  if (!list.length) {
    if (c.user?.role === "manager") {
      box.innerHTML=`<section class="card stack"><h2>${copy(c,"Your shop is ready for products")}</h2><button id="managerFirstProduct" class="primary">${copy(c,"Add a product")}</button></section>`;
      handlers(c,"#managerFirstProduct",()=>{c.state.stockTab="add";return c.render();});return;
    }
    box.innerHTML = `<section class="card catalogue-cover"><div><h2>${copy(c, "Your shop is ready for products")}</h2><p>${copy(c, "Add products from the starter catalogue or enter your own.")}</p>
    <button class="primary" id="startCat">${icon("catalogue", 18)} ${copy(c, "Browse starter catalogue")}</button></div><img src="./img/feed-market.jpg" width="360" height="220" alt=""></section>`;
    handlers(c, "#startCat", async () => {
      c.state.stockTab = "catalogue";
      await c.render();
    });
    return;
  }
  const pid = list.some((x) => x.id === Number(c.state.stockPid))
    ? Number(c.state.stockPid)
    : list[0].id;
  c.state.stockPid = pid;
  const p = await c.call("stock.detail", { pid });
  const manager=c.user?.role === "manager";
  const mode = manager && !["overview","count","refill"].includes(c.state.detailTab) ? "overview" : c.state.detailTab || "overview";
  const photo = categoryPicture(p.category);
  if (c.state.returnToBilling || (c.state.buyingReturn && c.state.buyingReturn.pid !== pid)) delete c.state.buyingReturn;
  const returnAction = c.state.returnToBilling
    ? `<button type="button" data-back-bill>${copy(c, "Return to bill")}</button>`
    : c.state.buyingReturn ? `<button type="button" data-back-buying>${copy(c, "Back to buying")}</button>` : "";
  box.innerHTML = `${returnAction}<section class="card product-finder"><label>${copy(c, "Search shop products")}<input type="search" id="stockSearch" placeholder="${copy(c, "Name, SKU or barcode")}"></label>
    <label>${copy(c, "Product")}<select id="stockSelect">${options(
      c,
      list.map((p) => [p.id, productLabel(c,p)]),
      pid,
    )}</select></label>
    <button id="openProduct">${copy(c, "Open product")}</button></section>
    <section class="card stack product-overview"><div class="product-intro">
    <span class="product-thumb${photo ? "" : " pictogram"}"><img src="${photo || unitPicture(p.unit)}" width="72" height="72" alt=""></span>
    <div><h2><bdi>${c.html(p.name)}</bdi></h2><p class="muted"><bdi>${c.html(categoryName(c,p.category))}</bdi> · <bdi>${c.html(p.pack_size)}</bdi> · <bdi dir="ltr">SKU ${c.html(p.sku)}</bdi></p></div></div>
    <div class="grid3">${["shelf", "godown"].map((loc) => `<div class="metric"><small>${loc === "shelf" ? words(c, "Shelf") : words(c, "Godown")}</small><strong>${stockCount(c, p[loc])}</strong>${draw(c, p, loc)}</div>`).join("")}
    <div class="metric"><small>${copy(c, "Shop total")}</small><strong>${stockCount(c, p.shelf == null || p.godown == null ? null : Number((p.shelf + p.godown).toFixed(3)))}</strong></div></div>
    <p>${manager ? (p.prices_set ? `${copy(c,"Selling price")} ${c.money(p.price)}` : copy(c,"Ask the owner to set the selling price.")) : p.prices_set ? `${copy(c,"Cost")} ${c.money(p.cost)} · ${copy(c,"Selling price")} ${c.money(p.price)}` : words(c, "Set the purchase cost and selling price before billing or ordering.")}</p>
    ${p.usable_shelf===0 && p.usable_godown===0 ? `<button type="button" id="unfilledRequest">${copy(c,"Customer asked for this",{},"Grahak ne yeh maanga")}</button>` : ""}
    <div class="actions">${Object.entries({
      count: "Count stock",
      refill: "Move stock",
      prices: "Edit product & prices",
      expiry: "Expiry & waste",
      remove: "Delete product",
    }).filter(([key])=>!manager || ["count","refill"].includes(key))
      .map(
        ([key, name]) =>
          `<button data-detail="${key}" aria-pressed="${mode === key}">${icon(detailIcons[key], 18)} ${copy(c,name)}</button>`,
      )
      .join("")}</div></section><div id="detailForm"></div>`;
  handlers(c, "#unfilledRequest", async () => {
    const key = "unfilled/" + pid;
    await c.call("stock.unmet", {pid, reference: tokens(c.state,key), expected_epoch:p.epoch});
    await done(c, words(c,"One unfilled request recorded.",{},"Ek adhoori maang darj hui."), key);
  });
  handlers(c, "[data-back-buying]", () => returnToBuying(c));
  handlers(c, "[data-back-bill]", () => {
    delete c.state.returnToBilling;
    c.state.billTab = "counter";
    return c.nav("billing");
  });
  filterPicker(c, "#stockSearch", "#stockSelect", list);
  const choose = async () => {
    const selected = Number(c.$("#stockSelect").value);
    if (!selected) return;
    c.state.stockPid = selected;
    c.state.detailTab = "overview";
    await c.render();
  };
  c.$("#stockSelect").onchange = () => c.run(choose);
  handlers(c, "#openProduct", choose);
  handlers(c, "[data-detail]", async (el) => {
    c.state.detailTab = el.dataset.detail;
    await c.render();
  });
  const form = c.$("#detailForm");
  const step = p.unit === "kg" ? ".001" : "1";
  if (mode === "remove") {
    form.innerHTML = `<section class="card stack" role="region" aria-labelledby="deleteTitle">
      <h2 id="deleteTitle">${copy(c, "Delete product")} · <bdi>${c.html(p.name)}</bdi></h2>
      <p><bdi>${c.html(p.sku)} · ${c.html(p.pack_size)}</bdi></p>
      <p>${copy(c, "Remove this pack from billing and new orders. Its stock and past bills stay on record.")}</p>
      <div class="actions"><button id="cancelDelete">${copy(c,"Cancel")}</button>
      <button id="confirmDelete" class="danger">${icon("trash",18)} ${copy(c, "Confirm deletion")}</button></div></section>`;
    c.$("#cancelDelete").focus();
    handlers(c, "#cancelDelete", async () => { c.state.detailTab = "overview"; await c.render(); });
    handlers(c, "#confirmDelete", async () => {
      await c.call("stock.deleteProduct", {pid, sku: p.sku, pack_size: p.pack_size});
      delete c.state.stockPid;
      c.state.detailTab = "overview";
      await done(c, words(c, "Product deleted."));
    });
    return;
  }
  if (mode === "prices") {
    form.innerHTML = editForm(c, p);
    bindEdit(c, p, list);
    if (c.user?.role === "owner" && c.workspace === "live") await productGst(c,form,pid);
    if (p.unit === "kg" && !manager) {
      form.insertAdjacentHTML("beforeend", `<details class="card"><summary>${copy(c,"Weighing-scale label")}</summary>
        <form class="stack" id="scaleForm"><label>${copy(c,"Seven-digit scale prefix")}
        <input name="prefix" type="text" dir="ltr" inputmode="numeric" placeholder="2101234" pattern="2[0-9]{6}" maxlength="7" value="${c.html(p.scale_prefix || "")}"></label>
        <small>${copy(c,"For EAN-13 labels with seven product digits and five weight digits in grams. Clear the prefix to disconnect this scale label.")}</small>
        <button type="submit">${copy(c,"Save scale label")}</button></form></details>`);
      c.submit("#scaleForm", async f => {
        await c.call("stock.scaleLabel", {pid, sku:p.sku, pack_size:p.pack_size, previous:p.scale_prefix, prefix:f.get("prefix")});
        await done(c,words(c,"Scale label saved."));
      });
    }
    return;
  }
  if (mode === "count") {
    form.innerHTML = `<form id="countForm" class="card stack"><h2>${copy(c, "Count stock")}</h2><p class="muted">${copy(c, "Enter the physical total. Leave a location blank to keep its last count.")}</p>
    <div class="grid2">${numeric(c, "shelf", "New shelf count", "", step)}${numeric(c, "godown", "New godown count", "", step)}</div>
    <section data-count-review class="notice stack" hidden></section>
    ${field(c, "expiry", "Expiry for additional units (optional)", "", "type='date'")}<button class="primary">${copy(c, "Save count")}</button></form>`;
    bindCountReview(c, c.$("#countForm"), p);
    c.submit("#countForm", async (f) => {
      await c.call("stock.count", {
        ...reviewedCount(f,p), expiry: f.get("expiry") || null, expected_epoch: p.epoch,
        pid,
        reference: tokens(c.state, "count"),
      });
      c.state.detailTab = "overview";
      if (c.state.buyingReturn?.pid === pid) {
        delete c.state.references.count;
        c.notify(words(c, "Physical count saved."), "success");
        return returnToBuying(c);
      }
      await done(c, words(c, "Physical count saved."), "count");
    });
  } else if (mode === "refill") {
    form.innerHTML = `<form id="moveForm" class="card stack"><h2>${copy(c, "Move stock")}</h2><label>${copy(c, "Direction")}<select name="source"><option value="godown">${copy(c, "Godown to shelf")}</option><option value="shelf">${copy(c, "Shelf to godown")}</option></select></label>
    ${numeric(c, "qty", words(c,"Quantity ({unit})",{unit:words(c,p.unit)}), 1, step, true)}<button class="primary">${copy(c, "Transfer stock")}</button></form>`;
    c.submit("#moveForm", async (f) => {
      await c.call("stock.transfer", {
        ...entries(f),
        pid,
        reference: tokens(c.state, "transfer"),
      });
      c.state.detailTab = "overview";
      await done(c, words(c, "Stock moved. ₹0 spent."), "transfer");
    });
  } else if (mode === "expiry") {
    const available = p.batches.filter((b) => b.shelf > 0 || b.godown > 0);
    const next = available.find((b) => b.expiry && b.expiry >= p.today);
    const locs = available.flatMap((b) =>
      ["shelf", "godown"]
        .filter((k) => b[k] > 0)
        .map((k) => [
          `${b.id}/${k}`,
          `Batch #${b.id} · ${k} · ${c.qty(b[k])} · ${displayDate(c,b.expiry) || words(c,"Undated")}`,
        ]),
    );
    form.innerHTML = `<div class="card stack"><h2>${copy(c, "Expiry & waste")}</h2>${next ? `<p>${copy(c, "Use batch #")}${next.id} first. Expires ${c.html(displayDate(c,next.expiry))}.</p>` : ""}
    ${
      available.length
        ? table(
            c,
            ["Batch", "Expiry", "Status", "Shelf", "Godown", "Cost"],
            available.map((b) => [
              b.id,
              displayDate(c,b.expiry) || words(c,"Undated"),
              words(c, b.expiry && b.expiry < p.today ? "Expired" : b.expiry === p.today ? "Expires today" : "In stock"),
              c.qty(b.shelf),
              c.qty(b.godown),
              b.cost_known ? c.money(b.unit_cost) : words(c, "Set prices"),
            ]),
          )
        : `<p>${copy(c, "No batches in stock.")}</p>`
    }
    ${
      locs.length
        ? `<form id="wasteForm" class="stack"><label>${copy(c, "Batch and location")}<select name="lot">${options(c, locs, locs[0][0])}</select></label>
    ${numeric(c, "qty", "Discard quantity", "", step, true)}<button type="submit">${copy(c, "Record waste")}</button><button hidden type="button" id="waste-price">${copy(c, "Set prices")}</button></form>`
        : ""
    }
    ${
      p.waste.length
        ? table(
            c,
            ["Discarded", "Quantity", "Loss"],
            p.waste.map((w) => [displayDate(c,w.day), c.qty(w.qty), c.money(w.cost)]),
          )
        : ""
    }</div>`;
    if (locs.length) {
      const waste = c.$("#wasteForm");
      const priceButton = c.$("#waste-price");
      const updateBatch = () => {
        const [batchId, location] = waste.elements.lot.value.split("/");
        const batch = available.find(b => String(b.id) === batchId);
        waste.elements.qty.min = step;
        waste.elements.qty.max = batch[location];
        waste.elements.qty.disabled = !batch.cost_known;
        waste.querySelector('button[type="submit"]').disabled = !batch.cost_known;
        priceButton.hidden = Boolean(batch.cost_known);
      };
      waste.elements.lot.onchange = updateBatch;
      priceButton.onclick = () => c.run(async () => {
        c.state.wastePricePid = pid;
        c.state.detailTab = "prices";
        await c.render();
      });
      updateBatch();
      c.submit("#wasteForm", async (f) => {
        const [batch_id, location] = f.get("lot").split("/");
        const loss = await c.call("stock.waste", {
          pid,
          batch_id,
          location,
          qty: f.get("qty"),
          reference: tokens(c.state, "waste"),
        });
        await done(
          c,
          `Waste recorded at ${c.money(loss)} purchase cost.`,
          "waste",
        );
      });
    }
  }
}

async function csvArea(c, list, box, kind) {
  const productFile = kind === "products";
  const reviewed = c.state.reviewedProductFile;
  const preview = reviewed?.review;
  const pending = productFile ? [] : await c.call("stock.pending");
  box.innerHTML = `<section class="card stack"><h2>${productFile ? words(c, "Import products from CSV") : words(c, "Import counter bills")}</h2>
    <p class="muted">${productFile ? words(c, "Review your catalogue before saving. Existing products keep their prices and stock.") : words(c, "One row per product. Give each bill a unique ID and match its SKU or barcode plus pack size.")}</p>
    <button id="sampleCSV">${copy(c, "Download example CSV")}</button><form id="csvForm" class="stack">
    <label>${productFile ? words(c, "Product catalogue CSV") : words(c, "Bills CSV")}<input name="file" type="file" accept=".csv,text/csv" required></label>
    <button class="primary">${productFile ? words(c, "Review CSV") : words(c, "Import bills")}</button></form>
    ${
      productFile && preview
        ? `<div id="product-preview" class="stack"><h3>${copy(c, "Catalogue review")}</h3><bdi>${c.html(reviewed.name)}</bdi><p>${preview.added} to add · ${preview.skipped} to skip</p>
      ${table(
        c,
        ["Line", "Product", "Result", "Details"],
        preview.rows.map((r) => [r.Line, r.Product, r.Status, r.Details]),
      )}
      ${preview.valid ? `<button id="saveCSV" class="primary">${copy(c, "Save reviewed products")}</button>` : `<p>${copy(c, "Correct the flagged rows and review the file again.")}</p>`}</div>`
        : ""
    }</section>
    ${productFile ? "" : `<section class="card stack"><h2>${copy(c, "Pending bills")}</h2>${pending.length ? "" : `<p>${copy(c, "All imported bills are accounted for.")}</p>`}<div id="pending" class="stack"></div></section>`}`;
  handlers(c, "#sampleCSV", async () => {
    c.saveFile(
      productFile ? "NextRestock-example-products.csv" : "NextRestock-example-bills.csv",
      "text/csv",
      await c.call("stock.csvSample", { kind }),
    );
  });
  const fileInput = c.$("#csvForm input[type=file]");
  let selection = 0;
  if (productFile) fileInput.onchange = () => {
    selection++;
    delete c.state.reviewedProductFile;
    c.$("#product-preview")?.remove();
  };
  c.submit("#csvForm", async (f) => {
    const seen = selection;
    const file = f.get("file");
    const text = await file.text();
    if (productFile) {
      const review = await c.call("stock.csvReview", { text });
      if (selection !== seen || !fileInput.isConnected) return;
      c.state.reviewedProductFile = {text, review, name: file.name};
      await c.render();
    } else {
      const res = Object.values(await c.call("stock.csvBills", { text }));
      await done(
        c,
        `${res.filter((s) => s === "posted").length} saved · ${res.filter((s) => s === "already").length} previously saved · ${res.filter((s) => s === "pending").length} pending.`,
      );
    }
  });
  if (productFile) {
    handlers(c, "#saveCSV", async () => {
      if (!reviewed?.review.valid || c.state.reviewedProductFile !== reviewed) return;
      const result = await c.call("stock.csvProducts", {text: reviewed.text});
      if (c.state.reviewedProductFile !== reviewed) return;
      if (!result.valid) {
        c.state.reviewedProductFile = {...reviewed, review: result};
        await c.render();
        return;
      }
      delete c.state.reviewedProductFile;
      await done(
        c,
        `${result.added} products added. ${result.skipped} skipped.`,
      );
    });
    return;
  }
  c.$("#pending").innerHTML = pending
    .map((bill, index) => {
      const unknown = bill.lines.filter((row) => row.product_id == null);
      return `<article class="stack"><h3><bdi>${c.html(bill.external_id)}</bdi></h3><p>${c.html(displayDate(c,bill.day))} · ${c.html(bill.issue || "Awaiting item matches")}</p>
    ${unknown
      .map((row) => {
        const key = String(row.pack_size).toLowerCase().replace(/\s/g, "");
        const picks = list.filter((item) => item.pack_key === key);
        return `<p><bdi dir="ltr">${c.html(row.sku || row.barcode)}</bdi> · <bdi>${c.html(row.pack_size)}</bdi> · Qty ${c.html(row.qty)}</p>
        ${
          picks.length
            ? `<form id="map${row.id}" class="stack"><label>${copy(c, "Match product")}<select name="pid">${options(
                c,
                picks.map((p) => [p.id, productLabel(c,p)]),
              )}</select></label>
        <button>${copy(c, "Save match & retry bill")}</button></form>`
            : `<p>${copy(c, "Add a shop product with this pack size, then return here.")}</p>`
        }`;
      })
      .join(
        "",
      )}${!unknown.length ? `<button data-retry="${index}">${copy(c, "Retry bill")}</button>` : ""}</article>`;
    })
    .join("");
  pending.forEach((bill) =>
    bill.lines
      .filter((r) => r.product_id == null)
      .forEach((row) => {
        if (c.$(`#map${row.id}`))
          c.submit(`#map${row.id}`, async (f) => {
            const result = await c.call("stock.resolve", {
              line_id: row.id,
              pid: f.get("pid"),
            });
            await done(
              c,
              result === "pending"
                ? words(c, "Match saved. Review remaining issues.")
                : words(c, "Match saved and bill posted."),
            );
          });
      }),
  );
  handlers(c, "[data-retry]", async (el) => {
    const result = await c.call("stock.retry", {
      external_id: pending[Number(el.dataset.retry)].external_id,
    });
    await done(
      c,
      result === "pending"
        ? words(c, "Bill is pending. Review the reason shown.")
        : words(c, "Bill saved."),
    );
  });
}
async function history(c, box) {
  const records = await c.call("stock.bills", {
    query: c.state.billQuery || "",
  });
  const selected = c.state.billId
    ? records.find((b) => b.id === c.state.billId)
    : records[0];
  const id = selected?.id;
  const expected = c.state.billReference || selected?.reference;
  let changed = Boolean(
    c.state.billId && (!selected || expected !== selected.reference),
  );
  let bill = null;
  if (id && !changed) {
    try {
      bill = await c.call("stock.bill", { bill_id: id });
    } catch (error) {
      if (!String(error?.message || error).includes("Choose a saved bill"))
        throw error;
    }
    if (c.signal.aborted) return;
    if (!bill || bill.reference !== expected) {
      bill = null;
      changed = true;
    } else {
      c.state.billId = bill.id;
      c.state.billReference = bill.reference;
    }
  }
  box.innerHTML = `<section class="card stack"><h2>${copy(c, "Bill history")}</h2><form id="findBill" class="stack">${field(c, "query", "Find a bill by number or reference", c.state.billQuery || "", "type='search'")}<button>${copy(c, "Find bills")}</button></form>
    ${changed ? `<p class="notice" role="alert" id="billSelectionNotice">${copy(c, "The selected bill changed or was removed. Choose a saved bill to review it before printing or processing a return.")}</p>` : ""}
    ${
      records.length
        ? `<label>${copy(c, "Saved bill")}<select id="savedBill">${changed ? `<option value="" selected>${copy(c, "Choose a saved bill")}</option>` : ""}${options(
            c,
            records.map((b) => [
              b.id,
              `#${b.id} · ${displayDate(c,b.day)} · ${c.money(b.revenue)}`,
            ]),
            changed ? null : id,
          )}</select></label>`
        : `<p>${copy(c, "No matching bills.")}</p>`
    }</section>
    ${
      bill
        ? `<section class="card stack saved-receipt"><h2>${copy(c, "Bill #")}${bill.id}</h2><p>${c.html(displayDate(c,bill.day))} · ${/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(bill.reference) ? copy(c,"Counter sale") : `<bdi dir="ltr">${c.html(bill.reference)}</bdi>`}</p>
    ${table(
      c,
      ["Item", "Qty", "Unit price", "Total"],
      bill.lines.map((l) => [
        displayText(c,l.product_name) + " · " + displayText(c,l.pack_size),
        c.qty(l.qty),
        c.money(l.unit_price),
        c.money(l.revenue),
      ]),
    )}
    <div class="grid3">${[
      ["Collected", bill.settlement ? (bill.settlement.cash_paise+bill.settlement.upi_paise)/100 : bill.revenue],
      ...(c.user?.role === "manager" ? [] : [["Cost of goods", bill.cogs],["Gross margin", bill.revenue - bill.cogs]]),
    ]
      .map(
        ([label, v]) =>
          `<div class="metric"><small>${copy(c,label)}</small><strong>${c.money(v)}</strong></div>`,
      )
      .join("")}</div>
    <p><b>${words(c, {upi:"UPI received",cash:"Cash sale",credit:"Customer credit",split:"Split payment"}[bill.payment_method] || "Payment")}</b>${bill.payment_reference ? ` · Bank transaction <bdi dir="ltr">${c.html(bill.payment_reference)}</bdi>` : ""}</p>
    <p class="muted">${copy(c, "Original bill amounts before refunds and other expenses.")}</p>
    ${bill.pricing ? pricingRows(bill.pricing).map(([key,paise])=>`<p>${copy(c,key)} <strong>${c.html(c.money(paise/100))}</strong></p>`).join("") : ""}
    ${settlementSummary(c,bill.settlement)}
    <button type="button" id="repeatSavedBill">${copy(c,"Use these items on a new bill")}</button>
    <section id="thermalReceipt" class="stack"></section>
    ${
      bill.refunds.length
        ? table(
            c,
            [
              "Return date",
              "Item",
              "Quantity",
              "Refund",
              ...(c.user?.role === "manager" ? [] : ["Returned goods", ...(bill.refunds.some(r=>r.bank_reference) ? ["Bank reference"] : [])]),
            ],
            bill.refunds.map((r) => [
              displayDate(c,r.day),
              r.product_name,
              c.qty(r.qty),
              c.money(r.revenue),
              ...(c.user?.role === "manager" ? [] : [r.disposition === "waste" ? words(c,"Waste") : words(c,"Shelf"),
                ...(bill.refunds.some(row=>row.bank_reference) ? [displayText(c,r.bank_reference || "—","ltr")] : [])]),
            ]),
          )
        : ""
    }
    ${
      c.user?.role !== "manager" && bill.lines.some((l) => l.returnable > 0)
        ? `<details><summary>${copy(c, "Return an item")}</summary><form id="returnForm" class="stack">
    <label>${copy(c, "Item to return")}<select name="pid" id="returnPid">${options(
      c,
      bill.lines
        .filter((l) => l.returnable > 0)
        .map((l) => [
          l.product_id,
          `${l.product_name} · ${c.qty(l.returnable)} returnable`,
        ]),
    )}</select></label>
    ${numeric(c, "qty", "Return quantity", 1, ".001", true)}
    <label>${copy(c, "Returned goods")}<select name="disposition"><option value="shelf">${copy(c, "Return to shelf")}</option><option value="waste">${copy(c, "Damaged or expired · record waste")}</option></select></label>
    <button id="reviewRefund">${copy(c, "Review refund")}</button></form><div id="returnReview" class="stack" aria-live="polite"></div></details>`
        : c.user?.role === "manager" ? "" : `<p>${copy(c, "All items have been returned.")}</p>`
    }</section>`
        : ""
    }`;
  c.submit("#findBill", async (f) => {
    c.state.billQuery = f.get("query");
    delete c.state.billId;
    delete c.state.billReference;
    await c.render();
  });
  const picker = c.$("#savedBill");
  if (picker)
    picker.onchange = () =>
      c.run(async () => {
        const chosen = records.find((b) => b.id === Number(picker.value));
        if (!chosen) return;
        c.state.billId = chosen.id;
        c.state.billReference = chosen.reference;
        await c.render();
      });
  if (!bill) return;
  handlers(c, "#repeatSavedBill", () => repeatBasket(c,bill));
  await mountReceipt(c, bill);
  if (c.$("#returnForm")) {
    bindReturnQuote(c, bill, () => tokens(c.state, "refund"),
      (message) => done(c, message, "refund"));
  }

}

export async function renderStock(c) {
  const state = c.state;
  const bills = c.page === "billing";
  if (state.focusPid != null) {
    state.stockPid = Number(state.focusPid);
    state.salePid = Number(state.focusPid);
    delete state.focusPid;
  }
  if (state.stockAction) {
    const action = state.stockAction;
    delete state.stockAction;
    if (action === "catalogue" || action === "add") state.stockTab = action;
    else {
      state.stockTab = "list";
      state.detailTab = action;
    }
  }
  const requested = bills ? state.billTab || "counter" : state.stockTab || "list";
  const manager = c.user?.role === "manager";
  const choices = manager ? (bills ? {counter:"New bill",upi:"UPI requests",history:"Bill history",khata:"Customer khata"} : {list:"My stock",add:"Add product",countHistory:"Count history"}) : bills
    ? collectsUpi(c)
      ? {
          counter: "New bill",
          upi: "UPI requests",
          history: "Bill history",
          khata: "Customer khata",
          billCSV: "Import bills",
        }
      : billTabs
    : stockTabs;
  const mode = Object.hasOwn(choices,requested) ? requested : bills ? "counter" : "list";
  const catalogue = mode === "counter"
    ? await c.call("stock.draftStatus", { include_products: true })
    : null;
  const list = catalogue ? catalogue.items : await c.call("stock.list");
  c.root.innerHTML =
    heading(c,
      bills ? "Billing" : "Stock",
      manager ? (bills ? "Record a sale or print a saved bill." : "Add products, count stock and refill the shelf.") : bills
        ? "Record a sale, find a saved bill or process a return."
        : "Manage your products, count locations and check expiry.",
    ) +
    tabs(c, choices, mode) +
    '<div id="stockBody" class="stack"></div>';
  handlers(c, "[data-tab]", async (el) => {
    state[bills ? "billTab" : "stockTab"] = el.dataset.tab;
    await c.render();
  });
  const body = c.$("#stockBody");
  if (mode === "countHistory") await countHistory(c, body);
  else if (mode === "deleted") await deletedProducts(c, body);
  else if (mode === "catalogue") await starter(c, body);
  else if (mode === "add") {
    body.innerHTML = editForm(c);
    bindEdit(c, null, list);
  } else if (mode === "productCSV" || mode === "billCSV")
    await csvArea(c, list, body, mode === "productCSV" ? "products" : "bills");
  else if (mode === "khata") await renderKhata(c, body);
  else if (mode === "history") await history(c, body);
  else if (mode === "upi" && collectsUpi(c)) await paymentRequests(c, body);
  else if (mode === "counter") await renderPos(c, catalogue, body);
  else await detail(c, list, body);
}
