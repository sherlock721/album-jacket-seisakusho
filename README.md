# 专辑封面制作所 · ALBUM JACKET SEISAKUSHO

离线的专辑封面制作工具。为音乐人与唱片爱好者打造，从取景、排版到印刷拼版一次做完，全程本机运算，图片不上传。

## 功能

- **30 余种尺寸预设**：CD（正面封套 / 封底 / 书脊 / 展开盒）、MD（Discman 保护盒、盘面贴标、碟面圆标、J-card）、黑胶 12 寸 LP 与 7 寸单曲、卡带 J 卡与面贴标、海报 A3/A4、流媒体与数字缩略图，也可自定义实际毫米尺寸。
- **取景与文字**：导入本地图片后缩放、拖动取景；叠加专辑名、艺人、曲目等文字，可调字体、字号、字距与配色，右侧实时预览。
- **导出**：PNG / JPG / 印刷级 PDF，可指定导出文件夹批量输出，同名自动编号。基准 300 DPI，可切换 150 DPI 快速档。
- **拼版台**：把封面按 A3 / A4 / A5 / A6 / B5 / Letter 的真实物理尺寸复制排列，自动挑选能排更多个的纸张方向，可设页边距、间距（兼作裁切余量）与份数，四角带裁切标记，一键生成可直接送印的多页 PDF。

## 技术栈

Electron 33 + 原生 HTML/CSS/Canvas，无前端框架、无网络依赖。渲染、拼版与 PDF 生成全部在本地完成。

## 开发

```bash
npm install

npm start        # 生成 src/ 并启动应用
npm run gen      # 只同步 index.html → src/（打包前必需）
npm run dist     # 打包为 macOS 应用（目录模式，未签名）
```

`index.html` 是唯一的前端源码，`npm run gen` 会把它复制到 `src/`，Electron 加载 `src/`。改界面只改根目录的 `index.html`。

### 图标

```bash
node build/make-icon.mjs
```

用 Canvas 逐像素绘制「封套 + 红色侧标」，输出 `build/icon.png`（1024×1024），打包时由 electron-builder 转 icns。

## 目录结构

```
electron/          主进程与 preload（导出、拼版 PDF、菜单、偏好存储）
index.html         全部前端源码：样式、预设、渲染、拼版、交互
src/               由 index.html 同步生成，勿直接编辑
build/             图标生成脚本、同步脚本、签名脚本
verify.js          浏览器端验收脚本
verify-electron.js 真 Electron 窗口验收脚本
```

## 验收脚本

两个脚本都通过 CDP 驱动真实的 Chromium 窗口，逐项断言预设尺寸、渲染输出与导出落盘：

```bash
npm run verify:web    # 纯浏览器环境
npm run verify:app    # 真 Electron 窗口 + 真实菜单
```

`test-assets/` 用于本地视觉抽查，内含第三方唱片封面，因此不入库。

## 许可

AGPL-3.0，见 [LICENSE](LICENSE)。
