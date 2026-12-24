# DSH 工作区侧边栏计数插件 —— 竞品调研与改进方向

> 调研日期：2026-12-24
> 调研对象：[dsh-workspace-folder-counts](https://github.com/hui6xin/dsh-workspace-folder-counts)（v0.1.1，本项目）
> 数据源：DSH Market 官方目录（`~/.dsh/dsh-market/catalog-served/v1/92740845580e564c.json`，318 个插件全量扫描）

---

## 1. 本项目现状（v0.1.1）

**定位**：在侧边栏每个「工作区 / 文件夹」标题行上显示四组计数胶囊。

**UI 形态**（从左到右，仅展示 >0 的项）：

| 胶囊 | 颜色 | 数据来源 | >0 时显示 |
|---|---|---|---|
| 总数 | 灰 | 该工作区下未归档、非 blank 的会话数 | 始终显示 |
| 运行中 | 绿旋转环 | `st.running === true` | ✓ |
| 待审核 | 橙 | `st.pendingInteraction`（审批/计划评审/提问） | ✓ |
| 未读 | 淡蓝 | `st.completionUnread === true` | ✓ |

**实现方式**：挂载 `shell.overlay` 常驻 slot，React 只订阅数据（render 返回 null），通过 MutationObserver 直接把徽章 DOM 注入到侧边栏行（锚点 `[data-row-key^="workspace:"]`）。

**技术要点**：
- 不依赖 `index.js` host 端，纯 client 模块
- 数据源：`ctx.workspaces.list` + `ctx.uiSession.sessionStatus`
- 锚点用 `data-row-key` 属性（0.2.2-rc.2 起 CSS Module 类名哈希格式变化，类名不再稳定）
- 已修复「默认工作区无对话仍显示 1」的 bug（blank 占位会话从总数中剔除）

---

## 2. DSH Market 同类插件全景

扫描全目录后，与「工作区行显示状态/计数」相关的插件共 **60+ 个**，按功能维度分四类：

### 2.1 状态指示类（与本插件最直接竞争）

| 插件 | 作者 | ★ | ↓ | 核心功能 | 与本插件差异 |
|---|---|---|---|---|---|
| **dsh-workspace-status** | Stijnus | 1 | 3671 | 侧边栏工作区行彩色状态标记（等待处理/运行中/刚完成），按工作区聚合，置顶会话通知 | 只显示三态圆点，不显示数字；有通知面板 |
| **dsh-workspace-status-board** | CYF736222347 | 4 | - | 工作区按「需介入→执行中→已完成」排序的状态看板 | 改排序逻辑，不是计数 |
| **dsh-workspace-running-tasks** | 60liulin60 | 1 | - | 行首图标换旋转环/警示点；有任务的工作区自动排前 | 纯图标，不显示数字 |
| **dsh-workspace-activity** | charliesbyte | 0 | 304 | 工作区行下会话运行时转圈，停止后短暂保留已完成标记 | 只有运行态，无数字 |
| **dsh-plugin-busy-workspace** | baifagg | 3 | 1006 | 含待处理会话的工作区按紧急度排到最前，状态竖条/底色/标题着色 | 改排序+着色，不显示数字 |
| **dsh-workspace-tree-status** | ramwin | 0 | 710 | 工作区树每行前显示聚合状态点（等输入/刚完成/运行中），父目录自动汇总嵌套状态 | 三态圆点，无数字；支持嵌套汇总 |

**竞品共性**：都用**彩色圆点/色条/图标**表示状态，**没有任何一个显示数字计数**。本插件是 Market 上唯一在工作区行显示「总数+运行+待审+未读」四组数字的。

### 2.2 排序/置顶层（本插件曾尝试但回滚）

| 插件 | 作者 | ★ | 核心功能 |
|---|---|---|---|
| dsh-awesome-workspace-ux | doubleLLL3 | 2 | 工作区按最近活动排序，置顶对话区，远程工作区色条 |
| dsh-workspace-manager | Aeroscis | 1 | 刚发消息的工作区升到「第一个非运行工作区」之上，一键整理空工作区 |
| dsh-workspace-organizer | zihangii | 0 | 哪个工作区刚收到新对话就自动排到最上 |
| dsh-workspace-cake | guhanfei-ai | 0 | 运行中呼吸+未读标记+最新发言自动上浮 |
| dsh-pin-workspaces | Witty-Ming | 0 | 悬停图钉按钮置顶 |

**关键教训（本插件踩过的坑）**：
> DSH 侧边栏是 **React 虚拟列表**，会话行和工作区行是**同一父容器下的兄弟节点**（非父子）。任何用 `appendChild` 移动工作区行 DOM 的操作，都会把原本紧跟其后的会话行甩到列表末尾。这就是为什么 `dsh-workspace-running-tasks` 等竞品只改图标/色条，**不做 DOM 重排**。

### 2.3 计数/筛选类

| 插件 | 作者 | ★ | 核心功能 |
|---|---|---|---|
| **dsh-workspace-session-filter** | shijiewang | 2 | 侧边栏底部独占一行四个筛选 chip（运行中/等你确认/有未读/今日更新），**按钮文字后面跟命中数量** |
| dsh-workspace-manager | zhenyu-24 | 0 | 树形表格，支持未归档会话计数列 |
| dsh-workspace-pager | GeraltLolo | - | 从「工作区」标题打开分页选择器列出全部工作区及会话 |

**最接近的竞品：`dsh-workspace-session-filter`**
- 在侧边栏底部显示四个筛选 chip，每个 chip 后面跟**命中数量**
- 但它是**全局统计**（所有工作区加总），不是按工作区分组
- 本插件是**按每个工作区分别显示四组数字**，粒度更细

### 2.4 视觉美化类（与本插件的胶囊视觉竞争）

| 插件 | 作者 | ★ | 核心功能 |
|---|---|---|---|
| dsh-better-workspace | KannaKuron | 58 | 层级树、`/` 虚拟分组、行右键外观自定义（颜色/发光/字重/图标） |
| dsh-workspace-optimize | akilonewbility | 2 | 颜色高亮、收藏、状态指示、系统通知 |
| dsh-workspace-tints | Veduis | 0 | 每工作区分配稳定冷暖色调，会话完成未读时整行染绿 |
| dsh-workspace-categories | burningg | 4 | 自定义分类、三层字号/文字颜色/底色调节 |

---

## 3. 竞品比我们多的功能（按价值排序）

### P0 — 用户明确想要但我们没有的

| 功能 | 谁在做 | 价值 | 实现难度 |
|---|---|---|---|
| **按紧急度自动排序工作区** | dsh-plugin-busy-workspace / dsh-workspace-status-board | 用户能一眼看到「哪个工作区需要我」 | 🔴 高（React 虚拟列表，DOM 重排会破坏会话归属） |
| **设置入口在插件管理页面** | 所有正规插件 | 用户期望开关在原生 UI，不是悬停浮层的⚙ | 🟡 中（需要 host Config schema + wire view 到浏览器） |
| **嵌套工作区状态汇总** | dsh-workspace-tree-status | 父目录自动汇总子工作区的运行/待审数 | 🟢 低（数据层已有 sessionIds 树，前端聚合即可） |

### P1 — 有了体验提升明显

| 功能 | 谁在做 | 价值 |
|---|---|---|
| **未读计数带「点击清除」** | dsh-workspace-radar（通知卡） | 未读数字不是死的，点一下标记已读 |
| **运行中数字带「点击停止」** | dsh-workspace-ranswork（卡片可停止） | 不用展开会话就能停掉跑飞的任务 |
| **悬停浮层显示最近一条会话标题** | dsh-workspace-radar（会话雷达） | 光看数字不知道是哪个任务在跑 |

### P2 — 锦上添花

| 功能 | 谁在做 |
|---|---|
| 数字>99 时折叠成 99+ | （通用 UI 惯例，我们没做） |
| 待审数带「审批类型拆分」（approval/plan-review/question 三个小数字） | 我们只有一个合并的橙胶囊 |
| 深浅色主题下数字对比度自适应 | 已做（走 CSS 变量） |

---

## 4. 我们比竞品多的（护城河）

1. **唯一显示四组数字的**：Market 上 60+ 个工作区增强插件，只有我们显示「总数/运行/待审/未读」具体数字，其他全是圆点/色条/图标
2. **纯 client 模块**：不需要 host 端服务，不写 cordis.patch.yml 配置，装即用
3. **锚点稳定**：用 `data-row-key^="workspace:"` 而非 CSS Module 类名，跨 DSH 版本（0.2.2-rc.2 → 0.3.0）不失效
4. **已修 blank 占位 bug**：默认工作区无对话时正确显示 0，这是很多同类插件没处理的边界情况

---

## 5. 下一步建议（不踩坑）

### ✅ 可以安全做的

1. **嵌套工作区状态汇总**（P0）
   - 数据层：`ctx.workspaces.list` 的 `items[i].sessionIds` 已经是扁平的，但 `wsSnap.items` 有父子关系
   - 前端：遍历子工作区的数字，累加到父工作区徽章上（比如父行显示「运行 2」表示子树共 2 个在跑）
   - 风险：🟢 纯读数据聚合，不改 DOM 结构

2. **数字折叠 99+**（P2）
   - `if (n > 99) html = '99+'`
   - 风险：🟢

3. **悬停浮层显示最近会话标题**（P1）
   - 从 `ctx.sessions.list` 取该工作区最近一条会话的 `title`
   - 风险：🟡 需要确认浮层在当前版本还存在（v0.1.1 有浮层，已确认）

### 🔴 不要做的（踩过坑）

1. **autoPin DOM 重排置顶**：会把会话行甩到列表末尾（React 虚拟列表兄弟节点问题）
2. **hideEmpty `display:none` 隐藏空工作区行**：边界情况下会话行的工作区归属会失效
3. **悬停浮层右下角⚙设置按钮**：位置太偏，用户点不到；设置应该走 DSH 插件管理页面原生 UI

### 🟡 需要先调研 API 再做的

1. **设置入口迁移到插件管理页面**：需要搞清楚 DSH 的 **wire view / ctx.expose** 机制，把 host Config 推到浏览器
2. **未读数字点击清除**：需要查 `ctx.sessions` 是否有 `markRead(sessionId)` 之类的方法

---

## 6. 参考链接

- 本项目：https://github.com/hui6xin/dsh-workspace-folder-counts
- DSH Market 目录：`~/.dsh/dsh-market/catalog-served/v1/`
- 最接近竞品：
  - `dsh-workspace-session-filter`（shijiewang）— 全局筛选 chip + 命中数
  - `dsh-workspace-status`（Stijnus）— 三态彩色圆点 + 置顶通知
  - `dsh-workspace-tree-status`（ramwin）— 嵌套树状态点聚合
  - `dsh-plugin-busy-workspace`（baifagg）— 紧急度排序 + 状态着色
