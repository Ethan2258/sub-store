// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

pub const WEBAUTHN_BROWSER_JS: &str = include_str!("../public/webauthn-browser.js");

pub const PAGE_CSP: &str = "default-src 'none'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const PAGE_CSS: &str = r###"
:root{color-scheme:light;--bg:#f4f3ee;--text:#1f1e1d;--text-2:#2f2e2b;--muted:#5e5d59;--placeholder:#75746e;--glass-stroke:#1f1e1d14;--glass-highlight:transparent;--glass-fill:#edebe4;--glass-sheen:transparent;--card:#ffffff;--group:#f7f6f2;--divider:#1f1e1d14;--btn-from:#b5553a;--btn-to:#b5553a;--btn-text:#fff;--ring:#b5553a33;--shadow:0 1px 2px #1f1e1d0a,0 12px 32px #1f1e1d0f;--orb-1:transparent;--orb-2:transparent;--orb-3:transparent;--glow:none;--font:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display","Helvetica Neue","PingFang SC","Noto Sans SC","Source Han Sans SC",sans-serif}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#1a1918;--text:#f2f1ec;--text-2:#dedbd2;--muted:#b8b5ac;--placeholder:#9c9a92;--glass-stroke:#ffffff12;--glass-highlight:transparent;--glass-fill:#2c2b28;--glass-sheen:transparent;--card:#232220;--group:#2c2b28;--divider:#ffffff12;--btn-from:#d97757;--btn-to:#d97757;--btn-text:#1a1918;--ring:#d9775740;--shadow:0 16px 40px #00000066;--orb-1:transparent;--orb-2:transparent;--orb-3:transparent;--glow:none}}
*{box-sizing:border-box}
html{height:100%;background:var(--bg)}
body{margin:0;min-height:100%;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:max(24px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));background:var(--glow),var(--bg);color:var(--text);font-family:var(--font);-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent;overflow-x:hidden}
main{position:relative;width:min(100%,384px);padding:36px 24px 22px;border-radius:28px;background-color:var(--card);background-image:linear-gradient(165deg,var(--glass-sheen) 0%,transparent 46%);border:1px solid var(--glass-stroke);box-shadow:var(--shadow),inset 0 1px 0 var(--glass-highlight);;animation:enter .6s cubic-bezier(.2,.8,.2,1) both;transition:opacity .26s ease,transform .26s ease}
@keyframes enter{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}
main.shake{animation:shake .42s cubic-bezier(.36,.07,.19,.97) both}
@keyframes shake{10%,90%{transform:translateX(-1px)}20%,80%{transform:translateX(3px)}30%,50%,70%{transform:translateX(-6px)}40%,60%{transform:translateX(6px)}}
body.leaving main{opacity:0;transform:scale(.97)}
.brand{display:flex;flex-direction:column;align-items:center;text-align:center;margin-bottom:28px}
.icon{display:grid;place-items:center;width:68px;height:68px;border-radius:18px;background:linear-gradient(145deg,var(--btn-from),var(--btn-to));color:var(--btn-text);box-shadow:0 6px 16px #0000001f}
.icon svg{width:60px;height:60px;display:block}
h1{margin:18px 0 0;font-size:26px;line-height:1.15;font-weight:700;letter-spacing:-.02em}
.sub{margin:6px 0 0;font-size:15px;line-height:1.4;color:var(--muted)}
.group{position:relative;border-radius:16px;background:var(--group);border:1px solid var(--glass-stroke);box-shadow:0 4px 14px #0000000a,inset 0 1px 0 var(--glass-highlight);transition:box-shadow .2s ease,border-color .2s ease}
.group:focus-within{box-shadow:0 0 0 4px var(--ring),0 4px 14px #0000000a,inset 0 1px 0 var(--glass-highlight)}
.field{position:relative;display:flex;align-items:center;min-height:52px;padding:0 0 0 16px;gap:12px;cursor:text}
.field+.field::before{content:"";position:absolute;left:16px;right:0;top:0;height:1px;background:var(--divider);transform:scaleY(.5);transform-origin:top}
.field span{flex:0 0 auto;min-width:3.2em;font-size:16px;color:var(--text-2)}
input{flex:1;width:100%;min-width:0;height:52px;margin:0;padding:0 44px 0 0;border:0;outline:none;border-radius:0;background:transparent;color:var(--text);font:inherit;font-size:17px;-webkit-appearance:none;appearance:none}
input::placeholder{color:var(--placeholder)}
input:-webkit-autofill,input:-webkit-autofill:hover,input:-webkit-autofill:focus,input:autofill{-webkit-text-fill-color:var(--text);caret-color:var(--text);-webkit-box-shadow:0 0 0 1000px var(--group) inset;box-shadow:0 0 0 1000px var(--group) inset;background-color:var(--group)!important;transition:background-color 99999s ease 0s}
input::selection{background:var(--ring)}
.btn{position:relative;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:52px;margin:0;padding:0 20px;border-radius:999px;font:inherit;font-size:17px;font-weight:600;letter-spacing:-.01em;text-decoration:none;cursor:pointer;-webkit-appearance:none;appearance:none;transition:transform .18s ease,opacity .18s ease,box-shadow .18s ease}
.btn:active:not(:disabled){transform:scale(.98);opacity:.84}
.btn:disabled{cursor:default}
.btn:focus-visible{outline:none;box-shadow:0 0 0 4px var(--ring)}
.primary{margin-top:16px;border:0;color:var(--btn-text);background:var(--btn-from);box-shadow:none}
.glass{border:1px solid var(--glass-stroke);color:var(--text);font-weight:500;background:var(--glass-fill);box-shadow:none}
.glass+.glass,.primary+.glass{margin-top:12px}
.plain{height:44px;margin-top:8px;border:0;background:transparent;color:var(--muted);font-size:15px;font-weight:400}
.btn svg{width:20px;height:20px;flex:none}
.btn .label,.btn .icon-ok{transition:opacity .18s ease,transform .18s ease}
.btn .spin,.btn .icon-ok{position:absolute;left:50%;top:50%;opacity:0;pointer-events:none}
.btn .spin{width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;transition:opacity .18s ease}
.btn .icon-ok{width:22px;height:22px;margin:-11px 0 0 -11px;transform:scale(.6)}
.btn[data-state=loading] .spin{opacity:.9;animation:spin .7s linear infinite}
.btn[data-state=loading] .label,.btn[data-state=done] .label{opacity:0}
.btn[data-state=done] .icon-ok{opacity:1;transform:none}
@keyframes spin{to{transform:rotate(360deg)}}
.or{display:flex;align-items:center;gap:12px;margin:20px 4px;color:var(--muted);font-size:13px}
.or::before,.or::after{content:"";flex:1;height:1px;background:var(--divider)}
.status{display:flex;align-items:center;justify-content:center;gap:6px;min-height:20px;margin:16px 0 0;font-size:14px;line-height:20px;text-align:center;color:var(--muted)}
.status.error{color:var(--text);font-weight:500}
.status.error::before{content:"!";display:inline-grid;place-items:center;flex:none;width:18px;height:18px;border-radius:50%;background:var(--text);color:var(--bg);font-size:12px;font-weight:700;line-height:1}
.status:empty::before{display:none}
[hidden]{display:none!important}
@media (max-width:380px){main{padding:32px 18px 18px;border-radius:24px}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
"###;

const LOGO: &str = r###"<svg viewBox="0 0 108 108" aria-hidden="true"><path d="M57.7183124,39.2119247 C61.1183124,28.9119247 51.2183124,18.6119247 40.9183124,21.7119247 C38.3183124,22.5119247 34.5183124,25.5119247 29.1183124,30.9119247 L21.2183124,38.9119247 L23.4183124,41.1119247 L25.6183124,43.3119247 L33.4183124,35.6119247 C39.8183124,29.2119247 41.7183124,27.9119247 44.4183124,27.9119247 C51.6183124,27.9119247 54.1183124,36.1119247 48.6183124,41.4119247 L45.6183124,44.3119247 L47.8183124,46.6119247 L50.0183124,48.9119247 L53.3183124,45.7119247 C55.1183124,44.0119247 57.1183124,41.0119247 57.7183124,39.2119247 Z" fill="currentColor" transform="translate(39.809156, 35.031598) scale(-1, 1) rotate(-360.000000) translate(-39.809156, -35.031598) "/><path d="M49.4,60.392072 L43.6,54.5 L46.5,51.5 L49.4,48.5 L47.2,46.3 L45,44 L39.8,49.3 L34.5,54.5 L39.5,59.5 C42.2,62.2 44.7,64.5 45.1,64.5 C45.3,64.5 46.7333333,63.1306907 49.4,60.392072 Z" fill="currentColor" transform="translate(41.950000, 54.250000) scale(-1, 1) rotate(-180.000000) translate(-41.950000, -54.250000) "/><path d="M73.3,60.392072 L67.5,54.5 L70.4,51.5 L73.3,48.5 L71.1,46.3 L68.9,44 L63.7,49.3 L58.4,54.5 L63.4,59.5 C66.1,62.2 68.6,64.5 69,64.5 C69.2,64.5 70.6333333,63.1306907 73.3,60.392072 Z" fill="currentColor" transform="translate(65.850000, 54.250000) rotate(-180.000000) translate(-65.850000, -54.250000) "/><path d="M31,79.0608814 C27.5,75.0608814 27.1,70.6608814 30,67.7608814 C33.1,64.6608814 38,65.1608814 41.5,68.7608814 L44.4,71.7608814 L46.7,69.5608814 L49,67.3608814 L45.8,64.0608814 C39.6,57.6608814 31.5,57.2608814 25.6,63.2608814 C19.6,69.1608814 19.9,76.8608814 26.3,83.4608814 L29.4,86.7608814 L31.7,84.5608814 L33.9,82.4608814 L31,79.0608814 Z" fill="currentColor" transform="translate(35.146221, 72.880441) scale(-1, 1) rotate(-180.000000) translate(-35.146221, -72.880441) "/><path d="M68.7075588,41.2119247 C65.2075588,37.2119247 64.8075588,32.8119247 67.7075588,29.9119247 C70.8075588,26.8119247 75.7075588,27.3119247 79.2075588,30.9119247 L82.1075588,33.9119247 L84.4075588,31.7119247 L86.7075588,29.5119247 L83.5075588,26.2119247 C77.3075588,19.8119247 69.2075588,19.4119247 63.3075588,25.4119247 C57.3075588,31.3119247 57.6075588,39.0119247 64.0075588,45.6119247 L67.1075588,48.9119247 L69.4075588,46.7119247 L71.6075588,44.6119247 L68.7075588,41.2119247 Z" fill="currentColor" transform="translate(72.853779, 35.031484) scale(-1, 1) rotate(-360.000000) translate(-72.853779, -35.031484) "/><path d="M86.1,77.0606524 C89.5,66.7606524 79.6,56.4606524 69.3,59.5606524 C66.7,60.3606524 62.9,63.3606524 57.5,68.7606524 L49.6,76.7606524 L51.8,78.9606524 L54,81.1606524 L61.8,73.4606524 C68.2,67.0606524 70.1,65.7606524 72.8,65.7606524 C80,65.7606524 82.5,73.9606524 77,79.2606524 L74,82.1606524 L76.2,84.4606524 L78.4,86.7606524 L81.7,83.5606524 C83.5,81.8606524 85.5,78.8606524 86.1,77.0606524 Z" fill="currentColor" transform="translate(68.190844, 72.880326) scale(-1, 1) rotate(-180.000000) translate(-68.190844, -72.880326) "/></svg>"###;

const ICON_PASSKEY: &str = r###"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="7.5" r="3.5"/><path d="M2.5 20v-1a5.5 5.5 0 0 1 9.2-4.1"/><circle cx="18" cy="11.5" r="2.5"/><path d="M18 14v6.5m0-2.5h2m-2-2h1.5"/></svg>"###;

const BUTTON_PARTS: &str = r###"<span class="spin" aria-hidden="true"></span><svg class="icon-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>"###;

const CLIENT_COMMON: &str = r###"
var SWA=window.SimpleWebAuthnBrowser,card=document.querySelector('main'),statusEl=document.getElementById('status');
function say(msg,kind){statusEl.textContent=msg||'';statusEl.className='status'+(kind?' '+kind:'')}
function fail(msg){say(msg,'error');card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake')}
function setState(btn,state){if(btn)btn.dataset.state=state||''}
function isAbort(e){return !e||e.name==='AbortError'||e.code==='ERROR_CEREMONY_ABORTED'}
function report(flow,e){fetch('/_auth/client-error',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({flow:flow,name:e&&e.name,message:e&&e.message})}).catch(function(){})}
async function post(url,body){
  var r;
  try{r=await fetch(url,{method:'POST',credentials:'same-origin',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined})}
  catch(e){var n=new Error('网络异常，请检查网络后重试');n.name='NetworkError';throw n}
  var d={};try{d=await r.json()}catch(e){}
  if(!r.ok){var err=new Error(d.error||('请求失败 ('+r.status+')'));err.name='ServerError';err.status=r.status;throw err}
  return d;
}
function leave(to){setTimeout(function(){document.body.classList.add('leaving');setTimeout(function(){location.replace(to)},260)},360)}
card.addEventListener('animationend',function(){card.classList.remove('shake')});
"###;

const LOGIN_SCRIPT_BODY: &str = r###"
var form=document.getElementById('login'),user=document.getElementById('username'),pass=document.getElementById('password'),
  submitBtn=document.getElementById('submit'),passkeyBtn=document.getElementById('passkey'),
  ret=form.elements['return'].value||'/',busy=false,modal=false,conditional=false,armedAt=0,queue=Promise.resolve();
var fine=window.matchMedia&&matchMedia('(pointer: fine)').matches;
if(passkeyBtn&&!(window.PublicKeyCredential&&SWA)){passkeyBtn.hidden=true;document.getElementById('or').hidden=true;passkeyBtn=null}
function lock(on){busy=on;submitBtn.disabled=on;if(passkeyBtn)passkeyBtn.disabled=on}
function done(btn,to){setState(btn,'done');say('登录成功，正在进入 Sub-Store');leave(to||ret)}
function focusField(){if(!fine||busy)return;var el=user.value?pass:user;if(document.activeElement!==el)el.focus({preventScroll:true})}
// Challenge requests go out one at a time so answers arrive in order.
function options(autofill){var p=queue.then(function(){return post('/_auth/passkey/auth/options'+(autofill?'?autofill=1':''))});queue=p.catch(function(){});return p}

form.addEventListener('submit',async function(ev){
  ev.preventDefault();
  if(busy)return;
  // Autofill can submit before the password arrives; just wait for it.
  if(!pass.value){say('');pass.focus();return}
  lock(true);setState(submitBtn,'loading');say('');
  try{
    var d=await post('/_auth/login',{username:user.value,password:pass.value,return:ret});
    done(submitBtn,d.redirect);
  }catch(e){
    lock(false);setState(submitBtn,'');
    fail(e.message||'登录失败');
    pass.focus();pass.select();
    arm();
  }
});

async function verify(credential,btn){
  lock(true);setState(btn,'loading');say('正在验证通行密钥');
  var d=await post('/_auth/passkey/auth/verify',{credential:credential,return:ret});
  done(btn,d.redirect);
}

// Passkey suggestions in the username / password autofill menu
// (1Password inline menu, iCloud Keychain, Chrome). The challenge is
// refreshed before the server's 5 minute limit so a page left open
// still signs in on the first try.
async function arm(){
  if(!conditional||busy||modal)return;
  armedAt=Date.now();
  var o,c;
  try{o=await options(true)}catch(e){return} // retried by keepFresh
  if(busy||modal)return;
  setTimeout(focusField,120);
  try{c=await SWA.startAuthentication({optionsJSON:o,useBrowserAutofill:true})}
  catch(e){if(!isAbort(e)&&e.name!=='NotAllowedError')report('autofill',e);return}
  try{await verify(c,submitBtn)}
  catch(e){
    lock(false);setState(submitBtn,'');
    report('autofill',e);fail(e.message||'通行密钥验证失败');
    setTimeout(arm,800);
  }
}
function keepFresh(){if(document.visibilityState==='visible'&&conditional&&!busy&&!modal&&Date.now()-armedAt>240000)arm()}
setInterval(keepFresh,30000);
document.addEventListener('visibilitychange',keepFresh);

if(passkeyBtn)passkeyBtn.addEventListener('click',async function(){
  if(busy)return;
  modal=true;lock(true);setState(passkeyBtn,'loading');say('');
  try{
    var o=await options(false);
    var c=await SWA.startAuthentication({optionsJSON:o});
    modal=false;
    await verify(c,passkeyBtn);
  }catch(e){
    modal=false;lock(false);setState(passkeyBtn,'');
    if(e.name==='NotAllowedError'||isAbort(e))say('已取消通行密钥验证');
    else{report('authenticate',e);fail(e.message||'通行密钥验证失败')}
    arm();
  }
});

window.addEventListener('pageshow',function(ev){
  if(!ev.persisted)return;
  document.body.classList.remove('leaving');lock(false);setState(submitBtn,'');setState(passkeyBtn,'');say('');armedAt=0;keepFresh();
});

(async function(){
  try{conditional=!!(passkeyBtn&&SWA&&await SWA.browserSupportsWebAuthnAutofill())}catch(e){conditional=false}
  if(conditional)arm();else focusField();
})();
"###;

const SETTINGS_SCRIPT_TAIL: &str = r###"
document.documentElement.dataset.passkeyReady=SWA?'true':'false';
if(!(window.PublicKeyCredential&&SWA))reg.hidden=true;
reg.addEventListener('click',async function(){
  if(reg.disabled)return;
  reg.disabled=true;setState(reg,'loading');say('');
  try{
    var o=await post('/_auth/passkey/register/options');
    var c=await SWA.startRegistration({optionsJSON:o});
    await post('/_auth/passkey/register/verify',c);
    n+=1;count.textContent='已添加 '+n+' 个通行密钥';
    setState(reg,'done');say('通行密钥已添加，下次可直接用它登录');
    setTimeout(function(){setState(reg,'');reg.disabled=false},1600);
  }catch(e){
    reg.disabled=false;setState(reg,'');
    if(e.name==='NotAllowedError'||isAbort(e))say('已取消添加');
    else{report('register',e);fail(e.name==='InvalidStateError'?'这个设备上的通行密钥已经添加过了':(e.message||'添加失败'))}
  }
});
document.getElementById('logout').addEventListener('click',async function(){
  try{await post('/_auth/logout')}catch(e){}
  location.replace('/_auth/login');
});
})();
"###;

pub fn safe_return(value: Option<&str>) -> String {
    let Some(v) = value else {
        return "/".to_string();
    };
    if !v.starts_with('/') || v.starts_with("//") || v.starts_with("/\\") {
        return "/".to_string();
    }
    if v.chars().any(|c| (c as u32) <= 0x1F || (c as u32) == 0x7F) {
        return "/".to_string();
    }
    v.to_string()
}

pub fn escape_html(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn render_page(title: &str, content: &str, script: &str) -> String {
    format!(
        "<!doctype html>\n\
<html lang=\"zh-CN\">\n\
<head>\n\
<meta charset=\"utf-8\">\n\
<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n\
<meta name=\"color-scheme\" content=\"light dark\">\n\
<meta name=\"theme-color\" content=\"#f5f5f7\" media=\"(prefers-color-scheme: light)\">\n\
<meta name=\"theme-color\" content=\"#000000\" media=\"(prefers-color-scheme: dark)\">\n\
<meta name=\"robots\" content=\"noindex,nofollow\">\n\
<title>{title}</title>\n\
<link rel=\"icon\" href=\"/favicon.ico\">\n\
<link rel=\"apple-touch-icon\" href=\"/apple-touch-icon.png\">\n\
<style>{PAGE_CSS}</style>\n\
</head>\n\
<body>\n\
<main>{content}</main>\n\
<script src=\"/_auth/webauthn-browser.js\"></script>\n\
<script>{script}</script>\n\
</body>\n\
</html>"
    )
}

fn render_brand(title: &str, subtitle: &str) -> String {
    format!(
        "<div class=\"brand\"><div class=\"icon\">{LOGO}</div><h1>{title}</h1><p class=\"sub\">{subtitle}</p></div>"
    )
}

pub fn render_login(error: &str, return_to: &str, username: &str, has_passkey: bool) -> String {
    let truncated_user: String = username.chars().take(128).collect();
    let safe_user = escape_html(&truncated_user);
    let safe_ret = escape_html(return_to);
    let safe_err = escape_html(error);
    let webauthn = if has_passkey { " webauthn" } else { "" };
    let passkey_block = if has_passkey {
        format!(
            "<div class=\"or\" id=\"or\">或</div>\n  <button id=\"passkey\" class=\"btn glass\" type=\"button\">{ICON_PASSKEY}<span class=\"label\">使用通行密钥登录</span>{BUTTON_PARTS}</button>"
        )
    } else {
        String::new()
    };
    let err_class = if error.is_empty() { "" } else { " error" };
    let brand_html = render_brand("Sub-Store", "登录后管理你的订阅");

    let content = format!(
        "\n  {brand_html}\n\
  <form id=\"login\" method=\"post\" action=\"/_auth/login\" autocomplete=\"on\" novalidate>\n\
    <input type=\"hidden\" name=\"return\" value=\"{safe_ret}\">\n\
    <div class=\"group\">\n\
      <label class=\"field\" for=\"username\"><span>用户名</span>\n\
        <input id=\"username\" name=\"username\" type=\"text\" autocomplete=\"username{webauthn}\" autocapitalize=\"none\" autocorrect=\"off\" spellcheck=\"false\" enterkeyhint=\"next\" placeholder=\"admin\" value=\"{safe_user}\" required>\n\
      </label>\n\
      <label class=\"field\" for=\"password\"><span>密码</span>\n\
        <input id=\"password\" name=\"password\" type=\"password\" autocomplete=\"current-password{webauthn}\" enterkeyhint=\"go\" placeholder=\"管理密码\" required>\n\
      </label>\n\
    </div>\n\
    <button id=\"submit\" class=\"btn primary\" type=\"submit\"><span class=\"label\">登录</span>{BUTTON_PARTS}</button>\n\
  </form>\n\
  {passkey_block}\n\
  <p id=\"status\" class=\"status{err_class}\" role=\"status\" aria-live=\"polite\">{safe_err}</p>\n"
    );

    let script = format!("(function(){{\n{CLIENT_COMMON}{LOGIN_SCRIPT_BODY}}})();");
    render_page("登录 · Sub-Store", &content, &script)
}

pub fn render_settings(count: usize) -> String {
    let subtitle = if count > 0 {
        format!("<span id=\"count\">已添加 {count} 个通行密钥</span>")
    } else {
        "<span id=\"count\">尚未添加通行密钥</span>".to_string()
    };
    let brand_html = render_brand("安全设置", &subtitle);
    let content = format!(
        "\n  {brand_html}\n\
  <a class=\"btn primary\" href=\"/\"><span class=\"label\">进入 Sub-Store</span></a>\n\
  <button id=\"register\" class=\"btn glass\" type=\"button\">{ICON_PASSKEY}<span class=\"label\">添加通行密钥</span>{BUTTON_PARTS}</button>\n\
  <button id=\"logout\" class=\"btn plain\" type=\"button\">退出登录</button>\n\
  <p id=\"status\" class=\"status\" role=\"status\" aria-live=\"polite\"></p>\n"
    );

    let script = format!(
        "(function(){{\n{CLIENT_COMMON}\nvar reg=document.getElementById('register'),count=document.getElementById('count'),n={count};{SETTINGS_SCRIPT_TAIL}"
    );
    render_page("安全设置 · Sub-Store", &content, &script)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_return_blocks_open_redirects_and_control_chars() {
        assert_eq!(safe_return(Some("/subs")), "/subs");
        assert_eq!(safe_return(Some("/_auth/settings")), "/_auth/settings");
        assert_eq!(safe_return(Some("//evil.example")), "/");
        assert_eq!(safe_return(Some("/\\evil.example")), "/");
        assert_eq!(safe_return(Some("https://evil.example")), "/");
        assert_eq!(safe_return(Some("/ok\r\nSet-Cookie: a=b")), "/");
        assert_eq!(safe_return(None), "/");
    }
}
