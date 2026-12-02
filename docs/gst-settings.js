// Owner-only optional tax registration and per-pack classification.
const t = (c, key) => c.html(c.tr(key));
function field(c,key,name,value,attrs) {
  return '<label>'+t(c,key)+'<input name="'+name+'" value="'+c.html(value ?? '')+'" '+attrs+'></label>';
}

export async function gstSettings(c,host) {
  const p = await c.call("gst.profile");
  host.innerHTML = '<details><summary>'+t(c,'GST invoices')+'</summary><form id="gstSeller" class="stack"><p>'+
    t(c,'For regular Karnataka GST registration and local walk-in sales below ₹50,000. Use your full GST system for other supplies, requested buyer details, cess, reverse charge or mandatory e-invoicing or dynamic QR.')+'</p><p>'+
    t(c,'Choose a unique invoice series for each independent till. If you restore an older backup, use a new series to avoid reissuing numbers. Configure each pack in Stock → Edit product & prices.')+'</p>'+
    '<label class="check"><input name="enabled" type="checkbox" '+(p.enabled?'checked':'')+'>'+t(c,'Issue Karnataka GST invoices')+'</label>'+
    field(c,'Registered legal name','legal_name',p.legal_name,'maxlength="100"')+
    field(c,'Registered address, including PIN code','address',p.address,'maxlength="220"')+
    field(c,'GSTIN','gstin',p.gstin,'maxlength="15" dir="ltr" autocapitalize="characters"')+
    field(c,'Invoice series (1–4 letters or digits)','series',p.series,'maxlength="4" dir="ltr" autocapitalize="characters"')+
    '<button type="submit">'+t(c,'Save GST settings')+'</button></form></details>';
  c.submit('#gstSeller', async f => {
    await c.call('gst.configure',{...Object.fromEntries(f),enabled:f.has('enabled')});
    c.notify(c.tr('GST settings saved. Previously issued invoices keep their original details.'));
    await c.render();
  });
  if (c.state.openGst) {
    delete c.state.openGst;
    host.querySelector("details").open = true;
    requestAnimationFrame(() => {
      const summary = host.querySelector("summary");
      if (summary?.isConnected) {
        summary.focus({preventScroll:true});
        summary.scrollIntoView({block:"nearest"});
      }
    });
  }
}

export async function productGst(c,host,pid) {
  const row = await c.call('gst.product',{pid}) || {};
  host.insertAdjacentHTML('beforeend','<details class="card"><summary>'+t(c,'GST for this product')+'</summary><form id="gstItem" class="stack"><p>'+
    t(c,'Your selling price includes GST. Enter the applicable goods HSN and combined rate. Use 0 for an exempt or nil-rated supply.')+'</p>'+
    field(c,'HSN','hsn',row.hsn,'inputmode="numeric" pattern="([0-9]{4}|[0-9]{6}|[0-9]{8})" maxlength="8" required')+
    field(c,'Combined GST rate (%)','rate',row.rate,'type="number" min="0" max="100" step="0.01" required')+
    '<button type="submit">'+t(c,'Save product GST')+'</button></form>'+
    '<button type="button" id="productShopGst">'+t(c,"Shop GSTIN & invoices")+'</button></details>');
  c.$("#productShopGst").onclick = () => {
    c.state.openGst = true;
    return c.nav("settings");
  };
  c.submit('#gstItem',async f=>{
    await c.call('gst.setProduct',{pid,hsn:f.get('hsn'),rate:f.get('rate')});
    c.notify(c.tr('Product GST saved.'));
  });
}
