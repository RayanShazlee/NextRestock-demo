import { languages, languageInfo, supportsLanguage, resolveLanguage, localeTag } from "./languages.js";
import { appleCapability } from "./apple-bridge.js";
export { languages, resolveLanguage, localeTag };

export const roman = {
  "Review buying": "Kharid dekhein",
  Today: "Aaj",
  "Season & festivals": "Mausam aur tyohaar",
  "Shop feed": "Dukaan ka feed",
  "For you": "Aapke liye",
  Saved: "Save kiye hue",
  "Why this recommendation?": "Yeh salaah kyun?",
  "Why this action?": "Yeh kaam kyun?",
  "Why this action": "Yeh kaam kyun?",
  "Today’s feed": "Aaj ka feed",
  Departments: "Vibhaag",
  "Shop snapshot": "Dukaan ka hisaab",
  "At the counter": "Counter par",
  "Bills today": "Aaj ke bill",
  "Open cash book": "Cash kitaab kholein",
  "Prepare order": "Order taiyaar karein",
  "Set estimate": "Andaaza daalein",
  "Check batches": "Batch dekhein",
  "View forecast": "Bikri ka andaaza dekhein",
  "Review cash book": "Cash kitaab dekhein",
  "More picks": "Aur salaah",
  "Previous picks": "Pichhli salaah",
  "Mixed-product practice shop": "Practice dukaan",
  "Shampoo practice shop": "Shampoo practice dukaan",
  "Practice records are saved separately.":
    "Practice ka hisaab alag save hota hai.",
  "Apps & downloads": "Apps aur downloads",
  "Open downloads": "Downloads kholein",
  "Save for later": "Baad ke liye save karein",
  "Explore sample feed": "Sample feed dekhein",
  "Sample shop": "Practice dukaan",
  "My shop": "Meri dukaan",
  "Shared online shop": "Online saajha dukaan",
  "Open shared online shop": "Online saajha dukaan kholein",
  "Back to on-device shop": "Device ki dukaan par lautein",
  "Back to shared shop": "Saajha dukaan par lautein",
  "Open named shop": "Naam se dukaan kholein",
  "Create empty shared shop": "Khaali saajha dukaan banaayein",
  Daybook: "Din ka hisaab",
  Stock: "Stock",
  Billing: "Bikri",
  Buying: "Kharid",
  Trends: "Rujhaan",
  Settings: "Settings",
  Shelf: "Shelf",
  Godown: "Godown",
  "Move 3 to shelf": "3 shelf par rakhein",
  "Sell 2": "2 bechein",
  "Refill 4 from godown": "4 godown se shelf par rakhein",
  Refill: "Shelf par rakhein",
  Count: "Ginti",
  Buy: "Kharidein",
  Wait: "Rukein",
  "Choose shop products": "Dukaan ke products chunein",
  "New customer bill": "Naya customer bill",
  "Try a mixed-product bill": "Kai products ka bill banayein",
  "Try the shampoo example": "Shampoo ka example dekhein",
  "Back to my shop": "Meri dukaan par jaayein",
  "Hold the supplier order": "Supplier ka order rokein",
  "Starter catalogue": "Shuruaati catalogue",
  "My stock": "Mera stock",
  "Add product": "Product jodein",
  "New bill": "Naya bill",
  "Bill history": "Pichhle bill",
  "Import bills": "Bill import karein",
  "Add to bill": "Bill mein jodein",
  "Save bill": "Bill save karein",
  "UPI requests": "UPI requests",
  "Refresh requests": "Requests phir dekhein",
  "Back to new bill": "Naye bill par lautein",
  "Print receipt": "Raseed print karein",
  "Save product": "Product save karein",
  "Count stock": "Ginti karein",
  "Transfer stock": "Stock le jaayein",
  "Set prices": "Daam daalein",
  "Available to buy": "Kharid ke liye",
  "Products tracked": "Dukaan ke products",
  "Sales today": "Aaj ki bikri",
  "Shop-floor actions": "Dukaan ke kaam",
  "Practise at the counter": "Counter par practice karein",
  "Set opening cash": "Shuruaati cash daalein",
  Returns: "Vaapsi",
  Orders: "Order",
  Deliveries: "Delivery",
  "Cash book": "Cash kitaab",
  Collected: "Bikri mein mile",
  "Cost of goods sold": "Bike maal ki laagat",
  "Gross margin before other expenses": "Baaki kharche se pehle margin",
};

const catalogues = new Map();
const pending = new Map();
const filesLoaded = new Map();
const complete = new Set();
const fields = /\{([A-Za-z_]\w*)\}/g;
let current = "en";

export function initialLanguage() {
  let saved, android;
  try {
    saved = globalThis.localStorage?.getItem("counter-language");
  } catch {
    /* Storage may be restricted. */
  }
  try {
    android = globalThis.NammaFiles?.preferredLanguage?.();
  } catch {
    /* Older wrappers have no OS locale. */
  }
  const apple = appleCapability("switchShop") && globalThis.window.MarketLaneCapabilities.preferredLanguage;
  if (!supportsLanguage(saved) && supportsLanguage(apple)) return apple;
  if (!supportsLanguage(saved) && supportsLanguage(android)) return android;
  return resolveLanguage(saved, [
    android,
    ...(globalThis.navigator?.languages || []),
    globalThis.navigator?.language,
  ]);
}

export function setDocumentLanguage(code) {
  const language = languageInfo(code);
  current = language.code;
  document.documentElement.lang = language.tag;
  document.documentElement.dir = language.dir || "ltr";
}

export function languageName(code) {
  return languageInfo(code).name;
}

export function languageOptions(code) {
  return languages
    .map(
      (item) =>
        `<option lang="${item.tag}" dir="${item.dir || "ltr"}" value="${item.code}"${item.code === code ? " selected" : ""}>${item.name}</option>`,
    )
    .join("");
}

export async function loadLanguage(code) {
  if (!supportsLanguage(code) || code === "en") return "en";
  if (complete.has(code)) return code;
  if (pending.has(code)) return pending.get(code);
  const files =
    code === "hi"
      ? [code]
      : [code + ".operations", code + ".insights", code + ".shared", code];
  const loading = Promise.all(
    files.map(async (name) => {
      if (filesLoaded.has(name)) return filesLoaded.get(name);
      try {
        const response = await fetch(
          new URL("./locales/" + name + ".json", import.meta.url),
          { mode: "same-origin" },
        );
        if (!response.ok) return null;
        const object = await response.json();
        if (!object || Array.isArray(object) || typeof object !== "object")
          return null;
        filesLoaded.set(name, object);
        return object;
      } catch {
        return null;
      }
    }),
  )
    .then((parts) => {
      const dictionary = Object.create(null);
      for (const part of parts) {
        if (!part) continue;
        for (const [key, value] of Object.entries(part)) {
          if (typeof value === "string" && value.trim())
            dictionary[key] = value;
        }
      }
      // A temporary network failure should get another chance on the next explicit selection.
      if (parts.some(Boolean)) catalogues.set(code, dictionary);
      if (parts.every(Boolean)) complete.add(code);
      return catalogues.has(code) || code === "hi" ? code : "en";
    })
    .finally(() => pending.delete(code));
  pending.set(code, loading);
  return loading;
}

export function translate(code, key, values = {}, romanFallback) {
  const source = String(key ?? "");
  const dictionary = catalogues.get(code);
  const fallback =
    code === "hi"
      ? romanFallback || (Object.hasOwn(roman, source) && roman[source])
      : null;
  const chosen = dictionary?.[source] || fallback || source;
  return chosen.replace(fields, (match, name) =>
    values && Object.hasOwn(values, name) ? isolateValue(code, values[name]) : match,
  );
}

// Keep the original spelling/order of a shop-entered name, SKU or formatted amount inside Urdu prose.
export function isolateValue(code, value) {
  const text = String(value ?? "");
  return text && languageInfo(code).dir === "rtl" ? "\u2068" + text + "\u2069" : text;
}

// Only markup explicitly marked as interface copy participates. Shop names, SKUs,
// evidence, option values and free text are never discovered or translated by scanning their contents.
export function applyBindings(root, code = current) {
  const selectors =
    "[data-i18n],[data-i18n-label],[data-i18n-placeholder],[data-i18n-title]";
  const elements = [...(root.querySelectorAll?.(selectors) || [])];
  if (root.matches?.(selectors)) elements.unshift(root);
  for (const node of elements) {
    if (node.hasAttribute("data-i18n")) {
      const text = translate(code, node.dataset.i18n);
      if (!node.children.length && node.textContent !== text)
        node.textContent = text;
    }
    for (const [source, target] of [
      ["i18nLabel", "aria-label"],
      ["i18nTitle", "title"],
      ["i18nPlaceholder", "placeholder"],
    ]) {
      if (node.dataset[source])
        node.setAttribute(target, translate(code, node.dataset[source]));
    }
  }
}

export function watchBindings(root) {
  const observer = new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes) {
        if (node.nodeType === 1) applyBindings(node);
      }
  });
  observer.observe(root, { childList: true, subtree: true });
  return observer;
}

// Domain failures are localized only by exact authored messages. Record names, bank
// references and free-text provider failures cannot enter translation by coincidence.
const domainErrors = new Set([
  "A product already uses this SKU or barcode with this pack size.",
  "A selling price changed. Review the basket before collecting payment.",
  "Approve the order before payment.",
  "Approve the order before receiving a delivery.",
  "Cash has changed. Review the updated expected balance and recount.",
  "Choose an owner PIN of 4 to 12 digits.",
  "Enter a product name, SKU, pack size and stock unit.",
  "Enter a valid merchant UPI ID such as shop@bank.",
  "Enter at least one counted quantity.",
  "Enter at least one quantity received.",
  "Enter the correct owner PIN.",
  "Order exceeds the available cash after bills, reserve and commitments.",
  "Order exceeds the owner’s spending cap.",
  "Return quantity exceeds the unreturned units on this bill.",
  "Review the latest saved draft before you approve.",
  "Set the shop’s merchant UPI ID first.",
  "Set up the owner PIN in Cash book first.",
  "The physical till has insufficient cash for this refund. No return has been posted.",
  "There is not enough cash on hand for this payment.",
  "This UPI payment must be verified in the merchant account first.",
  "This bank transaction reference was already recorded. Check the original receipt.",
  "This basket already has a saved bill.",
  "This basket has a UPI payment request. Review it before recording cash.",
  "Verify the exact credited amount in the merchant account before confirming.",
]);

export function domainError(code, message) {
  return domainErrors.has(message) ? translate(code, message) : message;
}

const formats = new Map();
function numberFormats(code) {
  const tag = localeTag(code);
  if (!formats.has(tag)) {
    const currency = {
      style: "currency",
      currency: "INR",
      currencyDisplay: "narrowSymbol",
    };
    formats.set(tag, {
      whole: new Intl.NumberFormat(tag, {
        ...currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }),
      paise: new Intl.NumberFormat(tag, {
        ...currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      qty: new Intl.NumberFormat(tag, { maximumFractionDigits: 3 }),
    });
  }
  return formats.get(tag);
}

export function formatMoney(code, value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const f = numberFormats(code);
  return (Math.round(Math.abs(number) * 100) % 100 ? f.paise : f.whole).format(
    number,
  );
}
export function formatQuantity(code, value) {
  return value == null
    ? translate(code, "Count needed")
    : numberFormats(code).qty.format(value);
}
