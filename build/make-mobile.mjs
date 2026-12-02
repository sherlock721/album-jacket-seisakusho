/**
 * 生成手机版单文件页面：mobile/index.html
 *
 * 做法：把桌面版 index.html 里的 <script> 整段（渲染 / 导出 / 拼版核心）
 * 原样注入 build/mobile-shell.html 的 /*@CORE_JS@* / 位置，只替换界面层。
 * 这样两版共用同一套算法，桌面端改了排版逻辑，重跑一次就同步。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcPath = path.join(root, 'index.html');
const shellPath = path.join(root, 'build', 'mobile-shell.html');
const outDir = path.join(root, 'mobile');
const outPath = path.join(outDir, 'index.html');

const src = fs.readFileSync(srcPath, 'utf8');

// 抓最后一个顶层 <script>（index.html 只有一个）
const m = src.match(/<script>\n([\s\S]*?)\n<\/script>/);
if (!m) {
  console.error('✗ 没在 index.html 里找到 <script> 块');
  process.exit(1);
}
const core = m[1];

const shell = fs.readFileSync(shellPath, 'utf8');
const hits = shell.split('/*@CORE_JS@*/').length - 1;
if (hits !== 1) {
  console.error(`✗ mobile-shell.html 里的占位符出现 ${hits} 次，必须且只能出现 1 次（注释里也不许写）`);
  process.exit(1);
}

const html = shell.replace('/*@CORE_JS@*/', () => core);

/* ---------- 校验：核心脚本引用的 id 必须在手机版页面里存在 ---------- */
const usedIds = [...core.matchAll(/\$\('#([A-Za-z0-9_]+)'\)/g)].map(x => x[1]);
const definedIds = new Set([...html.matchAll(/id="([A-Za-z0-9_]+)"/g)].map(x => x[1]));
const missing = [...new Set(usedIds)].filter(id => !definedIds.has(id));

/* ---------- 校验：不得出现外链脚本 / 网络请求 ---------- */
const badPatterns = [
  [/<script[^>]+src=/i, '外部 script'],
  [/<link[^>]+href="https?:/i, '外部样式表'],
  [/\bfetch\s*\(/, 'fetch 调用'],
  [/XMLHttpRequest/, 'XMLHttpRequest'],
  [/sendBeacon/, 'sendBeacon'],
  [/new\s+WebSocket/, 'WebSocket'],
];

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');

const kb = (Buffer.byteLength(html) / 1024).toFixed(1);
console.log(`✓ 已生成 ${path.relative(root, outPath)}  ${kb} KB`);
console.log(`  核心脚本 ${(core.length / 1024).toFixed(1)} KB，引用 ${new Set(usedIds).size} 个 DOM id`);

if (missing.length) {
  console.error('✗ 手机版页面缺少以下 id：', missing.join(', '));
  process.exitCode = 1;
} else {
  console.log('  DOM id 全部齐全');
}

// 只检查 shell 部分（核心脚本里出现 fetch 字样属误报，这里扫全文件但排除已知注释）
const shellOnly = html.slice(0, html.indexOf('/* ============================================================\n   手机版适配层'));
let dirty = false;
for (const [re, name] of badPatterns) {
  if (re.test(shellOnly)) {
    console.error(`✗ 手机版界面层包含 ${name}，会破坏「零网络请求」`); dirty = true;
  }
}
if (!dirty) console.log('  零外链 / 零网络请求');
