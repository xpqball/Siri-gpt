// How Shadowrocket hands over argument= differs between builds. Synthetic values only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Phone,answer,hooks,complete} from './mock.mjs';

const seed=hooks[0].argument;
const shapes={
  trailing:seed+'\r',
  padded:'  '+seed+'\n',
  quoted:'"'+seed+'"',
  curly:'\u201c'+seed+'\u201d',
  upper:seed.toUpperCase(),
  keyed:'pair='+seed,
  encoded:encodeURIComponent('"'+seed+'"'),
  invisible:'\ufeff'+seed+'\u200b',
  object:{配对参数:seed}
};
for(const [name,shape] of Object.entries(shapes)) {
  test('pairing argument accepted when passed '+name+', and opens the same records',async()=>{
    const p=new Phone();
    await p.authorize();
    p.argument=shape;
    const home=await p.home();
    assert.match(home.body,/已授权使用 ChatGPT 套餐/);
    assert.match(answer(await p.chat()).text,/惯性/);
  });
}
const page=async(argument)=>{
  const p=new Phone();p.argument=argument;
  const r=await p.home();
  assert.equal(p.calls.length,0);
  return {p,body:r.body};
};
test('missing argument is reported as missing, not as a format error',async()=>{
  for(const v of [undefined,null,'','   ','{{{配对参数}}}',{}]) {
    const {body}=await page(v);
    assert.match(body,/<h2>参数缺失<\/h2>/,String(v));
    assert.doesNotMatch(body,/Continue with ChatGPT|action="\/reset"/);
  }
});
test('malformed argument is reported with safe facts only, never the value',async()=>{
  const cases=[
    ['你的原配对参数',/中文占位文字/],
    [seed.slice(0,63),/共 63 个字符/],
    [seed+'0',/共 65 个字符/],
    [seed.slice(0,60)+'ghij',/其中数字和 a～f 字母 60 个/],
    [seed+','+randomBytes(32).toString('hex'),/多段不同/],
    [' "'+seed.slice(1)+'" ',/首尾有空格或换行，带有引号/]
  ];
  for(const [v,why] of cases) {
    const {body,p}=await page(v);
    assert.match(body,/<h2>参数格式异常<\/h2>/);
    assert.match(body,why);
    assert(!body.includes(v.trim().replace(/"/g,'&quot;')));
    assert(!body.includes(seed.slice(1,20)));
    assert.equal(p.store.get('Siri-gpt.v1.accounts'),undefined);
  }
  const {body}=await page(42);
  assert.match(body,/参数格式异常/);
});
test('a different valid argument says the old authorization cannot be decrypted, and can be cleared',async()=>{
  const p=new Phone();
  await p.authorize();
  const before=p.calls.length;
  p.argument=randomBytes(32).toString('hex');
  const sealed=await p.home();
  assert.match(sealed.body,/<h2>旧授权无法解密<\/h2>/);
  assert.match(answer(await p.chat()).text,/^siri-gpt 设置有问题，请在 Safari 打开 siri-gpt\.test 查看。$/);
  assert.equal(p.calls.length,before);
  // The original module still works; nothing was overwritten.
  const original=p.argument;delete p.argument;
  assert.match((await p.home()).body,/已授权使用 ChatGPT 套餐/);
  p.argument=original;
  await p.home();
  assert.equal((await p.post('reset',{},'https://evil.example')).status,200);
  assert.match((await p.home()).body,/旧授权无法解密/);
  assert.equal((await p.post('reset')).status,303);
  const fresh=await p.home();
  assert.match(fresh.body,/Continue with ChatGPT/);
  assert.equal(p.calls.length,before);
  // After clearing, the previous argument is the stranger now.
  delete p.argument;
  assert.match((await p.home()).body,/旧授权无法解密/);
});
test('records written before the check marker existed are still recognised',async()=>{
  const p=new Phone();
  await p.authorize();
  p.store.delete('Siri-gpt.v1.check');
  assert.match((await p.home()).body,/已授权使用 ChatGPT 套餐/);
  assert(p.store.get('Siri-gpt.v1.check'));
  p.store.delete('Siri-gpt.v1.check');
  p.argument=randomBytes(32).toString('hex');
  assert.match((await p.home()).body,/旧授权无法解密/);
  assert(!p.store.get('Siri-gpt.v1.check'));
});
test('reset does nothing while the current argument opens every record',async()=>{
  const p=new Phone();
  await p.authorize();
  const accounts=p.store.get('Siri-gpt.v1.accounts');
  assert.equal((await p.post('reset')).status,303);
  assert.equal(p.store.get('Siri-gpt.v1.accounts'),accounts);
  assert.match((await p.home()).body,/已授权使用 ChatGPT 套餐/);
});
test('Siri explains a broken argument locally without calling OpenAI',async()=>{
  const p=new Phone();p.argument='你的原配对参数';
  assert.match(answer(await p.chat()).text,/设置有问题/);
  p.argument=undefined;
  assert.match(answer(await p.chat()).text,/设置有问题/);
  assert.equal(p.calls.length,0);
});
test('the public module asks Shadowrocket for the pairing argument and holds no secret',()=>{
  const text=readFileSync(new URL('../dist/siri-gpt.sgmodule',import.meta.url),'utf8');
  assert.match(text,/^#!arguments=配对参数:未填写$/m);
  assert.match(text,/^#!arguments-desc=/m);
  assert.equal(text.split('argument={{{配对参数}}}').length-1,3);
  assert.doesNotMatch(text,/[0-9a-f]{64}|sk-[A-Za-z0-9_-]{20,}|PRIVATE KEY/);
});
test('an unfilled argument offers a freshly generated one and stores nothing',async()=>{
  const seen=new Set();
  for(const v of ['未填写','{{{配对参数}}}']) {
    const p=new Phone();p.argument=v;
    const r=await p.home();
    assert.match(r.body,/<h2>参数缺失<\/h2>/);
    const fresh=r.body.match(/aria-label="新生成的配对参数" value="([0-9a-f]{64})"/)[1];
    seen.add(fresh);
    assert.equal(p.store.size,0);
    p.argument=fresh;
    assert.match((await p.home()).body,/Continue with ChatGPT/);
  }
  assert.equal(seen.size,2);
});
test('records left by 0.2.x are cleared once the argument opens the vault',async()=>{
  const p=new Phone();await p.authorize();
  p.store.set('Siri-gpt.v1.history','legacy');p.store.set('Siri-gpt.v1.status','legacy');
  await p.home();
  assert(!p.store.get('Siri-gpt.v1.history'));assert(!p.store.get('Siri-gpt.v1.status'));
  assert.match((await p.home()).body,/已授权使用 ChatGPT 套餐/);
});
test('the log stays small even with long answers, and short follow-ups still work',async()=>{
  const p=new Phone();await p.authorize();
  p.output=complete('长'.repeat(20000));
  for(let i=0;i<6;i++)await p.chat('问题'+i);
  assert(p.store.get('Siri-gpt.v1.log').length<120000);
  p.output=complete('好的。');
  const first=answer(await p.chat('记住数字七'));
  await p.chat('刚才的数字是多少',first.id);
  const sent=JSON.parse(p.calls.filter(c=>c.url.endsWith('/responses')).at(-1).body).input;
  assert.equal(sent.length,3);
  assert.match(sent[0].content,/记住数字七/);
});
test('the two unfilled shapes give different explanations',async()=>{
  const a=new Phone();a.argument='未填写';
  assert.match((await a.home()).body,/还是默认的「未填写」/);
  const b=new Phone();b.argument='{{{配对参数}}}';
  assert.match((await b.home()).body,/收到的是原样的占位符/);
});
