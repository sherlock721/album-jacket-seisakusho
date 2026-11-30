// 独立 Electron 主进程脚本：离屏渲染 src/index.html 并截图
// 用法：node_modules/.bin/electron build/shot-readme.js
const { app, BrowserWindow } = require('electron');
// 在受限环境（如 CI 沙箱）中运行需要关闭 Chromium 自带沙箱与 GPU
app.commandLine.appendSwitch('no-sandbox');
app.disableHardwareAcceleration();
const fs = require('fs');
const path = require('path');

const ROOT = require('path').join(__dirname, '..');
const OUT = path.join(ROOT, 'docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });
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

const SETUP = `(()=>{
  window.__acs.setGuides(false);
  window.__acs.setPresetById('cd-front');
  window.__acs.setTextOn(true);
  window.__acs.setText({
    title:'MIDNIGHT BAY', artist:'SLEEVE OFFICE',
    tracks:'Bay Side Drive\\nMidnight Door\\nRainy Seaside\\nLast Tape',
    size:9, trackSize:3.4, color:'#fff4e2', bar:true, pos:'bottom', align:'left'
  });
  window.__acs.setExportDir('/Users/guochuan/Desktop/封面导出');
  window.__acs.setPrint({ paper:'A4', orient:'auto', gap:5, cut:true, scale:100, dpi:300 });
  return window.__acs.status().presetName;
})()`;

(async () => {
  await app.whenReady();
  const win = new BrowserWindow({
    width: 1460, height: 912, show: false, backgroundColor: '#ffffff',
    webPreferences: { backgroundThrottling: false, offscreen: false }
  });
  win.webContents.on('console-message', (_e, _l, msg) => log('[page] ' + String(msg).slice(0, 200)));
  await win.loadFile(path.join(ROOT, 'src/index.html'));
  await sleep(1500);

  const cap = async name => {
    const img = await win.webContents.capturePage();
    const png = img.toPNG();
    fs.writeFileSync(path.join(OUT, name), png);
    log('shot ' + name + ' ' + img.getSize().width + 'x' + img.getSize().height);
  };

  log('paint ' + await win.webContents.executeJavaScript(PAINT));
  log('preset ' + await win.webContents.executeJavaScript(SETUP));
  await sleep(1600);
  await cap('01-main.png');

  // 输出面板：导出位置
  await win.webContents.executeJavaScript(`(()=>{const p=document.querySelector('#secOutput'); if(p) p.scrollIntoView({block:'start'}); return 1})()`);
  await sleep(1200);
  await cap('02-output.png');

  // 打印排版面板：滚到底，保证摘要可见
  await win.webContents.executeJavaScript(`(()=>{const p=document.querySelector('#secPrint'); if(p) p.scrollIntoView({block:'end'}); return 1})()`);
  await sleep(1400);
  await cap('03-imposition.png');

  // 拼版成品：A4 缩小到 55% 多排
  const sheet = await win.webContents.executeJavaScript(`(async()=>{
    window.__acs.setPrint({ paper:'A4', orient:'auto', gap:5, scale:55, cut:true, dpi:150 });
    await new Promise(r=>setTimeout(r,700));
    const cv=window.__acs.sheetCanvas(0,150);
    return cv.toDataURL('image/png');
  })()`);
  if (sheet && sheet.startsWith('data:image')) {
    fs.writeFileSync(path.join(OUT, '04-sheet-a4.png'), Buffer.from(sheet.split(',')[1], 'base64'));
    log('shot 04-sheet-a4.png');
  } else log('SHEET FAIL');

  // 卡带 J 卡
  log('tape ' + await win.webContents.executeJavaScript(`(()=>{
    window.__acs.setPrint({ paper:'A4', orient:'auto', gap:5, scale:100, cut:true, dpi:300 });
    window.__acs.setPresetById('tape-jcard');
    window.__acs.setText({ size:7.2, trackSize:2.6 });
    return window.__acs.status().presetName;
  })()`));
  await sleep(1700);
  await cap('05-cassette.png');

  log('DONE');
  app.quit();
})().catch(e => { log('ERR ' + (e && e.stack || e)); app.quit(); });
