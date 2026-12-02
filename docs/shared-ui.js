import { appleBridge } from "./apple-bridge.js";
import { words as translatedWords } from "./operations-i18n.js";

// Owner-selected remote workspaces. Local shops continue to use their own IndexedDB records.
const shopPattern = /^[a-z0-9][a-z0-9-]{2,63}$/;
let confirmedHost = false;

const messages = {
  title: ["Shared online shop", "Online saajha dukaan"],
  intro: [
    "One stock book for your authorised counters.",
    "Aapke adhikrit counters ke liye ek hi stock bahi.",
  ],
  externalTitle: [
    "Open a shared HTTPS counter",
    "HTTPS par saajha counter kholein",
  ],
  externalHelp: [
    "Have an address from the owner? Open it in your browser and sign in there.",
    "Maalik ka diya hua pata browser mein kholein aur wahaan sign in karein.",
  ],
  externalAddress: ["Owner’s counter address", "Maalik ke counter ka pata"],
  browser: ["Open in browser", "Browser mein kholein"],
  choose: ["Choose a shop", "Dukaan chunein"],
  host: [
    "Shared stock, bills, cash and orders are stored on {host}.",
    "Saajha stock, bill, nakad aur order {host} par save hote hain.",
  ],
  ownerAccess: [
    "Sign in with the owner account on each of your devices.",
    "Har device par maalik ke account se sign in karein.",
  ],
  teamAccess: [
    "People authorised to use this deployment can read and change its named shops.",
    "Is seva ke adhikrit log yahaan naam se bani dukaanon ke record dekh aur badal sakte hain.",
  ],
  separate: [
    "Opening a shop keeps your on-device records separate.",
    "Is dukaan ko kholne par device ke record alag rehte hain.",
  ],
  retired: [
    "This shop has been deleted. Its name is retired. Choose a different name to create a new shop.",
    "Yeh dukaan mita di gayi hai. Iska naam dobara istemaal nahin ho sakta. Nayi dukaan ke liye doosra naam chunein.",
  ],
  noShop: [
    "There is no shop named {shop} on this server.",
    "Is server par {shop} naam ki koi dukaan nahin hai.",
  ],
  createHelp: [
    "Create it to start with empty stock and cash. You can then enter products or choose a backup in Settings.",
    "Nayi dukaan khaali stock aur shoonya nakad se shuru hogi. Phir product darj karein ya Settings mein backup chunein.",
  ],
  create: ["Create empty shared shop", "Khaali saajha dukaan banaayein"],
  retry: ["Try the connection again", "Dobara connect karein"],
  shopName: ["Shop name", "Dukaan ka naam"],
  example: ["e.g. {example}", "Jaise {example}"],
  nameRules: [
    "Use 3–64 characters from a–z, 0–9 and hyphens. Start with a letter or digit. Use the same name on each counter.",
    "3–64 akshar likhein. Chhote a–z, 0–9 aur hyphen chalega. Shuruaat akshar ya ank se karein. Har counter par yahi naam istemaal karein.",
  ],
  open: ["Open named shop", "Naam se dukaan kholein"],
  localTitle: ["Your on-device counter", "Is device ka counter"],
  localHelp: [
    "Use the address supplied by your shop owner to open the online stock book. Your on-device stock stays in this installation.",
    "Online stock bahi kholne ke liye maalik ka diya pata istemaal karein. Device ka stock isi installation mein rahega.",
  ],
  connect: ["Connect another counter", "Doosra counter jodein"],
  connectHelp: [
    "Sign in to this deployment on the other device, then open this shop link.",
    "Doosre device par is seva mein sign in karein, phir dukaan ka yeh link kholein.",
  ],
  link: ["Shared counter link", "Saajha counter ka link"],
  copy: ["Copy shop link", "Dukaan ka link copy karein"],
  chooseAnother: ["Choose another shared shop", "Doosri saajha dukaan chunein"],
  delete: ["Delete shared shop", "Saajha dukaan mitaayein"],
  deleteHelp: [
    "This permanently removes the active stock book {shop} from this server for every counter and retires its name. Export a backup first if you need these records.",
    "Isse {shop} ki stock bahi is server se sabhi counters ke liye hamesha ke liye mit jaayegi. Yeh naam dobara nahin milega. Record chahiye to pehle backup nikaal lein.",
  ],
  typeName: [
    "Type the shop name to delete it",
    "Mitaane ke liye dukaan ka naam likhein",
  ],
  copied: ["Shop link copied.", "Dukaan ka link copy ho gaya."],
  manualCopy: [
    "The shop link is selected. Copy it with your device’s Copy command.",
    "Dukaan ka link chuna gaya hai. Device ke Copy vikalp se ise copy karein.",
  ],
  confirmName: [
    "Type the exact shop name to confirm deletion.",
    "Mitaane ki pushti ke liye dukaan ka bilkul sahi naam likhein.",
  ],
  invalidName: [
    "Enter a valid lowercase shop name.",
    "Dukaan ka naam chhote a–z aksharon mein sahi tarah likhein.",
  ],
  bill: ["customer bill", "grahak ka bill"],
  returned: ["customer return", "grahak ki waapsi"],
  count: ["stock count", "stock ki ginti"],
  transfer: ["stock transfer", "stock ka transfer"],
  newProduct: ["new product", "naya product"],
  waste: ["waste entry", "nuksaan ki entry"],
  receipt: ["delivery receipt", "maal ki praapti"],
  restore: ["backup restore", "backup bahaali"],
  creation: ["shop creation", "dukaan banaana"],
  deletion: ["shop deletion", "dukaan mitaana"],
  change: ["shop change", "dukaan mein badlaav"],
  recoveryLabel: [
    "Check an interrupted shared save",
    "Ruki hui saajha entry jaanchein",
  ],
  recoveryTitle: ["Check an interrupted save", "Ruki hui entry jaanchein"],
  pendingAction: [
    "The result of a {action} for {shop} needs checking.",
    "{shop} mein “{action}” save hua ya nahin, jaanchein.",
  ],
  pendingHelp: [
    "This browser remembers the operation. Check before entering the same sale or delivery again.",
    "Is browser mein is koshish ka record hai. Wahi bikri ya delivery phir darj karne se pehle jaanchein.",
  ],
  check: ["Check save status", "Save ki sthiti jaanchein"],
  cancel: ["Cancel unconfirmed change", "Bina pushti wala badlaav radd karein"],
  unconfirmed: [
    "The server has no confirmation yet. Retry the original submission with the same values, or cancel this attempt before making a new entry.",
    "Server par abhi pushti nahin hai. Pehli entry unhi maanon ke saath phir bhejein, ya nayi entry se pehle yeh koshish radd karein.",
  ],
  committed: [
    "Saved on the server. Check the saved record before entering another.",
    "Server par save ho gaya. Doosri entry se pehle save hua record jaanchein.",
  ],
  cancelled: [
    "The unconfirmed change was cancelled. Check the latest records before entering it again.",
    "Bina pushti wala badlaav radd hua. Ise dobara darj karne se pehle taaza record jaanchein.",
  ],
  deletedSave: [
    "The shared shop was deleted. The outcome of the earlier change can no longer be checked.",
    "Saajha dukaan mit gayi hai. Ab pehle ke badlaav ka nateeja jaanchna mumkin nahin hai.",
  ],
  noPending: [
    "There is no pending change for this browser. Check the latest saved records before making another entry.",
    "Is browser mein koi baaki badlaav nahin hai. Nayi entry se pehle taaza save hue record jaanchein.",
  ],
  errAddress: [
    "Enter the owner’s HTTPS counter address without a username or password in the URL.",
    "Maalik ke counter ka HTTPS pata daalein. URL mein username ya password na likhein.",
  ],
  errAccess: [
    "Sign in to this deployment with an authorised account, then reopen the shop link.",
    "Adhikrit account se is seva mein sign in karein, phir dukaan ka link kholein.",
  ],
  errService: [
    "This address does not provide the shared shop service. Use the owner’s HTTPS counter address or ask the server operator to enable it.",
    "Is pate par saajha dukaan ki seva nahin hai. Maalik ka diya HTTPS pata istemaal karein ya server chalaane waale se seva chaalu karvaayein.",
  ],
  errVersion: [
    "This server has an incompatible shared shop service. Check the counter address.",
    "Is server par saajha seva ka version mel nahin khaata. Counter ka pata jaanchein.",
  ],
  errDescription: [
    "The server returned an unreadable service description. Check its address.",
    "Server ki seva ka vivaran padha nahin ja saka. Pata jaanchein.",
  ],
  errConnection: [
    "The shared server could not be reached. Check your connection and try again.",
    "Saajha server se sampark nahin hua. Connection jaanchein aur phir koshish karein.",
  ],
  errUnavailable: [
    "The server could not be reached. Check your connection and server access.",
    "Server se sampark nahin hua. Connection aur server ki pahunch jaanchein.",
  ],
  errAuth: [
    "Sign in with an authorized account to open the shared shop.",
    "Saajha dukaan kholne ke liye adhikrit account se sign in karein.",
  ],
  errUpdate: [
    "Update and reopen NextRestock before using this shared book.",
    "Yeh saajha bahi kholne se pehle NextRestock update karke phir kholein.",
  ],
  errConflict: [
    "Another counter changed this shop. Refresh and review the current records before saving.",
    "Doosre counter ne is dukaan ke record badle hain. Save karne se pehle refresh karke maujooda record jaanchein.",
  ],
  errUncertain: [
    "The server did not confirm this change. Check the pending operation before entering it again.",
    "Server ne is badlaav ki pushti nahin ki hai. Dobara darj karne se pehle baaki kaam ki sthiti jaanchein.",
  ],
  errPending: [
    "This shop has an unconfirmed change on this browser. Check the pending operation before starting another.",
    "Is browser mein is dukaan ka ek badlaav bina pushti ke hai. Doosra kaam shuru karne se pehle ise jaanchein.",
  ],
  errOffline: [
    "The shared server is unavailable. Reconnect and try again.",
    "Saajha server abhi uplabdh nahin hai. Dobara connect karke koshish karein.",
  ],
  errCannotReach: [
    "Cannot reach the online shop. Check the connection and try again.",
    "Online dukaan se sampark nahin hua. Connection jaanchein aur dobara koshish karein.",
  ],
  errSize: [
    "This shared shop exceeds the server’s 16 MiB size limit.",
    "Is saajha dukaan ka data server ki 16 MiB seema se zyada hai.",
  ],
  errRetired: [
    "This shared shop code has been retired.",
    "Is saajha dukaan ka code dobara istemaal nahin ho sakta.",
  ],
  errMissing: [
    "This shared shop does not exist. Create it explicitly or check its code.",
    "Yeh saajha dukaan maujood nahin hai. Dukaan banaane ka button chunein ya iska code jaanchein.",
  ],
  errDuplicate: [
    "This shop code is already in use. Open the existing shop or choose a different code.",
    "Yeh code pehle se istemaal mein hai. Maujooda dukaan kholein ya doosra code chunein.",
  ],
  errCheckCreation: [
    "An unconfirmed shop creation must be checked or retried before it can be resolved.",
    "Dukaan banne ki pushti nahin hui. Pehle sthiti jaanchein ya wahi koshish dobara karein.",
  ],
  errCancelled: [
    "This shared operation was cancelled. Start a new action.",
    "Yeh saajha kaam radd hua. Naya kaam shuru karein.",
  ],
  errDeleteGuard: [
    "Confirm the shop code and current revision before retirement.",
    "Dukaan mitaane se pehle uska code aur maujooda version jaanchein.",
  ],
  errHttps: [
    "Use HTTPS or localhost to open the shared counter.",
    "Saajha counter kholne ke liye HTTPS ya localhost istemaal karein.",
  ],
  errReplace: [
    "Refresh the current shared revision before replacing records.",
    "Record badalne se pehle saajha dukaan ka maujooda version refresh karein.",
  ],
  errRestore: [
    "Review the current shared revision before restoring a backup.",
    "Backup bahaal karne se pehle saajha dukaan ka maujooda version jaanchein.",
  ],
};

function words(c, key, values = {}) {
  const [source, roman] = messages[key];
  return translatedWords(c, source, values, roman);
}
function copy(c, key, values) {
  return c.html(words(c, key, values));
}

// Only known transport and access errors are translated. Preserve user data and
// diagnostics verbatim when a server returns a different message.
const errors = new Map(
  Object.entries(messages)
    .filter(([key]) => key.startsWith("err"))
    .map(([key, [english]]) => [english, key]),
);

export function sharedError(c, message) {
  const key = errors.get(message);
  return key ? words(c, key) : message;
}

export async function verifySharedHost(signal) {
  if (confirmedHost) return;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 12000);
  try {
    const reply = await fetch("/api/shared/v1/health", {
      headers: { "X-Namma-Shared": "1" },
      credentials: "same-origin",
      cache: "no-store",
      mode: "same-origin",
      redirect: "manual",
      signal: controller.signal,
    });
    if ([401, 403].includes(reply.status) || reply.type === "opaqueredirect")
      throw Error(messages.errAccess[0]);
    if (
      !reply.ok ||
      reply.headers.get("Content-Type")?.split(";")[0] !== "application/json"
    )
      throw Error(messages.errService[0]);
    const info = await reply.json();
    if (info?.service !== "namma-market-shared" || info.version !== 1)
      throw Error(messages.errVersion[0]);
    confirmedHost = true;
  } catch (error) {
    if (error instanceof SyntaxError) throw Error(messages.errDescription[0]);
    if (error.name === "AbortError" || error instanceof TypeError)
      throw Error(messages.errConnection[0]);
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export function sharedId(parameter = "shop") {
  const values = new URL(location.href).searchParams.getAll(parameter);
  return values.length === 1 && shopPattern.test(values[0]) ? values[0] : null;
}

export function shopLink(id, page = "today") {
  const url = new URL("shared.html", location.href);
  if (id) url.searchParams.set("shop", id);
  url.hash = "shared/" + page;
  return url.href;
}

function externalForm(c) {
  return `<form id="externalShared" class="card stack"><h2>${copy(c, "externalTitle")}</h2>
    <p>${copy(c, "externalHelp")}</p>
    <label>${copy(c, "externalAddress")}<input name="address" type="url" required placeholder="https://" autocapitalize="none" spellcheck="false"></label>
    <button>${copy(c, "browser")}</button></form>`;
}

export function externalSharedLink(value) {
  let url;
  try {
    if (!/^https:\/\//i.test(String(value).trim()) || /[\\\u0000-\u001f\u007f]/.test(value))
      throw Error();
    url = new URL(value);
  } catch {
    throw Error(messages.errAddress[0]);
  }
  if (url.protocol !== "https:" || url.username || url.password || loopback(url.hostname))
    throw Error(messages.errAddress[0]);
  let directory = url.pathname.replace(
    /\/(?:index|shared)(?:\.html)?\/?$/,
    "/",
  );
  if (!directory.endsWith("/")) directory += "/";
  url.pathname = directory + "shared.html";
  if (!url.hash.startsWith("#shared/")) url.hash = "shared/today";
  return url.href;
}

function loopback(host) {
  const name = host.toLowerCase().replace(/\.$/, "");
  return name === "localhost" || name.endsWith(".localhost") ||
    name.startsWith("127.") || name === "[::1]" || name === "0.0.0.0" || name === "[::]";
}

/** Use the owner's Mac launcher address, including its default port for bare LAN hosts. */
export function macShopLink(value, { allowLoopback = true } = {}) {
  const text = String(value ?? "").trim();
  try {
    if (!text || text.length > 4096 || text.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(text))
      throw Error();
    const explicit = text.includes("://");
    const url = new URL(explicit ? text : "http://" + text);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const ipv4 = /^\d+\.\d+\.\d+\.\d+$/.test(host) &&
      /^(?:10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host);
    const ipv6 = /^\[(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(host);
    const mdns = host.length > 6 && host.endsWith(".local");
    const sameMachine = allowLoopback && (host === "localhost" || host.endsWith(".localhost") ||
      host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host));
    if (url.username || url.password || url.port === "0" ||
        !["http:", "https:"].includes(url.protocol) || !(ipv4 || ipv6 || mdns || sameMachine))
      throw Error();
    // URL drops an explicitly supplied default :80. Only fill the launcher
    // port when the operator actually left the port out.
    const bareAuthority = text.split(/[/?#]/, 1)[0];
    if (!explicit && !/:[0-9]+$/.test(bareAuthority)) url.port = "8501";
    return url.href;
  } catch {
    throw Error("Enter the HTTP or HTTPS address shown on the Mac.");
  }
}

function bindExternal(c) {
  c.submit("#externalShared", (fd) => {
    let url;
    try {
      url = externalSharedLink(fd.get("address"));
    } catch (error) {
      throw Error(sharedError(c, error.message));
    }
    const apple = appleBridge();
    if (apple) {
      apple.postMessage({ action: "external", url });
    } else if (window.NammaFiles) {
      if (window.NammaFiles.openSharedShop)
        window.NammaFiles.openSharedShop(url);
      else window.NammaFiles.openShop(url);
    } else {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
    }
  });
}

export function picker(c, { status = null, error = "" } = {}) {
  const id = c.shopId;
  const canUseHost = !window.NammaFiles && !appleBridge() && window.isSecureContext;
  const t = (key, values) => copy(c, key, values);
  const access =
    document.documentElement.dataset.sharedAccess === "owner"
      ? "ownerAccess"
      : "teamAccess";
  c.root.innerHTML = `<header class="pagehead"><h1>${t("title")}</h1><p class="muted">${t("intro")}</p></header>
    ${error ? `<p class="notice error" role="alert">${c.html(sharedError(c, error))}</p>` : ""}
    <div class="workgrid">${
      canUseHost
        ? `<section class="card stack"><h2>${id ? c.html(id) : t("choose")}</h2>
    <p>${t("host", { host: location.host })} ${t(access)} ${t("separate")}</p>
    ${
      status?.retired
        ? `<p>${t("retired")}</p>`
        : status && !status.exists
          ? `<p>${t("noShop", { shop: id })} ${t("createHelp")}</p>
        <button type="button" class="primary" id="createShared">${t("create")}</button>`
          : ""
    }
    ${id && error ? `<button type="button" id="retryShared">${t("retry")}</button>` : ""}
    <form class="stack" id="sharedPicker"><label>${t("shopName")}<input name="shop" required pattern="[a-z0-9][a-z0-9\\-]{2,63}" minlength="3" maxlength="64" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${t("example", { example: "jayanagar-groceries" })}"></label>
    <p class="muted">${t("nameRules")}</p><button>${t("open")}</button></form></section>`
        : `<section class="card stack"><h2>${t("localTitle")}</h2><p>${t("localHelp")}</p></section>`
    }
    ${externalForm(c)}</div>`;
  c.submit("#sharedPicker", (fd) => {
    const id = String(fd.get("shop") || "").trim();
    if (!shopPattern.test(id)) throw Error(words(c, "invalidName"));
    return c.nav("today", "shared", { shopId: id });
  });
  const create = c.$("#createShared");
  if (create)
    create.onclick = () =>
      c.run(async () => {
        await c.call("shared.create");
        c.clearDrafts();
        await c.render();
      });
  const retry = c.$("#retryShared");
  if (retry) retry.onclick = () => c.render();
  bindExternal(c);
}

export function management(c, pinField) {
  const t = (key, values) => copy(c, key, values);
  return `<section class="card stack"><h2>${t("connect")}</h2><p>${t("connectHelp")}</p>
    <label>${t("link")}<input id="sharedLink" readonly value="${c.html(shopLink(c.shopId))}"></label>
    <button id="copySharedLink" type="button">${t("copy")}</button>
    <button id="chooseShared" type="button">${t("chooseAnother")}</button></section>
    <form id="deleteShared" class="card stack"><h2>${t("delete")}</h2>
    <p>${t("deleteHelp", { shop: c.shopId })}</p>
    ${pinField}<label>${t("typeName")}<input name="confirmation" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>
    <button>${t("delete")}</button></form>`;
}

export function bindManagement(c) {
  c.$("#chooseShared").onclick = () =>
    c.nav("today", "shared", { shopId: null });
  c.$("#copySharedLink").onclick = () =>
    c.run(async () => {
      const field = c.$("#sharedLink");
      field.focus();
      field.select();
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(field.value);
          c.notify(words(c, "copied"));
          return;
        } catch {
          // Manual copying also works when clipboard permission is unavailable.
        }
      }
      c.notify(words(c, "manualCopy"));
    });
  c.submit("#deleteShared", async (fd) => {
    if (fd.get("confirmation") !== c.shopId)
      throw Error(words(c, "confirmName"));
    await c.call("shared.delete", {
      confirm: c.shopId,
      revision: c.sharedStatus.revision,
      pin: fd.get("pin"),
    });
    c.clearDrafts();
    await c.render();
  });
}

const actionNames = new Map(
  Object.entries({
    "stock.sell": "bill",
    "stock.return": "returned",
    "stock.count": "count",
    "stock.transfer": "transfer",
    "stock.add": "newProduct",
    "stock.waste": "waste",
    "plan.receive": "receipt",
    "shop.restore": "restore",
    "shared.create": "creation",
    "shared.delete": "deletion",
  }),
);

// Preserve the form and basket while checking whether the earlier save reached the server.
export function recovery(c, pending = {}) {
  if (c.$("#sharedRecovery")) return;
  const box = document.createElement("section");
  box.id = "sharedRecovery";
  box.className = "card stack";
  box.setAttribute("aria-label", words(c, "recoveryLabel"));
  const action = words(c, actionNames.get(pending.action) || "change");
  box.innerHTML = `<h2>${copy(c, "recoveryTitle")}</h2><p>${copy(c, "pendingAction", { action, shop: c.shopId })} ${copy(c, "pendingHelp")}</p>
    <div><button type="button" id="checkSharedSave">${copy(c, "check")}</button></div>
    <p role="status" id="sharedSaveStatus"></p>
    <button type="button" id="cancelSharedSave" hidden>${copy(c, "cancel")}</button>`;
  c.root.prepend(box);
  const resolve = async (cancel) => {
    const result = await c.call(
      cancel ? "shared.cancelPending" : "shared.recover",
    );
    if (result.state === "unconfirmed") {
      box.querySelector("#sharedSaveStatus").textContent = words(
        c,
        "unconfirmed",
      );
      box.querySelector("#cancelSharedSave").hidden =
        (result.action || pending.action) === "shared.create";
      return;
    }
    if (result.state !== "cancelled") c.clearDrafts();
    const outcome =
      result.state === "committed"
        ? "committed"
        : result.state === "cancelled"
          ? "cancelled"
          : result.state === "retired"
            ? "deletedSave"
            : "noPending";
    c.notify(words(c, outcome));
    await c.render();
  };
  box.querySelector("#checkSharedSave").onclick = () =>
    c.run(() => resolve(false));
  box.querySelector("#cancelSharedSave").onclick = () =>
    c.run(() => resolve(true));
}
