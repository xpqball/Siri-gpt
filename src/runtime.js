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
// Storage prefix from earlier versions; keep it so existing logins still open.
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
// The shortcut key is derived from the pairing argument, so it needs no storage and changes with it.
let shortcutKey='';
// Three different failures, three different fixes. Never echo the argument itself:
// the diagnostics below report only its type, length and character classes.
class ArgumentProblem extends Known {
  constructor(kind,message) { super(message); this.kind=kind; }
}
class Sealed extends Known {
  constructor(kind,message) { super(message); this.kind=kind; }
}
const PAIRING_HELP='配对参数是 64 位数字和小写字母 a～f，不加引号、空格或其他文字。在小火箭「配置 → 模块」点 siri-gpt 模块，选「编辑参数」，填在「配对参数」里。';
function argumentFacts(text) {
  const facts=['共 '+text.length+' 个字符'];
  if(text!==text.trim())facts.push('首尾有空格或换行');
  if(/["'\u201c\u201d\u2018\u2019`]/.test(text))facts.push('带有引号');
  if(/[^\x20-\x7e]/.test(text.trim()))facts.push('含中文、全角或不可见字符');
  if(/[=&]/.test(text))facts.push('含 = 或 &');
  if(/%[0-9a-f]{2}/i.test(text))facts.push('含 % 编码');
  const hex=(text.match(/[0-9a-f]/gi)||[]).length;
  facts.push('其中数字和 a～f 字母 '+hex+' 个');
  return facts.join('，');
}
// Shadowrocket builds differ in how they hand over argument=: as typed, trimmed,
// quoted, percent-encoded, as key=value, or as an object for #!arguments.
// Accept exactly one standalone 64-digit hex value in any of these shapes.
function pairingSecret(raw) {
  const missing=detail=>new ArgumentProblem('missing','参数缺失：'+detail+PAIRING_HELP+'保存后重新连接小火箭。');
  if(raw===undefined || raw===null)throw missing('小火箭没有把配对参数传给脚本。');
  let texts;
  if(typeof raw==='string' || typeof raw==='number')texts=[String(raw)];
  else if(typeof raw==='object')texts=Object.values(raw).filter(v=>typeof v==='string'||typeof v==='number').map(String);
  else throw new ArgumentProblem('format','参数格式异常：脚本收到的参数类型是 '+typeof raw+'，不是文字。'+PAIRING_HELP);
  if(!texts.some(t=>t.trim()))throw missing('小火箭传来的配对参数是空的。');
  // Tell the two unfilled shapes apart: the default means Shadowrocket substituted the
  // module parameter; a literal placeholder means it did not substitute at all.
  if(texts.every(t=>/^\s*未填写\s*$/.test(t)))throw missing('「编辑参数」里的配对参数还是默认的「未填写」，或者改完后还没有重新连接。');
  if(texts.every(t=>/^\s*\{\{\{[^}]*\}\}\}\s*$/.test(t)))throw missing('小火箭没有把「编辑参数」里的值填进脚本，脚本收到的是原样的占位符。');
  const found=new Set();
  for(let t of texts) {
    t=t.replace(/[\u200b-\u200d\u2060\ufeff]/g,'');
    if(/%[0-9a-f]{2}/i.test(t)) { try { t=decodeURIComponent(t); } catch {} }
    for(const m of t.matchAll(/(?:^|[^0-9a-f])([0-9a-f]{64})(?![0-9a-f])/gi))found.add(m[1].toLowerCase());
  }
  if(found.size===1)return [...found][0];
  const facts=typeof raw==='object'?'收到 '+texts.length+' 个字段，'+texts.map(argumentFacts).join('；'):argumentFacts(texts[0]);
  const hint=found.size>1?'参数里有多段不同的 64 位字符串。'
    :/[\u3400-\u9fff]/.test(texts.join(''))?'参数里还是中文占位文字，没有换成生成的配对参数。':'';
  throw new ArgumentProblem('format','参数格式异常：脚本收到了参数，但没有找到有效的配对参数（'+facts+'）。'+hint+PAIRING_HELP);
}
// status and history are records of 0.2.x; kept here so they are checked and cleared.
const RECORDS=['accounts','pending','status','history','log'];
async function opens(name) {
  try { await read(name); return true; } catch { return false; }
}
const MISMATCH='旧授权无法解密：配对参数格式正确，但和这台手机保存授权时用的参数不同。可以在模块的「编辑参数」里填回原来的参数，也可以清除旧授权后重新登录 ChatGPT。';
async function init() {
  need(cryptoApi.getRandomValues && typeof TextEncoder==='function' && typeof TextDecoder==='function'
    && typeof btoa==='function' && typeof atob==='function',
    '当前小火箭 WebView 缺少 Web Crypto 或编码支持。请更新并确认引擎为 webview。未发起授权。');
  const secret=pairingSecret(typeof $argument==='undefined'?undefined:$argument);
  if(!cryptoApi.subtle)cryptoApi.subtle=compat();
  let salt=getRaw('salt');
  if(!salt) { salt=tok(); putRaw('salt',salt); }
  const raw=await cryptoApi.subtle.digest('SHA-256',utf(KEY+secret+'.'+salt));
  vault=await cryptoApi.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  shortcutKey=Array.from(new Uint8Array(await cryptoApi.subtle.digest('SHA-256',utf(KEY+'shortcut.'+secret))).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
  // A small marker tells a different pairing argument apart from a damaged record.
  if(getRaw('check')) {
    if(!(await opens('check')))throw new Sealed('mismatch',MISMATCH);
  } else {
    const prior=RECORDS.find(getRaw);
    if(prior && !(await opens(prior)))throw new Sealed('mismatch',MISMATCH);
    await save('check',{v:1});
  }
  // 0.2.x kept a separate status card and follow-up history; both now live in the log.
  for(const n of ['status','history'])if(getRaw(n))erase(n);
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
  } catch {throw new Sealed('damaged','本机记录无法读取：配对参数正确，但部分本地记录已损坏。可以清除本机授权后重新登录 ChatGPT。');}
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
