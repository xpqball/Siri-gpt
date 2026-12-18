let result;
try {
  const match=CHAT.exec(url);
  if(match)result=await conversation(match);
  else if(url===HOME+'/ask')result=await shortcut();
  else if(method==='POST' && url===HOME+'/reset')result=await resetVault();
  else if(url.startsWith(HOME+'/')) {
    await init();
    result=await control();
  } else if(method==='GET' && url.startsWith(CALLBACK+'?')) {
    await init();
    result=await locked('account',()=>completeReturn(url));
  } else result={};
} catch(e) {
  result=CHAT.test(url)?local('',503):e instanceof Busy?busyPage(e.seconds)
    :e instanceof ArgumentProblem?argumentPage(e):e instanceof Sealed?sealedPage(e):errorPage(reason(e));
}
$done(result);
