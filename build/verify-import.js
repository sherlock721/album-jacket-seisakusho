/**
 * 验证「选图导入」在安卓各种选择器行为下都能跑通：
 * 1) 正常带 MIME 的图片
 * 2) MIME 为空（国产 ROM / 文件管理器常见）—— 旧版会静默丢弃
 * 3) MIME 为空且不是图片 —— 应给出明确提示
 * 4) 数据损坏的图片 —— 应提示无法解码，而不是静默
 * 5) 一次选多张
 *
 * 用法：env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron build/verify-import.js
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');

app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
app.disableHardwareAcceleration();

const ROOT = path.resolve(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const check = (name, ok, extra) => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? '  ' + extra : ''}`);
  ok ? pass++ : fail++;
};

(async () => {
  await app.whenReady();
  const win = new BrowserWindow({
    width: 390, height: 844, show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.setContentSize(390, 844);

  await win.loadFile(path.join(ROOT, 'mobile', 'index.html'));
  await sleep(500);

  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  const cmd = (m, p = {}) => dbg.sendCommand(m, p);
  const evaluate = async (expr, awaitPromise = false) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise });
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };

  // 页面里准备一份真实 PNG 字节，供构造 File 用
  const pngBytes = await evaluate(`(() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#c0392b'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#f5e6c8'; g.fillRect(12, 12, 40, 40);
    const url = c.toDataURL('image/png');
    const bin = atob(url.split(',')[1]);
    window.__png = Uint8Array.from(bin, ch => ch.charCodeAt(0));
    window.__mk = (name, type, broken) => new File([broken ? new Uint8Array([1,2,3,4,5]) : window.__png], name, { type });
    return window.__png.length;
  })()`);
  console.log(`\n（测试用 PNG ${pngBytes} 字节）`);

  const importFiles = async filesExpr => {
    await evaluate(`(() => {
      const dt = new DataTransfer();
      ${filesExpr}.forEach(f => dt.items.add(f));
      const inp = document.getElementById('fileInput');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return inp.files.length;
    })()`);
    await sleep(600);
    return {
      n: await evaluate(`state.images.length`),
      toast: await evaluate(`document.getElementById('toast').textContent`),
      thumb: await evaluate(`document.querySelectorAll('#thumbs .thumb').length`),
    };
  };

  console.log('=== 1. 正常图片（带 MIME）===');
  let r = await importFiles(`[window.__mk('cover.png', 'image/png')]`);
  check('导入成功', r.n === 1, `images=${r.n}`);
  check('缩略图已渲染', r.thumb === 1, `thumbs=${r.thumb}`);
  check('提示「已载入 1 张图片」', /已载入 1 张图片/.test(r.toast), r.toast);

  console.log('\n=== 2. MIME 为空（旧版会静默丢弃）===');
  r = await importFiles(`[window.__mk('photo.jpg', '')]`);
  check('空 MIME 的 jpg 能导入', r.n === 2, `images=${r.n}（旧版会停在 1）`);
  check('缩略图 +1', r.thumb === 2, `thumbs=${r.thumb}`);

  console.log('\n=== 3. MIME 为空且不是图片 ===');
  const before3 = r.n;
  r = await importFiles(`[window.__mk('说明书.pdf', '')]`);
  check('未污染图片列表', r.n === before3, `images=${r.n}`);
  check('给出「不是图片」提示', /不是图片/.test(r.toast), r.toast);

  console.log('\n=== 4. 图片数据损坏 ===');
  const before4 = r.n;
  r = await importFiles(`[window.__mk('broken.png', 'image/png', true)]`);
  check('未加入损坏图片', r.n === before4, `images=${r.n}`);
  check('提示无法解码（不再静默）', /无法解码/.test(r.toast), r.toast);

  console.log('\n=== 5. 一次选多张（MIME 全为空）===');
  const before5 = r.n;
  r = await importFiles(`[window.__mk('a.jpg', ''), window.__mk('b.png', '')]`);
  check('两张都进来了', r.n === before5 + 2, `images=${r.n}`);

  console.log('\n=== 6. 画布能画出导入的图 ===');
  const drawn = await evaluate(`(() => {
    const r = renderToBuffer(state.preset);
    const d = r.canvas.getContext('2d').getImageData(0, 0, r.w, r.h).data;
    const set = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) set.add(d[i] + ',' + d[i+1] + ',' + d[i+2]);
    return set.size;
  })()`);
  check('成品出现多种颜色（图片已参与绘制）', drawn > 3, `色值种类=${drawn}`);

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  dbg.detach(); win.destroy();
  app.exit(fail ? 1 : 0);
})().catch(e => { console.error('✗', e && e.stack || e); app.exit(1); });
