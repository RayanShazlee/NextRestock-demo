/** Online shop identifiers and commands shared by the window and its dedicated worker. */
export const MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024;
export const MUTATIONS = new Set([
  "alerts.threshold",
  "alerts.mark",
  "plan.capture_forecast",
  "plan.close_till",
  "plan.follow_up",
  "plan.supplier_refund",
  "stock.prepareReturn",
  "stock.cancelReturn",
  "payment.configure",
  "payment.create",
  "payment.confirm",
  "payment.cancel",
  "payment.refund_unfulfilled",
  "shared.create",
  "shared.delete",
  "stock.templates",
  "stock.add",
  "stock.edit",
  "stock.scaleLabel",
  "gst.configure",
  "gst.setProduct",
  "shop.rename",
  "khata.update",
  "khata.reviseDue",
  "khata.add",
  "khata.repay",
  "plan.invoice",
  "stock.deleteProduct",
  "stock.restoreProduct",
  "stock.count",
  "stock.unmet",
  "stock.transfer",
  "stock.waste",
  "stock.sell",
  "stock.return",
  "stock.csvProducts",
  "stock.csvBills",
  "stock.resolve",
  "stock.retry",
  "plan.setup",
  "plan.configure",
  "plan.add_bill",
  "plan.pay_bill",
  "plan.save_draft",
  "plan.approve",
  "plan.receive",
  "plan.pay_order",
  "plan.adjust",
  "plan.clear_adjustment",
  "plan.save_trial",
  "shop.save",
  "shop.refill",
  "shop.restore",
]);
export const READS = new Set([
  "alerts.overview",
  "alerts.badge",
  "plan.review_forecasts",
  "plan.till_preview",
  "plan.closes",
  "plan.overdue",
  "stock.returnQuote",
  "stock.draftStatus",
  "stock.printDraft",
  "payment.merchant",
  "payment.get",
  "payment.pending",
  "stock.list",
  "stock.deletedProducts",
  "stock.posProducts",
  "stock.unmetSummary",
  "stock.countReport",
  "gst.profile",
  "gst.product",
  "shop.identity",
  "khata.customers",
  "khata.ledger",
  "stock.detail",
  "stock.catalogue",
  "stock.quote",
  "stock.bills",
  "stock.bill",
  "stock.csvSample",
  "stock.csvReview",
  "stock.pending",
  "plan.overview",
  "plan.suggestion",
  "plan.order",
  "plan.export",
  "plan.trends",
  "trends.salesForecast",
  "trends.predictions",
  "plan.performance",
  "plan.compare",
  "shop.weather",
  "shop.seasonal",
  "shop.reviewReminder",
  "shop.feed",
  "shop.summary",
  "shop.backup",
]);
export const GUARDED = new Set([
  "alerts.threshold",
  "plan.close_till",
  "plan.follow_up",
  "plan.supplier_refund",
  "shop.restore",
  "shared.delete",
  "stock.count",
  "stock.edit",
  "stock.deleteProduct",
  "stock.restoreProduct",
  "plan.configure",
  "plan.invoice",
  "gst.configure",
  "gst.setProduct",
  "stock.scaleLabel",
  "plan.adjust",
  "plan.clear_adjustment",
  "plan.save_trial",
]);
export class SharedError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
export function validateShopId(id) {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(id))
    throw new SharedError(
      "invalid",
      "Enter a shop code of 3 to 64 lowercase letters, numbers or hyphens.",
    );
  return id;
}
export function validateOperationId(id) {
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
  )
    throw new SharedError("invalid", "Choose a valid shared operation ID.");
  return id.toLowerCase();
}
export function validTag(tag) {
  return typeof tag === "string" && /^"[^"\r\n]{1,180}"$/.test(tag);
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, v]) => [key, canonical(v)]),
    );
  return value;
}
export async function intentDigest(action, payload) {
  // Authorization credentials are not a business parameter. Never persist a fast hash of a PIN.
  const { pin, expectedRevision, ...business } = payload;
  const content = new TextEncoder().encode(
    JSON.stringify([action, canonical(business)]),
  );
  const hash = await crypto.subtle.digest("SHA-256", content);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
