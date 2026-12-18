// The Shortcuts entry: plain-text replies, a key derived from the pairing argument, no browser access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Phone,HOME,pairing,complete} from './mock.mjs';

const keyOf=secret=>createHash('sha256').update('Siri-gpt.v1.shortcut.'+secret).digest('hex').slice(0,32);
const ask=(phone,body,headers={'Content-Type':'application/json'})=>
  phone.invoke(HOME+'/ask','POST',typeof body==='string'?body:JSON.stringify(body),headers);
const sent=phone=>phone.calls.filter(c=>c.url.endsWith('/responses')).map(c=>JSON.parse(c.body));

test('the panel shows the shortcut key, which is derived from the pairing argument',async()=>{
  const phone=new Phone();
  const home=await phone.authorize();
  assert.match(home.body,/快捷指令（不用说「问千问」）/);
  assert.ok(home.body.includes('value="'+keyOf(pairing)+'"'));
  assert.ok(home.body.includes('value="'+HOME+'/ask"'));
});

test('a shortcut question is answered as plain text and logged',async()=>{
  const phone=new Phone();
  await phone.authorize();
  phone.output=complete('天空呈蓝色是因为瑞利散射。');
  const r=await ask(phone,{q:'为什么天空是蓝色的',key:keyOf(pairing).toUpperCase()});
  assert.equal(r.status,200);
  assert.match(r.headers['Content-Type'],/^text\/plain/);
  assert.equal(r.body,'天空呈蓝色是因为瑞利散射。');
  const [body]=sent(phone);
  assert.deepEqual(body.input,[{role:'user',content:'为什么天空是蓝色的'}]);
  const home=await phone.home();
  assert.match(home.body,/快捷指令/);
  assert.match(home.body,/为什么天空是蓝色的/);
});

test('form bodies work too, and follow-ups within 10 minutes keep the context',async()=>{
  const phone=new Phone();
  await phone.authorize();
  phone.output=complete('巴黎。');
  await ask(phone,'q='+encodeURIComponent('法国首都是哪里')+'&key='+keyOf(pairing),{'Content-Type':'application/x-www-form-urlencoded'});
  phone.output=complete('约两百万。');
  phone.now+=60_000;
  const r=await ask(phone,{q:'那里有多少人',key:keyOf(pairing)});
  assert.equal(r.body,'约两百万。');
  assert.deepEqual(sent(phone)[1].input.map(m=>m.content),['法国首都是哪里','巴黎。','那里有多少人']);
  phone.now+=11*60_000;
  await ask(phone,{q:'再说一遍',key:keyOf(pairing)});
  assert.deepEqual(sent(phone)[2].input.map(m=>m.content),['再说一遍']);
});

test('a wrong key, an empty question or a browser request never reaches OpenAI',async()=>{
  const phone=new Phone();
  await phone.authorize();
  const before=sent(phone).length;
  assert.match((await ask(phone,{q:'你好',key:'0'.repeat(32)})).body,/密钥不对/);
  assert.match((await ask(phone,{q:'你好'})).body,/密钥不对/);
  assert.match((await ask(phone,{q:'  ',key:keyOf(pairing)})).body,/没有听到问题/);
  const browser=await ask(phone,{q:'你好',key:keyOf(pairing)},{'Content-Type':'application/json',Origin:'https://example.invalid'});
  assert.equal(browser.status,405);
  assert.equal((await phone.invoke(HOME+'/ask')).status,405);
  assert.equal(sent(phone).length,before);
});

test('setup and upstream problems are spoken as one short line',async()=>{
  const phone=new Phone();
  assert.match((await ask(phone,{q:'你好',key:keyOf(pairing)})).body,/^siri-gpt · /);
  phone.argument='未填写';
  assert.equal((await ask(phone,{q:'你好',key:keyOf(pairing)})).body,'siri-gpt 设置有问题，请在 Safari 打开 siri-gpt.test 查看。');
  delete phone.argument;
  await phone.authorize();
  phone.httpStatus=429;phone.output='{"error":{"code":"rate_limit_exceeded"}}';
  const r=await ask(phone,{q:'你好',key:keyOf(pairing)});
  assert.match(r.body,/^siri-gpt · /);
  assert.match((await phone.home()).body,/未完成/);
});
