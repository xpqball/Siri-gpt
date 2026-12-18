function sseAnswer(data) {
  const interrupted='回答不完整，已停止。请稍后重试。';
  let joined='',done=false,finalText='',served='',counts=null;
  for (const frame of data.replace(/\r\n?/g,'\n').split(/\n\n+/)) {
    const raw=frame.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
    if(!raw || raw==='[DONE]')continue;
    const e=json(raw);
    need(e && typeof e.type==='string',interrupted);
    if(e.type==='response.failed'||e.type==='error') {
      throw new Known(upstreamFailure(0,e.response?.error?.code||e.error?.code||e.code));
    }
    if(e.type==='response.incomplete' || e.type==='response.cancelled')throw new Known(interrupted);
    if(e.type==='response.output_text.delta'||e.type==='response.refusal.delta'){
      need(!done && typeof e.delta==='string',interrupted);
      joined+=e.delta;
    }
    if(e.type==='response.completed'){
      need(!done && (!e.response?.status || e.response.status==='completed'),interrupted);
      done=true;
      const returned=e.response?.model,usage=e.response?.usage;
      if(typeof returned==='string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(returned))served=returned;
      if(usage && [usage.input_tokens,usage.output_tokens].every(n=>Number.isSafeInteger(n)&&n>=0)){
        counts={input:usage.input_tokens,output:usage.output_tokens};
      }
      for(const item of e.response?.output||[]) {
        if(item.type==='message')for(const part of item.content||[]){
          if(part.type==='output_text' && typeof part.text==='string')finalText+=part.text;
          if(part.type==='refusal' && typeof part.refusal==='string')finalText+=part.refusal;
        }
      }
    }
  }
  need(done && (finalText||joined).trim(),interrupted);
  return {text:(finalText||joined).trim(),served,counts};
}
// One encrypted log serves both the panel and short follow-ups: text only,
// never images, newest last. Follow-ups only reuse entries of the same Siri
// session, account login and model from the last 10 minutes.
const LOG_SIZE=20,LOG_BYTES=60000,FOLLOW_UP=600;
const clip=(v,n)=>{const a=Array.from(String(v));return a.length>n?a.slice(0,n).join('')+'…':a.join('');};
const readLog=async()=>(await read('log',[])).filter(r=>r && typeof r.q==='string');
async function remember(entry) {
  try {
    const rows=await readLog();
    rows.push({...entry,q:clip(entry.q,4000),a:entry.a===undefined?undefined:clip(entry.a,8000),at:now()});
    let keep=rows.slice(-LOG_SIZE);
    while(keep.length>1 && utf(JSON.stringify(keep)).length>LOG_BYTES)keep=keep.slice(1);
    await save('log',keep);
  } catch { /* The log is a convenience; it must never block a reply. */ }
}
function followUp(rows,session,task,p) {
  const same=rows.filter(r=>r.id===session.id && !r.failure && typeof r.a==='string' && r.at>now()-FOLLOW_UP
    && r.epoch===p.epoch && r.model===p.model && (r.mode===task.mode || (task.mode==='chat'&&r.mode==='vision')));
  const messages=same.flatMap(r=>[{role:'user',content:(r.image?photoNote+'\n':'')+r.q},{role:'assistant',content:r.a}]).slice(-8);
  while(messages.length && (messages[0].role!=='user'||messages.reduce((n,m)=>n+m.content.length,0)>12000))messages.shift();
  return messages;
}
function reply(session,answer,title,task,failed=false) {
  const body=formattedAnswer(session,answer,title,task,failed);
  return {response:{status:200,headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store'},body}};
}
async function conversation(match) {
  if(method!=='POST')return {};
  const ua=header('user-agent').trim();
  // Do not let a browser page drive authenticated inference via a cross-site POST.
  if(header('origin')||header('sec-fetch-site')||/^Mozilla\//i.test(ua))return {};
  const body=typeof req.body==='string'?json(req.body):req.body;
  const group=String(body?.configuration?.response_configuration_group_id||'');
  const task=taskFor(body,ua,group);
  if(!task)return {};
  const session={id:match[1]||newSessionId(),resumed:!!match[1]};
  let p,question='',photo=false;
  try {
    const {messages:asked,photo:image}=prepareInput(body,task);
    question=asked.at(-1).content;photo=!!image;
    await init();
    p=await locked('account',readyProfile);
    if(image)need(p.models.find(m=>m.slug===p.model)?.image!==false,'当前模型只接受文字。请在本机面板选择可识图的模型。');
    const prior=followUp(await readLog(),session,task,p);
    const fresh=!asked.some(m=>m.role==='assistant');
    if(task.mode==='vision'&&!image&&!prior.length&&fresh){
      throw new Known('未收到可以识别的图片，请重新拍照并选择「询问」。');
    }
    if(session.resumed && !image && task.mode==='chat' && !prior.length && fresh){
      asked[0].content='[上次对话记录不可用，请只依据这次内容作答。]\n'+asked[0].content;
    }
    const before=fresh?prior:[];
    const input=before.concat(asked);
    const r=await http(API+'/responses',{access:p.session.access,timeout:27,stream:true,json:{
      model:p.model,store:false,stream:true,
      instructions:prompts[task.mode],
      input:withImage(input,image)
    }});
    need(r.status===200,upstreamFailure(r.status,r.value?.error?.code));
    const {text:answer,served,counts}=sseAnswer(r.body);
    need(answer.length<=50000,'回答太长，请换一个简短的问题。');
    // Never store the multimodal API payload; the log keeps the question text only.
    await remember({account:p.key,id:session.id,mode:task.mode,epoch:p.epoch,feature:titles[task.mode],image:photo,
      model:p.model,served,counts,q:question,a:answer});
    return reply(session,answer,Array.from(asked.at(-1).content.split('\n')[0]).slice(0,20).join(''),task);
  } catch(e) {
    const failure=reason(e);
    if(p && question)await remember({account:p.key,id:session.id,mode:task.mode,epoch:p.epoch,feature:titles[task.mode],image:photo,
      model:p.model,q:question,failure});
    // Siri reads this aloud: setup problems get one short line, details stay in the panel.
    if(e instanceof ArgumentProblem || e instanceof Sealed)return reply(session,'siri-gpt 设置有问题，请在 Safari 打开 siri-gpt.test 查看。','siri-gpt',task,true);
    return reply(session,'siri-gpt · '+failure,'siri-gpt',task,true);
  }
}
// Shortcuts entry: a shortcut posts dictated text here and speaks the plain-text reply,
// so the question never depends on Siri choosing the 千问 extension.
const SHORTCUT_SIZE=4000;
const plain=(body,status=200)=>({response:{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},body}});
async function shortcut() {
  // A web page must never drive this; Shortcuts sends no Origin header.
  if(method!=='POST' || header('origin') || header('sec-fetch-site'))return plain('',405);
  const raw=typeof req.body==='string'?req.body:'';
  const body=/^\s*\{/.test(raw)?json(raw):/json/i.test(header('content-type'))?null:(()=>{try{return parseForm(raw);}catch{return null;}})();
  const asked=typeof body?.q==='string'?cleanSpeech(body.q).trim():'';
  const given=typeof body?.key==='string'?body.key.trim().toLowerCase():'';
  let p,question='';
  try {
    await init();
    if(!given || given.length!==shortcutKey.length || [...given].reduce((d,c,i)=>d|(c.charCodeAt(0)^shortcutKey.charCodeAt(i)),0))
      return plain('siri-gpt 快捷指令密钥不对。请在 Safari 打开 siri-gpt.test，在「快捷指令」里复制新的密钥。');
    if(!asked)return plain('没有听到问题，请再说一次。');
    need(Array.from(asked).length<=SHORTCUT_SIZE,'问题太长，请缩短后重试。');
    question=asked;
    p=await locked('account',readyProfile);
    const session={id:'shortcut'},task={mode:'chat'};
    const prior=body.new===true||body.new==='1'?[]:followUp(await readLog(),session,task,p);
    const r=await http(API+'/responses',{access:p.session.access,timeout:27,stream:true,json:{
      model:p.model,store:false,stream:true,instructions:prompts.chat,
      input:prior.concat([{role:'user',content:question}])
    }});
    need(r.status===200,upstreamFailure(r.status,r.value?.error?.code));
    const {text:answer,served,counts}=sseAnswer(r.body);
    need(answer.length<=50000,'回答太长，请换一个简短的问题。');
    await remember({account:p.key,id:session.id,mode:task.mode,epoch:p.epoch,feature:titles.shortcut,image:false,
      model:p.model,served,counts,q:question,a:answer});
    return plain(answer);
  } catch(e) {
    const failure=reason(e);
    if(p && question)await remember({account:p.key,id:'shortcut',mode:'chat',epoch:p.epoch,feature:titles.shortcut,image:false,
      model:p.model,q:question,failure});
    if(e instanceof ArgumentProblem || e instanceof Sealed)return plain('siri-gpt 设置有问题，请在 Safari 打开 siri-gpt.test 查看。');
    return plain('siri-gpt · '+failure);
  }
}
