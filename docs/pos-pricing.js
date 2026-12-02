// Prices and tax come from the stock book. The counter stores only the cashier's choices.
const digitZeros = Array.from("٠۰०০੦૦୦௦౦೦൦", digit => digit.codePointAt(0));

export function discountBasisPoints(value) {
  const text = String(value ?? "").normalize("NFKC").trim().replace(/[,٫]/, ".")
    .replace(/[٠-٩۰-۹०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/gu, digit => {
      const code = digit.codePointAt(0);
      return String(code - digitZeros.find(start => code >= start && code < start + 10));
    });
  if (!text) return 0;
  if (!/^(?:\d{1,3}(?:\.\d{0,2})?|\.\d{1,2})$/.test(text))
    throw Error("Enter a discount from 0 to 100% with up to two decimal places.");
  const [whole, fraction = ""] = text.split(".");
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (basisPoints > 10000)
    throw Error("Enter a discount from 0 to 100% with up to two decimal places.");
  return basisPoints;
}

export function pricingOptionsFromQuote(quote) {
  const discounts = {};
  for (const line of quote.lines ?? []) {
    const pid = line.id ?? line.product_id;
    if (line.discount_bp > 0) discounts[pid] = line.discount_bp;
  }
  return {discounts_bp: discounts, round_total: quote.pricing?.round_total === true};
}

export function pricingCommit(quote) {
  const options = pricingOptionsFromQuote(quote);
  if (!options.round_total && !Object.keys(options.discounts_bp).length)
    return quote.quote_key ? {quote_key:quote.quote_key} : {};
  if (!quote.quote_key) throw Error("Refresh stock & prices");
  return {...options, quote_key:quote.quote_key};
}

export function pricingRows(pricing) {
  if (!pricing || (!pricing.discount_paise && !pricing.round_total)) return [];
  const rows = [];
  if (pricing.discount_paise)
    rows.push(["Subtotal before discounts", pricing.gross_paise], ["Total discount", -pricing.discount_paise]);
  if (pricing.round_total) {
    rows.push(["Before rounding", pricing.net_paise], ["Round off", pricing.rounding_paise]);
  }
  return rows;
}

// Tax is already included in merchandise prices. A configured nil-rated item has genuine zeros.
export function inclusiveTaxRows(tax) {
  if (!tax) return [];
  return [["CGST", tax.cgst_paise, true], ["SGST", tax.sgst_paise, true]];
}

export async function repeatBasket(c, record, isRequest = false) {
  const catalogue = await c.call("stock.draftStatus", {include_products:true});
  const current = await c.call(isRequest ? "payment.get" : "stock.bill",
    isRequest ? {id:record.id} : {bill_id:record.id});
  if (current.reference !== record.reference || (isRequest && current.status !== "cancelled"))
    throw Error(c.tr("This shop changed. Refresh Billing."));
  const products = new Map(catalogue.items.map(p => [p.id,p]));
  const rows = current.lines.map(line => {
    const id = line.id ?? line.product_id;
    const product = products.get(id);
    if (!product || product.unit !== line.unit || product.pack_size !== line.pack_size)
      throw Error(c.tr("This product or pack is no longer available."));
    return [id,line.qty];
  });
  // Check stock at today's prices first. Eligibility changes are resolved on the new draft.
  await c.call("stock.quote", {lines:rows});
  if (c.signal.aborted) return;
  c.state.reuseBasket = Object.fromEntries(rows);
  c.state.reusePricing = pricingOptionsFromQuote(current);
  c.state.reuseEpoch = catalogue.epoch;
  c.state.billTab = "counter";
  delete c.state.references?.sale;
  await c.render();
}
