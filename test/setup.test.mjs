import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash, webcrypto} from 'node:crypto';
import {Phone, HOME, API, AUTH, code, template, parseRules, answer} from './mock.mjs';

const read = name => readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');
const install = read('Siri-gpt.sgmodule');
const offline = read('Pair-Offline.html');
const script = offline.match(/<script>([\s\S]*?)<\/script>/)[1];

function simulate({origin=HOME, crypto=webcrypto, clipboard=true}={}) {
  let click, hide, copied;
  const el = {message:{}, copy:{addEventListener(k,fn){click=fn;}}, manual:{},
    result:{focus(){},select(){this.selected=true;}}};
  runInNewContext(script, {
    location:new URL(origin),
    document:{getElementById: id=>el[id]},
    navigator:{clipboard:clipboard ? {writeText:async text=>{copied=text;}} : undefined},
    addEventListener(k,fn){if(k==='pagehide')hide=fn;}, crypto
  },{timeout:800,contextCodeGeneration:{strings:false,wasm:false}});
  return {el,click,hide,clip:()=>copied};
}

test('public package never contains a fixed pairing seed or a real account',()=>{
  for(const artifact of [install,offline,code,read('Setup.js'),read('template.txt')]) {
    assert(!/argument=[0-9a-f]{64}|sk-[A-Za-z0-9_-]{25,}|-----BEGIN [^\\n]*PRIVATE KEY-----|[?&]code=[a-z0-9]{16}/i.test(artifact));
  }
  assert.equal(parseRules(install).length,1);
  assert.equal(parseRules(install)[0].argument,'setup');
  assert.equal(install.match(/^hostname.*$/m)[0],'hostname = %APPEND% siri-gpt.test');
  assert.doesNotMatch(install,/qianwen\.com|openai\.com|auth\/callback/i);
});
test('setup serves an offline generator only, without state reads/writes or outbound requests',async()=>{
  const p = new Phone();
  p.rules=parseRules(install);
  p.runtime={$persistentStore:{read(){throw Error('unnecessary read');}, write(){throw Error('unnecessary write');}}};
  const page=await p.invoke(HOME+'/');
  assert.equal(page.body,offline);
  assert.equal(page.status,200);
  const digest=createHash('sha256').update(script).digest('base64');
  for (const text of [page.body,page.headers['Content-Security-Policy']]){
    assert(text.includes("script-src 'sha256-"+digest+"'"));
    assert(text.includes("connect-src 'none'"));
  }
  assert.match(page.headers['Cache-Control'],/no-store/);
  assert.doesNotMatch(script,/localStorage|sessionStorage|fetch\(|XMLHttpRequest|document\.cookie|Math\.random|console\./);
  assert.equal((await p.invoke(HOME+'/login','POST')).status,404);
  assert.equal((await p.invoke(HOME+'/?code=invalid')).status,404);
  assert.equal(p.store.size,0);assert.equal(p.calls.length,0);
});
test('fresh secrets differ between installations, repeated copies in one page stay identical',async()=>{
  const a=simulate(), b=simulate({origin:'file:///Pair-Offline.html'});
  assert.equal(a.el.result.value,'');
  await a.click();await b.click();
  const first=a.clip();
  assert(first!==b.clip());
  await a.click();assert(a.clip()===first);
  for(const t of [first,b.clip()]){
    const rules=parseRules(t);
    assert.equal(rules.length,3);
    const seed=rules[0].argument;
    assert(/^[a-f0-9]{64}$/.test(seed));
    assert(rules.every(r=>r.argument===seed));
    assert(t===template.replaceAll('__LOCAL_PART__',seed));
    assert(!code.includes(seed));
  }
  a.hide();assert.equal(a.el.result.value,'');
});
test('manual copy works without clipboard permission, failed entropy and unrelated origins stop',async()=>{
  const blocked=simulate({clipboard:false});
  await blocked.click();
  assert(blocked.el.result.selected && blocked.el.manual.open);
  assert.equal(parseRules(blocked.el.result.value).length,3);
  const untrusted=simulate({origin:'https://siri-gpt.test.example.org/'});
  assert(untrusted.el.copy.disabled);assert(!untrusted.click);
  const noCrypto=simulate({crypto:{}});
  await noCrypto.click();
  assert.equal(noCrypto.el.result.value,'');
  assert(!noCrypto.clip());
});
test('an independently generated module can authorize, select, chat and revoke using synthetic data',async()=>{
  const a=simulate(), b=simulate();
  await a.click();await b.click();
  const p=new Phone();p.rules=parseRules(a.clip());
  await p.authorize();
  assert.equal((await p.post('model',{profile:p.profile,model:'test-fast'})).status,303);
  const r=answer(await p.chat());
  assert.match(r.text,/惯性/);
  assert.equal(JSON.parse(p.calls.find(c=>c.url===API+'/responses').body).model,'test-fast');
  assert(!JSON.stringify(p.calls).includes(p.rules[0].argument));
  const count=p.calls.length;
  p.rules=parseRules(b.clip());
  assert.match((await p.home()).body,/无法解开本地记录/);
  assert.equal(p.calls.length,count);
  p.rules=parseRules(a.clip());
  await p.home();
  assert.equal((await p.post('logout',{profile:p.profile})).status,303);
  assert.equal(p.calls.at(-1).url,AUTH+'/api/accounts/oauth/revoke');
  assert.doesNotMatch((await p.home()).body,/使用 ChatGPT 套餐<\/h1>/);
});
test('the public module and generated private module use the correct pinned HTTPS scripts',()=>{
  const pins=JSON.parse(readFileSync(new URL('../pins.json',import.meta.url),'utf8'));
  const host='https://raw.githubusercontent.com/xpqball/Siri-gpt/';
  assert.equal(parseRules(install)[0]['script-path'],host+pins.setup+'/dist/Setup.js');
  for(const h of parseRules(template))assert.equal(h['script-path'],host+pins.runtime+'/dist/Siri-gpt.js');
  assert.doesNotMatch(install+template,/script-path=Script\/|script-path=http:\/\/|\/main\//);
  assert(!read('Setup.js').includes('$persistentStore'));
  assert(!read('Setup.js').includes('$httpClient'));
});
