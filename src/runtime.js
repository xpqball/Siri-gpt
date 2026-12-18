// Script runs in Shadowrocket's WebView. Never call console.log with user input or upstream responses.
const HOME = 'https://siri-gpt.test';
const CALLBACK = 'http://127.0.0.1:53761/auth/callback';
const ISSUER = 'https://auth.openai.com';
const API = 'https://api.openai.com/v1';
const LOGIN = ISSUER + '/api/accounts/authorize';
const TOKEN = ISSUER + '/api/accounts/oauth/token';
const REVOKE = ISSUER + '/api/accounts/oauth/revoke';
const JWKS = ISSUER + '/.well-known/jwks.json';
const USAGE = 'https://chatgpt.com/settings/usage';
const CHAT = /^https:\/\/prod-yabuli\.qianwen\.com\/v1\/sessions\/(?:([\w-]+)\/)?responses(?:\?.*)?$/;
const SCOPE = 'chatgpt.tokens.use.direct';
const KEY = 'Siri-gpt.v1.';
const req = $request;
const url = String(req.url || '');
const method = String(req.method || 'GET').toUpperCase();
const now = () => Math.floor(Date.now()/1000);
const cryptoApi = {getRandomValues:globalThis.crypto?.getRandomValues?.bind(globalThis.crypto),subtle:globalThis.crypto?.subtle};
class Known extends Error {}
function need(test, reason) { if (!test) throw new Known(reason); }
const reason = err => err instanceof Known ? err.message : '运行环境或数据格式异常，请在本机面板重新检查。';
const header = key => String(Object.entries(req.headers||{}).find(([k])=>k.toLowerCase()===key)?.[1] || '');
const json = raw => { try {return JSON.parse(raw);} catch {return null;} };
function encode(bytes) {
  let out='';
  for(let p=0;p<bytes.length;p+=4096) out+=String.fromCharCode(...bytes.subarray(p,p+4096));
  return btoa(out).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decode(s) {
  if(!/^[a-zA-Z0-9_-]+$/.test(s)) throw new Known('编码格式异常。');
  const raw=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
const utf = v => new TextEncoder().encode(v);
const str = bytes => new TextDecoder('utf-8',{fatal:true}).decode(bytes);
function rng(n) {
  need(cryptoApi?.getRandomValues,'此版本的脚本环境缺少安全随机数，无法登录。');
  return cryptoApi.getRandomValues(new Uint8Array(n));
}
function uuid() {
  const b=rng(16);
  b[6]=(b[6]&15)|64;
  b[8]=(b[8]&63)|128;
  return Array.from(b,(v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('');
}
const tok = () => encode(rng(32));
const form = fields => Object.entries(fields).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&');
function parseForm(s) {
  const out=Object.create(null);
  for (const entry of String(s || '').split('&')) {
    const p=entry.indexOf('=');
    if (p<1) continue;
    const k=decodeURIComponent(entry.slice(0,p));
    need(!(k in out),'返回参数重复，请重新授权。');
    out[k]=decodeURIComponent(entry.slice(p+1).replace(/\+/g,' '));
  }
  return out;
}
const getRaw = name => $persistentStore.read(KEY+name) || '';
function putRaw(name,v) {
  need($persistentStore.write(v,KEY+name)!==false && getRaw(name)===v,'小火箭本地存储不可用，已停止。');
}
const erase = name => putRaw(name,'');
let vault;
async function init() {
  need(cryptoApi.getRandomValues && typeof TextEncoder==='function' && typeof TextDecoder==='function'
    && typeof btoa==='function' && typeof atob==='function',
    '当前小火箭 WebView 缺少 Web Crypto 或编码支持。请更新并确认引擎为 webview。未发起授权。');
  need(typeof $argument==='string' && /^[a-f0-9]{64}$/.test($argument),'模块本地参数不完整，请重新导入配套模块。');
  if(!cryptoApi.subtle)cryptoApi.subtle=compat();
  let salt=getRaw('salt');
  if(!salt) { salt=tok(); putRaw('salt',salt); }
  const raw=await cryptoApi.subtle.digest('SHA-256',utf(KEY+$argument+'.'+salt));
  vault=await cryptoApi.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
// Bind the encrypted record to its purpose. A fresh IV is generated on every write.
async function save(name,value) {
  const iv=rng(12);
  const ct=await cryptoApi.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf(KEY+name)},vault,utf(JSON.stringify(value)));
  putRaw(name,encode(iv)+'.'+encode(new Uint8Array(ct)));
}
async function read(name,alt=null) {
  const v=getRaw(name);
  if(!v)return alt;
  try {
    const [iv,ct]=v.split('.');
    return JSON.parse(str(await cryptoApi.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:utf(KEY+name)},vault,decode(ct))));
  } catch {throw new Known('无法解开本地记录。请恢复原配套模块，或从 ChatGPT 撤销授权后清理本机数据。');}
}
const enabledEndpoints = new Set([JWKS,TOKEN,REVOKE,API+'/models',API+'/responses']);
function http(endpoint,options={}) {
  need(enabledEndpoints.has(endpoint),'外部地址未获允许。');
  const headers={Accept:options.stream?'text/event-stream':'application/json'};
  if(options.access) headers.Authorization='Bearer '+options.access;
  const request={url:endpoint,headers,timeout:options.timeout||10,'auto-redirect':false};
  if(options.form) {
    headers['Content-Type']='application/x-www-form-urlencoded';
    request.body=form(options.form);
  } else if(options.json) {
    headers['Content-Type']='application/json';
    request.body=JSON.stringify(options.json);
  }
  return new Promise((resolve,reject)=>{
    $httpClient[request.body?'post':'get'](request,(err,r,data)=>{
      if(err || !r) return reject(new Known('无法连接 OpenAI 或等待超时，请检查网络、可用地区和脚本超时。'));
      const status=Number(r.status || r.statusCode);
      if(status>=300 && status<400) return reject(new Known('官方接口返回跳转，已停止。'));
      const body=typeof data==='string'?data:'';
      resolve({status,body,value:options.stream && status===200?null:json(body)});
    });
  });
}
// The module kills a request after 55 seconds. A crashed script must not leave
// a permanent lock; never replay a submitted callback on refresh.
const LEASE_SECONDS=60;
function lockRemaining(name) {
  const lock=json(getRaw('lock.'+name));
  const remaining=lock?.until-now();
  return lock?.nonce && Number.isFinite(remaining) && remaining>0 && remaining<=LEASE_SECONDS
    ? Math.ceil(remaining) : 0;
}
class Busy extends Known {
  constructor(seconds) {
    super('本机账号正在处理其他请求，请稍后重试。');
    this.seconds=seconds;
  }
}
async function locked(name,fn) {
  const field='lock.'+name;
  const remaining=lockRemaining(name);
  if(remaining)throw new Busy(remaining);
  const nonce=tok();
  putRaw(field,JSON.stringify({nonce,until:now()+LEASE_SECONDS}));
  try {
    if(typeof setTimeout==='function') await new Promise(r=>setTimeout(r,65));
    if(json(getRaw(field))?.nonce!==nonce)throw new Busy(lockRemaining(name));
    return await fn();
  } finally {
    // A nonempty tombstone also works on stores which ignore empty writes.
    if(json(getRaw(field))?.nonce===nonce)putRaw(field,'null');
  }
}
