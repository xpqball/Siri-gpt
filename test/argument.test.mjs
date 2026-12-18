// How Shadowrocket hands over argument= differs between builds. Synthetic values only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Phone,answer,hooks} from './mock.mjs';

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
  assert.match(answer(await p.chat()).text,/旧授权无法解密/);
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
  assert.match(answer(await p.chat()).text,/参数格式异常/);
  p.argument=undefined;
  assert.match(answer(await p.chat()).text,/参数缺失/);
  assert.equal(p.calls.length,0);
});
