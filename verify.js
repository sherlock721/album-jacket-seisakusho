// MD-F250 Album Cover Studio — 真机验收（Node 22 原生 WebSocket 驱动 CDP）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP = 'file:///Users/guochuan/WorkBuddy/2026-10-19-17-15-10/album-cover-studio/index.html';
const PORT = 9333;
const PROFILE = '/tmp/cdp-acs-profile';
const SHOT_DIR = '/tmp/acs-shots';

const sleep = ms => new Promise(r => setTimeout(r, ms));

function cleanupProfile() {
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  cleanupProfile();

  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--window-size=1600,1000', 'about:blank'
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
  if (!target) { chrome.kill(); throw new Error('Chrome 未就绪'); }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let msgId = 0;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];

  // 连接超时要显式报错：否则 promise 永不 settle，事件循环空转后 node 静默退出，看不到任何结果
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('WebSocket 连接 CDP 超时')), 8000);
    ws.onopen = () => { clearTimeout(t); res(); };
    ws.onerror = () => { clearTimeout(t); rej(new Error('WebSocket 连接 CDP 失败')); };
  });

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
  await send('Log.enable');

  const results = [];
  const check = (name, pass, detail = '') => {
    results.push({ name, pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  };

  // 加载页面
  await send('Page.navigate', { url: APP });
  await sleep(2500);

  // --- 1. 基础加载 ---
  const title = await evaluate('document.title');
  check('页面加载', title.includes('专辑封面'), title);

  const presetCount = await evaluate("document.querySelectorAll('#presetList .preset').length");
  check('预设库渲染', presetCount >= 18, `${presetCount} 个预设`);

  const groups = await evaluate("[...new Set([...document.querySelectorAll('.group-title')].map(e=>e.textContent))].join(',')");
  check('分组包含 CD/MD', groups.includes('CD') && groups.includes('MD'), groups);

  // --- 2. 切换到 MD 盘面贴标（MiniDisc 标准 35.7×52.8mm）---
  const mdInfo = await evaluate(`(() => {
    const s = window.__studio;
    const p = s.allPresets.find(x => x.id === 'md-label');
    s.state.preset = p;
    s.render();
    const c = document.querySelector('#canvas');
    return { w: c.width, h: c.height, name: document.querySelector('#currentName').textContent };
  })()`);
  // 35.7mm / 25.4 * 300 = 421.6 → 422 ; 52.8mm → 623.6 → 624
  check('MD 盘面贴标 35.7×52.8mm@300dpi', mdInfo.w === 422 && mdInfo.h === 624, `${mdInfo.w}×${mdInfo.h}`);

  const mdPresets = await evaluate(`(() => {
    const s = window.__studio;
    return s.allPresets.filter(p => p.id.startsWith('md-')).map(p => p.id);
  })()`);
  check('MD 组含盘面/碟面/盒封面/盒背/侧脊', ['md-label','md-disc','md-case-front','md-case-back','md-spine'].every(id => mdPresets.includes(id)), mdPresets.join(','));

  // --- 3. 注入测试图片（走真实 addFiles 流程）---
  const injected = await evaluate(`(async () => {
    const cv = document.createElement('canvas');
    cv.width = 1200; cv.height = 800;
    const c = cv.getContext('2d');
    const g = c.createLinearGradient(0,0,1200,800);
    g.addColorStop(0,'#e2543f'); g.addColorStop(1,'#2d6cdf');
    c.fillStyle = g; c.fillRect(0,0,1200,800);
    c.fillStyle = '#fff'; c.font='bold 120px sans-serif'; c.fillText('TEST', 380, 460);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const file = new File([blob], 'test-cover.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const input = document.querySelector('#fileInput');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 900));
    return { imgs: window.__studio.state.images.length, thumbs: document.querySelectorAll('.thumb').length };
  })()`);
  check('图片载入', injected.imgs === 1 && injected.thumbs === 1, `images=${injected.imgs} thumbs=${injected.thumbs}`);

  // --- 4. 画布确实绘制了内容 ---
  const painted = await evaluate(`(() => {
    const c = document.querySelector('#canvas');
    const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let nonWhite = 0;
    for (let i=0;i<d.length;i+=4*97) { if (d[i]<240||d[i+1]<240||d[i+2]<240) nonWhite++; }
    return { nonWhite, total: Math.floor(d.length/(4*97)) };
  })()`);
  check('画布已绘制图片', painted.nonWhite > painted.total * 0.3, `${painted.nonWhite}/${painted.total} 采样点非白`);

  // --- 5. 切换 CD 展开盒，尺寸正确 + 折线引导 ---
  const wrap = await evaluate(`(() => {
    const s = window.__studio;
    s.state.preset = s.allPresets.find(x=>x.id==='cd-wrap');
    s.render();
    const c = document.querySelector('#canvas');
    return { w:c.width, h:c.height, meta: document.querySelector('#currentMeta').textContent };
  })()`);
  check('CD 展开盒 274.1mm@300dpi = 3239px', Math.abs(wrap.w - 3239) <= 2, `${wrap.w}×${wrap.h}`);

  // --- 6. 文字叠加（封面版式 + 底部位置）---
  const textTest = await evaluate(`(() => {
    const s = window.__studio;
    s.state.preset = s.allPresets.find(x=>x.id==='cd-front');
    s.state.text.layout = 'cover';
    s.state.text.title = '逆运打工人';
    s.state.text.artist = 'Test Artist';
    s.state.text.tracks = '';
    s.state.text.credits = '';
    s.state.text.pos = 'bottom';
    s.render();
    const c = document.querySelector('#canvas');
    const d = c.getContext('2d').getImageData(0, Math.floor(c.height*0.86), c.width, Math.floor(c.height*0.12)).data;
    let bright = 0;
    for (let i=0;i<d.length;i+=4) { if (d[i]>235&&d[i+1]>235&&d[i+2]>235) bright++; }
    return bright;
  })()`);
  check('文字叠加渲染', textTest > 200, `底部区域亮像素 ${textTest}`);

  // --- 6b. 歌曲目录解析与渲染 ---
  const trackParse = await evaluate(`(() => {
    const s = window.__studio;
    const t = s.parseTracks('1. 第一曲 | 3:45\\n第二曲 4:02\\n3. 第三曲');
    return t.map(x => ({ num: x.num, title: x.title, time: x.time }));
  })()`);
  check('曲目解析：编号/曲名/时长',
        trackParse.length === 3 &&
        trackParse[0].num === '1' && trackParse[0].title === '第一曲' && trackParse[0].time === '3:45' &&
        trackParse[1].title === '第二曲' && trackParse[1].time === '4:02' &&
        trackParse[2].num === '3' && trackParse[2].time === '',
        JSON.stringify(trackParse));

  const trackRender = await evaluate(`(() => {
    const s = window.__studio;
    s.state.preset = s.allPresets.find(x=>x.id==='md-case-back');
    s.state.text.layout = 'auto';
    s.state.text.title = '逆运打工人';
    s.state.text.artist = 'Test Artist';
    s.state.text.tracks = '1. 第一曲 | 3:45\\n2. 第二曲 | 4:02\\n3. 第三曲 | 2:18\\n4. 第四曲 | 5:00';
    s.state.text.credits = '© 2026 测试';
    s.render();
    const c = document.querySelector('#canvas');
    const g = c.getContext('2d');
    // 采样整幅，找亮色文字像素（白色文字）
    const d = g.getImageData(0,0,c.width,c.height).data;
    let bright = 0, rows = new Set();
    for (let y=0;y<c.height;y+=2) for (let x=0;x<c.width;x+=2) {
      const i=(y*c.width+x)*4;
      if (d[i]>235&&d[i+1]>235&&d[i+2]>235) { bright++; rows.add(y); }
    }
    return { bright, rowCount: rows.size, layout: s.effectiveLayout() };
  })()`);
  check('背面版式渲染曲目表', trackRender.bright > 300 && trackRender.rowCount > 8,
        `亮像素 ${trackRender.bright}，覆盖 ${trackRender.rowCount} 行，版式=${trackRender.layout}`);

  // --- 6d. 歌单文件导入（m3u / txt）---
  const trackImport = await evaluate(`(async () => {
    const m3u = '#EXTM3U\\n#EXTINF:225,第一曲\\n第一曲.mp3\\n#EXTINF:242,第二曲\\n第二曲.mp3\\n';
    const file = new File([m3u], 'list.m3u', { type: 'audio/x-mpegurl' });
    const dt = new DataTransfer(); dt.items.add(file);
    const inp = document.querySelector('#tracksFile');
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 500));
    return { raw: window.__studio.state.text.tracks, count: window.__studio.status().trackCount };
  })()`);
  check('歌单文件导入', trackImport.count === 2 && /第一曲/.test(trackImport.raw),
        `${trackImport.count} 首 · ${trackImport.raw.replace(/\\n/g, ' / ')}`);

  // --- 6e. 右栏分区折叠 ---
  const foldTest = await evaluate(`(() => {
    const fold = document.querySelector('#secText .fold');
    const before = document.querySelector('#secText').classList.contains('collapsed');
    fold.click();
    const after = document.querySelector('#secText').classList.contains('collapsed');
    const label = fold.textContent;
    fold.click();
    return { before, after, label, back: document.querySelector('#secText').classList.contains('collapsed') };
  })()`);
  check('右栏分区折叠', foldTest.before === false && foldTest.after === true && foldTest.label === '展开' && foldTest.back === false,
        `折叠前=${foldTest.before} 折叠后=${foldTest.after} 按钮文案=${foldTest.label}`);

  // --- 6f. 展开盒版式：曲单应落在背面区（右侧），标题在正面区（左侧）---
  const wrapLayout = await evaluate(`(() => {
    const s = window.__studio;
    s.state.preset = s.allPresets.find(x=>x.id==='cd-wrap');
    s.state.text.layout = 'auto';
    s.state.text.title = '逆运打工人';
    s.state.text.artist = 'Artist';
    s.state.text.tracks = '1. 曲目一 | 3:45\\n2. 曲目二 | 4:02\\n3. 曲目三 | 2:18';
    s.state.text.credits = '© 2026';
    s.render();
    const c = document.querySelector('#canvas');
    const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    // 背面区起点 = 153.2mm @300dpi = 1810px
    const backStart = Math.round(153.2/25.4*300);
    let leftBright=0, rightBright=0;
    for (let y=0;y<c.height;y+=2) for (let x=0;x<c.width;x+=2) {
      const i=(y*c.width+x)*4;
      if (d[i]>235&&d[i+1]>235&&d[i+2]>235) { if (x<backStart) leftBright++; else rightBright++; }
    }
    return { leftBright, rightBright, layout: s.effectiveLayout() };
  })()`);
  check('展开盒版式分区排布', wrapLayout.layout === 'wrap' && wrapLayout.rightBright > 100 && wrapLayout.leftBright > 100,
        `版式=${wrapLayout.layout} 正面区亮像素=${wrapLayout.leftBright} 背面区亮像素=${wrapLayout.rightBright}`);

  // --- 7. 填充模式切换 ---
  const fillTest = await evaluate(`(() => {
    const s = window.__studio;
    s.state.fill = 'contain'; s.state.zoom = 100; s.state.align='cc'; s.state.offsetX=0; s.state.offsetY=0;
    s.render();
    const c = document.querySelector('#canvas');
    const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let corner = 0;
    for (let i=0;i<4*400;i+=4) { if (d[i]>245&&d[i+1]>245&&d[i+2]>245) corner++; }
    return corner;
  })()`);
  check('完整显示模式留边', fillTest > 100, `角落白像素 ${fillTest}`);

  // --- 8. 导出 PNG ---
  const exported = await evaluate(`(async () => {
    const s = window.__studio;
    s.state.fill='cover';
    const p = s.allPresets.find(x=>x.id==='cd-front');
    s.state.preset = p; s.render();
    const cv = document.querySelector('#canvas');
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    return { size: blob ? blob.size : 0, type: blob ? blob.type : '', w: cv.width, h: cv.height };
  })()`);
  check('导出 PNG 数据有效', exported.size > 10000, `${exported.type} ${exported.size}B ${exported.w}×${exported.h}`);

  // --- 9. 批量导出（不实际下载，只验证渲染管线）---
  const batch = await evaluate(`(async () => {
    const s = window.__studio;
    const ids = ['cd-front','md-label','cd-dig'];
    const out = [];
    for (const id of ids) {
      const p = s.allPresets.find(x=>x.id===id);
      s.state.preset = p; s.render();
      const c = document.querySelector('#canvas');
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      out.push({ id, w: c.width, h: c.height, size: blob.size });
    }
    return out;
  })()`);
  const batchOk = batch.every(b => b.size > 5000);
  check('批量渲染管线', batchOk, batch.map(b=>`${b.id}:${b.w}x${b.h}/${(b.size/1024|0)}KB`).join(' '));

  // --- 10. 自定义尺寸 ---
  const custom = await evaluate(`(() => {
    document.querySelector('#cw').value = '50';
    document.querySelector('#ch').value = '50';
    document.querySelector('#cunit').value = 'mm';
    document.querySelector('#btnAddCustom').click();
    const c = document.querySelector('#canvas');
    return { w: c.width, h: c.height, list: document.querySelectorAll('#presetList .preset').length };
  })()`);
  check('自定义尺寸 50mm@300dpi = 591px', Math.abs(custom.w - 591) <= 1, `${custom.w}×${custom.h}`);

  // --- 截图 ---
  await evaluate(`(() => { const s=window.__studio; s.state.preset=s.allPresets.find(x=>x.id==='cd-wrap'); s.state.text.title='逆运打工人'; s.state.text.artist='Album Cover Studio'; s.state.text.tracks='1. 第一曲 | 3:45\\n2. 第二曲 | 4:02'; s.state.text.credits='© 2026 WorkBuddy'; s.state.text.layout='auto'; s.state.text.pos='bottom'; s.state.fill='cover'; s.state.align='cc'; s.state.zoom=100; s.state.offsetX=0; s.state.offsetY=0; s.render(); })()`);
  await sleep(600);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, 'full-app.png'), Buffer.from(shot.data, 'base64'));
  check('整页截图', fs.statSync(path.join(SHOT_DIR, 'full-app.png')).size > 20000, '已保存 full-app.png');

  // --- 错误检查 ---
  check('无 JS 运行时错误', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300));
  check('无 console.error', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300));

  const pass = results.filter(r => r.pass).length;
  console.log(`\n=== ${pass}/${results.length} 项通过 ===`);

  ws.close();
  chrome.kill();
  cleanupProfile();
  process.exit(pass === results.length ? 0 : 1);
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(2); });
