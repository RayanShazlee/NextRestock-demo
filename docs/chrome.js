import { icon } from "./icons.js";
import { shopLink } from "./shared-ui.js";
function identifier(value) {
  const node = document.createElement("bdi");
  node.dir = "ltr";
  node.textContent = value;
  return node;
}

// The same destinations appear in the handset dock and the desktop sidebar.
const pages = {
  today: ["Today", "today"],
  stock: ["Stock", "stock"],
  billing: ["Billing", "receipt"],
  buying: ["Buying", "order"],
  trends: ["Trends", "trends"],
};
const practiceNames = {
  sample: "Mixed-product practice shop",
  example: "Shampoo practice shop",
  showcase: "Forecast practice shop",
};

// Keep the current book visible without putting infrequent workspace choices
// between the operator and every page. Native details handles keys and touch.
function workspaceDetails(label) {
  const details = document.createElement("details");
  details.className = "workspace-details";
  const summary = document.createElement("summary");
  summary.textContent = label;
  const panel = document.createElement("div");
  panel.className = "workspace-options";
  details.append(summary, panel);
  return { details, panel };
}

export function renderChrome(
  workspace,
  page,
  { go, tr, shopId, localRole, returnShop, returnPage = "today", showcaseOrigin, leaveShowcase, refresh },
) {
  const scope =
    workspace === "example" ? (returnShop ? "shared" : "live") : workspace;
  const openPage = (page, options = {}) =>
    go(
      page,
      scope,
      scope === "shared" && returnShop
        ? { ...options, shopId: returnShop }
        : options,
    );
  const section =
    page === "buy-review"
      ? "buying"
      : ["forecast","predictions"].includes(page) ? (history.state?.forecastFrom === "today" ? "today" : "trends")
      : page === "prediction-practice" ? "trends"
      : ["seasonal", "weather", "department"].includes(page)
        ? "today"
        : page;
  const navbar = document.getElementById("navbar");
  if (!navbar.hasChildNodes()) {
    Object.entries(pages).forEach(([key, [, drawing]]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.page = key;
      button.innerHTML =
        '<span class="nav-icon">' + icon(drawing, 22) +
        '</span><span class="nav-label"></span>';
      navbar.append(button);
    });
  }
  navbar.querySelectorAll("[data-page]").forEach((button) => {
    const key = button.dataset.page;
    button.hidden = localRole === "locked" || localRole === "manager" && !["stock","billing"].includes(key);
    const label = tr(pages[key][0]);
    button.querySelector(".nav-label").textContent = label;
    if (workspace !== "example" && key === section)
      button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    button.onclick = () =>
      openPage(key, key === "billing" ? { newBill: true } : undefined);
  });

  const banner = document.getElementById("workspaceBanner");
  const contextKey = JSON.stringify([workspace, page, shopId, returnShop]);
  const keepDetailsOpen = banner.dataset.context === contextKey && !!banner.querySelector("details[open]");
  banner.dataset.context = contextKey;
  banner.replaceChildren();
  if (practiceNames[workspace]) {
    const wrapper = document.createElement("div");
    wrapper.className = "practicebar";
    const { details, panel } = workspaceDetails(
      tr(workspace === "showcase" ? "Forecast practice shop" : workspace === "sample" ? "Sample shop" : "Shampoo example"),
    );
    const identity = document.createElement("strong");
    identity.textContent = tr(practiceNames[workspace]);
    const hint = document.createElement("small");
    hint.textContent = tr("Practice records are saved separately.");
    panel.append(identity, hint);
    const exit = document.createElement("button");
    exit.type = "button";
    exit.id = workspace === "showcase" ? "forecastExit" : "exitPractice";
    wrapper.append(details, exit);
    if (returnShop) wrapper.classList.add("return-to-shared");
    exit.textContent = tr(returnShop ? "Back to shared shop" : "Back to my shop");
    if (returnShop) exit.append(" · ", identifier(returnShop));
    exit.onclick = () =>
      returnShop
        ? go(returnPage, "shared", { shopId: returnShop })
        : go(returnPage, "live");
    if (workspace === "showcase") {
      const origin = showcaseOrigin?.scope;
      exit.textContent = tr(origin === "shared" ? "Back to shared shop" : origin === "sample" ? "Back to sample shop" : "Back to my shop");
      if (origin === "shared" && showcaseOrigin.shopId) exit.append(" · ", identifier(showcaseOrigin.shopId));
      exit.onclick = leaveShowcase;
    }
    banner.append(wrapper);
  } else {
    const shared = workspace === "shared";
    const wrapper = document.createElement("div");
    wrapper.className = "scopebar";
    const info = document.createElement("div");
    const title = document.createElement("b");
    title.textContent = shared
      ? tr("Shared online shop")
      : tr("My shop") + " · " + tr("This device");
    if (shared && shopId) title.append(" · ", identifier(shopId));
    const hint = document.createElement("small");
    if (shared && page !== "prediction-practice") {
      if (shopId) hint.append(identifier(location.host), " · ", tr(
        navigator.onLine ? "Connection required for every save" : "Offline · Shared saves unavailable",
      ));
      else hint.textContent = tr("Choose your authorised shop server");
    }
    info.append(title, hint);
    wrapper.append(info);
    if (shared && shopId && page !== "prediction-practice") {
      const reload = document.createElement("button");
      reload.type = "button";
      reload.textContent = tr("Reload saved records");
      reload.onclick = refresh;
      wrapper.append(reload);
    }
    if (shared) {
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = tr("Back to on-device shop");
      action.onclick = () => go("today", "live");
      wrapper.append(action);
    }
    banner.append(wrapper);
  }
  if (keepDetailsOpen) banner.querySelector("details")?.setAttribute("open", "");
  const home = document.getElementById("homeLink");
  home.querySelector(".brand-scope")?.remove();
  if (workspace === "shared" && shopId) {
    // Keep the tenant visible while scrolling past the full connection status.
    const tenant = document.createElement("small");
    tenant.className = "brand-scope";
    tenant.title = tr("Shared online shop") + " · " + shopId;
    tenant.append(identifier(shopId));
    home.querySelector("span").append(tenant);
  }
  home.href =
    scope === "shared" && (shopId || returnShop)
      ? shopLink(shopId || returnShop)
      : "#" + scope + "/today";
  home.onclick = (event) => {
    event.preventDefault();
    openPage("today");
  };
  const bell = document.getElementById("alertBell");
  const restricted = localRole === "locked" || localRole === "manager";
  bell.hidden = restricted;
  if (restricted) { document.getElementById("alertBadge").hidden=true; document.getElementById("stockAlertNotice").replaceChildren(); }
  const alertScope = workspace + (shopId || "");
  if (bell.dataset.scope !== alertScope) {
    bell.dataset.scope = alertScope;
    document.getElementById("alertBadge").hidden = true;
    bell.setAttribute("aria-label", tr("Stock alerts"));
    document.getElementById("stockAlertNotice").replaceChildren();
  }
  const badge = document.getElementById("alertBadge");
  bell.setAttribute(
    "aria-label",
    tr("Stock alerts") + (badge.hidden ? "" : " · " + badge.textContent),
  );
  if (page === "alerts") {
    bell.setAttribute("aria-current", "page");
    document.getElementById("stockAlertNotice").replaceChildren();
  } else bell.removeAttribute("aria-current");
  bell.onclick = () => openPage("alerts");
  const settings = document.getElementById("settingsButton");
  settings.hidden = localRole === "locked";
  const settingsLabel = tr("Settings");
  settings.querySelector("span").textContent = settingsLabel;
  settings.setAttribute("aria-label", settingsLabel);
  if (page === "settings" && workspace !== "example")
    settings.setAttribute("aria-current", "page");
  else settings.removeAttribute("aria-current");
  settings.onclick = () => openPage("settings");
  const downloads = document.getElementById("desktopDownloads");
  const downloadsUrl = document.documentElement.dataset.downloads;
  downloads.hidden = !downloadsUrl || restricted;
  if (downloadsUrl) {
    downloads.href = downloadsUrl;
    downloads.querySelector("span").textContent = tr("Apps & downloads");
  }
  document.querySelector(".privacy-link span").textContent = tr("Privacy");
  document.body.dataset.page = workspace === "example" ? "example" : section;
  document.title =
    (workspace === "example"
      ? tr("Shampoo example")
      : tr(
          page === "department" ? "Shop recommendations" :
          page === "predictions" ? "Predictions" : page === "prediction-practice" ? "Practice exercise" :
          page === "forecast" ? (workspace === "showcase" ? "Forecast demo" : "Sales forecast") :
          page === "seasonal"
            ? "Season & festivals"
            : page === "weather"
              ? "Local weather"
              : page === "alerts"
                ? "Stock alerts"
                : page === "buy-review"
                  ? "Review buying"
                  : pages[page]?.[0] || "Settings",
        )) +
    (workspace === "shared" && shopId ? " · " + shopId : "") +
    " · NextRestock";
}
