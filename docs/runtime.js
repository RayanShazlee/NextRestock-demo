/** Promise bridge to the local SQLite worker. A successful mutation has reached IndexedDB. */
let worker;
let nextRequest = 0;
const pending = new Map();

function disconnect(message) {
  for (const waiter of pending.values()) waiter.reject(new Error(message));
  pending.clear();
  if (worker) worker.terminate();
  worker = undefined;
  window.dispatchEvent(new Event("market-lane-local-lock"));
}

function connect() {
  if (!worker) {
    worker = new Worker(new URL("./shop-worker.js", import.meta.url));
    worker.onmessage = ({ data }) => {
      if (data.type === "local-lock") {
        window.dispatchEvent(new Event("market-lane-local-lock"));
        return;
      }
      const waiter = pending.get(data.id);
      if (!waiter) return;
      pending.delete(data.id);
      if (data.ok) waiter.resolve(data);
      else waiter.reject(Object.assign(new Error(data.error),{code:data.code}));
    };
    worker.onerror = () =>
      disconnect(
        "The local shop engine stopped. Reopen the shop and check your latest bill.",
      );
    worker.onmessageerror = () =>
      disconnect(
        "The browser could not read the local shop response. Reopen the shop.",
      );
  }
  return worker;
}

function post(message) {
  return new Promise((resolve, reject) => {
    const endpoint = connect();
    const id = ++nextRequest;
    pending.set(id, { resolve, reject });
    try {
      endpoint.postMessage({ id, ...message });
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
}

// Legacy router calls may select a shop while resolving old links. No selection
// opens a network transport or contains the live staff credential.
export function configureSharedShop(shopId,origin=location.origin){
  if(origin!==location.origin)throw new Error("Use this device’s offline shop.");
  if(shopId!==null && (typeof shopId!=="string" || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(shopId)))throw new Error("Choose a valid shared shop code.");
}
/** Synthetic lessons have no workspace, IndexedDB record or shared-server request. */
export async function predictionPractice(payload = {}) {
  return (await post({action: "practice.prediction", payload})).result;
}
export async function shopCall(workspace,action,payload={}){
  if (action === "practice.prediction") return predictionPractice(payload);
  if (workspace === "shared") throw new Error("Open My shop to use this offline counter.");
  return (await post({workspace,action,payload})).result;
}
window.shopCall = shopCall;

// Real interactions keep a staffed counter active. Automatic refreshes and
// requests for practice data never prolong the live staff session.
let lastActivitySent = 0;
function signalActivity(event) {
  const now = Date.now();
  if (!worker || !event.isTrusted || document.hidden || now - lastActivitySent < 10000) return;
  if (location.hash && !/^#live(?:\/|$)/.test(location.hash)) return;
  lastActivitySent = now;
  worker.postMessage({type:"local-activity"});
}
for (const type of ["pointerdown", "keydown", "wheel"]) {
  window.addEventListener(type, signalActivity, {passive:true,capture:true});
}
window.addEventListener("pagehide", () => worker?.postMessage({type:"local-lock"}));
window.addEventListener("pageshow", event => {
  if (event.persisted) {
    worker?.postMessage({type:"local-lock"});
    window.dispatchEvent(new Event("market-lane-local-lock"));
  }
});

/** Check the existing database key without loading or rewriting the saved SQLite file. */
export function hasStoredWorkspace(workspace) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("namma-market-offline", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("shops");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Shop storage is busy."));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("shops", "readonly");
        const count = tx.objectStore("shops").count(workspace);
        tx.oncomplete = () => {
          db.close();
          resolve(count.result > 0);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}
