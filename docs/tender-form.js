// Shared by the installed counter and the Mac cashier component. Work in whole paise.
export function tenderPaise(text) {
  const value = String(text ?? "").trim();
  if (!value) return 0;
  if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(value)) return null;
  const [whole, decimals = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(decimals.padEnd(2, "0"));
  return Number.isSafeInteger(amount) ? amount : null;
}

export function tenderAmounts(total, cashInput, upiInput) {
  const cash = tenderPaise(cashInput), upi = tenderPaise(upiInput);
  if (!Number.isSafeInteger(total) || total <= 0 || cash === null || upi === null || cash + upi > total) return null;
  return {cash_paise:cash, upi_paise:upi, credit_paise:total - cash - upi};
}

export function customerLabel(customer) {
  return customer.mobile ? customer.name + " · " + customer.mobile : customer.name;
}

function todayInShop() {
  return new Intl.DateTimeFormat("sv-SE",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Asia/Kolkata"}).format(new Date());
}

// The Mac component and portable till both keep this editable draft separate from the customer record.
export function mountCustomerFields(host, {customers=[],escape,translate,state={},defaultId,credit=false,today=todayInShop(),onChange}) {
  const t = key => escape(translate(key));
  const selected = () => customers.find(row => String(row.id) === String(state.id));
  if (state.id == null) state.id = defaultId == null ? "" : String(defaultId);
  if (state.id !== "new" && state.id && !selected()) state.id="";
  function loadPerson() {
    const row=selected();
    Object.assign(state,{name:row?.name||"",mobile:row?.mobile||"",address:row?.address||""});
  }
  if (state.name == null) loadPerson();
  host.innerHTML = '<div class="stack customer-fields">' +
    '<label>'+t("Find by name or mobile")+'<input type="search" name="customer_search" dir="auto" autocomplete="off"></label>' +
    '<label>'+t("Customer account")+'<select name="customer"></select></label>'+
    '<div data-person class="stack" hidden><label>'+t("Customer name")+'<input name="name" maxlength="100" dir="auto" autocomplete="off"></label>'+
    '<label><span data-mobile-label></span><input name="mobile" type="tel" dir="ltr" maxlength="24" autocomplete="off" placeholder="98765 43210"></label>'+
    '<label><span data-address-label></span><textarea name="address" rows="2" maxlength="500" dir="auto" autocomplete="off"></textarea></label></div>'+
    '<label data-due-field hidden>'+t("Payment due date")+'<input name="due_date" type="date" min="'+escape(today)+'"></label></div>';
  const field = name=>host.querySelector('[name="'+name+'"]');
  const pick=field("customer"),search=field("customer_search");
  const due=field("due_date"), name=field("name"), mobile=field("mobile"),address=field("address");
  let isCredit = Boolean(credit);
  search.value=state.query||"";due.value=state.due_date||"";
  function options() {
    const query=search.value.trim().toLocaleLowerCase(),digits=query.replace(/[\s()\-]/g,"").replace(/^\+91(?=\d{10}$)/,"").replace(/^91(?=\d{10}$)/,"").replace(/^\+/,"");
    const matched=customers.filter(row=>String(row.id)===state.id || !query || row.name.toLocaleLowerCase().includes(query) ||
      (digits && !/[^\d\s+().-]/.test(query) && (row.mobile||"").replace(/\D/g,"").includes(digits)));
    pick.innerHTML='<option value="">'+t(isCredit?"Choose a customer":"Walk-in customer")+'</option>'+
      matched.map(row=>'<option value="'+Number(row.id)+'">'+escape(customerLabel(row))+'</option>').join('')+
      '<option value="new">'+t("New customer")+'</option>';
    pick.value=String(state.id||"");
  }
  function show() {
    const hasPerson=Boolean(pick.value);
    host.querySelector("[data-person]").hidden=!hasPerson;
    host.querySelector("[data-due-field]").hidden=!isCredit;
    host.querySelector("[data-mobile-label]").textContent=translate(isCredit?"Mobile number":"Mobile number (optional)");
    host.querySelector("[data-address-label]").textContent=translate(isCredit?"Address":"Address (optional)");
    pick.required=isCredit;
    for (const el of [name,mobile,address]) el.disabled=!hasPerson;
    due.disabled=!isCredit;
    name.required=hasPerson; mobile.required=address.required=hasPerson && isCredit;due.required=isCredit;
  }
  function fill() {
    name.value=state.name||"";mobile.value=state.mobile||"";address.value=state.address||"";
    for (const el of [name,mobile,address,pick]) el.setCustomValidity("");
    show();
  }
  search.oninput=()=>{
    state.query=search.value;
    options();
  };
  pick.onchange=()=>{state.id=pick.value;loadPerson();fill();onChange?.();};
  for (const el of [name,mobile,address,due]) el.oninput=()=>{
    state[el.name]=el.value;el.setCustomValidity("");onChange?.();
  };
  options();fill();
  function setCredit(value) {
    if (isCredit===Boolean(value))return;
    isCredit=Boolean(value);options();show();
  }
  function read(value=isCredit) {
    setCredit(value);
    if (!pick.value && !isCredit) return null;
    name.setCustomValidity(pick.value && !name.value.trim() ? translate("Enter the customer name.") : "");
    const phone=mobile.value.trim();
    // National and international formats share the authoritative domain validator.
    address.setCustomValidity(isCredit && !address.value.trim() ? translate("Enter the customer address.") : "");
    for(const el of [pick,name,mobile,address,due]) if(!el.disabled && !el.reportValidity()) return undefined;
    return {customer_id:selected()?.id||null,name:name.value.trim(),mobile:phone,address:address.value.trim(),
      expected_version:selected()?.version,due_date:isCredit?due.value:null};
  }
  return {read,setCredit,focus:()=>pick.focus()};
}

export function mountTenderForm(host, options) {
  const {total, customers, allowUpi, escape, translate, money, submit} = options;
  const t = key => escape(translate(key));
  const amount = key => '<label>' + t(key) +
    '<input type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" name="' +
    (key === 'Cash amount (₹)' ? 'cash' : 'upi') + '"></label>';
  host.innerHTML = '<form class="card stack pos-tender-form" data-tender-form><h3>' + t("Split payment or customer credit") +
    '</h3><p>' + t("Bill total") + ' <strong>' + escape(money(total)) + '</strong></p>' +
    amount("Cash amount (₹)") + (allowUpi ? amount("UPI amount (₹)") : '') +
    '<p role="status" data-due></p><div data-customer-fields class="stack"></div>'+
    '<label data-cash-check class="check" hidden><input type="checkbox" name="received">' + t("I collected the cash shown.") + '</label>' +
    '<button type="submit" class="primary"></button></form>';
  const form = host.querySelector("form"), fields = form.elements, button = form.querySelector('[type=submit]');
  const customer = options.customerFields || mountCustomerFields(form.querySelector("[data-customer-fields]"),{
    customers,escape,translate,state:options.customerState,today:options.today});
  const get = () => tenderAmounts(total, fields.cash.value, fields.upi?.value);
  let submitting = false;
  function update() {
    const values = get(), credit = Boolean(values?.credit_paise);
    customer.setCredit(credit);
    const confirmCash = Boolean(values?.cash_paise && !values.upi_paise);
    form.querySelector("[data-cash-check]").hidden = !confirmCash;
    fields.received.required = confirmCash;
    form.querySelector("[data-due]").textContent = values
      ? translate("On customer credit") + " · " + money(values.credit_paise)
      : translate("Cash and UPI must fit the bill total, to the nearest paise.");
    const title = translate(values?.upi_paise ? "Create UPI request" : credit ? "Save bill with customer credit" : "Collect cash & save bill");
    if (button.textContent !== title) button.textContent = title;
    button.disabled = submitting || !values;
  }
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  form.onsubmit = async event => {
    event.preventDefault();
    const values = get();
    if (submitting || !values) return;
    const details=customer.read(Boolean(values.credit_paise));
    if (details===undefined || !form.reportValidity()) return;
    if (values.credit_paise && details?.customer_id) values.customer_id=details.customer_id;
    submitting = true;update();
    try { await submit(values,details && !details.customer_id ? details.name : "",details); }
    finally { submitting = false; if (form.isConnected) update(); }
  };
  update();
}
