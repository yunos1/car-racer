# 驭境巡航 1.3.0 · 2026-12-29

## 当前总目标与验收标准

五种驾驶视角稳定，移除车胎设定与换胎流程，连续选图与准备赛道时允许改选和返回，网页与断网单文件均可驾驶、完赛、存档和回放。

## 已完成改动清单

- src/camera.ts 的 Rig.follow、Follower.step 使用渲染插值位置、局部道路平均方向、限速阻尼和横向缓冲，隔离车身侧倾、悬挂、刹车和速度变焦。默认开启固定地平线，跳台不带动镜头。近追尾根据保存的 FOV 为高车身预留空间。src/data.ts、src/menus.ts、src/main.ts、src/render.ts、src/effects.ts 接入五档视角、驾驶舱和后视镜共用姿态、赛前选择和保存选项。
- 移除 src/tires.ts、src/strategy.ts、src/strategyUI.ts、tests/strategy.ts 和不再适用的策略截图。src/vehicle.ts、src/course.ts、src/runningGear.ts、src/events.ts、src/endurance.ts、src/challenges.ts、src/powerups.ts、src/hud.ts、src/input.ts、src/panels.css、src/menus.ts、src/race.ts 清除选胎、胎耗、换胎、进站策略与相关操作。路面和积水继续影响抓地，轮毂外观和临时维修事件保留。src/raceWeather.ts、src/weatherUI.ts 独立处理预报和天气展示。src/profile.ts、src/save.ts、src/schedule.ts、src/replay.ts 忽略旧配置中的轮胎字段，按 V3 记录新成绩，兼容旧版幽灵。
- src/course.ts 的 centerline 和 src/menus.ts 的 preview 缓存中心线与简报图。src/map.ts 维护小地图底图。src/venues.ts 的 Venues 管理当前及一个备用场景、分批准备、取消与 Worker 失效回退。src/heightfield.ts 的 fieldPlan、buildField 和 src/terrain.worker.ts 在内嵌后台线程计算地形并转移数组。src/art.ts、src/biome.ts、src/landscape.ts、src/roadMesh.ts、src/water.ts 分批生成和合并场景，护栏立柱与桥墩使用实例化。src/render.ts 的 preload 分批上传贴图和模型，src/reflection.ts 重置反射状态。src/main.ts 的 show 在简报、联赛和学院等待正确场景并支持返回。src/panels.css 对软件渲染关闭菜单背景模糊。
- tests/camera.ts、tests/stability.ts、tests/maps.mjs、tests/weather.ts、tests/browser.mjs、tests/modes.mjs、tests/scenery.mjs、tests/lap.mjs、tests/replay.ts、tests/profiles.ts、tests/fairness.ts 和车辆与赛事测试已更新。scripts/tests.mjs、package.json、package-lock.json、.github/workflows/ci.yml、README.md、screenshots/、dist/、驭境巡航.html、驭境巡航-源码与成品.zip 同步至 1.3.0。

## 已运行验证与真实结果

- npm run build、npm test、npm run test:modes、npm run test:soak 均通过。覆盖 168 组操控、60/60 原厂车圈、40 组路线、9,000 个事件排程、90 场挑战。加速长测 1,986.73 秒，8 种天气，18,000 帧上限、完赛和重载通过。
- node --import tsx tests/camera.ts、tests/stability.ts 和 tests/profiles.ts 已分别复测。30/60/120 FPS 方向微调模拟中最大摆角约 1.63° 降至 0.40°，横移由 6 cm 降至 1.7 cm。默认地平线俯仰变化接近零，平路跳台额外抬升从 1.60 m 降到 0，90 组窄视野跳台车顶均在画面内。
- npm run test:browser -- file models、npm run test:browser -- file quick、npm run test:browser -- modes、npm run test:browser -- scenery 通过。npm run test:lap 和 npm run test:lap -- branches 均零罚时，分别用时 87.98 秒和 100.88 秒。成绩、幽灵、回放片段与旧存档迁移通过。
- node tests/maps.mjs 驭境巡航.html 在 GTX 1650、1080p 中画质下连续切图 15 次，点选到下一帧中位数 16.6 ms，最慢 18 ms。首次立即进雪原 586 ms，再进 28 ms，预留 1.5 秒后进峡谷、雨林、盐原分别 97/77/56 ms。取消和改选均通过。node tests/maps.mjs --no-worker 和 node tests/maps.mjs --software 通过。
- node tests/startup.mjs 驭境巡航.html 连续三次断网启动、发车、重开通过。node tests/responsiveness.mjs 驭境巡航.html 采集 180 帧平均 60 FPS，P95 为 17 ms。SwiftShader 960×540 窗口只有 6.8 FPS，仍明显卡顿。根目录离线版 786,718 字节，与 dist 一致。git diff --check（排除生成的 HTML）通过。

## 未完成事项与下一步第一条指令

此次三项需求均已实现并完成本机自动验证。未做实体手柄和跨设备试驾。若继续收到具体设备的眩晕或卡顿反馈，先运行 node tests/responsiveness.mjs 驭境巡航.html 与 node tests/maps.mjs 驭境巡航.html，记录渲染器、视角、地图及复现路段，按对应场景补充测试。

## 关键约束与已排雷结论

限当前项目，不改用户既有改键、转向灵敏度与视野角。保留旧版幽灵导入导出，禁止将旧榜与 V3 混排。完整离屏场景预渲染曾使菜单停顿接近 300 ms，已撤掉，改为分批上传数据。后台线程与同步回退共用地形算法。初次切换新赛道仍有资源准备时间，软件渲染与硬件数据应分开看。自动测试只能量化相机运动，无法保证个人无眩晕。源码与成品包只含项目代码、成品、截图、构建配置和文档，不含依赖目录、本机测试缓存和交接文件。
