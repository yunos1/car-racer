# 驭境巡航 1.2.0 · 2026-12-29

## 当前总目标与验收标准

完成普通驾驶去侧滑、左右转向提速、加载与卡顿优化、减少重复提示、降低天气切换频率，并验证离线版及网页可驾驶、完赛、存档和回放。

## 已完成改动清单

- src/vehicle.ts 的 Vehicle.step、limitSpeed、bump、applyBoost 直接在车身坐标系内以 120 Hz 计算运动。普通驾驶约束横向速度，src/challenges.ts 的 Challenges 只为漂移大师、特技挑战启用侧滑。src/race.ts、src/main.ts 接入新运动模型，移除旧 src/engine.ts。src/audio.ts 和 src/effects.ts 使用 Vehicle.skid。src/input.ts 的 forTick 处理渲染帧之间的短按，src/camera.ts 的 Rig.follow 缩短跟随延迟。
- src/render.ts 的 Renderer.build、car、capture、resize 和 draw 复用场景及车辆，减少反射、阴影和静态菜单重绘。src/performance.ts 的 FrameBudget 提前响应持续低帧率。src/art.ts 的 tileScenery 及 src/biome.ts、src/water.ts、src/model.ts、src/landscape.ts 实现软件渲染降级及赛道复用。src/map.ts 缓存小地图底图。
- src/data.ts、src/hud.ts、src/menus.ts、src/race.ts、src/strategy.ts、src/main.ts 调整灵敏度、字幕、HUD 更新和罚时提示。src/weather.ts 的 Forecast、Atmosphere，src/endurance.ts 与 src/challenges.ts 统一天气节奏。src/schedule.ts 使用 V2 排程，src/profile.ts 与 src/save.ts 保留旧版幽灵的导入导出，src/menus.ts 分开显示旧成绩。
- package.json、package-lock.json、vite.config.ts、scripts/offline.mjs、scripts/tests.mjs、THIRD_PARTY.txt 更新依赖、打包和跨平台命令。删除不再使用的 tsconfig.test.json、tests/browser-engine.ts。tests/ 下新增 handling.ts、launch.mjs、startup.mjs、responsiveness.mjs，更新车辆、赛事、天气、存档兼容和浏览器测试。
- README.md、screenshots/brief.jpg、screenshots/forecast.jpg、screenshots/pit-strategy.jpg、screenshots/time-gates.jpg、dist/、驭境巡航.html、驭境巡航-源码与成品.zip 已同步。

## 已运行验证与真实结果

- npm run build、npm test、npm run test:modes、npm run test:soak 全通过。覆盖 168 组操控、60/60 原厂车圈、40 组道路、9,000 组事件、90 场挑战。长时模拟 1,987.63 秒、8 种天气、18,000 帧上限及重载通过。
- npm run test:browser -- file models、npm run test:browser -- file quick、npm run test:browser -- modes、npm run test:browser -- scenery 均通过。最初场景测试因拦截页面触发 ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS，改由 Vite 同源中间件提供页面后通过。
- npm run test:lap、npm run test:lap -- branches、npm run test:lap -- strategy 回放完赛均为零罚时。换胎耗时 3 秒，支路包含潜航道、限时捷径和云岭高架。
- npm run test:startup 与 npm run test:responsiveness，GTX 1650 在 1080p 下发车首帧中位数由 1813 ms 降至 152 ms，重开由 1780 ms 降至 85 ms。180 帧起步样本新旧均为 60 FPS。SwiftShader 软件渲染在 960×540 窗口的 32 帧样本由 0.8 FPS 至 6.2 FPS，仍不流畅。
- 单文件从 3,173,328 降至 753,867 字节。根目录和 dist 文件相同，压缩包 132 个文件逐一校验一致。根目录成品三次启动、发车与重开通过。git diff --check（排除生成 HTML）通过。

## 未完成事项与下一步第一条指令

五项体验改动与本机验收均已完成。下一次如有具体设备的卡顿反馈，先在该设备运行 npm run test:responsiveness，记录渲染器、分辨率和帧间隔，再按反馈排查。尚未做实体手柄和多设备测试。

## 关键约束与已排雷结论

仅在当前项目内开发，不触碰上级项目。Node 20.16、Vite 6.4.6、Playwright 1.66.1 使用已安装依赖及系统 Chrome，未重新安装依赖，也未执行联网审计。Three.js 是唯一直接运行依赖。原有 node_modules 可能还保留旧版物理包，成品不再包含它。不要覆盖原有按键与灵敏度配置。成绩与幽灵按排程版本隔离。硬件帧率和软件渲染压力测试应分开看。
