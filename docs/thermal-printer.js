import { receiptPrintRequest } from "./receipt.js";
// Browser transports for a printer the cashier explicitly selects. Streamlit uses this
// module verbatim with the same receiptPrintRequest projection as the portable counter.
const thermalProfiles = [
  ["000018f0-0000-1000-8000-00805f9b34fb", "00002af1-0000-1000-8000-00805f9b34fb"],
  ["e7810a71-73ae-499d-8c15-faa9aef0c3f2", "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f"],
];
const baudRates = [9600, 19200, 38400, 57600, 115200];
const incompatible = "The printer could not accept the receipt. Check its power, connection and ESC/POS compatibility.";
const interrupted = "Printing was interrupted. Check the paper before sending the receipt again.";
const systemPrint = "Choose system printing to preserve the lettering on this receipt.";

function safeThermalText(value) {
  const text = String(value).normalize("NFKD")
    .replace(/[\p{Cc}\p{Cf}\p{Z}]+/gu, " ")
    .replace(/\p{M}+/gu, "")
    .replace(/₹/g, "Rs").replace(/×/g, "x")
    .replace(/[‐‑‒–—−]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();
  if (/[^ -~]/.test(text)) throw new Error(systemPrint);
  return text;
}

// All dynamic bytes are printable ASCII. Only the fixed ESC @ prologue and generated
// line feeds can act as commands, even if a product name contains a control sequence.
export function thermalBytes(request) {
  const {paper, receipt:source, labels = {}, language = "en"} = JSON.parse(request);
  // Validate the customer-only financial projections before formatting or opening a printer.
  const bill = source?.gst || source?.settlement || source?.pricing || source?.shop_name || source?.customer_name ? JSON.parse(receiptPrintRequest(source,{paper})).receipt : source;
  const tender = bill?.settlement;
  if (!["en","hi","fr","es","en-IN","hi-Latn"].includes(language)) throw new Error(systemPrint);
  const unpaid = bill?.document_type === "unpaid_bill";
  const fromRequest = unpaid && Object.hasOwn(bill, "request_number");
  const id = unpaid ? (fromRequest ? bill.request_number : bill.draft_number) : bill?.id;
  if (!["58","80"].includes(paper) || !Number.isSafeInteger(id) || id < 1 ||
      !Array.isArray(bill.lines) || !bill.lines.length || bill.lines.length > 4000) throw new Error(incompatible);
  if (unpaid) {
    if (fromRequest === Object.hasOwn(bill,"draft_number") || bill.payment_method !== "unpaid" || !bill.reference?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(bill.day) ||
        ["id","revenue","refunds","payment_reference","paid","status","state","upi_request_id","bank_reference","payment_status","request_status"].some(key => key in bill)) throw new Error(incompatible);
  } else if (bill.document_type != null || !["cash","upi","credit","split"].includes(bill.payment_method) || (["credit","split"].includes(bill.payment_method) && !tender) ||
      ["amount_due","draft_number","request_number"].some(key => key in bill) || bill.paid === false ||
      (bill.payment_method === "upi" && !bill.payment_reference?.trim()) ||
      [bill.status,bill.state,bill.payment_status,bill.request_status].some(value => value != null && !["saved","paid","confirmed","issued"].includes(value)) ||
      !Array.isArray(bill.refunds) || bill.refunds.length > 4000) throw new Error(incompatible);
  const columns = paper === "58" ? 32 : 42;
  const lines = [];
  let length = 2;
  function line(text) {
    length += text.length + 1;
    if (length > 512 * 1024) throw new Error("Choose system printing for a receipt this long.");
    lines.push(text);
  }
  function row(value, align) {
    let rest = safeThermalText(value);
    while (rest.length > columns) {
      const space = rest.lastIndexOf(" ", columns);
      const end = space > 0 ? space : columns;
      line(rest.slice(0,end)); rest = rest.slice(end).trimStart();
    }
    if (!rest) return;
    const indent = align === "right" ? columns - rest.length : align === "center" ? Math.floor((columns - rest.length)/2) : 0;
    line(" ".repeat(indent) + rest);
  }
  function paise(amount) {
    const value = Math.round(amount * 100);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(value)) throw new Error(incompatible);
    return value;
  }
  const money = n => "Rs " + (paise(n) / 100).toFixed(2);
  const label = key => labels[key] || key;
  row(bill.shop_name || "NextRestock","center");
  row(label(unpaid ? "UNPAID" : bill.practice ? "Practice receipt" : tender?.credit_paise ? "Account sale" : "Payment receipt"),"center");
  const refundedPaise=(bill.refunds || []).reduce((n,r)=>n+paise(r.revenue),0);
  const collected=tender ? tender.total_paise-refundedPaise-tender.due_paise : 0;
  if (tender && !unpaid && collected<0) throw new Error(incompatible);
  const mark = tender?.due_paise ? (collected ? "PART PAID" : "ON CREDIT") :
    tender?.credit_paise ? "SETTLED" : "PAID";
  if (!unpaid || bill.practice) row(label(unpaid ? "Practice receipt" : mark),"center");
  row(fromRequest ? label("Payment request #") + id : label(unpaid ? "Draft" : "Bill") + " #" + id);
  row(label("Date") + ": " + bill.day); row(label("Bill reference") + ": " + bill.reference);
  const named=bill.customer_name || tender?.customer_name;
  if (named) row(label("Customer")+": "+named);
  if (bill.due_date && (unpaid || tender?.due_paise)) {
    if (bill.original_due_date && bill.original_due_date!==bill.due_date) row(label("Original due date")+": "+bill.original_due_date);
    row(label("Payment due date")+": "+bill.due_date);
  }
  line("-".repeat(columns));
  let total = 0;
  for (const item of bill.lines) {
    if (!Number.isFinite(item.qty) || item.qty <= 0) throw new Error(incompatible);
    if (unpaid && !bill.pricing) {
      const weight = Math.round(item.qty * 1000);
      const price = paise(item.unit_price), lineTotal = paise(item.revenue);
      if (!Number.isSafeInteger(weight) || item.qty !== weight / 1000 ||
          item.unit_price !== price / 100 || item.revenue !== lineTotal / 100 ||
          BigInt(lineTotal) !== (BigInt(weight) * BigInt(price) + 500n) / 1000n) throw new Error(incompatible);
    }
    row(item.product_name); row(item.pack_size); row(item.qty + (item.unit ? " " + item.unit : "") + " x " + money(item.unit_price));
    if (item.discount_paise) row(label("Discount")+" "+item.discount_bp/100+"%: -"+money(item.discount_paise/100));
    row(money(item.revenue),"right"); total += paise(item.revenue);
  }
  const amount = unpaid ? bill.amount_due : bill.revenue;
  if (!Number.isSafeInteger(total) || total+(bill.pricing?.rounding_paise||0) !== paise(amount) || (unpaid && amount !== paise(amount)/100)) throw new Error(incompatible);
  line("-".repeat(columns));
  const value = (title,minor) => row(label(title)+": "+money(minor/100));
  if (bill.pricing?.round_total || bill.pricing?.discount_paise) {
    value("Subtotal before discounts",bill.pricing.gross_paise);
    if (bill.pricing.discount_paise) row(label("Total discount")+": -"+money(bill.pricing.discount_paise/100));
    if (bill.pricing.round_total) row(label("Round off")+": "+(bill.pricing.rounding_paise<0 ? "-" : "")+money(Math.abs(bill.pricing.rounding_paise)/100));
  }
  if (tender) {
    value("Bill total",tender.total_paise);
    value(unpaid ? "Cash to collect":"Cash at checkout",tender.cash_paise);
    value(unpaid ? "UPI requested":"UPI at checkout",tender.upi_paise);
    if (tender.credit_paise) {
      value("On customer credit",tender.credit_paise);
    }
    if (!unpaid) {
      value("Collected at checkout",tender.cash_paise+tender.upi_paise);
      if(tender.credit_paise) value("Received to date",collected);
      if (tender.due_paise) value("Still due on this bill",tender.due_paise);
    }
  }
  if (unpaid || !tender) row(label(unpaid ? "Amount due" : "Amount received") + ": " + money(amount));
  if (unpaid) row(label("No payment collected."));
  else if (!tender) row(label("Payment") + ": " + (bill.payment_method === "upi" ? "UPI" : label("Cash")));
  if (bill.payment_reference && (bill.payment_method==="upi" || tender?.upi_paise)) row(label("Payment reference") + ": " + bill.payment_reference);
  if (bill.gst) {
    const g=bill.gst;
    line("-".repeat(columns));
    row(label({tax_invoice:"Tax invoice",bill_of_supply:"Bill of supply",invoice_cum_bill_of_supply:"Invoice-cum-bill of supply"}[g.kind]),"center");
    row(g.number); row(g.legal_name); row(g.address); row("GSTIN "+g.gstin);
    row(label("Place of supply")+": "+g.state); row(label("Reverse charge: No"));
    const taxLine = item => {
      row(item.name);
      row("HSN "+item.hsn+" - GST "+(item.rate_bp/100)+"%");
      value(item.rate_bp?"Value before GST":"Exempt / nil-rated value",item.taxable_paise);
      if (item.rate_bp) {
        value("CGST "+(item.rate_bp/200)+"%",item.cgst_paise);
        value("SGST "+(item.rate_bp/200)+"%",item.sgst_paise);
      }
    };
    for (const item of g.lines) taxLine(item);
    value("Value before GST (including exempt goods)",g.taxable_paise);
    value("Total CGST",g.cgst_paise);value("Total SGST",g.sgst_paise);
    value("Invoice total including GST",g.gross_paise);
    row(label("Authorised signature")+" __________");
    if (g.returns.length) {
      row(label("Tax included in recorded returns"));
      for (const r of g.returns) {row(r.day+" "+money(r.gross_paise/100)); taxLine(r);}
      row(label("Original invoice totals are unchanged. Issue any required GST credit note separately."));
    }
  }
  let refunded = 0;
  for (const item of bill.refunds || []) {
    row(label("Return") + ": " + item.product_name); row(item.day + "  " + label("Qty") + " " + item.qty);
    row("-" + money(item.revenue), "right"); refunded += paise(item.revenue);
    if (item.rounding_paise) row(label("Rounding included in refund")+": "+(item.rounding_paise<0?"-":"")+money(Math.abs(item.rounding_paise)/100));
  }
  if (refunded > paise(amount)) throw new Error(incompatible);
  if (bill.refunds?.length) {
    row(label("Refunded") + ": " + money(refunded / 100)); row(label(tender ? "Net bill after returns" : "Net paid") + ": " + money((paise(amount) - refunded) / 100));
  }
  return new TextEncoder().encode("\x1b@" + lines.join("\n") + "\n\n\n");
}

export function thermalTransports(view = globalThis.window) {
  if (!view?.isSecureContext || view.NammaFiles || view.webkit?.messageHandlers?.marketLane) return [];
  const nav = view.navigator;
  const policy = view.document?.permissionsPolicy || view.document?.featurePolicy;
  const allowed = (name) => !policy?.allowsFeature || policy.allowsFeature(name);
  return [nav.serial?.requestPort && allowed("serial") && "serial",
    nav.bluetooth?.requestDevice && allowed("bluetooth") && "ble"].filter(Boolean);
}

export function chooseThermalPrinter(type, nav = navigator) {
  if (type === "serial") return nav.serial.requestPort();
  if (type === "ble") return nav.bluetooth.requestDevice({filters:thermalProfiles.map(([service])=>({services:[service]}))});
  throw new Error(incompatible);
}

function waitThermal(op, signal, onLateSuccess) {
  return new Promise((resolve,reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer); signal.removeEventListener("abort", cancel);
      callback(value);
    };
    const cancel = () => finish(reject, new Error(interrupted));
    const timer = setTimeout(cancel, 12000);
    signal.addEventListener("abort", cancel, {once:true});
    if (signal.aborted) cancel();
    Promise.resolve(op).then(value => {
      if (settled) { if (onLateSuccess) Promise.resolve().then(()=>onLateSuccess(value)).catch(()=>{}); }
      else finish(resolve,value);
    }, error => finish(reject,error));
  });
}

// A write error after any bytes were offered is ambiguous. Never retry automatically.
export async function sendThermalReceipt(type, device, bytes, {baudRate=9600,signal}={}) {
  signal ||= new AbortController().signal;
  let attempted = false, writer, connected = false;
  const active = () => { if (signal.aborted) throw new Error(interrupted); };
  const checkWrite = async (write) => { active(); attempted = true; await waitThermal(write(),signal); };
  try {
    active();
    if (type === "serial") {
      if (!baudRates.includes(baudRate)) throw new Error(incompatible);
      await waitThermal(device.open({baudRate, dataBits:8, stopBits:1, parity:"none", flowControl:"none"}),signal,()=>device.close());
      connected = true; active();
      writer = device.writable.getWriter();
      for (let i=0; i<bytes.length; i+=512) await checkWrite(()=>writer.write(bytes.subarray(i,i+512)));
      await waitThermal(writer.close(),signal);
    } else if (type === "ble") {
      const server = await waitThermal(device.gatt.connect(),signal,()=>device.gatt.disconnect());
      connected = true; active();
      const services = await waitThermal(server.getPrimaryServices(),signal);
      let characteristic, acknowledged = false;
      for (const [serviceID, writeID] of thermalProfiles) {
        const service=services.find(s=>s.uuid.toLowerCase()===serviceID);
        if (!service) continue;
        active();
        let candidate;
        try {candidate=await waitThermal(service.getCharacteristic(writeID),signal);}
        catch (error) {if (error.name==="NotFoundError") continue;throw error;}
        acknowledged=Boolean(candidate.properties.write && typeof candidate.writeValueWithResponse==="function");
        if (acknowledged || (candidate.properties.writeWithoutResponse && typeof candidate.writeValueWithoutResponse==="function")) {
          characteristic=candidate;break;
        }
      }
      if (!characteristic) throw new Error(incompatible);
      for (let i=0; i<bytes.length; i+=20) {
        const chunk = bytes.subarray(i,i+20);
        await checkWrite(()=>acknowledged ? characteristic.writeValueWithResponse(chunk) : characteristic.writeValueWithoutResponse(chunk));
        if (!acknowledged) await new Promise(resolve=>setTimeout(resolve,20));
      }
    } else throw new Error(incompatible);
  } catch (error) {
    if (writer) { try { void Promise.resolve(writer.abort(error)).catch(()=>{}); } catch {} }
    throw new Error(attempted ? interrupted : incompatible);
  } finally {
    if (writer) { try { writer.releaseLock(); } catch {} }
    if (connected) {
      if (type === "ble") { try { device.gatt.disconnect(); } catch {} }
      else {
        try { await waitThermal(device.close(),new AbortController().signal); }
        catch { throw new Error(attempted ? interrupted : incompatible); }
      }
    }
  }
}

export function mountWebPrinter(parent, getRequest, translate, signal, verifyRequest) {
  const view = parent?.ownerDocument?.defaultView;
  if (!view) return ()=>{};
  const methods = thermalTransports(view);
  parent.replaceChildren();
  if (!methods.length) return ()=>{};
  const doc=parent.ownerDocument;
  const t=(key,values={})=>translate(key,values);
  function element(tag, container, text) {
    const node=doc.createElement(tag);
    if (text) node.textContent=text;
    container.appendChild(node);
    return node;
  }
  // Do not offer a plain-text device for lettering the receipt needs to preserve.
  // System printing/PDF remains available in the surrounding receipt card.
  try { thermalBytes(getRequest()); }
  catch (error) {
    if ([systemPrint, "Choose system printing for a receipt this long."].includes(error.message)) {
      element("p",parent,t(error.message));
    }
    return ()=>{};
  }
  const details=element("details",parent);
  element("summary",details,t("Direct thermal printing"));
  const controls=element("div",details);
  controls.className="stack thermal-options";
  const field=(key) => {
    const label=element("label",controls,t(key)+" ");
    const select=element("select",label);
    select.setAttribute("aria-label",t(key));
    return select;
  };
  const method=field("Connection");
  for (const type of methods) {
    const option=element("option",method,type==="serial" ? t("USB or paired serial printer") : t("Bluetooth receipt printer"));
    option.value=type;
  }
  const rate=field("Baud rate");
  for (const baudRate of baudRates) element("option",rate,String(baudRate)).value=String(baudRate);
  const choose=element("button",controls,t("Choose printer"));
  const send=element("button",controls,t("Send receipt"));
  const cancel=element("button",controls,t("Cancel"));
  for (const btn of [choose,send,cancel]) btn.type="button";
  choose.dataset.thermalChoose="";send.dataset.thermalSend="";cancel.dataset.thermalCancel="";
  const status=element("p",controls);
  status.setAttribute("role","status");
  status.setAttribute("aria-live","polite");
  let pending=null, selected=null, controller=null, disposed=false;
  function state(message="") {
    const busy=Boolean(controller || pending);
    method.disabled=rate.disabled=busy || Boolean(selected);
    rate.parentElement.hidden=method.value!=="serial";
    choose.hidden=Boolean(selected);choose.disabled=busy;
    send.hidden=!selected;send.disabled=busy;
    cancel.hidden=!selected;cancel.disabled=Boolean(controller?.signal.aborted);
    status.textContent=message;
  }
  method.onchange=()=>state();
  choose.onclick=async()=>{
    if (disposed || pending || controller || selected) return;
    try {
      const request=getRequest();
      const bytes=thermalBytes(request);  // Reject unsupported lettering before any system picker opens.
      pending=chooseThermalPrinter(method.value,view.navigator);
      state();
      const device=await pending;
      if (disposed) return;
      const {paper,receipt}=JSON.parse(request);
      selected={device,request,bytes,method:method.value,baudRate:Number(rate.value)};
      pending=null;
      const label=method.value==="ble" ? (device.name || t("Bluetooth receipt printer")) : t("USB or paired serial printer");
      const confirm = receipt.document_type === "unpaid_bill" ? t("Print unpaid bill") + " · " +
        (receipt.request_number ? t("Payment request #") + receipt.request_number : t("Draft") + " #" + receipt.draft_number) :
        t("Print bill #{bill}?",{bill:receipt.id});
      state(confirm+" "+t("{paper} mm · {printer}. Only the customer receipt will be sent.",{paper,printer:label}));
      send.focus();
    } catch (error) {
      pending=null;
      if (!disposed) state(error?.name==="NotFoundError" || error?.name==="AbortError" ? "" :
        t(error?.message===systemPrint || error?.message==="Choose system printing for a receipt this long." ? error.message : incompatible));
    }
  };
  send.onclick=async()=>{
    if (disposed || controller || !selected) return;
    const job=selected;
    if (job.request!==getRequest()) { selected=null;state(t("Choose printer"));return; }
    controller=new AbortController();
    const sending=controller;
    const perform=async()=>{
      let bytes = job.bytes;
      if (verifyRequest) {
        const verified = await verifyRequest();
        if (disposed || sending.signal.aborted || !verified) return false;
        // The same draft may now be a saved paid sale. Encode the verified document at send time.
        if (verified !== job.request) bytes = thermalBytes(verified);
      }
      await sendThermalReceipt(job.method,job.device,bytes,{signal:sending.signal,baudRate:job.baudRate});
      return true;
    };
    state(t(JSON.parse(job.request).receipt.document_type === "unpaid_bill" ? "Print unpaid bill" : "Sending the saved receipt…"));
    let message;
    try {
      if (view.navigator.locks?.request) {
        if (!await view.navigator.locks.request("market-lane-thermal-printer",{ifAvailable:true},lock=>{
          if (!lock) throw new Error("Another receipt is being sent.");
          return perform();
        })) return;
      } else if (!await perform()) return;
      message=t("Receipt data sent. Check the printed copy before printing again.");
    } catch (error) {
      message=t([incompatible,interrupted,systemPrint,"Another receipt is being sent."].includes(error.message) ? error.message : incompatible);
    } finally {
      controller=null;selected=null;
      if (!disposed) {state(message);choose.focus();}
    }
  };
  cancel.onclick=()=>{
    if (controller) {controller.abort();cancel.disabled=true;return;}
    selected=null;state();choose.focus();
  };
  const reset=()=>{if (!controller && !pending && !disposed) {selected=null;state();}};
  details.ontoggle=()=>{if (!details.open && controller) controller.abort();};
  const hidden=()=>{if (doc.hidden && controller) controller.abort();};
  const stop=()=>{controller?.abort();};
  function dispose() {
    disposed=true;selected=null;stop();
    doc.removeEventListener("visibilitychange",hidden);
    view.removeEventListener("pagehide",stop);
    signal?.removeEventListener("abort",dispose);
  }
  doc.addEventListener("visibilitychange",hidden);
  view.addEventListener("pagehide",stop);
  signal?.addEventListener("abort",dispose,{once:true});
  state();
  return Object.assign(dispose,{reset});
}
