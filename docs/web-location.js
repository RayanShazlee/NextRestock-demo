// Coordinates are reduced to the public forecast grid before leaving the callback.
import { appleBridge } from "./apple-bridge.js";

export function isWebCounter(view = globalThis.window) {
  return Boolean(view && !view.NammaFiles && !appleBridge(view) &&
    view.location?.origin !== "https://appassets.androidplatform.net");
}

function locationError(code) {
  return Object.assign(new Error("Location " + code), {code});
}

function cancelError() {
  return new DOMException("Location request cancelled.", "AbortError");
}

function gridCoordinate(value, limit) {
  if (!Number.isFinite(value) || Math.abs(value) > limit) throw locationError("unavailable");
  return Math.round(value * 10) / 10 || 0;
}

function readGrid(view, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelError());
    let finished = false;
    function settle(callback, result) {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      signal?.removeEventListener("abort", cancel);
      callback(result);
    }
    const cancel = () => settle(reject, cancelError());
    // Include time spent waiting for a system prompt in this outer deadline.
    const deadline = setTimeout(() => settle(reject, locationError("timeout")), 20000);
    signal?.addEventListener("abort", cancel, {once:true});
    try {
      if (!view?.isSecureContext) throw locationError("insecure");
      if (!isWebCounter(view) || !view.navigator?.geolocation) throw locationError("unsupported");
      view.navigator.geolocation.getCurrentPosition(({coords}) => {
        if (finished) return;
        try {
          const latitude = gridCoordinate(coords.latitude, 90);
          const longitude = gridCoordinate(coords.longitude, 180);
          settle(resolve, {latitude, longitude, canName: Number.isFinite(coords.accuracy) &&
            coords.accuracy >= 0 && coords.accuracy <= 25000});
        } catch {
          settle(reject, locationError("unavailable"));
        }
      }, error => {
        const code = error?.code === 1 ? "denied" : error?.code === 3 ? "timeout" : "unavailable";
        settle(reject, locationError(code));
      }, {enableHighAccuracy:false, maximumAge:60000, timeout:12000});
    } catch (error) {
      settle(reject, error?.name === "SecurityError" ? locationError("denied") : error);
    }
  });
}

// Look up the bundled display name locally. A distant shop keeps its grid label.
function nearestCity(latitude, longitude, places) {
  const radians = Math.PI / 180;
  let nearest = null;
  let closestKm = 35;
  for (const {name, lat, lon} of places) {
    if (typeof name !== "string" || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const latTerm = Math.sin((lat - latitude) * radians / 2);
    const lonTerm = Math.sin((lon - longitude) * radians / 2);
    const h = latTerm * latTerm + Math.cos(latitude * radians) * Math.cos(lat * radians) * lonTerm * lonTerm;
    const distanceKm = 12742 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
    if (distanceKm < closestKm) {
      nearest = name;
      closestKm = distanceKm;
    }
  }
  return nearest;
}

export async function readBrowserArea({signal, view = globalThis.window} = {}) {
  const {latitude, longitude, canName} = await readGrid(view, signal);
  let place = null;
  if (canName && !signal?.aborted) {
    const lookup = new AbortController();
    const stop = () => lookup.abort();
    signal?.addEventListener("abort", stop, {once:true});
    const deadline = setTimeout(stop, 2500);
    try {
      const response = await view.fetch(new URL("./weather-places.json", import.meta.url), {
        mode:"same-origin", credentials:"omit", signal:lookup.signal
      });
      if (response.ok) place = nearestCity(latitude, longitude, await response.json());
    } catch {
      // The local name is optional, including when the offline install is incomplete.
    } finally {
      clearTimeout(deadline);
      signal?.removeEventListener("abort", stop);
    }
  }
  if (signal?.aborted) throw cancelError();
  return {latitude, longitude, place};
}
