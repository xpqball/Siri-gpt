// No credential handling or storage access in the pairing script.
const HOME='https://siri-gpt.test';
const url=String($request.url||'');
const method=String($request.method||'GET').toUpperCase();
function local(body,status,headers={}){
  return {response:{status,body,headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store, max-age=0',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',...headers
  }}};
}
$done(typeof $argument==='string' && $argument==='setup'?setupPage():local('',404));
