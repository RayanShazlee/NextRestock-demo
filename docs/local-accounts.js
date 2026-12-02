// The worker owns the local session. Forms pass credentials to the isolated SQLite
// counter on an explicit action. No password, recovery code or session token is stored here.
const text = (c, key) => c.html(c.tr(key));
const username = (c) => `<label>${text(c,"Username")}<input name="username" minlength="2" maxlength="64" required autocapitalize="none" autocomplete="username" spellcheck="false"></label>`;
function password(c, name, label, current = false) {
  return `<label>${text(c,label)}<input name="${name}" type="password" ${current ? "" : 'minlength="8" maxlength="256"'} required autocomplete="${current ? "current-password" : "new-password"}"></label>`;
}
function newPasswords(c, name = "password") {
  return password(c,name,"New password") + '<small class="muted">' + text(c,"Use at least 8 characters.") + '</small>' + password(c,"confirm","Confirm password");
}
function samePassword(c, fields, key) {
  if (fields.get(key) !== fields.get("confirm")) throw Error(c.tr("Both password entries must match."));
}
function showHide(c, form) {
  const button = form.querySelector("[data-password-view]");
  if (!button) return;
  button.onclick=()=>{
    const shown=button.getAttribute("aria-pressed")!=="true";
    for (const input of form.querySelectorAll("input[autocomplete$=password]")) input.type=shown?"text":"password";
    button.setAttribute("aria-pressed",String(shown));
    button.textContent=c.tr(shown?"Hide password":"Show password");
  };
}
function eye(c) {
  return `<div><button type="button" data-password-view aria-pressed="false">${text(c,"Show password")}</button></div>`;
}
function submitForm(c, form, fn) {
  showHide(c,form);
  form.onsubmit=e=>{
    e.preventDefault();
    const values=new FormData(form);
    c.run(async()=>{ await fn(values); });
  };
}
function recoveryCard(c, host, code, done) {
  host.innerHTML=`<section class="card stack local-account-card"><h2>${text(c,"Save your owner recovery code")}</h2><p>${text(c,"Write this code down and keep it away from the counter. Use it to reset the owner password on this device.")}</p>
  <label>${text(c,"Recovery code")}<input readonly dir="ltr" autocomplete="off" id="localRecoveryCode"></label>
  <button class="primary" type="button" id="localRecoverySaved">${text(c,"I saved my recovery code")}</button></section>`;
  const input=host.querySelector("#localRecoveryCode");input.value=code;input.onclick=()=>input.select();
  host.querySelector("#localRecoverySaved").onclick=()=>{input.value="";done();};
  c.signal.addEventListener("abort",()=>{input.value="";},{once:true});
}
export function renderLocalGate(c, status, finish) {
  let mode=status.configured?"login":"setup";
  const draw=()=>{
    const setup=mode==="setup", recover=mode==="recover";
    const title=setup?"Set up the shop owner":recover?"Recover owner account":"Sign in to my shop";
    const id=setup?"localSetup":recover?"localRecover":"localLogin";
    c.root.innerHTML=`<header class="pagehead local-account-title"><h1>${text(c,title)}</h1><p class="muted">${text(c,"Works offline")}</p></header>
      <form id="${id}" class="card stack local-account-card">${setup?`<p>${text(c,"Create the owner account for this shop. Existing products and bills stay on this device.")}</p>`:""}
      ${username(c)}
      ${recover?`<label>${text(c,"Recovery code")}<input type="password" name="recovery_code" dir="ltr" required autocomplete="off" spellcheck="false"></label>`:""}
      ${setup||recover?newPasswords(c,recover?"new_password":"password"):password(c,"password","Password",true)}
      ${setup&&status.requires_pin?`<label>${text(c,"Existing cash-book owner PIN")}<input type="password" name="owner_pin" inputmode="numeric" autocomplete="off" required></label>`:""}
      ${eye(c)}<button class="primary" type="submit">${text(c,setup?"Create owner account":recover?"Recover account":"Sign in")}</button>
      ${status.configured?`<button type="button" data-recovery>${text(c,recover?"Back to sign in":"Forgot owner password?")}</button>`:""}</form>
      <section class="card stack local-account-card"><h2>${text(c,"Practice shop")}</h2><p>${text(c,"Practice records are saved separately.")}</p>
      <div class="actions"><button type="button" id="localTryShampoo">${text(c,"Try the shampoo example")}</button><button type="button" id="localTryRefill">${text(c,"Refill shelf")}</button><button type="button" id="localTrySample">${text(c,"Try a mixed-product bill")}</button></div></section>`;
    const form=c.root.querySelector("form");
    form.querySelector("[data-recovery]")?.addEventListener("click",()=>{mode=recover?"login":"recover";draw();});
    c.$("#localTryShampoo").onclick=()=>c.nav("today","example");
    c.$("#localTryRefill").onclick=()=>c.nav("today","sample",{sampleRefills:true});
    c.$("#localTrySample").onclick=()=>c.nav("billing","sample",{mixedPractice:true});
    submitForm(c,form,async fields=>{
      if(setup||recover) samePassword(c,fields,recover?"new_password":"password");
      const payload=Object.fromEntries(fields);delete payload.confirm;
      const response=await c.call(setup?"auth.setup":recover?"auth.recover":"auth.login",payload);
      if(c.signal.aborted)return;
      form.reset();
      if(response.recovery_code) recoveryCard(c,c.root,response.recovery_code,()=>finish(response.user));
      else await finish(response.user);
    });
  };
  draw();
}

export async function localAccountPanel(c, host) {
  if (!c.user) return;
  const owner=c.user.role==="owner";
  host.className="card stack";host.id="localAccount";
  host.innerHTML=`<h2>${text(c,"Account on this device")}</h2>
    <p><strong><bdi>${c.html(c.user.username)}</bdi></strong> · ${text(c,owner?"Shop owner":"Manager")}</p>
    ${c.identity?.can_edit ? `<form id="shopTradingName" class="stack"><label>${text(c,"Shop name")}<input name="name" maxlength="64" required value="${c.html(c.identity.name)}" placeholder="e.g. Lake Road Stores"></label><small>${text(c,"Shown on the counter and new receipts.")}</small><button type="submit">${text(c,"Save shop name")}</button></form>` : ""}
    <button id="localLogout" type="button">${text(c,"Sign out")}</button>
    <details><summary>${text(c,"Change password")}</summary><form class="stack" id="localChangePassword">
    ${password(c,"current_password","Current password",true)}${newPasswords(c,"new_password")}${eye(c)}
    <button type="submit">${text(c,"Change password & sign out")}</button></form></details>
    ${owner?`<details id="localTeam"><summary>${text(c,"Manage staff access")}</summary><div class="stack">
      <form id="localAddManager" class="stack"><h3>${text(c,"Add a manager")}</h3>${username(c)}${newPasswords(c)}${eye(c)}<button type="submit">${text(c,"Add manager")}</button></form>
      <section id="localManagers" class="stack" aria-live="polite"></section><div id="localTeamEdit"></div></div></details>
    <details><summary>${text(c,"Replace recovery code")}</summary><form id="localRotate" class="stack">${password(c,"current_password","Current password",true)}
      <p>${text(c,"Replacing the code stops the old recovery code from working.")}</p><button type="submit">${text(c,"Replace recovery code")}</button></form></details>`:""}`;
  const shopNameForm = host.querySelector("#shopTradingName");
  if (shopNameForm) submitForm(c, shopNameForm, async fields => {
    await c.call("shop.rename", {name:fields.get("name"), expected_name:c.identity.name});
    await c.render();
  });
  host.querySelector("#localLogout").onclick=()=>c.run(async()=>{try { await c.call("auth.logout"); } finally { c.lock(); }});
  submitForm(c,host.querySelector("#localChangePassword"),async f=>{
    samePassword(c,f,"new_password");
    await c.call("auth.changePassword",{current_password:f.get("current_password"),new_password:f.get("new_password")});
    c.lock();
  });
  if(!owner) return;
  const team=host.querySelector("#localTeam"), list=host.querySelector("#localManagers"), editor=host.querySelector("#localTeamEdit");
  let job=0;
  async function update() {
    const current=++job;
    const {members}=await c.call("auth.managers");
    if (current!==job || c.signal.aborted || !team.open) return;
    list.innerHTML=members.length ? `<h3>${text(c,"Managers")}</h3>` : `<p class="muted">${text(c,"No managers yet.")}</p>`;
    for(const member of members) {
      const row=document.createElement("div");row.className="card stack";
      row.innerHTML=`<strong><bdi>${c.html(member.username)}</bdi></strong><small>${text(c,member.active?"Active":"Disabled")}</small>
        <div class="actions">${member.active?`<button data-manager-reset="${Number(member.id)}">${text(c,"Reset password")}</button><button data-manager-disable="${Number(member.id)}">${text(c,"Disable access")}</button>`:`<button data-manager-enable="${Number(member.id)}">${text(c,"Enable access")}</button>`}</div>`;
      for(const button of row.querySelectorAll("button")) button.onclick=()=>{
        const disable=button.hasAttribute("data-manager-disable"),enable=button.hasAttribute("data-manager-enable");
        const title=disable?"Disable access":enable?"Enable access":"Reset password";
        editor.innerHTML=`<form class="card stack" id="localTeamAction"><h3>${text(c,title)} · <bdi>${c.html(member.username)}</bdi></h3>
          ${disable?`<p>${text(c,"This manager will be signed out of this device’s shop.")}</p>`:newPasswords(c,"new_password")+eye(c)}
          <div class="actions"><button class="primary" type="submit">${text(c,title)}</button><button data-cancel type="button">${text(c,"Cancel")}</button></div></form>`;
        editor.querySelector("[data-cancel]").onclick=()=>{editor.replaceChildren();button.focus();};
        const form=editor.querySelector("form");form.querySelector("input,button").focus();
        submitForm(c,form,async f=>{
          const payload={id:member.id};
          if(!disable) {samePassword(c,f,"new_password");payload.new_password=f.get("new_password");}
          await c.call(disable?"auth.disableManager":enable?"auth.enableManager":"auth.resetManager",payload);
          if(c.signal.aborted)return;
          editor.replaceChildren();await update();c.notify(c.tr("Manager account updated."));
        });
      };
      if (member.active) {
        const grant = document.createElement("button");
        grant.type = "button";
        grant.textContent = c.tr(member.developer ? "Revoke developer access to shop name" : "Grant developer access to shop name");
        grant.onclick = () => c.run(async () => {
          await c.call("auth.setDeveloper", {id:member.id, enabled:!member.developer});
          await update();
        });
        row.append(grant);
      }
      list.append(row);
    }
  }
  team.ontoggle=()=>{if(team.open)c.run(update);else {job++;editor.replaceChildren();list.replaceChildren();}};
  submitForm(c,host.querySelector("#localAddManager"),async f=>{
    samePassword(c,f,"password");
    await c.call("auth.addManager",{username:f.get("username"),password:f.get("password")});
    if(c.signal.aborted)return;
    host.querySelector("#localAddManager").reset();await update();c.notify(c.tr("Manager account added."));
  });
  submitForm(c,host.querySelector("#localRotate"),async f=>{
    const result=await c.call("auth.rotateRecovery",{current_password:f.get("current_password")});
    if(!c.signal.aborted) recoveryCard(c,host,result.recovery_code,()=>c.render());
  });
}
