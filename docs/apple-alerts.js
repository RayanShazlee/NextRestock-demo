import {appleBridge} from "./apple-bridge.js";

const clients = new WeakMap();

// The WebKit host replies asynchronously. Expose the same small interface as Android,
// without recording a permission grant or opting in on the web side.
export function appleAlerts(view = globalThis.window) {
  const bridge = appleBridge(view);
  if (!bridge || view.MarketLaneCapabilities?.stockAlerts !== true ||
      (view.location.hash && !/^#live(?:\/|$)/.test(view.location.hash))) return null;
  if (clients.has(view)) return clients.get(view);
  let current = {permission: "default", background: false, deliveryError: false};
  let checked = -Infinity;
  const send = (action, fields = {}) => bridge.postMessage({action, ...fields});
  const isLive = () => !view.location.hash || /^#live(?:\/|$)/.test(view.location.hash);
  view.addEventListener("marketlane-apple-alert-status", (event) => {
    if (!isLive()) return;
    const value = event.detail;
    if (!["granted","denied","default","unavailable"].includes(value?.permission)) return;
    const next = {permission: value.permission, background: value.permission === "granted" && value.background === true,
      deliveryError: value.deliveryError === true};
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    current = next;
    view.dispatchEvent(new view.CustomEvent("namma-alert-permission",{detail: next}));
  });
  const client = {
    apple: true,
    status() {
      // Activation also refreshes from Settings in the native shell.
      if (isLive() && Date.now() - checked >= 30_000) {
        checked = Date.now();
        send("stockAlertsStatus");
      }
      return JSON.stringify(current);
    },
    requestPermission() { if (isLive()) send("stockAlertsEnable"); },
    settings() { if (isLive()) send("stockAlertsSettings"); },
    sync(raw) {
      if (!isLive()) return;
      const data = JSON.parse(raw);
      if (data.workspace !== "live") return;
      if (!data.enabled) { send("stockAlertsDisable"); return; }
      if (current.background) send("stockAlertsSync", {workspace:"live", enabled:true, items:data.items, labels:data.labels});
    },
  };
  clients.set(view, client);
  return client;
}

export function stockNoticeChart(item, label, measure) {
  if (!item.name || !item.unit) return null;
  const valid = (value) => Number.isFinite(value) && value >= 0;
  let names = ["Shelf", "Godown"], values = [item.shelf,item.godown];
  if (["order_shortfall","out_of_stock"].includes(item.kind) && valid(item.demand) && item.demand > 0) {
    const stock = [item.shelf,item.godown,item.incoming];
    if (!stock.every(valid)) return null;
    names = [null,"Expected sales"];
    values = [Math.round(stock.reduce((total,n)=>total+n,0)*1000)/1000,item.demand];
  } else if (["low_shelf","empty_shelf","out_of_stock"].includes(item.kind) && valid(item.threshold) && item.threshold > 0) {
    names = ["Shelf","Minimum shelf quantity"];
    values = [item.shelf,item.threshold];
  } else if (!["low_shelf","empty_shelf","out_of_stock","forecast_refill","expiry"].includes(item.kind)) return null;
  if (!values.every(valid)) return null;
  return {name:String(item.name).slice(0,240),labels:names.map((name)=>name ? label(name) : label("In stock")+" + "+label("Due in time")),values,measures:values.map((n)=>measure(n,item.unit))};
}
