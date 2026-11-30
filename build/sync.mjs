// 把根目录的 index.html 同步到 src/（Electron 加载的是 src/）
// 只有一个源文件，不 fork。改完原型跑 `npm run gen` 即可。
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC = join(root, 'index.html');
const DST = join(root, 'src', 'index.html');

if (!existsSync(SRC)) {
  console.error('找不到源文件:', SRC);
  process.exit(1);
}

const html = readFileSync(SRC, 'utf8');

// ---- 同步前自检 ----
const problems = [];
if (!/<canvas id="canvas"/.test(html)) problems.push('缺少 #canvas 容器');
if (!/window\.__acs\s*=/.test(html)) problems.push('缺少 window.__acs 控制面导出');
if (!/id="fileInput"/.test(html)) problems.push('缺少 #fileInput');
if (!/id="presetList"/.test(html)) problems.push('缺少 #presetList');
if (problems.length) {
  console.error('源文件自检未通过:\n - ' + problems.join('\n - '));
  process.exit(1);
}

mkdirSync(join(root, 'src'), { recursive: true });
const prev = existsSync(DST) ? readFileSync(DST, 'utf8') : null;
writeFileSync(DST, html, 'utf8');

if (prev === html) {
  console.log('src/index.html 已是最新，未改动');
} else {
  console.log('已同步 src/index.html  (' + statSync(DST).size + ' bytes)');
}
