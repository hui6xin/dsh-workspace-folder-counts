# 发布到 DSH 插件市场（dshmarket「发现」）指南

DSH **没有一个统一托管插件的中央商店**。「发现 / dshmarket」的机制是：

1. 你把插件作为普通 **npm 包**发布（公开 registry）；
2. 你自己托管一个 **索引 JSON**（本目录用 **GitHub Pages**），里面列出插件的版本、来源、图标、中英文信息；
3. 用户在 **插件 → 实验性插件 → 自定义插件索引** 打开开关，在「发现」里**添加你的索引 URL**，即可浏览并一键安装。

> 所以「发布到 dshmarket」= **发 npm 包 + 发布索引 URL**。本指南基于安装版本
> DSH `0.2.2-rc.5` 的官方文档 `docs/user/guide/plugin-market.zh.md` 整理。

---

## 0. 一次性：替换占位符

本模板里所有需要你填写的值都用统一占位符，先全局替换：

| 占位符 | 含义 | 示例 |
| --- | --- | --- |
| `@your-scope` | 你的 npm 用户名或组织名（scope） | `@zhangsan` |
| `<you>` | GitHub 用户名/组织名（URL 用） | `zhangsan` |
| `<AUTHOR>` | 展示用作者名（LICENSE、package.json、索引） | `张三` |

需要替换的文件：

- `package.json`：`name` / `author` / `homepage` / `repository.url` / `bugs.url`
- `cordis.patch.yml`：`name`（**必须与 package.json 的 name 完全一致**）
- `client.js`：`window.__ModuleLoader__.load({ id: ... })` 的 `id`（同上）
- `LICENSE`：版权行 `<AUTHOR>` 与年份
- `market/index.json`：`name` / `author` / `homepage` / `repository.url`

> 包名一旦在 npm 发布即不可更改；先在 https://www.npmjs.com 搜一下确认没被占用。

本地快速替换（PowerShell 示例，按需先 cd 到项目目录）：

```powershell
(Get-Content package.json,cordis.patch.yml,client.js,market/index.json -Raw) `
  -replace '@your-scope','@你的scope' `
  -replace '<you>','你的GitHub名' `
  -replace '<AUTHOR>','你的名字' | Set-Content package.json
# 注意：上面是示意，建议逐个文件替换以免串文件；LICENSE 单独改。
```

---

## 1. 本地校验（发布前必做）

```bash
node --check client.js
node --check index.js
node -e "JSON.parse(require('fs').readFileSync('package.json','utf8'))"
node -e "JSON.parse(require('fs').readFileSync('market/index.json','utf8'))"
```

用 `npm pack --dry-run` 检查**实际会打进 npm 包的文件列表**，确认含
`client.js / index.js / cordis.patch.yml / locale / docs / icon.svg / LICENSE`，
不含 `tools/`、`market/`、`.gitignore` 等开发期文件（由 package.json 的 `files` 控制）。

## 2. 发布 npm 包

```bash
npm login
npm publish --access public
```

- scoped 包（`@scope/name`）默认是私有的，必须带 `--access public`
  （package.json 已写 `publishConfig.access=public`，保险起见命令行也带上）。
- 发版后**升版本号**再发新版：`npm version minor`（或 `patch` / 具体 `0.2.0`）。

## 3. 更新索引里的版本与发布时间

`market/index.json` 中该版本的两个关键字段：

- `version`：与刚发布的 npm 版本**精确一致**（SemVer）。
- `publishTimestamp`：Unix **秒**（不是毫秒）。取当前时间：
  - bash：`date -u +%s`
  - PowerShell：`[int64](Get-Date -UFormat %s)`
- `source`：npm 包用 `{ "type": "npm" }`；若用自定义 registry，再加 `"registry": "<url>"`。
- `engines.dsh`：该版本能运行的 DSH 版本范围；本插件用 `>=0.2.0-0`（rc 也满足）。

发布多个版本时，在 `versions` 数组里追加，**保留旧版本**，「发现」会据此显示「有新版本」。

> 也可用官方参考生成器从包名自动生成索引（见官方文档「用参考生成器生成索引」），
> 但单插件项目手工维护这个小 JSON 更直观。

## 4. 用 GitHub Pages 托管索引

1. 在 GitHub 建仓 `<you>/dsh-workspace-folder-counts`，推送代码。
2. 仓库 **Settings → Pages**：Source 选 **GitHub Actions**（推荐，用下面的工作流）
   或选某分支的 `/market` 目录。
3. 确保线上可访问（相对图标会随索引一起部署）：
   - 索引：`https://<you>.github.io/dsh-workspace-folder-counts/index.json`
   - 图标：`https://<you>.github.io/dsh-workspace-folder-counts/icons/icon.svg`

提供了工作流 `.github/workflows/deploy-market.yml`：打 `v*` tag 时，它会
拷贝图标、把索引里的 `publishTimestamp: 0` 替换为发布时刻并部署到 Pages。

> 要求：索引 URL 返回 **2xx、不重定向、UTF-8 JSON**；跨域图标必须 https
> （GitHub Pages 默认满足）。

## 5. 用户侧：添加索引源并安装

1. 打开 **插件**，在 **实验性插件** 下打开 **自定义插件索引**；
2. 「已安装」旁出现 **发现** 标签，点 **添加索引源**，粘贴第 4 步的 index.json URL；
3. 搜索「工作区文件夹会话计数 / Workspace folder counts」，**安装**前确认框会显示
   来源（npm 包名/registry），确认即走常规安装与兼容性检查。

---

## 附：索引最小结构（本仓库 market/index.json）

- 顶层：`format: 1`、`title: LocalizedText`、`plugins: []`。
- 插件：`name`(=npm 包名，索引内唯一)、`title/description`（`{en, zh}`，**必须含 en**）、
  `icon`、`author`、`homepage`、`repository`、`versions`。
- 版本：`version` / `publishTimestamp`(秒) / `source` / 可选 `engines.dsh`。
- 任一字段不合规，DSH 会**拒绝整个索引**并在「管理索引源…」里给出违规字段的 JSON 路径。
