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
    'code{font-size:14px;overflow-wrap:anywhere}footer{font-size:13px;color:#435769;text-align:center;margin:22px 0}</style></head>'+
    '<body><header><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M6 20h3l3-7 4 15 5-20 4 17 3-8 3 3h3" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>Siri-gpt<small>本机设置</small></header>'+inner+
    '<footer>Siri-gpt __VERSION__<br>独立修改版，非 Apple 或 OpenAI 官方应用<br>本页不接收账号密码、API Key 或 Cookie。</footer></body></html>';
}
function busyPage(seconds) {
  return local(page('<article role="status"><h1>正在处理账号请求</h1>'+
    '<p>请勿重复粘贴或提交。页面每 3 秒查看一次本机状态，不会重新提交授权地址。</p>'+
    '<small>本次等待最多还剩 '+Math.max(1,seconds)+' 秒。</small>'+
    '<a class="button" href="'+HOME+'/">查看最新状态</a></article>',true));
}
const errorPage = msg => local(page('<article><h2>未完成操作</h2><p>'+esc(msg)+'</p><a class="button" href="'+HOME+'/">回到本机面板</a></article>'));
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
async function dashboard(note='') {
  const remaining=lockRemaining('account');
  if(remaining)return busyPage(remaining);
  const box=await accounts(),p=chosen(box),pending=await read('pending');
  const waiting=pending?.state && pending.until>now();
  const retry=!waiting && clientOK(pending?.client);
  let out=note?'<aside role="status">'+esc(note)+'</aside>':'';
  if(p?.session){
    if(!p.welcomed) {
      out+='<article role="dialog" aria-label="已授权"><h2>已授权使用 ChatGPT 套餐</h2><p>符合条件的 Siri 问答将使用你的套餐或可用点数，可在 ChatGPT 设置中管理用量。</p>'+manage+action('ack','知道了',hidden(p.key),'')+'</article>';
    }
    out+='<article><small>当前账号 · '+esc(p.label)+'</small><h1>使用 ChatGPT 套餐</h1>'+manage;
    if(p.models.length) {
      out+=action('model','保存模型',hidden(p.key)+'<select name="model" aria-label="选择套餐内的模型">'+p.models.map(m=>
        '<option value="'+esc(m.slug)+'"'+(p.model===m.slug?' selected':'')+'>'+esc(m.name)+(m.image===true?' · 可识图':m.image===false?' · 仅文字':'')+'</option>').join('')+'</select>','');
      out+='<small>当前请求模型 <code>'+esc(p.model)+'</code></small>'+
        '<p>试着说「嘿 Siri，问千问，为什么天空是蓝色的？」</p>';
      const image=p.models.find(m=>m.slug===p.model)?.image;
      out+='<p><b>问答、识图和撰写已启用</b></p><small>'+
        (image===false?'所选模型只支持文字，请更换支持图片的模型。':image===true?'所选模型支持图片输入。':'模型列表未说明识图能力，请用一张无敏感信息的照片测试。')+
        ' 识图时选「询问」。原图不会存入追问记录，追问仅参考文字。图片和撰写内容会发给 OpenAI。</small>';
      const recent=await read('status');
      if(recent && recent.epoch===p.epoch){
        out+='<aside><b>上次成功调用</b><p>'+esc(recent.feature||'Siri 问答')+(recent.image?' · 已提交图片':'')+'</p><small>'+esc(new Date(recent.at*1000).toLocaleString('zh-CN'))+'</small>'+
          '<p>请求模型 <code>'+esc(recent.model)+'</code><br>服务返回的型号 '+(recent.served?'<code>'+esc(recent.served)+'</code>':'未提供')+'</p>';
        if(recent.counts)out+='<small>输入 '+esc(recent.counts.input)+' tokens · 输出 '+esc(recent.counts.output)+' tokens<br>本次请求的用量，实际额度以 ChatGPT 用量页为准。</small>';
        out+='</aside>';
      }
    } else out+='<p>读取本账号支持的模型后才能使用 Siri 问答。</p>';
    out+=action('catalog','刷新可用模型',hidden(p.key))+action('clear','清除本机追问记录')+'</article>';
  } else if(!waiting && !retry) {
    out+='<article><small>Siri 问答 · 识图 · 撰写</small><h1>使用已有的 ChatGPT 订阅</h1>'+
      '<p>前往 <b>auth.openai.com</b> 登录，选择是否允许 Siri-gpt 使用你的套餐额度。无需填写 API Key。</p>'+
      '<p>首次连接时，ChatGPT 会将这个脚本登记为智能体。问答可能占用与 Codex 共用的额度或已允许使用的点数。</p>'+
      '<p>授权后将向 OpenAI 发送匹配的问题、当前照片、撰写内容及必要的文字上下文。模块不保存原图，追问记录含回答和文字，有效期 10 分钟。请关闭请求记录，保留系统发送确认。</p>'+
      action('login','Continue with ChatGPT','','login','target="_blank" rel="noopener"')+
      '<small>仅在 OpenAI 官网登录。成功后回到此页刷新。</small></article>';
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
  } else if(!p?.session) {
    out+='<article><h2>如果 Safari 无法连接本机</h2><p>请保留返回标签页，在原来的本机面板刷新一次，查看「本机回调没有自动打开」。10 分钟内有效，授权码可能更早失效。</p></article>';
  }
  if(box.list.length) {
    out+='<article><details'+(p?.session?'':' open')+'><summary>账号与授权</summary>';
    for(const q of box.list){
      out+='<p>'+esc(q.label)+(p===q?' · 当前':'')+'</p>';
      if(q.session && p!==q)out+=action('switch','切换到这个账号',hidden(q.key));
      out+=action('login','Continue with ChatGPT',hidden(q.key),'login','target="_blank" rel="noopener"');
      if(q.session)out+=action('logout','撤销并退出此账号',hidden(q.key));
    }
    if(p?.session)out+='<details><summary>添加其他账号或工作区</summary>'+action('login','Continue with ChatGPT','','login','target="_blank" rel="noopener"')+'</details>';
    out+='</details></article>';
  }
  out+='<p><a href="/">刷新本机面板</a> · '+manage+'</p><small>登录资料和追问上下文加密保存在小火箭中。对话闲置 10 分钟后，在下次访问时清理。停用前请先退出账号。</small>';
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
  if(path==='/clear'){erase('history');erase('status');return redirect(HOME+'/');}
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
      erase('status');
      if(!ok)return errorPage('已清除本机令牌，但远程撤销未确认。请在 ChatGPT 设置中断开此应用。');
    } else if(path==='/switch') {
      box.active=p.key;
      p.models=[];
      await save('accounts',box);
      erase('history');erase('status');
      await catalog();
    } else {
      need(p.key===box.active,'账号已变化，请刷新。');
      if(path==='/catalog')await catalog();
      else if(path==='/ack'){p.welcomed=true;await save('accounts',box);}
      else if(path==='/model'){
        need(p.models.some(m=>m.slug===data.model),'请从授权账号的可用模型中选择。');
        p.model=data.model;
        await save('accounts',box);
        erase('history');
      }else return local('',404);
    }
    return redirect(HOME+'/');
  });
}
