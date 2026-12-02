import { gstSettings } from "./gst-settings.js";
import { appleBridge, appleCapability } from "./apple-bridge.js";
import {
  shopCall,
  hasStoredWorkspace,
  configureSharedShop,
} from "./runtime.js";
import { renderFeed } from "./feed.js";
import { clearOutdoorTemperature } from "./web-temperature.js";
import { renderForecast } from "./forecast.js";
import { renderPredictions } from "./predictions.js";
import { paintBell, renderAlerts, retireLegacyBrowserNotices, watchAlerts } from "./alerts.js";
import {
  domainError,
  formatMoney,
  formatQuantity,
  initialLanguage,
  loadLanguage,
  translate,
  setDocumentLanguage,
  languageName,
  languageOptions,
  applyBindings,
  watchBindings,
} from "./i18n.js";
import { renderChrome } from "./chrome.js";
import { renderLocalGate, localAccountPanel } from "./local-accounts.js";
import { renderStock } from "./stock.js";
import { renderPlanning } from "./planning.js";
import { collectsUpi, merchantSettings } from "./upi-ui.js";
import { GUARDED, MUTATIONS } from "./shared-protocol.js";
import {
  sharedId,
  shopLink,
  macShopLink,
  picker,
  management,
  bindManagement,
  sharedError,
  recovery,
  verifySharedHost,
} from "./shared-ui.js";

const names = {
  today: "Today",
  department: "Shop recommendations",
  seasonal: "Season & festivals",
  weather: "Local weather",
  stock: "Stock",
  billing: "Billing",
  "practice-billing": "Practice stock",
  buying: "Buying",
  "buy-review": "Review buying",
  trends: "Trends",
  predictions: "Predictions",
  "prediction-practice": "Practice exercise",
  forecast: "Sales forecast",
  settings: "Settings",
  alerts: "Stock alerts",
};
const scopes = {
  live: "My shop",
  shared: "Shared online shop",
  sample: "Mixed-product practice shop",
  example: "Shampoo practice shop",
  showcase: "Forecast practice shop",
};
const states = new Map();
function stateKey(scope, shopId) {
  return scope === "shared" ? "shared/" + (shopId || "") : scope;
}
function getState(scope, shopId) {
  const key = stateKey(scope, shopId);
  if (!states.has(key)) states.set(key, {});
  return states.get(key);
}
const h = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (k) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        k
      ],
  );
const money = (value) => formatMoney(lang, value);
const qty = (value) => formatQuantity(lang, value);
const q = (s) => document.querySelector(s);
const inNativeShell = Boolean(window.NammaFiles || appleBridge());
if (inNativeShell) {
  document.documentElement.dataset.nativeInsets = "true";
}
// Labels can wrap in a larger system font or another language. Keep the till
// action above the bottom navigation, including the iOS safe-area padding.
if (typeof ResizeObserver !== "undefined") {
  const chromeSize = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const name = target.matches("nav") ? "--counter-nav-height" : "--counter-header-height";
      document.documentElement.style.setProperty(name, target.getBoundingClientRect().height + "px");
    }
  });
  for (const element of document.querySelectorAll("nav.nav, header.mast")) {
    chromeSize.observe(element);
  }
}
const bengaluruDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const route = () => {
  const [w, p, product, ...extra] = location.hash.slice(1).split("/");
  if (Object.hasOwn(scopes, w) && p === "department") {
    try {
      const category = decodeURIComponent(product || "");
      if (category.trim() && !extra.length) return [w, p, category];
    } catch { /* An incomplete bookmarked escape returns to this shop's feed. */ }
    return [w, "today"];
  }
  if (p === "practice-billing") {
    return w === "sample" && product === undefined ? ["sample", p] : ["live", "today"];
  }
  if (Object.hasOwn(scopes, w) && p === "buy-review") {
    const pid = Number(product);
    return /^[1-9]\d*$/.test(product) &&
      Number.isSafeInteger(pid) &&
      !extra.length
      ? [w, p, pid]
      : [w, "buying"];
  }
  if (w === "shared") return [w, Object.hasOwn(names, p) ? p : "today"];
  return Object.prototype.hasOwnProperty.call(scopes, w) &&
    Object.prototype.hasOwnProperty.call(names, p)
    ? [w, p]
    : ["live", "today"];
};
const store = (key, v) => {
  try {
    if (v !== undefined) localStorage.setItem(key, v);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
let localUser = null;
const staffChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("market-lane-staff-access") : null;
let lang = initialLanguage(),
  generation = 0;
let offlineStatus = window.NammaFiles
  ? "Ready offline · Installed Android app"
  : appleBridge() ? "Ready offline" : "Open over HTTPS or localhost to enable offline use.";
function setOfflineStatus(value) {
  offlineStatus = value;
  const label = q("#offlineStatus");
  if (label) label.textContent = tr(value);
}
const tr = (key, values, romanFallback) =>
  translate(lang, key, values, romanFallback);
const metric = (label, n, detail = "") =>
  `<div class="metric"><small>${h(tr(label))}</small><strong>${h(n)}</strong>${detail ? `<em>${h(detail)}</em>` : ""}</div>`;
const button = (id, label, primary = false) =>
  `<button type="button" id="${id}" ${primary ? 'class="primary"' : ""}>${h(tr(label))}</button>`;
function notify(message, type = "success") {
  q("#alert").innerHTML =
    `<div class="notice ${type === "error" ? "error" : ""}">${h(message)}</div>`;
  if (type === "error") q("#alert").scrollIntoView({ block: "nearest" });
}
function trialReturnsToTrends() {
  return history.state?.returnPage === "trends" || history.state?.appleReturnPage === "trends" ||
    new URL(location.href).searchParams.get("returnPage") === "trends";
}
// A demo keeps its origin on this browser history entry, never in the working tills' preferences.
function showcaseOrigin() {
  const origin = history.state?.showcaseOrigin;
  if (origin && ["live", "sample", "shared"].includes(origin.scope) &&
      ["today", "trends", "forecast", "predictions"].includes(origin.page)) return origin;
  return { scope: "live", page: "today" };
}
function leaveShowcase() {
  const origin = showcaseOrigin();
  return go(origin.page, origin.scope, {shopId: origin.shopId, resumePractice: origin});
}
function go(page, scope = route()[0], options = {}) {
  if (
    !Object.prototype.hasOwnProperty.call(names, page) ||
    !Object.prototype.hasOwnProperty.call(scopes, scope)
  )
    return;
  if (
    page === "buy-review" &&
    (!Number.isSafeInteger(options.productId) || options.productId < 1)
  )
    return;
  const [previousScope, previousPage] = route();
  if (page === "department" && !options.category?.trim()) return;
  const destination = page === "department" ? page + "/" + encodeURIComponent(options.category)
    : page === "buy-review" ? page + "/" + options.productId : page;
  const practiceReturn = options.resumePractice?.parentShop || (["sample", "example"].includes(scope)
    ? previousScope === "shared"
      ? sharedId()
      : ["sample", "example"].includes(previousScope)
        ? sharedId("returnShop")
        : null
    : null);
  const id =
    scope === "shared"
      ? Object.hasOwn(options, "shopId")
        ? options.shopId
        : route()[0] === "shared"
          ? sharedId()
          : null
      : null;
  if (page === "buying" && Number.isInteger(options.deliveryId)) {
    const target = getState(scope, id);
    delete target.focusPid;
    Object.assign((target.planning ||= {}), {
      deliveryId: options.deliveryId,
      buyTab: "Deliveries",
    });
  }
  const sampleRefills = page === "today" && scope === "sample" && options.sampleRefills === true;
  if (sampleRefills) Object.assign(getState(scope, id), {feedFilter: "refill", feedOffset: 0});
  if (page === "practice-billing" && scope !== "sample") return;
  if (page === "prediction-practice" && previousPage !== "prediction-practice") {
    delete getState(scope, id).predictionLesson;
  }
  if (page === "billing" && (options.newBill || scope !== route()[0]))
    getState(scope, id).billTab = "counter";
  if (
    scope === "sample" &&
    page === "billing" &&
    (options.fruitPractice || options.mixedPractice)
  ) {
    Object.assign(getState(scope, id), {
      billTab: "counter",
      fruitPractice: Boolean(options.fruitPractice),
      posCategory: options.fruitPractice ? "Fresh fruit" : "",
      posQuery: "",
    });
  }
  if (!options.resumePractice && page !== "prediction-practice" && (
    scope === "live" ||
    (scope === "sample" &&
      !practiceReturn &&
      !options.fruitPractice && !sampleRefills &&
      page !== "practice-billing" &&
      !options.trendSample)
  )) store("counter-start-workspace", scope);
  const returningToTrends =
    scope === "sample" &&
    (options.resumePractice?.trendSample || options.trendSample ||
      (previousScope === "sample" &&
        trialReturnsToTrends()));
  if (scope === "sample" && options.trendSample) {
    const planning = (getState(scope, id).planning ||= {});
    planning.trendTab = "overview";
    planning.trendDays = 7;
  }
  const fromGateway = /\/shared(?:\.html)?\/?$/.test(location.pathname);
  const next =
    scope === "shared" && !inNativeShell
      ? new URL(shopLink(id, destination))
      : fromGateway
        ? new URL("index.html", location.href)
        : new URL(location.href);
  if (id) next.searchParams.set("shop", id);
  else next.searchParams.delete("shop");
  if (practiceReturn) next.searchParams.set("returnShop", practiceReturn);
  else next.searchParams.delete("returnShop");
  if (returningToTrends) next.searchParams.set("returnPage", "trends");
  else next.searchParams.delete("returnPage");
  // Both packaged counters reserve the exact bundled document for their bridges.
  // Opening a hosted shared shop is a separate, explicit external action.
  if (inNativeShell) next.search = "";
  next.hash = `${scope}/${destination}`;
  if (location.href !== next.href) {
    history.replaceState(
      { ...(history.state || {}), scrollY: window.scrollY,
        ...(page === "department" ? {departmentTrigger: options.category} : {}) },
      "",
    );
    const state = { scrollY: 0 };
    if (page === "department" && previousScope === scope && ["today", "weather"].includes(previousPage))
      state.departmentFrom = previousPage;
    if (scope === "showcase") {
      state.showcaseOrigin = previousScope === "showcase" ? showcaseOrigin() : {
        scope: previousScope,
        page: ["today", "trends", "forecast", "predictions"].includes(previousPage) ? previousPage : "today",
        shopId: previousScope === "shared" ? sharedId() : null,
        parentShop: previousScope === "sample" ? sharedId("returnShop") : null,
        trendSample: previousScope === "sample" && trialReturnsToTrends(),
        forecastFrom: ["forecast","predictions"].includes(previousPage) ? history.state?.forecastFrom : null,
      };
    }
    if (["predictions","forecast"].includes(page) && options.resumePractice?.forecastFrom === "trends") state.forecastFrom = "trends";
    if (["predictions","forecast"].includes(page) && previousScope === scope && ["today","trends"].includes(previousPage))
      state.forecastFrom = previousPage;
    if (page === "prediction-practice" && previousScope === scope && previousPage === "predictions")
      state.practiceFrom = "predictions";
    if (inNativeShell && returningToTrends) state.returnPage = "trends";
    if (
      page === "buy-review" &&
      previousScope === scope &&
      previousPage === "today"
    )
      state.reviewFrom = "today";
    history.pushState(state, "", next);
  }
  q("#alert").replaceChildren();
  languageNote();
  window.scrollTo(0, 0);
  const rendered = render();
  if (!sampleRefills) return rendered;
  return rendered.then(() => {
    const container = q("#view");
    if (route()[0] !== "sample" || !container.querySelector('[data-filter="refill"][aria-pressed="true"]')) return;
    // Customised practice books can have different stock or no outstanding refills.
    const card = container.querySelector('.nm-post--refill[data-sku="NM-TOOR"]') ||
      container.querySelector(".nm-post--refill, .nm-no-posts");
    if (card) {
      card.focus({preventScroll: true});
      card.scrollIntoView({block: "start"});
    }
  });
}
function saveFile(filename, mime, text) {
  if (window.NammaFiles) {
    window.NammaFiles.saveText(filename, mime, text);
    return;
  }
  const apple = appleBridge();
  if (apple) {
    apple.postMessage({ action: "export", name: filename, mime, text });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function makeContext(page, workspace, root, id, shopId) {
  let busy = false;
  const ctx = {
    root,
    page,
    workspace,
    shopId,
    signal: routeLife.signal,
    user: workspace === "live" ? localUser : null,
    lock: lockCounter,
    state: getState(workspace, shopId),
    clearDrafts: () => states.delete(stateKey(workspace, shopId)),
    html: h,
    money,
    qty,
    $: (sel) => root.querySelector(sel),
    call: async (action, payload = {}, options = {}) => {
      if (id !== generation) throw new DOMException("This view closed.", "AbortError");
      let result;
      try { result = await shopCall(workspace, action, payload, {
        expectedRevision:
          workspace === "shared" && GUARDED.has(action)
            ? ctx.sharedStatus?.revision
            : undefined,
        ...options,
        shopId,
      }); } catch (error) {
        if (workspace === "live" && error.code === "locked" && localUser) lockCounter();
        throw error;
      }
      if (id !== generation) throw new DOMException("This view closed.", "AbortError");
      if (workspace === "live" && ["auth.setDeveloper","auth.addManager","auth.resetManager","auth.disableManager","auth.enableManager","auth.changePassword","auth.recover"].includes(action)) staffChannel?.postMessage("refresh");
      if (MUTATIONS.has(action)) {
        const scope = stateKey(workspace, shopId);
        window.dispatchEvent(
          new CustomEvent("namma-stock-changed", { detail: scope }),
        );
        store("namma-stock-changed/" + scope, String(Date.now()));
      }
      return result;
    },
    nav: (p, scope = workspace, options = {}) =>
      id === generation ? go(p, scope, options) : Promise.resolve(),
    tr,
    saveFile,
    get lang() {
      return lang;
    },
    render: () => (id === generation ? render() : Promise.resolve()),
    notify: (msg, type) => {
      if (id === generation) notify(msg, type);
    },
    run: async (fn) => {
      if (busy || id !== generation) return;
      busy = true;
      root.setAttribute("aria-busy", "true");
      const controls = Array.from(
        root.querySelectorAll("button:not(:disabled)"),
      );
      controls.forEach((el) => {
        el.disabled = true;
      });
      try {
        await fn();
      } catch (err) {
        const message = domainError(lang, err.message || String(err));
        ctx.notify(workspace === "shared" ? sharedError(ctx, message) : message, "error");
        if (
          id === generation &&
          workspace === "shared" &&
          ["uncertain", "pending"].includes(err.code)
        )
          recovery(ctx, ctx.sharedStatus?.pending || {});
      } finally {
        busy = false;
        root.removeAttribute("aria-busy");
        controls.forEach((el) => {
          el.disabled = false;
        });
      }
    },
    submit: (selector, fn) => {
      const form = root.querySelector(selector);
      if (form)
        form.onsubmit = (event) => {
          event.preventDefault();
          ctx.run(() => fn(new FormData(form), event));
        };
    },
  };
  return ctx;
}
function hook(c, id, fn) {
  const el = c.$("#" + id);
  if (el) el.onclick = () => c.run(fn);
}
function rack(name, count) {
  const board = (start) =>
    `<div class="board">${Array.from({ length: Math.max(0, Math.min(5, count - start)) }, () => '<img src="./img/item-bottle.svg" alt="">').join("") || (!count && !start ? "<small>" + h(tr("Empty shelf")) + "</small>" : "")}</div>`;
  const displayCount = qty(count);
  return `<section class="rack" aria-label="${h(tr(name))}: ${displayCount}"><div class="titleline"><b>${h(tr(name))}</b><strong>${displayCount}</strong></div><div class="boards" aria-hidden="true">${board(0)}${board(5)}</div></section>`;
}
async function example(c) {
  const d = await c.call("example.state"),
    b = d.bill;
  const t = (key, values, roman) => h(tr(key, values, roman));
  c.root.innerHTML = `<header class="pagehead"><h1>${t("The shampoo example")}</h1><p class="muted">${t("Each bottle costs ₹50 and sells for ₹70.")}</p></header>
  <div class="grid2">${rack("Shelf", d.shelf)}${rack("Godown", d.godown)}</div><p><b>${t("{count} remaining", { count: qty(d.shelf + d.godown) })}</b> · ${t("₹0 spent moving stock")}</p>
  ${
    !b
      ? button("step", d.shelf ? "Sell 2" : "Move 3 to shelf", true)
      : `<section class="card receipt"><h2>${t("Bill #{id} saved", { id: b.id })}</h2><p>${t("2 shampoo bottles")}</p><div class="grid3">${metric("Collected", money(b.revenue))}${metric("Cost of goods sold", money(b.cogs))}${metric("Gross margin before other expenses", money(b.revenue - b.cogs))}</div></section>
  <section class="card stack"><h2>${t("Hold the supplier order")}</h2><p>${t("You expect to sell {expected} more before delivery. You have {shelf} on the shelf and {godown} in the godown, enough to cover those sales. Suggested order: {suggested}.", { expected: qty(d.expected), shelf: qty(d.shelf), godown: qty(d.godown), suggested: qty(d.suggested) })}</p>${d.refill ? `<div>${button("refill", tr("Refill {count} from godown", { count: qty(d.refill) }, "{count} godown se shelf par rakhein"), true)}</div>` : ""}</section><div>${button("again", "Try the example again")}</div>`
  }`;
  for (const [key, action] of [
    ["step", d.shelf ? "sell" : "move"],
    ["again", "again"],
    ["refill", "refill"],
  ])
    hook(c, key, async () => {
      await c.call("example." + action, { sku: d.sku });
      await c.render();
    });
}
async function settings(c) {
  const shared = c.workspace === "shared";
  const live = c.workspace === "live" || shared;
  if (c.user?.role === "manager") {
    c.root.innerHTML = `<header class="pagehead"><h1>${h(tr("Settings"))}</h1></header><div class="workgrid"><section id="localAccount"></section></div>`;
    await localAccountPanel(c, c.$("#localAccount"));
    return;
  }
  const d = live ? await c.call("plan.overview") : null;
  // Mark static interface copy explicitly so a cashier can change languages without rebuilding an edited form.
  const t = (key, values) =>
    values
      ? h(tr(key, values))
      : `<span data-i18n="${h(key)}">${h(tr(key))}</span>`;
  const target = shared
    ? tr("shared shop {shop} on {host}", {
        shop: c.shopId,
        host: location.host,
      })
    : tr("My shop on this device");
  const pinField = d?.funds.owner_ready
    ? `<label>${t("Owner PIN")}<input name="pin" type="password" inputmode="numeric" autocomplete="off" required></label>`
    : "";
  const weatherShortcut = !inNativeShell && ["live", "sample", "showcase"].includes(c.workspace)
    ? `<button type="button" id="openWeather">${t("Local weather")}</button>` : "";
  const switchShop = typeof window.NammaFiles?.switchShop === "function" || appleCapability("switchShop")
    ? `<button type="button" id="switchNativeShop">${t("Switch shop")}</button>`
    : "";
  c.root.innerHTML = `<header class="pagehead"><h1>${t("Settings")}</h1><p class="muted">${t(scopes[c.workspace])} · ${shared ? h(c.shopId) : t("This device")}</p>${switchShop}</header><div class="workgrid">${c.user ? '<section id="localAccount"></section>' : ""}
  <section class="card stack"><h2>${t("Counter language")}</h2><label>${t("Language")}<select id="language">${languageOptions(lang)}</select></label><p class="muted">${t("Product names and saved bills keep the wording you entered.")}</p></section>
  ${c.user?.role === "owner" && c.workspace === "live" ? '<section id="gstSettings" class="card stack"></section>' : ""}
  ${collectsUpi(c) ? '<section id="upiSettings" class="card stack"></section>' : ""}
  <form id="mac" class="card stack"><h2>${t("Open a shared Mac shop")}</h2><p>${t("For multiple counters using one stock book, start NextRestock on the Mac and join its Wi-Fi. Enter the address shown in Today → Connect a phone or tablet.")}</p><label>${t("Mac shop address")}<input name="address" type="text" inputmode="url" dir="ltr" autocapitalize="none" spellcheck="false" placeholder="192.168.1.25:8501" required></label><button>${t("Open shared shop")}</button></form>
  ${
    live
      ? `<form id="backup" class="card stack"><h2>${t("Back up my shop")}</h2><p>${t("Export records from {shop} as a JSON file, including bills, stock, cash and owner settings. Anyone with the file can read it.", { shop: target })}</p>${pinField}<button>${t("Export shop backup")}</button></form>
  <form id="restore" class="card stack"><h2>${t("Restore a backup")}</h2><label>${t("Shop backup file")}<input type="file" name="file" accept=".json,application/json" required></label>${pinField}${shared ? `<label>${t("Type the destination shop name")}<input name="confirmation" required autocomplete="off" autocapitalize="none"></label>` : ""}<label class="check"><input name="replace" type="checkbox" required>${t("Replace all records in {shop} with the selected backup.", { shop: target })}${shared ? " " + t("This sends the selected records to the server for all its counters.") : ""}</label><button>${t("Restore shop backup")}</button></form>`
      : ""
  }
  <section class="card stack"><h2>${t("Privacy and storage")}</h2>${shared ? `<p>${t("Shared records are stored on {host}. This counter needs a connection to read and save them. Clearing this browser does not delete the server’s shop.", { host: location.host })}</p>` : `<p id="offlineStatus" role="status">${t(offlineStatus)}</p><p>${t("This workspace saves records on this device. Clearing app data or removing the app can erase its records. Export a backup first.")}</p>`}${weatherShortcut}<a href="./privacy.html">${t("Read the privacy policy")}</a></section></div>`;
  const weatherButton = c.$("#openWeather");
  if (weatherButton) weatherButton.onclick = () => c.nav("weather");
  const switchButton = c.$("#switchNativeShop");
  if (switchButton) switchButton.onclick = () => {
    if (appleCapability("switchShop")) appleBridge().postMessage({action: "switchShop", language: lang, remember: store("counter-language") === lang});
    else window.NammaFiles.switchShop();
  };
  if (shared) bindManagement(c);
  if (c.user) await localAccountPanel(c, c.$("#localAccount"));
  if (c.$("#gstSettings")) await gstSettings(c,c.$("#gstSettings"));
  if (collectsUpi(c)) await merchantSettings(c);
  const downloads = document.documentElement.dataset.downloads;
  if (downloads) {
    const section = document.createElement("section");
    section.className = "card stack";
    section.innerHTML = `<h2>${t("Apps & downloads")}</h2><p>${t("Install the Android app, set up a shared Mac counter or get the Google Play release kit.")}</p>`;
    const link = document.createElement("a");
    link.href = downloads;
    link.textContent = tr("Open downloads");
    section.append(link);
    c.$(".workgrid").append(section);
  }
  c.$("#language").onchange = (e) => changeLanguage(e.target.value);
  c.submit("#mac", (fd) => {
    let address;
    const apple = appleBridge();
    try { address = macShopLink(fd.get("address"), { allowLoopback: !apple && !window.NammaFiles }); }
    catch (error) { throw Error(tr(error.message)); }
    if (apple) apple.postMessage({ action: "external", url: address });
    else if (window.NammaFiles) window.NammaFiles.openShop(address);
    else window.location.assign(address);
  });
  c.submit("#backup", async (fd) => {
    const backup = await c.call("shop.backup", { pin: fd.get("pin") });
    saveFile(
      `NextRestock-${shared ? c.shopId + "-" : ""}${backup.date}.json`,
      "application/json",
      JSON.stringify(backup),
    );
    c.$("#backup").reset();
  });
  c.submit("#restore", async (fd) => {
    const file = fd.get("file");
    if (!fd.has("replace") || !file?.size)
      throw Error(tr("Choose a backup and confirm replacement."));
    if (shared && fd.get("confirmation") !== c.shopId)
      throw Error(tr("Type the exact destination shop name before restoring."));
    const result = await c.call(
      "shop.restore",
      {
        pin: fd.get("pin"),
        backup: JSON.parse(await file.text()),
      },
      shared ? { expectedRevision: c.sharedStatus.revision } : {},
    );
    c.clearDrafts();
    if (!c.signal.aborted) {
      await c.nav("today");
      if (route()[0] === c.workspace && (!shared || sharedId() === c.shopId))
        notify(
          tr("Restored {count} products and the saved shop records.", {
            count: result.products,
          }),
        );
    }
  });
}
function refreshChrome(w, p, shopId) {
  document.body.dataset.localRole = w === "shared" ? "locked" : w === "live" ? localUser?.role || "locked" : "practice";
  renderChrome(w, p, {
    go,
    localRole: w === "shared" ? "locked" : w === "live" ? localUser?.role || "locked" : null,
    showcaseOrigin: w === "showcase" ? showcaseOrigin() : null,
    leaveShowcase,
    returnPage:
      w === "sample" && trialReturnsToTrends()
        ? "trends"
        : "today",
    returnShop: ["sample", "example"].includes(w)
      ? sharedId("returnShop")
      : null,
    tr,
    shopId,
    refresh: () => render({ returnScroll: window.scrollY }),
  });
}

const dirtyInputs = new WeakSet();
q("#view").addEventListener("input", (event) => {
  const field = event.target;
  if (field.matches("input,textarea,select") && field.id !== "language")
    dirtyInputs.add(field);
});
q("#view").addEventListener("change", (event) => {
  const field = event.target;
  if (field.matches("input,textarea,select") && field.id !== "language")
    dirtyInputs.add(field);
});

const missingLanguage =
  "Language files could not open. Showing English. Reconnect and choose the language again.";
function languageNote(message = "") {
  const note = q("#languageStatus");
  note.textContent = message;
  note.hidden = !message;
}
function reflectLanguage() {
  setDocumentLanguage(lang);
  if (appleCapability("switchShop")) appleBridge().postMessage({action: "language", language: lang, remember: store("counter-language") === lang});
  window.NammaFiles?.setCounterLanguage?.(lang, store("counter-language") === lang);
  q("#counterLanguage").value = lang;
  const name = q(".language-name");
  name.textContent = languageName(lang);
  name.lang = document.documentElement.lang;
  if (q("#language")) q("#language").value = lang;
}

let selection = 0;
async function changeLanguage(code) {
  const version = ++selection;
  const loaded = await loadLanguage(code);
  if (selection !== version) return;
  const previous = lang;
  lang = loaded;
  store("counter-language", code);
  reflectLanguage();
  applyBindings(document);
  languageNote();
  const [w, p] = route();
  const edited = [...q("#view").querySelectorAll("input,textarea,select")].some(
    (field) => dirtyInputs.has(field),
  );
  if (edited || q("#cashPayment, #upiCode, #view [aria-busy=true]")) {
    // Preserve unfinished payment, file selection and derived totals with their original controls and handlers.
    refreshChrome(w, p, w === "shared" ? sharedId() : null);
    languageNote(
      loaded === code
        ? tr("Language saved. Your open form keeps its entries.")
        : missingLanguage,
    );
    return;
  }
  if (previous !== lang || loaded === code)
    await render({ returnScroll: window.scrollY });
  if (loaded !== code) languageNote(missingLanguage);
}

async function startLanguage() {
  setDocumentLanguage(lang);
  const select = q("#counterLanguage");
  select.innerHTML = languageOptions(lang);
  const preferred = lang;
  lang = await loadLanguage(preferred);
  reflectLanguage();
  applyBindings(document);
  if (lang !== preferred) languageNote(missingLanguage);
  watchBindings(document.body);
  select.disabled = false;
  select.onchange = (event) => changeLanguage(event.target.value);
}
const languageReady = startLanguage();

function setTradingName(name = "NextRestock") {
  const home = q("#homeLink");
  const label = home.querySelector("span");
  label.textContent = name;
  if (name === "NextRestock") {
    label.removeAttribute("title");
    home.dataset.i18nLabel = "NextRestock home";
    home.setAttribute("aria-label", tr("NextRestock home"));
  } else {
    label.title = name;
    delete home.dataset.i18nLabel;
    home.setAttribute("aria-label", name + " · " + tr("My shop"));
  }
}

function clearLocalView() {
  setTradingName();
  clearOutdoorTemperature();
  localUser = null;
  states.delete("live");
  states.delete("sample");
  generation++;
  routeLife.abort();
  for (const selector of ["#view", "#workspaceBanner", "#alert", "#stockAlertNotice", ".nm-print-surface"]) q(selector)?.replaceChildren();
  document.querySelectorAll("dialog[open]").forEach(d => d.close());
  q("#alertBadge").textContent = "";
  q("#alertBadge").hidden = true;
  q("#alertBell").hidden = true;
  for (const b of document.querySelectorAll("#navbar [data-page]")) b.hidden = true;
  q("#settingsButton").hidden = true;
}
function lockCounter() {
  clearOutdoorTemperature();
  const scope=route()[0];
  if (scope !== "live" && !(scope === "sample" && localUser)) {localUser = null;states.delete("live");states.delete("sample");return;}
  clearLocalView();
  return render();
}
async function localWelcome(user) {
  clearOutdoorTemperature();
  states.delete("live");
  states.delete("sample");
  localUser = user;
  if (user?.role === "manager") return go("billing","live",{newBill:true});
  return render();
}
let routeLife = new AbortController();
async function render({ returnScroll = null } = {}) {
  routeLife.abort();
  routeLife = new AbortController();
  const id = ++generation;
  const [w, p, productId] = route();
  const shopId = w === "shared" ? sharedId() : null;
  configureSharedShop(null);
  if (w !== "live" || !localUser) setTradingName();
  refreshChrome(w, p === "practice-billing" ? "billing" : p, shopId);
  const mount = q("#view");
  const view = document.createElement("article");
  const key =
    stateKey(w, shopId) + "/" + p + (productId ? "/" + productId : "");
  const samePage = mount.dataset.route === key;
  if (mount.dataset.route && mount.dataset.route.split("/")[0] !== w) clearOutdoorTemperature();
  const focused =
    samePage && mount.contains(document.activeElement)
      ? document.activeElement.id
      : null;
  if (w === "showcase" && !samePage && !mount.dataset.route?.startsWith("showcase/")) {
    mount.innerHTML = `<section class="card loading"><h2>${h(tr("Forecast demo"))}</h2><p role="status">${h(tr("A year of sample bills"))}</p></section>`;
  } else if (p === "prediction-practice" && !samePage) {
    mount.innerHTML = `<section class="card loading"><h2>${h(tr("Practice exercise"))}</h2><p role="status">${h(tr("Sample data only"))}</p></section>`;
  } else if (mount.dataset.route && !samePage) {
    mount.innerHTML = `<section class="card loading"><p role="status">${h(tr("Opening your counter…"))}</p></section>`;
  }
  mount.dataset.route = key;
  mount.setAttribute("aria-busy", "true");
  const c = makeContext(p, w, view, id, shopId);
  if (p === "department") c.department = productId;
  if (p === "buy-review") {
    c.reviewProductId = productId;
    c.reviewFrom = history.state?.reviewFrom === "today" ? "today" : "alerts";
  }
  let alertReport;
  try {
    if (w === "shared") {
      view.innerHTML = `<section class="card stack"><h1>${h(tr("My shop on this device"))}</h1><p>${h(tr("This counter uses its local shop. Open your saved shop on this device."))}</p>${button("localOnly","Open on-device shop",true)}</section>`;
      view.querySelector("#localOnly").onclick=()=>go("today","live");
      q("#workspaceBanner").replaceChildren(); q("#stockAlertNotice").replaceChildren();
      mount.replaceChildren(view);mount.removeAttribute("aria-busy");return;
    }
    if (w === "live") {
      const status = await c.call("auth.status");
      if (id !== generation) return;
      const prior = localUser;
      if (!status.user && prior || status.user && prior && (prior.id !== status.user.id || prior.role !== status.user.role)) {
        clearLocalView(); return render();
      }
      localUser = c.user = status.user || null;
      refreshChrome(w, p, shopId);
      if (!c.user) {
        q("#alert").replaceChildren(); q("#stockAlertNotice").replaceChildren();
        renderLocalGate(c, status, localWelcome);
        mount.replaceChildren(view);mount.removeAttribute("aria-busy");return;
      }
      c.identity = await c.call("shop.identity");
      if (id !== generation) return;
      setTradingName(c.identity.name);
      if (c.user.role === "manager" && !["stock","billing","settings"].includes(p)) {
        const target=new URL(location.href);target.hash="live/billing";
        history.replaceState({scrollY:0},"",target);return render();
      }
    }
    if (w === "sample" && p === "practice-billing") {
      // Only the local catalogue is copied. A named online shop stays on its own server.
      const rows = localUser?.role === "owner" && !sharedId("returnShop") && await hasStoredWorkspace("live")
        ? await shopCall("live", "shop.practiceProducts") : [];
      const ids = await c.call("shop.preparePractice", {products: rows});
      if (id !== generation) return;
      Object.assign(c.state, {practiceProductIds: ids, billTab: "counter", fruitPractice: false,
        posCategory: ids.length ? "" : "Fresh fruit", posQuery: ""});
      const target = new URL(location.href);
      target.hash = "sample/billing";
      history.replaceState({...history.state, scrollY: 0}, "", target);
      return render();
    }
    if (p !== "prediction-practice" && shopId && !window.NammaFiles && !appleBridge() && window.isSecureContext) {
      await verifySharedHost(c.signal);
      c.sharedStatus = await c.call("shared.status");
    }
    if (p === "prediction-practice") {
      await renderPredictions(c, "predictions", () => {
        if (history.state?.practiceFrom === "predictions") history.back();
        else c.nav("predictions");
      });
    } else if (w === "shared" && !c.sharedStatus?.exists) {
      paintBell(c, null);
      q("#stockAlertNotice").replaceChildren();
      picker(c, { status: c.sharedStatus });
    } else if (w === "example") await example(c);
    else if (p === "forecast" || p === "predictions") await renderForecast(c, history.state?.forecastFrom);
    else if (["today", "seasonal", "weather", "department"].includes(p)) {
      view.dataset.feedDay = bengaluruDay.format(new Date());
      await renderFeed(c);
    } else if (p === "alerts") alertReport = await renderAlerts(c);
    else if (p === "settings") await settings(c);
    else if (p === "stock" || p === "billing") await renderStock(c);
    else await renderPlanning(c);
    if (c.sharedStatus?.pending) recovery(c, c.sharedStatus.pending);
    if (id === generation) {
      applyBindings(view, lang);
      mount.replaceChildren(view);
      if (c.user?.role === "manager" || ["predictions","forecast","prediction-practice"].includes(p)) q("#stockAlertNotice").replaceChildren();
      else watchAlerts(c, alertReport);
      mount.removeAttribute("aria-busy");
      if (focused)
        document.getElementById(focused)?.focus({ preventScroll: true });
      if (p === "department" && !samePage && returnScroll === null)
        view.querySelector("[data-department-results] h1")?.focus({ preventScroll: true });
      if (p === "today" && returnScroll !== null && history.state?.departmentTrigger) {
        const trigger = [...view.querySelectorAll("[data-story]")].find(
          button => button.dataset.department === history.state.departmentTrigger);
        trigger?.focus({preventScroll: true});
      }
      if (returnScroll !== null)
        requestAnimationFrame(() => {
          if (id === generation) window.scrollTo(0, returnScroll);
        });
    }
  } catch (err) {
    if (id === generation) {
      mount.removeAttribute("aria-busy");
      if (w === "shared" && p !== "prediction-practice") {
        paintBell(c, null);
        q("#stockAlertNotice").replaceChildren();
        picker(c, {
          error:
            err.message ||
            "The server could not be reached. Check your connection and server access.",
        });
        if (["uncertain", "pending"].includes(err.code)) recovery(c);
        mount.replaceChildren(view);
      } else {
        mount.innerHTML = `<section class="card stack"><h2>${h(tr("The counter could not open"))}</h2><p>${h(domainError(lang, err.message || String(err)))}</p><div>${button("retry", "Try again")}</div></section>`;
        const oldForecastEngine = w === "showcase" && ["predictions","forecast"].includes(p) &&
          document.documentElement.dataset.entry === "feed" &&
          err.message === "Choose a valid shop workspace.";
        q("#retry").onclick = oldForecastEngine ? () => {
          // A render alone reuses the same dedicated worker. A new document
          // loads the matched forecast engine and keeps this tab's return shop.
          const entry = new URL(p === "predictions" ? "./predictions-demo.html" : "./forecast-demo.html", location.href);
          entry.search = location.search;
          entry.hash = "#showcase/" + p;
          history.replaceState(history.state, "", entry);
          location.reload();
        } : render;
      }
    }
  }
}
window.addEventListener("market-lane-local-lock", lockCounter);
window.addEventListener("pagehide",()=>{if(route()[0]==="live" || (route()[0]==="sample" && localUser)) clearLocalView();});
window.addEventListener("pageshow",event=>{if(event.persisted && ["sample","live"].includes(route()[0])) void render();});
// Review the worker session when a cashier returns from another app or another counter tab.
async function verifyCurrentStaff(){
  if(document.hidden || !["sample","live"].includes(route()[0]) || !localUser)return;
  const user=localUser;
  try {
    const state=await shopCall("live","auth.status");
    if(localUser===user && (!state.user || state.user.id!==user.id || state.user.role!==user.role)) lockCounter();
  } catch { if(localUser===user)lockCounter(); }
}
document.addEventListener("visibilitychange",verifyCurrentStaff);
staffChannel?.addEventListener("message",e=>{if(e.data==="refresh")void verifyCurrentStaff();});
window.setInterval(verifyCurrentStaff,30000);
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
q(".skip").addEventListener("click", (event) => {
  event.preventDefault();
  q("#view").focus();
  q("#view").scrollIntoView({ block: "start" });
});
// A counter can stay open through midnight or sleep between shifts.
function refreshFeedForNewDay() {
  const view = q("#view > [data-feed-day]");
  if (
    document.visibilityState !== "visible" ||
    !view ||
    view.closest('[aria-busy="true"]')
  )
    return;
  if (view.dataset.feedDay !== bengaluruDay.format(new Date())) {
    render({ returnScroll: window.scrollY });
  }
}
document.addEventListener("visibilitychange", refreshFeedForNewDay);
window.addEventListener("pageshow", refreshFeedForNewDay);
window.setInterval(refreshFeedForNewDay, 60000);
window.addEventListener("popstate", (event) => {
  q("#alert").replaceChildren();
  render({ returnScroll: event.state?.scrollY ?? 0 });
});
function connectionChanged() {
  const [scope, page] = route();
  if (scope !== "shared" || page === "prediction-practice") return;
  const state = q("#workspaceBanner .scopebar small");
  if (state && sharedId())
    state.textContent =
      location.host +
      " · " +
      tr(
        navigator.onLine
          ? "Reconnected — reload saved records"
          : "Offline — shared records cannot be saved",
      );
}
window.addEventListener("online", connectionChanged);
window.addEventListener("offline", connectionChanged);

async function openCounter() {
  await languageReady;
  retireLegacyBrowserNotices();
  if (!inNativeShell && (route()[0] === "shared" || (!location.hash && sharedId()))) {
    const [, page, productId] = route();
    const destination = page === "department" ? page + "/" + encodeURIComponent(productId)
      : productId ? page + "/" + productId : page;
    history.replaceState(
      { ...history.state, scrollY: 0 },
      "",
      shopLink(sharedId(), destination),
    );
  }
  // Existing bookmarks and explicit live/sample links always open their original shop.
  const explicitRoute = route()[1] === "department" ||
    location.hash === "#sample/practice-billing" || /^#(live|shared|sample|example|showcase)\/(today|seasonal|weather|stock|billing|buying|trends|predictions|prediction-practice|forecast|settings|alerts|buy-review\/[1-9]\d*)$/.test(
      location.hash,
    );
  const hostedFeed = document.documentElement.dataset.entry === "feed";
  if (hostedFeed && !explicitRoute) {
    let preferred = store("counter-start-workspace");
    if (!["live", "sample"].includes(preferred)) {
      preferred = "live";
    }
    if (!location.hash)
      history.replaceState({ scrollY: 0 }, "", "#" + preferred + "/today");
  }
  return render();
}
export async function openSharedCounter() {
  await languageReady;
  if (
    route()[0] !== "shared" ||
    !document.documentElement.hasAttribute("data-shared-gateway")
  ) {
    throw Error("The shared counter requires a named online workspace.");
  }
  return render();
}
if (!document.documentElement.hasAttribute("data-shared-gateway"))
  openCounter();
if (
  !window.NammaFiles && !appleBridge() &&
  window.isSecureContext &&
  "serviceWorker" in navigator
) {
  setOfflineStatus("Preparing offline files… Keep this page open.");
  navigator.serviceWorker
    .register("./sw.js")
    .then((registration) => {
      const observe = () => {
        const worker = registration.installing;
        if (worker)
          worker.addEventListener("statechange", () => {
            if (worker.state === "redundant" && !registration.active)
              setOfflineStatus(
                "Offline setup did not finish. Reopen while connected.",
              );
          });
      };
      observe();
      registration.addEventListener("updatefound", observe);
      return navigator.serviceWorker.ready;
    })
    .then(() => setOfflineStatus("Ready offline"))
    .catch(() => {
      setOfflineStatus("Offline setup did not finish. Reopen while connected.");
    });
}
