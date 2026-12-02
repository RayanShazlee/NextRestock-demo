/** An online-only snapshot cache. Every use requires confirmation from the server. */
import {
  MAX_SNAPSHOT_BYTES,
  MUTATIONS,
  READS,
  SharedError,
  validTag,
  validateOperationId,
  validateShopId,
} from "./shared-protocol.js";

function checkedBytes(bytes) {
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.length < 100 ||
    String.fromCharCode(...bytes.subarray(0, 16)) !== "SQLite format 3\0"
  )
    throw new SharedError(
      "invalid",
      "The server returned an invalid shop database.",
    );
  if (bytes.length > MAX_SNAPSHOT_BYTES)
    throw new SharedError(
      "limit",
      "This shared shop exceeds the server’s 16 MiB size limit.",
    );
  return bytes;
}
const fail = (code, message) => new SharedError(code, message);
const conflict = () =>
  fail(
    "conflict",
    "Another counter changed this shop. Refresh and review the current records before saving.",
  );
const uncertain = () =>
  fail(
    "uncertain",
    "The server did not confirm this change. Check the pending operation before entering it again.",
  );
const asPending = (state, intent, result = null) => ({
  state,
  action: intent.action,
  operationId: intent.id,
  result,
});
function validHash(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export function createSharedTransport(fetchRemote, command) {
  const cache = new Map();
  function remember(id, snapshot) {
    cache.delete(id);
    cache.set(id, snapshot);
    if (cache.size > 2) cache.delete(cache.keys().next().value);
  }
  async function request(shopId, method, { headers = {}, body } = {}) {
    const control = new AbortController(),
      timer = setTimeout(() => control.abort(), 18000);
    const mutates = method === "PUT" || method === "DELETE";
    try {
      const r = await fetchRemote(
        "/api/shared/v1/shops/" + validateShopId(shopId),
        {
          method,
          headers: { "X-Namma-Shared": "1", "X-Namma-Book-Model": "3", ...headers },
          body,
          signal: control.signal,
          credentials: "same-origin",
          cache: "no-store",
          redirect: "manual",
          mode: "same-origin",
          referrerPolicy: "same-origin",
        },
      );
      if (
        r.type === "opaqueredirect" ||
        [301, 302, 303, 307, 308, 401, 403].includes(r.status)
      )
        throw fail(
          "unauthorized",
          "Sign in with an authorized account to open the shared shop.",
        );
      if (r.status === 409)
        throw fail("invalid", "Update and reopen NextRestock before using this shared book.");
      if (r.status === 413)
        throw fail(
          "limit",
          "This shared shop exceeds the server’s 16 MiB size limit.",
        );
      if (r.status === 422 || r.status === 400 || r.status === 428)
        throw fail(
          "invalid",
          "The shared server rejected the database or its revision.",
        );
      if (!r.ok && ![304, 404, 410, 412].includes(r.status))
        throw mutates
          ? uncertain()
          : fail(
              "offline",
              "The shared server is unavailable. Reconnect and try again.",
            );
      // Materialize the body inside the timeout, including slow or interrupted downloads.
      const rev = r.headers.get("ETag");
      if (method === "GET" && r.status === 200) {
        if (
          r.headers.get("Content-Type")?.split(";")[0] !==
            "application/vnd.sqlite3" ||
          !validTag(rev)
        )
          throw fail(
            "invalid",
            "The shared shop service did not return a versioned SQLite database. Check your sign-in.",
          );
        if (Number(r.headers.get("Content-Length")) > MAX_SNAPSHOT_BYTES)
          throw fail("limit", "The online database is over the size limit.");
        return {
          status: r.status,
          rev,
          bytes: checkedBytes(new Uint8Array(await r.arrayBuffer())),
        };
      }
      if (r.ok && method !== "DELETE" && !validTag(rev))
        throw mutates
          ? uncertain()
          : fail(
              "invalid",
              "The response has no shared shop revision. Check the service and your sign-in.",
            );
      return { status: r.status, rev };
    } catch (e) {
      if (e instanceof SharedError) throw e;
      throw mutates
        ? uncertain()
        : fail(
            "offline",
            "Cannot reach the online shop. Check the connection and try again.",
          );
    } finally {
      clearTimeout(timer);
    }
  }
  async function latest(id) {
    const cached = cache.get(id);
    const s = await request(id, "GET", {
      headers: cached ? { "If-None-Match": cached.rev } : {},
    });
    if (s.status === 304) {
      if (!cached || s.rev !== cached.rev)
        throw fail(
          "invalid",
          "The server confirmed an unexpected shop revision.",
        );
      return cached;
    }
    if (!s.bytes) {
      cache.delete(id);
      return s;
    }
    remember(id, s);
    return s;
  }
  function state(id, s) {
    return {
      shopId: id,
      exists: s.status === 200,
      retired: s.status === 410,
      revision: s.rev || null,
    };
  }
  function requireShop(s) {
    if (s.status === 410)
      throw fail("retired", "This shared shop code has been retired.");
    if (s.status === 404)
      throw fail(
        "missing",
        "This shared shop does not exist. Create it explicitly or check its code.",
      );
  }
  function wrap(result, s, epoch = null) {
    return { result, revision: s.rev || null, epoch };
  }
  async function put(id, s, bytes, newStockAlert = false) {
    const header = s.bytes ? { "If-Match": s.rev } : { "If-None-Match": "*" };
    const response = await request(id, "PUT", {
      headers: {
        ...header,
        "Content-Type": "application/vnd.sqlite3",
        ...(newStockAlert ? { "X-Namma-New-Stock-Alert": "1" } : {}),
      },
      body: checkedBytes(bytes),
    });
    if (response.status === 412) return null;
    requireShop(response);
    const committed = { status: 200, rev: response.rev, bytes };
    remember(id, committed);
    return committed;
  }
  async function lookup(id, s, intent) {
    if (!s.bytes) {
      if (s.status === 410)
        return wrap(
          asPending(
            intent.action === "shared.delete" ? "committed" : "retired",
            intent,
            intent.action === "shared.delete"
              ? { shopId: id, retired: true }
              : null,
          ),
          s,
        );
      return wrap(asPending("unconfirmed", intent), s);
    }
    const found = await command(s.bytes, "receipt", intent.action, {}, intent);
    const actual = found.state === "absent" ? "unconfirmed" : found.state;
    const result =
      actual === "committed" && intent.action === "shared.create"
        ? state(id, s)
        : found.result;
    return wrap(asPending(actual, intent, result), s, found.epoch);
  }
  async function attempt({ shopId: id, action, payload, intent }) {
    validateShopId(id);
    if (action === "shared.status") {
      const s = await request(id, "HEAD");
      if ([404, 410].includes(s.status)) cache.delete(id);
      return wrap(state(id, s), s);
    }
    if (action === "shared.identity") {
      const current = await latest(id);
      requireShop(current);
      const info = await command(current.bytes, "receipt", "", {}, undefined);
      return wrap(null, current, info.epoch);
    }
    const recovery =
      action === "shared.recover" || action === "shared.cancelPending";
    if (recovery && !intent) return { result: { state: "none" } };
    if (!recovery && !READS.has(action) && !MUTATIONS.has(action))
      throw fail("invalid", "Unknown shared shop action.");
    if (intent) {
      validateOperationId(intent.id);
      if (!validHash(intent.digest))
        throw fail("invalid", "Invalid operation fingerprint.");
    }
    if (!intent && !READS.has(action))
      throw fail("invalid", "The shared operation has no retry identifier.");
    let startingEpoch = intent?.epoch;
    for (let tryNo = 0; tryNo < 8; tryNo++) {
      let s;
      try {
        s = await latest(id);
      } catch (error) {
        // A browser can itself replay an idempotent HTTP PUT and see 412 after its first PUT won.
        if (tryNo > 0 && intent) throw uncertain();
        throw error;
      }
      if (recovery) {
        const info = await lookup(id, s, intent);
        if (action === "shared.recover" || info.result.state !== "unconfirmed")
          return info;
        if (!s.bytes)
          throw fail(
            "pending",
            "An unconfirmed shop creation must be checked or retried before it can be resolved.",
          );
        const cancelled = await command(
          s.bytes,
          "cancel",
          intent.action,
          {},
          intent,
        );
        const committed = await put(id, s, cancelled.bytes);
        if (!committed) continue;
        return wrap(asPending("cancelled", intent), committed, cancelled.epoch);
      }
      if (READS.has(action)) {
        requireShop(s);
        const read = await command(s.bytes, "read", action, payload);
        return wrap(read.result, s, read.epoch);
      }
      if (s.status === 410 && action === "shared.delete")
        return wrap({ shopId: id, retired: true }, s);
      if (!s.bytes && action !== "shared.create") requireShop(s);
      if (s.status === 410) requireShop(s);
      if (s.bytes) {
        const old = await lookup(id, s, intent);
        if (old.result.state === "committed")
          return wrap(old.result.result, s, old.epoch);
        if (old.result.state === "cancelled")
          throw fail(
            "cancelled",
            "This shared operation was cancelled. Start a new action.",
          );
        if (action === "shared.create")
          throw fail(
            "conflict",
            "This shop code is already in use. Open the existing shop or choose a different code.",
          );
        if (startingEpoch && old.epoch !== startingEpoch) throw conflict();
        startingEpoch = old.epoch;
      }
      if (intent.revision && intent.revision !== s.rev) throw conflict();
      if (action === "shared.delete") {
        if (payload.confirm !== id || !validTag(intent.revision))
          throw fail(
            "invalid",
            "Confirm the shop code and current revision before retirement.",
          );
        await command(s.bytes, "authorize-delete", action, payload, intent);
        const response = await request(id, "DELETE", {
          headers: { "If-Match": s.rev, "X-Namma-Confirm-Delete": id },
        });
        if (response.status === 412) continue;
        if (response.status !== 204 && response.status !== 410)
          throw fail("conflict", "This shop could not be retired.");
        cache.delete(id);
        return {
          result: { shopId: id, retired: true },
          revision: null,
          epoch: null,
        };
      }
      if (action === "shop.restore" && !validTag(intent.revision))
        throw fail(
          "invalid",
          "Review the current shared revision before restoring a backup.",
        );
      const change = await command(
        s.bytes,
        action === "shared.create" ? "create" : "write",
        action,
        payload,
        intent,
      );
      const committed = await put(id, s, change.bytes, change.new_stock_alert === true);
      if (committed)
        return wrap(
          action === "shared.create" ? state(id, committed) : change.result,
          committed,
          change.epoch,
        );
    }
    throw conflict();
  }
  return async function execute(args) {
    try {
      return await attempt(args);
    } catch (e) {
      if (e.code !== "uncertain" || !args.intent) throw e;
      // A timed-out PUT may have reached the server before unrelated tills committed.
      try {
        const check = await lookup(
          args.shopId,
          await latest(args.shopId),
          args.intent,
        );
        if (check.result.state === "committed")
          return args.action === "shared.cancelPending"
            ? check
            : { ...check, result: check.result.result };
        if (
          check.result.state === "cancelled" &&
          args.action === "shared.cancelPending"
        )
          return check;
      } catch {
        /* Only a verified receipt can turn a lost acknowledgement into a success. */
      }
      throw e;
    }
  };
}
