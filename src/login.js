// Public OAuth client for a personal local installation, following
// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
const accounts = () => read('accounts',{active:'',list:[]});
const chosen = box => box.list.find(p=>p.key===box.active);
const clientOK = s => typeof s==='string' && /^[a-zA-Z0-9_-]{5,256}$/.test(s) && s!=='dynamic_agent_client';
const scopeOK = s => typeof s==='string' && s.split(/\s+/).includes(SCOPE) && s.split(/\s+/).includes('resource.invoke');
async function keys() {
  const res=await http(JWKS);
  need(res.status===200 && Array.isArray(res.value?.keys),'无法读取 OpenAI 签名公钥，未完成授权。');
  return res.value.keys;
}
async function verifyId(jwt,client,nonce,sub) {
  const msg='OpenAI 身份校验失败，未使用这次授权。';
  need(typeof jwt==='string' && jwt.length<32000,msg);
  const parts=jwt.split('.');
  need(parts.length===3,msg);
  const [h,p,s]=parts;
  const head=json(str(decode(h)));
  need(head?.alg==='RS256' && typeof head.kid==='string' && !head.crit,msg);
  const jwk=(await keys()).find(k=>k.kid===head.kid && k.kty==='RSA' && (!k.alg||k.alg==='RS256') && (!k.use||k.use==='sig'));
  need(jwk && decode(jwk.n).length>=256,msg);
  const publicKey=await cryptoApi.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  need(await cryptoApi.subtle.verify('RSASSA-PKCS1-v1_5',publicKey,decode(s),utf(h+'.'+p)),msg);
  const c=json(str(decode(p)));
  const aud=Array.isArray(c?.aud)?c.aud:[c?.aud];
  need(c?.iss===ISSUER && aud.includes(client) && (aud.length===1||c.azp===client) && (!c.azp||c.azp===client),msg);
  need(Number.isFinite(c.exp) && c.exp>now() && (!c.nbf||c.nbf<=now()+30) && Number.isFinite(c.iat) && c.iat<=now()+60,msg);
  need(typeof c.sub==='string' && c.sub.length>0 && (!sub||c.sub===sub) && (!nonce||c.nonce===nonce),msg);
  return c;
}
async function startLogin(prior,resume=false) {
  const previous=resume?await read('pending'):null;
  if(resume)need(previous && clientOK(previous.client) && previous.prior===(prior?.key||'') &&
    (!prior || previous.client===prior.client) && (previous.stage || previous.until<=now()),
    '没有待恢复的注册。请回到本机面板刷新。');
  const client=prior?.client||previous?.client||'';
  let host=getRaw('host');
  if(!host){host='urn:uuid:'+uuid(); putRaw('host',host);}
  const ver=tok(),nonce=tok(),state=tok();
  const codeChallenge=encode(new Uint8Array(await cryptoApi.subtle.digest('SHA-256',utf(ver))));
  const fields={
    response_type:'code',client_id:client||'dynamic_agent_client',
    ext_agent_host_id:host,redirect_uri:CALLBACK,resource:API,state,nonce,
    scope:'openid profile email offline_access resource.invoke '+SCOPE,
    code_challenge:codeChallenge,code_challenge_method:'S256'
  };
  if(!client)fields.agent_name_hint='Siri-gpt';
  await save('pending',{state,ver,nonce,until:now()+600,client,prior:prior?.key||'',uri:CALLBACK});
  return LOGIN+'?'+form(fields);
}
function grant(r,old) {
  need(r && typeof r.access_token==='string' && r.access_token && typeof r.refresh_token==='string' && r.refresh_token
    && /^Bearer$/i.test(r.token_type) && Number.isFinite(r.expires_in) && r.expires_in>0,'授权结果不完整，请重新登录。');
  const scopes=r.scope===undefined && old?old.scopes:r.scope;
  need(scopeOK(scopes),'没有获得使用 ChatGPT 套餐的权限。请确认账号、工作区和授权选项。');
  return {access:r.access_token,refresh:r.refresh_token,expires:now()+r.expires_in,scopes};
}
// The manual paste field accepts the exact loopback path without its leading
// scheme. Never infer a missing host, port, path or query, or visit a pasted URL.
function pastedCallback(value) {
  const raw=typeof value==='string'?value.trim():'';
  const bare=CALLBACK.slice('http://'.length);
  const full=raw.startsWith(bare+'?')?'http://'+raw:raw;
  need(full.startsWith(CALLBACK+'?'),'仅接受本机本次登录的完整返回地址。请复制完整地址，包括端口、路径、问号和后面的内容。');
  return full;
}
async function finishLogin(callback) {
  need(typeof callback==='string' && callback.startsWith(CALLBACK+'?') && callback.length<16384 && !/[\s#\u0000-\u001f\u007f]/.test(callback),'仅接受本机这一次登录的回调。');
  const f=parseForm(callback.slice(CALLBACK.length+1));
  const pending=await read('pending');
  need(f.state && (f.code || f.error),'返回地址不完整。请重新复制这次登录的整条地址。');
  need(pending && pending.until>now() && pending.uri===CALLBACK && f.state===pending.state,'没有匹配的登录请求，或者请求已过期。请重新开始。');
  if(f.error){ await save('pending',null); throw new Known('已取消或未获授权，未发起模型请求。'); }
  need(!f.iss || f.iss===ISSUER,'登录来源不符。');
  const box=await accounts();
  const prior=box.list.find(p=>p.key===pending.prior);
  need(!pending.prior||prior,'原账号已不存在。');
  const client=prior?.client||pending.client||f.client_id;
  need(clientOK(client) && (!f.client_id||client===f.client_id) && f.code,'授权注册信息不完整或与原账号不符。');
  // Replace the one-use PKCE challenge with only the registration reference.
  // A timeout or invalid_grant can now resume with fresh state/nonce/verifier.
  // This record is not an authenticated account and cannot authorize inference.
  const stage=step=>save('pending',{stage:step,client,prior:pending.prior||''});
  await stage('exchange');
  const res=await http(TOKEN,{form:{grant_type:'authorization_code',code:f.code,code_verifier:pending.ver,redirect_uri:pending.uri,client_id:client,resource:API}});
  if(res.status!==200){
    if(res.value?.error==='invalid_grant'||res.value?.error?.code==='invalid_grant'){
      await stage('expired');
      throw new Known('这次授权码已失效。请回到本机面板，使用原注册重新登录一次。');
    }
    throw new Known('未完成授权码交换。请回到本机面板查看登录状态。');
  }
  await stage('verify');
  const c=await verifyId(res.value?.id_token,client,pending.nonce,prior?.sub);
  let live;
  try {live=grant(res.value);} catch (e) {
    await stage('permission');
    if(res.value?.refresh_token)try {
      await http(REVOKE,{form:{token:res.value.refresh_token,token_type_hint:'refresh_token',client_id:client}});
    } catch {}
    throw e;
  }
  let profile=box.list.find(p=>p.client===client);
  need(!profile||profile.sub===c.sub,'账号身份不一致，未替换已有授权。');
  if(!profile) {
    profile={key:uuid(),client,sub:c.sub,model:'',models:[]};
    box.list.push(profile);
  }
  const email=typeof c.email==='string'?c.email:'';
  profile.label=(email.includes('@')?email.slice(0,1)+'•••@'+email.split('@').pop().slice(0,50):'ChatGPT')+' · '+profile.key.slice(0,5);
  profile.session={...live,id:res.value.id_token};
  profile.models=[];
  profile.epoch=uuid();
  box.active=profile.key;
  await save('accounts',box);
  await save('pending',null);
  erase('history');
  return profile;
}
async function activeAccess() {
  const box=await accounts();
  const p=chosen(box);
  need(p?.session && scopeOK(p.session.scopes),'请在 Safari 打开 '+HOME+'/ ，授权使用 ChatGPT 订阅。');
  if(p.session.expires<=now()+90) {
    const r=await http(TOKEN,{form:{grant_type:'refresh_token',client_id:p.client,resource:API,refresh_token:p.session.refresh}});
    if(r.status!==200) {
      if(r.value?.error==='invalid_grant' || r.status===401) {
        delete p.session;
        await save('accounts',box);
        erase('history');
        throw new Known('授权已失效，请在本机面板重新登录。');
      }
      throw new Known('授权续期暂时失败，请稍后重试。');
    }
    const updated=grant(r.value,p.session);
    if(r.value.id_token) await verifyId(r.value.id_token,p.client,'',p.sub);
    p.session={...updated,id:r.value.id_token||p.session.id};
    await save('accounts',box);
  }
  return p;
}
function upstreamFailure(status,code='') {
  if(code==='subscription_sharing_unsupported_capability')return '套餐或模型不支持这项功能。请在本机面板改用其他可用模型。';
  if(status===401) return '授权不可用，请在本机面板重新登录。';
  if(status===429 || code==='subscription_sharing_usage_limit_exceeded')return 'ChatGPT 套餐或应用用量已达上限，请在 ChatGPT 设置中查看用量。';
  if(code==='subscription_sharing_usage_unavailable')return '当前套餐用量暂不可用，请检查 ChatGPT 设置或稍后重试。';
  if(status===403)return '访问未获允许，请核对地区、套餐授权与工作区权限。';
  if(status===404||status===400)return '模型或请求不受支持，请在本机面板刷新模型并重新选择。';
  return 'OpenAI 暂时无法完成请求，请稍后再试。';
}
async function catalog(profile) {
  const p=profile || await activeAccess();
  const r=await http(API+'/models',{access:p.session.access});
  need(r.status===200,upstreamFailure(r.status,r.value?.error?.code));
  const models=(Array.isArray(r.value?.models)?r.value.models:[])
    .filter(m=>m.visibility==='list' && typeof m.slug==='string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(m.slug))
    .map(m=>({slug:m.slug,name:String(m.display_name||m.slug).slice(0,100),image:Array.isArray(m.input_modalities)?m.input_modalities.includes('image'):null}));
  need(models.length,'该授权未返回可选模型，请检查 ChatGPT 套餐使用权限。');
  const box=await accounts(),selected=chosen(box);
  need(selected?.key===p.key,'账号已切换，请重试。');
  const previous=selected.model;
  selected.models=models;
  if(!models.some(m=>m.slug===selected.model)) selected.model=(models.find(m=>m.image===true)||models[0]).slug;
  await save('accounts',box);
  if(previous && selected.model!==previous){erase('history');erase('status');}
  return selected;
}
async function readyProfile(){
  const p=await activeAccess();
  return p.model && p.models.some(m=>m.slug===p.model) ? p : catalog(p);
}
async function signOut(box,p) {
  const refresh=p.session?.refresh;
  delete p.session;
  p.models=[];p.model='';
  const active=box.active===p.key;
  if(active)box.active='';
  await save('accounts',box);
  if(active){erase('history');erase('status');erase('pending');erase('log');}
  if(!refresh)return true;
  for(const pause of [0,400]) {
    try {
      if(pause && typeof setTimeout==='function')await new Promise(r=>setTimeout(r,pause));
      const r=await http(REVOKE,{form:{token:refresh,token_type_hint:'refresh_token',client_id:p.client},timeout:7});
      if(r.status===200)return true;
      if(r.status<500)break;
    } catch {}
  }
  return false;
}
