import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {Phone,answer,complete,question,hooks,HOME,CALLBACK,API,AUTH,Q,moduleText,code} from './mock.mjs';
import {readFileSync} from 'node:fs';
const matches=url=>hooks.filter(h=>new RegExp(h.pattern).test(url)).length;
const withoutSubtle={crypto:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)}};
const sends = p=>p.calls.filter(r=>r.url===API+'/responses');
test('only pinned GitHub scripts and the expected hooks, never decrypt OpenAI',()=>{
  assert.equal(hooks.length,3);
  assert.equal(new Set(hooks.map(h=>h.argument)).size,1);
  assert(hooks.every(h=>h.engine==='webview'&&/^https:\/\/raw\.githubusercontent\.com\/xpqball\/siri-gpt\/[a-f0-9]{40}\/dist\/siri-gpt\.js$/.test(h['script-path'])&&h.type==='http-request'));
  assert.deepEqual(moduleText.match(/^hostname.*$/gm),['hostname = %APPEND% prod-yabuli.qianwen.com, siri-gpt.test']);
  assert.doesNotMatch(moduleText,/openai\.com|chatgpt\.com|sk-|api[_-]?key|oauth2-open/i);
  assert.doesNotMatch(code,/backend-api|chat\/completions|OpenAIKey|RelayKey|SiriLLMSettings/);
  for(const u of [HOME+'/',CALLBACK+'?code=x',Q+'responses',Q+'sess_23-z/responses?x=y'])assert.equal(matches(u),1);
  for(const u of [HOME+'.example/',CALLBACK+'-other',Q+'a/b/responses',API+'/responses',AUTH+'/api/accounts/authorize','https://oauth2-open.qianwen.com/gateway/oauth2/me','https://guzzoni.apple.com/ace','https://chatgpt.com/'])assert.equal(matches(u),0);
});
test('all private hooks use one pinned script matching the installation manifest',()=>{
  const text=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const rev=JSON.parse(text('pins.json')).runtime;
  for(const h of hooks)assert.equal(h['script-path'],'https://raw.githubusercontent.com/xpqball/siri-gpt/'+rev+'/dist/siri-gpt.js');
  assert.equal(text('dist/siri-gpt.js'),code);
});
test('unconfigured Siri replies locally; initial GET makes no external calls',async()=>{
  const p=new Phone();
  assert.match((await p.home()).body,/Continue with ChatGPT/);
  assert.match(answer(await p.chat()).text,/siri-gpt\.test/);
  assert.equal(p.calls.length,0);
});
test('separate host, PKCE challenge, state and nonce; reauth uses issued client',async()=>{
  const p=new Phone();
  const a=await p.begin(), b=await p.begin();
  assert.equal(p.auth.origin,AUTH);
  assert.equal(a.get('client_id'),'dynamic_agent_client');
  assert.equal(a.get('redirect_uri'),CALLBACK);
  assert.equal(a.get('resource'),API);
  assert.equal(a.get('code_challenge_method'),'S256');
  assert.match(a.get('ext_agent_host_id'),/^urn:uuid:/);
  assert.match(a.get('scope'),/chatgpt.tokens.use.direct/);
  assert.equal(a.get('ext_agent_host_id'),b.get('ext_agent_host_id'));
  for(const k of ['nonce','state','code_challenge'])assert.notEqual(a.get(k),b.get(k));
  assert.equal((await p.invoke(p.callback)).status,303);
  await p.home();
  const again=await p.begin(p.profile);
  assert.equal(again.get('client_id'),p.client);
  assert(!again.has('agent_name_hint'));
  assert.equal((await p.invoke(p.callback.split('&client_id')[0])).status,303);
});
test('local callback fallback, model catalog and compact dashboard',async()=>{
  const p=new Phone();await p.begin();
  assert.match((await p.home()).body,/粘贴返回地址/);
  assert.equal((await p.post('finish',{callback:p.callback})).status,303);
  const panel=await p.home();
  assert.match(panel.body,/Test fast/);
  assert.doesNotMatch(panel.body,/Hidden|dummy-credential|mock-once-only/);
  assert.match(panel.body,/已授权使用/);
  assert.doesNotMatch(panel.body,/知道了|保存模型|action="\/ack"/);
  assert.equal(panel.body.split('管理 ChatGPT 用量').length-1,1);
  const count=p.calls.length;
  assert.match((await p.invoke(p.callback)).body,/没有匹配/);
  assert.equal(p.calls.length,count);
});
test('manual field accepts missing scheme, preserving state, challenge and the exact HTTP loopback redirect',async()=>{
  const p=new Phone();await p.begin();
  const panel=(await p.home()).body;
  assert.match(panel,/name="callback" type="text" inputmode="url"/);
  assert.doesNotMatch(panel,/name="callback" type="url"|action="\/login"/);
  const callback=' \n'+p.callback.slice(7)+' \t';
  const response=await p.post('finish',{callback});
  assert.equal(response.status,303);
  assert.equal(new URLSearchParams(p.calls[0].body).get('redirect_uri'),CALLBACK);
  assert.match((await p.home()).body,/Test GPT/);
  assert.match((await p.post('finish',{callback})).body,/没有匹配/);
  assert.equal(p.calls.filter(c=>c.url.endsWith('/token')).length,1);
});
test('invalid manual inputs never go online or consume the active request',async()=>{
  const p=new Phone();await p.begin();
  const raw=p.callback.slice(7);
  for(const callback of ['127.0.0.1',CALLBACK,raw.split('?')[0],raw.split('&')[0],
    raw.replace('127.0.0.1','localhost'),raw.replace('53761','53760'),
    raw.replace('callback?','other?'),'https://'+raw,'//'+raw,
    raw.replace('127.0.0.1','127.0.0.1.example.org'),raw+'#fragment',raw+'&state=second',
    raw.replace('state=','state=wrong'),raw.split('&client_id=')[0]]){
    const r=await p.post('finish',{callback});
    assert.match(r.body,/未完成操作/);
    assert.doesNotMatch(r.body,/mock-once-only|oaiapp_mock/);
    assert.equal(p.calls.length,0);
  }
  assert.equal((await p.post('finish',{callback:raw})).status,303);
});
test('parallel submissions poll only the local home page, exactly one code exchange',async()=>{
  const p=new Phone();await p.begin();p.runtime={setTimeout};
  const rows=await Promise.all([p.invoke(p.callback),p.post('finish',{callback:p.callback.slice(7)})]);
  assert.equal(rows.filter(x=>x.status===303).length,1);
  const busy=rows.find(x=>x.status===200);
  assert.match(busy.body,/正在处理账号请求/);
  assert.match(busy.body,/http-equiv="refresh" content="3;url=https:\/\/siri-gpt\.test\/"/);
  assert.doesNotMatch(busy.body,/mock-once-only|oaiapp_mock|<form/);
  assert.equal(p.calls.filter(c=>c.url.endsWith('/token')).length,1);
  assert.match((await p.home()).body,/Test GPT/);
});
test('legacy unfinished lock expires after 60 seconds and no request is replayed',async()=>{
  const p=new Phone();await p.begin();
  p.store.set('Siri-gpt.v1.lock.account',JSON.stringify({nonce:'legacy',until:Math.floor(p.now/1000)+60}));
  assert.match((await p.home()).body,/正在处理账号请求/);
  p.now+=61000;
  assert.match((await p.home()).body,/粘贴返回地址/);
  assert.equal(p.calls.length,0);
  assert.equal((await p.post('finish',{callback:p.callback})).status,303);
  assert.equal(p.store.get('Siri-gpt.v1.lock.account'),'null');
});
for(const fail of ['invalid_grant','timeout']){
  test('registration retained on '+fail+' and reauthorization uses fresh values, no old code',async()=>{
    const p=new Phone();const first=await p.begin();
    const old=p.callback;
    const fixture=p.fixture.bind(p);
    p.fixture=o=>o.url.endsWith('/token')?(fail==='timeout'?[0,null]:[400,{error:fail}]):fixture(o);
    assert.match((await p.post('finish',{callback:old})).body,/未完成操作/);
    const retry=await p.home();
    assert.match(retry.body,/继续上次注册/);
    assert.match(retry.body,fail==='timeout'?/交换授权码/:/授权码已失效/);
    assert.doesNotMatch(retry.body,/mock-once-only|oaiapp_mock|已授权使用/);
    assert(!JSON.stringify([...p.store]).includes(p.client));
    assert.equal(p.calls.length,1);
    assert.match((await p.invoke(old)).body,/没有匹配/);
    assert.equal(p.calls.length,1);
    const r=await p.post('login',{resume:'1'});
    p.auth=new URL(r.headers.Location);
    const next=p.auth.searchParams;
    assert.equal(next.get('client_id'),p.client);
    assert(!next.has('agent_name_hint'));
    for(const key of ['state','nonce','code_challenge'])assert.notEqual(next.get(key),first.get(key));
    assert.equal(next.get('ext_agent_host_id'),first.get('ext_agent_host_id'));
    p.fixture=fixture;
    const callback=CALLBACK+'?code=fresh&state='+next.get('state');
    assert.match((await p.post('finish',{callback:callback+'&client_id=other_client'})).body,/不符/);
    assert.equal(p.calls.length,1);
    assert.equal((await p.post('finish',{callback})).status,303);
    const success=(await p.home()).body;
    assert.match(success,/已授权使用/);
    assert.doesNotMatch(success,/继续上次注册/);
  });
}
test('panel distinguishes selected and returned model, and reports only valid token counts',async()=>{
  const p=new Phone();await p.authorize();
  p.output=complete('one').replace('"status":"completed"','"status":"completed","model":"test-gpt-build","usage":{"input_tokens":421,"output_tokens":73}');
  await p.chat();
  const body=(await p.home()).body;
  assert.match(body,/test-gpt → test-gpt-build · 输入 421 \/ 输出 73 tokens/);
  p.output=complete('two').replace('"status":"completed"','"status":"completed","model":"<b>","usage":{"input_tokens":-1,"output_tokens":55}');
  await p.chat();
  const next=(await p.home()).body.match(/<section>[\s\S]*?<\/section>/)[0];
  assert.match(next,/· test-gpt<\/small>/);
  assert.doesNotMatch(next,/test-gpt-build|421|55 tokens|&lt;b&gt;/);
});
test('cross-origin submissions and bad state rejected before exchange',async()=>{
  const p=new Phone();await p.begin();
  assert.match((await p.post('login',{},'https://untrusted.example')).body,/只接受/);
  assert.match((await p.post('login',{csrf:'bad'})).body,/过期/);
  assert.match((await p.invoke(CALLBACK+'?state=bad&code=unknown')).body,/没有匹配/);
  assert.match((await p.invoke(p.callback+'&state=duplicate')).body,/重复/);
  assert.match((await p.post('finish',{callback:'https://other.example/'})).body,/仅接受/);
  assert.equal(p.calls.length,0);
});
test('cancelled authorization and expired flow do not contact model',async()=>{
  const p=new Phone();let params=await p.begin();
  const denied=CALLBACK+'?error=access_denied&state='+params.get('state');
  assert.match((await p.invoke(denied)).body,/取消/);
  await p.begin();
  p.now+=601000;
  assert.match((await p.invoke(p.callback)).body,/过期/);
  assert.equal(p.calls.length,0);
});
for(const [label,claims] of [['issuer',{iss:'https://example.org'}],['nonce',{nonce:'x'}],['audience',{aud:'other'}],['expiry',{exp:1}],['subject',{sub:''}]]){
  test('reject invalid ID token '+label,async()=>{
    const p=new Phone();p.claims=claims;await p.begin();
    assert.match((await p.invoke(p.callback)).body,/身份校验失败/);
    assert(!p.calls.some(r=>r.url.startsWith(API)));
    assert.match(answer(await p.chat()).text,/siri-gpt.test/);
  });
}
test('identity-only consent cannot use plan',async()=>{
  const p=new Phone();p.settings={scope:'openid email profile'};await p.begin();
  assert.match((await p.invoke(p.callback)).body,/套餐的权限/);
  assert(!p.calls.some(r=>r.url.startsWith(API)));
  const home=(await p.home()).body;
  assert.match(home,/上次没有取得可用的套餐授权/);
  assert.doesNotMatch(home,/已授权使用 ChatGPT 套餐|<h1 data-model/);
});
test('catalog failure leaves a usable authorization, refresh only calls the model catalog',async()=>{
  const p=new Phone();
  const fixture=p.fixture.bind(p);
  p.fixture=o=>o.url===API+'/models'?[403,{error:{code:'access_denied'}}]:fixture(o);
  await p.begin();
  const result=await p.post('finish',{callback:p.callback.slice(7)});
  assert.match(result.body,/已获授权，读取模型时出错/);
  const page=(await p.home()).body;
  assert.match(page,/已授权使用 ChatGPT 套餐/);
  assert.match(page,/刷新可用模型/);
  assert.doesNotMatch(page,/继续上次注册|<h1 data-model/);
  assert.equal(sends(p).length,0);
  const total=p.calls.length;
  p.fixture=fixture;
  assert.equal((await p.post('catalog',{profile:p.profile})).status,303);
  assert.deepEqual(p.calls.slice(total).map(c=>c.url),[API+'/models']);
  assert.match((await p.home()).body,/<h1 data-model/);
  assert.equal(p.calls.filter(c=>c.url.endsWith('/token')).length,1);
  assert.equal(sends(p).length,0);
});
test('missing signing keys fail closed with a retryable registration and no model requests',async()=>{
  const p=new Phone();p.runtime=withoutSubtle;
  const fixture=p.fixture.bind(p);
  p.fixture=o=>o.url.endsWith('/jwks.json')?[0,'']:fixture(o);
  await p.begin();
  await p.post('finish',{callback:p.callback.slice(7)});
  const page=(await p.home()).body;
  assert.match(page,/没有完成身份验证/);
  assert.doesNotMatch(page,/已授权使用 ChatGPT 套餐|<h1 data-model/);
  assert(!p.calls.some(r=>r.url.startsWith(API)));
  const first=await p.post('login',{resume:'1'});
  p.auth=new URL(first.headers.Location);
  assert.equal(p.auth.searchParams.get('client_id'),p.client);
  p.fixture=fixture;
  const applied=await p.post('finish',{callback:CALLBACK.slice(7)+'?code=next&state='+p.auth.searchParams.get('state')});
  assert.equal(applied.status,303);
  assert.match((await p.home()).body,/<h1 data-model/);
  assert.equal(sends(p).length,0);
});
for(const mode of ['native','compat']){
  test('reject incorrect signature '+mode,async()=>{
    const p=new Phone();if(mode==='compat')p.runtime=withoutSubtle;
    p.invalidSig=true;await p.begin();
    assert.match((await p.invoke(p.callback)).body,/身份校验失败/);
    assert(!p.calls.some(r=>r.url.startsWith(API)));
  });
  test('encrypted record portable between native and compatibility engines '+mode,async()=>{
    const p=new Phone();if(mode==='compat')p.runtime=withoutSubtle;
    await p.authorize();
    const first=answer(await p.chat());
    p.runtime=mode==='native'?withoutSubtle:{};
    const second=answer(await p.chat('接着说',first.id));
    assert.equal(first.id,second.id);
    assert.equal(JSON.parse(sends(p).at(-1).body).input.length,3);
    assert.doesNotMatch(JSON.stringify([...p.store]),/dummy-credential|tester@example|惯性|mock-once-only|oaiapp_mock|接着说/);
    const n='Siri-gpt.v1.accounts',v=p.store.get(n);
    p.store.set(n,v.slice(0,40)+(v[40]==='A'?'B':'A')+v.slice(41));
    assert.match((await p.home()).body,/本机记录无法读取/);
  });
}
test('no secure random generator fails locally',async()=>{
  const p=new Phone();p.runtime={crypto:null};
  assert.match((await p.home()).body,/Web Crypto/);
  assert.equal(p.calls.length,0);
});
test('selected model, no Qwen credentials, no storage API, no model API key',async()=>{
  const p=new Phone();await p.authorize();
  assert.match((await p.post('model',{model:'hidden',profile:p.profile})).body,/可用模型/);
  assert.equal((await p.post('model',{model:'test-fast',profile:p.profile})).status,303);
  const out=answer(await p.chat());
  assert(out.first);
  const [call]=sends(p);
  assert.equal(call.headers.Authorization,'Bearer dummy-credential-access-0');
  const payload=JSON.parse(call.body);
  assert.deepEqual(Object.keys(payload).sort(),['input','instructions','model','store','stream']);
  assert.equal(payload.model,'test-fast');
  assert.equal(payload.store,false);
  assert.equal(payload.stream,true);
  assert.deepEqual(payload.input,[{role:'user',content:'什么是惯性？'}]);
  assert(!JSON.stringify(call).match(/QWEN_TEST_AUTH|QWEN_TEST_COOKIE|FAKE_SERIAL/));
  assert.match((await p.home()).body,/最近问答（1）/);
});
test('follow-up, Unicode, isolated sessions, and context expiration',async()=>{
  const p=new Phone();await p.authorize();
  const first=answer(await p.chat());
  const example='公交车刹车时，\n身体会“向前”🚍。'.repeat(6);
  p.output=complete(example);
  const second=answer(await p.chat('举个例子',first.id));
  assert.equal(second.id,first.id);assert(!second.first);
  assert.equal(second.text,example);
  assert.deepEqual(JSON.parse(sends(p)[1].body).input.map(m=>m.content),['什么是惯性？',first.text,'举个例子']);
  await p.chat('新问题','sess_new');
  assert.equal(JSON.parse(sends(p).at(-1).body).input.length,1);
  p.now+=601000;
  await p.chat('还能再说吗',first.id);
  assert.equal(JSON.parse(sends(p).at(-1).body).input.length,1);
});
test('malformed attachment fails locally in all supported modes, unrelated apps untouched',async()=>{
  const p=new Phone();await p.authorize();
  const media=question('附件');media.input[0].message.content.push({type:'image_url',image_url:{url:'data:image/jpeg;base64,AQID'}});
  assert.match(answer(await p.chat(media)).text,/移除图片/);
  for(const ua of ['VisualIntelligence','WritingTools']){
    const r=await p.chat(media,'',ua);
    assert.equal(r.status,200);
    assert.match(r.body,/移除图片/);
  }
  assert.equal(await p.chat({input:[]},'','Other'),undefined);
  assert.equal(sends(p).length,0);
});
test('browser-originated POST cannot invoke the subscription',async()=>{
  const p=new Phone();await p.authorize();
  for(const headers of [{Origin:'https://other.example'},{'User-Agent':'Mozilla/5.0'},{'Sec-Fetch-Site':'cross-site'}]) {
    assert.equal(await p.invoke(Q+'responses','POST',JSON.stringify(question('test')),headers),undefined);
  }
  assert.equal(sends(p).length,0);
});
test('Siri turn containing a full conversation does not repeat the stored history',async()=>{
  const p=new Phone();await p.authorize();
  const first=answer(await p.chat());
  const body=question('解释惯性');
  body.input.push({type:'message',message:{role:'assistant',content:JSON.stringify({content:first.text,suggestions:[]})}});
  body.input.push(...question('举例').input);
  await p.chat(body,first.id);
  assert.deepEqual(JSON.parse(sends(p).at(-1).body).input.map(m=>m.content),['解释惯性',first.text,'举例']);
});
test('account lock stops parallel refresh and ensures one token exchange',async()=>{
  const p=new Phone();await p.authorize();
  p.runtime={setTimeout};p.now+=3600000;
  const results=await Promise.all([p.chat('甲'),p.chat('乙')]);
  assert.equal(p.refreshes,1);
  assert(results.map(answer).some(a=>a.text.includes('重试')));
  assert.equal(sends(p).length,1);
});
test('interrupted, failed, and quota-limited events never become success',async()=>{
  const p=new Phone();await p.authorize();
  const partial='data: {"type":"response.output_text.delta","delta":"incomplete-text"}\n\n';
  for(const line of ['', 'data: {"type":"response.incomplete"}\n\n','data: [DONE]\n\n']){
    p.output=partial+line;
    assert.match(answer(await p.chat()).text,/不完整/);
  }
  p.output=partial+'data: {"type":"response.failed","response":{"error":{"code":"subscription_sharing_usage_limit_exceeded"}}}\n\n';
  assert.match(answer(await p.chat()).text,/上限/);
  const log=(await p.home()).body;
  assert.match(log,/最近问答（4）/);
  assert.doesNotMatch(log,/<b>答<\/b>|incomplete-text/);
});
test('HTTP errors, redirects, and timeout never resend to other destinations',async()=>{
  const p=new Phone();await p.authorize();
  for(const s of [401,403,404,429,500,302,0]){
    p.httpStatus=s;p.output='sensitive-upstream-message';
    const before=p.calls.length;
    const response=answer(await p.chat());
    assert.match(response.text,/siri-gpt/);
    assert.doesNotMatch(response.text,/sensitive-upstream-message/);
    assert.equal(p.calls.length,before+1);
    assert.equal(p.calls.at(-1).url,API+'/responses');
  }
});
test('refresh grant rotation and revocation',async()=>{
  const p=new Phone();await p.authorize();
  p.now+=3600000;
  await p.chat();await p.chat();
  assert.equal(p.refreshes,1);
  assert.equal(sends(p).at(-1).headers.Authorization,'Bearer dummy-credential-access-1');
  await p.post('logout',{profile:p.profile});
  assert.equal(p.calls.at(-1).url,AUTH+'/api/accounts/oauth/revoke');
  assert.equal(new URLSearchParams(p.calls.at(-1).body).get('token'),'dummy-credential-refresh-1');
  assert.match(answer(await p.chat()).text,/siri-gpt.test/);
  assert.equal(sends(p).length,2);
});
test('invalid refresh stops without a model call',async()=>{
  const p=new Phone();await p.authorize();p.now+=3600000;p.refreshError=true;
  assert.match(answer(await p.chat()).text,/失效/);
  assert.equal(sends(p).length,0);
});
test('failed remote revocation still logs out locally',async()=>{
  const p=new Phone();await p.authorize();p.revokeCode=503;
  assert.match((await p.post('logout',{profile:p.profile})).body,/远程撤销未确认/);
  assert.match(answer(await p.chat()).text,/siri-gpt.test/);
});
test('a second account replaces the first, without its context or a switch option',async()=>{
  const p=new Phone();await p.authorize();const a=p.profile;
  const old=answer(await p.chat());
  p.client='oaiapp_mock_second';p.claims={sub:'second-user'};
  await p.authorize();
  assert.notEqual(p.profile,a);
  await p.chat('继续',old.id);
  assert.equal(JSON.parse(sends(p).at(-1).body).input.length,1);
  const view=(await p.home()).body;
  assert.doesNotMatch(view,/切换到这个账号|添加账号/);
  assert.equal(view.match(/name="profile" value="([^"]+)"/g).every(x=>x.includes(p.profile)),true);
  assert.equal((await p.post('switch',{profile:a})).status,200);
});
test('first question recovers a missing catalog with no second sign-in or duplicate inference',async()=>{
  const p=new Phone(),fixture=p.fixture.bind(p);
  p.fixture=o=>o.url===API+'/models'?[500,{}]:fixture(o);
  await p.begin();await p.invoke(p.callback);
  p.fixture=fixture;
  const n=p.calls.length;
  assert.match(answer(await p.chat()).text,/惯性/);
  assert.deepEqual(p.calls.slice(n).map(x=>x.url),[API+'/models',API+'/responses']);
});
test('no-op save keeps follow-up, changing model discards stale result and context',async()=>{
  const p=new Phone();await p.authorize();
  const old=answer(await p.chat());
  await p.post('model',{profile:p.profile,model:'test-gpt'});
  await p.chat('接着说',old.id);
  assert.equal(JSON.parse(sends(p).at(-1).body).input.length,3);
  await p.post('model',{profile:p.profile,model:'test-fast'});
  assert.match((await p.home()).body,/最近问答（2）/);
  await p.chat('请解释',old.id);
  assert.equal(JSON.parse(sends(p).at(-1).body).input.length,1);
});
test('a failed request replaces the old success without leaking user or upstream content',async()=>{
  const p=new Phone();await p.authorize();await p.chat();
  p.httpStatus=429;p.output='sensitive-output';
  await p.chat('private-input');
  const view=(await p.home()).body;
  // The newest entry shows the question and the failure, never the upstream body.
  const newest=view.match(/<section>[\s\S]*?<\/section>/)[0];
  assert.match(newest,/<b>问<\/b> private-input<\/p><p class="fail"><b>未完成<\/b>[^<]*上限/);
  assert.doesNotMatch(view,/sensitive-output/);
  await p.post('clear',{profile:p.profile});
  const cleared=(await p.home()).body;
  assert.doesNotMatch(cleared,/最近问答|private-input/);
  assert.match(cleared,/等待首次调用/);
});
test('only completed answers have ChatGPT in the summary, leaving text clean',async()=>{
  const p=new Phone();await p.authorize();p.output=complete('例子。');
  const out=await p.chat('问千问，举一个例子');
  assert.match(out.body,/ChatGPT · 举一个例子/);assert.equal(answer(out).text,'例子。');
  p.httpStatus=500;
  assert.doesNotMatch((await p.chat()).body,/ChatGPT · /);
});
test('panel shows recent questions and answers, newest first, only for the active account',async()=>{
  const p=new Phone();await p.authorize();
  assert.doesNotMatch((await p.home()).body,/最近问答/);
  p.output=complete('天空因瑞利散射呈蓝色。');
  await p.chat('嘿 Siri，问千问，为什么天空是蓝色的？');
  p.output=complete('<script>x</script>');
  await p.chat('第二个问题 & <b>');
  const view=(await p.home()).body;
  assert.match(view,/最近问答（2）/);
  const second=view.indexOf('第二个问题 &amp; &lt;b&gt;'),first=view.indexOf('天空因瑞利散射呈蓝色。');
  assert(second>0 && first>second);
  assert.match(view,/&lt;script&gt;x&lt;\/script&gt;/);
  assert.doesNotMatch(view,/<script>x/);
  assert.match(view,/· test-gpt/);
  for(let i=0;i<25;i++)await p.chat('第'+i+'问');
  assert.match((await p.home()).body,/最近问答（20）/);
  assert.doesNotMatch(JSON.stringify([...p.store]),/瑞利散射|第24问/);
  assert.equal((await p.post('logout',{profile:p.profile})).status,303);
  assert(!p.store.get('Siri-gpt.v1.log'));
});
test('after the session is gone, Continue registers anew instead of reusing a disconnected client',async()=>{
  const p=new Phone();await p.authorize();
  p.refreshError=true;p.now+=3600000;
  assert.match(answer(await p.chat()).text,/授权已失效/);
  const view=(await p.home()).body;
  assert.match(view,/Continue with ChatGPT/);
  assert.doesNotMatch(view,/name="profile"/);
  const fresh=await p.begin('');
  assert.equal(fresh.get('client_id'),'dynamic_agent_client');
  assert.equal(fresh.get('agent_name_hint'),'siri-gpt');
});
