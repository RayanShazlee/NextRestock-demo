/* Local CPython, a temporary SQLite file, and durable revision-checked storage. */
const root = new URL("./", self.location.href);
const vendor = new URL("vendor/", root);
const sqliteFile = "/namma-session.sqlite3";
const workspaces = new Set(["live", "sample", "example", "showcase"]);
let runtimePromise;
let storagePromise;
const idleMillis = 15 * 60 * 1000;
const signInActions = new Set(["auth.login", "auth.setup", "auth.recover"]);
let sessionToken = "";
let lastGesture = 0;
let lastTouch = 0;
let idleTimer;

function lockLocal(notify = true) {
  const wasSignedIn = Boolean(sessionToken);
  sessionToken = "";
  clearTimeout(idleTimer);
  if (wasSignedIn && notify) self.postMessage({type:"local-lock"});
}
function scheduleLock() {
  clearTimeout(idleTimer);
  if (sessionToken) idleTimer = setTimeout(() => lockLocal(), idleMillis);
}
function checkIdle() {
  if (sessionToken && (Date.now() < lastGesture || Date.now() - lastGesture >= idleMillis)) lockLocal();
}
function setSession(token) {
  sessionToken = token;
  lastGesture = lastTouch = Date.now();
  scheduleLock();
}

// Keep runtime/package loading on this installation, including failed-package retries.
const originalFetch = self.fetch.bind(self);
self.fetch = (resource, options) => {
  const url = new URL(resource instanceof Request ? resource.url : resource, root);
  if (url.protocol !== root.protocol || url.host !== root.host || !url.pathname.startsWith(root.pathname)) {
    return Promise.reject(new Error("The requested runtime file is outside this installation."));
  }
  return originalFetch(resource, options);
};

async function boot() {
  importScripts(new URL("pyodide.js", vendor).href);
  const python = await loadPyodide({ indexURL: vendor.href });
  await python.loadPackage(["sqlite3", "hashlib", "tzdata"]);
  const archive = await fetch(new URL("engine.zip", root));
  if (!archive.ok) throw new Error("The installed shop engine could not be opened.");
  python.unpackArchive(await archive.arrayBuffer(), "zip", { extractDir: "/home/pyodide" });
  python.runPython(`
import json
import sqlite3
from contextlib import closing
from market import mobile_api, local_accounts, local_roles

def _shop_request(workspace, action, payload_json, token):
    with closing(sqlite3.connect("/namma-session.sqlite3", isolation_level=None)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        mobile_api.initialize(db, workspace)
        payload = json.loads(payload_json)
        if workspace == "live":
            local_accounts.initialize(db)
        try:
            if workspace == "live" and action.startswith("auth."):
                value = local_accounts.dispatch(db, action, payload, token or None)
            elif workspace == "live":
                value = local_roles.execute(db, token or None, action, payload)
            elif action.startswith("auth."):
                raise ValueError("Sign in to My shop to manage staff.")
            else:
                value = mobile_api.call(db, action, payload)
            answer = {"value": value}
        except (local_accounts.SignInRequired, local_accounts.AccessDenied, local_accounts.AuthError) as exc:
            # Only the auth subsystem can commit a rejected request (its login
            # throttle counters). Failed shop mutations are never persisted.
            code = "locked" if isinstance(exc,local_accounts.SignInRequired) else "forbidden" if isinstance(exc,local_accounts.AccessDenied) else "auth"
            answer = {"error":str(exc), "code":code}
        if db.in_transaction:
            raise RuntimeError("The shop action left a transaction open.")
        return json.dumps(answer, allow_nan=False)

def _prediction_practice(payload_json):
    return json.dumps(mobile_api.call(None, "practice.prediction", json.loads(payload_json)), allow_nan=False)
`);
  return { python, call: python.globals.get("_shop_request"), practice: python.globals.get("_prediction_practice") };
}

function engine() {
  if (!runtimePromise) {
    runtimePromise = boot().catch((error) => {
      runtimePromise = undefined;
      throw error;
    });
  }
  return runtimePromise;
}

function storage() {
  if (storagePromise) return storagePromise;
  storagePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open("namma-market-offline", 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore("shops");
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Close other NextRestock tabs, then reopen this shop."));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      if (blocked) {
        database.close();
        return;
      }
      database.onclose = () => { storagePromise = undefined; };
      database.onversionchange = () => {
        database.close();
        storagePromise = undefined;
      };
      resolve(database);
    };
  }).catch((error) => {
    storagePromise = undefined;
    throw error;
  });
  return storagePromise;
}

function readShop(database, workspace) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("shops", "readonly");
    const request = tx.objectStore("shops").get(workspace);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || new Error("The saved shop could not be read."));
  });
}

function commitShop(database, workspace, revision, bytes) {
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = database.transaction("shops", "readwrite", { durability: "strict" });
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      tx = database.transaction("shops", "readwrite");
    }
    const store = tx.objectStore("shops");
    const request = store.get(workspace);
    let conflict = false;
    request.onsuccess = () => {
      if ((request.result?.revision || 0) !== revision) {
        conflict = true;
        tx.abort();
        return;
      }
      store.put({ revision: revision + 1, bytes }, workspace);
    };
    tx.oncomplete = () => resolve(true);
    tx.onabort = () => {
      if (conflict) resolve(false);
      else reject(tx.error || new Error("The browser could not save this shop."));
    };
  });
}

function sameBytes(before, after) {
  if (!before || before.byteLength !== after.byteLength) return false;
  for (let index = 0; index < before.length; index++) {
    if (before[index] !== after[index]) return false;
  }
  return true;
}

function removeSession(fs) {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const path = sqliteFile + suffix;
    if (fs.analyzePath(path).exists) fs.unlink(path);
  }
}
function publicReply(workspace, action, reply) {
  if (Object.hasOwn(reply, "error")) {
    if (reply.code === "locked" && workspace === "live") lockLocal();
    throw Object.assign(new Error(reply.error), {code:reply.code});
  }
  const result = reply.value;
  if (workspace === "live" && action.startsWith("auth.")) {
    if (signInActions.has(action)) {
      const {token, ...publicData} = result;
      if (typeof token !== "string" || !token) throw new Error("Sign in again.");
      setSession(token);
      return publicData;
    }
    if (action === "auth.changePassword") lockLocal(false);
    if (action === "auth.status" && !result.user) lockLocal();
  }
  return result;
}
async function execute({ workspace, action, payload }) {
  if (workspace === "shared") throw new Error("Open My shop to use this offline counter.");
  if (!workspaces.has(workspace)) throw new Error("Choose a valid shop workspace.");
  if (typeof action !== "string" || !action) throw new Error("Choose a shop action.");
  if (action.startsWith("example.") && workspace !== "example") throw new Error("Open the shampoo example first.");
  checkIdle();
  // Even an unsuccessful attempt to change staff must leave the old principal
  // unusable. Logout locks this tab immediately if a durable write fails.
  const switching = workspace === "live" && (action === "auth.logout" || signInActions.has(action));
  const previousToken = switching ? sessionToken : "";
  if (switching) lockLocal(false);
  // Old sample books can contain a catalogue (including buying prices) copied
  // by the shop owner. A locked or manager session uses standalone practice.
  let storageKey = workspace;
  let sampleOwnerToken = "";
  if (workspace === "sample") {
    const status = sessionToken ? await execute({workspace:"live", action:"auth.status", payload:{}}) : null;
    if (status?.user?.role === "owner" && sessionToken) sampleOwnerToken = sessionToken;
    else {
      storageKey = "public-practice-v1";
      if (action === "shop.preparePractice" && payload?.products?.length)
        throw Object.assign(new Error("Sign in as the shop owner to copy products into practice."), {code:"forbidden"});
    }
  }
  const [runtime, database] = await Promise.all([engine(), storage()]);
  const fs = runtime.python.FS;
  const payloadJson = JSON.stringify(payload);
  const perform = async () => {
    // CAS also protects browsers without Web Locks and separate tabs launching together.
    for (let attempt = 0; attempt < 8; attempt++) {
      const snapshot = await readShop(database, storageKey);
      const previous = snapshot?.bytes;
      if (snapshot && (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 1 ||
          !(previous instanceof Uint8Array) || previous.length < 100 ||
          String.fromCharCode(...previous.subarray(0, 16)) !== "SQLite format 3\0")) {
        throw new Error("The saved shop database could not be read. Its existing copy was preserved.");
      }
      let reply;
      let after;
      try {
        if (previous) fs.writeFile(sqliteFile, previous);
        checkIdle();
        if (sampleOwnerToken && sampleOwnerToken !== sessionToken)
          throw Object.assign(new Error("Sign in again to reopen the owner’s sample shop."), {code:"locked"});
        const credential = workspace === "live" ? (switching ? previousToken : sessionToken) : "";
        reply = JSON.parse(runtime.call(workspace, action, payloadJson, credential));
        if (Object.hasOwn(reply, "error") && !action.startsWith("auth.")) return publicReply(workspace, action, reply);
        after = fs.readFile(sqliteFile);
      } finally {
        removeSession(fs);
      }
      // A newly issued credential enters memory only after its DB transaction
      // wins CAS. Losing attempts (including failed-login throttles) re-evaluate.
      if (sameBytes(previous, after) || await commitShop(database, storageKey, snapshot?.revision || 0, after)) {
        return publicReply(workspace, action, reply);
      }
    }
    throw new Error("Another tab is updating this shop. Try the action again.");
  };
  if (self.navigator.locks) return self.navigator.locks.request("namma-market/" + storageKey, perform);
  return perform();
}

function messageFor(error) {
  if (error.name === "QuotaExceededError") return "Device storage is full. Free some space and try saving again.";
  if (error.name === "PythonError") {
    const lines = error.message.trim().split("\n");
    return lines[lines.length - 1].replace(/^[\w.]+(?:Error|Exception):\s*/, "");
  }
  return error.message || "The device could not complete this shop action.";
}

// A single worker owns one interpreter and temporary database file.
let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      if (data.type === "local-activity") {
        checkIdle();
        if (!sessionToken) return;
        lastGesture = Date.now();
        scheduleLock();
        if (lastGesture - lastTouch >= 60000) {
          lastTouch = lastGesture;
          await execute({workspace:"live",action:"auth.touch",payload:{}});
        }
        return;
      }
      if (data.type === "local-lock") { lockLocal(); return; }
      if (data.action === "practice.prediction") {
        const runtime = await engine();
        const result = JSON.parse(runtime.practice(JSON.stringify(data.payload)));
        self.postMessage({id: data.id, ok: true, result});
      } else {
        self.postMessage({ id: data.id, ok: true, result: await execute(data) });
      }
    } catch (error) {
      self.postMessage({ id: data.id, ok: false, error: messageFor(error), code:error.code || "invalid" });
    }
  });
};
