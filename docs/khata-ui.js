import {copy, words, displayDate, stockUnit} from "./operations-i18n.js";
import {localeTag} from "./languages.js";
import {customerLabel,tenderPaise} from "./tender-form.js";

function commandRef() {
  return globalThis.crypto?.randomUUID?.() || "KHATA-"+Date.now()+"-"+Math.random().toString(36).slice(2);
}
export function settlementSummary(c, s) {
  if (!s || (!s.credit_paise && !(s.cash_paise && s.upi_paise))) return "";
  const rows=[["Bill total",s.total_paise],["Cash at checkout",s.cash_paise],["UPI at checkout",s.upi_paise],["On customer credit",s.credit_paise]];
  if (s.due_paise) rows.push(["Still due on this bill",s.due_paise]);
  return '<section class="stack"><h3>'+copy(c,"Payment breakdown")+'</h3>'+
    (s.customer_name ? "<p>"+copy(c,"Customer")+" · <bdi>"+c.html(s.customer_name)+"</bdi></p>" : "")+
    rows.map(([label,amount])=>'<div class="stockrow"><span>'+copy(c,label)+'</span> <strong>'+c.money(amount/100)+'</strong></div>').join("")+'</section>';
}

function contactFields(c, row={}) {
  const field=(key,name,options)=>'<label>'+copy(c,key)+'<input name="'+name+'" '+options+' value="'+c.html(row[name]||"")+'"></label>';
  return field("Customer name","name",'required maxlength="100" dir="auto" autocomplete="off"')+
    field("Mobile number (optional)","mobile",'type="tel" dir="ltr" maxlength="24" autocomplete="off"')+
    '<label>'+copy(c,"Address (optional)")+'<textarea name="address" dir="auto" maxlength="500" rows="2" autocomplete="off">'+c.html(row.address||"")+'</textarea></label>';
}
function timeLabel(c, stamp, day) {
  const time=stamp && new Date(stamp);
  if(time && Number.isFinite(time.getTime()))
    return c.html(new Intl.DateTimeFormat(localeTag(c.lang),{dateStyle:"medium",timeStyle:"medium",timeZone:"Asia/Kolkata"}).format(time));
  return day ? c.html(displayDate(c,day)) : "—";
}
export function customerTimeline(ledger) {
  const returns=(ledger.bills||[]).flatMap(b=>(b.returns||[]).map(r=>({...r,bill_id:b.bill_id})));
  const known=new Set(returns.map(r=>r.reference));
  const rows=[
    ...returns.map(row=>({kind:"refund",row})),
    ...(ledger.bills||[]).map(row=>({kind:"bill",row})),
    ...(ledger.payments||[]).map(row=>({kind:"payment",row})),
    ...(ledger.entries||[]).filter(row=>row.kind==="return" && !known.has(row.reference)).map(row=>({kind:"return",row})),
  ];
  // Old books may know only the business day. Keep its label date-only.
  const when=e=>e.row.recorded_at || e.row.day+"T00:00:00+05:30";
  return rows.sort((a,b)=>Date.parse(when(b))-Date.parse(when(a)));
}
function billActivity(c, b) {
  const t=k=>copy(c,k),money=p=>c.money(p/100);
  const date=value=>value?c.html(displayDate(c,value)):"—";
  const id=Number(b.bill_id), revisions=b.due_history||[];
  const breakdown=[["Cash at checkout",b.cash_paise],["UPI at checkout",b.upi_paise],["On customer credit",b.credit_paise]]
    .filter(([,amount])=>amount>0).map(([key,amount])=>t(key)+" "+money(amount)).join(" · ");
  return `<article class="khata-event" data-customer-bill="${id}"><header><h4>${t("Bill #")}${c.html(c.qty(id))}</h4><strong>${money(b.total_paise)}</strong></header>
    <p class="muted">${timeLabel(c,b.recorded_at,b.day)}</p>
    <ul class="khata-lines">${(b.lines||[]).map(line=>`<li><span><bdi>${c.html(line.name)}</bdi> · <bdi>${c.html(line.pack_size)}</bdi><small>${c.html(c.qty(line.qty))} ${c.html(stockUnit(c,line.unit,line.qty))} × ${money(line.unit_price_paise)}</small></span><b>${money(line.subtotal_paise)}</b></li>`).join("")}</ul>
    <p>${breakdown}</p>${!b.due_paise ? '<p class="muted">'+t(b.credit_paise?"SETTLED":"PAID")+'</p>' : ''}${b.due_paise?`<p><strong>${t("Still due on this bill")} · ${money(b.due_paise)}</strong></p>`:''}
    ${b.original_due_date?`<p>${t("Original due date")} · ${date(b.original_due_date)}</p>`:''}
    ${b.due_date?`<p>${t("Payment due date")} · ${date(b.due_date)}</p>`:''}
    ${revisions.length?`<details data-due-history><summary>${t("Due date history")} (${c.html(c.qty(revisions.length))})</summary><ol>${revisions.map(change=>`<li>${date(change.previous_due_date)} → ${date(change.due_date)}<small>${timeLabel(c,change.recorded_at,null)} · <bdi>${c.html(change.reason)}</bdi></small></li>`).join("")}</ol></details>`:''}
    ${b.due_paise?`<details data-edit-due><summary>${t("Revise due date")}</summary><form data-revise-due="${id}" class="stack">
      <label>${t("New due date")}<input type="date" name="due_date" min="${todayIso()}" required></label>
      <label>${t("Reason for change")}<input name="reason" dir="auto" required maxlength="300"></label>
      <button>${t("Save due date")}</button></form></details>`:''}
    <button type="button" data-view-khata-bill="${id}">${t("View bill")}</button></article>`;
}
function todayIso() {
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
function activity(c,ledger) {
  const t=k=>copy(c,k),money=p=>c.money(p/100);
  const events=customerTimeline(ledger);
  if (!events.length) return '<p>'+t("No account entries yet.")+'</p>';
  return events.map(({kind,row})=>{
    if(kind==="bill")return billActivity(c,row);
    if(kind==="refund")return `<article class="khata-event"><header><h4>${t("Return")}</h4><strong>${money(row.amount_paise)}</strong></header><p>${timeLabel(c,row.recorded_at,row.day)} · ${t("Bill #")}${c.html(c.qty(row.bill_id))}</p><p><bdi>${c.html(row.name)}</bdi> · ${c.html(c.qty(row.qty))}</p></article>`;
    if(kind==="return")return `<article class="khata-event"><header><h4>${t("Credit returned")}</h4><strong>${money(Math.abs(row.amount_paise))}</strong></header><p>${timeLabel(c,row.recorded_at,row.day)} · ${t("Bill #")}${c.html(c.qty(row.bill_id))}</p></article>`;
    const allocations=(row.bill_allocations||[]).map(a=>t("Bill #")+c.html(c.qty(a.bill_id))+" · "+money(a.amount_paise));
    const after=(ledger.entries||[]).find(e=>e.kind==="repayment" && e.reference===row.reference);
    return `<article data-customer-payment class="khata-event"><header><h4>${t("Repayment")}</h4><strong>${money(row.amount_paise)}</strong></header><p>${timeLabel(c,row.recorded_at,row.day)} · ${t(row.method==="upi"?"UPI":"Cash")}</p><p>${allocations.join(" / ")}</p>${after?`<small>${t("Balance after entry")} · ${money(after.balance_paise)}</small>`:""}</article>`;
  }).join("");
}
export async function renderKhata(c, box) {
  const customers=await c.call("khata.customers", {query:c.state.khataQuery || ""});
  const current=customers.find(row=>row.id===c.state.khataId) ?? customers[0];
  const ledger=current ? await c.call("khata.ledger",{customer_id:current.id}) : null;
  if (c.signal.aborted) return;
  const t=key=>copy(c,key), m=v=>c.money(v/100);
  const formId=commandRef(), repaymentId=commandRef();

  const canVerify = c.workspace==="live" && c.user?.role!=="manager" && (await c.call("payment.merchant",{})).configured;
  if (c.signal.aborted) return;
  box.innerHTML='<section class="card stack"><h2>'+t("Customer khata")+'</h2>'+
    '<form id="khataFind" class="stack"><label>'+t("Find by name or mobile")+'<input name="q" type="search" value="'+c.html(c.state.khataQuery||"")+'"></label><button>'+t("Search")+'</button></form>'+
    '<details><summary>'+t("Add a customer")+'</summary><form id="khataAdd" class="stack">'+contactFields(c)+'<button>'+t("Save customer")+'</button></form></details>'+
    (current?'<label>'+t("Customer account")+'<select id="khataCustomer">'+customers.map(row=>'<option value="'+row.id+'" '+(row.id===current.id?'selected':'')+'>'+c.html(customerLabel(row))+'</option>').join('')+'</select></label>':'<p>'+t("No matching customers.")+'</p>')+'</section>';
  c.submit("#khataFind",async fd=>{c.state.khataQuery=fd.get("q").trim();delete c.state.khataId;await c.render();});
  c.submit("#khataAdd",async fd=>{const customer=await c.call("khata.add",{name:fd.get("name"),mobile:fd.get("mobile"),address:fd.get("address"),reference:formId});c.state.khataId=customer.id;c.state.khataQuery="";await c.render();});
  if (!ledger) return;
  const sel=box.querySelector("#khataCustomer");sel.onchange=()=>c.run(async()=>{c.state.khataId=Number(sel.value);await c.render();});
  const account=ledger.customer;
  box.insertAdjacentHTML("beforeend",'<section class="card stack"><h2><bdi>'+c.html(account.name)+'</bdi></h2><div class="metric"><small>'+t("Customer balance due")+'</small><strong data-khata-balance>'+m(account.balance_paise)+'</strong></div>'+
    (account.mobile?'<p>'+t("Mobile number")+' · <bdi dir="ltr">'+c.html(account.mobile)+'</bdi></p>':'')+
    (account.address?'<p>'+t("Address")+' · <bdi>'+c.html(account.address)+'</bdi></p>':'')+
    '<details><summary>'+t("Edit customer details")+'</summary><form id="khataEdit" class="stack">'+contactFields(c,account)+'<button>'+t("Save customer")+'</button></form></details>'+
    (account.balance_paise?'<form class="stack" id="khataRepay"><h3>'+t("Record repayment")+'</h3><p>'+t("Repayments settle the oldest open bills first.")+'</p>'+
      '<label>'+t("Amount received (₹)")+'<input type="number" name="amount" inputmode="decimal" step=".01" min=".01" max="'+(account.balance_paise/100).toFixed(2)+'" required></label>'+
      '<label>'+t("Payment method")+'<select name="method"><option value="cash">'+t("Cash")+'</option>'+(canVerify?'<option value="upi">UPI</option>':'')+'</select></label>'+
      '<div data-bank class="stack" hidden><label>'+t("Bank transaction reference")+'<input name="bank_reference" dir="ltr" autocomplete="off"></label><label>'+t("Owner PIN")+'<input name="pin" type="password" autocomplete="off"></label></div>'+
      '<label class="check"><input type="checkbox" name="received" required><span data-repay-check>'+t("I collected the cash shown.")+'</span></label><button class="primary">'+t("Save repayment")+'</button></form>':'')+
    '</section><section class="card stack"><h3>'+t("Account activity")+'</h3>'+
    activity(c,ledger)+'</section>');
  c.submit("#khataEdit",async fd=>{
    await c.call("khata.update",{customer_id:account.id,name:fd.get("name"),mobile:fd.get("mobile"),address:fd.get("address"),
      expected_version:account.version,reference:formId,expected_epoch:ledger.epoch});
    c.state.khataId=account.id;c.state.khataQuery="";await c.render();
  });
  for (const b of ledger.bills||[]) {
    const id=Number(b.bill_id),ref=commandRef();
    const button=box.querySelector('[data-view-khata-bill="'+id+'"]');
    if(button)button.onclick=()=>c.run(async()=>{
      Object.assign(c.state,{billTab:"history",billId:id,billReference:b.reference,billQuery:"#"+id});await c.render();
    });
    if(b.due_paise) c.submit('[data-revise-due="'+id+'"]',async fd=>{
      await c.call("khata.reviseDue",{customer_id:account.id,bill_id:id,expected_bill_reference:b.reference,
        expected_due_date:b.due_date||null,due_date:fd.get("due_date"),reason:fd.get("reason").trim(),reference:ref,expected_epoch:ledger.epoch});
      c.state.khataId=account.id;c.notify(words(c,"Due date updated."));await c.render();
    });
  }
  const form=box.querySelector("#khataRepay");
  if (!form) return;
  form.elements.method.onchange=()=>{
    const bank=form.elements.method.value==="upi";
    form.querySelector("[data-bank]").hidden=!bank;
    form.elements.bank_reference.required=form.elements.pin.required=bank;
    form.elements.received.checked=false;
    form.querySelector("[data-repay-check]").textContent=words(c,bank?"I verified this credit in the receiving account.":"I collected the cash shown.");
  };
  c.submit("#khataRepay",async fd=>{
    const amount=tenderPaise(fd.get("amount")), method=fd.get("method");
    if(!amount || amount>account.balance_paise) throw Error("Enter an amount within the customer balance.");
    await c.call("khata.repay",{customer_id:account.id,amount_paise:amount,method,reference:repaymentId,received:fd.has("received"),
      expected_balance_paise:account.balance_paise,expected_epoch:ledger.epoch,...(method==="upi"?{bank_reference:fd.get("bank_reference"),pin:fd.get("pin")}:{})});
    c.notify(words(c,"Repayment saved."),"success");await c.render();
  });
}
