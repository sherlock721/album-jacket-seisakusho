// Electron 客户端真机验收：真窗口 + 真菜单点击
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = '/Users/guochuan/WorkBuddy/2026-10-19-17-15-10/album-cover-studio';
const ELECTRON_BIN = path.join(ROOT, 'node_modules', '.bin', 'electron');
const PORT = 9345;
// 独立 profile，目录唯一且不预删（安全策略不允许批量删除）
const USERDATA = `/tmp/acs-electron-userdata-${Date.now()}`;
const SHOT_DIR = '/tmp/acs-shots';

const sleep = ms => new Promise(r => setTimeout(r, ms));

// 日志同时写 stdout 与文件（环境的 stdout 可能被吞）
const LOG_FILE = '/tmp/acs-verify.log';
function log(line) {
  const s = typeof line === 'string' ? line : JSON.stringify(line);
  try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {}
  console.log(s);
}

async function main() {
  try { fs.writeFileSync(LOG_FILE, ''); } catch (e) {}
  log('--- 启动 ' + new Date().toISOString() + ' ---');
  fs.mkdirSync(SHOT_DIR, { recursive: true });

  if (!fs.existsSync(ELECTRON_BIN)) throw new Error('electron 未安装，请先 npm install');

  // 宿主环境设了 ELECTRON_RUN_AS_NODE=1，会让 electron 二进制退化成普通 node
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;

  const app = spawn(ELECTRON_BIN, [
    '.', '--wk-acceptance', `--remote-debugging-port=${PORT}`, `--user-data-dir=${USERDATA}`,
    // 容器/受限环境下 Electron 沙箱与 GPU 进程无法初始化，本地桌面运行不需要这两项
    '--no-sandbox', '--disable-gpu', '--disable-software-rasterizer'
  ], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });

  log('已 spawn electron, pid=' + app.pid);
  let appOut = '';
  app.stdout.on('data', d => { appOut += d.toString(); });
  app.stderr.on('data', d => { appOut += d.toString(); });
  app.on('exit', (code, sig) => { log('electron 退出 code=' + code + ' sig=' + sig + ' out=' + appOut.slice(-1200)); });

  // 等渲染进程 target
  let target = null;
  for (let i = 0; i < 60; i++) {
    await sleep(400);
    if (i % 10 === 0) log('等待渲染进程 … ' + (i * 400) + 'ms');
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find(t => t.type === 'page' && /src\/index\.html/.test(t.url)) ||
               list.find(t => t.type === 'page');
      if (target) { log('拿到 target: ' + target.url); break; }
    } catch (e) { if (i % 10 === 0) log('CDP 连接失败: ' + e.message); }
  }
  if (!target) { app.kill(); log('FATAL: 渲染进程未就绪\n' + appOut.slice(-1500)); process.exit(2); }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let msgId = 0;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];

  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleErrors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await sleep(1500);

  const results = [];
  const check = (name, pass, detail = '') => {
    results.push({ name, pass });
    log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  };

  // 1. 渲染进程就绪
  const boot = await evaluate(`({
    hasAcs: typeof window.__acs === 'object',
    hasDesktop: typeof window.desktop === 'object' && window.desktop.isDesktop === true,
    hasTest: typeof window.testAPI === 'object'
  })`);
  check('页面控制面就绪', boot.hasAcs === true);
  check('preload 桥接生效', boot.hasDesktop === true);
  check('验收钩子已注入', boot.hasTest === true);

  // 2. 预设清单
  const pl = await evaluate(`window.__acs.presetList()`);
  check('预设清单完整', pl.length >= 18, `${pl.length} 个`);

  // 3. 真菜单：格式 → MD → MD 盘面贴标（格式菜单是两级：分组 → 预设）
  const menu1 = await evaluate(`(async () => {
    const r = await window.testAPI.clickMenu(['格式', 'MD · MiniDisc（Discman）', 'MD 盘面贴标（标准 35.7×52.8）']);
    await new Promise(x => setTimeout(x, 700));
    const s = await window.testAPI.status();
    return { r, s };
  })()`);
  check('原生菜单切换格式', menu1.r && menu1.r.ok && menu1.s.presetId === 'md-label',
        `presetId=${menu1.s.presetId}`);

  // 4. 真菜单：视图 → 显示裁切线与安全区（切换）
  const menu2 = await evaluate(`(async () => {
    const before = (await window.testAPI.status()).guides;
    const r = await window.testAPI.clickMenu(['视图', '显示裁切线与安全区']);
    await new Promise(x => setTimeout(x, 500));
    const after = (await window.testAPI.status()).guides;
    return { before, after, r };
  })()`);
  check('原生菜单切换辅助线', menu2.before !== menu2.after, `${menu2.before} → ${menu2.after}`);

  // 5. 真菜单：视图 → 完整显示（radio）
  const menu3 = await evaluate(`(async () => {
    const r = await window.testAPI.clickMenu(['视图', '完整显示']);
    await new Promise(x => setTimeout(x, 400));
    const s = await window.testAPI.status();
    return { r, fill: s.fill };
  })()`);
  check('原生菜单切换填充模式', menu3.fill === 'contain', `fill=${menu3.fill}`);

  // 6. 注入图片
  const injected = await evaluate(`(async () => {
    const cv = document.createElement('canvas');
    cv.width = 1000; cv.height = 1000;
    const c = cv.getContext('2d');
    c.fillStyle = '#e2543f'; c.fillRect(0,0,1000,1000);
    c.fillStyle = '#fff'; c.font='bold 200px sans-serif'; c.fillText('ACS',250,560);
    const blob = await new Promise(r => cv.toBlob(r,'image/png'));
    const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload=()=>r(fr.result); fr.readAsDataURL(blob); });
    const n = await window.__acs.addDataUrls([{name:'t.png', dataUrl}]);
    return { n, images: (await window.testAPI.status()).images };
  })()`);
  check('图片注入', injected.n === 1 && injected.images === 1, `images=${injected.images}`);

  // 7. 真菜单：文件 → 导出当前封面（应触发下载落盘）
  const dl = await evaluate(`(async () => {
    const before = (await window.testAPI.downloads()).length;
    const r = await window.testAPI.clickMenu(['文件', '导出当前封面']);
    await new Promise(x => setTimeout(x, 5000));
    const after = await window.testAPI.downloads();
    return { before, after, r, last: after[after.length-1] || null };
  })()`);
  const dlOk = dl.after.length > dl.before && dl.last && fs.existsSync(dl.last) && fs.statSync(dl.last).size > 3000;
  check('原生菜单导出封面', dlOk, dl.last ? `${path.basename(dl.last)} ${fs.statSync(dl.last).size}B` : `downloads=${JSON.stringify(dl.after)}`);

  // 8. 批量导出
  const batch = await evaluate(`(async () => {
    const before = (await window.testAPI.downloads()).length;
    await window.testAPI.evalIn(\`window.__acs.state.checked.add('cd-front'); window.__acs.state.checked.add('cd-dig'); window.__acs.state.checked.add('lp-12');\`);
    const r = await window.testAPI.clickMenu(['文件', '批量导出（全部勾选格式）']);
    await new Promise(x => setTimeout(x, 9000));
    const after = await window.testAPI.downloads();
    return { before, after: after.length, r, files: after.slice() };
  })()`);
  check('批量导出多格式', batch.after >= batch.before + 3,
        `新增 ${batch.after - batch.before} 个: ${batch.files.slice(-3).map(f => path.basename(f)).join(', ')}`);

  // 9. 菜单结构完整性
  const menuTree = await evaluate(`(async () => {
    const p = await window.testAPI.presets();
    return p.map(x => x.group);
  })()`);
  const groups = [...new Set(menuTree)];
  check('菜单分组齐全', groups.includes('CD') && groups.some(g => g.startsWith('MD')), groups.join(','));

  // 10. 截图
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, 'electron-app.png'), Buffer.from(shot.data, 'base64'));
  check('客户端截图', fs.statSync(path.join(SHOT_DIR, 'electron-app.png')).size > 20000);

  // 11. 错误
  check('无 JS 运行时错误', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300));
  check('无 console.error', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300));

  const pass = results.filter(r => r.pass).length;
  log(`\n=== Electron 客户端 ${pass}/${results.length} 项通过 ===`);

  ws.close();
  app.kill('SIGTERM');
  await sleep(600);
  try { app.kill('SIGKILL'); } catch (e) {}
  process.exit(pass === results.length ? 0 : 1);
}

main().catch(e => { log('FATAL: ' + e.message); process.exit(2); });
