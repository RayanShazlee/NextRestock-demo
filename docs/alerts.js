import { appleAlerts, stockNoticeChart } from "./apple-alerts.js";
import { appleBridge } from "./apple-bridge.js";
import { icon } from "./icons.js";
import {formatQuantity} from "./i18n.js";
import { words, copy, stockUnit, usesTranslatedReports, displayText } from "./operations-i18n.js";
import { alertPlot, priorityPlot, alertDelta, alertDate, alertMeasure } from "./alert-visuals.js";
import { alertArt } from "./alert-art.js";
// The signed-in shop owns alert state. Browser delivery preferences belong to this device.
const prefix = "namma-alerts/v1/";
const memory = new Map();
const snapshots = new Map();
const scopeOf = (c) =>
  c.workspace === "shared" ? "shared/" + c.shopId : c.workspace;
const deliveryScope = (c) =>
  c.workspace === "shared" ? scopeOf(c) + "/" + c.alertEpoch : scopeOf(c);
const native = (c) =>
  c.workspace === "live" &&
  (appleAlerts() || (location.origin === "https://appassets.androidplatform.net" && window.NammaAlerts));
const lang = (c, en, hi) => words(c,en,{},hi);

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(prefix + key)) ?? memory.get(key);
  } catch {
    return memory.get(key);
  }
}
function write(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    /* Session-only delivery. */
  }
}
function system(c) {
  const bridge = native(c);
  if (bridge) {
    try {
      return { ...JSON.parse(bridge.status()), native: true };
    } catch {
      return { permission: "unavailable", native: true };
    }
  }
  const available =
    ["live", "shared"].includes(c.workspace) &&
    !appleBridge() && window.isSecureContext &&
    "Notification" in window;
  return {
    permission: available ? Notification.permission : "unavailable",
    native: false,
  };
}
function enabled(c) {
  const os = system(c);
  return (
    os.permission === "granted" &&
    (os.native
      ? os.background === true
      : read(deliveryScope(c) + "/enabled") === true)
  );
}
function visibleIncidents(report) {
  return report.items.filter((item) => item.state !== "snoozed");
}

export function paintBell(c, report) {
  const bell = document.getElementById("alertBell"),
    badge = document.getElementById("alertBadge");
  if (!bell || !badge) return;
  const count = report?.unread;
  const label = lang(c, "Stock alerts", "Stock alerts");
  badge.hidden = count == null || count === 0;
  const shown=count == null ? "" : formatQuantity(c.lang,count);
  badge.textContent = count > 99 ? formatQuantity(c.lang,99)+"+" : shown;
  bell.setAttribute(
    "aria-label",
    count == null ? label : (c.tr ? c.tr("Stock alerts · {count} unread", {count:shown}, "Stock alerts · {count} naye") : label + " · " + shown + lang(c, " unread", " naye")),
  );
  bell.title = bell.getAttribute("aria-label");
}
function incidentSubject(c, item) {
  if (!usesTranslatedReports(c)) return item.title;
  if (item.kind === "budget") return words(c,"Cash below bills and reserve");
  if (item.kind === "overdue_delivery")
    return words(c,"Delivery overdue · {supplier}",{supplier:displayText(c,item.name)});
  const type = {count:"Count needed", expiry:"Expired stock", forecast_review:"Review demand estimate",
    empty_shelf:"Shelf empty",low_shelf:item.action==="refill"?"Refill shelf":"Low shelf",
    forecast_refill:"Refill shelf",out_of_stock:"Out of usable stock",order_shortfall:"Expected sales exceed stock"};
  return displayText(c,item.name) + " · " + words(c,type[item.kind] || item.action_label);
}

export function incidentReason(c, item) {
  if (!usesTranslatedReports(c)) return item.reason;
  if (item.date_note && (item.kind === "arrival_gap" || item.order_quantity)) return item.reason;
  const t=(msg,args)=>words(c,msg,args), money=c.money, n=c.qty;
  const measure=value=>alertMeasure(c,value,item.unit);
  const date=day=>day?alertDate(c,day):"—";
  const b=item.budget, d=item.delivery;
  if (item.kind==="budget" && b) return t("Cash: {cash} · bills: {due} · committed: {committed} · reserve: {reserve} · available: {available}.",
    {cash:money(b.cash),due:money(b.bills_due),committed:money(b.committed),reserve:money(b.reserve),available:money(b.available)});
  if (item.kind==="overdue_delivery" && d) return t("Order #{order} was due {date}. Product lines still due: {count}.",
    {order:item.order_id,date:date(d.due_day),count:n(d.outstanding_line_count)});
  if (item.kind==="count") return t("Missing physical count: {places}.",{
    places:[item.shelf==null?t("Shelf"):null,item.godown==null?t("Godown"):null].filter(Boolean).join(" / ")});
  if (item.kind==="expiry") return t("{expired} past expiry. Usable shelf: {shelf} · godown: {back}.",{
    expired:measure(item.quantity),shelf:measure(item.shelf),back:measure(item.godown)});
  if(item.kind==="forecast_review") return t("Review the product’s demand estimate before placing an order.");
  const parts=[];
  if (item.shelf!=null && item.godown!=null && item.kind!=="order_shortfall"){
    parts.push(t("{shelf} usable on shelf and {back} in the godown.",{shelf:measure(item.shelf),back:measure(item.godown)}));
    if (item.threshold!=null && item.shelf<=item.threshold)
      parts.push(t("Shelf alert level: {minimum}.",{minimum:measure(item.threshold)}));
  }
  if (item.order_quantity>0 && item.shelf!=null && item.godown!=null && item.incoming!=null) {
    parts.push(t("{stock} usable + {incoming} incoming by {date}, against {demand} expected. Supplier lots round to {order}.",{
      stock:measure(Math.round((item.shelf+item.godown)*1000)/1000),incoming:measure(item.incoming),
      date:date(item.through),demand:measure(item.demand),order:measure(item.order_quantity)}));
    const cost=item.order_cost??b?.order_cost;
    if(cost!=null) parts.push(t("Estimated cost: {amount}.",{amount:money(cost)}));
  } else if (item.demand!=null) parts.push(t("Expected by {date}: {quantity}.",{quantity:measure(item.demand),date:date(item.through)}));
  if (item.action==="delivery") parts.push(t("Check the outstanding delivery for order #{order} before reordering.",{order:item.order_id}));
  if (item.action==="prices") parts.push(t("Set the purchase cost and selling price before billing or ordering."));
  if (item.action==="cash"){
    if(!b?.owner_ready) parts.push(t("Set up Cash book before approval"));
    else {
      parts.push(t("Available after bills and reserve") + " · "+money(b.available)+".");
      if(b.cap!=null) parts.push(t("Order cap")+" · "+money(b.cap)+".");
    }
  }
  return parts.join(" ") || t(item.action_label);
}

// OS notifications may survive a change of cashier or appear on a locked phone.
// Build their text and diagrams solely from the physical stock fields.
const stockSubjects = {
  count:"Count needed", expiry:"Expired stock", empty_shelf:"Shelf empty",
  low_shelf:"Low shelf", out_of_stock:"Out of usable stock", forecast_refill:"Refill shelf",
};
export function deviceStockItems(c, incidents) {
  const short = value => String(value ?? "").slice(0,240);
  return incidents.filter(item => item.state === "new" && Object.hasOwn(stockSubjects,item.kind) && item.pid && item.name)
    .slice(0,100).map(item => {
      const stock={kind:item.kind,name:item.name,unit:item.unit,shelf:item.shelf,godown:item.godown,threshold:item.threshold};
      const measure=n=> n == null ? words(c,"Count needed") : alertMeasure(c,n,item.unit);
      return {key:short(item.incident), pid:item.pid, kind:item.kind, name:short(item.name), unit:short(item.unit),
        title:short(item.name+" · "+words(c,stockSubjects[item.kind])),
        body:short(words(c,"Shelf")+" · "+measure(item.shelf)+" · "+words(c,"Godown")+" · "+measure(item.godown)),
        shelf:item.shelf??null,godown:item.godown??null,threshold:item.threshold??null,demand:null,incoming:null,
        chart:stockNoticeChart(stock,key=>words(c,key),measure)};
    });
}
export function retireLegacyBrowserNotices() {
  // The old counter used the live tag for financial alerts too. Retire that
  // channel once per installation; the new tag always uses the stock-only projection.
  const key="device-stock-format-2";
  if(read(key))return;
  const worker=navigator.serviceWorker;
  if(!worker)return;
  void worker.getRegistration().then(async registration=>{
    if(registration?.getNotifications) {
      const old=await registration.getNotifications({tag:prefix+"live"});
      for(const notification of old) notification.close();
      write(key,true);
    }
  }).catch(()=>{});
}
function nativeSync(c, report) {
  const bridge=native(c);
  if(!bridge || !enabled(c))return;
  const items=deviceStockItems(c,visibleIncidents(report));
  const labels = bridge.apple ? {
    title: lang(c,"Stock alerts","Stock alerts"),
    reminder: lang(c,"Review alerts","Alerts dekhein"),
    unread: c.tr("Stock alerts · {count} unread",{count:formatQuantity(c.lang,items.length)}),
  } : undefined;
  bridge.sync(JSON.stringify({workspace:"live",enabled:true,
    items:items.map(({chart,...stock})=>bridge.apple?{...stock,chart}:stock),labels}));
}
async function sendBrowser(c, incidents) {
  const items = deviceStockItems(c, incidents);
  if (
    c.workspace !== "live" || c.signal?.aborted ||
    !items.length ||
    !enabled(c) ||
    native(c)
  )
    return;
  const options = {
    body:
      items.length === 1
        ? items[0].body
        : items[0].title + " · " + words(c,"Review alerts"),
    icon: new URL("./icons/icon-192.png", document.baseURI).href,
    tag: prefix + "device-stock-2/live",
    data: {
      type: "stock-alerts",
      workspace: c.workspace,
    },
  };
  const title =
    items.length === 1 ? items[0].title : words(c,"{count} new stock alerts",{count:items.length});
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg?.active && typeof reg.showNotification === "function")
    await reg.showNotification(title, options);
  else {
    const note = new Notification(title, options);
    const target = new URL(location.href);
    target.hash = c.workspace + "/alerts";
    note.onclick = () => {
      note.close();
      window.focus();
      location.assign(target.href);
    };
  }
}
function announcement(c, items) {
  const bar = document.getElementById("stockAlertNotice");
  if (!bar || c.signal.aborted || c.page === "alerts" || !items.length) return;
  const message =
    items.length === 1
      ? incidentSubject(c,items[0])
      : words(c,"{count} new stock alerts",{count:items.length},"{count} naye stock alerts");
  bar.innerHTML =
    `<span></span><button type="button" data-review></button><button type="button" data-close aria-label="${copy(c, "Dismiss stock notice")}">×</button>`;
  bar.querySelector("span").textContent = message;
  const chart = alertPlot(c,items[0],true);
  if (chart) bar.insertAdjacentHTML("beforeend", '<div class="av-notice-plot">' + chart + '</div>');
  const link = bar.querySelector("[data-review]");
  link.textContent = lang(c, "Review alerts", "Alerts dekhein");
  link.onclick = () => c.nav("alerts");
  bar.querySelector("[data-close]").onclick = () => bar.replaceChildren();
}
async function recordSnapshot(c, report) {
  const scope = deliveryScope(c);
  const update = async () => {
    if (c.signal.aborted) return;
    const before = read(scope + "/active");
    const active = visibleIncidents(report).filter(
      (item) => item.state === "new",
    );
    const previous = new Set(before || []);
    const added = before
      ? active.filter((item) => !previous.has(item.incident))
      : [];
    write(
      scope + "/active",
      active.map((item) => item.incident),
    );
    const bar = document.getElementById("stockAlertNotice");
    if (bar?.hasChildNodes()) {
      const current = active.find(item => item.incident === bar.dataset.incident);
      if (!current) bar.replaceChildren();
      else {
        bar.querySelector("[data-review]").onclick = () => c.nav("alerts");
        const plot = bar.querySelector(".av-notice-plot");
        if (plot) plot.innerHTML = alertPlot(c,current,true);
      }
    }
    if (added.length && bar) bar.dataset.incident = added[0].incident;
    announcement(c, added);
    try {
      nativeSync(c, report);
      await sendBrowser(c, added);
    } catch {
      write(scope + "/deliveryError", true);
    }
  };
  if (navigator.locks?.request)
    await navigator.locks.request(prefix + scope, update);
  else await update();
}

export function watchAlerts(c, initial) {
  if (
    c.workspace === "example" ||
    (c.workspace === "shared" && !c.sharedStatus?.exists)
  )
    return;
  let pending = false;
  async function refresh(first) {
    if (pending || c.signal.aborted || document.visibilityState === "hidden")
      return;
    pending = true;
    try {
      let report = first;
      if (!report) {
        const badge = await c.call("alerts.badge");
        if (c.signal.aborted) return;
        if (c.alertSuspended) {await c.render();return;}
        const epoch = badge.revision?.split("/")[0];
        if (
          c.workspace === "shared" &&
          c.alertEpoch &&
          epoch !== c.alertEpoch
        ) {
          snapshots.delete(deliveryScope(c));
          document.getElementById("stockAlertNotice")?.replaceChildren();
          c.clearDrafts();
          await c.render();
          return;
        }
        c.alertEpoch = epoch;
        const cached = snapshots.get(deliveryScope(c));
        report =
          cached &&
          badge.revision &&
          badge.revision === cached.revision &&
          c.page !== "alerts"
            ? cached
            : await c.call("alerts.overview");
      }
      if (c.signal.aborted) return;
      c.alertEpoch = report.revision?.split("/")[0];
      snapshots.set(deliveryScope(c), report);
      if (snapshots.size > 5) snapshots.delete(snapshots.keys().next().value);
      paintBell(c, report);
      if (c.page === "alerts") updateList(c, report);
      await recordSnapshot(c, report);
    } catch (error) {
      if (!c.signal.aborted) {
        paintBell(c, null);
        if (c.workspace === "shared") {
          snapshots.delete(deliveryScope(c));
          document.getElementById("stockAlertNotice")?.replaceChildren();
          if (c.page==="alerts") {
            c.alertSuspended=true;
            c.root.innerHTML=`<section class="card stack"><h1>${copy(c, "Stock alerts")}</h1><p role="status">${copy(c, "Reconnect and sign in to review current alerts for this shared shop.")}</p><button type="button" id="alertRefresh">${copy(c, "Refresh alerts")}</button></section>`;
            c.$("#alertRefresh").onclick=()=>c.render();
            return;
          }
          if (["unauthorized","retired"].includes(error.code)) {
            await c.render();
            return;
          }
        }
        if (c.page === "alerts") {
          const status = c.$("#alertsConnection");
          if (status)
            status.textContent = lang(
              c,
              "Update unavailable. Reconnect and refresh to check current alerts.",
              "Naya haal nahin mila. Connection ke baad refresh karein.",
            );
        }
      }
    } finally {
      pending = false;
    }
  }
  void refresh(initial);
  const wake = () => void refresh();
  // An asynchronous Apple status may arrive after the initial read, including on
  // pages outside the alerts centre. Sync the live snapshot once the OS has opted in.
  if (native(c)?.apple) window.addEventListener("namma-alert-permission", () => {
    if (!c.signal.aborted) {
      const cached = snapshots.get(deliveryScope(c));
      if (cached) nativeSync(c, cached);
      else wake();
    }
  }, {signal:c.signal});
  let queued;
  const changed = () => {
    clearTimeout(queued);
    queued = setTimeout(wake, 180);
  };
  window.addEventListener(
    "namma-stock-changed",
    (e) => {
      if (e.detail === scopeOf(c)) changed();
    },
    { signal: c.signal },
  );
  window.addEventListener(
    "storage",
    (e) => {
      if (e.key === "namma-stock-changed/" + scopeOf(c)) changed();
    },
    { signal: c.signal },
  );
  const timer = setInterval(wake, 60000);
  document.addEventListener("visibilitychange", wake, { signal: c.signal });
  window.addEventListener("online", wake, { signal: c.signal });
  window.addEventListener("pageshow", wake, { signal: c.signal });
  c.signal.addEventListener(
    "abort",
    () => {
      clearInterval(timer);
      clearTimeout(queued);
    },
    { once: true },
  );
}

function navigateAlert(c, item) {
  if (item.action === "delivery")
    return c.nav("buying", c.workspace, { deliveryId: item.order_id });
  if (item.action === "cash") {
    (c.state.planning ||= {}).buyTab = "Cash book";
    return c.nav("buying");
  }
  if (item.action === "buy") return c.nav("buy-review", c.workspace, {productId:item.pid});
  if (item.pid != null) c.state.focusPid = item.pid;
  c.state.stockAction = ["count", "refill", "expiry", "prices"].includes(
    item.action,
  )
    ? item.action
    : "overview";
  return c.nav("stock");
}

const actionIcons = {
  count: "count", refill: "transfer", prices: "edit", expiry: "expiry",
  buy: "order", delivery: "delivery", cash: "cash", stock: "stock",
};
function buttonTitle(c,en,hi) {
  const title=c.html(lang(c,en,hi));
  return `aria-label="${title}" title="${title}"`;
}

function updateList(c, report, force = false) {
  const list = c.$("#alertList");
  if (!list) return;
  const mode = c.state.alertFilter || "active";
  c.root.querySelectorAll("[data-alert-mode]").forEach(b => b.setAttribute("aria-pressed",String(b.dataset.alertMode===mode)));
  const priority = c.state.alertSeverity || null;
  const key = JSON.stringify([
    mode, priority,
    report.items,
    report.active,
    report.unread,
    report.snoozed,
  ]);
  c.$("#alertsConnection").textContent = "";
  if (!force && list.dataset.version === key) return;
  list.dataset.version = key;
  const h = c.html;
  c.$("#alertsSummary").textContent =
    words(c,"{active} open · {unread} unread · {snoozed} snoozed",{active:formatQuantity(c.lang,report.active),unread:formatQuantity(c.lang,report.unread),snoozed:formatQuantity(c.lang,report.snoozed)},"{active} khule · {unread} naye · {snoozed} baad ke liye");
  const matching = report.items.filter((item) =>
    mode === "snoozed"
      ? item.state === "snoozed"
      : mode === "new"
        ? item.state === "new"
        : item.state !== "snoozed",
  );
  const plot = c.$("#alertPriorities");
  plot.innerHTML = priorityPlot(c, matching, priority, mode);
  plot.querySelectorAll("[data-priority]").forEach(button => {
    button.onclick = () => {
      c.state.alertSeverity = priority === button.dataset.priority ? null : button.dataset.priority;
      updateList(c, report, true);
      plot.querySelector('[data-priority="' + button.dataset.priority + '"]')?.focus({preventScroll:true});
    };
  });
  const shown = priority ? matching.filter(item => item.severity === priority) : matching;
  list.innerHTML =
    shown
      .map((item, index) => {
        const severity =
          {
            critical: lang(c, "Urgent", "Zaroori"),
            warning: lang(c, "Attention", "Dhyaan dein"),
            info: lang(c, "Check", "Jaanch"),
          }[item.severity] || "";
        const art = item.pid == null ? null : alertArt(item);
        const heading = item.pid == null ? incidentSubject(c,item) : item.name;
        const issue = alertDelta(c,item) || (item.pid == null ? "" : incidentSubject(c,item).slice(usesTranslatedReports(c) ? displayText(c,item.name).length : item.name.length).replace(/^\s*·\s*/, ""));
        const mark = item.state === "snoozed" ? words(c,"Snoozed until {date}",{date:alertDate(c,item.snooze_until)},"{date} tak baad mein") : item.state === "seen" ? lang(c,"Reviewed","Dekha") : lang(c,"Unread","Naya");
        return `<article class="card incident" data-severity="${h(item.severity)}" data-alert-kind="${h(item.kind)}">
      <div class="av-card-heading">${art ? `<img class="av-product ${art.photographic ? "photo" : ""}" src="${h(art.src)}" alt="" loading="lazy">` : `<div class="av-object-icon">${icon(item.kind==="budget"?"cash":"delivery", 36)}</div>`}
        <div class="av-identity"><div class="av-state"><span class="av-status-dot"></span>${h(severity)}<span class="av-state-read"> · ${h(mark)}</span></div>
        <h2><bdi>${h(heading)}</bdi></h2>${item.pack_size ? `<small><bdi>${h(item.pack_size)}</bdi></small>` : ""}</div>
      </div>${issue ? `<p class="av-delta">${h(issue)}</p>` : ""}
      ${alertPlot(c,item)}
      <details class="av-reason"><summary>${h(lang(c,"Why this alert?","Yeh alert kyun?"))}</summary><p>${h(incidentReason(c,item))}</p></details>
      <div class="actions av-actions"><button type="button" data-incident-open="${index}" class="primary">${copy(c,item.action_label)} ${icon(actionIcons[item.action] || "stock", 18)}</button>
      ${item.state !== "seen" ? `<button type="button" data-seen="${index}" ${buttonTitle(c,"Mark reviewed","Dekha mark karein")}>${icon("check", 18)}</button>` : ""}
      ${item.state !== "snoozed" ? `<button type="button" data-snooze="${index}" ${buttonTitle(c,"Snooze until tomorrow","Kal tak taal dein")}>${icon("clock", 18)}</button>` : `<button type="button" data-wake="${index}" ${buttonTitle(c,"Show now","Ab dikhayein")}>${icon("bell", 20)}</button>`}</div></article>`;
      })
      .join("") ||
    `<div class="card alert-empty"><h2>${h(priority ? lang(c,"No alerts at this priority","Is priority par koi alert nahin") : mode === "snoozed" ? lang(c, "No snoozed alerts", "Koi taaley hue alerts nahin") : mode === "new" ? lang(c, "All caught up", "Sab dekh liya") : lang(c, "No active alerts", "Koi chalu alert nahin"))}</h2><p>${h(lang(c, "Stock, counts and deliveries are checked against this shop’s saved records.", "Is dukaan ke save kiye stock, ginti aur delivery ki jaanch hoti hai."))}</p>${priority ? `<button data-reset-priority type="button">${h(lang(c,"Show all priorities","Sab priority dekhein"))}</button>` : report.items.length===0 && c.workspace==="live" ? `<button data-sample-alerts type="button">${h(lang(c,"Explore sample alerts","Sample alerts dekhein"))}</button>` : ""}</div>`;
  const tomorrow = new Date(report.day + "T12:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  list.querySelectorAll("button").forEach(
    (button) =>
      (button.onclick = () => {
        if (button.hasAttribute("data-sample-alerts")) return c.nav("alerts","sample");
        if (button.hasAttribute("data-reset-priority")) {
          c.state.alertSeverity=null;
          return updateList(c,report,true);
        }
        if (button.dataset.incidentOpen != null)
          return navigateAlert(c, shown[Number(button.dataset.incidentOpen)]);
        const [key, idx] = Object.entries(button.dataset)[0];
        const payload = {
          incident: shown[Number(idx)].incident,
          state: { seen: "seen", snooze: "snoozed", wake: "new" }[key],
        };
        if (key === "snooze")
          payload.until = tomorrow.toISOString().slice(0, 10);
        return c.run(async () => {
          await c.call("alerts.mark", payload);
          await c.render();
        });
      }),
  );
}

function deviceControls(c) {
  const box = c.$("#alertDelivery");
  if (!["shared", "live"].includes(c.workspace)) {
    box.textContent = lang(
      c,
      "Practice shop alerts appear inside this practice shop.",
      "Practice shop ke alerts sirf is practice shop mein dikhte hain.",
    );
    return;
  }
  const os = system(c),
    on = enabled(c),
    h = c.html;
  let message;
  if (os.permission === "unavailable")
    message = lang(
      c,
      "Device notifications are unavailable here. Open this counter on HTTPS or localhost in a supported browser. On iPhone, add it to your Home Screen.",
      "Yahan device notifications uplabdh nahin hain. HTTPS ya localhost par kholein. iPhone mein Home Screen par jodein.",
    );
  else if (os.permission === "denied")
    message = lang(
      c,
      "Notifications are blocked. Allow them in your device or browser settings to receive reminders.",
      "Notifications band hain. Device ya browser settings mein permission dein.",
    );
  else if (os.native)
    message = lang(
      c,
      "NextRestock can remind you around 9 am Bengaluru time about unread issues at the last sync, even with the counter closed. Reviewing or snoozing an issue silences its reminder. Product details may appear on the lock screen.",
      "NextRestock aakhri sync ke khule alerts lagbhag 9 baje Bengaluru samay yaad dilata hai, jab counter band ho tab bhi.",
    );
  else
    message = lang(
      c,
      "This browser checks for new alerts while this shop is open. Notifications may show product or supplier details on the lock screen.",
      "Is dukaan ke khule rehte naya alert milta hai. Lock screen par product ya supplier ka naam dikh sakta hai.",
    );
  const error = os.deliveryError || read(deliveryScope(c) + "/deliveryError")
    ? lang(
        c,
        " The device could not display the last notification.",
        " Aakhri notification device par nahin dikhi.",
      )
    : "";
  box.innerHTML = `<h3>${h(lang(c, "Device notifications", "Device notifications"))}</h3><p role="status">${h(message + error)}</p>${os.permission === "unavailable" ? "" : `<button id="alertEnable" type="button">${h(on ? lang(c, "Turn off device notifications", "Device notifications band karein") : native(c)?.apple && os.permission === "denied" ? lang(c,"Settings","Settings") : lang(c, "Enable device notifications", "Device notifications chalu karein"))}</button>`}`;
  const reminder = document.createElement("button");
  reminder.type = "button";
  reminder.id = "calendarReminder";
  reminder.textContent = c.tr("Save a calendar reminder");
  const hint = document.createElement("p");
  hint.textContent = c.tr("Open the calendar file for a stock review tomorrow at 9 am Bengaluru time.");
  box.append(hint, reminder);
  reminder.onclick = () => c.run(async () => {
    const file = await c.call("shop.reviewReminder", {title: c.tr("Stock alerts"), description: c.tr("Review stock")});
    c.saveFile("NextRestock-stock-review.ics", "text/calendar", file);
  });
  const toggle = c.$("#alertEnable");
  if (!toggle) return;
  toggle.onclick = async () => {
    const bridge = native(c);
    if (bridge?.apple && os.permission === "denied") { bridge.settings(); return; }
    if (on) {
      write(deliveryScope(c) + "/enabled", false);
      if (bridge)
        bridge.sync(
          JSON.stringify({ workspace: "live", enabled: false, items: [] }),
        );
    } else {
      write(deliveryScope(c) + "/deliveryError", false);
      if (bridge) {
        bridge.requestPermission();
        return;
      }
      try {
        const result = await Notification.requestPermission();
        write(deliveryScope(c) + "/enabled", result === "granted");
        if (result === "granted" && !c.signal.aborted) {
          const report =
            snapshots.get(deliveryScope(c)) ||
            (await c.call("alerts.overview"));
          await sendBrowser(
            c,
            report.items.filter((item) => item.state === "new"),
          );
        }
      } catch {
        write(deliveryScope(c) + "/deliveryError", true);
      }
    }
    if (!c.signal.aborted) deviceControls(c);
  };
}
function thresholdEditor(c, report) {
  const form = c.$("#alertThreshold"),
    select = c.$("#alertProduct"),
    input = c.$("#alertMinimum"),
    search = c.$("#alertSearch");
  if (!report.products.length) {
    form.innerHTML =
      "<p>" +
      c.html(
        lang(
          c,
          "Add a product to set its shelf threshold.",
          "Shelf ki seema set karne ke liye product jodein.",
        ),
      ) +
      "</p>";
    return;
  }
  let selected;
  function load() {
    selected = report.products.find((p) => p.pid === Number(select.value));
    input.disabled = !selected;
    form.querySelector("button").disabled = !selected;
    input.step = selected?.unit === "kg" ? "0.001" : "1";
    input.value = selected?.threshold ?? "";
    c.$("#thresholdUnit").textContent = selected
      ? stockUnit(c,selected.unit) + " · " + selected.pack_size
      : "";
  }
  function filter() {
    const query = search.value.toLowerCase().trim(),
      current = select.value;
    const rows = report.products.filter((p) =>
      (p.name + " " + p.sku + " " + p.pack_size).toLowerCase().includes(query),
    );
    select.replaceChildren(
      ...rows.map(
        (p) => new Option([displayText(c,p.name),displayText(c,p.pack_size),displayText(c,p.sku,"ltr")].join(" · "), p.pid),
      ),
    );
    if (rows.some((p) => String(p.pid) === current)) select.value = current;
    load();
  }
  select.onchange = load;
  search.oninput = filter;
  filter();
  c.submit("#alertThreshold", async () => {
    if (!selected) return;
    await c.call("alerts.threshold", {
      pid: selected.pid,
      threshold: input.value === "" ? null : Number(input.value),
      expected_threshold: selected.threshold,
    });
    c.notify(lang(c, "Shelf threshold saved.", "Shelf ki seema save hui."));
    await c.render();
  });
}
export async function renderAlerts(c) {
  const report = await c.call("alerts.overview"),
    h = c.html;
  c.alertEpoch = report.revision?.split("/")[0];
  const dateLabel = alertDate(c,report.day,true);
  c.root.innerHTML = `<section class="alert-center"><header class="av-hero"><div class="av-hero-top"><div><time datetime="${h(report.day)}">${h(dateLabel)}</time><h1>${h(lang(c,"Stock alerts","Stock alerts"))}</h1></div><div class="av-hero-tools">
  <button id="alertRefresh" type="button" ${buttonTitle(c,"Refresh alerts","Phir jaanch karein")}>${icon("refresh", 20)}</button>
  <button id="jumpAlertDelivery" type="button" aria-haspopup="dialog" ${buttonTitle(c,"Device notifications","Device notifications")}>${icon("bell", 20)}</button></div></div>
  <p id="alertsSummary" class="av-sr"></p><section id="alertPriorities" aria-label="${h(lang(c,"Alert priorities","Alert priorities"))}"></section></header>
  <div class="av-toolbar"><div class="av-modes" role="group" aria-label="${h(lang(c,"Show alerts","Alerts dekhein"))}">${[["active",lang(c,"Active","Chalu")],["new",lang(c,"Unread","Naye")],["snoozed",lang(c,"Snoozed","Baad mein")]].map(([key,label])=>`<button type="button" data-alert-mode="${key}">${h(label)}</button>`).join("")}</div></div>
  <p id="alertsConnection" role="status"></p>
  <details class="av-thresholds alert-settings" id="thresholdSettings"><summary>${icon("sliders", 16)} ${h(lang(c,"Shelf thresholds","Shelf ki seema"))}</summary><p>${h(lang(c,"Alert when usable shelf stock reaches or falls below your minimum. Leave it blank to use the regular stock and delivery checks.","Jab shelf stock seema par ya neeche aaye to alert milega. Aam stock aur delivery jaanch ke liye khaali rakhein."))}</p>
  <form id="alertThreshold" class="stack"><label>${h(lang(c, "Find a product", "Product khojein"))}<input type="search" id="alertSearch"></label><label>${h(lang(c, "Product", "Product"))}<select id="alertProduct"></select></label>
  <label>${h(lang(c, "Minimum shelf quantity", "Shelf ki nyoonatam ginti"))}<input id="alertMinimum" type="number" min="0" inputmode="decimal" aria-describedby="thresholdUnit"></label><small id="thresholdUnit"></small><button>${h(lang(c, "Save threshold", "Seema save karein"))}</button></form></details>
  <div id="alertList"></div><dialog id="alertSettingsDialog" aria-labelledby="devicePrefsTitle"><div class="av-dialog-top"><h2 id="devicePrefsTitle">${h(lang(c,"Notification settings","Notification settings"))}</h2><button type="button" id="closeAlertDialog">${h(lang(c,"Done","Ho gaya"))}</button></div><section class="card alert-settings" id="alertDelivery"></section></dialog></section>`;
  updateList(c, report, true);
  c.root.querySelectorAll("[data-alert-mode]").forEach(button => {
    button.onclick=()=>{
      c.state.alertFilter=button.dataset.alertMode;
      c.state.alertSeverity=null;
      updateList(c,snapshots.get(deliveryScope(c)) || report,true);
    };
  });
  c.$("#alertRefresh").onclick = () => c.render();
  const preferences = c.$("#alertSettingsDialog");
  c.$("#jumpAlertDelivery").onclick = () => preferences.showModal();
  c.$("#closeAlertDialog").onclick = () => preferences.close();
  preferences.onclick=e=>{ if(e.target===preferences) {
    const rect=preferences.getBoundingClientRect();
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) preferences.close();
  }};
  thresholdEditor(c, report);
  deviceControls(c);
  window.addEventListener(
    "namma-alert-permission",
    () => {
      if (c.signal.aborted || !native(c)) return;
      deviceControls(c);
      if (!native(c).apple) nativeSync(c, snapshots.get(deliveryScope(c)) || report);
    },
    { signal: c.signal },
  );
  return report;
}
