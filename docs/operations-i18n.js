import { languageInfo, localeTag } from "./languages.js";
// Translates authored copy. Shop-owned names, SKUs and references enter only as values.
export function words(c, message, values = {}, roman) {
  if (typeof c?.tr === "function") return c.tr(message, values, roman);
  const source = (c?.lang === "hi" && roman) || message;
  return source.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (slot, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : slot);
}

export function copy(c, message, values, roman) {
  const text = words(c, message, values, roman);
  if (typeof c?.html === "function") return c.html(text);
  const entities = {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"};
  return text.replace(/[&<>"']/g, char => entities[char]);
}

const retailUnits = Object.freeze({
  bar:"bars", bag:"bags", bottle:"bottles", box:"boxes", bunch:"bunches", case:"cases",
  carton:"cartons", cup:"cups", jar:"jars", pack:"packs", piece:"pieces", pouch:"pouches",
  roll:"rolls", tube:"tubes", unit:"units", tin:"tins", can:"cans", kg:"kg",
});
export function stockUnit(c, unit, quantity = 1) {
  return Object.hasOwn(retailUnits,unit) ? words(c, quantity === 1 ? unit : retailUnits[unit]) : unit;
}

// Only names from the starter catalogue have a translated display name.
// The original category remains the filter value and the editable field value.
const catalogueCategories = new Set([
  "Vegetables & greens","Fresh fruit","Rice, grains & flour","Pulses & nuts",
  "Oil, spices & essentials","Dairy, eggs & chilled","Breakfast & beverages",
  "Bakery, snacks & noodles","Household cleaning","Personal care","Baby care",
]);
export function categoryName(c, name) {
  return catalogueCategories.has(name) ? words(c,name) : name;
}

export function usesTranslatedReports(c) {
  const code=languageInfo(c?.lang).code;
  return code !== "en" && code !== "hi";
}

// Option captions, accessible names and system notifications can only contain text.
// Write isolation marks only to the displayed text, never to an input or database key.
export function displayText(c, value, direction = "auto") {
  const text=String(value ?? "");
  if (!text || (languageInfo(c?.lang).dir !== "rtl" && !/\p{Script=Arabic}|\p{Script=Hebrew}/u.test(text))) return text;
  return (direction === "ltr" ? "\u2066" : "\u2068") + text + "\u2069";
}

const fullDates = new Map();
export function displayDate(c, day) {
  if (!day || !usesTranslatedReports(c)) return day;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const date=new Date(day + "T12:00:00Z");
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0,10) !== day) return day;
  const tag=localeTag(c.lang);
  if (!fullDates.has(tag)) fullDates.set(tag, new Intl.DateTimeFormat(tag,{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}));
  return fullDates.get(tag).format(date);
}

// The source and coverage are model fields. The owner's written adjustment is a verbatim value.
export function forecastText(c, forecast) {
  if (!usesTranslatedReports(c)) return forecast.explanation;
  const base = {
    history:"Averages up to four eligible matching weekdays for each day before delivery.",
    setup:"Uses the sales estimate from product setup until eligible history covers each weekday.",
    insufficient:"There is too little eligible history. Enter a sales estimate for this delivery.",
    adjustment:"Today’s owner adjustment for this delivery: {reason}",
  }[forecast.source];
  if (!base) return forecast.explanation;
  const parts=[words(c,base,{reason:displayText(c,forecast.reason || "")})];
  const coverage=forecast.coverage;
  if(coverage?.before_intro || coverage?.stockout || coverage?.unknown) {
    parts.push(words(c,"Excluded days: {before} before introduction, {empty} with empty or expired shelf stock, {unknown} with unknown shelf availability.",
      {before:coverage.before_intro,empty:coverage.stockout,unknown:coverage.unknown}));
  }
  if(coverage?.sales_only)
    parts.push(words(c,"Sales were recorded on {count} days without full-day shelf evidence.",{count:coverage.sales_only}));
  return parts.join(" ");
}
