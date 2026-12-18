// Reproducible builds. A module downloaded via HTTPS must never be served a local pairing secret.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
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
  assert.doesNotMatch(data,/argument=[a-f0-9]{64}|ca-p12\s*=|ca-passphrase\s*=|BEGIN [A-Z ]*PRIVATE KEY|__RUNTIME_URL__|__SETUP_URL__|__VERSION__|__SETUP_DOCUMENT__|__PAIRING_CODE__|__MODULE_STRING__/);
  if(name.endsWith('.js'))new Script(data);
  writeFileSync(join(dist,name),data);
};
const copyright='/* Siri-gpt '+version+'\nDerived from SiriPlan 0.2.0 and siri-llm 1.7.0.\n'+read('LICENSE')+'\n'+read('licenses/siri-llm-MIT.txt')+'\n*/\n';
const payload=['runtime','wire','login','panel','vision','chat','compat','forge','main'].map(n=>src(n+'.js')).join('\n');
publish('Siri-gpt.js',copyright+'(async function runSiriGPT(){\n"use strict";\n'+payload+'\n})();\n');

// The runtime is committed first. Its pinned URL goes inside the installer, never the other way around.
if(pins.runtime){
  const endpoint=url(pins.runtime,'Siri-gpt.js');
  const template=src('module.in').replaceAll('__RUNTIME_URL__',endpoint);
  assert.equal(template.split('script-path='+endpoint+',argument=__LOCAL_PART__').length-1,3);
  publish('template.txt',template);
  const pairs=src('pair.js').replace('__MODULE_STRING__',()=>JSON.stringify(template).replaceAll('<','\\u003c'));
  assert(!pairs.includes('</script'));
  new Script(pairs);
  const hash=createHash('sha256').update(pairs).digest('base64');
  const csp="default-src 'none'; script-src 'sha256-"+hash+"'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; connect-src 'none'; object-src 'none'";
  const html=src('setup.html').replace('__SETUP_CSP__',csp).replace('__PAIRING_CODE__',()=>pairs);
  const handler=src('setup.js').replace('__SETUP_DOCUMENT__',()=>JSON.stringify(html)).replace('__SETUP_CSP__',()=>JSON.stringify(csp));
  publish('Pair-Offline.html',html);
  publish('Setup.js',copyright+'(function install(){\n"use strict";\n'+src('installer.js')+'\n'+handler+'\n})();\n');
}
if(pins.setup){
  assert(pins.runtime);
  const setupURL=url(pins.setup,'Setup.js');
  const installer=src('setup.in').replace('__SETUP_URL__',setupURL);
  assert.equal(installer.split('script-path='+setupURL+',argument=setup').length-1,1);
  publish('Siri-gpt.sgmodule',installer);
}
console.log('Built Siri-gpt '+version);
