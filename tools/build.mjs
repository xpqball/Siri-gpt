// Reproducible builds. A module downloaded via HTTPS must never be served a local pairing secret.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {Script} from 'node:vm';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=f=>readFileSync(join(root,f),'utf8').replace(/\r\n/g,'\n');
const {version}=JSON.parse(read('package.json'));
const src=f=>read('src/'+f).replaceAll('__VERSION__',version);
const pins=existsSync(join(root,'pins.json'))?JSON.parse(read('pins.json')):{};
const url=(rev,name)=>{
  assert.match(rev,/^[0-9a-f]{40}$/);
  return 'https://raw.githubusercontent.com/xpqball/Siri-gpt/'+rev+'/dist/'+name;
};
const dist=join(root,'dist');
mkdirSync(dist,{recursive:true});
const publish=(name,data)=>{
  assert.doesNotMatch(data,/argument=[a-f0-9]{64}|ca-p12\s*=|ca-passphrase\s*=|BEGIN [A-Z ]*PRIVATE KEY|__RUNTIME_URL__|__VERSION__/);
  if(name.endsWith('.js'))new Script(data);
  writeFileSync(join(dist,name),data);
};
const copyright='/* Siri-gpt '+version+'\nDerived from SiriPlan 0.2.0 and siri-llm 1.7.0.\n'+read('LICENSE')+'\n'+read('licenses/siri-llm-MIT.txt')+'\n*/\n';
const payload=['runtime','wire','login','panel','vision','chat','compat','forge','main'].map(n=>src(n+'.js')).join('\n');
publish('Siri-gpt.js',copyright+'(async function runSiriGPT(){\n"use strict";\n'+payload+'\n})();\n');

// The runtime is committed first; the public module then pins that commit.
// The pairing argument lives in Shadowrocket's module parameters, never in this file.
if(pins.runtime){
  const endpoint=url(pins.runtime,'Siri-gpt.js');
  const module=src('module.in').replaceAll('__RUNTIME_URL__',endpoint);
  assert.equal(module.split('script-path='+endpoint+',argument={{{配对参数}}}').length-1,3);
  publish('Siri-gpt.sgmodule',module);
}
console.log('Built Siri-gpt '+version);
