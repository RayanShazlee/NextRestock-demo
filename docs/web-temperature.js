/** A user-initiated browser lookup. The provider response represents an outdoor model estimate. */
import { appleBridge } from "./apple-bridge.js";

const endpoint = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
const minute = 60_000;
const maxBytes = 2_000_000;
const threeHours = 180 * minute;
let retryAt = 0, generation = 0;
const grids = new Map();
const active = new Map();
let salt;

// After Clear, keep only opaque cooldown keys until the provider interval ends.
// A per-page salt prevents sharing keys or recognising them across sessions.
async function gridKey(lat, lon) {
  if (!globalThis.crypto?.subtle) return lat + "," + lon;
  salt ??= crypto.getRandomValues(new Uint8Array(16)).join(".");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + "/" + lat + "/" + lon));
  return Array.from(new Uint8Array(digest), n=>n.toString(16).padStart(2,"0")).join("");
}

export function clearOutdoorTemperature() {
  generation++;
  for (const controller of active.values()) controller.abort();
  for (const [id, row] of grids) {
    if (row.next <= Date.now()) grids.delete(id);
    else if (!globalThis.crypto?.subtle) {
      // In a legacy insecure context, delete the literal grid key immediately.
      retryAt = Math.max(retryAt, row.next);
      grids.delete(id);
    } else row.model = null;
  }
}

function failure(code, message) {
  return Object.assign(new Error(message), {code});
}

function coarse(value, limit) {
  if (!Number.isFinite(value) || Math.abs(value) > limit) {
    throw failure("area", "Choose a valid approximate area.");
  }
  // Round symmetrically; use exactly one decimal in the request.
  const rounded = Math.sign(value) * Math.round(Math.abs(value) * 10) / 10;
  return rounded.toFixed(1);
}

function instant(value) {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,19) === value.slice(0,19) ? time : NaN;
}

async function readForecast(response) {
  if (!response.body || Number(response.headers.get("Content-Length")) > maxBytes) {
    throw failure("invalid", "The provider returned an unreadable forecast.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", {fatal:true});
  let length = 0, text = "";
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw failure("invalid", "The provider returned an oversized forecast.");
      }
      text += decoder.decode(value, {stream:true});
    }
    return JSON.parse(text + decoder.decode()).properties;
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw failure("invalid", "The provider returned an unreadable forecast.");
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function modelFrom(properties, now) {
  const issued = instant(properties?.meta?.updated_at);
  if (!Number.isFinite(issued) || properties.meta.units?.air_temperature !== "celsius" ||
      !Array.isArray(properties.timeseries)) {
    throw failure("invalid", "The provider returned an unreadable forecast.");
  }
  if (issued > now + 10 * minute || now - issued > 12 * 60 * minute) {
    throw failure("stale", "The provider has no current outdoor estimate for this area.");
  }

  const hours = [];
  for (const point of properties.timeseries) {
    const time = instant(point?.time);
    const temp = point?.data?.instant?.details?.air_temperature;
    if (Number.isFinite(time) && Number.isFinite(temp) && temp >= -90 && temp <= 60) {
      hours.push({temperature:temp, observedAt:time});
    }
  }
  if (!hours.length) throw failure("invalid", "The provider returned no valid temperatures.");
  return {issued, hours:hours.filter(p => p.observedAt >= now - 90*minute && p.observedAt <= issued + 12*60*minute)};
}

function currentHour(model, now) {
  let result = null;
  if (model && model.issued <= now + 10*minute && now - model.issued <= 12*60*minute) {
    for (const hour of model.hours) {
      if (hour.observedAt <= now && now - hour.observedAt <= 90*minute &&
          (!result || hour.observedAt > result.observedAt)) result = hour;
    }
  }
  if (!result) throw failure("stale", "The provider has no current outdoor estimate for this area.");
  return {...result};
}

function nextCheck(headers, now) {
  const expires = Date.parse(headers.get("Expires") || "");
  const maxAge = headers.get("Cache-Control")?.match(/(?:^|,)\s*max-age=(\d+)/i);
  return Math.max(now + threeHours, Number.isFinite(expires) ? expires : 0,
    maxAge && Number.isSafeInteger(Number(maxAge[1])) ? now + Number(maxAge[1])*1000 : 0);
}

function rateLimit(value, now) {
  const wait = value && /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value || "") - now;
  retryAt = now + (Number.isFinite(wait) && wait > 0 ? wait : minute);
  return Object.assign(failure("rate_limited", "The weather provider is busy. Try again later."), {retryAt});
}

export async function fetchOutdoorTemperature(area, {signal} = {}) {
  if (globalThis.window?.NammaFiles || appleBridge()) throw failure("unsupported", "Live weather is available in the browser counter.");
  if (signal?.aborted) throw new DOMException("Weather lookup cancelled.", "AbortError");
  const started = generation;
  const latitude = coarse(area?.latitude, 90);
  const longitude = coarse(area?.longitude, 180);
  if (globalThis.navigator?.onLine === false) throw failure("offline", "The counter is offline.");
  if (Date.now() < retryAt) {
    throw Object.assign(failure("rate_limited", "The weather provider is busy. Try again later."), {retryAt});
  }

  const id = await gridKey(latitude, longitude);
  if (signal?.aborted || generation !== started) throw new DOMException("Weather lookup cancelled.", "AbortError");
  const now = Date.now();
  for (const [key, record] of grids) if (record.next <= now) grids.delete(key);
  const cached = grids.get(id);
  if (cached?.model) return currentHour(cached.model, now);
  if (cached || active.has(id)) {
    throw Object.assign(failure("rate_limited", "This area was recently checked. Try again later."),
      {retryAt:cached?.next ?? now + 10_000});
  }

  const controller = new AbortController();
  active.set(id, controller);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, {once:true});
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 10_000);
  try {
    // A simple CORS GET supplies the website Origin. Keep the URL and response out
    // of the HTTP disk cache; the page honours provider expiry in memory.
    const response = await fetch(endpoint + "?lat=" + latitude + "&lon=" + longitude, {
      mode:"cors", credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
      cache:"no-store", signal:controller.signal,
    });
    if (response.status === 429) throw rateLimit(response.headers.get("Retry-After"), Date.now());
    if (!response.ok) throw failure("provider", "The weather provider could not supply a forecast.");
    if (generation !== started) throw new DOMException("Weather lookup cancelled.", "AbortError");
    const row = {next:nextCheck(response.headers, Date.now()), model:null};
    grids.set(id,row);
    const properties = await readForecast(response);
    if (controller.signal.aborted || generation !== started) throw new DOMException("Weather lookup cancelled.", "AbortError");
    const fetched = Date.now();
    row.model = modelFrom(properties, fetched);
    return currentHour(row.model, fetched);
  } catch (error) {
    if (signal?.aborted || generation !== started) throw new DOMException("Weather lookup cancelled.", "AbortError");
    if (timedOut) throw failure("timeout", "The weather lookup timed out.");
    if (error?.code) throw error;
    throw failure("network", "Could not reach the weather provider.");
  } finally {
    active.delete(id);
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
