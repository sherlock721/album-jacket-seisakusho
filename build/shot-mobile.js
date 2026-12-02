/**
 * 手机版页面验收 + 截图（Electron + webContents.debugger）
 *
 * 为什么不用 Chrome headless：本机沙箱里 Chrome 的 renderer 会
 * Inspector.targetCrashed，截图和 CDP 全都超时。Electron 已在项目里
 * 验证可用，且 webContents.debugger 就是完整的 CDP，能发
 * Input.dispatchTouchEvent 做真实触摸模拟。
 *
 * 用法：
 *   env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron build/shot-mobile.js
 * 产物：/tmp/mob-shots/*.png
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.MOB_SHOT_DIR || '/tmp/mob-shots';
const W = +(process.env.MOB_W || 390);
const H = +(process.env.MOB_H || 844);

app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
app.disableHardwareAcceleration();

const sleep = ms => new Promise(r => setTimeout(r, ms));
const logs = [];
const log = (...a) => { const s = a.join(' '); logs.push(s); console.log(s); };

(async () => {
  await app.whenReady();
  fs.mkdirSync(OUT, { recursive: true });

  const win = new BrowserWindow({
    width: W, height: H, show: false, resizable: false, frame: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      offscreen: false,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.setContentSize(W, H);

  const errs = [];
  win.webContents.on('render-process-gone', (e, d) => errs.push('render gone: ' + JSON.stringify(d)));
  win.webContents.on('console-message', (e, level, message, line) => {
    errs.push(`[console lv${level}] ${message} @${line}`);
  });

  await win.loadFile(path.join(ROOT, 'mobile', 'index.html'));
  await sleep(800);

  const dbg = win.webContents.debugger;
  dbg.attach('1.3');

  const cmd = (method, params = {}) => dbg.sendCommand(method, params);
  const evaluate = async (expr, awaitPromise = false) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails.exception && (r.exceptionDetails.exception.description || r.exceptionDetails.exception.value);
      throw new Error('eval: ' + (d || r.exceptionDetails.text));
    }
    return r.result.value;
  };
  const shot = async (name) => {
    const { data } = await cmd('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
    log('  shot', name);
  };

  const ready = await evaluate(`({
    acs: !!window.__acs, mobile: !!window.__mShowPanel,
    presets: window.__acs ? window.__acs.allPresets.length : 0,
    vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio
  })`);
  log('1 页面就绪:', JSON.stringify(ready));
  if (!ready.acs) {
    log('--- 页面错误 ---');
    log(errs.join('\n') || '(无捕获)');
    throw new Error('__acs 未定义，核心脚本可能报错');
  }

  /* ---------- 注入封面 + 选 MD 格式 + 填字 ---------- */
  const b64 = fs.readFileSync(path.join(ROOT, 'test-assets', 'deng-lijun-portrait-photo-1150.jpg')).toString('base64');
  await evaluate(`window.__acs.addDataUrls([{name:'cover.jpg', dataUrl:'data:image/jpeg;base64,${b64}'}])`, true);
  await sleep(350);

  log('2 预设:', await evaluate(`(() => {
    const p = window.__acs.allPresets.find(x => /MD 盘面贴标/.test(x.name)) || window.__acs.allPresets[0];
    window.__acs.selectPreset(p); return p.name;
  })()`));

  await evaluate(`window.__acs.setText({
    title:'夜行电车', artist:'Sakura Matsuri',
    tracks:'1. 摩天楼 | 3:45\\n2. 雨の交差点 | 4:02\\n3. 赤い電話 | 3:18\\n4. 夜行电车 | 5:11',
    credits:'© 2026 SEISAKUSHO RECORDS'
  })`);
  await sleep(500);

  const st = await evaluate(`({
    canvas:(()=>{const r=canvas.getBoundingClientRect();return{w:Math.round(r.width),h:Math.round(r.height),top:Math.round(r.top)}})(),
    panel: document.querySelector('.panel.on') && document.querySelector('.panel.on').dataset.panel,
    bar: document.getElementById('currentName').textContent + ' ｜ ' + document.getElementById('currentMeta').textContent,
    scrollW: document.documentElement.scrollWidth, vw: innerWidth
  })`);
  log('3 布局:', JSON.stringify(st));
  await shot('01-image-panel');

  await evaluate(`window.__mShowPanel('text')`); await sleep(420); await shot('02-text-panel');
  await evaluate(`document.body.classList.remove('open','tall')`); await sleep(420); await shot('03-canvas-only');
  await evaluate(`window.__mShowPanel('print')`); await sleep(1400);
  log('4 拼版:', await evaluate(`document.getElementById('ppSummary').textContent`));
  await shot('04-print-panel');
  await evaluate(`window.__mShowPanel('output')`); await sleep(400); await shot('05-output-panel');
  await evaluate(`document.body.classList.remove('open','tall'); document.body.classList.add('drawer-open')`);
  await sleep(450); await shot('06-drawer');
  await evaluate(`document.body.classList.remove('drawer-open')`); await sleep(350);

  /* ---------- 触摸：单指拖动 ---------- */
  const rect = await evaluate(`(()=>{const r=canvas.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  const before = await evaluate(`({ox:state.offsetX,dx:state.text.dx})`);
  const touch = (type, pts) => cmd('Input.dispatchTouchEvent', {
    type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1, radiusX: 8, radiusY: 8, force: 1 })),
  });

  await touch('touchStart', [{ x: rect.x, y: rect.y }]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: rect.x + i * 5, y: rect.y + i * 2 }]); await sleep(18); }
  await touch('touchEnd', []);
  await sleep(220);
  const afterDrag = await evaluate(`({ox:state.offsetX,dx:state.text.dx})`);

  /* ---------- 触摸：双指捏合 ---------- */
  const z0 = await evaluate(`state.zoom`);
  await touch('touchStart', [{ x: rect.x - 28, y: rect.y }, { x: rect.x + 28, y: rect.y }]);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', [{ x: rect.x - 28 - i * 7, y: rect.y }, { x: rect.x + 28 + i * 7, y: rect.y }]);
    await sleep(22);
  }
  await touch('touchEnd', []);
  await sleep(280);
  const z1 = await evaluate(`state.zoom`);

  log('');
  log('=== 手势 ===');
  log('  单指拖动 ΔoffsetX =', (afterDrag.ox - before.ox).toFixed(3), '｜文字未被带动 =', afterDrag.dx === before.dx);
  log('  双指捏合 zoom', z0, '→', z1, z1 > z0 ? '✓ 生效' : '✗ 未生效');
  await shot('07-after-gesture');

  /* ---------- 切换「拖文字」再拖一次 ---------- */
  await evaluate(`document.querySelector('#dragMode button[data-m="text"]').click()`);
  const t0 = await evaluate(`({dx:state.text.dx, ox:state.offsetX})`);
  await touch('touchStart', [{ x: rect.x, y: rect.y + 40 }]);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: rect.x + i * 6, y: rect.y + 40 + i * 6 }]); await sleep(18); }
  await touch('touchEnd', []);
  await sleep(220);
  const t1 = await evaluate(`({dx:state.text.dx, dy:state.text.dy, ox:state.offsetX})`);
  log('  切「拖文字」后 Δdx =', (t1.dx - t0.dx).toFixed(3), '｜图片未动 =', Math.abs(t1.ox - t0.ox) < 1e-6);
  await shot('08-drag-text');

  /* ---------- 导出量化验证（不落盘，只看结果尺寸） ---------- */
  const exp = await evaluate(`(() => {
    const r = renderToBuffer(state.preset);
    return { w: r.w, h: r.h, url: r.canvas.toDataURL('image/png'), title: state.text.title, dx: state.text.dx, dy: state.text.dy };
  })()`);
  fs.writeFileSync(path.join(OUT, 'export-check.png'), Buffer.from(exp.url.split(',')[1], 'base64'));
  log('5 导出成品:', exp.w + 'x' + exp.h, '| title=' + exp.title, '| dx=' + exp.dx.toFixed(3), 'dy=' + exp.dy.toFixed(3));

  log('');
  log('=== 控制台错误 ===', errs.length ? '\n' + errs.slice(0, 6).join('\n') : '无');
  log('  横向溢出:', st.scrollW > st.vw ? `✗ ${st.scrollW} > ${st.vw}` : '无');

  dbg.detach();
  win.destroy();
  log('\n完成 →', OUT);
  app.exit(0);
})().catch(e => {
  console.error('✗', e && e.stack || e);
  app.exit(1);
});
