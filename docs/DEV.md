# 开发与架构说明（DEV.md）

面向二次开发者。记录数据流、DOM 挂载点、客户端模块系统约定，以及开发本插件时
实际踩过、且极容易再犯的坑。

## 1. 数据流

```
workspaces.list (observable 快照)            uiSession.sessionStatus (observable Map)
  items[].workspaceId                          sessionId -> {
  items[].sessionIds[]                           running: boolean,
  archivedSessionIds[]                           pendingInteraction: 'approval'|'plan-review'|'question'|undefined,
                                                 completionUnread: boolean }
            │                                                  │
            └──────────────► computeStats() ◄──────────────────┘
                              按 workspaceId 聚合
                 { [workspaceId]: { total, running, review, unread } }
                                    │
                          paint(): MutationObserver + rAF
                                    │
                 注入 div.projectRow[data-row-key="workspace:<id>"]
```

订阅在常驻组件 `CountsBridge` 中完成（挂在 `shell.overlay`，`render` 返回 `null`，
React 不产生可见 UI）；可见 DOM 全部由命令式 `paint()` 直接写到侧边栏。

### 字段口径

- 总数：遍历工作区 `sessionIds`，跳过在 `archivedSessionIds` 中的 id。
- 运行：`statusMap.get(id)?.running === true`。
- 待审核：`statusMap.get(id)?.pendingInteraction != null`。该字段是当前等待用户处理的
  最高优先级交互，取值 `'approval' | 'plan-review' | 'question'` 或 `undefined`。
- 未读（未处理）：`statusMap.get(id)?.completionUnread === true`。
  这是 DSH 内置的「会话在主视图之外运行完成、尚未确认查看」标记，打开会话后清除。
  注意：会话实体 `sessions.list.byId[id]` 顶层只有 `running`，**没有** unread 字段，
  未读只能从 `uiSession.sessionStatus` 取。

### 关键 observable 快照形状

- `ctx.get('workspaces').list.getSnapshot()`：
  ```ts
  { items: Array<{ workspaceId: string, path: string, title: string,
                   sessionIds: string[], createdAt: number, updatedAt: number }>,
    archivedSessionIds: string[], pinnedSessionIds: string[],
    state: 'idle', phase: 'ready', error?: any }
  ```
- `ctx.uiSession.sessionStatus.getSnapshot()`：`Map<string, SessionStatusEntry>`。

## 2. 为什么用 DOM 增强

侧边栏在 `sidebar.workspaces` 下只为**会话行**提供插槽：

- `sidebar.workspaces.session.row.action`
- `sidebar.session.row.leading` / `.trailing` / `.hover`
- `sidebar.workspaces.directoryFlow`

**工作区文件夹标题行没有任何插槽**，所以无法用声明式 slot 装饰，只能增强 DOM：

- 行：`div.projectRow[data-row-key="workspace:<workspaceId>"]`（`role=treeitem`）。
- 行内：`span.folder`（图标）/ `span.chevron` / `span.projectText > span.title` /
  `span.rowActions`。
- class 是 CSS-module 哈希（如 `xxx_projectRow`），因此**用属性包含选择器**
  `[class*="rowActions"]`、`[class*="projectText"]`，不要写死哈希。
- 「未分组」桶也匹配 `data-row-key^="workspace:"`，但其 workspaceId 不在 stats 中，
  `paint()` 中 `if (!s) continue` 自然跳过。
- 列表是虚拟滚动 + 折叠水合，行节点会频繁增删：用 `MutationObserver(body, subtree)`
  配合 `requestAnimationFrame` 合并，再加一个 2s 定时兜底重绘。

## 3. 客户端模块系统约定

- 插件 client 半通过 `window.__ModuleLoader__.load({ id, factory })` 注册；
  factory 返回 `{ name?, inject:[服务名], apply(ctx) }`。
- 平台能力经 **cordis 服务注入**：`slots`、`uiSession`、`workspaces`（factory 返回
  对象的 `inject`）。React/jsx 经 `require('react')`（静态种子模块）。
- 静态种子模块仅：`react`、`react/jsx-runtime`、`react-dom`、`react-dom/client`、
  `@deepseek-ai/cordis`、`zod`、`@tanstack/react-virtual` 及几个
  `@deepseek-ai/dsh-client-*`。**没有**裸的 `styles` / `host` / `console`。
  不要在 factory 顶层引用未定义标识符（如裸 `styles`），否则 factory 抛错、整条
  combo 加载失败且错误可能被 immediately 预取静默吞掉。
- 注册常驻组件：
  ```js
  ctx.slots.inject('shell.overlay', () =>
    ctx.slots.register({ name: 'shell.overlay', id: 'workspace-folder-counts', order: 50 }, Comp))
  ```

## 4. 必须牢记的坑（都实际踩过）

### 4.1 package.json 的 `dsh.client.inject` 填「包名」，不是服务名

存在两套 inject，含义完全不同：

| 位置 | 填什么 | 本插件取值 |
| --- | --- | --- |
| `package.json` → `dsh.client.inject` | **依赖的客户端 bundle 包名**（决定 combo 分组/加载顺序） | `@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-ui-session`、`@deepseek-ai/dsh-api-workspace-controller` |
| factory 返回对象的 `inject` | **cordis 服务名**（运行时注入到 ctx） | `['slots','uiSession','workspaces']` |

把服务名误填进 `dsh.client.inject` 会污染模块 combo 依赖图，表现为整条
`/plugins/??...` 请求 **404**、`web boot: 1 entry did not activate / import failed`。
（可参照内置 `dsh-archived-delete` 的 package.json，它在 client.inject 里列包名。）

### 4.2 useSyncExternalStore 的 getSnapshot 会丢 `this`

裸传引用会因内部 `this` 为 undefined 报错：

```
TypeError: Cannot read properties of undefined (reading 'refreshSnapshot')
  at getSnapshot ... at Object.useSyncExternalStore
```

必须用闭包包一层绑定 this：

```js
const subscribeStore = store => l => store.subscribe(l)
const snapshotOf     = store => () => store.getSnapshot()
useSyncExternalStore(subscribeStore(store), snapshotOf(store))
```

### 4.3 旋转环不要用 radial mask / conic 挖洞

最初用 `conic-gradient` + `mask: radial-gradient(...)` 镂环洞，在该侧边栏渲染环境里
mask 不生效，退化成**整块实心圆背景**。改为纯 `border` 方案：底环一圈灰 border，
旋转弧只设 `border-top-color` 后整体旋转，中心天然透明，兼容性最好。

### 4.4 悬浮浮层：挂 body 的 fixed 单例，别嵌在徽章里

自定义提示若放在普通流里会常驻显示成"一堆字"。早期版本用徽章内
`position:absolute` + `:hover` 淡入，但浮层处在侧边栏的层叠/裁剪上下文里：
侧边栏滚动容器有 `overflow`、父行形成 stacking context，`z-index:80` 只在同级生效，
结果浮层上方被相邻行/容器**裁掉一截**。

现方案（`client.js`）：
- 全文档**一个**浮层 `div#wfc-pop`，懒创建后 `appendChild(document.body)`，
  `position:fixed; z-index:2147483647`，彻底脱离侧边栏 overflow 与层叠上下文，绝不被遮挡。
- 每个徽章根 `mouseenter` 起 90ms 定时器（`HOVER_DELAY`，远快于原生 title 的 ~0.5–1s），
  `mouseleave` 立即收起；用 enter/leave（不冒泡子节点）避免在胶囊间移动时抖动。
- 显示时 `badge.getBoundingClientRect()` 算位置：水平居中于徽章、置于其上方 6px，
  并 clamp 到视口内（左右各留 6px，顶部不足时退到顶边内）。
- 滚动 / resize 用 capture 监听（侧边栏是内部滚动容器，需 `useCapture:true`）实时跟随；
  paint 时若发现当前徽章已被虚拟列表回收则立即 `hidePop()`；effect 清理时也 hide。
- 浮层文本由 `badge._wfcStats` 填充（每次 paint 更新），四项恒列，含 0。

### 4.5 调试期 404 的 rev 是旧版本

client 组合 URL 带内容哈希 `&rev=xxxx`。改文件后旧页面残留的旧 rev 404 属正常历史
请求；判断"当前版本是否真的失败"要以 host 端 `clientModules` graph 中的当前 rev 为
准（当前版本能正常显示徽章即说明已激活）。

## 5. 本地校验

```bash
node --check client.js   # 语法
node --check index.js
```

无构建步骤。查看内置包源码：

```bash
# app.asar 路径示例（Windows）：D:\programs\DSH\resources\app.asar
node tools/asar.cjs <app.asar> list
node tools/asar.cjs <app.asar> extract "dsh/node_modules/@deepseek-ai/<pkg>/package.json"
```

> 工具必须用 `.cjs` 后缀：本包 `package.json` 声明了 `"type":"module"`，
> `.js` 会被当作 ESM，而该工具使用 CommonJS `require`。

## 6. 可调参数（client.js 顶部常量与 CSS）

- `REPAINT_INTERVAL`：兜底重绘间隔（默认 2000ms）。
- 环：`.wfc-ring` 20px、border 2px；`@keyframes wfc-spin` 1s/圈。
- 颜色主题变量：`--wfc-run`（运行绿，成功色）、`--wfc-review`（待审核橙，#f59e0b）、
  `--wfc-unread`（未读蓝，强调色），以及各 `--dsw-alias-*`；改配色优先改 CSS 变量。
  橙、蓝胶囊均刻意低饱和（底色 ~14% 透明），如需更低调可进一步降低 alpha。
- 显示策略：仅总数恒显；运行环 / 待审核 / 未读计数为 0 时不渲染（见 `badgeHtml`），
  以节省侧边栏横向空间。
- 浮层：`#wfc-pop` 为挂 `<body>` 的 `position:fixed` 单例（见 4.4），选择器必须用 `#`；
  悬停延迟 `HOVER_DELAY`（90ms）。
