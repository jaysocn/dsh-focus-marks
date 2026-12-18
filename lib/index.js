import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CLIENT_JS = path.join(PACKAGE_ROOT, 'client', 'app.js')
const CLIENT_CSS = path.join(PACKAGE_ROOT, 'client', 'app.css')
const SUPPORT_QR = path.join(PACKAGE_ROOT, 'assets', 'support-wechat.jpg')
const DATA_DIR = process.env.DSH_FOCUS_MARKS_DIR || path.join(os.homedir(), '.dsh', 'focus-marks')
const STORE_FILE = path.join(DATA_DIR, 'store.json')
const LOG_FILE = path.join(DATA_DIR, 'client.log')
const ROUTE = '/dsh-focus-marks'
const MAX_BODY = 2 * 1024 * 1024
const COLORS = new Set(['yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'orange', 'red'])
const STYLES = new Set(['marker', 'underline', 'wavy', 'color', 'note', 'arrow'])
// Deleted annotations stay in the on-disk recovery list for seven days.
// DSH_FOCUS_MARKS_TRASH_TTL_MS is only a test hook; production uses 7 days.
const TRASH_TTL_MS = (() => {
  const override = Number(process.env.DSH_FOCUS_MARKS_TRASH_TTL_MS)
  return Number.isFinite(override) && override >= 1000 ? override : 7 * 24 * 60 * 60 * 1000
})()

const BOOT_TEXT = '(function(){try{var d=document.body||document.head||document.documentElement;if(!d)return;' +
  'if(window.__dshFocusMarksBooted)return;window.__dshFocusMarksBooted=true;' +
  'var s=document.createElement("script");s.src="' + ROUTE + '/app.js";s.async=true;' +
  's.onerror=function(){};d.appendChild(s)}catch(e){}})()'

function emptyState() {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    sessions: {},
    marks: {},
    settings: { showPins: true, showCards: true },
    trash: [],
  }
}

function text(value, max = 20000) {
  if (value === null || value === undefined) return ''
  return String(value).slice(0, max)
}

function cleanColor(value) {
  return COLORS.has(value) ? value : null
}

function cleanStar(value) {
  // 1..5 stars; legacy boolean true becomes 1 star, false/empty becomes 0.
  const n = Math.floor(Number(value))
  return value && Number.isFinite(n) ? Math.max(0, Math.min(5, n)) : 0
}

function cleanTime(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function cleanAnnotation(raw) {
  if (!raw || typeof raw !== 'object') return null
  const now = Date.now()
  const anchor = raw.anchor && typeof raw.anchor === 'object' ? raw.anchor : {}
  const quote = text(anchor.quote, 12000)
  if (!quote || !Number.isFinite(Number(anchor.start)) || !Number.isFinite(Number(anchor.end))) return null
  const annotation = {
    id: text(raw.id, 100) || randomUUID(),
    style: STYLES.has(raw.style) ? raw.style : 'marker',
    color: cleanColor(raw.color) || 'yellow',
    note: text(raw.note, 8000),
    tags: Array.isArray(raw.tags)
      ? raw.tags.map((tag) => text(tag, 32).trim()).filter(Boolean).slice(0, 12)
      : [],
    important: !!raw.important,
    createdAt: cleanTime(raw.createdAt, now),
    updatedAt: cleanTime(raw.updatedAt, now),
    anchor: {
      anchorKey: text(anchor.anchorKey, 300),
      flowKey: text(anchor.flowKey, 300),
      nodeKey: text(anchor.nodeKey, 300),
      turn: Number.isFinite(Number(anchor.turn)) ? Number(anchor.turn) : null,
      start: Math.max(0, Number(anchor.start)),
      end: Math.max(0, Number(anchor.end)),
      quote,
      prefix: text(anchor.prefix, 160),
      suffix: text(anchor.suffix, 160),
    },
  }
  return annotation
}

function cleanTrashEntry(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null
  const annotation = cleanAnnotation(raw.annotation)
  const sessionId = text(raw.sessionId, 160)
  if (!annotation || !sessionId) return null
  const deletedAt = cleanTime(raw.deletedAt, now)
  const expiresAt = Math.min(deletedAt + TRASH_TTL_MS, cleanTime(raw.expiresAt, deletedAt + TRASH_TTL_MS))
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null
  return {
    id: annotation.id,
    annotation,
    sessionId,
    title: text(raw.title, 300),
    workspaceKey: text(raw.workspaceKey, 300),
    workspaceName: text(raw.workspaceName, 300),
    deletedAt,
    expiresAt,
  }
}

function cleanState(raw) {
  const out = emptyState()
  if (!raw || typeof raw !== 'object') return out
  const sessions = raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {}
  for (const [sessionId, value] of Object.entries(sessions)) {
    if (!sessionId || !value || typeof value !== 'object') continue
    const annotations = []
    const seen = new Set()
    for (const item of Array.isArray(value.annotations) ? value.annotations.slice(0, 5000) : []) {
      const a = cleanAnnotation(item)
      if (!a || seen.has(a.id)) continue
      seen.add(a.id)
      annotations.push(a)
    }
    out.sessions[sessionId] = {
      id: sessionId,
      title: text(value.title, 300),
      workspaceKey: text(value.workspaceKey, 300),
      workspaceName: text(value.workspaceName, 300),
      createdAt: cleanTime(value.createdAt, Date.now()),
      updatedAt: cleanTime(value.updatedAt, Date.now()),
      annotations,
    }
  }
  const marks = raw.marks && typeof raw.marks === 'object' ? raw.marks : {}
  for (const [key, value] of Object.entries(marks)) {
    if (!key || !value || typeof value !== 'object') continue
    const kind = value.kind === 'workspace' ? 'workspace' : 'session'
    const color = cleanColor(value.color)
    const star = cleanStar(value.star)
    if (!color && !star) continue
    out.marks[key] = {
      key,
      kind,
      label: text(value.label, 300),
      color,
      star,
      updatedAt: cleanTime(value.updatedAt, Date.now()),
    }
  }
  const settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {}
  out.settings = {
    showPins: settings.showPins !== false,
    showCards: settings.showCards !== false,
  }
  const activeKeys = new Set()
  for (const session of Object.values(out.sessions)) {
    for (const annotation of session.annotations || []) activeKeys.add(session.id + '\n' + annotation.id)
  }
  const now = Date.now()
  const seenTrash = new Set()
  for (const item of Array.isArray(raw.trash) ? raw.trash.slice(0, 10000) : []) {
    const entry = cleanTrashEntry(item, now)
    if (!entry || seenTrash.has(entry.id) || activeKeys.has(entry.sessionId + '\n' + entry.id)) continue
    seenTrash.add(entry.id)
    out.trash.push(entry)
  }
  out.trash.sort((a, b) => b.deletedAt - a.deletedAt)
  out.updatedAt = new Date().toISOString()
  return out
}

let droppedOnRead = 0
function readStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  try {
    if (!fs.existsSync(STORE_FILE)) return emptyState()
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'))
    const cleaned = cleanState(parsed)
    if (parsed && Array.isArray(parsed.trash)) droppedOnRead = Math.max(0, parsed.trash.length - cleaned.trash.length)
    return cleaned
  } catch (error) {
    try {
      const broken = STORE_FILE + '.corrupt-' + Date.now()
      if (fs.existsSync(STORE_FILE)) fs.copyFileSync(STORE_FILE, broken)
    } catch {}
    console.error('[dsh-focus-marks] 读取数据失败，已从空数据启动：' + String(error && error.message || error))
    return emptyState()
  }
}

let state = readStore()
let trashTimer = null

function persist() {
  state.updatedAt = new Date().toISOString()
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (fs.existsSync(STORE_FILE)) {
    try {
      fs.copyFileSync(STORE_FILE, STORE_FILE + '.bak')
    } catch {}
  }
  const tmp = STORE_FILE + '.tmp-' + process.pid + '-' + Date.now()
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  try {
    fs.renameSync(tmp, STORE_FILE)
  } catch (error) {
    try { fs.copyFileSync(tmp, STORE_FILE) } finally { try { fs.unlinkSync(tmp) } catch {} }
    if (!fs.existsSync(STORE_FILE)) throw error
  }
}

if (droppedOnRead > 0) {
  try { persist() } catch (error) {
    console.error('[dsh-focus-marks] 清理过期恢复记录失败：' + String(error && error.message || error))
  }
}

function addTrashEntry(session, annotation, now = Date.now()) {
  const clean = cleanAnnotation(annotation)
  if (!session || !clean) return
  state.trash = Array.isArray(state.trash) ? state.trash : []
  state.trash = state.trash.filter((entry) => entry && entry.id !== clean.id)
  state.trash.unshift({
    id: clean.id,
    annotation: clean,
    sessionId: session.id,
    title: session.title || '',
    workspaceKey: session.workspaceKey || '',
    workspaceName: session.workspaceName || '',
    deletedAt: now,
    expiresAt: now + TRASH_TTL_MS,
  })
}

function purgeExpiredTrash(shouldPersist = true) {
  if (!Array.isArray(state.trash)) { state.trash = []; return 0 }
  const now = Date.now()
  const kept = state.trash.filter((entry) => entry && Number(entry.expiresAt) > now)
  const removed = state.trash.length - kept.length
  if (removed > 0) {
    state.trash = kept
    if (shouldPersist) persist()
  }
  return removed
}

function scheduleTrashSweep() {
  if (trashTimer) clearTimeout(trashTimer)
  const now = Date.now()
  let next = Infinity
  for (const entry of state.trash || []) {
    const expiresAt = Number(entry && entry.expiresAt)
    if (Number.isFinite(expiresAt) && expiresAt > now) next = Math.min(next, expiresAt)
  }
  const delay = Math.max(250, Math.min(60 * 60 * 1000, Number.isFinite(next) ? next - now + 50 : 60 * 60 * 1000))
  trashTimer = setTimeout(() => {
    trashTimer = null
    try { purgeExpiredTrash(true) } catch (error) {
      console.error('[dsh-focus-marks] 自动清理恢复记录失败：' + String(error && error.message || error))
    }
    scheduleTrashSweep()
  }, delay)
  if (trashTimer && typeof trashTimer.unref === 'function') trashTimer.unref()
}

function sessionOf(sessionId, create = false) {
  const id = text(sessionId, 160)
  if (!id) return null
  if (!state.sessions[id] && create) {
    const now = Date.now()
    state.sessions[id] = {
      id,
      title: '',
      workspaceKey: '',
      workspaceName: '',
      createdAt: now,
      updatedAt: now,
      annotations: [],
    }
  }
  return state.sessions[id] || null
}

function applyMutation(body) {
  const action = body && body.action
  const data = body && body.data && typeof body.data === 'object' ? body.data : {}
  purgeExpiredTrash(false)
  if (action === 'upsertAnnotation') {
    const session = sessionOf(data.sessionId, true)
    if (!session) throw new Error('缺少会话编号')
    const incoming = cleanAnnotation(data.annotation)
    if (!incoming) throw new Error('标注内容无效')
    incoming.updatedAt = Date.now()
    const index = session.annotations.findIndex((item) => item.id === incoming.id)
    if (index >= 0) {
      incoming.createdAt = session.annotations[index].createdAt
      session.annotations[index] = incoming
    } else {
      incoming.createdAt = incoming.createdAt || Date.now()
      session.annotations.push(incoming)
    }
    if (data.title && !session.title) session.title = text(data.title, 300)
    session.updatedAt = Date.now()
  } else if (action === 'deleteAnnotation') {
    const session = sessionOf(data.sessionId)
    const annotationId = text(data.annotationId, 100)
    if (session) {
      const target = session.annotations.find((item) => item.id === annotationId)
      if (target) {
        const now = Date.now()
        addTrashEntry(session, target, now)
        session.annotations = session.annotations.filter((item) => item.id !== annotationId)
        session.updatedAt = now
      }
    }
  } else if (action === 'deleteSessionAnnotations') {
    // 整组删除也进入恢复列表；“删除全部”仍保留左侧会话行的颜色与星标。
    const session = sessionOf(data.sessionId)
    if (session) {
      const now = Date.now()
      for (const annotation of session.annotations) addTrashEntry(session, annotation, now)
      session.annotations = []
      session.updatedAt = now
    }
  } else if (action === 'restoreTrash') {
    const entryId = text(data.id || data.annotationId, 100)
    const index = state.trash.findIndex((entry) => entry.id === entryId)
    if (index < 0) throw new Error('恢复记录不存在或已超过保留期限')
    const entry = state.trash[index]
    const restored = cleanAnnotation(entry.annotation)
    if (!restored) throw new Error('恢复记录无效')
    const session = sessionOf(entry.sessionId, true)
    if (!session) throw new Error('恢复记录缺少会话编号')
    if (!session.title) session.title = text(data.title, 300) || entry.title || ''
    if (!session.workspaceKey) session.workspaceKey = entry.workspaceKey || ''
    if (!session.workspaceName) session.workspaceName = entry.workspaceName || ''
    session.annotations = session.annotations.filter((item) => item.id !== restored.id)
    session.annotations.push(restored)
    session.updatedAt = Date.now()
    state.trash.splice(index, 1)
  } else if (action === 'deleteTrashForever') {
    const entryId = text(data.id || data.annotationId, 100)
    state.trash = state.trash.filter((entry) => entry.id !== entryId)
  } else if (action === 'clearTrash') {
    state.trash = []
  } else if (action === 'setSidebarMark') {
    const key = text(data.key, 400)
    if (!key) throw new Error('缺少侧栏条目编号')
    const existing = state.marks[key] || {}
    const kind = data.kind === 'workspace' ? 'workspace' : 'session'
    const color = cleanColor(data.color)
    const star = data.star === undefined ? cleanStar(existing.star) : cleanStar(data.star)
    if (!color && !star) {
      delete state.marks[key]
    } else {
      state.marks[key] = {
        key,
        kind,
        label: text(data.label || existing.label || '', 300),
        color,
        star,
        updatedAt: Date.now(),
      }
    }
  } else if (action === 'updateSessionMeta') {
    const session = sessionOf(data.sessionId)
    if (session) {
      if (typeof data.title === 'string' && data.title) session.title = text(data.title, 300)
      if (typeof data.workspaceKey === 'string') session.workspaceKey = text(data.workspaceKey, 300)
      if (typeof data.workspaceName === 'string') session.workspaceName = text(data.workspaceName, 300)
      if (data.title || data.workspaceKey || data.workspaceName) session.updatedAt = Date.now()
    }
  } else if (action === 'setSettings') {
    if (typeof data.showPins === 'boolean') state.settings.showPins = data.showPins
    if (typeof data.showCards === 'boolean') state.settings.showCards = data.showCards
  } else if (action === 'replaceState') {
    const clean = cleanState(data.state)
    state = clean
  } else if (action === 'pruneSessions') {
    const keep = new Set(Array.isArray(data.keepSessionIds) ? data.keepSessionIds.map((id) => text(id, 160)) : [])
    for (const id of Object.keys(state.sessions)) {
      if (!keep.has(id)) {
        const old = state.sessions[id]
        const now = Date.now()
        if (old && Array.isArray(old.annotations)) {
          for (const annotation of old.annotations) addTrashEntry({ ...old, id }, annotation, now)
        }
        delete state.sessions[id]
      }
    }
    for (const [key, mark] of Object.entries(state.marks)) {
      if (mark.kind === 'session' && key.startsWith('session:')) {
        const id = key.slice('session:'.length)
        if (!keep.has(id)) delete state.marks[key]
      }
    }
  } else {
    throw new Error('未知操作：' + String(action))
  }
  persist()
  try { scheduleTrashSweep() } catch (error) {
    console.error('[dsh-focus-marks] 安排恢复记录清理失败：' + String(error && error.message || error))
  }
  return state
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('请求内容过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}) }
      catch { reject(new Error('请求格式无效')) }
    })
    req.on('error', reject)
  })
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(payload))
}

export default {
  name: 'dsh-focus-marks',
  apply(root) {
    const disposers = []
    disposers.push(() => {
      if (trashTimer) { clearTimeout(trashTimer); trashTimer = null }
    })
    root.effect(() => () => {
      for (const dispose of disposers) {
        try { dispose() } catch {}
      }
    })
    try { purgeExpiredTrash(true) } catch (error) {
      console.error('[dsh-focus-marks] 启动清理恢复记录失败：' + String(error && error.message || error))
    }
    scheduleTrashSweep()

    // Desktop collects index injections once at boot. Register synchronously and
    // use an inline script that never rejects DSH's own boot when the plugin is off.
    disposers.push(root.on('webserver/index-inject', (table) => {
      try {
        if (!Array.isArray(table)) return
        for (const row of table) {
          if (!row) continue
          if (row.kind === 'script-src' && row.src === ROUTE + '/app.js') return
          if (row.kind === 'script' && typeof row.text === 'string' && row.text.includes(ROUTE + '/app.js')) return
        }
        table.push({ kind: 'script', placement: 'body', text: BOOT_TEXT })
      } catch {}
    }))

    root.inject(['webServer'], (ctx) => {
      const webServer = ctx.webServer
      if (!webServer || typeof webServer.register !== 'function') return

      const register = (route) => {
        const inner = route.handler
        return webServer.register({
          ...route,
          handler: async (req, res) => {
            try {
              const connection = (() => { try { return ctx.get('connection') || ctx.connection } catch { return null } })()
              if (connection && typeof connection.requestRejection === 'function') {
                const rejection = connection.requestRejection(req)
                if (rejection) {
                  res.statusCode = typeof rejection === 'number' ? rejection : 403
                  res.end()
                  return
                }
              }
              if (String(req.method || 'GET').toUpperCase() === 'POST') {
                const origin = req.headers && req.headers.origin
                const host = req.headers && req.headers.host
                if (origin && host) {
                  try {
                    if (new URL(origin).host.toLowerCase() !== String(host).toLowerCase()) {
                      sendJson(res, 403, { ok: false, error: '跨站写入已拒绝' })
                      return
                    }
                  } catch {
                    sendJson(res, 403, { ok: false, error: '来源无效' })
                    return
                  }
                }
              }
              await inner(req, res)
            } catch (error) {
              if (!res.headersSent) sendJson(res, 400, { ok: false, error: String(error && error.message || error) })
              else try { res.end() } catch {}
            }
          },
        })
      }

      const serveFile = (file, type) => (req, res) => {
        try {
          const body = fs.readFileSync(file)
          res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
          res.end(body)
        } catch {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('focus-marks asset not found')
        }
      }

      disposers.push(register({ kind: 'exact', path: ROUTE + '/app.js', handler: serveFile(CLIENT_JS, 'application/javascript; charset=utf-8') }))
      disposers.push(register({ kind: 'exact', path: ROUTE + '/app.css', handler: serveFile(CLIENT_CSS, 'text/css; charset=utf-8') }))
      disposers.push(register({ kind: 'exact', path: ROUTE + '/assets/support-wechat.jpg', handler: serveFile(SUPPORT_QR, 'image/jpeg') }))

      disposers.push(register({
        kind: 'exact',
        path: ROUTE + '/api/state',
        handler: (req, res) => {
          if (String(req.method || 'GET').toUpperCase() !== 'GET') {
            sendJson(res, 405, { ok: false, error: 'Method not allowed' })
            return
          }
          try { purgeExpiredTrash(true) } catch {}
          sendJson(res, 200, { ok: true, state })
        },
      }))

      disposers.push(register({
        kind: 'exact',
        path: ROUTE + '/api/mutate',
        handler: async (req, res) => {
          if (String(req.method || 'POST').toUpperCase() !== 'POST') {
            sendJson(res, 405, { ok: false, error: 'Method not allowed' })
            return
          }
          const body = await readBody(req)
          try {
            const next = applyMutation(body)
            sendJson(res, 200, { ok: true, state: next })
          } catch (error) {
            sendJson(res, 400, { ok: false, error: String(error && error.message || error) })
          }
        },
      }))

      // Lightweight client diagnostic sink (only boot diagnostics and errors are sent).
      disposers.push(register({
        kind: 'exact',
        path: ROUTE + '/api/log',
        handler: async (req, res) => {
          try {
            const body = await readBody(req)
            try {
              const stat = fs.statSync(LOG_FILE)
              if (stat.size > 512 * 1024) fs.renameSync(LOG_FILE, LOG_FILE + '.old')
            } catch {}
            fs.appendFileSync(LOG_FILE, new Date().toISOString() + ' ' + JSON.stringify(body).slice(0, 60000) + '\n', 'utf8')
            sendJson(res, 200, { ok: true })
          } catch (error) {
            sendJson(res, 400, { ok: false, error: String(error && error.message || error) })
          }
        },
      }))

      if (typeof webServer.tapIndex === 'function') {
        disposers.push(webServer.tapIndex((html) => {
          if (!html || html.includes(ROUTE + '/app.js')) return html
          const tag = '<script defer src="' + ROUTE + '/app.js"></script>'
          return html.includes('</body>') ? html.replace('</body>', tag + '</body>') : html + tag
        }))
      }
    })
  },
}
