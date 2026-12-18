// Executed in the reader's local Safari tab, never inside an account request.
(() => {
  'use strict';
  const template = __MODULE_STRING__;
  const message = document.getElementById('message');
  const copy = document.getElementById('copy');
  const manual = document.getElementById('manual');
  const result = document.getElementById('result');
  if (location.origin !== 'https://siri-gpt.test' && location.protocol !== 'file:') {
    message.textContent = '请通过本机配对页或离线文件打开。';
    copy.disabled = true;
    return;
  }
  function reset() {
    result.value = '';
    manual.hidden = true;
    manual.open = false;
    message.textContent = '';
    copy.textContent = '生成并复制专用模块';
  }
  reset();
  // Repeated clicks in this page copy the same value. No storage, network or logs.
  copy.addEventListener('click', async () => {
    if (!result.value) {
      if (!globalThis.crypto?.getRandomValues) {
        message.textContent = '浏览器缺少安全随机数，已停止。请使用更新的 Safari。';
        return;
      }
      const part = Array.from(crypto.getRandomValues(new Uint8Array(32)),
        b => b.toString(16).padStart(2, '0')).join('');
      result.value = template.replaceAll('__LOCAL_PART__', part);
      manual.hidden = false;
      copy.textContent = '再次复制同一份模块';
    }
    try {
      await navigator.clipboard.writeText(result.value);
      message.textContent = '已复制。现在回到小火箭，按下方步骤粘贴。';
      manual.open = false;
    } catch {
      manual.open = true;
      result.focus();
      result.select();
      message.textContent = '浏览器未自动复制。请长按下方文字，全选后复制。';
    }
  });
  addEventListener('pagehide', reset);
})();
