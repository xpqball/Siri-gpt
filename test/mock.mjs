// No network access. All identities, authorization codes, responses and signing keys are synthetic.
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {randomBytes,createHash,generateKeyPairSync,sign,webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';

const read = f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
export const template=read('dist/template.txt');
export const moduleText=template.replaceAll('__LOCAL_PART__',randomBytes(32).toString('hex'));
export const parseRules = text => text.split('\n').filter(l=>l.includes('type=http-request')).map(l=>{
  const args=l.slice(l.indexOf('type=')).split(',');
  return Object.fromEntries(args.map(t=>[t.slice(0,t.indexOf('=')),t.slice(t.indexOf('=')+1)]));
});
export const hooks = parseRules(moduleText);
const paths=[...new Set(hooks.map(h=>h['script-path']))];
assert.equal(paths.length,1);
assert.match(paths[0],/^https:\/\/raw\.githubusercontent\.com\/xpqball\/Siri-gpt\/[0-9a-f]{40}\/dist\/Siri-gpt\.js$/);
export const code=read('dist/Siri-gpt.js');
const setupURL=parseRules(read('dist/Siri-gpt.sgmodule'))[0]['script-path'];
assert.match(setupURL,/^https:\/\/raw\.githubusercontent\.com\/xpqball\/Siri-gpt\/[0-9a-f]{40}\/dist\/Setup\.js$/);
const setupJs=new Script(read('dist/Setup.js'));
const js=new Script(process.env.SIRI_GPT_TEST_DEBUG?code.replace('result=CHAT.test(url)?','if(!(e instanceof Known))throw e;result=CHAT.test(url)?'):code,{filename:paths[0]});
export const HOME='https://siri-gpt.test', AUTH='https://auth.openai.com', API='https://api.openai.com/v1';
export const CALLBACK='http://127.0.0.1:53761/auth/callback', Q='https://prod-yabuli.qianwen.com/v1/sessions/';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'mock',alg:'RS256',use:'sig'};
const b64=raw=>Buffer.from(JSON.stringify(raw)).toString('base64url');
const issue=claims=>{
  const unsigned=b64({alg:'RS256',kid:'mock'})+'.'+b64(claims);
  return unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),privateKey).toString('base64url');
};
const event=e=>'event: '+e.type+'\r\ndata: '+JSON.stringify(e)+'\r\n\r\n';
export const complete=answer=>event({type:'response.output_text.delta',delta:answer.slice(0,2)})
  +event({type:'response.output_text.delta',delta:answer.slice(2)})
  +event({type:'response.completed',response:{status:'completed'}});
export const question=q=>({input:[{type:'message',message:{role:'user',content:[{type:'text',text:q}]}}],configuration:{response_configuration_group_id:'siri.tqa'}});
export function answer(response) {
  assert.equal(response.status,200);
  assert.match(response.headers['Content-Type'],/text\/event-stream/);
  const events=response.body.trim().split('\n\n').map(f=>{
    const [event,line]=f.split('\n');
    const data=JSON.parse(line.slice(6)), type=event.slice(7);
    assert.equal(data.type,type);
    return {type,d:data[type]};
  });
  const done=events.at(-1);
  assert.equal(done.type,'session.response.done');
  const text=done.d.choices[0].output[0].message.content[0].text.value;
  assert.equal(text,events.filter(e=>e.type.endsWith('.delta')).map(e=>e.d.delta).join(''));
  return {text:JSON.parse(text).content,id:done.d.session_id,first:events[0].type==='session.created'};
}
export class Phone {
  store = new Map();
  calls = [];
  now = Date.now();
  claims = {};
  settings = {};
  client='oaiapp_mock_public_client';
  output=complete('惯性是物体保持原有运动状态的性质。');
  httpStatus=200;
  refreshes=0;
  async invoke(url,method='GET',body='',headers={}) {
    const hook=(this.rules||hooks).filter(h=>new RegExp(h.pattern).test(url));
    assert.equal(hook.length,1,url);
    const done=[],runtime=this;
    const SimDate=class extends Date {static now(){return runtime.now;}};
    const transmit=(o,cb)=>{
      const copy=JSON.parse(JSON.stringify(o));
      this.calls.push(copy);
      const [status,value]=this.fixture(copy);
      if(!status)cb('simulated timeout',null,null);
      else cb(null,{status},typeof value==='string'?value:JSON.stringify(value));
    };
    const vars={
      $request:{url,method,headers,body},$rocket:{},$argument:Object.hasOwn(this,'argument')?this.argument:hook[0].argument,
      $persistentStore:{read:k=>this.store.get(k)??null,write:(v,k)=>{this.store.set(k,v);return true;}},
      $httpClient:{get:transmit,post:transmit},$done:out=>done.push(JSON.parse(JSON.stringify(out))),
      crypto:webcrypto,TextEncoder,TextDecoder,atob,btoa,Date:SimDate,
      ...this.runtime
    };
    const worker=hook[0]['script-path']===setupURL?setupJs:js;
    assert([setupURL,paths[0]].includes(hook[0]['script-path']));
    await worker.runInNewContext(vars,{timeout:3000,contextCodeGeneration:{strings:false,wasm:false}});
    assert.equal(done.length,1);
    assert(!JSON.stringify(done).includes('dummy-credential'));
    return done[0].response;
  }
  fixture(o) {
    const time=Math.floor(this.now/1000);
    assert.equal(o['auto-redirect'],false);
    assert.doesNotMatch(JSON.stringify(o),/QWEN_TEST_COOKIE|QWEN_TEST_AUTH|FAKE_SERIAL/);
    switch(o.url) {
      case AUTH+'/.well-known/jwks.json':return [200,{keys:[jwk]}];
      case AUTH+'/api/accounts/oauth/token':{
        const form=new URLSearchParams(o.body);
        if(form.get('grant_type')==='refresh_token'){
          this.refreshes++;
          if(this.refreshError)return [400,{error:'invalid_grant'}];
        } else {
          const digest=createHash('sha256').update(form.get('code_verifier')).digest('base64url');
          assert.equal(digest,this.auth.searchParams.get('code_challenge'));
          assert.equal(form.get('redirect_uri'),CALLBACK);
          assert.equal(form.get('client_id'),this.client);
          assert.equal(form.get('resource'),API);
        }
        const id=issue({sub:'mock-user',email:'tester@example.invalid',iss:AUTH,aud:this.client,
          iat:time,exp:time+3600,nonce:this.auth.searchParams.get('nonce'),...this.claims});
        return [200,{access_token:'dummy-credential-access-'+this.refreshes,
          refresh_token:'dummy-credential-refresh-'+this.refreshes,
          token_type:'Bearer',expires_in:3600,scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
          id_token:this.invalidSig?id.slice(0,-8)+'AAAAAAAA':id,...this.settings}];
      }
      case AUTH+'/api/accounts/oauth/revoke':return [this.revokeCode||200,''];
      case API+'/models': return [200,{models:this.models||[
        {slug:'test-gpt',display_name:'Test GPT',visibility:'list'},
        {slug:'test-fast',display_name:'Test fast',visibility:'list'},
        {slug:'hidden',display_name:'Hidden',visibility:'hide'}]}];
      case API+'/responses':return [this.httpStatus,this.output];
      default:throw Error('Unapproved endpoint');
    }
  }
  async home(){
    const v=await this.invoke(HOME+'/');
    this.csrf=v.body.match(/name="csrf" value="([^"]+)"/)?.[1];
    this.profile=v.body.match(/name="profile" value="([^"]+)"/)?.[1];
    return v;
  }
  async post(path,data={},origin=HOME) {
    return this.invoke(HOME+'/'+path,'POST',new URLSearchParams({csrf:this.csrf,...data}).toString(),{Origin:origin});
  }
  async begin(prior=''){
    await this.home();
    const login=await this.post('login',{profile:prior});
    assert.equal(login.status,303);
    this.auth=new URL(login.headers.Location);
    const params=new URLSearchParams({code:'mock-once-only',state:this.auth.searchParams.get('state'),client_id:this.client});
    this.callback=CALLBACK+'?'+params;
    return this.auth.searchParams;
  }
  async authorize(){
    await this.begin();
    const r=await this.invoke(this.callback);
    assert.equal(r.status,303,r.body.slice(-300));
    assert.equal(r.headers.Location,HOME+'/');
    return this.home();
  }
  async chat(q='嘿 Siri，问千问，什么是惯性？',id='',agent='Siri (iPhone - Version 27.3.0)'){
    const data=typeof q==='string'?question(q):q;
    const url=Q+(id?id+'/':'')+'responses?stream=true';
    return this.invoke(url,'POST',JSON.stringify(data),{
      'user-agent':agent,Cookie:'QWEN_TEST_COOKIE',Authorization:'QWEN_TEST_AUTH','X-Device-ID':'FAKE_SERIAL'
    });
  }
}
