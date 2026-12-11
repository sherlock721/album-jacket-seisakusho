# 专辑封面制作所 · ALBUM JACKET SEISAKUSHO

离线的专辑封面制作工具。为音乐人与唱片爱好者打造，从取景、排版到印刷拼版一次做完，全程本机运算，图片不上传。

**[▶ 在线试用](https://sherlock721.github.io/album-jacket-seisakusho/)** —— 不用安装，浏览器里直接做封面、导出 PNG。

![主界面](docs/screenshots/01-main.png)

## 截图

**指定导出文件夹**：选好目录后，单张、批量、拼版全部直接写入，同名自动加序号，不再逐张弹「另存为」。

![导出位置](docs/screenshots/02-output.png)

**打印排版**：按纸张真实物理尺寸复制排列，自动选择能排更多个的方向，实时预览并算出列数、行数与页数。

![打印排版](docs/screenshots/03-imposition.png)

**拼版成品**：A4 纸上排 2 列 × 4 行，四角带裁切角标，导出即印刷级 PNG 或多页 PDF。

![A4 拼版输出](docs/screenshots/04-sheet-a4.png)

**其他唱片格式**：CD、MD、黑胶、卡带 J 卡、海报、流媒体封面等 30 余种预设，尺寸按行业标准内置。

![卡带 J 卡](docs/screenshots/05-cassette.png)

**素材图层**：一张封面里叠多张图片与文字，各自拖动、四角缩放、顶部旋转；右栏管位置、层级与属性。

![素材图层](docs/screenshots/06-assets.png)

**字体与方向**：内置 9 组字体族，也可导入本机字体；横排 / 竖排 / 旋转 90° / 270°，字号滑块旁可直接敲数值。

![字体与文字方向](docs/screenshots/07-type.png)

**一键拆分**：点「拆成独立素材」，标题 / 作者 / 曲目变成三个可各自拖动的文字素材，位置与字号互不牵连。

![一键拆分](docs/screenshots/08-split.png)

**手机版**：界面按竖屏重新排过，画布常驻上方，图片 / 文字 / 导出 / 拼版从底部抽屉调出，改一个字就能看到画布变化。

| 画布 | 文字 | 拼版 | 格式 |
|---|---|---|---|
| ![手机画布](docs/mobile/01-canvas.png) | ![手机文字](docs/mobile/02-text.png) | ![手机拼版](docs/mobile/03-print.png) | ![手机格式](docs/mobile/04-formats.png) |

## 功能

- **30 余种尺寸预设**：CD（正面封套 / 封底 / 书脊 / 展开盒）、MD（Discman 保护盒、盘面贴标、碟面圆标、J-card）、黑胶 12 寸 LP 与 7 寸单曲、卡带 J 卡与面贴标、海报 A3/A4、流媒体与数字缩略图，也可自定义实际毫米尺寸。
- **取景与文字**：导入本地图片后缩放、拖动取景；叠加专辑名、艺人、曲目等文字，字号用滑块 + 数字框精调（0.1% 粒度）。文字块默认整块排版，也能在画面上直接拖动（右上角切「拖文字」，或按住 Shift 拖动），并可用横向/纵向微调滑块精确挪位，方便给背景图上的图案让出位置。
- **字体**：内置 9 组字体族（系统黑体、思源黑/宋、楷体、仿宋、圆体、西文衬线、等宽、粗标题），可调字重五档与斜体；也能导入本机 `.ttf / .otf / .woff`，文件只在本地（IndexedDB / 应用数据）留存，重启仍在，不上传、不联网。
- **文字方向**：横排 / 竖排（逐字自上而下、列序右起）/ 旋转 90° / 旋转 270°，模板文字与每个文字素材都能单独设。
- **素材图层（多图多字）**：一张封面可叠任意多张图片与文字素材，各自独立的位置、尺寸、旋转、不透明度、圆角与层级；画布上点选后拖动移动、四角缩放、顶部圆点旋转（Shift 15° 吸附），方向键微调、Delete 删除。位置可拖到画面边缘甚至画布外（出血排版），滑块范围 −50%~150%、数字框 −100%~200%。图层列表支持隐藏 / 上移下移 / 置顶置底 / 复制 / 删除。叠放顺序为「背景图 → 模板文字 → 素材图层」。
- **一键拆分**：文字面板的「拆成独立素材」把标题 / 作者 / 曲目变成三个独立文字素材，各自可单独拖动、改字号与字体，互不影响；拆完自动关闭模板文字避免重叠。模板文字块本身的位置微调也从 ±60% 放宽到 ±150%。
- **导出**：PNG / JPG / 印刷级 PDF，可指定导出文件夹批量输出，同名自动编号。基准 300 DPI，可切换 150 DPI 快速档。
- **拼版台**：把封面按 A3 / A4 / A5 / A6 / B5 / Letter 的真实物理尺寸复制排列，自动挑选能排更多个的纸张方向，可设页边距、间距（兼作裁切余量）与份数，四角带裁切角标，一键生成可直接送印的多页 PDF。

## 下载与运行

### 在线版（任意系统，零安装）

<https://sherlock721.github.io/album-jacket-seisakusho/>

浏览器里完成取景、文字叠加与 PNG/JPG 导出，处理全在本地 JS 里跑，图片不会上传到任何服务器。
「拼版 PDF」「指定导出目录」需要文件系统权限，只在桌面版提供。

**没有任何统计、分析或上报代码。** 整份 `index.html` 是自包含的单文件：没有外部 `<script>`、没有 CDN 依赖、没有 `fetch` / `XHR` / `sendBeacon`，用浏览器的开发者工具「网络」面板打开，除了页面本身不会有任何请求。你可以在线点开源码自行核对——`web/index.html` 与 `src/index.html` 逐字节相同，构建时会校验这一点，出现任何外链会直接失败。

静态文件在 `web/index.html`，要更新线上版本：

```bash
npm run web                    # 由 src/index.html 生成 web/index.html（逐字节复制 + 外链校验）
bash build/deploy-pages.sh     # 推到 gh-pages 分支，一分钟内生效
```

### 手机版（Android，竖屏）

界面按手机重新排过，不是把桌面版缩小：顶栏选格式、中间是画布、底部四个页签（图片 / 文字 / 导出 / 拼版）弹出面板，画布始终留在上方能看见效果。

1. 打开 [Releases](https://github.com/sherlock721/album-jacket-seisakusho/releases/latest)，下载 `AlbumJacketSeisakusho-x.y.z-android.apk`
2. 手机上点开安装（需要允许「安装未知来源应用」）
3. 装完桌面出现「专辑封面制作所」，打开即用，全程离线

手势：单指拖动挪图，**双指捏合缩放**，右上角切「拖文字」后可拖文字块；返回键先收面板、再退出。

和桌面版的差别：

| 能力 | 手机版 |
|---|---|
| 取景、文字、预设、拼版预览 | 完整保留 |
| 字体导入、文字方向、素材图层（多图多字） | 完整保留，底部另有「素材」页签 |
| 一键拆分标题/作者/曲目、边缘拖动 | 完整保留 |
| 导出 PNG / JPG | 保存到相册 `Pictures/专辑封面制作所` |
| 拼版 PDF | 只能预览与导出 PNG，PDF 打印留给桌面版 |
| 指定导出文件夹 | 不需要，直接进相册 |

APK 用 debug keystore 签名，仅供自己安装测试；要上应用商店必须换成正式签名。

### 桌面版（Windows，64 位）

不需要装 Node.js，也不需要懂代码：

1. 打开 [Releases](https://github.com/sherlock721/album-jacket-seisakusho/releases/latest)，下载 `AlbumJacketSeisakusho-x.y.z-win-x64-setup.exe`
2. 双击运行，按向导装完即可；默认装到当前用户目录，不需要管理员权限，安装路径可以自己改
3. 装完桌面和开始菜单里有「专辑封面制作所」的快捷方式

安装包没有做代码签名，首次运行时 Windows 会弹「Windows 已保护你的电脑」。这是 SmartScreen 对所有未签名程序的统一提示，不是病毒报警：点「更多信息」→「仍要运行」就能装。介意的话先在 PowerShell 里核对哈希：

```powershell
Get-FileHash .\AlbumJacketSeisakusho-x.y.z-win-x64-setup.exe -Algorithm SHA256
```

卸载走「设置 → 应用 → 专辑封面制作所 → 卸载」，只删程序，不会动你已经导出的图片和 PDF。

### 桌面版（macOS，Apple 芯片）

不需要装 Node.js，也不需要懂代码：

1. 打开 [Releases](https://github.com/sherlock721/album-jacket-seisakusho/releases/latest)，下载 `AlbumJacketSeisakusho-x.y.z-arm64.dmg`（或体积更小的 `-arm64-mac.zip`）
2. 双击挂载，把 `专辑封面制作所.app` 拖进「应用程序」
3. 首次打开会被 Gatekeeper 拦住（应用未做苹果签名公证），在「应用程序」里**右键 App → 打开 → 再点「打开」**即可

如果仍然提示「已损坏，无法打开」，在终端执行一次：

```bash
xattr -dr com.apple.quarantine "/Applications/专辑封面制作所.app"
```

> 目前只发布 Apple 芯片（arm64）版本。Intel Mac 请按下节自行构建，或提交 issue 让我加 x64 包。

### 从源码运行（需 Node.js 18+）

```bash
git clone https://github.com/sherlock721/album-jacket-seisakusho.git
cd album-jacket-seisakusho
npm install
npm start            # 直接运行
npm run release      # 打包 macOS 的 dmg + zip 到 dist/
npm run release:win  # 打包 Windows x64 安装包到 dist/（可在 macOS 上交叉构建）
```

`npm install` 会下载 Electron（约 100MB），国内网络慢可先设置镜像：

```bash
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
```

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

### 手机版 / 安卓 APK

```bash
npm run mobile        # 把 index.html 的渲染核心注入移动界面，生成 mobile/index.html
npm run mobile:shot   # 390×844 视口截图到 /tmp/mob-shots（含触摸手势断言）
npm run android       # 用 Android SDK 命令行打 APK 到 dist/
```

手机界面在 `build/mobile-shell.html`（布局、页签、手势、安卓桥），渲染核心不复制——`make-mobile.mjs` 每次从 `index.html` 里抽 `<script>` 注入，所以桌面版改了排版逻辑，重跑 `npm run mobile` 手机版就跟着变。生成时会校验两件事：核心脚本引用的 90 个 DOM id 在移动界面里都存在；界面层没有外链和网络请求。

APK 不走 Gradle：`build-android.sh` 直接调 `aapt2 → javac → d8 → zipalign → apksigner`，几十秒出包，体积 70 KB 左右（无第三方库）。

### 图标

```bash
node build/make-icon.mjs
```

用 Canvas 逐像素绘制「封套 + 红色侧标」，输出 `build/icon.png`（1024×1024），打包时由 electron-builder 转成 macOS 的 icns 与 Windows 的 ico。

### 重新生成截图

```bash
node_modules/.bin/electron build/shot-readme.js
```

离屏渲染 `src/index.html`，注入一张程序绘制的示例封面（不含任何第三方唱片封面），输出到 `docs/screenshots/`。

## 目录结构

```
electron/          主进程与 preload（导出、拼版 PDF、菜单、偏好存储）
index.html         全部前端源码：样式、预设、渲染、拼版、交互
src/               由 index.html 同步生成，勿直接编辑
mobile/            手机版页面，由 build/mobile-shell.html + 渲染核心生成
android/           安卓外壳（WebView + 保存到相册 + 选图），不含 Gradle
build/             图标生成、同步、截图、手机版生成、APK 打包脚本
docs/screenshots/  README 用截图
web/               在线版静态文件，发布到 gh-pages
verify.js          浏览器端验收脚本
verify-electron.js 真 Electron 窗口验收脚本
```

## 验收脚本

两个脚本都通过 CDP 驱动真实的 Chromium 窗口，逐项断言预设尺寸、渲染输出与导出落盘：

```bash
npm run verify:web     # 纯浏览器环境
npm run verify:app     # 真 Electron 窗口 + 真实菜单
npm run verify:bridge  # 手机版 + 模拟安卓桥：导出落相册、返回键、批量导出
```

`test-assets/` 用于本地视觉抽查，内含第三方唱片封面，因此不入库。

## 许可

AGPL-3.0，见 [LICENSE](LICENSE)。
