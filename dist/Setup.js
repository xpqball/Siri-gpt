/* Siri-gpt 0.1.0
Derived from SiriPlan 0.2.0 and siri-llm 1.7.0.
MIT License

Copyright (c) 2026 SiriPlan Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

MIT License

Copyright (c) 2026 baby (Yu9191)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
(function install(){
"use strict";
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

// This mode serves only a static generator. It has no access to the vault,
// does not request an account, and never sees the generated module value.
function setupPage() {
  if (method !== 'GET' || url !== HOME + '/') return local('', 404);
  return local("<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<meta name=\"referrer\" content=\"no-referrer\">\n<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'sha256-bXXPKX9HNjz1rtq4CjU7IxLuJIN5UMeoXy3nIkWCZSc='; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; connect-src 'none'; object-src 'none'\">\n<title>Siri-gpt · 本机生成专用模块</title>\n<style>\n* { box-sizing:border-box }\nhtml { font:16px/1.62 -apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif; background:#eef5f3; color:#122d32; }\nbody { margin:0 auto; padding:24px 16px; max-width:540px; }\nheader { display:flex; align-items:center; gap:10px; margin:0 2px 19px }\nheader b { font-size:20px; letter-spacing:-.5px }\n@media(max-width:365px){header span{display:none}}\nheader span { margin-left:auto; font-size:13px; color:#466560 }\nsvg { border-radius:13px; background:#006859; color:#99f7ce; width:40px; height:40px }\nmain,section { border:1px solid #d4e3de; border-radius:21px; background:#fff; padding:20px; margin-bottom:14px }\nh1 { font-size:26px; line-height:1.35; margin:4px 0 8px; letter-spacing:-.04em }\nh2 { font-size:18px; margin:0 0 8px }\nh3 { font-weight:600; color:#006859; font-size:14px; margin:0 }\np,ol { margin:7px 0; color:#355258 }\nol { padding-left:1.4em }\nli { padding:3px 0 }\nli::marker { color:#007666; font-weight:bold }\nbutton { border:0; border-radius:13px; padding:14px; width:100%; background:#006859; color:white; line-height:1.3; font-family:inherit; font-size:17px; font-weight:600; margin:12px 0 4px; cursor:pointer }\nbutton:disabled { opacity:.55 }\n#message { color:#006859; font-weight:600; margin:4px 0 }\ndetails { margin:12px 0 0 }\nsummary { font-weight:600; color:#006859; cursor:pointer }\ntextarea { padding:12px; border:1px solid #bccfc8; width:100%; height:150px; font-size:16px; margin-top:10px; border-radius:8px }\nsmall,footer { display:block; color:#516865; font-size:13px; margin:10px 0 0 }\nfooter { text-align:center; padding:0 8px }\ncode { color:#006859; overflow-wrap:anywhere }\n</style>\n</head>\n<body>\n<header>\n<svg viewBox=\"0 0 40 40\" aria-hidden=\"true\"><path d=\"M6 20h3l3-7 4 15 5-20 4 17 3-8 3 3h3\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>\n<b>Siri-gpt</b><span>小火箭 · 首次安装</span>\n</header>\n<main>\n<h3>01　仅在这台设备上生成</h3>\n<h1>生成你的专用模块</h1>\n<p>接下来用 Shadowrocket 连接自己的 ChatGPT 套餐。配对页不会联网。授权后，问答文字、用于识图的照片和撰写内容将按请求发送给 OpenAI。</p>\n<small>已有可用模块？请直接启用它。升级时只换脚本，重新配对会让原授权无法读取。</small>\n<button id=\"copy\" type=\"button\">生成并复制专用模块</button>\n<p role=\"status\" id=\"message\" aria-live=\"polite\"></p>\n<noscript>需要允许浏览器运行本页的 JavaScript 才能生成模块。</noscript>\n<details hidden id=\"manual\"><summary>手动全选复制</summary>\n<textarea readonly id=\"result\" aria-label=\"只用于本机的专用模块\" spellcheck=\"false\" autocorrect=\"off\" autocomplete=\"off\"></textarea>\n</details>\n<small>模块含本机随机参数。不要分享、截图或提交到 GitHub。粘贴后请复制一段无关文字覆盖剪贴板。</small>\n</main>\n<section>\n<h3>02　回到小火箭</h3>\n<h2>只启用刚复制的模块</h2>\n<ol>\n<li>在「配置 → 模块」停用 <b>Siri-gpt Setup</b>。</li>\n<li>点「新建模块」，全选替换为刚复制的内容，保存并启用 <b>Siri-gpt · ChatGPT 订阅</b>。</li>\n<li>重新编译当前配置，断开并重连。</li>\n<li>在 Safari 重新打开 <code>https://siri-gpt.test/</code>，从面板前往 OpenAI 授权。</li>\n</ol>\n</section>\n<footer>Siri-gpt 0.1.0 · 独立修改版<br>只在 OpenAI 官方页面登录。</footer>\n<script>// Executed in the reader's local Safari tab, never inside an account request.\n(() => {\n  'use strict';\n  const template = \"#!name=Siri-gpt · ChatGPT 订阅\\n#!desc=连接后在 Safari 打开 https://siri-gpt.test/ 授权。授权后可发送文字、照片和撰写内容到 OpenAI。\\n#!version=0.1.0\\n#!category=AI\\n\\n[Host]\\nsiri-gpt.test = 198.18.79.41\\n\\n[Rule]\\nDOMAIN,siri-gpt.test,DIRECT\\n\\n[MITM]\\nhostname = %APPEND% prod-yabuli.qianwen.com, siri-gpt.test\\n\\n[Script]\\nSiriGPTUI = type=http-request,pattern=^https:\\\\/\\\\/siri-gpt\\\\.test\\\\/.*$,requires-body=1,max-size=32768,timeout=55,engine=webview,script-path=https://raw.githubusercontent.com/xpqball/Siri-gpt/8cb3e67a0a2b05dfa19a27c87310ec7d958c7ba1/dist/Siri-gpt.js,argument=__LOCAL_PART__\\nSiriGPTReturn = type=http-request,pattern=^http:\\\\/\\\\/127\\\\.0\\\\.0\\\\.1:53761\\\\/auth\\\\/callback(?:\\\\?.*)?$,timeout=50,engine=webview,script-path=https://raw.githubusercontent.com/xpqball/Siri-gpt/8cb3e67a0a2b05dfa19a27c87310ec7d958c7ba1/dist/Siri-gpt.js,argument=__LOCAL_PART__\\nSiriGPTChat = type=http-request,pattern=^https:\\\\/\\\\/prod-yabuli\\\\.qianwen\\\\.com\\\\/v1\\\\/sessions\\\\/(?:[\\\\w-]+\\\\/)?responses(?:\\\\?.*)?$,requires-body=1,max-size=4194304,timeout=55,engine=webview,script-path=https://raw.githubusercontent.com/xpqball/Siri-gpt/8cb3e67a0a2b05dfa19a27c87310ec7d958c7ba1/dist/Siri-gpt.js,argument=__LOCAL_PART__\\n\";\n  const message = document.getElementById('message');\n  const copy = document.getElementById('copy');\n  const manual = document.getElementById('manual');\n  const result = document.getElementById('result');\n  if (location.origin !== 'https://siri-gpt.test' && location.protocol !== 'file:') {\n    message.textContent = '请通过本机配对页或离线文件打开。';\n    copy.disabled = true;\n    return;\n  }\n  function reset() {\n    result.value = '';\n    manual.hidden = true;\n    manual.open = false;\n    message.textContent = '';\n    copy.textContent = '生成并复制专用模块';\n  }\n  reset();\n  // Repeated clicks in this page copy the same value. No storage, network or logs.\n  copy.addEventListener('click', async () => {\n    if (!result.value) {\n      if (!globalThis.crypto?.getRandomValues) {\n        message.textContent = '浏览器缺少安全随机数，已停止。请使用更新的 Safari。';\n        return;\n      }\n      const part = Array.from(crypto.getRandomValues(new Uint8Array(32)),\n        b => b.toString(16).padStart(2, '0')).join('');\n      result.value = template.replaceAll('__LOCAL_PART__', part);\n      manual.hidden = false;\n      copy.textContent = '再次复制同一份模块';\n    }\n    try {\n      await navigator.clipboard.writeText(result.value);\n      message.textContent = '已复制。现在回到小火箭，按下方步骤粘贴。';\n      manual.open = false;\n    } catch {\n      manual.open = true;\n      result.focus();\n      result.select();\n      message.textContent = '浏览器未自动复制。请长按下方文字，全选后复制。';\n    }\n  });\n  addEventListener('pagehide', reset);\n})();\n</script>\n</body>\n</html>\n", 200, {
    'Content-Security-Policy': "default-src 'none'; script-src 'sha256-bXXPKX9HNjz1rtq4CjU7IxLuJIN5UMeoXy3nIkWCZSc='; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; connect-src 'none'; object-src 'none'" + "; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  });
}

})();
