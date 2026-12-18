/*
 * DSH client entry (served through @deepseek-ai/dsh-client-modules).
 *
 * Mounts the native session-header launcher and a "随手标注" entry in DSH's
 * own sidebar navigation. The notebook opens as a popover from the header or
 * as a dedicated main panel from the sidebar. Its markup, highlights and
 * selection tools live in the companion app script so they can use CSS
 * Custom Highlight ranges and overlays without changing DSH's transcript DOM.
 */
window.__ModuleLoader__.load({
  id: 'dsh-focus-marks',
  factory(require) {
    const React = require('react')
const APP_VERSION = '1.9.17'
    const PANEL_ID = 'dsh-focus-marks'
    const LEGACY_NOTEBOOK_ID = 'dsh-focus-marks.notebook'
    const LEGACY_NOTEBOOK_KIND = 'focus-marks-notebook'

    function report(kind, detail) {
      try {
        fetch('/dsh-focus-marks/api/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, detail, at: new Date().toISOString(), url: location.href }),
        }).catch(() => {})
      } catch {}
    }

    function SidebarIcon(props) {
      const size = Number(props && props.size) || 18
      return React.createElement(BookIcon, { size: size, animated: true, className: 'fm-side-ico' })
    }

    // Registered into the root "main" keyed slot under the same id as the
    // sidebar.panellist row. The app script moves its notebook UI into this
    // host, so search, grouping, jump and backup all share one implementation.
    function NotebookPage() {
      const hostRef = React.useRef(null)
      React.useEffect(function () {
        let disposed = false
        function sync() {
          if (disposed) return
          try {
            const api = window.__dshFocusMarks
            if (api && typeof api.syncPanelMode === 'function') api.syncPanelMode()
          } catch (error) {
            report('panel-sync-error', { message: String(error && error.message || error) })
          }
        }
        sync()
        const frame = window.setTimeout(sync, 0)
        const settle = window.setTimeout(sync, 240)
        return function () {
          disposed = true
          window.clearTimeout(frame)
          window.clearTimeout(settle)
          window.setTimeout(function () {
            try {
              const api = window.__dshFocusMarks
              if (api && typeof api.syncPanelMode === 'function') api.syncPanelMode()
            } catch {}
          }, 0)
        }
      }, [])
      return React.createElement('div', { className: 'fm-page' },
        React.createElement('div', { className: 'fm-page-inner' },
          React.createElement('header', { className: 'fm-page-heading' },
            React.createElement('div', { className: 'fm-page-eyebrow' },
              React.createElement('span', { className: 'fm-page-eyebrow-dot' }),
              '阅读助手'
            ),
            React.createElement('div', { className: 'fm-page-headrow' },
              React.createElement('span', { className: 'fm-page-mark' },
                React.createElement(BookIcon, { size: 24, animated: true, className: 'fm-page-mark-svg' })
              ),
              React.createElement('h1', { className: 'fm-page-title' }, '随手标注'),
              React.createElement('span', { className: 'fm-page-alias' }, '（随手标记）'),
              React.createElement('span', { className: 'fm-page-version', title: '插件版本' }, 'v' + APP_VERSION),
              React.createElement('span', { className: 'fm-page-hint' }, '把值得重读的句子留下，下次一眼就能找到。')
            )
          ),
          React.createElement('div', { className: 'fm-page-host', 'data-fm-panel-host': '', ref: hostRef })
        )
      )
    }

    // v1.9.9 brand mark: a blue/cyan rounded tile with a crisp single white
    // page. A golden pencil sits beside the page and writes a bright underline;
    // no page flipping or blur. The solid tile and few bold shapes stay clear
    // at 20px. Mirrored by brandIcon in app.js.
    const BRAND_PAGE = 'M5.8 4h7.3l3.2 3.2v10.1c0 .9-.7 1.6-1.6 1.6H5.8c-.9 0-1.6-.7-1.6-1.6V5.6c0-.9.7-1.6 1.6-1.6Z'
    const BRAND_PAGE_FOLD = 'M13.1 4v2.35c0 .6.45 1 1.05 1h2.35Z'
    const BRAND_LINES_TOP = 'M7 9.3h3.7'
    const BRAND_LINES_MID = 'M7 11.7h5.2'
    const BRAND_UNDERLINE = 'M7.1 15.15h5'
    const BRAND_PENCIL_BODY = 'm19.45 9.85 2.1 2.1-5.7 5.7-2.55.45.45-2.55Z'
    const BRAND_PENCIL_CAP = 'm18.55 10.75 2.1 2.1'

    function BookIcon(props) {
      const size = Number(props && props.size) || 15
      const animated = !props || props.animated !== false
      const className = 'fm-book-svg ' + (animated ? 'fm-book-live' : 'fm-book-still') + ' ' +
        (props && props.className ? props.className : (animated ? 'fm-topbtn-icon' : 'fm-side-ico'))
      return React.createElement('svg', {
        className: className, width: size, height: size, viewBox: '0 0 24 24',
        'aria-hidden': true, focusable: 'false',
      },
        React.createElement('rect', { className: 'fm-book-tile', x: 1.4, y: 1.4, width: 21.2, height: 21.2, rx: 6.1 }),
        React.createElement('path', { className: 'fm-book-page', d: BRAND_PAGE }),
        React.createElement('path', { className: 'fm-book-page-fold', d: BRAND_PAGE_FOLD }),
        React.createElement('path', { className: 'fm-book-lines fm-book-line fm-book-line-1', d: BRAND_LINES_TOP }),
        React.createElement('path', { className: 'fm-book-lines fm-book-line fm-book-line-2', d: BRAND_LINES_MID }),
        React.createElement('path', { className: 'fm-book-underline', d: BRAND_UNDERLINE }),
        React.createElement('g', { className: 'fm-book-pencil' },
          React.createElement('path', { className: 'fm-book-pencil-body', d: BRAND_PENCIL_BODY }),
          React.createElement('path', { className: 'fm-book-pencil-cap', d: BRAND_PENCIL_CAP })
        )
      )
    }

    // v1.4 briefly registered a notebook tab in DSH's right sidebar. Persisted
    // layouts keep that tab after an upgrade even though its provider is gone.
    // Close the active legacy tab so the sidebar collapses back to the normal
    // conversation view; the new notebook is a popover and needs no dock.
    function retireLegacyNotebook(ctx) {
      const tryClose = function (sidebar) {
        if (!sidebar || typeof sidebar.active !== 'function' || typeof sidebar.close !== 'function') return false
        try {
          const active = sidebar.active()
          if (!active) return false
          const kind = active.kind || active.type || active.definitionKind || ''
          const id = active.id || active.tabId || ''
          if (kind === LEGACY_NOTEBOOK_KIND || kind === LEGACY_NOTEBOOK_ID || id === LEGACY_NOTEBOOK_ID) {
            sidebar.close(id)
            report('legacy-notebook-closed', { id: id, kind: kind })
            return true
          }
        } catch (error) {
          report('legacy-notebook-close-error', { message: String(error && error.message || error) })
        }
        return false
      }
      if (!ctx || typeof ctx.inject !== 'function') return
      try {
        ctx.inject(['sidebarRight'], function (sub) {
          const sidebar = sub && sub.sidebarRight
          if (!sidebar) return
          // The restored layout may still be settling when our client module
          // activates; retry briefly until the stale chip is available.
          let tries = 0
          const attempt = function () {
            if (tryClose(sidebar)) return
            if (++tries < 10) setTimeout(attempt, 120)
          }
          attempt()
        })
      } catch (error) {
        report('legacy-notebook-inject-error', { message: String(error && error.message || error) })
      }
    }

    function HeaderTrigger() {
      const [status, setStatus] = React.useState(function () {
        return { count: Number(window.__dshFocusMarksCount) || 0, drawerOpen: false }
      })

      React.useEffect(function () {
        function onStatus(event) {
          const next = event && event.detail ? event.detail : {}
          setStatus({ count: Number(next.count) || 0, drawerOpen: !!next.drawerOpen })
        }
        window.addEventListener('fm:status', onStatus)
        try {
          const api = window.__dshFocusMarks
          if (api && typeof api.getStatus === 'function') setStatus(api.getStatus())
        } catch {}
        return function () { window.removeEventListener('fm:status', onStatus) }
      }, [])

      const count = status.count
      const open = status.drawerOpen
      const badge = count > 99 ? '99+' : String(count)
      return React.createElement('button', {
        type: 'button',
        id: 'fm-header-trigger',
        className: 'fm-topbtn' + (open ? ' fm-topbtn-open' : ''),
        title: (open ? '收起随手标注（Alt+Shift+N）' : '打开随手标注 · 共 ' + count + ' 条标注（Alt+Shift+N）'),
        'aria-label': open ? '收起随手标注' : '打开随手标注，共 ' + count + ' 条标注',
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
        'aria-controls': 'fm-drawer',
        onClick: function () {
          const api = window.__dshFocusMarks
          if (api && typeof api.toggleDrawer === 'function') { api.toggleDrawer(); return }
          // During a live plugin hot-reload the previous script instance may
          // still own the page; keep its old launcher usable until refresh.
          const oldTrigger = document.getElementById('fm-fab')
          if (oldTrigger) oldTrigger.click()
        },
      },
        React.createElement(BookIcon, null),
        React.createElement('span', { className: 'fm-topbtn-label' }, '随手标注'),
        count > 0 ? React.createElement('span', { className: 'fm-topbtn-count' }, badge) : null
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const existingApp = document.getElementById('fm-app-js')
        if (existingApp && existingApp.dataset.version && existingApp.dataset.version !== APP_VERSION) {
          // During a live update DSH hot-reloads this client module while the
          // previous app script may still be served by the host's in-memory
          // asset cache. Try a single refresh to pick up the matching script;
          // remember that attempt so an old asset can never cause a reload
          // loop. If it is still mismatched, keep the page usable and ask for
          // a DSH restart on the next natural refresh instead.
          const from = existingApp.dataset.version
          const token = from + '>' + APP_VERSION
          const key = 'dsh-focus-marks.upgradeReload'
          let tried = ''
          try { tried = sessionStorage.getItem(key) || '' } catch {}
          if (tried !== token) {
            try { sessionStorage.setItem(key, token) } catch {}
            report('app-upgrade-reload', { from: from, to: APP_VERSION })
            location.reload()
            return
          }
          report('app-upgrade-needs-restart', { from: from, to: APP_VERSION })
        } else if (existingApp || !document.getElementById('fm-app-js')) {
          // A clean, matching page clears any stale one-shot upgrade marker.
          try { sessionStorage.removeItem('dsh-focus-marks.upgradeReload') } catch {}
        }
        if (!document.getElementById('fm-app-js')) {
          const script = document.createElement('script')
          script.id = 'fm-app-js'
          script.src = '/dsh-focus-marks/app.js?v=' + APP_VERSION
          script.dataset.version = APP_VERSION
          script.async = true
          script.onerror = () => report('app-script-error', { src: script.src })
          script.onload = () => report('app-script-loaded', { started: !!window.__dshFocusMarksApp, version: APP_VERSION })
          ;(document.head || document.documentElement).appendChild(script)
        }

        if (ctx && ctx.slots && typeof ctx.slots.inject === 'function') {
          ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
            name: 'conversation.session.header.utilities',
            id: 'dsh-focus-marks.header-trigger',
            order: 20,
          }, HeaderTrigger), 'dsh-focus-marks: header trigger')
        } else {
          report('header-slot-unavailable', {})
        }
        if (ctx && ctx.slots && typeof ctx.slots.register === 'function') {
          try {
            ctx.slots.inject('sidebar.panellist', function () {
              return ctx.slots.register({
                name: 'sidebar.panellist',
                id: PANEL_ID,
                order: 30,
                label: function () { return '随手标注' },
              }, SidebarIcon)
            }, 'dsh-focus-marks: sidebar entry')
            ctx.slots.inject('main', function () {
              return ctx.slots.register({ name: 'main', key: PANEL_ID }, NotebookPage)
            }, 'dsh-focus-marks: notebook panel')
          } catch (error) {
            report('sidebar-panel-register-error', { message: String(error && error.message || error) })
          }
        }
        // Leaving our main panel returns to the selected conversation. Use
        // the public layout service; if unavailable the app falls back to
        // clicking the selected session row.
        try {
          if (ctx && typeof ctx.inject === 'function') {
            ctx.inject(['layout'], function (sub) {
              const layout = sub && sub.layout
              if (!layout || typeof layout.selectPanel !== 'function') return
              window.__dshFocusMarksLeavePanel = function () {
                try { layout.selectPanel(null) } catch (error) {
                  report('panel-leave-error', { message: String(error && error.message || error) })
                }
              }
            })
          }
        } catch (error) {
          report('layout-inject-error', { message: String(error && error.message || error) })
        }
        retireLegacyNotebook(ctx)
      },
    }
  },
})
