/* ============================================================================
 * workspace-folder-counts —— 客户端（Web）半部分
 * ----------------------------------------------------------------------------
 * 作用：在侧边栏每个「工作区 / 文件夹」标题行上，显示该文件夹下会话的
 *       四个计数：会话总数 / 运行中数 / 待审核数 / 未读（未处理）数。
 *
 * UI 形态（从左到右，仅展示计数 >0 的项）：
 *   [ 总数(灰胶囊,始终显示) ]  ( 旋转绿环 + 中间运行数,运行>0 时 )
 *   [ 待审核(橙胶囊,>0 时) ]  [ 未读(淡蓝胶囊,>0 时) ]
 *   - 总数：该文件夹下未归档的会话数量，始终显示（无会话的文件夹通常不出现）。
 *   - 运行：st.running === true 的会话数；>0 时才渲染旋转绿环，=0 时不占位。
 *   - 待审核：st.pendingInteraction 非空的会话数（等待用户处理的交互：
 *             审批 approval / 计划评审 plan-review / 提问 question），橙色，>0 时显示。
 *   - 未读：st.completionUnread === true 的会话数（会话在后台跑完、主视图外
 *           尚未查看的内置「完成提醒」状态），淡蓝色，>0 时显示。
 *   - 为节省横向空间，运行 / 待审核 / 未读为 0 时直接不渲染。
 *   - 鼠标悬停整组徽章 ~90ms，上方弹出「总数 / 运行 / 待审核 / 未读」完整浮层（含 0）。
 *     浮层是挂在 <body> 的单例、position:fixed、z-index 极大，脱离侧边栏的
 *     overflow 裁剪与层叠上下文，绝不会被相邻行或容器遮挡；滚动时实时跟随。
 *
 * 数据来源（两个客户端 observable，无需任何 host 服务或 RPC）：
 *   ctx.get('workspaces').list  -> 快照 { items:[{workspaceId, sessionIds}],
 *                                          archivedSessionIds }
 *   ctx.uiSession.sessionStatus -> 快照 Map<sessionId,
 *                                          { running, pendingInteraction,
 *                                            completionUnread }>
 *
 * 为什么用 DOM 增强而不是插槽：
 *   侧边栏只给「会话行」开放了装饰插槽（sidebar.workspaces.session.row.*），
 *   「工作区文件夹标题行」没有任何插槽。因此本组件挂载到常驻的 shell.overlay，
 *   React 只负责订阅数据（render 返回 null），再通过 MutationObserver 把徽章
 *   注入到文件夹行 DOM（[data-row-key="workspace:<id>"]，0.2.2 起类名哈希格式
 *   变更，故只用稳定的 data-row-key 属性锚点，不依赖 .projectRow 类名）。
 *
 * 关键实现注意（详见 docs/DEV.md）：
 *   1. useSyncExternalStore 的 getSnapshot 必须用闭包包一层以绑定 this，
 *      裸传 store.getSnapshot 会因 this 丢失而抛错。
 *   2. 旋转环只用 border 实现（不用 mask/conic 挖洞）——该侧边栏渲染环境对
 *      radial mask 支持不佳，遮罩失效会退化成实心圆。
 *   3. 悬浮浮层是挂在 <body> 的 position:fixed 单例（#wfc-pop），不要嵌在徽章内用
 *      absolute——后者会被侧边栏的 overflow/层叠上下文裁掉一截。详见 docs/DEV.md 4.4。
 * ========================================================================== */
window.__ModuleLoader__.load({
  id: '@leonis90/dsh-workspace-folder-counts',
  factory(require) {
    var React = require('react')

    // ---- 常量 ----------------------------------------------------------------
    var STYLE_ID = 'wfc-badge-style'          // 注入的 <style> 元素 id
    var BADGE_CLASS = 'wfc-counts'            // 每组徽章根节点 class
    var POP_ID = 'wfc-pop'                    // 全局唯一悬浮浮层的 id（挂在 body 下）
    var ROW_SEL = '[data-row-key^="workspace:"]' // 文件夹标题行选择器
    var ROWKEY_PREFIX = 'workspace:'          // data-row-key 前缀，其后为 workspaceId
    var REPAINT_INTERVAL = 2000               // 兜底重绘间隔（ms）
    var HOVER_DELAY = 90                      // 悬停后浮层淡入延迟（ms）

    // ---- 样式注入（只注入一次）----------------------------------------------
    // 颜色全部走 DSH 主题 CSS 变量并带 rgba/hex 兜底，深浅色主题自适应。
    function ensureStyle() {
      if (document.getElementById(STYLE_ID)) return
      var el = document.createElement('style')
      el.id = STYLE_ID
      el.textContent = [
        // 徽章根：一行内联的弹性容器，作为文件夹行的直接子元素
        '.' + BADGE_CLASS + '{position:relative;display:inline-flex;align-items:center;gap:4px;margin-left:8px;',
        '  flex:0 0 auto;vertical-align:middle;white-space:nowrap;}',

        // 胶囊（总数 / 未读共用）
        '.' + BADGE_CLASS + ' .wfc-chip{display:inline-flex;align-items:center;gap:3px;height:16px;',
        '  padding:0 6px;border-radius:8px;font:700 10px/1 system-ui;flex:0 0 auto;}',
        // 总数：中性灰
        '.' + BADGE_CLASS + ' .wfc-totalchip{',
        '  background:var(--dsw-alias-fill-tertiary,rgba(127,127,127,0.16));',
        '  color:var(--dsw-alias-text-secondary,#999);}',
        // 未读：柔和淡蓝底 + 蓝字（刻意低饱和，避免像实心红点那样刺眼）
        '.' + BADGE_CLASS + ' .wfc-unreadchip{',
        '  background:rgba(59,130,246,0.14);color:#3b82f6;',
        '  background:color-mix(in srgb,var(--wfc-unread,#3b82f6) 14%,transparent);}',
        '.' + BADGE_CLASS + ' .wfc-unreadchip{color:var(--wfc-unread,#3b82f6);}',
        // 待审核：柔和淡橙底 + 橙字（等待用户审批 / 计划评审 / 提问）
        '.' + BADGE_CLASS + ' .wfc-reviewchip{',
        '  background:rgba(245,158,11,0.14);color:#f59e0b;',
        '  background:color-mix(in srgb,var(--wfc-review,#f59e0b) 14%,transparent);}',
        '.' + BADGE_CLASS + ' .wfc-reviewchip{color:var(--wfc-review,#f59e0b);}',

        // 运行状态：旋转圆环 + 居中数字（纯 border，不使用 mask/conic）
        '.' + BADGE_CLASS + ' .wfc-ring{position:relative;width:20px;height:20px;border-radius:50%;flex:0 0 auto;}',
        // 静止的整圈灰色底环（2px 边框，中心天然透明）
        '.' + BADGE_CLASS + ' .wfc-track{position:absolute;inset:0;border-radius:50%;',
        '  border:2px solid var(--dsw-alias-fill-tertiary,rgba(127,127,127,0.25));box-sizing:border-box;}',
        // 旋转弧：透明边框、只给顶部四分之一上色，整体匀速旋转
        '@keyframes wfc-spin{to{transform:rotate(360deg);}}',
        '.' + BADGE_CLASS + ' .wfc-spinner{position:absolute;inset:0;border-radius:50%;box-sizing:border-box;',
        '  border:2px solid transparent;border-top-color:var(--wfc-run,#22c55e);',
        '  animation:wfc-spin 1s linear infinite;}',
        // 环心数字
        '.' + BADGE_CLASS + ' .wfc-rnum{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;',
        '  font:700 10px/1 system-ui;color:var(--wfc-run,#22c55e);}',

        // 文件夹下一个会话都没有时：仅余的总数胶囊淡化
        '.' + BADGE_CLASS + '[data-total="0"]{opacity:.45;}',

        // 让文件夹标题文本收缩到内容宽度，徽章贴在标题右侧；行操作按钮仍靠右。
        // 用 [data-row-key^="workspace:"] 属性锚点，不依赖 CSS Module 类名——
        // 0.2.2-rc.2 起类名哈希格式由 _projectRow_<hash> 变为 <hash>_projectRow，
        // 裸 .projectRow 已失效；data-row-key 属性跨版本稳定。
        '[data-row-key^="workspace:"]:has(.' + BADGE_CLASS + ') [class*="projectText"]{flex:0 1 auto;}',
        '.' + BADGE_CLASS + '{margin-right:auto;}',

        // 浮层是 id="wfc-pop" 的元素，ID 选择器必须用 '#'（误用 '.' 会匹配不到、
        // 导致全部浮层样式失效）。挂 body + fixed，脱离侧边栏 overflow/层叠上下文。
        '#' + POP_ID + '{position:fixed;top:0;left:0;z-index:2147483647;}',
        '#' + POP_ID + ':not(.wfc-on){opacity:0;visibility:hidden;pointer-events:none;}',

        // JS 激活后：浮出在徽章上方、水平居中；
        // fixed 定位使它脱离侧边栏的 overflow / 层叠上下文，绝不被裁切或遮挡。
        '#' + POP_ID + '.wfc-on{',
        '  display:flex;align-items:center;gap:8px;padding:5px 9px;border-radius:7px;white-space:nowrap;',
        '  background:var(--dsw-alias-bg-elevated,rgba(40,40,40,0.96));',
        '  color:var(--dsw-alias-text-primary,#eee);font:600 11px/1 system-ui;',
        '  box-shadow:0 6px 20px rgba(0,0,0,.32);',
        '  opacity:1;visibility:visible;',
        '  transition:opacity .12s ease;}',
        '#' + POP_ID + ' .p-run{color:var(--wfc-run,#22c55e);}',
        '#' + POP_ID + ' .p-review{color:var(--wfc-review,#f59e0b);}',
        '#' + POP_ID + ' .p-unread{color:var(--wfc-unread,#60a5fa);}',
      ].join('\n')
      document.head.appendChild(el)
    }

    // ---- 全局悬浮浮层（挂在 <body>，position:fixed，避免被侧边栏裁剪/遮挡）----
    // 单一浮层在各徽章间复用：悬停某徽章 -> 填充四项文本 -> fixed 定位到其上方。
    var popEl = null        // 浮层 DOM（懒创建一次）
    var hoverTimer = 0      // 淡入延时句柄
    var activeBadge = null  // 当前关联的徽章

    function popInner(s) {
      return ''
        + '<span>总数 ' + s.total + '</span>'
        + '<span class="p-run">运行 ' + s.running + '</span>'
        + '<span class="p-review">待审核 ' + s.review + '</span>'
        + '<span class="p-unread">未读 ' + s.unread + '</span>'
    }

    function ensurePop() {
      if (popEl) return popEl
      popEl = document.createElement('div')
      popEl.id = POP_ID
      popEl.setAttribute('role', 'tooltip')
      document.body.appendChild(popEl)
      return popEl
    }

    // 按徽章视口位置把 fixed 浮层摆到它正上方、水平居中
    function positionPop(badge) {
      var b = badge.getBoundingClientRect()
      var p = popEl.getBoundingClientRect()
      var left = b.left + b.width / 2 - p.width / 2
      var top = b.top - p.height - 6
      // 防止超出视口左右边界
      var pad = 6
      left = Math.max(pad, Math.min(left, window.innerWidth - p.width - pad))
      top = Math.max(pad, top) // 太靠顶部时则向下也不越界（极端情况退到顶边内）
      popEl.style.left = left + 'px'
      popEl.style.top = top + 'px'
    }

    function showPop(badge) {
      var s = badge._wfcStats
      if (!s) return
      ensurePop()
      popEl.innerHTML = popInner(s)
      // 先加 .wfc-on 让 display:flex 等布局生效，getBoundingClientRect 才能取到
      // 浮层「不换行」时的真实宽度，定位才准；随后再按徽章位置摆放。
      popEl.classList.add('wfc-on')
      positionPop(badge)
      activeBadge = badge
    }

    function hidePop() {
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = 0 }
      if (popEl) popEl.classList.remove('wfc-on')
      activeBadge = null
    }

    // 给一个徽章根节点绑定 hover（mouseenter/leave 不冒泡子元素，稳定不抖）
    function bindHover(badge) {
      if (badge._wfcHover) return
      badge._wfcHover = true
      badge.addEventListener('mouseenter', function () {
        if (hoverTimer) clearTimeout(hoverTimer)
        hoverTimer = setTimeout(function () { showPop(badge) }, HOVER_DELAY)
      })
      badge.addEventListener('mouseleave', hidePop)
    }

    // ---- useSyncExternalStore 适配 ------------------------------------------
    // 必须包闭包：直接传 store.subscribe / store.getSnapshot 会丢失 this，
    // 导致 getSnapshot 内部读取 this.xxx 时抛 TypeError。
    function subscribeStore(store) {
      return function (listener) { return store.subscribe(listener) }
    }
    function snapshotOf(store) {
      return function () { return store.getSnapshot() }
    }

    // 由每个文件夹的 sessionIds + 全局状态 Map，聚合出每文件夹的四项计数
    // 注意：sessionList.byId[id].blank === true 表示这是「未选择的新会话占位行」，
    //       并非真实会话；侧边栏本身也只渲染当前选中的那一个空白行。为和内置
    //       侧边栏口径一致，这里把所有 blank 会话都从总数里剔除——这正是
    //       默认工作区「明明没对话却显示 1」的根因。
    function computeStats(wsSnap, statusSnap, sessionList) {
      var archived = new Set(wsSnap.archivedSessionIds || [])
      var byId = (sessionList && sessionList.byId) || {}
      var out = {}
      for (var i = 0; i < wsSnap.items.length; i++) {
        var w = wsSnap.items[i]
        var total = 0, running = 0, review = 0, unread = 0
        var ids = w.sessionIds || []
        for (var j = 0; j < ids.length; j++) {
          var id = ids[j]
          if (archived.has(id)) continue // 归档会话不计入，和内置列表口径一致
          var row = byId[id]
          if (row && row.blank === true) continue // 空新会话占位行不算真实会话
          total++
          var st = statusSnap.get(id)
          if (st) {
            if (st.running === true) running++
            // pendingInteraction 非空 = 有等待用户处理的交互（审批 / 计划评审 / 提问）
            if (st.pendingInteraction !== undefined && st.pendingInteraction !== null) review++
            if (st.completionUnread === true) unread++
          }
        }
        out[w.workspaceId] = { total: total, running: running, review: review, unread: unread }
      }
      return out
    }

    // 构建单个徽章的内部 HTML
    // 规则：总数始终显示（文件夹里至少有会话才有这一行）；运行 / 待审核 / 未读
    //       计数为 0 时直接不渲染，以节省横向空间。悬浮浮层是挂在 body 的全局
    //       单例（position:fixed），不在徽章内部，故这里只渲染计数本体。
    function badgeHtml(s) {
      var html = ''
        + '<span class="wfc-chip wfc-totalchip">' + s.total + '</span>'

      if (s.running > 0) {
        html += '<span class="wfc-ring">'
          +   '<span class="wfc-track"></span>'
          +   '<span class="wfc-spinner"></span>'
          +   '<span class="wfc-rnum">' + s.running + '</span>'
          + '</span>'
      }
      if (s.review > 0) {
        html += '<span class="wfc-chip wfc-reviewchip">' + s.review + '</span>'
      }
      if (s.unread > 0) {
        html += '<span class="wfc-chip wfc-unreadchip">' + s.unread + '</span>'
      }
      return html
    }

    // ---- 常驻组件：只订阅数据，本身不渲染可见内容 ----------------------------
    function CountsBridge() {
      var ctx = CountsBridge.ctx
      var workspacesStore = ctx.get('workspaces').list
      var statusStore = ctx.uiSession.sessionStatus
      var sessionsStore = ctx.sessions.list

      var wsSnap = React.useSyncExternalStore(subscribeStore(workspacesStore), snapshotOf(workspacesStore))
      var statusSnap = React.useSyncExternalStore(subscribeStore(statusStore), snapshotOf(statusStore))
      // ctx.sessions 暴露的 list 是 ClientSessionListState：{ ids, byId: { [id]: { blank, ... } }, phase, ... }
      // 用它判断每行是否为「新会话占位」(blank=true)，避免把占位行计入总数。
      var sessionListSnap = React.useSyncExternalStore(subscribeStore(sessionsStore), snapshotOf(sessionsStore))

      var stats = React.useMemo(
        function () { return computeStats(wsSnap, statusSnap, sessionListSnap) },
        [wsSnap, statusSnap, sessionListSnap],
      )

      React.useEffect(function () {
        ensureStyle()
        var scheduled = false

        // 遍历侧边栏所有文件夹行，把对应计数徽章注入 / 更新
        function paint() {
          scheduled = false
          var rows = document.querySelectorAll(ROW_SEL)
          for (var r = 0; r < rows.length; r++) {
            var row = rows[r]
            var wid = (row.getAttribute('data-row-key') || '').slice(ROWKEY_PREFIX.length)
            var s = stats[wid]
            if (!s) continue // 未分组桶（workspaceId 未知）或无数据行，跳过

            // 清理早期版本可能遗留在非直接子位置的旧徽章
            var stale = row.querySelectorAll('.' + BADGE_CLASS)
            for (var k = 0; k < stale.length; k++) {
              if (stale[k].parentNode !== row) stale[k].remove()
            }

            // 复用作为「行直接子元素」的徽章；没有则新建，插到行操作按钮之前
            var badge = null
            var found = row.querySelectorAll('.' + BADGE_CLASS)
            for (var b = 0; b < found.length; b++) {
              if (found[b].parentNode === row) { badge = found[b]; break }
            }
            if (!badge) {
              badge = document.createElement('span')
              badge.className = BADGE_CLASS
              var actions = row.querySelector('[class*="rowActions"]')
              if (actions && actions.parentNode === row) row.insertBefore(badge, actions)
              else row.appendChild(badge)
            }

            // data 属性驱动 CSS（无会话时仅余的总数胶囊淡化）
            badge.setAttribute('data-total', String(s.total))

            // 记录最新计数供浮层使用，并绑定悬停（绑定内部做幂等）
            badge._wfcStats = s
            bindHover(badge)

            // 内容去重，避免无谓的 innerHTML 重写
            var html = badgeHtml(s)
            if (badge.getAttribute('data-html') !== html) {
              badge.innerHTML = html
              badge.setAttribute('data-html', html)
            }
          }

          // 浮层当前指向的徽章若被虚拟列表回收，立即收起，避免悬空
          if (activeBadge && !document.body.contains(activeBadge)) hidePop()
        }

        // rAF 合并同一帧内的多次变动
        function schedule() {
          if (scheduled) return
          scheduled = true
          requestAnimationFrame(paint)
        }

        schedule()
        // 侧边栏虚拟列表会随滚动/折叠增删行，用 MutationObserver 兜底，
        // 再加一个定时重绘应对 observer 漏报。
        var observer = new MutationObserver(schedule)
        observer.observe(document.body, { childList: true, subtree: true })
        var interval = setInterval(schedule, REPAINT_INTERVAL)
        // 滚动 / 视口变化时：浮层若开着就实时跟随徽章位置（capture 覆盖内部滚动容器）
        function onScrollOrResize() {
          if (activeBadge && popEl && popEl.classList.contains('wfc-on')) {
            positionPop(activeBadge)
          }
        }
        window.addEventListener('scroll', onScrollOrResize, true)
        window.addEventListener('resize', onScrollOrResize)
        return function () {
          observer.disconnect()
          clearInterval(interval)
          window.removeEventListener('scroll', onScrollOrResize, true)
          window.removeEventListener('resize', onScrollOrResize)
          hidePop()
        }
      }, [stats])

      return null // 可见 DOM 全部由 paint() 直接增强到侧边栏
    }

    // ---- 插件入口：cordis 服务注入 + 注册常驻 overlay 组件 --------------------
    return {
      // 注意：这里是 cordis「服务名」注入；package.json 的 dsh.client.inject
      // 则是「插件包名」依赖边，两者不同，勿混淆（见 docs/DEV.md）。
      // 'uiSession.sessionStatus'：0.2.2-rc.2 起会话状态表从 ui-session 拆为
      // 独立服务（承载于 @deepseek-ai/dsh-client-ui-session-status 包）。
      // 'sessions'：客户端会话控制器（@deepseek-ai/dsh-api-session-controller），
      // 其 .list 快照的 byId[id].blank 用于识别「新会话占位行」并从总数中剔除。
      // 不显式 inject 就读取 ctx.uiSession.sessionStatus 会抛
      // `cannot get property "uiSession.sessionStatus" without inject`。
      inject: ['slots', 'sessions', 'uiSession', 'uiSession.sessionStatus', 'workspaces'],
      apply(ctx) {
        CountsBridge.ctx = ctx
        ctx.slots.inject('shell.overlay', function () {
          return ctx.slots.register(
            { name: 'shell.overlay', id: 'workspace-folder-counts', order: 50 },
            CountsBridge,
          )
        })
      },
    }
  },
})
