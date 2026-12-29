# 驭境巡航 · 地形、赛道动态与光影验收

## 当前总目标与验收标准

最新要求是把雪山、树木、湖泊和其他自然环境调整为写实风格。五图保留原有驾驶、分路、水底和赛事机制，单文件可离线启动，中高画质有随视角变化的水面倒影和随车阴影。

五个场地正反向都有起伏、能实际驶入和驶出的水底路基、可独立选择的分路和限时捷径，正式赛事与自由探索每局抽取 1～3 个会改变驾驶或奖励的事件，离线版可正常完赛、计分与存档。

## 已完成改动清单

- 2026-12-29 续接验收时发现原场景测试只检查阴影贴图是否存在。新增 `src/coachwork.ts` 的 shadowHull，按六车各自的风挡、车顶与前后悬截面生成投影轮廓。`src/model.ts` 的 Model 构造和 place 同步车身俯仰与侧倾，允许车身接收树影。`src/render.ts` 与 `src/marshals.ts` 区分玩家、对手、安全车及幽灵，幽灵和低画质跳过车身投影。
- `src/landscape.ts` 的 light 统一天空、日照和水面高光方向。`src/render.ts` 的 capture 在时段或天气切换时清除上一帧的倒影。`src/reflection.ts` 的 LakeReflection.update 校正主菜单和车库镜头的水平偏移，视野显著变化、出水或驶离隧道时刷新倒影。
- `src/main.ts` 的画质选择改为使用当前 Race 和 Course 重建显示资源，暂停时即可生效。`tests/scenery.mjs` 新增实际像素、镜像投影、时段切换、幽灵与驾驶舱检查，`tests/browser.mjs` 新增暂停切换画质的生产包检查。同步 README.md、screenshots/、dist/、驭境巡航.html 和驭境巡航-源码与成品.zip。以下为前次交接的环境与赛道功能。

- `src/biome.ts` 的 wilderness 用多尺度山脊、分层岩面、坡向积雪和道路净空生成地表。populate、spray 和 rockGeometry 使用实际地面高度放置树干、枝叶、岸草、碎石，按画质调整实例数。
- 新增 `src/reflection.ts` 的 LakeReflection.update，镜像相机使用水平裁剪面与独立渲染目标，排除车和水面自身。`src/water.ts` 的 waterSurface、terrain 共享水深图并混合波纹、镜面反射、岸边透光和水下色调。
- `src/landscape.ts` 的 coast、light 替换旧的几何体山林，调整大气、路面和日光。`src/render.ts` 的 Renderer.build、draw 管理阴影、反射更新和资源释放。
- `tests/scenery.mjs` 扩展五图场景、画质、植被、阴影与反射检查。更新 README.md、screenshots/environment.jpg 和场景截图，重建 dist/、根目录离线 HTML 和 ZIP。以下为同会话此前完成的地形与事件改动。

- `src/routes.ts` 的 layout、section、elevation 和 branchHeight 定义每图分叉、汇流及高程。`src/course.ts` 的 Course.at、line、locate、bounds、surfaceAt 实现共享里程与独立路基，含水底与积水两种接触材料。
- `src/roadMesh.ts` 的 buildRoad、`src/water.ts` 的 terrain 与 waterSurface 以及 `src/landscape.ts` 的 Landscape 生成路面、分支标线、桥墩、路牌、隧道、湖岸和水面，处理日落、停电与水下灯光。`src/model.ts`、`src/camera.ts`、`src/render.ts`、`src/effects.ts`、`src/audio.ts` 处理对手车轮随坡、相机、车灯、水下视听和粒子。
- `src/vehicle.ts` 的 Vehicle.step 与 limitSpeed 处理低速爬坡、水阻、路面抓地、临时换胎、氮气和护栏。`src/race.ts` 的 Race.tick、traffic、holdOrder、contact、service、settle 管理对手路线、重启、损伤及 XP。
- `src/events.ts` 的 plan 和 Director 管理 16 项可复现事件、计时与奖励。`src/marshals.ts` 的 Marshals 绘制安全车、提示与障碍。`src/data.ts`、`src/input.ts`、`src/main.ts` 加入氮气和临时换胎。`src/save.ts` 独立保存新版路线幽灵。
- `src/hud.ts`、`src/map.ts`、`src/menus.ts`、`src/panels.css` 更新了分路地图、海拔线、水深、坡度、赛事动态、暂停与结算。
- `tests/terrain.ts`、`tests/incidents.ts`、`tests/scenery.mjs`、`tests/browser-engine.ts` 为新增用例。`scripts/tests.mjs`、`tests/browser.mjs`、`tests/events.ts`、`tests/checks.ts`、`tests/pilot.ts`、`tests/replay.ts`、`tests/lap.mjs` 接入分路与固定种子回放。同步更新 README.md、screenshots/、dist/、驭境巡航.html、驭境巡航-源码与成品.zip。

## 已运行验证与真实结果

- 2026-12-29 光影修复后执行 `npm run build` 和 `npm test` 通过。60/60 原厂车圈、40/40 线路无接触、9,000 组随机排程、全部 16 个事件，赛事及学院结果为 issues []。
- `npm run test:browser -- scenery` 通过 33 个场景。固定画面启用车影后变暗像素由修复前的 0 增至 80,754，黄昏切夜间的首帧倒影亮度从 84 降至 10。偏心镜头投影误差从 0.648 降至 1e-13 以下。像素结果会随运行环境略有浮动。
- `npm run test:browser -- file models` 通过。离线加载、六车、五图、改键、存档、摄影、WebGL 2 缺失提示均验证。暂停切换低、高、中画质后，阴影贴图依次关闭、2048²、1024²，512×288 倒影仅在中高画质启用，计时与事件安排保持不变。Apple M5 的 1080p 中画质短测约 60 FPS，非全图性能保证。
- `npm run test:lap` 离线主线 01:28.408、深 7 米、零罚时。含无碰撞挑战、隧道停电、临时黄旗。`npm run test:lap -- branches` 离线分路圈 01:42.717、深 8 米、零罚时，按顺序驶入潜航道、限时捷径、云岭高架。两次均验证个人最佳、排行榜、解锁与幽灵重载。
- 根目录与 dist/ 单文件相同，ZIP 通过 CRC 校验，83 个条目与工作区逐字节一致。沙箱曾报 `listen EPERM` 和 Chromium `Permission denied (1100)`，本机授权后均通过。没有未解决的测试失败。Node 和 Rapier 仍会显示弃用或实验性提示。

## 未完成事项与下一步第一条指令

本轮验收和交付已完成，没有待修复项。后续有新画面要求时，先看 screenshots/environment.jpg、README.md、src/biome.ts、src/reflection.ts、src/landscape.ts 和 src/water.ts，再执行 `npm run test:browser -- scenery` 建立对照。若修改画面或交互，重新构建并跑上方浏览器测试，随后同步根目录离线成品和 ZIP。

## 关键约束与已排雷结论

- 车体投影使用简化封闭轮廓，不单独模拟细小饰件。暂停切换画质会重新生成视觉资源，清除已有的可见轮印与飘散粒子，保留车辆、赛道物理和比赛进度。不能为切换画质而重建 Race。
- 写实风格来自程序化几何、纹理和光照，不依赖在线素材。水面倒影采用降分辨率分帧渲染，低画质不启用。切换场景需释放深度纹理和方向光阴影。不要将车辆加入倒影渲染，避免额外开销。

- 只改本项目，保留上级仓库的现有状态。离线成品不得依赖联网。存档沿用已有车辆、经验、调校与排行榜，避免在新路面重放旧高度的幽灵。
- 水底沿铺设的赛道行驶，保持接地。驾驶学院使用固定课程。事件选择由每局种子决定，回放测试须固定浏览器与物理模拟的同一种子。
- 分支是共享圈进度的独立路面，不能通过回退、重置、关闸或切换车道跳过里程。避免把实车平面行驶距离直接用作分支圈数进度。
