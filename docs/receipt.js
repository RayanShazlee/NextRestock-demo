// Standalone receipt renderer shared by the browser counter and the Mac print component.
const styles = `
.nm-rcpt-paper,.nm-rcpt-paper *{box-sizing:border-box!important}
.nm-rcpt-paper{all:initial;display:block;--nm-rcpt-width:58mm;width:min(100%,var(--nm-rcpt-width));margin:0 auto;padding:3mm 2.5mm 4mm;background:white;color:black;text-align:start;overflow-wrap:anywhere;font:10pt/1.38 "Namma Receipt Script",Arial,Helvetica,sans-serif;font-variant-numeric:tabular-nums}
.nm-rcpt-paper.nm-rcpt-wide{--nm-rcpt-width:80mm;padding-left:4mm;padding-right:4mm}
.nm-rcpt-paper header,.nm-rcpt-paper section,.nm-rcpt-paper footer{display:block;position:static;margin:0;padding:0;background:transparent;color:inherit;border:0}
.nm-rcpt-paper .nm-rcpt-title,.nm-rcpt-paper .nm-rcpt-subtitle,.nm-rcpt-paper .nm-rcpt-copy{margin:0;text-align:center;color:black;letter-spacing:normal;line-height:1.22}
.nm-rcpt-paper .nm-rcpt-title{font-size:15pt;font-weight:750}
.nm-rcpt-paper .nm-rcpt-subtitle{margin:.7mm 0 2.5mm;font-size:10pt;font-weight:600}
.nm-rcpt-paper .nm-rcpt-copy{font-weight:bold;font-size:10pt;margin:0 0 2mm}
.nm-rcpt-paper dl,.nm-rcpt-paper dt,.nm-rcpt-paper dd,.nm-rcpt-paper p{margin:0;padding:0;font:inherit}
.nm-rcpt-paper .nm-rcpt-pair{display:flex;align-items:baseline;justify-content:space-between;gap:2mm}
.nm-rcpt-paper .nm-rcpt-pair>*{min-width:0}
.nm-rcpt-paper .nm-rcpt-pair>dd{text-align:end}
.nm-rcpt-paper section{border-top:.25mm dashed black;padding-top:1.8mm;margin-top:2mm}
.nm-rcpt-paper .nm-rcpt-row{display:block;break-inside:avoid;page-break-inside:avoid;margin:.8mm 0 1.5mm}
.nm-rcpt-paper .nm-rcpt-name{font-weight:700}
.nm-rcpt-paper .nm-rcpt-detail{font-size:9pt}
.nm-rcpt-paper .nm-rcpt-amount{flex:none;white-space:nowrap;font-weight:650}
.nm-rcpt-paper .nm-rcpt-total{font-weight:bold;font-size:12pt}
.nm-rcpt-paper .nm-rcpt-label{font-size:10pt;font-weight:700;margin:0 0 1.2mm}
.nm-rcpt-paper .nm-rcpt-reference{display:block;margin:.7mm 0}.nm-rcpt-paper .nm-rcpt-reference dt{font-size:9pt}.nm-rcpt-paper .nm-rcpt-reference dd{text-align:start;font-weight:650}
.nm-rcpt-paper .nm-rcpt-final{break-inside:avoid;page-break-inside:avoid}
`;

// Paper uses the same bundled, OFL-licensed Indian-script fonts on all counter types.
// The explicit ranges allow a receipt to mix shop-entered names in several scripts.
function receiptFontRules(host) {
  const dir = host === "mac" ? "./app/static/fonts/" : "./fonts/";
  const scripts = {
    devanagari:"U+0900-097F", bengali:"U+0980-09FF", gurmukhi:"U+0A00-0A7F",
    gujarati:"U+0A80-0AFF", odia:"U+0B00-0B7F", tamil:"U+0B80-0BFF",
    telugu:"U+0C00-0C7F", kannada:"U+0C80-0CFF", malayalam:"U+0D00-0D7F",
    arabic:"U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF",
  };
  return Object.entries(scripts).flatMap(([name,range]) => ["regular","bold"].map(weight =>
    '@font-face{font-family:"Namma Receipt Script";src:url("'+dir+'noto-'+name+'-'+weight+'.woff2") format("woff2");'+
    'font-weight:'+(weight === "regular" ? "100 549" : "550 1000")+';font-style:normal;unicode-range:'+range+'}'
  )).join("\n");
}

const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = value => String(value).replace(/[&<>"']/g, ch => escapes[ch]);

function fail() { throw new Error("Choose a saved, paid bill to print a receipt."); }
function word(value, required = false) {
  if (value != null && typeof value !== "string") fail();
  const result = (value ?? "").trim();
  if (required && !result) fail();
  return result;
}
function businessDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail();
  return value;
}
function amount(value, positive = false) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (positive && !value)) fail();
  return value;
}
function settings(options = {}) {
  const paper = String(options.paper ?? "58");
  if (paper !== "58" && paper !== "80") throw new Error("Choose 58 mm or 80 mm paper.");
  return { paper, practice: options.practice === true || ["sample", "example", "showcase"].includes(options.workspace) };
}

function unpaidError() { throw new Error("Review the current basket before printing an unpaid bill."); }

function scaledInteger(value, factor) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) unpaidError();
  const scaled = Math.round(value * factor);
  if (!Number.isSafeInteger(scaled) || value !== scaled / factor) unpaidError();
  return BigInt(scaled);
}

// Read only the documented checkout allocation; arbitrary account or shop data never enters print.
function receiptSettlement(value, total, method, pending = false) {
  if (!value) {
    if (method === "split" || method === "credit") fail();
    return null;
  }
  const keys = ["cash_paise","upi_paise","credit_paise","total_paise","due_paise"];
  if (keys.some(k => !Number.isSafeInteger(value[k]) || value[k]<0)) fail();
  const {cash_paise,upi_paise,credit_paise,total_paise,due_paise}=value;
  const amounts=[cash_paise,upi_paise,credit_paise];
  if (total_paise!==total || amounts.reduce((sum,v)=>sum+v,0)!==total || due_paise>credit_paise) fail();
  const computed=amounts.filter(n=>n>0).length>1 ? "split" : credit_paise ? "credit" : upi_paise ? "upi" : "cash";
  if (!pending && method!==computed) fail();
  if (!credit_paise && computed!=="split") return null;
  return {total_paise,cash_paise,upi_paise,credit_paise,due_paise,
    customer_name:credit_paise ? word(value.customer_name,true) : ""};
}

// Print a snapshot of this bill only. A named buyer's directory entry stays private.
function receiptIdentity(source) {
  const identity = {};
  for (const [key, raw] of [["shop_name", source.shop_name],
                            ["customer_name", source.customer_name ?? source.customer?.name]]) {
    if (raw==null || raw==="") continue;
    if (typeof raw!=="string" || !raw.trim() || [...raw].length>(key==="shop_name"?64:100) || /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(raw)) fail();
    identity[key]=raw.trim();
  }
  for (const key of ["original_due_date","due_date"]) {
    if (source[key]) identity[key]=businessDate(source[key]);
  }
  return identity;
}

const receiptLinePriceKeys=["gross_paise","discount_bp","discount_paise","net_paise"];
function linePriceDetails(line) {
  return Object.fromEntries(receiptLinePriceKeys.filter(k=>Object.hasOwn(line,k)).map(k=>[k,line[k]]));
}
function checkedPricing(bill, total) {
  if (bill.pricing==null) {
    if (bill.lines.some(l=>l.discount_paise>0 || l.discount_bp>0)) fail();
    return null;
  }
  const p=bill.pricing;
  if (typeof p.round_total!=="boolean" || !Number.isSafeInteger(p.rounding_paise)) fail();
  let gross=0n, discount=0n;
  for (const line of bill.lines) {
    const qty=scaledInteger(line.qty,1000), unit=scaledInteger(line.unit_price,100);
    const original=(qty*unit+500n)/1000n;
    if (receiptLinePriceKeys.some(k=>!Number.isSafeInteger(line[k]) || line[k]<0) || line.discount_bp>10000) fail();
    const saving=(original*BigInt(line.discount_bp)+5000n)/10000n;
    if (BigInt(line.gross_paise)!==original || BigInt(line.discount_paise)!==saving ||
        BigInt(line.net_paise)!==original-saving || scaledInteger(line.revenue,100)!==original-saving) fail();
    gross+=original; discount+=saving;
  }
  const net=gross-discount, payable=p.round_total ? ((net+50n)/100n)*100n : net;
  const expected={gross_paise:gross,discount_paise:discount,net_paise:net,rounding_paise:payable-net,total_paise:payable};
  for (const [key,value] of Object.entries(expected)) {
    if (!Number.isSafeInteger(p[key]) || BigInt(p[key])!==value) fail();
  }
  if (scaledInteger(total,100)!==payable) fail();
  return {...Object.fromEntries(Object.keys(expected).map(k=>[k,p[k]])),round_total:p.round_total};
}

function printableUnpaid(bill, practice) {
  const fromRequest = Object.hasOwn(bill, "request_number");
  const number = fromRequest ? bill.request_number : bill.draft_number;
  if (bill.gst != null || bill.payment_method !== "unpaid" ||
      fromRequest === Object.hasOwn(bill, "draft_number") || !Number.isSafeInteger(number) || number < 1 ||
      !Array.isArray(bill.lines) || !bill.lines.length ||
      ["id", "revenue", "refunds", "paid", "payment_reference", "status", "state",
       "upi_request_id", "bank_reference", "payment_status", "request_status"].some(key => key in bill)) unpaidError();
  const due = scaledInteger(bill.amount_due, 100);
  const pricing=checkedPricing(bill,bill.amount_due);
  let sum = 0n;
  const lines = bill.lines.map(line => {
    const qty = scaledInteger(line.qty, 1000);
    const price = scaledInteger(line.unit_price, 100);
    const subtotal = scaledInteger(line.revenue, 100);
    // Checkout rounds each weight × price to the nearest paise, with halves rounded up.
    if (!qty || (!pricing && subtotal !== (qty * price + 500n) / 1000n)) unpaidError();
    sum += subtotal;
    return {...(pricing?linePriceDetails(line):{}), product_name:word(line.product_name, true), pack_size:word(line.pack_size),
      unit:word(line.unit), qty:line.qty, unit_price:line.unit_price, revenue:line.revenue};
  });
  if (sum+BigInt(pricing?.rounding_paise||0) !== due) unpaidError();
  const pendingSettlement=receiptSettlement(bill.settlement, Number(due), "unpaid", true);
  return {...receiptIdentity(bill), ...(pricing?{pricing}:{}), document_type:"unpaid_bill", payment_method:"unpaid", ...(fromRequest ? {request_number:number} : {draft_number:number}),
    reference:word(bill.reference, true), day:businessDate(bill.day), amount_due:bill.amount_due,
    practice:practice || bill.practice === true, lines, ...(pendingSettlement?{settlement:pendingSettlement}:{})};
}

export function unpaidBill(quote, {reference, number, day, practice = false}) {
  if (!Array.isArray(quote?.lines)) unpaidError();
  return printableUnpaid({document_type:"unpaid_bill", payment_method:"unpaid", draft_number:number,
    ...receiptIdentity(quote), pricing:quote.pricing, reference, day, amount_due:quote.total, lines:quote.lines.map(line => ({
      ...linePriceDetails(line),
      product_name:line.name, pack_size:line.pack_size, unit:line.unit, qty:line.qty,
      unit_price:line.price, revenue:line.subtotal,
    }))}, practice === true);
}

export function unpaidRequest(request) {
  if (request?.status !== "pending" || request.bill_id != null || request.bank_reference ||
      request.verified_at || !Number.isSafeInteger(request.amount_paise) || request.amount_paise <= 0 ||
      !Array.isArray(request.lines) || !request.created_at) unpaidError();
  const created = new Date(request.created_at);
  if (!Number.isFinite(created.getTime()) || (request.settlement && request.settlement.upi_paise !== request.amount_paise)) unpaidError();
  const day = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Kolkata", year:"numeric", month:"2-digit", day:"2-digit"}).format(created);
  return printableUnpaid({document_type:"unpaid_bill", payment_method:"unpaid", request_number:request.id,
    ...receiptIdentity(request), pricing:request.pricing, reference:request.reference, day, amount_due:(request.settlement?.total_paise ?? request.amount_paise) / 100,
    settlement:request.settlement, lines:request.lines.map(line => ({
      ...linePriceDetails(line),
      product_name:line.name, pack_size:line.pack_size, unit:line.unit, qty:line.qty,
      unit_price:line.unit_price_paise / 100, revenue:line.subtotal_paise / 100,
    }))}, false);
}

// Only the public, customer-facing fields are provided to the native print bridge.
const gstNames = {
  tax_invoice:"Tax invoice", bill_of_supply:"Bill of supply",
  invoice_cum_bill_of_supply:"Invoice-cum-bill of supply",
};
const gstAmounts = ["gross_paise","taxable_paise","cgst_paise","sgst_paise"];
function checkedGst(raw,bill) {
  if (raw==null) return null;
  const reject=()=>{throw Error("This saved GST invoice is incomplete or inconsistent.");};
  if (bill.document_type!=null || !Object.hasOwn(gstNames,raw.kind) || raw.state!=="29-Karnataka" ||
      typeof raw.gstin!=="string" || !/^29[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[A-Z0-9]$/.test(raw.gstin) ||
      typeof raw.number!=="string" || !/^[A-Z0-9]{1,4}\/[0-9]{4}\/[0-9]{6}$/.test(raw.number)) reject();
  function detail(v,length) {
    if (typeof v!=="string" || v!==v.trim() || !v || v.length>length || /[\u0000-\u001f\u007f]/u.test(v)) reject();
    return v;
  }
  const revenue=Number(bill.revenue);
  if (!Number.isFinite(revenue) || !Array.isArray(raw.lines) || raw.lines.length!==bill.lines.length ||
      !Array.isArray(raw.returns) || raw.returns.length!==(bill.refunds||[]).length) reject();
  function checkAmounts(row) {
    const parts={};
    for (const k of gstAmounts) {
      const n=row[k];
      if (!Number.isSafeInteger(n) || n<0 || n>=5_000_000) reject();
      parts[k]=n;
    }
    if (parts.gross_paise!==parts.taxable_paise+parts.cgst_paise+parts.sgst_paise) reject();
    return parts;
  }
  function entry(row,original,returned) {
    const amounts=checkAmounts(row),rate=row.rate_bp;
    if (!Number.isInteger(rate) || rate<0 || rate>10000 || typeof row.hsn!=="string" ||
        !/^(?:[0-9]{4}|[0-9]{6}|[0-9]{8})$/.test(row.hsn) || row.name!==original.product_name ||
        amounts.gross_paise!==(returned && bill.pricing ? original.gross_paise : Math.round(original.revenue*100))) reject();
    if (!returned) {
      const base=Math.floor((amounts.gross_paise*20000+10000+rate)/(2*(10000+rate)));
      if (amounts.taxable_paise!==base || amounts.cgst_paise!==Math.ceil((amounts.gross_paise-base)/2)) reject();
    } else if (row.day!==original.day) reject();
    return {name:word(row.name,true),hsn:row.hsn,rate_bp:rate,...amounts,...(returned?{day:businessDate(row.day)}:{})};
  }
  const alphabet="0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let check=0;
  for (let i=0;i<14;i++) {
    const v=alphabet.indexOf(raw.gstin[i])*(i%2+1);
    check+=Math.floor(v/36)+(v%36);
  }
  if (alphabet[(36-check%36)%36]!==raw.gstin[14]) reject();
  const sums=checkAmounts(raw);
  const lines=raw.lines.map((row,i)=>entry(row,bill.lines[i],false));
  const returns=raw.returns.map((row,i)=>entry(row,bill.refunds[i],true));
  // Refunds are newest first. Replay cumulative proportions oldest first so the last
  // fractional return reverses the original paisa split exactly, even on tiny bills.
  const used=lines.map(()=>0);
  const scaled=(n,d)=>d?Math.floor((2*n+d)/(2*d)):0;
  const alloc=(l,g)=>{
    const full=l.cgst_paise+l.sgst_paise, tax=scaled(g*full,l.gross_paise);
    const central=scaled(tax*l.cgst_paise,full);
    return [g,g-tax,central,tax-central];
  };
  for (let i=returns.length-1;i>=0;i--) {
    const r=returns[i];
    const index=raw.returns[i].line_no-1;
    if (!Number.isInteger(index) || index<0 || index>=lines.length) reject();
    const l=lines[index];
    if (l.name!==r.name || l.hsn!==r.hsn || l.rate_bp!==r.rate_bp) reject();
    const before=alloc(l,used[index]);
    used[index]+=r.gross_paise;
    if (used[index]>l.gross_paise) reject();
    const after=alloc(l,used[index]);
    if (gstAmounts.some((key,j)=>r[key]!==after[j]-before[j])) reject();
    r.line_no=index+1;
  }
  const rates=new Set(lines.map(x=>x.rate_bp===0));
  const kind=rates.size>1?"invoice_cum_bill_of_supply":rates.has(true)?"bill_of_supply":"tax_invoice";
  if (raw.kind!==kind || sums.gross_paise!==(bill.pricing?.net_paise ?? Math.round(revenue*100)) ||
      gstAmounts.some(key=>lines.reduce((n,l)=>n+l[key],0)!==sums[key])) reject();
  return {kind,number:raw.number,legal_name:detail(raw.legal_name,100),address:detail(raw.address,220),
    gstin:raw.gstin,state:raw.state,...sums,lines,returns};
}
function gstHtml(invoice,label,currency) {
  if (!invoice) return "";
  const rs=paise=>esc(currency.format(paise/100));
  const line= (key,val)=>'<p class="nm-rcpt-pair"><span>'+label(key)+'</span><bdi>'+val+'</bdi></p>';
  const taxLines = (v) => '<p dir="auto"><b>'+esc(v.name)+'</b></p><p>HSN '+v.hsn+' · GST '+(v.rate_bp/100)+'%</p>'+
    line(v.rate_bp?'Value before GST':'Exempt / nil-rated value',rs(v.taxable_paise))+
    (v.rate_bp?line('CGST', (v.rate_bp/200)+'% · '+rs(v.cgst_paise))+line('SGST',(v.rate_bp/200)+'% · '+rs(v.sgst_paise)):'');
  return '<section><h3 class="nm-rcpt-label">'+label(gstNames[invoice.kind])+'</h3><p><b>'+esc(invoice.number)+'</b></p>'+
    '<p dir="auto">'+esc(invoice.legal_name)+'</p><p dir="auto">'+esc(invoice.address)+'</p>'+
    '<p>GSTIN '+invoice.gstin+'</p><p>'+label('Place of supply')+' · '+esc(invoice.state)+'</p>'+
    '<p>'+label('Reverse charge: No')+'</p></section><section>'+invoice.lines.map(taxLines).join('')+'</section>'+
    '<section>'+line('Value before GST (including exempt goods)',rs(invoice.taxable_paise))+
    line('Total CGST',rs(invoice.cgst_paise))+line('Total SGST',rs(invoice.sgst_paise))+
    line('Invoice total including GST',rs(invoice.gross_paise))+
    '<p>'+label('Authorised signature')+' __________________</p></section>'+
    (invoice.returns.length?'<section><h3 class="nm-rcpt-label">'+label('Tax included in recorded returns')+'</h3>'+
     invoice.returns.map(r=>'<p>'+esc(r.day)+' · '+rs(r.gross_paise)+'</p>'+taxLines(r)).join('')+
     '<p>'+label('Original invoice totals are unchanged. Issue any required GST credit note separately.')+'</p></section>':'');
}

function printable(bill, practice) {
  if (bill?.document_type === "unpaid_bill") return printableUnpaid(bill, practice);
  if (!bill || bill.document_type != null || !Number.isSafeInteger(bill.id) || bill.id < 1 ||
      !["cash", "upi","split","credit"].includes(bill.payment_method) ||
      ["amount_due","draft_number","request_number"].some(field => field in bill) ||
      (bill.payment_method === "upi" && !word(bill.payment_reference)) ||
      ([bill.status, bill.state, bill.payment_status, bill.request_status].some(value => value != null && !["saved", "paid", "confirmed", "issued"].includes(value))) ||
      bill.paid === false || !Array.isArray(bill.lines) || !bill.lines.length ||
      (bill.refunds != null && !Array.isArray(bill.refunds))) fail();
  const pricing=checkedPricing(bill,bill.revenue);
  for (const refund of bill.refunds || []) {
    if (pricing && (!Number.isSafeInteger(refund.gross_paise) || refund.gross_paise<0 ||
        !Number.isSafeInteger(refund.rounding_paise) ||
        refund.gross_paise+refund.rounding_paise !== Math.round(refund.revenue*100))) fail();
  }
  const settled=receiptSettlement(bill.settlement, Math.round(100*bill.revenue), bill.payment_method);
  if (settled?.upi_paise && !word(bill.payment_reference)) fail();
  return {
    ...receiptIdentity(bill), ...(pricing?{pricing}:{}),
    ...(bill.gst != null ? {gst:checkedGst(bill.gst,bill)} : {}),
    id: bill.id, day: businessDate(bill.day), reference: word(bill.reference, true),
    revenue: amount(bill.revenue), payment_method: bill.payment_method, ...(settled?{settlement:settled}:{}),
    payment_reference: bill.payment_method==="upi" || settled?.upi_paise ? word(bill.payment_reference) : "", practice: practice || bill.practice === true,
    lines: bill.lines.map(line => ({
      ...(pricing?linePriceDetails(line):{}), product_name: word(line.product_name, true), pack_size: word(line.pack_size),
      unit: word(line.unit), qty: amount(line.qty, true), unit_price: amount(line.unit_price),
      revenue: amount(line.revenue),
    })),
    refunds: (bill.refunds ?? []).map(row => ({ ...(pricing?{gross_paise:row.gross_paise,rounding_paise:row.rounding_paise}:{}), day: businessDate(row.day),
      product_name: word(row.product_name, true), qty: amount(row.qty, true), revenue: amount(row.revenue) })),
  };
}

// The archived renderer also runs in an isolated, offline Android print document.
const receiptLanguages = new Set(["en", "hi", "hi-IN", "es", "fr", "kn", "bn", "mr", "te", "ta", "gu", "ur", "or", "ml", "pa", "as"]);

function printLanguage(value) {
  if (value === "en-IN") return "en";
  if (value === "pa-Guru") return "pa";
  if (value === "hi-Latn") return "hi";
  return receiptLanguages.has(value) ? value : "en";
}

function languageTag(value) {
  const code = printLanguage(value);
  return {hi:"hi-Latn", en:"en-IN", pa:"pa-Guru"}[code] || code;
}

function render(bill, paper, options) {
  const tag = languageTag(options.lang);
  const numberLocale = {es:"es-ES",fr:"fr-FR","en-IN":"en-IN","hi-IN":"hi-IN"}[tag] || tag + "-IN";
  const rupees = new Intl.NumberFormat(numberLocale, {
    style:"currency", currency:"INR", currencyDisplay:"narrowSymbol", minimumFractionDigits:2, maximumFractionDigits:2,
  });
  const quantity = new Intl.NumberFormat(numberLocale, {maximumFractionDigits:3});
  const tr = typeof options.tr === "function" ? options.tr : (key) => key;
  const labelText = (key) => esc(tr(key));
  const pair = (label, value, className = "") => '<div class="nm-rcpt-pair ' + className + '"><dt>' + labelText(label) +
    '</dt><dd><bdi dir="' + (label === "Payment" || label === "Customer" ? "auto" : "ltr") + '">' + esc(value) + '</bdi></dd></div>';
  const lines = bill.lines.map(line => {
    const quant = quantity.format(line.qty) + (line.unit ? " " + line.unit : "");
    return '<div class="nm-rcpt-row"><p class="nm-rcpt-name" dir="auto">' + esc(line.product_name) + '</p>' +
      (line.pack_size ? '<p class="nm-rcpt-detail" dir="auto">' + esc(line.pack_size) + '</p>' : "") +
      '<div class="nm-rcpt-pair"><span class="nm-rcpt-detail" dir="ltr">' + esc(quant) + ' × ' + rupees.format(line.unit_price) +
      '</span><span class="nm-rcpt-amount" dir="ltr">' + rupees.format(line.revenue) + '</span></div>' +
      (line.discount_paise ? '<p class="nm-rcpt-detail">' + labelText("Discount") + ' ' +
       quantity.format(line.discount_bp/100) + '% · −' + rupees.format(line.discount_paise/100) + '</p>' : '') + '</div>';
  }).join("");
  const unpaid = bill.document_type === "unpaid_bill";
  const settled=bill.settlement;
  const title = unpaid ? "UNPAID" : settled?.credit_paise ? "Account sale" : "Payment receipt";
  const returns = bill.refunds || [];
  const returned = returns.reduce((sum, row) => sum + Math.round(row.revenue * 100), 0) / 100;
  const refunds = returns.map(row => '<div class="nm-rcpt-row"><p class="nm-rcpt-name" dir="auto">' +
    esc(row.product_name) + '</p><div class="nm-rcpt-pair"><span class="nm-rcpt-detail">' + '<bdi dir="ltr">' + esc(row.day) + '</bdi>' +
    ' · ' + labelText('Qty') + ' ' + quantity.format(row.qty) + '</span><span class="nm-rcpt-amount" dir="ltr">−' + rupees.format(row.revenue) +
    '</span></div>' + (row.rounding_paise ? '<p class="nm-rcpt-detail">'+labelText("Rounding included in refund")+
     ' · '+rupees.format(row.rounding_paise/100)+'</p>' : '') + '</div>').join("");
  const refundSection = refunds ? '<section><h3 class="nm-rcpt-label">' + labelText('Returns') + '</h3>' + refunds +
    '<dl class="nm-rcpt-final">' + pair("Refunded", rupees.format(returned)) +
    pair(settled?.credit_paise ? "Bill total after returns" : "Net paid", rupees.format((Math.round(bill.revenue * 100) - Math.round(returned * 100)) / 100), "nm-rcpt-total") +
    '</dl></section>' : "";
  const moneyLine=(key,paise,cls)=>pair(key,rupees.format(paise/100),cls);
  const parts=settled ? 
      moneyLine("Bill total",settled.total_paise,"nm-rcpt-total") +
      moneyLine(unpaid ? "Cash to collect" : "Cash at checkout",settled.cash_paise) +
      moneyLine(unpaid ? "UPI requested" : "UPI at checkout",settled.upi_paise) +
      (settled.credit_paise ? moneyLine("On customer credit",settled.credit_paise) : "") : "";
  const summary=bill.pricing;
  const adjusted=(summary?.round_total || summary?.discount_paise) ? moneyLine("Subtotal before discounts",summary.gross_paise) +
    (summary.discount_paise ? moneyLine("Total discount",-summary.discount_paise) : "") +
    (summary.round_total ? moneyLine("Round off",summary.rounding_paise) : "") : "";
  const collectedToDate=settled ? settled.total_paise-Math.round(returned*100)-settled.due_paise : 0;
  if (!unpaid && settled && collectedToDate<0) fail();
  const totals = adjusted + (unpaid ? parts + pair("Amount due", rupees.format(bill.amount_due), "nm-rcpt-total") :
    (settled ? parts + moneyLine("Collected at checkout",settled.cash_paise+settled.upi_paise) +
      (settled.credit_paise ? moneyLine("Received to date",collectedToDate) : "") +
      (settled.due_paise ? moneyLine("Still due on this bill",settled.due_paise,"nm-rcpt-total") : "") :
      pair("Amount received",rupees.format(bill.revenue),"nm-rcpt-total") +
      pair("Payment",bill.payment_method==="upi"?"UPI":tr("Cash"))) +
    (bill.payment_reference ? pair("Payment reference",bill.payment_reference,"nm-rcpt-reference") : ""));
  const receivedMark=settled?.due_paise ? (collectedToDate ? "PART PAID" : "ON CREDIT") :
    settled?.credit_paise ? "SETTLED" : "PAID";
  return '<article class="nm-rcpt-paper' + (paper === "80" ? " nm-rcpt-wide" : "") + '" lang="' + languageTag(options.lang) + '" dir="' + (options.lang === "ur" ? "rtl" : "ltr") + '" aria-label="' + labelText(title) + '">' +
    '<header><h2 class="nm-rcpt-title">' + esc(bill.shop_name || "NextRestock") + '</h2><p class="nm-rcpt-subtitle">' +
    labelText(bill.practice && !unpaid ? "Practice receipt" : title) + '</p>' +
    (!unpaid || bill.practice ? '<p class="nm-rcpt-copy">' + labelText(unpaid ? "Practice receipt" : receivedMark) + '</p>' : "") + '</header><dl>' +
    (bill.request_number ? pair("Payment request #", String(bill.request_number)) :
      pair(unpaid ? "Draft" : "Bill", "#" + (unpaid ? bill.draft_number : bill.id))) +
    ((bill.customer_name || settled?.customer_name) ? pair("Customer",bill.customer_name || settled.customer_name) : "") +
    (bill.due_date && (unpaid || settled?.due_paise) ?
      ((bill.original_due_date && bill.original_due_date!==bill.due_date) ? pair("Original due date",bill.original_due_date) : "") +
      pair("Payment due date",bill.due_date) : "") +
    pair("Date", bill.day) + pair("Bill reference", bill.reference, "nm-rcpt-reference") +
    '</dl><section aria-label="' + labelText('Items') + '">' + lines + '</section><section class="nm-rcpt-final"><dl>' +
    totals + '</dl>' + (unpaid ? '<p class="nm-rcpt-copy">' + labelText("No payment collected.") + '</p>' : "") +
    '</section>' + gstHtml(bill.gst,labelText,rupees) + refundSection + '</article>';
}

export function receiptHtml(receipt, options = {}) {
  const { paper, practice } = settings(options);
  return "<style>" + receiptFontRules(options.host) + styles + "</style>" + render(printable(receipt, practice), paper, options);
}

export function receiptDocument(receipt, options = {}) {
  const { paper, practice } = settings(options);
  return '<!doctype html><html lang="' + languageTag(options.lang) + '" dir="' + (options.lang === "ur" ? "rtl" : "ltr") + '"><head><meta charset="utf-8"><meta name="viewport" ' +
    'content="width=device-width,initial-scale=1"><title>' + esc(receiptIdentity(receipt || {}).shop_name || "NextRestock") + " " + (receipt?.document_type === "unpaid_bill" ? "unpaid bill" : "receipt") + '</title><style>' +
    receiptFontRules(options.host) + styles + 'html,body{margin:0;padding:0;background:white;color:black} @page{margin:0}' +
    '</style></head><body>' + render(printable(receipt, practice), paper, options) + '</body></html>';
}

let removePrintSurface;
// Native printers receive only the public fields used on the customer receipt.
export function receiptPrintRequest(receipt, options = {}) {
  const { paper, practice } = settings(options);
  const body = { paper, receipt: printable(receipt, practice) };
  if (options.lang) body.language = printLanguage(options.lang);
  if (typeof options.tr === "function") {
    const keys = ["Practice receipt", "Payment receipt", "Bill", "Date", "Bill reference", "Total paid",
      "Payment", "Cash", "Payment reference", "Return", "Qty", "Refunded", "Net paid", "Customer", "Payment due date", "Original due date",
      "Discount", "Subtotal before discounts", "Total discount", "Round off", "Received to date", "Rounding included in refund"];
    if (body.receipt.document_type === "unpaid_bill") keys.push("UNPAID", "Draft", "Payment request #", "Amount due", "No payment collected.");
    else keys.push("PAID", "Amount received");
    body.labels = Object.fromEntries(keys.map(key => [key, options.tr(key)]));
  }
  return JSON.stringify(body);
}

export function printReceipt(receipt, options = {}) {
  const { paper, practice } = settings(options);
  const bill = printable(receipt, practice);
  if (typeof window === "undefined") throw new Error("Open this saved bill in the counter to print.");
  if (typeof window.NammaFiles?.printReceipt === "function") {
    const submitted = window.NammaFiles.printReceipt(receiptPrintRequest(bill, options));
    if (submitted === false) throw new Error("The device could not open its print dialog.");
    return;
  }
  if (typeof window.print !== "function") throw new Error("This browser does not offer a print dialog.");
  removePrintSurface?.();
  const doc = window.document;
  const surface = doc.createElement("div");
  surface.className = "nm-print-surface";
  const rule = doc.createElement("style");
  const forMeasure = ".nm-print-surface{position:fixed!important;left:-100000px!important;top:0!important;" +
    "visibility:hidden!important;width:" + paper + "mm!important;min-width:0!important;padding:0!important;" +
    "margin:0!important;box-sizing:border-box!important;}";
  rule.textContent = receiptFontRules(options.host) + styles + forMeasure;
  surface.innerHTML = render(bill, paper, options);
  doc.documentElement.classList.add("nm-rcpt-printing");
  doc.head.appendChild(rule);
  doc.body.appendChild(surface);
  // CSS defines 96 pixels per inch. An explicit pair of dimensions is a valid page size.
  const measurePage = () => {
    const height = Math.max(38, Math.min(1000, Math.ceil(surface.getBoundingClientRect().height * 25.4 / 96) + 4));
    rule.textContent += "@media print{@page{size:" + paper + "mm " + height + "mm;margin:0}" +
    "html.nm-rcpt-printing,html.nm-rcpt-printing body{display:block!important;position:static!important;" +
    "min-width:0!important;min-height:0!important;max-height:none!important;overflow:visible!important;width:" + paper +
    "mm!important;height:auto!important;margin:0!important;padding:0!important;border:0!important;background:white!important;}" +
    "body>.nm-print-surface~*,body>:not(.nm-print-surface){display:none!important;}" +
    "body>.nm-print-surface{display:block!important;position:static!important;left:auto!important;top:auto!important;" +
    "visibility:visible!important;overflow:visible!important;}.nm-rcpt-paper{margin:0!important;}}";
  };
  const cleanup = () => {
    surface.remove(); rule.remove();
    doc.documentElement.classList.remove("nm-rcpt-printing");
    window.removeEventListener("afterprint", cleanup);
    if (removePrintSurface === cleanup) removePrintSurface = null;
  };
  removePrintSurface = cleanup;
  window.addEventListener("afterprint", cleanup, { once: true });
  const print = () => {
    if (!surface.isConnected) return;
    try { measurePage(); window.print(); } catch (error) { cleanup(); throw error; }
  };
  const sample = surface.textContent;
  const faces = ['400 12px "Namma Receipt Script"', '700 12px "Namma Receipt Script"'];
  if (doc.fonts && faces.some(face => !doc.fonts.check(face, sample))) {
    return Promise.all(faces.map(face => doc.fonts.load(face, sample))).then(print, error => {cleanup(); throw error;});
  }
  return print();
}
