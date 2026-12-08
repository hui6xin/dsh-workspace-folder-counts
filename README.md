# dsh-workspace-folder-counts

> DeepSeek Harness（DSH）Web 插件：在侧边栏**工作区文件夹标题行**上显示该文件夹的
> **会话总数 / 运行中数 / 待审核数 / 未读（未处理）数**。

```
📁 安静的文件夹      [ 12 ]
📁 忙碌的文件夹      [ 8 ]  (◔ 3)  [ 1 ]  [ 2 ]
                     └总数  └运行   └待审核 └未读
```

- **灰色胶囊**：会话总数（不含已归档），始终显示
- **绿色旋转环**：运行中会话数，数字居中；仅 >0 时出现并旋转
- **橙色胶囊**：待审核数（等待你处理的工具审批 / 计划评审 / 提问），仅 >0 时出现
- **淡蓝胶囊**：未读（后台跑完、尚未查看）会话数，仅 >0 时出现
- 运行 / 待审核 / 未读为 **0 时直接隐藏、不占空间**；悬停徽章仍弹出四项完整说明（含 0）。
  数据实时更新，无后台服务 / 无配置 / 无网络请求。

---

## 目录结构

```
dsh-workspace-folder-counts/
├── package.json         # 插件清单：exports、dsh.bundle.patch、dsh.client（immediately + inject 包名）
├── cordis.patch.yml     # 把插件 insert 进客户端加载树
├── index.js             # host 半（最小桩；功能全在客户端）
├── client.js            # client 半：订阅数据 + DOM 增强（含全部样式与注释）
├── icon.svg             # 插件图标
├── LICENSE              # MIT
├── locale/
│   ├── zh.json          # 中文元信息（插件中心标题/描述）
│   └── en.json          # 英文元信息
├── docs/
│   ├── DETAIL.md        # 插件详情页面向使用者的说明（中文）
│   └── DEV.md           # 架构 / 数据口径 / 踩坑记录（面向二次开发）
├── market/
│   └── index.json       # dshmarket「发现」索引模板（发布到 GitHub Pages）
├── .github/workflows/
│   └── deploy-market.yml# 打 v* tag 自动部署索引到 GitHub Pages
├── PUBLISH.md           # 发布到插件市场的完整步骤
└── tools/
    └── asar.cjs         # 通用 DSH app.asar 读取小工具（仅开发期；不打进 npm 包）
```

## 安装

**方式一：从插件市场「发现」安装（最终用户）**

发布后（见 [PUBLISH.md](PUBLISH.md)），在 **插件 → 实验性插件** 打开
**自定义插件索引**，在「发现」里添加发布者的索引 URL，即可浏览并一键安装。

**方式二：本地 link 调试（开发者）**

1. 将本目录放到稳定位置，并在 profile 的 `package.json` 中加入依赖与 bundle
   （把 `<pkg>` 换成 `package.json` 里的实际包名）：
   ```jsonc
   // C:\\Users\\<你>\\.dsh\\profiles\\desktop\\package.json
   {
     "dependencies": {
       "<pkg>": "link:<本目录的绝对路径>"
     },
     "dsh": { "bundles": ["<pkg>"] }
   }
   ```
2. 重启 DSH（或在插件管理里先禁用再启用本插件）。
3. 打开任意含工作区文件夹的会话侧边栏即可看到徽章。

> 修改 `client.js` 通常可被客户端 HMR 热更新；若改动了 `package.json` 的
> `dsh.client` 或 `inject`，需要**完全重启 DSH**，必要时 Ctrl+Shift+R 强刷。

## 卸载

在插件管理中禁用并移除 bundle，再从 profile `package.json` 删除对应依赖即可；
插件不写任何数据、不留文件。

## 工作原理（一句话）

常驻 `shell.overlay` 的 React 组件用 `useSyncExternalStore` 订阅
`workspaces.list` 与 `uiSession.sessionStatus` 两个客户端 observable，按文件夹聚合出
总数/运行/待审核/未读，再通过 `MutationObserver` 把徽章注入
`div.projectRow[data-row-key="workspace:<id>"]` 行。

完整的字段口径、DOM 结构、样式与构建踩坑见 **[docs/DEV.md](docs/DEV.md)**。

## 环境备注（开发时）

- 无外部依赖、无构建步骤，`client.js` 是可直接被客户端模块系统加载的单文件。
- 调试期使用的 Node：v24.x；仅需 `node --check client.js` 做语法校验。
- 内置包源码可用 `node tools/asar.cjs` 读取（见该文件头部用法）。
