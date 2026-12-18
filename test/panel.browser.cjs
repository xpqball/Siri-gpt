// Optional offline Chrome check. All URLs are fulfilled from local fixtures.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
async function check(){
  const {Phone,AUTH,HOME,CALLBACK,answer,complete,parseRules}=await import(pathToFileURL(path.resolve('test/mock.mjs')).href);
  const browser=await chromium.launch({
    executablePath:process.env.SIRI_GPT_CHROME||undefined,
    headless:true,args:['--disable-background-networking','--disable-sync','--disable-component-update']
  });
  try {
    const paired=[];
    for(const clip of [true,false]){
      const ctx=await browser.newContext({viewport:{width:clip?390:320,height:844},offline:true});
      const p=new Phone();
      p.rules=parseRules(fs.readFileSync('dist/Siri-gpt.sgmodule','utf8'));
      const errors=[];
      try {
        const page=await ctx.newPage();
        page.setDefaultTimeout(5000);
        page.on('pageerror',()=>errors.push('Page exception'));
        await page.addInitScript(allow=>{
          Object.defineProperty(navigator,'clipboard',{value:allow?{writeText:async v=>{window.stub=v;}}:undefined});
        },clip);
        await ctx.route('**/*',async r=>{
          const u=r.request().url();
          if(!u.startsWith(HOME+'/')){errors.push('Non-local request');return r.abort();}
          return r.fulfill(await p.invoke(u));
        });
        await page.goto(HOME+'/');
        if(process.env.SIRI_GPT_SHOTS && clip)await page.screenshot({path:path.join(process.env.SIRI_GPT_SHOTS,'setup-empty.png'),fullPage:true});
        await page.locator('#copy').click();
        const data=await page.locator('#result').inputValue();
        const rules=parseRules(data);
        assert.equal(rules.length,3);
        assert(rules.every(r=>r.argument===rules[0].argument));
        if(clip)assert(data===await page.evaluate(()=>window.stub));
        else assert(await page.locator('#result').isVisible());
        await page.locator('#copy').click();
        assert(data===await page.locator('#result').inputValue());
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert.equal(p.calls.length,0);
        assert.deepEqual(errors,[]);
        paired.push(rules);
        console.log('Offline browser passed: setup '+(clip?'copy':'manual'));
      } finally {await ctx.close();}
    }
    assert(paired[0][0].argument!==paired[1][0].argument);
    for(const mode of ['auto','full','bare','busy','invalid_grant']){
      const p=new Phone(),width=mode==='bare'?320:390;
      p.rules=paired[mode==='bare'?1:0];
      const ctx=await browser.newContext({viewport:{width,height:844},colorScheme:mode==='bare'?'dark':'light',offline:true});
      const page=await ctx.newPage(),errors=[];
      const fake=p.fixture.bind(p);
      let bad=mode==='invalid_grant',posts=0,rounds=0;
      p.fixture=o=>{
        if(bad && o.url===AUTH+'/api/accounts/oauth/token'){bad=false;return [400,{error:'invalid_grant'}];}
        return fake(o);
      };
      await ctx.route('**/*',async r=>{
        const q=r.request(),url=q.url();
        if(url.startsWith(AUTH+'/api/accounts/authorize?')){
          p.auth=new URL(url);
          const params=new URLSearchParams({code:'synthetic-'+(++rounds),state:p.auth.searchParams.get('state')});
          if(rounds===1)params.set('client_id',p.client);
          p.callback=CALLBACK+'?'+params;
          return r.fulfill({status:200,contentType:'text/html',body:'<p>Simulated login</p>'});
        }
        if(!url.startsWith(HOME+'/')&&!url.startsWith(CALLBACK+'?')){
          errors.push('Unexpected network request');return r.abort();
        }
        if(url===HOME+'/finish')posts++;
        const o=await p.invoke(url,q.method(),q.postData()||'',q.headers());
        if(o.status===303){
          const loc=o.headers.Location;
          assert(loc===HOME+'/'||loc.startsWith(AUTH+'/api/accounts/authorize?'));
          // Exercise redirect destinations without allowing the browser to follow real network redirects.
          return r.fulfill({status:200,contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+loc.replaceAll('&','&amp;')+'">'});
        }
        return r.fulfill(o);
      });
      try{
        page.setDefaultTimeout(6500);
        page.on('pageerror',()=>errors.push('Script error'));
        const at=async selector=>page.locator(selector).first().waitFor({state:'visible'});
        const overflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const login=async()=>{
          const wait=ctx.waitForEvent('page',{timeout:5000});
          await page.locator('button.login').first().click();
          const popup=await wait;await popup.waitForURL(AUTH+'/**');
          assert.equal(p.auth.origin,AUTH);
          return popup;
        };
        const paste=async()=>{
          await at('details summary');await page.locator('details summary').first().click();
          const input=page.locator('input[name=callback]');
          await input.fill(mode==='full'?p.callback:p.callback.slice(7));
          assert(await input.evaluate(e=>e.checkValidity()));
          await overflow();
          await page.locator('form[action="/finish"] button').click();
        };
        await page.goto(HOME+'/');
        if(process.env.SIRI_GPT_SHOTS && mode==='auto')await page.screenshot({path:path.join(process.env.SIRI_GPT_SHOTS,'demo-home.png'),fullPage:true});
        const popup=await login();
        if(mode==='auto'){await popup.goto(p.callback);await popup.waitForURL(HOME+'/');await page.reload();}
        else{
          await page.reload();
          if(mode==='busy')p.store.set('Siri-gpt.v1.lock.account',JSON.stringify({nonce:'fake-lock',until:Math.floor(p.now/1000)+60}));
          await paste();
          if(mode==='busy'){
            await at('article[role="status"]');
            assert.equal(p.calls.length,0);assert.equal(posts,1);
            p.now+=61000;
            await at('details summary');
            assert.equal(posts,1);assert.equal(p.calls.length,0);
            await paste();
          }else if(mode==='invalid_grant'){
            await at('a.button');await page.locator('a.button').first().click();
            await at('input[name="resume"] + button');
            await login();assert.equal(p.auth.searchParams.get('client_id'),p.client);
            await page.reload();await paste();
          }
        }
        await at('[data-model]');await overflow();
        assert.equal(await page.locator('[data-model]').getAttribute('data-model'),'test-gpt');
        assert.equal(await page.locator('form[action="/ack"], button.login:visible').count(),0);
        await page.locator('.models summary').click();
        await page.locator('form[action="/model"] button').filter({hasText:'Test fast'}).click();
        await at('[data-model="test-fast"]');
        await overflow();
        p.output=complete('Simulated').replace('"status":"completed"','"status":"completed","model":"test-fast-1","usage":{"input_tokens":10,"output_tokens":3}');
        assert.equal(answer(await p.chat()).text,'Simulated');
        await page.goto(HOME+'/');await overflow();
        const status=await page.locator('aside').innerText();
        assert.match(status,/test-fast-1/);assert.match(status,/10 tokens/);
        assert.equal(p.calls.filter(c=>c.url.endsWith('/token')).length,mode==='invalid_grant'?2:1);
        if(process.env.SIRI_GPT_SHOTS && mode==='bare')await page.screenshot({path:path.join(process.env.SIRI_GPT_SHOTS,'demo-model.png'),fullPage:true});
        assert.deepEqual(errors,[]);
        console.log('Offline browser passed:',mode);
      }finally{await ctx.close();}
    }
  }finally{await browser.close();}
}
check().catch(e=>{console.error(e);process.exitCode=1;});
