// WebKit may expose getRandomValues but omit SubtleCrypto in embedded pages.
// Always use the OS random generator. Never switch providers on verification failure.
function compat() {
  const f=loadForge();
  const raw=b=>{
    let s='';
    for(let i=0;i<b.length;i+=4096)s+=String.fromCharCode(...b.subarray(i,i+4096));
    return s;
  };
  const bytes=s=>Uint8Array.from(s,v=>v.charCodeAt(0));
  const sha=b=>f.md.sha256.create().update(raw(b)).digest().getBytes();
  function aes(enc,o,k,b) {
    const cipher=enc?f.cipher.createCipher('AES-GCM',k):f.cipher.createDecipher('AES-GCM',k);
    const opts={iv:raw(o.iv),additionalData:raw(o.additionalData),tagLength:128};
    if(!enc) {
      if(b.length<16)throw Error('Missing tag');
      opts.tag=f.util.createBuffer(raw(b.subarray(b.length-16)));
      b=b.subarray(0,b.length-16);
    }
    cipher.start(opts);
    cipher.update(f.util.createBuffer(raw(b)));
    if(!cipher.finish())throw Error('Invalid tag');
    return bytes(cipher.output.getBytes()+(enc?cipher.mode.tag.getBytes():''));
  }
  return {
    digest(algo,b){if(algo!=='SHA-256')throw Error('digest');return bytes(sha(b));},
    importKey(format,b,alg){
      if(format==='raw' && alg==='AES-GCM' && b.length===32)return raw(new Uint8Array(b));
      if(format==='jwk' && alg.name==='RSASSA-PKCS1-v1_5' && alg.hash==='SHA-256' && b.e==='AQAB'){
        const big=s=>new f.jsbn.BigInteger(f.util.bytesToHex(raw(decode(s))),16);
        return f.pki.setRsaPublicKey(big(b.n),big(b.e));
      }
      throw Error('Key type');
    },
    encrypt:(o,k,b)=>aes(true,o,k,b),decrypt:(o,k,b)=>aes(false,o,k,b),
    verify(alg,k,sig,b) {
      if(alg!=='RSASSA-PKCS1-v1_5')return false;
      try{return k.verify(sha(b),raw(sig),'RSASSA-PKCS1-V1_5');}catch{return false;}
    }
  };
}
