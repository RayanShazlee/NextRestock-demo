import { appleCapability } from "./apple-bridge.js";
import { copy, words } from "./operations-i18n.js";
import { imageInfo } from "./upi.js";

const formats = [
  "EAN_13",
  "EAN_8",
  "UPC_A",
  "UPC_E",
  "CODE_128",
  "CODE_39",
  "CODE_93",
  "ITF",
  "CODABAR",
];
const unavailable =
  "Camera unavailable. Choose a barcode image or use the scanner field.";
const denied =
  "Camera access was denied. Choose a barcode image or use the scanner field.";
const badImage = "Choose a PNG, JPEG or WebP image up to 12 MiB.";
const noCode = "No barcode found. Try a clearer image of the full barcode.";
let reader;

export function validReading(record) {
  const value = record?.value,
    format = record?.format;
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 256 &&
    !/[\x00-\x1f\x7f]/.test(value) &&
    typeof format === "string" &&
    formats.includes(format.toUpperCase())
  );
}

export async function decodeBarcodePixels(
  rgba,
  width,
  height,
  tryHarder = true,
) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 4000000 ||
    rgba?.length !== width * height * 4
  )
    return null;
  const { default: z } = await import("./vendor/barcode/zxing.js");
  reader ||= new z.MultiFormatReader();
  const hints = new Map([
    [
      z.DecodeHintType.POSSIBLE_FORMATS, // UPC-A uses the same bars as EAN-13 with a leading zero. Keep all thirteen
      // digits here; the catalogue matcher can try a checksum-verified UPC alias.
      formats.filter((k) => k !== "UPC_A").map((k) => z.BarcodeFormat[k]),
    ],
  ]);
  if (tryHarder) hints.set(z.DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  const pixels = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < pixels.length; i++, j += 4)
    pixels[i] = (rgba[j] + 2 * rgba[j + 1] + rgba[j + 2]) >> 2;
  try {
    const bitmap = new z.BinaryBitmap(
      new z.HybridBinarizer(new z.RGBLuminanceSource(pixels, width, height)),
    );
    const result = reader.decodeWithState(bitmap);
    const record = {
      value: result.getText(),
      format: z.BarcodeFormat[result.getBarcodeFormat()].toLowerCase(),
    };
    return validReading(record) ? record : null;
  } catch (err) {
    if (
      err instanceof z.NotFoundException ||
      err instanceof z.ChecksumException ||
      err instanceof z.FormatException
    )
      return null;
    throw err;
  } finally {
    reader.reset();
  }
}

function frame(source, width, height, limit, camera, rotate = false) {
  const h = camera ? Math.max(1, Math.round(height * 0.55)) : height;
  const scale = Math.min(1, limit / Math.max(width, h));
  const w2 = Math.max(1, Math.round(width * scale)),
    h2 = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = rotate ? h2 : w2;
  canvas.height = rotate ? w2 : h2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error(unavailable);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (rotate) {
    ctx.translate(h2, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(
    source,
    0,
    Math.floor((height - h) / 2),
    width,
    h,
    0,
    0,
    w2,
    h2,
  );
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export async function readBarcodeImage(file) {
  if (!(file instanceof Blob) || !file.size || file.size > 12 * 1024 * 1024)
    throw Error(badImage);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let info;
  try {
    info = imageInfo(bytes);
  } catch {
    throw Error(badImage);
  }
  const [mime, w, h] = info;
  if (w < 1 || h < 1 || w * h > 32000000 || Math.max(w, h) > 8192)
    throw Error(badImage);
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  try {
    const image = new Image();
    await new Promise((ok, no) => {
      image.onload = ok;
      image.onerror = () => no(Error(badImage));
      image.src = url;
    });
    for (const rotate of [false, true]) {
      for (const limit of [1100, 1900]) {
        const p = frame(
          image,
          image.naturalWidth,
          image.naturalHeight,
          limit,
          false,
          rotate,
        );
        const result = await decodeBarcodePixels(p.data, p.width, p.height);
        if (result) return result;
        if (Math.max(image.naturalWidth, image.naturalHeight) <= limit) break;
      }
    }
    throw Error(noCode);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function androidCameraPermission(signal) {
  const bridge = window.NammaFiles;
  if (!bridge) return Promise.resolve();
  if (typeof bridge.requestScannerCamera !== "function")
    return Promise.reject(Error(unavailable));
  return new Promise((resolve, reject) => {
    const done = (error) => {
      clearTimeout(timer);
      window.removeEventListener("namma-scanner-permission", received);
      signal.removeEventListener("abort", cancel);
      if (error) reject(Error(error));
      else resolve();
    };
    const received = (e) => done(e.detail?.granted === true ? "" : denied);
    const cancel = () => done(unavailable);
    const timer = setTimeout(cancel, 60000);
    window.addEventListener("namma-scanner-permission", received);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      bridge.requestScannerCamera();
    } catch {
      cancel();
    }
  });
}

// A tap starts one read. Closing, switching routes, or moving to the background releases the camera.
export function bindBarcodeCamera(c, button, onResult) {
  if (!button) return;
  button.onclick = () => {
    if (c.signal.aborted || document.querySelector("[data-barcode-scanner]"))
      return;
    const dialog = document.createElement("dialog"),
      life = new AbortController();
    dialog.dataset.barcodeScanner = "";
    dialog.className = "barcode-dialog";
    dialog.setAttribute("aria-labelledby", "barcodeScanTitle");
    dialog.innerHTML = `<div class="barcode-inner"><div class="barcode-head"><h2 id="barcodeScanTitle">${copy(c, "Scan barcode")}</h2>
      <button type="button" data-scan-close>${copy(c, "Cancel")}</button></div>
      <div class="barcode-preview" hidden><video playsinline muted autoplay aria-hidden="true"></video><i aria-hidden="true"></i></div>
      <p data-scan-message role="status">${copy(c, "Opening camera…")}</p>
      <label class="barcode-file">${copy(c, "Read barcode image")}<input data-scan-file type="file" accept="image/png,image/jpeg,image/webp"></label></div>`;
    document.body.append(dialog);
    dialog.showModal();
    const video = dialog.querySelector("video"),
      preview = video.parentElement,
      message = dialog.querySelector("[data-scan-message]");
    const file = dialog.querySelector("[data-scan-file]");
    let stream = null,
      timer = null,
      generation = 0,
      loadingPhoto = false;
    const say = (key) => {
      message.textContent = words(c, key);
    };
    const stop = () => {
      generation++;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      video.pause();
      video.srcObject = null;
      preview.hidden = true;
    };
    const close = (value) => {
      if (life.signal.aborted) return;
      stop();
      life.abort();
      window.NammaFiles?.cancelScannerCamera?.();
      dialog.close();
      dialog.remove();
      if (!c.signal.aborted && button.isConnected)
        button.focus({ preventScroll: true });
      if (value && !c.signal.aborted) onResult(value);
    };
    const listen = { signal: life.signal };
    c.signal.addEventListener("abort", () => close(), listen);
    dialog.querySelector("[data-scan-close]").onclick = () => close();
    dialog.addEventListener(
      "cancel",
      (e) => {
        e.preventDefault();
        close();
      },
      listen,
    );
    dialog.addEventListener("close", () => close(), listen);
    window.addEventListener("pagehide", () => close(), listen);
    window.addEventListener(
      "namma-scanner-stop",
      () => {
        if (!loadingPhoto) close();
      },
      listen,
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden && !loadingPhoto && stream) close();
      },
      listen,
    );
    file.addEventListener(
      "click",
      () => {
        loadingPhoto = true;
        stop();
        window.NammaFiles?.cancelScannerCamera?.();
      },
      listen,
    );
    file.addEventListener(
      "cancel",
      () => {
        loadingPhoto = false;
      },
      listen,
    );
    file.onchange = async () => {
      const photo = file.files?.[0];
      if (!photo) return;
      loadingPhoto = true;
      stop();
      file.disabled = true;
      try {
        close(await readBarcodeImage(photo));
      } catch (e) {
        if (!life.signal.aborted)
          say(e.message === badImage ? badImage : noCode);
      } finally {
        loadingPhoto = false;
        file.disabled = false;
        file.value = "";
      }
    };
    async function open() {
      const current = generation,
        active = () => !life.signal.aborted && generation === current;
      try {
        if (appleCapability("barcodeScanner")) {
          const response =
            await window.webkit.messageHandlers.marketLaneBarcode.postMessage({
              action: "scanBarcode",
            });
          if (!active()) return;
          if (response?.status === "scanned" && validReading(response)) {
            close(response);
            return;
          }
          if (response?.status === "cancelled") {
            close();
            return;
          }
          throw Error(response?.status === "denied" ? denied : unavailable);
        }
        if (!navigator.mediaDevices?.getUserMedia) throw Error(unavailable);
        await androidCameraPermission(life.signal);
        if (!active()) return;
        const acquired = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (!active() || document.hidden) {
          acquired.getTracks().forEach((t) => t.stop());
          if (active()) close();
          return;
        }
        stream = acquired;
        video.srcObject = stream;
        preview.hidden = false;
        await video.play();
        if (!active()) return;
        say("Point the camera at one product barcode.");
        const scan = async () => {
          if (!active()) return;
          try {
            if (video.videoWidth && video.videoHeight) {
              const p = frame(
                video,
                video.videoWidth,
                video.videoHeight,
                1200,
                true,
              );
              const match = await decodeBarcodePixels(
                p.data,
                p.width,
                p.height,
                false,
              );
              if (!active()) return;
              if (match) {
                close(match);
                return;
              }
            }
            if (active()) timer = setTimeout(scan, 180);
          } catch {
            if (active()) {
              stop();
              say(unavailable);
            }
          }
        };
        void scan();
      } catch (error) {
        if (active()) {
          stop();
          say(
            error.name === "NotAllowedError" || error.message === denied
              ? denied
              : unavailable,
          );
        }
      }
    }
    void open();
  };
}
