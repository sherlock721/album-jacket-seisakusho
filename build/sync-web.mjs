// 把 src/index.html 同步为 web/index.html（在线版）
//
// 原则：在线版与桌面版必须是逐字节一致的同一份代码。
// 不注入任何统计、分析、上报脚本，也不允许出现任何外部资源引用。
// 这里做的是「纯复制 + 严格校验」：一旦发现网络请求或外链，直接失败退出。
import fs from 'node:fs';

const s = fs.readFileSync('src/index.html', 'utf8');

// —— 校验：不允许任何外部资源或网络调用 ——
const violations = [];

// 外部 script / link 引用
for (const m of s.matchAll(/<script[^>]+src\s*=\s*["']([^"']+)["']/gi)) {
  violations.push(`外部脚本引用: ${m[1]}`);
}
for (const m of s.matchAll(/<link[^>]+href\s*=\s*["']([^"']+)["']/gi)) {
  if (!m[1].startsWith('data:')) violations.push(`外部样式/资源引用: ${m[1]}`);
}
// 网络请求
for (const kw of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'import(']) {
  if (s.includes(kw)) violations.push(`网络调用: ${kw}`);
}
// 任何裸 URL
const urls = [...s.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map(m => m[0]);
if (urls.length) violations.push(`出现 URL: ${urls.slice(0, 5).join(', ')}`);

if (violations.length) {
  console.error('✗ 校验未通过，web/ 未生成：');
  violations.forEach(v => console.error('  - ' + v));
  process.exit(1);
}

fs.mkdirSync('web', { recursive: true });
fs.writeFileSync('web/index.html', s);
console.log(`web/index.html 已更新（${Buffer.byteLength(s)} bytes，无外部资源、无任何统计/上报代码）`);
