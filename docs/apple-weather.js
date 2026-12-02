import { appleBridge } from "./apple-bridge.js";

// Safari and home-screen web apps keep their browser permission and network path.
export function appleWeatherChannel(view = globalThis.window) {
  if (!appleBridge(view)) return null;
  const channel = view.webkit.messageHandlers.marketLaneWeather;
  return typeof channel?.postMessage === "function" ? channel : null;
}

function send(channel, payload, signal) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const aborted = () => new DOMException("Weather check cancelled.", "AbortError");
    if (signal.aborted) {
      reject(aborted());
      return;
    }
    function cancel() {
      try { Promise.resolve(channel.postMessage({ action: "cancel", id })).catch(() => {}); } catch {}
      reject(aborted());
    }
    signal.addEventListener("abort", cancel, { once: true });
    try {
      Promise.resolve(channel.postMessage({ ...payload, id }))
        .then(resolve, reject)
        .finally(() => signal.removeEventListener("abort", cancel));
    } catch (error) {
      signal.removeEventListener("abort", cancel);
      reject(error);
    }
  });
}

export async function appleLocate(channel, signal) {
  const point = await send(channel, { action: "locate" }, signal);
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon))
    throw new Error("Location unavailable.");
  return point;
}

export async function appleForecast(channel, point, since, signal) {
  const message = { action: "forecast", lat: point.lat.toFixed(1), lon: point.lon.toFixed(1) };
  if (since != null) message.since = String(since);
  const result = await send(channel, message, signal);
  if (!result || typeof result.body !== "string" || result.body.length > 512 * 1024 ||
      !Number.isInteger(result.status) || result.status < 200 || result.status > 599)
    throw new TypeError("Weather service unavailable.");
  return new Response(result.body, { status: result.status, headers: result.headers });
}
