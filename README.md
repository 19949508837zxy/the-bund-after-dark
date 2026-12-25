# 外滩夜行 · The Bund After Dark

一张会走进画里的上海外滩夜景。开场是 2D 扁平街景海报，点击 / 滚动 / 移动鼠标后，镜头穿过海报，推入一条霓虹闪烁的 3D 外滩长街，沿中轴一路走到黄浦江畔看陆家嘴天际线。

**在线体验：** <https://19949508837zxy.github.io/the-bund-after-dark/>

整个页面只有一个 `index.html`（约 1.1 MB）：Three.js、辉光后处理、样式、贴图与场景代码全部内联，没有 CDN、没有外部图片或字体请求，断网、`file://` 双击或 GitHub Pages 都能直接打开。

## 页面效果

- **2D 开场海报**：Canvas 程序化绘制的五层视差插画——星空与月、陆家嘴天际线、万国建筑博览群立面、霓虹招牌、玉兰路灯、行道树、双层观光巴士「外滩夜线 N11」、薄荷青出租车、行人、交通锥、横跨街道的灯串。
- **2D → 3D 转场**：海报五层由远及近依次放大淡出，3D 镜头从长焦机位平滑推入街道，配合粒子加速、轻微扫描线与中心光晕。
- **3D 外滩长街**：
  - 两侧 18 栋低多边形历史建筑：和平饭店（铜绿金字塔顶）、汇丰银行（穹顶与柱廊）、中国银行（退台冠部）、海关大楼（带可走动的钟面与铜绿尖顶）、永安百货、百乐门、上海大厦等；
  - 每一栋都有程序化 Canvas 立面贴图（亮窗 / 橱窗 / 石缝）、屋顶霓虹字、竖式灯牌与店面灯箱，全部中英文双语；
  - 陆家嘴天际线：东方明珠、金茂大厦、上海环球金融中心（开瓶器）、扭转上升的上海中心，以及成片带窗格的 filler 大楼；
  - 街道：玉兰路灯、低多边形法国梧桐、灯串与电线杆、湿路面倒影、斑马线、路锥、路牌、「外滩 / I ♥ SH」滨江霓虹装置；
  - 动态：双层巴士与四辆出租车（薄荷青 / 琥珀黄 / 珊瑚红 / 宝蓝）循环行驶，低多边形行人往来走动，江边有人凭栏看夜景，黄浦江上有往返的观光游船，招牌呼吸 / 偶发闪烁，玉兰灯与车灯光晕起伏，海关钟的分钟针按真实速度走动；
  - 镜头：沿街道中轴余弦往返（外滩源 → 黄浦江畔 → 折返），带轻微左右摆动、俯仰呼吸与电影感侧倾；在江畔掉头后会看到另一侧的夜空与街景。
- **性能保护**：按屏幕像素预算限制 DPR；漫游时若帧率持续低于约 34 fps，会自动逐级降低渲染精度（最多 3 次）。

## 操作方式

| 场景 | 操作 | 效果 |
| --- | --- | --- |
| 开场海报 | 点击 / 轻触画面 | 走进 3D 外滩 |
| 开场海报 | 滚动滚轮 / 移动鼠标超过一小段 / 按 Enter、空格 | 同样进入 3D |
| 3D 漫游 | 鼠标左键或单指拖拽 | 环视街道（画面跟随拖拽方向，带惯性） |
| 3D 漫游 | 滚轮 / 触屏双指捏合 / `+` `-` | 缩放视角 |
| 3D 漫游 | 双击画面 / 轻点触屏两次 / 空格 / 顶部「漫游中」按钮 | 暂停 / 继续自动漫游 |
| 3D 漫游 | 顶部速度按钮 | 在 0.6× / 1.0× / 1.6× 间切换自动漫游速度 |
| 3D 漫游 | 顶部「看插画」/ `Esc` | 平滑退回 2D 开场海报 |
| 3D 漫游 | 顶部全屏按钮 / `F` | 进入或退出全屏 |

自动漫游开启时，松手约 3.4 秒后视线会慢慢回正到街道中轴；暂停后视角会停留在你环视的位置。

## 自定义修改指南

源码在 `src/`，改完执行 `npm run build` 会重新生成单文件 `index.html`。也可以直接改 `index.html` 里对应注释段落（应用代码未压缩，搜 `01 · 配色` 等标题即可）。

| 想改什么 | 位置 | 说明 |
| --- | --- | --- |
| 街景名称 / 页面文案 | `src/app-core.js` → `CONFIG.brand` | `title` 外滩夜行、`english`、`road`、`roadEn`、`hint` 会同步到标题、HUD 与提示条 |
| 招牌文字 | `src/poster2d.js` → `drawBuildings()` 的 `sign / blade / storeSign / billboard`；`src/world3d.js` → `buildBuildings()` 里每栋楼的 `roofSign / blades / facades / billboard` | 2D 与 3D 建筑清单互相独立，可分别增删招牌；`createRoofSign / createBladeSign / createFacadeSign` 是三种灯牌工厂 |
| 全局配色 | `src/app-core.js` → `PALETTE`；`src/styles.css` 顶部 `:root` 变量 | 霓虹六色、夜空、雾色、建筑石材、路面颜色；CSS 变量控制 UI 玻璃与文字色 |
| 昼夜 / 时段 | `PALETTE.skyTop / skyMid / skyHorizon / fog` → `CONFIG.bloom.strength / CONFIG.render.exposure` → `styles.css` 的 `--ink` 与 `#app` 背景 | 2D 天空与 3D 天空共用这三个 `sky*` 色；当前为霓虹夜景，换黄昏可把天空改成 `#2a1746 / #7b2f6b / #ff9a5c` 并把 bloom 降到约 0.3；换白天可改成蓝调天空并把 bloom 降到 0.15、曝光 0.95 左右 |
| 建筑 / 天际线元素 | 2D：`poster2d.js` 的 `drawSkyline / drawBuildings`；3D：`world3d.js` 的 `buildSkyline / buildBuildings` | 增删建筑就是往清单里加一项；修改高度、位置、风格（`classic / pyramid / dome / stepped / deco / clock`）即可 |
| 车辆 / 行人 / 路锥 / 灯串等 | 2D：`drawStreet()` 里的 `add(...)` 列表；3D：`buildVehicles / buildPeople / buildStreetLamps / buildTrees / buildWires / buildPromenade` | 车辆循环区间、行人站位、路锥坐标都在这些函数里；建筑间的小巷院墙在 `buildBuildings()` 末尾 |
| 镜头起点 / 终点 / 摆动 | `CONFIG.camera` | `startZ`（44，外滩源）`endZ`（-132，江畔）`baseX / baseY / fov / introPos / introTarget / introFov / swayX / swayY / swayYaw / swayPitch / roll` |
| 漫游速度 | `CONFIG.tour.speed`、`CONFIG.tour.speedSteps` | `speed` 是平均速度（米/秒），余弦往返的峰值约为平均值的 1.57 倍；`speedSteps` 是速度按钮的三档倍率 |
| 转场时长 | `CONFIG.transition.enterDuration / returnDuration` | 进入 3D（默认 3.7 秒）与退回海报（默认 1.55 秒） |
| 镜头拖拽 / 缩放手感 | `CONFIG.tour.maxYaw / maxPitch / zoomMin / zoomMax / dragSlow / idleReturnDelay / idleReturnSpeed`；灵敏度在 `main.js` 的 `onPointerMove` | `dragSlow` 是拖拽时自动前进的减速比例；`idleReturnDelay` 是松手后视线回正的等待时间 |
| 各动画速度 | `CONFIG.speeds`（`lampBreath / signFlicker / vehicle / people / particles / clockTime`）；车辆自身速度在 `buildVehicles()`，行人步速在 `buildPeople()` | `clockTime` 是海关钟起始时间（默认 21:47） |
| 辉光与画质 | `CONFIG.bloom.strength / radius / threshold`、`CONFIG.render.exposure / maxDprDesktop / maxDprMobile` | 如果画面发雾，先抬高 `bloom.threshold` 或降低 `strength`；低配设备可把 `maxDprDesktop` 设为 1.0 |
| 自动入场 | URL 加 `?enter=1` | 加载完成后约 1.1 秒自动进入 3D，适合录屏或投放 |

## 本地运行与构建

```bash
# 直接打开
open index.html

# 修改 src/ 后重新打包单文件
npm install
npm run build
```

构建脚本 `build.mjs` 做三件事：用 esbuild 把 Three.js 0.188 与 `EffectComposer / RenderPass / UnrealBloomPass / OutputPass` 打成压缩的 `dist/vendor.bundle.js`；把 `src/app-core.js`、`poster2d.js`、`world3d.js`、`main.js` 按顺序拼接为未压缩、带中文注释的应用代码；最后连同 CSS 一起内联进 `index.html`。

## 目录结构

```text
index.html            最终交付的单文件页面（GitHub Pages 入口）
src/
  template.html       页面 DOM 骨架
  styles.css          海报 UI、3D HUD、加载层与响应式样式
  app-core.js         配色 PALETTE、参数 CONFIG、工具函数、全局状态
  poster2d.js         2D 开场插画：五层 Canvas 场景与视差合成
  world3d.js          3D 世界：天空 / 地面 / 天际线 / 建筑 / 招牌 / 车辆 / 行人 / 粒子
  main.js             镜头路径、状态机、交互事件、主循环、自动降档
  vendor-entry.js     Three.js 与后处理打包入口
build.mjs             构建脚本
package.json
```

## 已验证

- 无头 Chrome（ANGLE Metal，Radeon Pro 5300）下以 `file://` 打开 `index.html`：无控制台错误、无外部网络请求。
- 1440×900、`deviceScaleFactor: 2`（实际 DPR 约 1.44）漫游帧率约 60 fps；390×844 手机竖屏与 844×390 手机横屏布局正常。
- 交互自动化测试通过：点击 / 滚轮 / 鼠标移动 / 键盘 Enter 入场、拖拽环视与惯性、滚轮缩放、双指捏合缩放（合成 PointerEvent）、双击与空格暂停、速度切换、回到插画、江畔折返。
