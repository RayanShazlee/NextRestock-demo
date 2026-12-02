// Product identifiers are text. Only verified, standards-equivalent camera reads may use a UPC/EAN alias.
export function matchScannedProducts(products, value, format = "") {
  if (typeof value !== "string") return [];
  const code = value.trim();
  if (!code || code.length > 256 || /[\x00-\x1f\x7f]/.test(code)) return [];
  const sameSku = (p) =>
    String(p.sku || "").toUpperCase() === code.toUpperCase();
  const sameBarcode = (p) => p.barcode && String(p.barcode) === code;
  // A typed or keyboard-wedge code carries no symbology. If one pack's SKU
  // equals another pack's barcode, offer both for explicit confirmation.
  if (!format) return products.filter((p) => sameBarcode(p) || sameSku(p));
  const barcodes = products.filter(sameBarcode);
  if (barcodes.length) return barcodes;
  const skus = products.filter(sameSku);
  if (skus.length) return skus;
  if (
    !["ean_13", "upc_a"].includes(format) ||
    !/^(?:0\d{12}|\d{12})$/.test(code)
  )
    return [];
  const ean = code.length === 12 ? "0" + code : code;
  let checksum = 0;
  for (let i = 0; i < 13; i++) checksum += Number(ean[i]) * (i % 2 ? 3 : 1);
  if (checksum % 10 !== 0) return [];
  const alias = code.length === 12 ? ean : ean.slice(1);
  return products.filter((p) => p.barcode && String(p.barcode) === alias);
}

// Shop-programmed EAN-13: seven product digits, five grams digits, check digit.
// Unconfigured labels always use the ordinary retail-code path.
export function readScaleLabel(products, value, format = "") {
  if (typeof value !== "string" || (format && format !== "ean_13")) return null;
  const code = value.trim();
  if (!/^2\d{12}$/.test(code)) return null;
  const product = products.find(p => p.unit === "kg" && p.scale_prefix === code.slice(0, 7));
  if (!product) return null;
  const checksum = Array.from(code).reduce((sum, digit, index) =>
    sum + Number(digit) * (index % 2 ? 3 : 1), 0);
  if (checksum % 10) return { error: "Invalid scale check digit. Rescan the label." };
  if (matchScannedProducts(products, code, format).some(p => p.id !== product.id))
    return { error: "This label also matches another product. Check the scale setup." };
  const grams = Number(code.slice(7, 12));
  if (!grams) return { error: "This scale label has zero weight. Reweigh the item." };
  return { product, kg: grams / 1000 };
}
