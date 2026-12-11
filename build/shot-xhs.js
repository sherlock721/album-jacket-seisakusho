// 生成小红书配图（1080×1440）：先离屏渲染真实作品，再合成带标题的竖版图
// 用法：node_modules/.bin/electron build/shot-xhs.js
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('no-sandbox');
app.disableHardwareAcceleration();
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs/xhs');
const TMP = '/tmp/xhs-tpl';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => process.stdout.write(m + '\n');

const PAINT = `(async()=>{
  const S=1600, cv=document.createElement('canvas'); cv.width=cv.height=S;
  const c=cv.getContext('2d');
  const sky=c.createLinearGradient(0,0,0,980);
  sky.addColorStop(0,'#131a33'); sky.addColorStop(.32,'#3b2350');
  sky.addColorStop(.6,'#8f3050'); sky.addColorStop(.82,'#d9603f'); sky.addColorStop(1,'#f2994a');
  c.fillStyle=sky; c.fillRect(0,0,S,980);
  const sx=800, sy=800, R=300;
  const sun=c.createRadialGradient(sx,sy-90,40,sx,sy,R);
  sun.addColorStop(0,'#fff3cd'); sun.addColorStop(.42,'#ffc46b');
  sun.addColorStop(.72,'#ff8f52'); sun.addColorStop(1,'#f2613f');
  c.save(); c.beginPath(); c.arc(sx,sy,R,0,7); c.clip();
  c.fillStyle=sun; c.fillRect(0,0,S,S);
  c.fillStyle='rgba(58,26,52,0.92)';
  for(let i=0;i<9;i++){ const y=sy+40+i*30; c.fillRect(sx-R, y, R*2, 6+i*1.6); }
  c.restore();
  const sea=c.createLinearGradient(0,980,0,S);
  sea.addColorStop(0,'#3a1c3a'); sea.addColorStop(.5,'#1d1430'); sea.addColorStop(1,'#0e0d1c');
  c.fillStyle=sea; c.fillRect(0,980,S,S-980);
  for(let i=0;i<46;i++){
    const y=1000+i*13, w=(180-i*2.4)*(0.35+Math.random()*0.9);
    c.fillStyle='rgba(255,170,110,'+(0.30-i*0.005).toFixed(3)+')';
    c.fillRect(800-w/2+(Math.random()-0.5)*60, y, Math.max(6,w), 3);
  }
  c.fillStyle='#120e1e';
  let x=-40;
  while(x<S+40){ const w=34+Math.random()*66, h=30+Math.random()*150;
    c.fillRect(x,980-h,w,h+6); x+=w+6+Math.random()*16; }
  for(let i=0;i<120;i++){
    const bx=Math.random()*S, by=960-Math.random()*110;
    c.fillStyle='rgba(255,214,150,'+(0.25+Math.random()*0.5).toFixed(2)+')';
    c.fillRect(bx,by,3,4);
  }
  c.fillStyle='rgba(0,0,0,0.06)';
  for(let y=0;y<S;y+=4) c.fillRect(0,y,S,1);
  const vg=c.createRadialGradient(800,760,320,800,800,1150);
  vg.addColorStop(0,'rgba(0,0,0,0)'); vg.addColorStop(1,'rgba(0,0,0,0.55)');
  c.fillStyle=vg; c.fillRect(0,0,S,S);
  const b=await new Promise(r=>cv.toBlob(r,'image/png'));
  const du=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b);});
  await window.__acs.addDataUrls([{name:'midnight-bay.png', dataUrl:du}]);
  return 'ok';
})()`;

const grabScript = (presetId, text) => `(async()=>{
  window.__acs.setGuides(false);
  window.__acs.setPresetById(${JSON.stringify(presetId)});
  window.__acs.setTextOn(true);
  window.__acs.setText(${JSON.stringify(text)});
  await new Promise(r=>setTimeout(r,700));
  return document.querySelector('#canvas').toDataURL('image/png');
})()`;

const page = (body, bg, color) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:1080px;height:1440px;overflow:hidden}
  body{background:${bg};color:${color};font-family:"PingFang SC","Hiragino Sans GB",sans-serif;
       -webkit-font-smoothing:antialiased;display:flex;flex-direction:column;padding:96px 92px 78px}
  .serif{font-family:"Songti SC","STSong",serif}
  .head{flex:0 0 auto}
  .kicker{font-size:24px;letter-spacing:8px;opacity:.55;font-weight:400}
  h1{font-size:88px;line-height:1.22;font-weight:600;margin-top:28px;letter-spacing:2px}
  .sub{font-size:28px;line-height:1.6;margin-top:24px;opacity:.72}
  .stage{flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center;gap:44px;padding:36px 0 8px}
  .stage img{max-width:100%;max-height:100%;object-fit:contain;display:block}
  .stage.pair img{flex:1 1 0;min-width:0}
  .tail{flex:0 0 auto;text-align:center;font-size:24px;opacity:.55;letter-spacing:1px;padding-top:26px}
  .shadow-warm{filter:drop-shadow(0 24px 46px rgba(58,34,12,.30))}
  .shadow-cool{filter:drop-shadow(0 22px 44px rgba(0,0,0,.60))}
</style></head><body>${body}</body></html>`;

(async () => {
  await app.whenReady();

  const editor = new BrowserWindow({
    width: 1460, height: 912, show: false, backgroundColor: '#ffffff',
    webPreferences: { backgroundThrottling: false },
  });
  editor.webContents.on('console-message', (_e, _l, msg) => log('[page] ' + String(msg).slice(0, 160)));
  await editor.loadFile(path.join(ROOT, 'src/index.html'));
  await sleep(1600);
  log('paint ' + await editor.webContents.executeJavaScript(PAINT));

  const tape = await editor.webContents.executeJavaScript(grabScript('tape-jcard', {
    title: 'MIDNIGHT BAY', artist: 'SLEEVE OFFICE',
    tracks: 'Bay Side Drive\nMidnight Door\nRainy Seaside\nLast Tape',
    size: 7.2, trackSize: 2.6, color: '#fff4e2', bar: true, pos: 'bottom', align: 'left',
  }));
  log('tape ok ' + Math.round(tape.length / 1024) + 'KB');

  const mdStd = await editor.webContents.executeJavaScript(grabScript('md-label', {
    title: 'MIDNIGHT BAY', artist: 'SLEEVE OFFICE',
    tracks: 'Bay Side Drive\nMidnight Door\nRainy Seaside\nLast Tape',
    size: 9, trackSize: 3, color: '#fff4e2', bar: true, pos: 'bottom', align: 'left',
  }));
  log('md std ok ' + Math.round(mdStd.length / 1024) + 'KB');

  const mdWide = await editor.webContents.executeJavaScript(grabScript('md-label-l', {
    title: 'MIDNIGHT BAY', artist: 'SLEEVE OFFICE',
    tracks: 'Bay Side Drive\nMidnight Door\nRainy Seaside',
    size: 11, trackSize: 3.6, color: '#fff4e2', bar: true, pos: 'bottom', align: 'left',
  }));
  log('md wide ok ' + Math.round(mdWide.length / 1024) + 'KB');

  // A4 拼版：MD 标准贴标排满
  await editor.webContents.executeJavaScript(`(()=>{
    window.__acs.setPresetById('md-label');
    window.__acs.setPrint({ paper:'A4', orient:'auto', gap:5, cut:true, scale:100, dpi:200 });
    return 1;
  })()`);
  await sleep(900);
  const sheet = await editor.webContents.executeJavaScript(`(()=>{
    const cv = window.__acs.sheetCanvas(0,200);
    return cv ? cv.toDataURL('image/png') : null;
  })()`);
  log('sheet ' + (sheet ? Math.round(sheet.length / 1024) + 'KB' : 'FAIL'));
  if (!sheet) { log('ERR sheet'); app.quit(); return; }

  const A = page(`
    <div class="head">
      <div class="kicker">ALBUM JACKET SEISAKUSHO</div>
      <h1 class="serif">MD 和卡带<br>封面自己做</h1>
      <div class="sub">按真实毫米尺寸出图，不用 PS，不用模板网站</div>
    </div>
    <div class="stage"><img class="shadow-warm" src="${tape}"></div>
    <div class="tail">免费 · 中文 · Mac / Windows / 网页都能用</div>
  `, '#F2EBDE', '#2A211C');

  const B = page(`
    <div class="head">
      <div class="kicker">MINI DISC</div>
      <h1 class="serif">35.7 × 52.8</h1>
      <div class="sub">MD 盘面贴标标准尺寸，一分不差<br>圆孔对得齐，打出来直接贴</div>
    </div>
    <div class="stage pair">
      <img class="shadow-cool" src="${mdStd}">
      <img class="shadow-cool" src="${mdWide}">
    </div>
    <div class="tail">竖版 35.7×52.8 ｜ 横版 52×38 · 300dpi 导出 PNG</div>
  `, '#1B1512', '#F2E9DA');

  const C = page(`
    <div class="head">
      <div class="kicker">IMPOSITION</div>
      <h1 class="serif">A4 一张，排 21 张</h1>
      <div class="sub">自动加裁切线，剪下来就能贴</div>
    </div>
    <div class="stage"><img class="shadow-warm" src="${sheet}"></div>
    <div class="tail">选纸型 · 填边距 · 一键导出 PDF 或 PNG</div>
  `, '#F2EBDE', '#2A211C');

  const shots = [
    ['01-md-cassette.png', A],
    ['02-md-size.png', B],
    ['03-imposition.png', C],
  ];

  for (const [name, html] of shots) {
    const f = path.join(TMP, name.replace('.png', '.html'));
    fs.writeFileSync(f, html);
    const win = new BrowserWindow({
      width: 1080, height: 1440, useContentSize: true, show: false,
      backgroundColor: '#ffffff', webPreferences: { backgroundThrottling: false },
    });
    await win.loadFile(f);
    await sleep(900);
    const img = await win.webContents.capturePage();
    const out = img.resize({ width: 1080, height: 1440, quality: 'best' });
    fs.writeFileSync(path.join(OUT, name), out.toPNG());
    log('shot ' + name + ' ' + out.getSize().width + 'x' + out.getSize().height);
    win.destroy();
  }

  log('DONE');
  app.quit();
})().catch(e => { log('ERR ' + (e && e.stack || e)); app.quit(); });
