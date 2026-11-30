// 右栏文字面板截图
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = '/Users/guochuan/WorkBuddy/2026-10-19-17-15-10/album-cover-studio';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9361;
const OUT = '/tmp/acs-panel';
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = path.join('/tmp', 'acs-panel-profile-' + Date.now());
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--window-size=1500,950', '--hide-scrollbars', 'about:blank'
  ], { stdio: 'ignore' });

  let target = null;
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find(t => t.type === 'page');
      if (target) break;
    } catch (e) {}
  }
  if (!target) { chrome.kill(); throw new Error('no target'); }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let msgId = 0;
  const pending = new Map();
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result));
    ws.send(JSON.stringify({ id: id, method, params }));
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  };

  await send('Page.navigate', { url: 'file://' + path.join(ROOT, 'index.html') });
  await sleep(1500);

  // 填入完整文字内容
  await evaluate(`(() => {
    const s = window.__studio;
    s.state.preset = s.allPresets.find(x=>x.id==='md-case-back');
    s.state.text.layout = 'auto';
    s.state.text.title = '逆运打工人';
    s.state.text.artist = '老李与破硬盘';
    s.state.text.tracks = '1. 逆运的清晨 | 3:45\\n2. 铁皮屋顶 | 4:02\\n3. 打工人的下午茶 | 2:18\\n4. 深夜代码 | 5:31\\n5. 归途 | 3:07';
    s.state.text.credits = '© 2026 破硬盘工作室 · SR-2026-01';
    s.setText({});
    s.render();
    return true;
  })()`);
  await sleep(500);

  // 右栏文字区截图
  const box = await evaluate(`(() => {
    const secs = [...document.querySelectorAll('.sec')];
    const t = secs.find(x => x.textContent.includes('文字叠加'));
    const r = t.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  })()`);
  const shot = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: box.x - 2, y: box.y - 2, width: box.width + 4, height: Math.min(box.height + 4, 900), scale: 2 }
  });
  fs.writeFileSync(path.join(OUT, 'text-panel.png'), Buffer.from(shot.data, 'base64'));
  console.log('OK text-panel', JSON.stringify(box));

  // 左侧 MD 组截图
  const lb = await evaluate(`(() => {
    const el = [...document.querySelectorAll('.group-title')].find(x=>x.textContent.includes('MiniDisc'));
    const r = el.getBoundingClientRect();
    return { x: 0, y: r.y - 4, width: 236, height: 420 };
  })()`);
  const shot2 = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: lb.x, y: lb.y, width: lb.width, height: lb.height, scale: 2 }
  });
  fs.writeFileSync(path.join(OUT, 'md-group.png'), Buffer.from(shot2.data, 'base64'));
  console.log('OK md-group');

  ws.close();
  chrome.kill();
  console.log('DONE');
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(2); });
