/**
 * workspace-folder-counts —— 宿主（Host）半部分
 *
 * 本插件的全部功能都在客户端完成：client.js 直接读取两个客户端 observable
 * （workspaces.list 与 uiSession.sessionStatus）并增强侧边栏 DOM，不需要任何
 * 后台服务、RPC 或配置项。
 *
 * 这里保留一个最小 host 半，仅为了让插件成为一个结构完整的 dual bundle
 * （DSH 插件可同时包含 host 与 client 两半）。它不做任何后台工作。
 *
 * 插件入口约定：导出 name / inject / apply。
 *  - name   插件实例名
 *  - inject 依赖的 cordis 服务（本插件 host 半不依赖任何服务）
 *  - apply  激活回调
 */

const name = 'workspace-folder-counts'
const inject = []

function apply(ctx) {
  ctx.logger?.info?.('workspace-folder-counts: host ready')
}

export { name, inject, apply }
