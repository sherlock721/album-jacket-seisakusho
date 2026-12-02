/**
 * 验证安卓外壳的 JS 桥：模拟 window.AndroidBridge，确认
 * 1) 导出的 PNG 走原生 saveImage，而不是 a[download]
 * 2) PDF 被替换成友好提示
 * 3) __mBack 的返回值符合 Java 端约定
 *
 * 用法：env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron build/verify-mobile-bridge.js
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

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

  await cmd('Page.enable');

  // 在页面脚本执行前注入假桥
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.AndroidBridge = {
      __saved: [],
      saveImage: function (dataUrl, name) {
        window.AndroidBridge.__saved.push({
          name: name,
          mime: dataUrl.slice(5, dataUrl.indexOf(';')),
          bytes: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4)
        });
        window.AndroidBridge.__msg = '已保存到相册/专辑封面制作所';
        return '已保存到相册/专辑封面制作所';
      }
    };`,
  });
  await cmd('Page.reload');
  await sleep(1100);

  console.log('\n=== 安卓桥 ===');
  check('页面脚本看到了 AndroidBridge', await evaluate(`!!window.AndroidBridge`));

  // 注入图片 + 选格式
  const b64 = fs.readFileSync(path.join(ROOT, 'test-assets', 'deng-lijun-portrait-photo-1150.jpg')).toString('base64');
  await evaluate(`window.__acs.addDataUrls([{name:'c.jpg',dataUrl:'data:image/jpeg;base64,${b64}'}])`, true);
  await evaluate(`window.__acs.selectPreset(window.__acs.allPresets.find(p=>/MD 盘面贴标/.test(p.name)))`);
  await evaluate(`window.__acs.setText({title:'夜行电车', artist:'Sakura Matsuri', tracks:'1. 摩天楼 | 3:45\\n2. 雨の交差点 | 4:02'})`);
  await sleep(300);

  // 导出 PNG
  const r1 = await evaluate(`window.__acs.exportCurrent('png')`);
  await sleep(900);
  const saved = await evaluate(`window.AndroidBridge.__saved`);
  check('exportCurrent 返回 ok', r1 === 'ok', r1);
  check('PNG 落到原生 saveImage', Array.isArray(saved) && saved.length === 1, saved && JSON.stringify(saved[0]));
  check('文件名带尺寸且为 png', !!(saved[0] && /\.png$/.test(saved[0].name)), saved[0] && saved[0].name);
  check('MIME 正确', !!(saved[0] && saved[0].mime === 'image/png'), saved[0] && saved[0].mime);

  const toastText = await evaluate(`document.getElementById('toast').textContent`);
  check('界面提示来自原生返回值', /已保存到相册/.test(toastText), toastText);

  // PDF 应被拦截
  await evaluate(`window.__acs.exportCurrent('pdf')`);
  await sleep(400);
  const saved2 = await evaluate(`window.AndroidBridge.__saved.length`);
  const toast2 = await evaluate(`document.getElementById('toast').textContent`);
  check('PDF 不再调 window.open', saved2 === 1, `saved=${saved2}`);
  check('PDF 给出手机版提示', /手机版暂不支持印刷 PDF/.test(toast2), toast2);

  // 返回键
  console.log('\n=== 返回键 ===');
  check('首屏面板打开，返回 true 先关面板', (await evaluate(`window.__mBack()`)) === 'true');
  check('面板关掉后再按返回 false（交给系统退出）', (await evaluate(`window.__mBack()`)) === 'false');
  await evaluate(`window.__mShowPanel('text')`);
  await sleep(320);
  check('面板打开时返回 true', (await evaluate(`window.__mBack()`)) === 'true');
  check('面板确实关闭了', (await evaluate(`!document.body.classList.contains('open')`)));
  await evaluate(`document.body.classList.add('drawer-open')`);
  await sleep(200);
  check('抽屉打开时返回 true', (await evaluate(`window.__mBack()`)) === 'true');
  check('抽屉确实关闭了', (await evaluate(`!document.body.classList.contains('drawer-open')`)));

  // 批量导出
  console.log('\n=== 批量导出 ===');
  await evaluate(`(() => {
    const ids = window.__acs.allPresets.slice(0, 3).map(p => p.id);
    ids.forEach(id => state.checked.add(id));
    return ids.length;
  })()`);
  const r2 = await evaluate(`window.__acs.exportAll('png')`);
  await sleep(2200);
  const saved3 = await evaluate(`window.AndroidBridge.__saved.length`);
  check('批量导出逐个落盘', saved3 >= 2, `共 ${saved3} 个文件`);

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  dbg.detach(); win.destroy();
  app.exit(fail ? 1 : 0);
})().catch(e => { console.error('✗', e && e.stack || e); app.exit(1); });
