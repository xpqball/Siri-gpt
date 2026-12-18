import test from 'node:test';
import assert from 'node:assert/strict';
import {Phone,question,answer,complete,API} from './mock.mjs';
const url='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const img={type:'image_url',image_url:{url}};
const agent='VisualIntelligence (iPhone - Version 27.3.0)';
function frame(r){
  const event=JSON.parse(r.body.trim().split('\n').at(-1).slice(6));
  return event['session.response.done'];
}
const requests=p=>p.calls.filter(c=>c.url===API+'/responses').map(x=>JSON.parse(x.body));
function camera(parts=[img]){
  const q=question('');
  q.configuration.response_configuration_group_id='siri.visualIntelligence.vqa';
  q.input[0].message.content=parts;
  return q;
}
test('single photo without caption uses user input_image and receives vision envelope',async()=>{
  const p=new Phone();await p.authorize();p.output=complete('模拟反馈');
  const result=await p.chat(camera(),'',agent);
  assert.equal(frame(result).model,'qwenapp-apple-vqa-siri');
  assert.equal(answer(result).text,'模拟反馈');
  const [body]=requests(p);
  assert.equal(body.store,false);assert.equal(body.stream,true);
  assert.equal(body.input[0].role,'user');
  assert.equal(body.input[0].content[0].type,'input_text');
  assert.deepEqual(body.input[0].content[1],{type:'input_image',image_url:url});
  assert.match((await p.home()).body,/视觉智能 · 已提交图片/);
  assert(![...p.store.values()].some(x=>x.includes(url)));
  await p.chat(camera([{type:'text',text:'还有什么？'}]),answer(result).id,agent);
  const history=JSON.stringify(requests(p)[1].input);
  assert(!history.includes('data:image'));assert.match(history,/模拟反馈/);assert.match(history,/原图未保留/);
});
test('Siri screenshot + instruction, no forwarding of unrelated fields',async()=>{
  const p=new Phone();await p.authorize();
  const q=question('问千问，翻译');q.input[0].message.content.push(img);
  q.user_id='SECRET_DEVICE';q.input[0].message.extra='PRIVATE';
  await p.chat(q);
  const result=requests(p)[0];
  assert.equal(result.input[0].content[0].text,'翻译');
  assert.doesNotMatch(JSON.stringify(result),/SECRET_DEVICE|PRIVATE/);
});
test('writing output, follow-up, requested key and no Siri wake word removal',async()=>{
  const p=new Phone();await p.authorize();
  const q=question('问千问，改写这句');q.configuration.response_configuration_group_id='compose_none';
  q.response_format={json_schema:{content_property:'body'}};
  const text='他写了“你好”。\n🎉'.repeat(10);p.output=complete(text);
  const r=frame(await p.chat(q,'','WritingTools (iPhone)'));
  const content=JSON.parse(r.choices[0].output[0].message.content[0].text.value);
  assert.equal(content.body,text);assert.equal(content.refinements.length,3);
  assert.equal(requests(p)[0].input[0].content,'问千问，改写这句');
  q.response_format.json_schema.content_property='result';
  await p.chat(q,r.session_id,'WritingTools');
  assert.equal(requests(p)[1].input[1].content,text);
  const end=frame(await p.chat(q,'','WritingTools'));
  assert.equal(JSON.parse(end.choices[0].output[0].message.content[0].text.value).result,text);
});
test('no remote downloads, unsupported formats, multi-image or oversized uploads',async()=>{
  const p=new Phone();await p.authorize();
  const count=p.calls.length;
  const bad=['https://example.invalid/a.jpg','data:image/heic;base64,QUJD','data:image/png;base64,AAAAAAAAAAAAAAAA',
    'data:image/png;base64,'+'A'.repeat(4194308),url+'^'];
  for(const value of bad){
    assert.match(answer(await p.chat(camera([{type:'image_url',image_url:{url:value}}]),'',agent)).text,/图片/);
  }
  assert.match(answer(await p.chat(camera([img,img]),'',agent)).text,/一张/);
  assert.equal(p.calls.length,count);
});
test('known text-only model or missing picture returns local warning',async()=>{
  const p=new Phone();p.models=[{slug:'text',visibility:'list',input_modalities:['text']}];await p.authorize();
  assert.match(answer(await p.chat(camera(),'',agent)).text,/只接受文字/);
  assert.match(answer(await p.chat(camera([{type:'text',text:'看图'}]),'',agent)).text,/未收到/);
  assert.equal(requests(p).length,0);
});
test('capability rejection has no automatic retry or alternate provider',async()=>{
  const p=new Phone();await p.authorize();
  p.httpStatus=400;p.output=JSON.stringify({error:{code:'subscription_sharing_unsupported_capability'}});
  assert.match(answer(await p.chat(camera(),'',agent)).text,/不支持/);
  assert.equal(requests(p).length,1);
});
test('old images in a conversation are not sent a second time',async()=>{
  const p=new Phone();await p.authorize();
  const q=camera();
  q.input.push({type:'message',message:{role:'assistant',content:'旧回答'}},question('新的问题').input[0]);
  await p.chat(q,'sess_a',agent);
  assert(!JSON.stringify(requests(p)[0].input).includes('data:image'));
});
test('pictures do not get sent before local authorization',async()=>{
  const p=new Phone();
  assert.match(answer(await p.chat(camera(),'',agent)).text,/授权/);
  assert.equal(p.calls.length,0);
});
test('prefer a listed image-capable model by default and honor an explicit later choice',async()=>{
  const p=new Phone();
  p.models=[{slug:'text',visibility:'list',input_modalities:['text']},
    {slug:'picture',visibility:'list',input_modalities:['text','image']}];
  const view=await p.authorize();
  assert.match(view.body,/data-model="picture">picture/);
  assert.match(view.body,/问答 · 识图 · 撰写/);
  assert(!/type="checkbox"/.test(view.body));
  await p.chat(camera(),'',agent);
  assert.equal(requests(p)[0].model,'picture');
  await p.post('model',{profile:p.profile,model:'text'});
  await p.post('catalog',{profile:p.profile});
  await p.chat('你好');
  assert.equal(requests(p).at(-1).model,'text');
});
test('vision over the bundled WebView fallback and an unambiguous group without user agent',async()=>{
  const {webcrypto}=await import('node:crypto');
  const p=new Phone();p.runtime={crypto:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)}};
  await p.authorize();
  const q=camera();q.configuration.response_configuration_group_id='visualIntelligence';
  const reply=await p.chat(q,'','');
  assert.equal(frame(reply).model,'qwenapp-apple-vqa-siri');
  assert.equal(requests(p)[0].input[0].content[1].image_url,url);
});
