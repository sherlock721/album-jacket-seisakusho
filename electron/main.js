'use strict';
/**
 * 专辑封面制作所 — Electron 主进程
 * 原生菜单 / 原生打开对话框 / 原生另存 PDF
 */
const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const TEST_MODE = process.argv.includes('--wk-acceptance') || process.env.WK_ACCEPTANCE === '1';
const SRC = path.join(__dirname, '..', 'src', 'index.html');

let win = null;
let presets = [];      // {id,name,group}
let status = { presetId: null, checked: [], fmt: 'png', guides: true, fill: 'cover', textOn: true, images: 0 };
let statusSig = '';
let ready = false;
const downloads = [];  // 验收模式下产生的下载落盘路径

/* ---- 用户偏好：导出目录（持久化到 userData/acs-config.json） ---- */
let cfg = { exportDir: null, exportMode: 'dir' };  // exportMode: 'dir' 直接写入目录 / 'ask' 每次询问
function cfgPath() { return path.join(app.getPath('userData'), 'acs-config.json'); }
function loadCfg() {
  try { Object.assign(cfg, JSON.parse(fs.readFileSync(cfgPath(), 'utf8'))); } catch (e) {}
  if (cfg.exportDir && !fs.existsSync(cfg.exportDir)) cfg.exportDir = null;
}
function saveCfg() {
  try { fs.writeFileSync(cfgPath(), JSON.stringify(cfg, null, 2), 'utf8'); } catch (e) {}
}
function uniquePath(dir, name) {
  const ext = path.extname(name), base = path.basename(name, ext);
  let p = path.join(dir, name), i = 2;
  while (fs.existsSync(p) && i < 1000) { p = path.join(dir, `${base}_${i}${ext}`); i++; }
  return p;
}
function writeToDir(dir, name, buf) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
  const target = uniquePath(dir, name);
  fs.writeFileSync(target, buf);
  return target;
}

/* ------------------------------------------------------------------ */
function createWindow() {
  win = new BrowserWindow({
    width: 1460, height: 940, minWidth: 1120, minHeight: 700,
    title: '专辑封面制作所',
    backgroundColor: '#eef1f5',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // 渲染进程拿不到主进程的命令行参数，测试标志要显式传进去
      additionalArguments: TEST_MODE ? ['--wk-acceptance'] : []
    }
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(SRC);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', e => e.preventDefault());

  // 下载走原生"另存为"对话框
  win.webContents.session.on('will-download', (event, item) => {
    if (TEST_MODE) {
      // 验收模式：直接落到临时目录，不弹对话框
      const p = path.join(app.getPath('temp'), 'acs-dl-' + Date.now() + '-' + item.getFilename());
      item.setSavePath(p);
      item.on('updated', (ev, state) => { if (state === 'completed') downloads.push(p); });
      return;
    }
    event.preventDefault();
    const suggested = item.getFilename();
    dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), suggested) })
      .then(res => {
        if (res.canceled || !res.filePath) return;
        item.setSavePath(res.filePath);
        item.on('updated', (ev, state) => {
          if (state === 'completed') { /* 落盘完成 */ }
        });
      })
      .catch(() => {});
  });
}

/* ------------------------------------------------------------------ */
function send(action, payload) {
  if (win && !win.isDestroyed()) win.webContents.send('acs:menu', { action, payload });
}

/* 内置使用说明：写到临时目录再用系统浏览器打开（asar 内文件无法直接打开） */
function openHelp() {
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>专辑封面制作所 · 使用说明</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{margin:0;padding:38px 34px 60px;background:#eef1f5;color:#24303f;
       font:15px/1.75 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;}
  .wrap{max-width:760px;margin:0 auto;}
  h1{font-size:23px;margin:0 0 4px;}
  .sub{color:#93a1b0;font-size:12px;letter-spacing:1.4px;margin-bottom:26px;}
  h2{font-size:15px;margin:28px 0 8px;padding-left:9px;border-left:3px solid #e2543f;}
  p,li{color:#3d4c5c;}
  ul{padding-left:20px;margin:6px 0;}
  li{margin:4px 0;}
  code{background:#fff;border:1px solid #e2e8ef;border-radius:4px;padding:1px 5px;font-size:13px;}
  .card{background:#fff;border:1px solid #e2e8ef;border-radius:10px;padding:16px 20px;margin:12px 0;}
  .k{display:inline-block;min-width:52px;color:#c23f2c;font-weight:600;}
</style></head><body><div class="wrap">
<h1>专辑封面制作所</h1>
<div class="sub">ALBUM JACKET SEISAKUSHO · 本地离线</div>

<div class="card">
  <b>三步出图</b>
  <ul>
    <li>左侧选格式预设（CD / MD / 黑胶 / 卡带 / 流媒体 / 海报），可勾选多个做批量导出</li>
    <li>右侧上传图片，拖动调整位置、滚轮缩放，需要时加标题 / 曲目 / 版权文字</li>
    <li>选好导出位置后点「导出当前」或「导出全部勾选」</li>
  </ul>
</div>

<h2>导出位置</h2>
<p>在右侧「输出 → 导出位置」里点「选择…」指定一个文件夹。指定后所有导出（单张、批量、拼版）都直接写进该目录，不再逐张弹「另存为」；同名文件自动加 <code>_2</code> 序号，不会覆盖。</p>
<p>点「×」可改回每次询问保存位置。菜单 <span class="k">文件</span> 里也有同样的入口。</p>

<h2>打印排版（复制拼版）</h2>
<p>右侧最下方「打印排版」把当前封面按<strong>实际物理尺寸</strong>在纸张上重复排列，直接拿去打印后裁剪。</p>
<ul>
  <li><b>纸张</b>：A3 / A4 / A5 / A6 / B5 / Letter，或自定义宽高（mm）</li>
  <li><b>方向</b>：自动会挑能排下更多个的那一面；也可强制纵向 / 横向</li>
  <li><b>页边距</b>：距纸边留白；<b>间距</b>：封面之间的空隙，兼作裁切余量，建议 ≥ 5mm</li>
  <li><b>复制份数</b>：排满整张，或指定份数（超出自动分页）</li>
  <li><b>封面缩放</b>：100% 即原尺寸；调小可以在同一张纸上多排几个</li>
  <li><b>输出精度</b>：300 DPI 用于印刷，150 DPI 出图更快、文件更小</li>
  <li><b>裁切线</b>：每个封面四角外侧的黑色角标，方便对位裁切</li>
</ul>
<p>面板里的预览会实时显示排布，红色虚线标出裁切位置（仅预览显示，导出图上是黑色角标）。摘要会算出「每张几列几行、共几个、共几页」。</p>
<p>点「导出拼版」得到 PNG，「拼版 PDF」得到可直接打印的多页 PDF（页面尺寸就是所选纸张）。</p>

<h2>印刷 PDF 与出血</h2>
<p>「导出格式」选「印刷 PDF」输出单张封面 PDF，页面尺寸 = 封面尺寸。勾选「增加 3mm 出血」会在页面外扩 3mm，供印厂裁切。</p>

<h2>快捷键</h2>
<ul>
  <li><code>⌘O</code> 打开图片 · <code>⌘E</code> 导出当前 · <code>⌘⇧E</code> 批量导出</li>
  <li><code>⌘⇧P</code> 另存为印刷 PDF · <code>⌘⇧T</code> 打印排版拼版</li>
  <li><code>⌘⇧D</code> 选择导出文件夹 · <code>⌘G</code> 显示裁切线与安全区</li>
</ul>

<p style="color:#93a1b0;font-size:12px;margin-top:30px">所有处理都在本机完成，图片不会上传。</p>
</div></body></html>`;
  const p = path.join(app.getPath('temp'), 'acs-help.html');
  try { fs.writeFileSync(p, html, 'utf8'); shell.openPath(p); } catch (e) {}
}

function buildMenu() {
  const groups = new Map();
  for (const p of presets) {
    if (!groups.has(p.group)) groups.set(p.group, []);
    groups.get(p.group).push(p);
  }
  const presetMenu = [];
  for (const [g, items] of groups) {
    presetMenu.push({
      label: g,
      submenu: items.map(p => ({
        label: p.name,
        type: 'radio',
        checked: status.presetId === p.id,
        click: () => send('set-preset', p.id)
      }))
    });
  }

  const template = [
    ...(process.platform === 'darwin' ? [{
      label: app.name,
      submenu: [
        { role: 'about', label: '关于 专辑封面制作所' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出' }
      ]
    }] : []),
    {
      label: '文件',
      submenu: [
        { label: '打开图片…', accelerator: 'CmdOrCtrl+O', click: () => send('open-images') },
        { type: 'separator' },
        { label: '导出当前封面', accelerator: 'CmdOrCtrl+E', click: () => send('export-current') },
        { label: '批量导出（全部勾选格式）', accelerator: 'CmdOrCtrl+Shift+E', click: () => send('export-all') },
        { label: '另存为印刷 PDF…', accelerator: 'CmdOrCtrl+Shift+P', click: () => send('print-pdf') },
        { type: 'separator' },
        { label: '打印排版：按纸张拼版…', accelerator: 'CmdOrCtrl+Shift+T', click: () => send('export-sheet') },
        { type: 'separator' },
        { label: cfg.exportDir ? `导出位置：${path.basename(cfg.exportDir)}（点击更改）` : '选择导出文件夹…',
          accelerator: 'CmdOrCtrl+Shift+D', click: () => send('choose-export-dir') },
        { label: '改回每次询问保存位置', enabled: !!cfg.exportDir, click: () => send('clear-export-dir') },
        { type: 'separator' },
        process.platform === 'darwin' ? { role: 'close', label: '关闭窗口' } : { role: 'quit', label: '退出' }
      ]
    },
    { label: '格式', submenu: presetMenu },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' }, { role: 'redo', label: '重做' }, { type: 'separator' },
        { role: 'cut', label: '剪切' }, { role: 'copy', label: '复制' }, { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '显示裁切线与安全区', accelerator: 'CmdOrCtrl+G', type: 'checkbox', checked: status.guides,
          click: item => send('toggle-guides', item.checked) },
        { label: '文字叠加', type: 'checkbox', checked: status.textOn, click: item => send('toggle-text', item.checked) },
        { type: 'separator' },
        { label: '填满裁切', type: 'radio', checked: status.fill === 'cover', click: () => send('set-fill', 'cover') },
        { label: '完整显示', type: 'radio', checked: status.fill === 'contain', click: () => send('set-fill', 'contain') },
        { type: 'separator' },
        { role: 'reload', label: '重新载入' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { role: 'togglefullscreen', label: '全屏' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '使用说明', click: () => openHelp() },
        { label: '关于本工具', click: () => {
          dialog.showMessageBox(win, {
            type: 'info', title: '专辑封面制作所',
            message: '专辑封面制作所 v1.2',
            detail: 'ALBUM JACKET SEISAKUSHO\n\n本地离线的专辑封面制作工具。内置 CD / MD / 黑胶 / 卡带 / 流媒体等格式预设，支持自定义尺寸、文字叠加与印刷级 PDF 输出。\n\nv1.2：文字块可在画面上直接拖动（右上角切「拖文字」或按住 Shift），并可用横向/纵向微调滑块精确挪位；贴标类版式的「顶部 / 居中 / 底部」现在真正生效。\n\nv1.1：可选择导出文件夹（批量导出不再逐张弹框）、按 A3/A4/A5/A6/B5/Letter 等纸张复制拼版，输出带裁切线的打印 PDF。\n\n所有处理都在本机完成，图片不会上传。'
          });
        } }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---- 渲染进程状态轮询：只在相关状态变化时重建菜单 ---- */
async function pollStatus() {
  if (!win || win.isDestroyed() || !ready) return;
  let s;
  try { s = await win.webContents.executeJavaScript('window.__acs ? window.__acs.status() : null'); }
  catch (e) { return; }
  if (!s) return;
  const sig = [s.presetId, s.checked.join(','), s.fmt, s.guides, s.fill, s.textOn].join('|');
  if (sig !== statusSig) {
    statusSig = sig;
    status = s;
    buildMenu();
  }
}

/* ------------------------------------------------------------------ */
ipcMain.handle('acs:openImages', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择图片',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }]
  });
  if (r.canceled || !r.filePaths.length) return [];
  const out = [];
  for (const p of r.filePaths) {
    try {
      const ext = path.extname(p).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp'
        : ext === '.gif' ? 'image/gif' : ext === '.bmp' ? 'image/bmp' : 'image/jpeg';
      const buf = fs.readFileSync(p);
      out.push({ name: path.basename(p), dataUrl: `data:${mime};base64,${buf.toString('base64')}` });
    } catch (e) { /* 跳过读不了的 */ }
  }
  return out;
});

ipcMain.handle('acs:printPDF', async (_e, payload) => {
  if (!payload) return { ok: false, reason: 'no-data' };

  // 单页：dataUrl + mmW/mmH；多页（拼版）：sheets[] + paperW/paperH
  let pages;
  if (Array.isArray(payload.sheets) && payload.sheets.length) {
    pages = payload.sheets.filter(s => s && s.dataUrl);
  } else if (payload.dataUrl) {
    pages = [{ dataUrl: payload.dataUrl, mmW: payload.mmW || 141.1, mmH: payload.mmH || 120.9 }];
  }
  if (!pages || !pages.length) return { ok: false, reason: 'no-data' };

  const pageW = payload.paperW || pages[0].mmW || 210;
  const pageH = payload.paperH || pages[0].mmH || 297;

  // 目标路径：指定目录 → 直接写；否则弹「另存为」
  let outPath = null;
  const dir = payload.dir || (cfg.exportMode === 'dir' ? cfg.exportDir : null);
  if (dir) {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    outPath = uniquePath(dir, (payload.name || 'cover') + '.pdf');
  } else if (TEST_MODE) {
    outPath = path.join(app.getPath('temp'), 'acs-pdf-' + Date.now() + '-' + (payload.name || 'cover') + '.pdf');
  } else {
    const r = await dialog.showSaveDialog(win, {
      title: '另存为印刷 PDF',
      defaultPath: path.join(app.getPath('downloads'), (payload.name || 'cover') + '.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, reason: 'canceled' };
    outPath = r.filePath;
  }

  const body = pages.map(pg => `
    <div class="pg"><img src="${pg.dataUrl}" style="width:${pg.mmW}mm;height:${pg.mmH}mm"></div>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page { size: ${pageW}mm ${pageH}mm; margin: 0; }
    html,body { margin:0; padding:0; }
    .pg { width:${pageW}mm; height:${pageH}mm; overflow:hidden; page-break-after:always; }
    .pg:last-child { page-break-after:auto; }
    .pg img { display:block; }
  </style></head><body>${body}</body></html>`;

  const tmp = await new Promise((resolve) => {
    const p = path.join(app.getPath('temp'), `acs-print-${Date.now()}.html`);
    fs.writeFileSync(p, html, 'utf8'); resolve(p);
  });
  const pw = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  try {
    await pw.loadFile(tmp);
    await new Promise(r => setTimeout(r, 350));
    const buf = await pw.webContents.printToPDF({
      printBackground: true,
      pageSize: { width: Math.round(pageW * 1000), height: Math.round(pageH * 1000) },
      margins: { marginType: 'none' },
      preferCSSPageSize: true
    });
    fs.writeFileSync(outPath, buf);
    if (TEST_MODE) downloads.push(outPath);
    return { ok: true, path: outPath, dir: dir || null, pages: pages.length };
  } catch (e) {
    return { ok: false, reason: String(e && e.message || e) };
  } finally {
    pw.destroy();
    try { fs.unlinkSync(tmp); } catch (e) {}
  }
});

/* ---- 导出目录 ---- */
ipcMain.handle('acs:chooseExportDir', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择导出文件夹',
    defaultPath: cfg.exportDir || app.getPath('downloads'),
    properties: ['openDirectory', 'createDirectory'],
    buttonLabel: '用这个文件夹'
  });
  if (r.canceled || !r.filePaths.length) return { ok: false, reason: 'canceled' };
  cfg.exportDir = r.filePaths[0];
  cfg.exportMode = 'dir';
  saveCfg();
  buildMenu();
  return { ok: true, dir: cfg.exportDir };
});
ipcMain.handle('acs:clearExportDir', () => {
  cfg.exportDir = null;
  cfg.exportMode = 'ask';
  saveCfg();
  buildMenu();
  return { ok: true, dir: null };
});
ipcMain.handle('acs:getConfig', () => ({ dir: cfg.exportDir, mode: cfg.exportMode }));
ipcMain.handle('acs:revealDir', (_e, p) => { if (p) shell.openPath(p); return true; });

ipcMain.handle('acs:showInFolder', (_e, p) => { if (p) shell.showItemInFolder(p); return true; });

/* 渲染进程把成品交给主进程落盘：原生另存为对话框 */
ipcMain.handle('acs:saveFile', async (_e, payload) => {
  if (!payload || !payload.dataUrl) return { ok: false, reason: 'no-data' };
  const name = payload.name || 'cover.png';
  let buf;
  try { buf = Buffer.from(payload.dataUrl.split(',')[1], 'base64'); }
  catch (e) { return { ok: false, reason: 'decode-failed' }; }

  // 已指定导出目录（本次参数优先，其次用户偏好）→ 直接写入，不再弹框
  const dir = payload.dir || (cfg.exportMode === 'dir' ? cfg.exportDir : null);
  if (dir) {
    try {
      const saved = writeToDir(dir, name, buf);
      if (TEST_MODE) downloads.push(saved);
      return { ok: true, path: saved, dir };
    } catch (e) {
      return { ok: false, reason: String(e && e.message || e) };
    }
  }
  if (TEST_MODE) {
    const p = path.join(app.getPath('temp'), 'acs-dl-' + Date.now() + '-' + name);
    fs.writeFileSync(p, buf);
    downloads.push(p);
    return { ok: true, path: p };
  }
  const r = await dialog.showSaveDialog(win, {
    title: '保存封面',
    defaultPath: path.join(app.getPath('downloads'), name),
    filters: [{ name: name.endsWith('.jpg') ? 'JPEG' : 'PNG', extensions: [name.endsWith('.jpg') ? 'jpg' : 'png'] }]
  });
  if (r.canceled || !r.filePath) return { ok: false, reason: 'canceled' };
  fs.writeFileSync(r.filePath, buf);
  return { ok: true, path: r.filePath };
});

/* ---- 验收钩子：始终注册，非测试模式返回 disabled ---- */
ipcMain.handle('wk:test:menu', async (_e, pathArr) => {
  if (!TEST_MODE) return { disabled: true };
  const menu = Menu.getApplicationMenu();
  if (!menu) return { ok: false, err: 'no menu' };
  let items = menu.items, found = null;
  for (const label of pathArr) {
    found = items.filter(i => i.label === label)[0];
    if (!found) return { ok: false, err: '找不到菜单项：' + label };
    items = found.submenu ? found.submenu.items : [];
  }
  found.click(found, win, {});
  return { ok: true, label: found.label };
});
ipcMain.handle('wk:test:status', async () => {
  if (!TEST_MODE) return { disabled: true };
  return await win.webContents.executeJavaScript('window.__acs.status()');
});
ipcMain.handle('wk:test:presets', async () => {
  if (!TEST_MODE) return { disabled: true };
  return await win.webContents.executeJavaScript('window.__acs.presetList()');
});
ipcMain.handle('wk:test:eval', async (_e, expr) => {
  if (!TEST_MODE) return { disabled: true };
  return await win.webContents.executeJavaScript(expr);
});
ipcMain.handle('wk:test:downloads', async () => {
  if (!TEST_MODE) return { disabled: true };
  return downloads.slice();
});

/* ------------------------------------------------------------------ */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  app.whenReady().then(async () => {
    loadCfg();
    createWindow();
    win.webContents.on('did-finish-load', async () => {
      ready = true;
      try {
        presets = await win.webContents.executeJavaScript('window.__acs.presetList()');
      } catch (e) { presets = []; }
      buildMenu();
      setInterval(pollStatus, 300);
    });
    if (TEST_MODE) {
      win.webContents.once('did-finish-load', () => {
        console.log('ACS_ACCEPTANCE_READY');
      });
    }
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
}

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
