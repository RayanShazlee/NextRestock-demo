// The iPhone and iPad shell serves its bundled counter on this fixed loopback origin.
// In Safari or an installed web app there is no native message handler.
export function appleBridge(view = globalThis.window) {
  if (!view || view.top !== view ||
      view.location?.origin !== "http://127.0.0.1:38471" ||
      view.location.pathname !== "/mobile/index.html" || view.location.search ||
      view.location.username || view.location.password) return null;
  const handler = view.webkit?.messageHandlers?.marketLane;
  return typeof handler?.postMessage === "function" ? handler : null;
}

// Capabilities distinguish installed shell versions that share the same offline origin.
export function appleCapability(name, view = globalThis.window) {
  return appleBridge(view) && view.MarketLaneCapabilities?.[name] === true;
}
