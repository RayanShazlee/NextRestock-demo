import { appleBridge } from "./apple-bridge.js";
// UPI payment requests and local QR scanning. Merchant artwork stays on this device.
import { qrcode } from "./vendor/qr/qrcode-generator.js";

const unsafeText = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufffd]/u;
const redirects = new Set(["url", "redirect", "redirect_url", "returnurl", "callback", "callbackurl"]);
const merchantKeys = new Set(["pa", "pn", "mc", "cu"]);
const paymentKeys = new Set([...merchantKeys, "am", "tr"]);
const MAX_PAISE = 999999999999;

export function normalizeUpiId(value) {
  if (typeof value !== "string" || unsafeText.test(value)) throw new Error("Enter a valid UPI ID.");
  const vpa = value.trim();
  if (vpa.length > 255 || vpa.includes("..") ||
      !/^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,61}[A-Za-z0-9])?$/.test(vpa)) {
    throw new Error("Enter a valid UPI ID, such as merchant@bank.");
  }
  return vpa.toLowerCase();
}

function payeeName(value) {
  if (value === null || value === undefined) return "";
  if (typeof value !== "string" || unsafeText.test(value)) throw new Error("Check the payee name.");
  const name = value.trim().normalize("NFC");
  if ([...name].length > 80) throw new Error("Use a payee name of 80 characters or fewer.");
  return name;
}

function merchantCode(value) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" || !/^[0-9]{4}$/.test(value)) throw new Error("Check the four-digit merchant category.");
  return value;
}

function fields(text, forPayment = false) {
  if (typeof text !== "string" || unsafeText.test(text) || text.length > (forPayment ? 2048 : 8192)) {
    throw new Error("Choose a UPI merchant payment QR.");
  }
  const match = /^upi:\/\/pay\/?\?([^#]+)$/i.exec(text.trim());
  if (!match) throw new Error("Choose a UPI merchant payment QR.");
  const decode = part => {
    let value;
    try { value = decodeURIComponent(part.replace(/\+/g, " ")); } catch { throw new Error("The QR has an invalid field."); }
    if (unsafeText.test(value)) throw new Error("The QR contains an unreadable field.");
    return value;
  };
  const result = new Map();
  for (const entry of match[1].split("&")) {
    if (!entry) continue;
    const at = entry.indexOf("=");
    const key = decode(at < 0 ? entry : entry.slice(0, at)).toLowerCase();
    const value = decode(at < 0 ? "" : entry.slice(at + 1));
    if (redirects.has(key) || (forPayment && !paymentKeys.has(key))) {
      throw new Error("Use a direct UPI payment QR without a link or callback.");
    }
    if (!(forPayment ? paymentKeys : merchantKeys).has(key)) continue;
    if (result.has(key)) throw new Error("The QR contains a repeated payment field.");
    result.set(key, value);
  }
  if (result.has("cu") && result.get("cu").toUpperCase() !== "INR") {
    throw new Error("Choose a UPI QR for payments in INR.");
  }
  return result;
}

export function parseMerchantQr(text) {
  const data = fields(text);
  return { upi_id: normalizeUpiId(data.get("pa")), payee_name: payeeName(data.get("pn")),
    merchant_code: merchantCode(data.get("mc")) };
}

export function paymentUri({ upi_id, payee_name, merchant_code, amount_paise, reference } = {}) {
  const to = normalizeUpiId(upi_id);
  const name = payeeName(payee_name);
  const code = merchantCode(merchant_code);
  if (!Number.isSafeInteger(amount_paise) || amount_paise <= 0 || amount_paise > MAX_PAISE) {
    throw new Error("Choose a positive bill amount within the payment limit.");
  }
  if (typeof reference !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(reference)) {
    throw new Error("Check the payment request reference.");
  }
  const encode = input => encodeURIComponent(input).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  const amount = Math.floor(amount_paise / 100) + "." + String(amount_paise % 100).padStart(2, "0");
  const parts = ["pa=" + encode(to)];
  if (name) parts.push("pn=" + encode(name));
  if (code) parts.push("mc=" + code);
  parts.push("tr=" + encode(reference), "am=" + amount, "cu=INR");
  return "upi://pay?" + parts.join("&");
}

function checkedUri(uri) {
  const data = fields(uri, true);
  const amount = data.get("am");
  if (!/^(?:0|[1-9][0-9]{0,9})\.[0-9]{2}$/.test(amount || "") || data.get("cu") !== "INR") {
    throw new Error("Check this payment request’s amount and currency.");
  }
  return paymentUri({ upi_id: data.get("pa"), payee_name: data.get("pn"), merchant_code: data.get("mc"),
    reference: data.get("tr"), amount_paise: Number(amount.replace(".", "")) });
}

export function paymentQrSvg(uri) {
  const symbol = qrcode(0, "M");
  symbol.addData(checkedUri(uri), "Byte");
  symbol.make();
  const size = symbol.getModuleCount();
  const extent = size + 8;
  const path = [];
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (!symbol.isDark(row, col)) { col++; continue; }
      const start = col;
      while (col < size && symbol.isDark(row, col)) col++;
      const length = col - start;
      path.push("M" + (start + 4) + " " + (row + 4) + "h" + length + "v1h-" + length + "z");
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Scan to pay this bill with UPI" ' +
    'width="320" height="320" viewBox="0 0 ' + extent + ' ' + extent + '" shape-rendering="crispEdges">' +
    '<rect width="' + extent + '" height="' + extent + '" fill="#fff"/><path fill="#000" d="' + path.join("") + '"/></svg>';
}

export function openUpiApp(uri) {
  const target = checkedUri(uri);
  if (typeof window === "undefined" || (navigator.userActivation && !navigator.userActivation.isActive)) {
    throw new Error("Tap Open UPI app to hand this request to your payment app.");
  }
  const apple = appleBridge();
  if (apple) apple.postMessage({ action: "external", url: target });
  else window.location.assign(target);
}

// Check dimensions before loading a user-selected image into the browser decoder.
export function imageInfo(bytes) {
  if (bytes.length < 30) throw new Error("The QR image is incomplete.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (start, count) => String.fromCharCode(...bytes.subarray(start, start + count));
  if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && ascii(12, 4) === "IHDR") {
    return ["image/png", view.getUint32(16), view.getUint32(20)];
  }
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8X") {
      const uint24 = i => bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16);
      return ["image/webp", 1 + uint24(24), 1 + uint24(27)];
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const sizes = view.getUint32(21, true);
      return ["image/webp", 1 + (sizes & 16383), 1 + ((sizes >>> 14) & 16383)];
    }
    if (chunk === "VP8 " && view.getUint16(23) === 0x9d01 && bytes[25] === 0x2a) {
      return ["image/webp", view.getUint16(26, true) & 16383, view.getUint16(28, true) & 16383];
    }
  }
  if (view.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 9 < bytes.length && bytes[offset] === 0xff) {
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9 || offset + 7 >= bytes.length) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return ["image/jpeg", view.getUint16(offset + 5), view.getUint16(offset + 3)];
      }
      const length = view.getUint16(offset);
      if (length < 2) break;
      offset += length;
    }
  }
  throw new Error("Choose a PNG, JPEG or WebP photo of the merchant QR.");
}

export async function readMerchantQr(file) {
  if (!(file instanceof Blob) || file.size === 0 || file.size > 12 * 1024 * 1024) {
    throw new Error("Choose a QR image up to 12 MiB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const [type, width, height] = imageInfo(bytes);
  if (width < 21 || height < 21 || width * height > 32000000 || Math.max(width, height) > 8192) {
    throw new Error("Crop the photo around the QR and try again.");
  }
  const { default: decode } = await import("./vendor/qr/jsqr.js");
  const image = new Image();
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("The selected photo could not be opened."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    const sourceSide = Math.max(image.naturalWidth, image.naturalHeight);
    for (const limit of [1000, 2000]) {
      const scale = Math.min(1, limit / sourceSide);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("This device could not read a QR image.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" });
      if (found?.data) return parseMerchantQr(found.data);
      if (scale === 1) break;
    }
    throw new Error("No readable QR found. Crop around the full code, or enter the UPI ID.");
  } finally { URL.revokeObjectURL(url); }
}
