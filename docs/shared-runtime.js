/** Browser journal of pending online acknowledgements. No shop snapshots or request payloads enter it. */
import {
  GUARDED,
  MUTATIONS,
  READS,
  SharedError,
  intentDigest,
  validateOperationId,
  validateShopId,
  validTag,
} from "./shared-protocol.js";

let opening;
function database() {
  if (!opening)
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open("namma-market-shared-requests", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("pending");
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(new Error("Close other shop tabs and reopen the counter."));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
    }).catch((err) => {
      opening = null;
      throw err;
    });
  return opening;
}
async function journal(shopId, change) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pending", change ? "readwrite" : "readonly");
    const store = tx.objectStore("pending");
    const request = store.get(shopId);
    let row, error;
    request.onsuccess = () => {
      row = request.result || null;
      if (!change) return;
      try {
        const next = change(row);
        if (next === undefined) return;
        if (next === null) store.delete(shopId);
        else store.put(next, shopId);
        row = next;
      } catch (e) {
        error = e;
        tx.abort();
      }
    };
    tx.onabort = () => reject(error || tx.error);
    tx.oncomplete = () => resolve(row);
  });
}
const observed = new Map();
const recovery = new Set(["shared.recover", "shared.cancelPending"]);
const queues = new Map();
function sequential(shopId, fn) {
  if (navigator.locks)
    return navigator.locks.request("namma-market/shared/" + shopId, fn);
  const before = queues.get(shopId) || Promise.resolve(),
    next = before.then(fn, fn);
  queues.set(shopId, next);
  return next.finally(() => {
    if (queues.get(shopId) === next) queues.delete(shopId);
  });
}
function publicIntent(r) {
  return r ? { action: r.action, operationId: r.id } : null;
}
export async function onlineCall(post, shopId, action, payload, options) {
  validateShopId(shopId);
  if (!window.isSecureContext)
    throw new SharedError(
      "invalid",
      "Use HTTPS or localhost to open the shared counter.",
    );
  async function send(intent = null) {
    const reply = await post({
      workspace: "shared",
      shopId,
      action,
      payload,
      intent,
    });
    const last = observed.get(shopId) || {};
    if (
      reply.result?.retired ||
      (action === "shared.status" && !reply.result?.exists)
    ) {
      observed.delete(shopId);
    } else if (action !== "shared.status" && !recovery.has(action)) {
      // A status ping does not refresh a count or edit form already on screen.
      if (reply.revision !== undefined) last.revision = reply.revision;
      if (reply.epoch) last.epoch = reply.epoch;
      observed.set(shopId, last);
    }
    return reply.result;
  }
  if (action === "shared.status") {
    const result = await send();
    return { ...result, pending: publicIntent(await journal(shopId)) };
  }
  if (READS.has(action)) return send();
  if (!MUTATIONS.has(action) && !recovery.has(action))
    throw new SharedError("invalid", "Choose a valid shared action.");
  return sequential(shopId, async () => {
    if (recovery.has(action)) {
      const before = await journal(shopId);
      if (!before) return { state: "none" };
      const result = await send(before);
      if (["committed", "cancelled", "retired"].includes(result.state))
        await journal(shopId, (r) => (r?.id === before.id ? null : undefined));
      return result;
    }
    const digest = await intentDigest(action, payload);
    const op = validateOperationId(options.operationId || crypto.randomUUID());
    let known = observed.get(shopId);
    // Bind even a newly opened tab's first mutation to the current generation before journalling it.
    if (
      action !== "shared.create" &&
      !known?.epoch &&
      !(await journal(shopId))
    ) {
      const { epoch, revision } = await post({
        workspace: "shared",
        shopId,
        action: "shared.identity",
        payload: {},
      });
      known = { epoch, revision };
      observed.set(shopId, known);
    }
    const revision =
      options.expectedRevision ||
      payload.expectedRevision ||
      (action === "shared.delete" ? payload.revision : null) ||
      (GUARDED.has(action) && action !== "shop.restore"
        ? known?.revision
        : null) ||
      null;
    if (revision !== null && !validTag(revision))
      throw new SharedError("invalid", "Review the shared shop revision.");
    if ((action === "shared.delete" || action === "shop.restore") && !revision)
      throw new SharedError(
        "invalid",
        "Refresh the current shared revision before replacing records.",
      );
    let resumed = false;
    const intent = await journal(shopId, (r) => {
      if (r) {
        if (
          r.action !== action ||
          r.digest !== digest ||
          (options.operationId && r.id !== op)
        )
          throw new SharedError(
            "pending",
            "This shop has an unconfirmed change on this browser. Check the pending operation before starting another.",
          );
        resumed = true;
        return undefined;
      }
      return { id: op, digest, action, revision, epoch: known?.epoch || null };
    });
    try {
      const result = await send(intent);
      await journal(shopId, (r) => (r?.id === intent.id ? null : undefined));
      return result;
    } catch (e) {
      // A later network or domain error cannot establish whether a prior ambiguous PUT won.
      if (
        !resumed &&
        e.code &&
        e.code !== "uncertain" &&
        e.code !== "pending"
      ) {
        await journal(shopId, (r) => (r?.id === intent.id ? null : undefined));
      }
      throw e;
    }
  });
}
