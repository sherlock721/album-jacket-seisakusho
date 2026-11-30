// 版式视觉抽查：渲染多个预设并截图
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = '/Users/guochuan/WorkBuddy/2026-10-19-17-15-10/album-cover-studio';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9360;
const OUT = '/tmp/acs-layouts';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function get(pathname) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: pathname }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => resolve(JSON.parse(d)));
    }).on('error', reject);
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = path.join('/tmp', 'acs-layout-profile-' + Date.now());
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--window-size=1500,950', '--hide-scrollbars',
    'file://' + path.join(ROOT, 'index.html')
  ], { stdio: 'ignore' });

  let ws = null;
  for (let i = 0; i < 60; i++) {
    await sleep(400);
    try { const list = await get('/json/list'); const t = list.find(x => x.type === 'page'); if (t) { ws = t.webSocketDebuggerUrl; break; } } catch (e) {}
  }
  if (!ws) { chrome.kill(); throw new Error('no target'); }

  const { WebSocket } = globalThis;
  const sock = new WebSocket(ws);
  await new Promise((res, rej) => { sock.onopen = res; sock.onerror = rej; });
  let id = 0;
  const pending = new Map();
  sock.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const send = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result));
    sock.send(JSON.stringify({ id: i, method, params }));
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  };

  await sleep(1200);

  // 注入测试图
  await evaluate(`(async () => {
    const cv = document.createElement('canvas'); cv.width=1400; cv.height=1400;
    const c = cv.getContext('2d');
    const g = c.createLinearGradient(0,0,1400,1400);
    g.addColorStop(0,'#e2543f'); g.addColorStop(.5,'#8e3b6b'); g.addColorStop(1,'#2d6cdf');
    c.fillStyle=g; c.fillRect(0,0,1400,1400);
    c.fillStyle='rgba(255,255,255,.12)';
    for(let i=0;i<6;i++){ c.beginPath(); c.arc(200+i*220, 300+(i%3)*380, 150, 0, Math.PI*2); c.fill(); }
    const blob = await new Promise(r=>cv.toBlob(r,'image/png'));
    const file = new File([blob],'a.png',{type:'image/png'});
    const dt = new DataTransfer(); dt.items.add(file);
    const inp = document.querySelector('#fileInput'); inp.files = dt.files;
    inp.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(r=>setTimeout(r,900));
    return true;
  })()`);

  const TRACKS = '1. 逆运的清晨 | 3:45\\n2. 铁皮屋顶 | 4:02\\n3. 打工人的下午茶 | 2:18\\n4. 深夜代码 | 5:31\\n5. 归途 | 3:07';

  const cases = [
    { id: 'md-case-front', layout: 'auto', name: 'MD盒封面', tracks: '' },
    { id: 'md-case-back',  layout: 'auto', name: 'MD盒背面', tracks: TRACKS },
    { id: 'md-label',      layout: 'auto', name: 'MD盘面贴标', tracks: '1. 逆运的清晨\\n2. 铁皮屋顶\\n3. 打工人的下午茶' },
    { id: 'md-spine',      layout: 'auto', name: 'MD侧脊', tracks: '' },
    { id: 'md-case-wrap',  layout: 'auto', name: 'MD J-card展开', tracks: TRACKS },
    { id: 'cd-wrap',       layout: 'auto', name: 'CD展开盒', tracks: TRACKS },
    { id: 'cd-back',       layout: 'auto', name: 'CD背面', tracks: TRACKS },
    { id: 'lp-12-back',    layout: 'auto', name: '黑胶内套', tracks: TRACKS }
  ];

  for (const cs of cases) {
    await evaluate(`(() => {
      const s = window.__studio;
      s.state.preset = s.allPresets.find(x=>x.id==='${cs.id}');
      s.state.text.layout = '${cs.layout}';
      s.state.text.title = '逆运打工人';
      s.state.text.artist = '老李与破硬盘';
      s.state.text.tracks = '${cs.tracks}';
      s.state.text.credits = '© 2026 破硬盘工作室 · SR-2026-01';
      s.state.text.size = 9;
      s.state.text.trackSize = 3.4;
      s.state.text.pos = 'center';
      s.state.text.align = 'left';
      s.state.fill='cover'; s.state.zoom=100; s.state.align='cc'; s.state.offsetX=0; s.state.offsetY=0;
      s.render();
      return true;
    })()`);
    await sleep(400);
    // 截画布
    const dataUrl = await evaluate(`document.querySelector('#canvas').toDataURL('image/png')`);
    fs.writeFileSync(path.join(OUT, cs.name + '.png'), Buffer.from(dataUrl.split(',')[1], 'base64'));
    // 截整页
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, cs.name + '-full.png'), Buffer.from(shot.data, 'base64'));
    console.log('OK', cs.name);
  }

  sock.close();
  chrome.kill();
  console.log('DONE ->', OUT);
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(2); });
