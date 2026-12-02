// Per browser profile and stock-book epoch. Stores item quantities and prices, with no customer names, bank references or PINs.
let tillOpening;
function tillDb() {
  if (!tillOpening)
    tillOpening = new Promise((resolve, reject) => {
      const r = indexedDB.open("namma-market-till-drafts", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("tills");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => {
        tillOpening = null;
        reject(
          Error(
            "Draft storage could not be opened. Check browser storage and reopen Billing.",
          ),
        );
      };
    });
  return tillOpening;
}
function makeTillRef() {
  return (
    "BILL-" +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join("")
  );
}
function newBasket(number, lines = [], reference = makeTillRef()) {
  return { number, reference, lines, pending: "", updated: Date.now() };
}
export function tillLines(entries, byId, previous = [], reviewPrices = false) {
  const old = new Map(previous.map((line) => [line.id, line]));
  return entries.map(([id, quantity]) => {
    const prior = old.get(Number(id)),
      p = byId.get(Number(id));
    if (prior && !reviewPrices) return { ...prior, qty: Number(quantity) };
    if (!p) {
      if (prior) return { ...prior, qty: Number(quantity) };
      throw Error("Remove the missing product from this bill.");
    }
    return {
      id: p.id,
      qty: Number(quantity),
      sku: p.sku,
      pack: p.pack ?? p.pack_size,
      unit: p.unit,
      paise: p.paise ?? Math.round(p.price * 100),
    };
  });
}
export function tillReview(lines, byId) {
  const changed = [],
    missing = [];
  for (const l of lines) {
    const p = byId.get(l.id);
    if (
      !p ||
      p.sku !== l.sku ||
      (p.pack ?? p.pack_size) !== l.pack ||
      p.unit !== l.unit
    )
      missing.push(l);
    else if ((p.paise ?? Math.round(p.price * 100)) !== l.paise)
      changed.push(l);
  }
  return { changed, missing };
}
function tillReadWrite(db, key, change) {
  return new Promise((resolve, reject) => {
    let value, reason;
    const tx = db.transaction("tills", "readwrite"),
      store = tx.objectStore("tills"),
      r = store.get(key);
    r.onsuccess = () => {
      try {
        const original = r.result;
        value = change(original);
        if (value !== original) store.put(value, key);
      } catch (err) {
        reason = err;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(value);
    tx.onabort = () =>
      reject(
        reason ||
          Error(
            "Draft could not be saved. Check device storage before continuing.",
          ),
      );
    tx.onerror = () => {};
  });
}
export async function openTillDrafts(scope, legacy = null) {
  const db = await tillDb(),
    key = scope;
  let book = await tillReadWrite(
      db,
      key,
      (saved) =>
        saved || {
          version: 1,
          nextNumber: 2,
          active: newBasket(1, legacy?.lines || [], legacy?.reference),
          held: [],
        },
    ),
    queue = Promise.resolve(),
    failure = null;
  function mutate(change, { byReference = false } = {}) {
    const step = queue.then(async () => {
      if (failure) throw failure;
      book = await tillReadWrite(db, key, (current) => {
        if (!current || (!byReference && current.version !== book.version))
          throw Error(
            "This till changed in another tab. Refresh Billing to load the latest drafts.",
          );
        const next = structuredClone(current);
        if (change(next) === false) return current;
        next.version++;
        return next;
      });
      return book;
    });
    queue = step.catch((error) => {
      if (/another tab|storage|saved/.test(error.message)) failure = error;
    });
    return step;
  }
  function editable(active) {
    if (active.pending)
      throw Error("Check the previous checkout before changing its basket.");
  }
  return {
    get book() {
      return book;
    },
    async flushed() {
      await queue;
      if (failure) throw failure;
      return book;
    },
    edit(lines, pricing) {
      const snap = structuredClone(lines);
      const choices = pricing && structuredClone(pricing);
      return mutate((b) => {
        editable(b.active);
        b.active.lines = snap;
        if (choices) b.active.pricing = choices;
        b.active.updated = Date.now();
      });
    },
    importBill(lines, pricing) {
      return mutate((b) => {
        editable(b.active);
        if (b.active.lines.length) b.held.push(b.active);
        b.active = newBasket(b.nextNumber++, structuredClone(lines));
        if (pricing) b.active.pricing = structuredClone(pricing);
      });
    },
    hold() {
      return mutate((b) => {
        editable(b.active);
        if (!b.active.lines.length)
          throw Error("Add items before holding this bill.");
        b.held.push(b.active);
        b.active = newBasket(b.nextNumber++);
      });
    },
    resume(ref) {
      return mutate((b) => {
        editable(b.active);
        const which = b.held.findIndex((d) => d.reference === ref);
        if (which < 0) throw Error("This held bill is no longer available.");
        const [chosen] = b.held.splice(which, 1);
        if (b.active.lines.length) b.held.push(b.active);
        b.active = chosen;
      });
    },
    begin(method) {
      return mutate((b) => {
        if (!b.active.lines.length)
          throw Error("Add products before checkout.");
        if (b.active.pending && b.active.pending !== method)
          throw Error("Check the original payment method before continuing.");
        b.active.pending = method;
      });
    },
    release(ref) {
      return mutate((b) => {
        if (b.active.reference !== ref) return false;
        b.active.pending = "";
      });
    },
    complete(ref) {
      return mutate(
        (b) => {
          const i = b.held.findIndex((d) => d.reference === ref);
          if (b.active.reference === ref) b.active = newBasket(b.nextNumber++);
          else if (i >= 0) b.held.splice(i, 1);
          else return false;
        },
        { byReference: true },
      );
    },
  };
}
export function tillControls(book, escape, translate, locale = "en-IN") {
  const t = (key, values = {}) => escape(typeof translate === "function"
    ? translate(key, values)
    : key.replace(/\{(\w+)\}/g, (_, slot) => String(values[slot])));
  const tag = locale === "hi" || locale === "en" ? "en-IN" : locale;
  const count = new Intl.NumberFormat(tag);
  const identifiers = (lines) => lines.slice(0, 2)
    .map((line) => '<bdi dir="ltr">' + escape(line.sku) + '</bdi>').join(", ");
  const stamp = (ms) =>
    new Intl.DateTimeFormat(tag, {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(ms));
  return `<div class="draft-actions"><button type="button" data-hold-bill ${book.active.pending || !book.active.lines.length ? "disabled" : ""}>${t("Hold bill")}</button><details data-held-list><summary>${t("Held bills ({count})",{count:count.format(book.held.length)})}</summary>
    <p>${t("Held on this till. Stock and payment are recorded at checkout.")}</p>
    ${
      book.held.length
        ? book.held
            .map(
              (d) =>
                `<div class="held-row"><span><strong>${t("Draft #{number}",{number:count.format(d.number)})}</strong> · ${t(d.lines.length===1?"{count} item":"{count} items",{count:count.format(d.lines.length)})}<small>${escape(stamp(d.updated))} · ${identifiers(d.lines)}</small></span><button type="button" data-resume-bill="${escape(d.reference)}" ${book.active.pending ? "disabled" : ""}>${t("Resume")}</button></div>`,
            )
            .join("")
        : `<p>${t("No held bills.")}</p>`
    }
    ${book.held.length && book.active.lines.length ? `<small>${t("Resuming another bill holds the current basket.")}</small>` : ""}</details></div>`;
}
