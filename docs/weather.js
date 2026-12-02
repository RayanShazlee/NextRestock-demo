import { localeTag } from "./languages.js";
import { isWebCounter, readBrowserArea } from "./web-location.js";
import { clearOutdoorTemperature, fetchOutdoorTemperature } from "./web-temperature.js";

const label = (c, en, hi, params = {}) =>
  c.tr
    ? c.tr(en, params, hi)
    : String(c.lang === "hi" && hi ? hi : en).replace(
        /\{(\w+)\}/g,
        (key, name) => params[name] ?? key,
      );
const dateTime = (c, n) =>
  new Intl.DateTimeFormat(
    c.lang === "hi" ? "en-IN" : localeTag(c.lang),
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
      timeZoneName: "short",
    },
  ).format(n);
const deg = (c, value) => c.qty(value) + " °C";
const icon = (name) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  {
    sun: "M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M16.5 12a4.5 4.5 0 1 0-9 0 4.5 4.5 0 0 0 9 0",
    down: "m6 9 6 6 6-6",
    arrow: "M4 12h15m-6-6 6 6-6 6",
  }[name] +
  '"/></svg>';
function billEvidence(c, m) {
  function period(p) {
    if (p?.units == null)
      return label(c, "No recorded bills", "Bill darj nahi hain");
    const share = c.qty(Number(p.share.toFixed(1)));
    return `${c.qty(p.units)} ${c.html(label(c, m.unit))} · ${c.qty(p.product_bills)}/${c.qty(p.all_bills)} ${label(c, "bills", "bill")} (${share}%)`;
  }
  if (!m.evidence) return "";
  return `<div class="wx-history">
    <p><b>${label(c, "Last 7 completed days", "Pichhle 7 poore din")}</b> ${period(m.evidence.recent)}</p>
    <p><b>${label(c, "Previous 7 days", "Usse pehle ke 7 din")}</b> ${period(m.evidence.previous)}</p></div>`;
}
function weatherReason(c, item) {
  if (!c.tr || !c.lang || ["hi", "en"].includes(c.lang))
    return item.action_reason;
  const e = item.evidence?.recent;
  const text = (source, values = {}) => c.tr(source, values);
  switch (item.action_label) {
    case "Count stock":
      return text("Count needed: {location}.", {
        location: [
          item.shelf == null && text("Shelf"),
          item.godown == null && text("Godown"),
        ]
          .filter(Boolean)
          .join(" + "),
      });
    case "Check expiry":
    case "Review stock":
      return text(item.action_reason);
    case "Check today’s expiry": {
      const match = item.action_reason.match(
        /^([0-9,.]+) .+ expire today\. Check that batch first\.$/,
      );
      return match
        ? text("{qty} {unit} expire today. Check that batch first.", {
            qty: match[1],
            unit: text(item.unit),
          })
        : item.action_reason;
    }
    case "Hold extra buying":
      return text(
        "This pack appeared on none of the {count} recorded bills in the latest week.",
        { count: c.qty(e.all_bills) },
      );
    case "Review shelf refill":
      return item.usable_shelf === 0
        ? text("Empty shelf. Move up to {qty} {unit} from the godown for ₹0.", {
            qty: c.qty(item.usable_godown),
            unit: text(item.unit),
          })
        : text(
            "The shelf holds less than one recent day’s average. {qty} {unit} are available in the godown.",
            { qty: c.qty(item.usable_godown), unit: text(item.unit) },
          );
    case "Review buying":
      return text(
        item.usable_shelf + item.usable_godown === 0
          ? "Stock is empty. Check incoming orders before drafting a purchase."
          : "Stock is below one recent day’s average. Check the delivery plan.",
      );
    case "Monitor this pack":
      return text("Usable stock: {shelf} on shelf, {back} in the godown.", {
        shelf: c.qty(item.usable_shelf),
        back: c.qty(item.usable_godown),
      });
    default:
      return item.action_reason;
  }
}
function shopItem(c, m) {
  return `<div class="wx-match"><strong><bdi>${c.html(m.name)}</bdi> · <bdi>${c.html(m.pack)}</bdi></strong>
    <p>${label(c, "Shelf")} ${c.html(c.qty(m.shelf))} · ${label(c, "Godown")} ${c.html(c.qty(m.godown))} · ${c.html(label(c, m.unit))}</p>
    <p><b>${c.html(label(c, m.action_label))}</b> · ${c.html(weatherReason(c, m))}</p>${billEvidence(c, m)}
    <button type="button" data-weather-product="${Number(m.pid)}">${label(c, "Open stock", "Stock dekhein")}${icon("arrow")}</button></div>`;
}
function productTips(c, model) {
  const rows = model.products
    .map((idea, index) => {
      const details = idea.matches.length
        ? idea.matches.map((m) => shopItem(c, m)).join("")
        : `<button type="button" data-weather-catalogue="${index}">${label(c, "Find in catalogue", "Catalogue mein dekhein")}${icon("arrow")}</button>`;
      return `<details class="wx-idea"${index === 0 ? " open" : ""}><summary>${c.html(label(c, idea.name))}${icon("down")}</summary>
      <p>${c.html(label(c, idea.reason))}</p>${details}</details>`;
    })
    .join("");
  return `<div class="wx-tips"><h3>${c.html(label(c, model.band.name))} · ${c.html(label(c, model.band.range))}</h3><p>${c.html(label(c, model.band.description))}</p>
    <p class="wx-caption">${label(c, "Temperature-based shelf checks. Compare with your saved bills before ordering.", "Taapmaan se shelf check karein. Order se pehle darj bill dekhein.")}
    ${model.sample_history ? label(c, "Bill figures here use practice data.", "Yahaan practice dukaan ke bill hain.") : ""}</p>${rows}</div>`;
}

// One session reading belongs to one workspace. Today's observations expire at midnight in Bengaluru.
const dayMillis = 86400000;
const istOffset = 19800000;
const shopDay = (time) => Math.floor((time + istOffset) / dayMillis);

export function observedTemperature(value) {
  if (typeof value === "string" && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) value = Number(value);
  if (typeof value !== "number" || !Number.isFinite(value) || value < -90 || value > 60)
    throw Error("Enter a temperature from −90 °C to 60 °C.");
  return value;
}

const modelLifetime = 90 * 60 * 1000;

function expiresAt(reading) {
  return reading.source === "met"
    ? reading.observedAt + modelLifetime
    : (shopDay(reading.observedAt) + 1) * dayMillis - istOffset;
}

export function currentObservation(reading, now = Date.now()) {
  return Boolean(reading && Number.isFinite(reading.observedAt) && reading.observedAt <= now &&
    now < expiresAt(reading) && Number.isFinite(reading.temperature) &&
    reading.temperature >= -90 && reading.temperature <= 60);
}

const locationErrors = {
  denied: ["Location access was denied. Allow it in this site’s settings or enter the temperature yourself.", "Location ki anumati nahi mili. Site settings mein anumati dein ya taapmaan khud daalein."],
  insecure: ["Open this counter over HTTPS or localhost to use your location.", "Location ke liye counter HTTPS ya localhost par kholein."],
  unsupported: ["This browser cannot provide your location. Enter the temperature yourself.", "Yeh browser location nahi bata sakta. Taapmaan khud daalein."],
  timeout: ["The location request timed out. Try again or enter the temperature yourself.", "Location milne mein der hui. Dobara koshish karein ya taapmaan khud daalein."],
  unavailable: ["Location is unavailable. Try again or enter the temperature yourself.", "Location nahi mili. Dobara koshish karein ya taapmaan khud daalein."],
};
const temperatureErrors = {
  offline: ["You’re offline. Enter the temperature yourself or reconnect and try again.", "Internet band hai. Taapmaan khud daalein ya judkar dobara koshish karein."],
  rate_limited: ["The weather provider is busy. Try again later.", "Mausam seva vyast hai. Thodi der baad koshish karein."],
  unavailable: ["A current estimate is unavailable. Try again later or enter the temperature yourself.", "Abhi mausam ka andaaza nahi mila. Baad mein koshish karein ya taapmaan khud daalein."],
};

export function mountWeather(c, root) {
  if (!root || c.signal.aborted) return;
  // Remove durable weather data left by older releases. This visit's readings stay in memory.
  try {
    const key = "namma-market-weather-v1:" + (c.workspace === "shared" ? "shared/" + c.shopId : c.workspace);
    localStorage.removeItem(key);
    localStorage.removeItem(key + ":retry");
  } catch {}
  const q = selector => root.querySelector(selector);
  const h = (en, hi) => c.html(label(c, en, hi));
  const web = isWebCounter();
  let open = c.page === "weather" || Boolean(c.state.weatherOpen);
  let version = 0, timer, controller, pending = "", areaNotice = "";
  // Keep a partially typed temperature through location/forecast responses and report refreshes.
  let draft = currentObservation(c.state.weatherObservation) && c.state.weatherObservation.source !== "met"
    ? String(c.state.weatherObservation.temperature) : "";

  function cancelRequest() {
    controller?.abort();
    controller = null;
    pending = ""; areaNotice = "";
  }

  function areaControls() {
    return `<section class="wx-place" aria-labelledby="wxAreaHeading">
      <h3 id="wxAreaHeading">${h("My approximate location","Meri lagbhag location")}</h3>
      <p>${h("Use your browser’s location once to show your approximate area. You can also enter the temperature yourself.","Apna ilaaka dekhne ke liye browser ki location ek baar istemal karein. Taapmaan khud bhi daal sakte hain.")}</p>
      <div class="wx-actions"><button type="button" data-weather-geo></button><button type="button" data-weather-clear-location hidden>${h("Clear location","Location hataayein")}</button></div>
      <p class="wx-area" data-weather-area hidden></p>
      <div class="wx-online" data-weather-online-panel hidden><p>${h("To get an estimate, this browser sends your coordinates rounded to 0.1° to MET Norway. The provider also sees your IP address.","Andaaza paane ke liye browser MET Norway ko 0.1° tak round kiye latitude aur longitude bhejta hai. Provider ko aapka IP address bhi dikhta hai.")}</p>
      <button type="button" data-weather-online>${h("Get current temperature","Abhi ka taapmaan dekhein")}</button></div>
      <p class="wx-status" data-weather-location-status role="status"></p>
    </section>`;
  }

  function updateAreaControls() {
    if (!web || !open || c.signal.aborted) return;
    const area = c.state.weatherArea;
    const geo = q("[data-weather-geo]");
    geo.textContent = area ? label(c,"Change location","Location badlein") : label(c,"Use my location","Meri location lein");
    geo.disabled = Boolean(pending);
    q("[data-weather-clear-location]").hidden = !area;
    q("[data-weather-online-panel]").hidden = !area;
    q("[data-weather-online]").disabled = Boolean(pending);
    const areaLabel = q("[data-weather-area]");
    areaLabel.hidden = !area;
    if (area) {
      const coord = new Intl.NumberFormat(localeTag(c.lang), {minimumFractionDigits:1,maximumFractionDigits:1});
      const point = `${coord.format(area.latitude)}°, ${coord.format(area.longitude)}°`;
      areaLabel.textContent = [area.place, point].filter(Boolean).join(" · ");
    } else areaLabel.textContent = "";
    q("[data-weather-location-status]").textContent = areaNotice;
  }

  async function request(kind) {
    if (pending || !open || c.signal.aborted) return;
    const fetching = kind === "forecast";
    const area = c.state.weatherArea;
    if (fetching && !area) return;
    controller = new AbortController();
    const {signal} = controller;
    pending = kind;
    areaNotice = fetching ? label(c,"Checking the current temperature…","Abhi ka taapmaan dekh rahe hain…")
      : label(c,"Finding your approximate location…","Aapki lagbhag location dekh rahe hain…");
    updateAreaControls();
    try {
      if (fetching) {
        const {temperature,observedAt} = await fetchOutdoorTemperature({latitude:area.latitude,longitude:area.longitude},{signal});
        if (signal.aborted || c.signal.aborted) return;
        c.state.weatherObservation = {source:"met",temperature,observedAt};
        areaNotice = "";
        refreshReport();
      } else {
        const point = await readBrowserArea({signal});
        if (signal.aborted || c.signal.aborted) return;
        c.state.weatherArea = point;
        areaNotice = "";
        if (area && (point.latitude !== area.latitude || point.longitude !== area.longitude)) {
          clearOutdoorTemperature();
          if (c.state.weatherObservation?.source === "met") {
            delete c.state.weatherObservation;
            refreshReport();
          }
        }
      }
    } catch (error) {
      if (signal.aborted || c.signal.aborted) return;
      const messages = fetching ? temperatureErrors : locationErrors;
      areaNotice = label(c, ...(messages[error?.code] || messages.unavailable));
    } finally {
      if (!signal.aborted) {
        controller = null; pending = "";
        updateAreaControls();
      }
    }
  }

  function draw() {
    if (c.signal.aborted) return;
    const reading = currentObservation(c.state.weatherObservation) ? c.state.weatherObservation : null;
    const title = h("Local weather", "Sthaniya mausam");
    root.innerHTML = `<section class="wx-card" aria-label="${title}"><button type="button" class="wx-toggle" data-weather-toggle aria-expanded="${open}" aria-controls="wxBody">
      <span class="wx-mark">${icon("sun")}</span><b>${title}</b><span data-weather-summary>${reading ? c.html(deg(c,reading.temperature)) : h("Enter shop temperature","Dukaan ka taapmaan daalein")}</span>${icon("down")}</button>
      <div id="wxBody" ${open ? "" : "hidden"}>${open ? `${web ? areaControls() : ""}
      <p>${h("Enter the temperature you observed near your shop today.","Aaj dukaan ke paas dekha gaya taapmaan daalein.")}</p>
      <form class="wx-city" data-weather-form><label>${h("Observed temperature (°C)", "Dekha gaya taapmaan (°C)")}<input data-weather-temperature type="number" inputmode="decimal" min="-90" max="60" step="any" required autocomplete="off" placeholder="28.5" value="${c.html(draft)}"></label>
      <button type="submit" data-weather-check>${h("Show stock tips", "Stock ke sujhaav dekhein")}</button></form>
      <div data-weather-reading></div>
      <p class="wx-status" data-weather-status role="status"></p><div data-weather-tips></div>` : ""}</div></section>`;

    q("[data-weather-toggle]").onclick = () => {
      open = !open;
      if (!open) cancelRequest();
      c.state.weatherOpen = open; draw();
      q("[data-weather-toggle]").focus({preventScroll:true});
    };
    refreshReport();
    if (!open) return;
    if (web) {
      updateAreaControls();
      q("[data-weather-geo]").onclick = () => request("area");
      q("[data-weather-online]").onclick = () => request("forecast");
      q("[data-weather-clear-location]").onclick = () => {
        cancelRequest();
        clearOutdoorTemperature();
        delete c.state.weatherArea;
        if (c.state.weatherObservation?.source === "met") delete c.state.weatherObservation;
        draw(); q("[data-weather-geo]").focus({preventScroll:true});
      };
    }
    const form = q("[data-weather-form]");
    const input = q("[data-weather-temperature]");
    input.oninput = () => { draft = input.value; };
    form.onsubmit = event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      try {
        const temperature = observedTemperature(input.value);
        draft = input.value;
        cancelRequest();
        c.state.weatherObservation = {temperature, observedAt:Date.now()};
      } catch (error) {
        q("[data-weather-status]").textContent = label(c,error.message,"−90 °C se 60 °C tak taapmaan daalein.");
        return;
      }
      draw();
    };
  }

  function refreshReport() {
    const generation = ++version;
    clearTimeout(timer);
    if (c.signal.aborted) return;
    if (!currentObservation(c.state.weatherObservation)) delete c.state.weatherObservation;
    const reading = c.state.weatherObservation;
    if (reading) timer = setTimeout(refreshReport, Math.max(1,expiresAt(reading) - Date.now()));
    q("[data-weather-summary]").textContent = reading ? deg(c,reading.temperature) : label(c,"Enter shop temperature","Dukaan ka taapmaan daalein");
    if (!open) return;
    q("[data-weather-reading]").innerHTML = reading ? `<div class="wx-report"><strong>${c.html(deg(c,reading.temperature))}</strong><div><b data-weather-report-source>${reading.source === "met" ? h("Temperature estimate from MET Norway","MET Norway ka anumaanit taapmaan") : h("Entered at this counter","Is counter par darj kiya")}</b><small><time datetime="${new Date(reading.observedAt).toISOString()}">${c.html(dateTime(c,reading.observedAt))}</time></small></div></div>
      ${reading.source === "met" ? '<p class="wx-credit"><a href="https://www.met.no/en" target="_blank" rel="noreferrer">MET Norway</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>' : ""}
      <div class="wx-buttons"><button type="button" data-weather-clear>${h("Clear weather","Mausam hataayein")}</button></div>` : "";
    const box = q("[data-weather-tips]");
    if (!reading) { box.textContent = ""; return; }
    q("[data-weather-clear]").onclick = () => {
      cancelRequest();
      if (web) clearOutdoorTemperature();
      delete c.state.weatherObservation; draft = ""; draw(); q("[data-weather-temperature]").focus();
    };
    box.textContent = label(c,"Checking your shop’s stock…","Dukaan ka stock dekha ja raha hai…");
    Promise.resolve(c.call("shop.weather",{temperature_c:reading.temperature})).then(model => {
      if (c.signal.aborted || generation !== version || !currentObservation(reading)) return;
      box.innerHTML = productTips(c, model);
      for (const button of box.querySelectorAll("[data-weather-product]"))
        button.onclick = () => c.run(() => {
          c.state.focusPid = Number(button.dataset.weatherProduct); c.state.stockAction = "overview"; return c.nav("stock");
        });
      for (const button of box.querySelectorAll("[data-weather-catalogue]"))
        button.onclick = () => c.run(() => {
          const idea = model.products[Number(button.dataset.weatherCatalogue)];
          c.state.catalogueQuery = idea.skus[0] || idea.name; c.state.stockAction = "catalogue"; return c.nav("stock");
        });
    }).catch(() => {
      if (!c.signal.aborted && generation === version)
        box.textContent = label(c,"Stock suggestions could not be opened. Reopen Today to try again.","Stock sujhaav nahi khule. Today dobara kholein.");
    });
  }
  c.signal.addEventListener("abort", () => { clearTimeout(timer); cancelRequest(); }, {once:true});
  draw();
}
