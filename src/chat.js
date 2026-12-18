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
// A readable log for the local panel only: text, never images, newest last.
const LOG_SIZE=20;
const clip=(v,n)=>{const a=Array.from(String(v));return a.length>n?a.slice(0,n).join('')+'…':a.join('');};
async function remember(entry) {
  try {
    const rows=(await read('log',[])).filter(r=>r && typeof r.q==='string');
    rows.push({...entry,q:clip(entry.q,1500),a:clip(entry.a,4000),at:now()});
    await save('log',rows.slice(-LOG_SIZE));
  } catch { /* The log is a convenience; it must never block a reply. */ }
}
async function pruneHistory() {
  const rows=await read('history',[]);
  const live=rows.filter(h=>h.until>now());
  if(live.length!==rows.length){
    if(live.length)await save('history',live);
    else erase('history');
  }
  return live;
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
    const rows=await pruneHistory();
    const prior=rows.find(h=>h.id===session.id && (h.mode===task.mode || (task.mode==='chat'&&h.mode==='vision')) && h.epoch===p.epoch && h.model===p.model);
    if(task.mode==='vision'&&!image&&!prior&&!asked.some(m=>m.role==='assistant')){
      throw new Known('未收到可以识别的图片，请重新拍照并选择「询问」。');
    }
    if(session.resumed && !image && task.mode==='chat' && !prior && !asked.some(m=>m.role==='assistant')){
      asked[0].content='[上次对话记录不可用，请只依据这次内容作答。]\n'+asked[0].content;
    }
    const before=asked.some(m=>m.role==='assistant')?[]:(prior?.messages||[]);
    const input=before.concat(asked);
    const r=await http(API+'/responses',{access:p.session.access,timeout:27,stream:true,json:{
      model:p.model,store:false,stream:true,
      instructions:prompts[task.mode],
      input:withImage(input,image)
    }});
    need(r.status===200,upstreamFailure(r.status,r.value?.error?.code));
    const {text:answer,served,counts}=sseAnswer(r.body);
    need(answer.length<=50000,'回答太长，请换一个简短的问题。');
    // Never store the multimodal API payload. Keep text only for a short follow-up.
    if(photo)input.at(-1).content=photoNote+'\n'+input.at(-1).content;
    const keep=[...input,{role:'assistant',content:answer}].slice(-8);
    while(keep.length && (keep[0].role!=='user'||keep.reduce((n,m)=>n+m.content.length,0)>12000))keep.shift();
    try {
      const current=chosen(await accounts());
      if(current?.session && current.epoch===p.epoch && current.model===p.model) {
        const next=(await pruneHistory()).filter(h=>h.id!==session.id && h.epoch===p.epoch);
        if(keep.length)next.push({mode:task.mode,epoch:p.epoch,id:session.id,until:now()+600,model:p.model,messages:keep});
        await save('history',next.slice(-3));
        await save('status',{feature:titles[task.mode],image:!!photo,epoch:p.epoch,model:p.model,served,counts,at:now()});
      }
    } catch { /* A local history write failure must not repeat a successful request. */ }
    await remember({account:p.key,feature:titles[task.mode],image:photo,model:served||p.model,q:question,a:answer});
    return reply(session,answer,Array.from(asked.at(-1).content.split('\n')[0]).slice(0,20).join(''),task);
  } catch(e) {
    const failure=reason(e);
    if(p)try {
      const active=chosen(await accounts());
      if(active?.epoch===p.epoch && active?.model===p.model){
        await save('status',{feature:titles[task.mode],epoch:p.epoch,at:now(),failure});
      }
    }catch { /* The response must still be returned if local storage is full. */ }
    if(p && question)await remember({account:p.key,feature:titles[task.mode],image:photo,q:question,failure});
    return reply(session,'Siri-gpt · '+failure,'Siri-gpt',task,true);
  }
}
