// Optional rebuild of the browser-only cryptographic compatibility layer.
const fs=require('node:fs'),path=require('node:path');
const esbuild=require('esbuild');
const root=path.resolve(__dirname,'..');
const dir=path.dirname(require.resolve('node-forge/package.json'));
if(require('node-forge/package.json').version!=='1.4.5'||esbuild.version!=='0.28.2')throw Error('Unexpected build dependency version');
const read=p=>fs.readFileSync(path.join(dir,p),'utf8').replace(/\r\n/g,'\n');
const bsd=read('LICENSE').split('New BSD License (3-clause)')[1].split('------')[0].trim();
const jsbn=read('lib/jsbn.js').split("var forge = require(")[0].trim();
const license='/* node-forge 1.4.5, Digital Bazaar · BSD-3-Clause\n'+bsd+'\n*/\n'+jsbn+'\n';
async function generate(){
const result=await esbuild.build({
  stdin:{contents:"const f=require('./lib/forge');require('./lib/sha256');require('./lib/aes');require('./lib/rsa');module.exports=f;",resolveDir:dir},
  platform:'browser',bundle:true,minify:true,format:'iife',globalName:'compatForge',
  target:'safari16',write:false,legalComments:'inline',
  // Verification, hashing and AES only. No RSA key generation or Forge entropy collectors.
  plugins:[{name:'verify-only',setup(build){
    build.onResolve({filter:/^\.\/(random|prime)$/},args=>({path:args.path,namespace:'omitted'}));
    build.onLoad({filter:/.*/,namespace:'omitted'},()=>({contents:'module.exports = {};'}));
  }}],
  define:{'process.browser':'true'}
});
fs.writeFileSync(path.join(root,'src/forge.js'),license+'function loadForge(){\nconst self=globalThis, navigator=globalThis.navigator||{appName:"Netscape"};\n'+result.outputFiles[0].text+'return compatForge;\n}\n');
}
generate().catch(e=>{console.error(e);process.exitCode=1;});
