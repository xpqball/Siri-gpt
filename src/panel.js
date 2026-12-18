const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function local(body,status=200,extra={}) {
  return {response:{status,headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store, max-age=0',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':url===HOME+'/'?'same-origin':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://auth.openai.com; base-uri 'none'; frame-ancestors 'none'",
    ...extra},body}};
}
const redirect = where => local('',303,{Location:where});
function page(inner,poll=false) {
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'+
    (poll?'<meta http-equiv="refresh" content="3;url='+HOME+'/">':'')+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Siri-gpt · 本机设置</title>'+
    '<style>*{box-sizing:border-box}html{font:16px/1.6 -apple-system,system-ui,sans-serif;color:#173345;background:#f1f6f6}'+
    'body{width:min(92%,510px);margin:24px auto}header{display:flex;align-items:center;gap:10px;font-size:20px;font-weight:650;letter-spacing:-.4px}header small{margin-left:auto;font-weight:400;letter-spacing:0;font-size:13px;white-space:nowrap}header svg{flex-shrink:0}@media(max-width:365px){header small{display:none}header{font-size:19px}}article form+small{margin-top:8px}header svg{background:#006859;color:#99f7ce;border-radius:13px;width:40px;height:40px}'+
    'h1{font-size:28px;line-height:1.25;letter-spacing:-.04em;margin:10px 0}h2{font-size:19px;margin:0 0 8px}p{margin:7px 0;color:#405765}'+
    'small{color:#465f66;display:block}article{border:1px solid #dfe9e9;background:white;border-radius:20px;margin:16px 0;padding:19px;overflow-wrap:anywhere}'+
    'button,.button,select,input{display:block;min-height:46px;width:100%;padding:10px 12px;border-radius:13px;font:inherit;margin-top:12px;border:1px solid #d6e4e2;background:white;color:inherit}'+
    'button,.button{text-align:center;font-weight:620;cursor:pointer;text-decoration:none;background:#12695e;color:white;border:none}button.alt{background:#ebf4f3;color:#15554f}button.login{background:#161819;border-radius:32px;color:#fff}'+
    'a{color:#07695e}b{color:#16594f}form{margin:0}summary{font-weight:600;cursor:pointer}details{margin:14px 0}aside{border-radius:16px;background:#d5eee6;padding:14px;margin-top:16px;overflow-wrap:anywhere}'+
    'nav{display:flex;justify-content:space-between;gap:12px;font-size:14px;margin-top:15px;flex-wrap:wrap}.settings{padding:6px 19px}.models>summary{color:#09695e}.models button.choice{background:transparent;border-color:#92bbb5;color:#15554f;text-align:left}button.danger{color:#a42a28;background:#ffefed}.warning{background:#fff2d3}.warning b{color:#874500}aside p{margin:4px 0}aside small{font-size:13px}article h1{font-size:25px}summary{line-height:2.2}'+
    '.log section{border-top:1px solid #dfe9e9;padding:10px 0}.log section p{white-space:pre-wrap;margin:4px 0}.log .fail{color:#a42a28}'+
    'code{font-size:14px;overflow-wrap:anywhere}footer{font-size:13px;color:#435769;text-align:center;margin:22px 0}'+
    '@media(prefers-color-scheme:dark){html{color-scheme:dark;background:#111919;color:#edf7f6}article{background:#1b2627;border-color:#334443}small,p,footer{color:#b9cbce}a,b,.models>summary{color:#86e4d0}aside{background:#203e39}button,.button{color:#102520;background:#93e6d6}.models button.choice,button.alt{color:#bdede3;background:#283a39;border-color:#44635c}input{background:#101a1a;color:white}.warning{background:#503a24}.warning b{color:#ffe3b5}button.login{color:#141c1c;background:#fff}.log section{border-color:#334443}.log .fail{color:#ffb4ab}}'+
    '</style></head>'+
    '<body><header><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M6 20h3l3-7 4 15 5-20 4 17 3-8 3 3h3" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>Siri-gpt<small>本机设置</small></header>'+inner+
    '<footer>Siri-gpt __VERSION__<br>独立项目，非 Apple 或 OpenAI 官方应用</footer></body></html>';
}
function busyPage(seconds) {
  return local(page('<article role="status"><h1>正在处理账号请求</h1>'+
    '<p>请勿重复粘贴或提交。页面每 3 秒查看一次本机状态，不会重新提交授权地址。</p>'+
    '<small>本次等待最多还剩 '+Math.max(1,seconds)+' 秒。</small>'+
    '<a class="button" href="'+HOME+'/">查看最新状态</a></article>',true));
}
const errorPage = msg => local(page('<article><h2>未完成操作</h2><p>'+esc(msg)+'</p><a class="button" href="'+HOME+'/">回到本机面板</a></article>'));
// Shows only the kind of problem and character classes, never the pairing argument.
function argumentPage(e) {
  return local(page('<article class="warning"><h2>'+(e.kind==='missing'?'参数缺失':'参数格式异常')+'</h2><p>'+esc(e.message)+'</p>'+
    '<small>本页只显示参数的长度和字符类型，不显示参数本身。请勿把模块内容发给别人。</small>'+
    '<a class="button" href="'+HOME+'/">改好后重新检查</a></article>'));
}
function sealedPage(e) {
  return local(page('<article><h2>'+(e.kind==='mismatch'?'旧授权无法解密':'本机记录无法读取')+'</h2><p>'+esc(e.message)+'</p>'+
    '<a class="button" href="'+HOME+'/">恢复原模块后重新检查</a>'+
    '<details><summary>清除旧授权，重新登录</summary><small>只清除本机保存的账号、授权和追问记录，不影响证书和模块。旧授权无法从这里远程撤销，请到 ChatGPT 设置的已连接应用中断开旧的 Siri-gpt。</small>'+
    action('reset','清除旧授权并重新登录','','danger')+'</details></article>'));
}
// Works without the vault key, but only clears records that the current argument cannot open.
async function resetVault() {
  need(header('origin')===HOME,'只接受从本机设置页提交的操作。');
  const data=parseForm(req.body);
  need(data.csrf && data.csrf===csrf(),'页面已过期，请刷新后重试。');
  return locked('account',async()=>{
    let sealed=false;
    try { await init(); } catch(e) { if(!(e instanceof Sealed))throw e; sealed=true; }
    for(const n of RECORDS)if(!sealed && getRaw(n) && !(await opens(n)))sealed=true;
    if(sealed){for(const n of [...RECORDS,'check'])erase(n);}
    return redirect(HOME+'/');
  });
}
function csrf() {
  let v=getRaw('csrf');
  if(!v){v=tok();putRaw('csrf',v);}
  return v;
}
function action(path,label,extra='',kind='alt',attrs='') {
  return '<form action="/'+path+'" method="post" autocomplete="off" '+attrs+'>'+
    '<input type="hidden" name="csrf" value="'+csrf()+'">'+extra+
    '<button type="submit" class="'+kind+'"'+(kind==='login'?' data-oai-siwc-button':'')+'>'+esc(label)+'</button></form>';
}
const hidden = key => '<input type="hidden" name="profile" value="'+esc(key)+'">';
const manage = '<a href="'+USAGE+'" rel="noreferrer noopener" target="_blank">管理 ChatGPT 用量</a>';
function modelCaption(m){
  return m.name+(m.image===true?' · 可识图':m.image===false?' · 仅文字':'');
}
function statusCard(recent){
  if(!recent)return '<aside><b>等待首次调用</b><p>试着说「嘿 Siri，问千问，为什么天空是蓝色的？」</p><small>系统仍显示「问千问」。收到 GPT 回复后，刷新这里即可核对模型。</small></aside>';
  const label=esc(recent.feature||'Siri 问答')+(recent.image?' · 已提交图片':'');
  const stamp=esc(new Date(recent.at*1000).toLocaleString('zh-CN'));
  let html='<aside'+(recent.failure?' class="warning"':'')+'><b>'+(recent.failure?'最近调用未完成':'上次成功调用')+'</b><small>'+stamp+'</small><p>'+label+'</p>';
  if(recent.failure)html+='<p>'+esc(recent.failure)+'</p>';
  else{
    if(!recent.served || recent.served!==recent.model)html+='<small>请求模型 <code>'+esc(recent.model)+'</code></small>';
    html+='<p>服务返回的型号 '+(recent.served?'<code>'+esc(recent.served)+'</code>':'未提供')+'</p>';
    if(recent.counts)html+='<small>输入 '+esc(recent.counts.input)+' tokens · 输出 '+esc(recent.counts.output)+' tokens</small>';
  }
  return html+'</aside>';
}
function logCard(rows){
  if(!rows.length)return '';
  let html='<details class="log" open><summary>最近问答（'+rows.length+'）</summary>';
  for(const r of rows.slice().reverse()){
    html+='<section><small>'+esc(new Date(r.at*1000).toLocaleString('zh-CN'))+' · '+esc(r.feature||'Siri 问答')+(r.image?' · 含图片':'')+(r.model?' · '+esc(r.model):'')+'</small>'+
      '<p><b>问</b> '+esc(r.q)+'</p>'+
      (r.failure?'<p class="fail"><b>未完成</b> '+esc(r.failure)+'</p>':'<p><b>答</b> '+esc(r.a||'')+'</p>')+'</section>';
  }
  return html+action('clear','清除问答记录',hidden(rows[0].account))+'</details>';
}
async function workspace(p){
  const model=p.models.find(m=>m.slug===p.model),profile=hidden(p.key);
  const rec=await read('status');
  const refresh=action('catalog','刷新可用模型',profile);
  let html='<article><small>已授权使用 ChatGPT 套餐</small>';
  if(!model)return html+'<h2>还没有可用模型</h2><p>请刷新模型列表，无需重复登录。</p>'+refresh+'</article>';
  const others=p.models.filter(m=>m.slug!==p.model);
  html+='<h1 data-model="'+esc(p.model)+'">'+esc(model.name)+'</h1><small>'+
    (model.image===true?'问答 · 识图 · 撰写':model.image===false?'问答 · 撰写。本模型仅支持文字。':'问答 · 撰写。识图能力待验证。')+'</small>';
  html+='<details class="models"><summary>'+(others.length?'切换模型':'模型管理')+'</summary>';
  for(const m of others)html+=action('model',modelCaption(m),profile+'<input type="hidden" name="model" value="'+esc(m.slug)+'">','choice');
  html+=refresh+'</details>';
  html+=statusCard(rec?.epoch===p.epoch?rec:null);
  html+=logCard((await read('log',[])).filter(r=>r?.account===p.key));
  return html+'<nav><a href="/">刷新状态</a>'+manage+'</nav></article>';
}
async function dashboard() {
  const remaining=lockRemaining('account');
  if(remaining)return busyPage(remaining);
  const box=await accounts(),p=chosen(box),pending=await read('pending');
  const waiting=pending?.state && pending.until>now();
  const retry=!waiting && clientOK(pending?.client);
  let out='';
  if(!waiting && !retry && p?.session)out=await workspace(p);
  else if(!waiting && !retry) {
    out+='<article><small>Siri 问答 · 识图 · 撰写</small><h1>连接 ChatGPT</h1>'+
      '<p>登录后使用套餐内的应用额度或可用点数，可能与 Codex 共用。</p>'+
      '<p>匹配的问题、图片、撰写内容和必要的文字上下文会发送给 OpenAI。请保留系统发送确认并关闭请求记录。</p>'+
      action('login','Continue with ChatGPT','','login','target="_blank" rel="noopener"')+
      '<small>仅在 auth.openai.com 登录。若未跳回，请<a href="/">刷新此页</a>查看授权进度。</small></article>';
  }
  if(waiting) {
    out='<article><h2>等待本机授权返回</h2><p>若 Safari 在 127.0.0.1 提示无法连接，请保留该标签页，展开下方选项。</p>'+
      '<details><summary>本机回调没有自动打开</summary>'+
      '<p>点开 Safari 地址栏，全选并复制完整地址。只在 <code>'+HOME+'</code> 粘贴自己本次登录的返回地址。</p>'+
      '<p>从 <code>'+CALLBACK.slice(7)+'?</code> 开始也可以。保留问号后面的全部内容，省略的 <code>http://</code> 会自动补上。</p>'+
      '<small>请勿分享或截图，也不要填写密码或令牌。完成后可复制无关文字清空剪贴板中的地址。</small>'+
      action('finish','完成本机授权','<input name="callback" type="text" inputmode="url" aria-label="本次登录的完整返回地址" placeholder="粘贴完整返回地址" required spellcheck="false" autocorrect="off" autocapitalize="off" autocomplete="off" maxlength="16384">','')+'</details>'+
      action('cancel','取消本次登录')+'</article>'+out;
  } else if(retry) {
    const notes={
      exchange:'上次在交换授权码时中断。请重新登录，不要再使用旧地址。',
      expired:'上次的授权码已失效。请登录一次，使用刚返回的新地址。',
      verify:'上次没有完成身份验证。请确认网络正常，再重新登录。',
      permission:'上次没有取得可用的套餐授权。请先确认账号允许在应用中使用套餐。'
    };
    const info=notes[pending.stage]||'上次登录已超时。请重新登录。';
    const extra='<input type="hidden" name="resume" value="1">'+(pending.prior?hidden(pending.prior):'');
    out='<article><h1>继续上次注册</h1><p>'+info+'</p>'+
      '<small>仅保留了这次的注册信息。重新登录会生成新的验证参数。</small>'+
      action('login','Continue with ChatGPT',extra,'login','target="_blank" rel="noopener"')+
      action('cancel','放弃本次注册信息')+'</article>'+out;
  }
  if(box.list.length && !waiting && !retry) {
    out+='<article class="settings"><details><summary>'+(p?.session?'账号与授权':'使用已有账号')+'</summary>';
    for(const q of box.list){
      out+='<p>'+esc(q.label)+(p===q?' · 当前':'')+'</p>';
      if(!q.session)out+=action('login','Continue with ChatGPT',hidden(q.key),'login','target="_blank" rel="noopener"');
      else{
        if(p!==q)out+=action('switch','切换到这个账号',hidden(q.key));
        out+='<details><summary>管理授权</summary>'+action('login','重新授权',hidden(q.key),'alt','target="_blank" rel="noopener"')+
          action('logout','撤销并退出此账号',hidden(q.key),'danger')+'</details>';
      }
    }
    if(p?.session)out+='<details><summary>添加账号或工作区</summary>'+action('login','Continue with ChatGPT','','login','target="_blank" rel="noopener"')+'</details>';
    out+='</details>';
    if(p?.session)out+='<details><summary>数据与隐私</summary><small>匹配的问答、图片和撰写内容将发给 OpenAI。模块不保存原图。文字追问记录在本机加密，闲置 10 分钟后在下次访问时清理。最近 20 条问答文字也加密保存在本机，供本页查看。停用前请先撤销授权。</small>'+action('clear','清除追问、问答及调用记录',hidden(p.key))+'</details>';
    out+='</article>';
  }
  return local(page(out));
}
async function completeReturn(callback) {
  await finishLogin(callback);
  try { await catalog(); } catch(e) { return errorPage('已获授权，读取模型时出错。'+reason(e)); }
  return redirect(HOME+'/');
}
async function control() {
  const path=url.slice(HOME.length);
  if(method==='GET' && path==='/') {
    await pruneHistory();
    return dashboard();
  }
  if(method==='GET' && path==='/favicon.ico')return local('',204);
  need(method==='POST' && header('origin')===HOME,'只接受从本机设置页提交的操作。');
  const data=parseForm(req.body);
  need(data.csrf && data.csrf===csrf(),'页面已过期，请刷新后重试。');
  return locked('account',async()=>{
    if(path==='/finish')return completeReturn(pastedCallback(data.callback));
    const box=await accounts();
    const p=box.list.find(x=>x.key===data.profile);
    if(data.profile)need(p,'找不到这个账号。');
    if(path==='/login')return redirect(await startLogin(p,data.resume==='1'));
    if(path==='/cancel'){await save('pending',null);return redirect(HOME+'/');}
    need(p?.session,'请先登录。');
    if(path==='/logout'){
      const ok=await signOut(box,p);
      if(!ok)return errorPage('已清除本机令牌，但远程撤销未确认。请在 ChatGPT 设置中断开此应用。');
    } else if(path==='/switch') {
      if(box.active===p.key)return redirect(HOME+'/');
      box.active=p.key;
      p.models=[];
      await save('accounts',box);
      erase('history');erase('status');erase('log');
      await catalog();
    } else {
      need(p.key===box.active,'账号已变化，请刷新。');
      if(path==='/catalog')await catalog();
      else if(path==='/clear'){erase('history');erase('status');erase('log');}
      else if(path==='/model'){
        need(p.models.some(m=>m.slug===data.model),'请从授权账号的可用模型中选择。');
        if(p.model===data.model)return redirect(HOME+'/');
        p.model=data.model;
        await save('accounts',box);
        erase('history');erase('status');
      }else return local('',404);
    }
    return redirect(HOME+'/');
  });
}
