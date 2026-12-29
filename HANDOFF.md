# 驭境巡航 1.1.0 · 2026-12-29

## 当前总目标与验收标准

修复普通积水和手柄输入，保护旧存档，以可重复的事件排程隔离排行榜和幽灵，在网页与单文件离线版验证驾驶、回放、画质和持久化，完整依赖审计无高危项。

## 已完成改动清单

- `package.json`、`package-lock.json` 锁定 Vite 6.4.6、Playwright 和 playwright-core 1.66.1。新增 `ci`、`test:soak`，`.github/workflows/ci.yml` 接入安装、完整审计、构建、模拟与浏览器检查。仅更新了依赖声明与锁文件，当前工作区已安装版本见下。
- `src/events.ts` 的 Director.hint、start、finish 区分普通积水、风暴积水、碎片，记录事件时间和提示。`tsconfig.json` 开启 noFallthroughCasesInSwitch。`src/input.ts` 的 Input.read、resetPad 处理断连、切换设备、失焦和恢复。`src/main.ts` 在断开当前手柄时暂停并提示，保留系统键。
- `src/profile.ts` 的 decodeProfile、validRecording 和 `src/save.ts` 的 load、persist、importProfile、exportProfile 实现字段校验、旧键补齐、主存档备份、导入失败回滚、导出兼容幽灵。`src/sync.ts` 的 FolderSync 仅按用户操作读写已授权目录内的 Cruise-Horizon.json，写之前复查内容冲突。
- `src/schedule.ts` 的 conditionsKey、rankedKey、schedule 和 `src/save.ts` 的 eventSeed、selectSeed、submit、loadGhost、storeGhost 管理事件版本、时段、种子和榜单。`src/league.ts` 保留每站种子。`src/race.ts` 的 Race 构造、tick、settle 固定发车条件并记录轨迹、天气、换胎和分段。先保存成绩再写可选幽灵。
- `src/menus.ts`、`src/hud.ts`、`src/data.ts`、`src/panels.css`、`src/main.ts` 加入排程选择、旧榜、幽灵差值、字幕、声音提示与设置。`src/replay.ts` 的 attachReplay 和 `src/map.ts` 的 route 支持回放进度、事件跳转、区间播放与保存。
- `src/engine.ts`、`src/competition.ts`、`src/motion.ts` 拆分引擎启动、赛事参数和插值，更新 `src/camera.ts`、`src/challenges.ts`、`src/effects.ts`、`src/endurance.ts`、`src/vehicle.ts` 等引用。网页首发车才加载 Rapier，离线 HTML 继续内嵌。`src/performance.ts` 的 FrameBudget、`src/render.ts` 的 adapt 和 detail、`src/biome.ts` 的 populate、`src/reflection.ts` 的 update 控制画质降级和恢复。
- `scripts/tests.mjs` 接入 `tests/input.ts`、`tests/profiles.ts`、`tests/fairness.ts`、`tests/balance.ts`、`tests/performance.ts`。更新 `tests/incidents.ts`、`tests/events.ts`、`tests/browser.mjs`、`tests/modes.mjs`、`tests/scenery.mjs`、`tests/lap.mjs`，新增 `tests/benchmark.mjs`、`tests/soak.ts`。
- 已同步 `README.md`、`screenshots/brief.jpg`、`screenshots/forecast.jpg`、`dist/`、`驭境巡航.html` 和 `驭境巡航-源码与成品.zip`。

## 已运行验证与真实结果

- `npm run ci && npm audit --omit=dev` 正常退出。新锁文件完整与生产审计均为 0 个漏洞。原始审计有 1 个高危、1 个严重。构建和模拟使用本地旧工具链。60/60 原厂车圈、40 组道路、9,000 组排程、16 项事件、三档 AI 速度分布、存档及手柄回归通过。
- `npm run test:modes` 通过 90 场。`npm run test:soak` 加速模拟 1,991.84 秒，8 种天气，18,000 帧上限及完赛重载通过。
- `npm run test:browser -- modes`、`npm run test:browser -- file models`、`npm run test:browser -- scenery` 均通过。含文件导入导出、损坏恢复、模拟同步目录冲突、手柄重连、五图与六车、无 WebGL 2 提示和首屏无物理请求。高画质阴影尺寸 2048 → 1024 → 关闭 → 2048，反射宽 512 → 320 → 关闭 → 512，时间、里程、种子保持不变。
- `npm run test:lap`、`npm run test:lap -- branches`、`npm run test:lap -- strategy` 离线成绩依次为 01:32.883、01:51.375、01:32.992，均零罚时，含换胎 3 秒、分榜隔离、事件回放、片段编辑、保存与重载。
- `npm run test:browser -- benchmark`、`npm run test:browser -- benchmark software` 通过。Apple M5 在 1080p 三档约 60 FPS，SwiftShader 在 540p 三档约 4.2 / 1.3 / 1.1 FPS，软件渲染仅作压力对照。详见 README。
- 根目录和 dist 单文件相同。ZIP 132 项逐字节校验和 CRC 通过。沙箱报错 `Permission denied (1100)`，授权后已完成本机 Chromium 验证。仍有 Node 和 Rapier 的非阻断提示。
- 联网安装与隔离安装均被用户拒绝，报错摘要 `rejected by user`。已获准的仅锁文件更新和两项审计成功。实际构建及测试使用本机 Vite 6.4.3 和 Playwright 1.49.0，未在新版工具链或远程 CI 上运行。

## 未完成事项与下一步第一条指令

1. 仅在用户明确允许安装依赖后，使用新锁文件执行 `npm ci`，准备匹配的 Chromium。当前拒绝仍有效时不要重试安装。也可在已配置的 CI 中观察首次构建。
2. 新工具链可用后执行 `npm run ci` 与上述浏览器和整圈命令，若产物改变，重新同步离线 HTML 与源码包。
3. 需实体手柄、低端 GPU、真实同步目录和长时间连续渲染验证。新地图和赛事内容按需求在实机性能稳定后再扩展。

## 关键约束与已排雷结论

- 仅改本项目，不触碰上级项目。离线版无需任何外部资源。同步目录可选，传输由用户自己的云盘客户端负责，游戏不连接云服务。
- 旧版无种子成绩保留在历史榜，无匹配排程不能加载幽灵。修改地形、事件或天气算法导致不兼容时要升级 eventVersion。保存回放片段只改变播放区间。
- 切换手动画质保留 Race 和 Course，自适应仅调整视觉资源。测试用受控模拟时钟和模拟手柄。软件渲染的帧率不能代替实体低端 GPU 结果。
