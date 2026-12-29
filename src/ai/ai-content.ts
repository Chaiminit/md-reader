import {
  AI_MODELS,
  AI_PORT_NAME,
  AI_MSG_EXPLAIN,
  DEFAULT_AI_MODEL,
  buildSystemPrompt,
  loadAiSettings,
} from './config'
import styleText from './style'

interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface ActiveSession {
  host: HTMLDivElement
  shadow: ShadowRoot
  selectedText: string
  messages: ChatMessage[] // 只存在当前弹窗内存中，关闭即清空，绝不落盘
  busy: boolean
  port: chrome.runtime.Port | null
  reqId: number
  answerEl: HTMLElement | null
  statusEl: HTMLElement | null
  sendBtn: HTMLButtonElement | null
  inputEl: HTMLInputElement | null
  gotContent: boolean
  answerRaw: string
}

let session: ActiveSession | null = null
let lastTriggerAt = 0
let hintTimer: number | null = null

/** 将纯文本安全渲染为少量加粗/行内代码标签，杜绝 innerHTML 注入 */
function renderRichText(el: HTMLElement, text: string) {
  el.textContent = ''
  const parts = text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g)
  for (const part of parts) {
    if (!part) continue
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const s = document.createElement('strong')
      s.textContent = part.slice(2, -2)
      el.appendChild(s)
    } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const c = document.createElement('code')
      c.textContent = part.slice(1, -1)
      el.appendChild(c)
    } else {
      el.appendChild(document.createTextNode(part))
    }
  }
}

function scrollBodyToBottom(shadow: ShadowRoot) {
  const body = shadow.querySelector('.body') as HTMLElement | null
  if (body) body.scrollTop = body.scrollHeight
}

function closeSession() {
  if (!session) return
  session.reqId++
  try { session.port?.disconnect() } catch (_) { /* already closed */ }
  session.port = null
  if (session.host.parentNode) session.host.parentNode.removeChild(session.host)
  // 清空内存上下文（不保留历史对话）
  session.messages.length = 0
  session.answerEl = null
  session.statusEl = null
  session.inputEl = null
  session.sendBtn = null
  session = null
  window.removeEventListener('pointerdown', onGlobalPointerDown, true)
  window.removeEventListener('keydown', onGlobalKeyDown, true)
  if (hintTimer !== null) {
    clearTimeout(hintTimer)
    hintTimer = null
  }
}

function onGlobalPointerDown(e: PointerEvent) {
  if (!session) return
  if (!e.composedPath().includes(session.host)) {
    closeSession()
  }
}

function onGlobalKeyDown(e: KeyboardEvent) {
  if (!session) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeSession()
  }
}

function computePosition(shadowHost: HTMLDivElement, cardWidth: number, rect: DOMRect | null) {
  let left = 12
  let top = 80
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (rect && (rect.width > 0 || rect.height > 0)) {
    left = Math.min(Math.max(12, rect.left), Math.max(12, vw - cardWidth - 12))
    top = rect.bottom + 10
    // 给卡片预留空间，太靠下时放到选区上方
    if (top + 260 > vh) {
      top = Math.max(12, rect.top - 270)
    }
  } else {
    left = Math.max(12, (vw - cardWidth) / 2)
    top = 80
  }
  if (top + 80 > vh) top = Math.max(12, vh - 120)
  shadowHost.style.left = `${Math.round(left)}px`
  shadowHost.style.top = `${Math.round(top)}px`
}

function createCard(opts: { selectedText: string; rect: DOMRect | null; model: string; isHint?: boolean; hintText?: string }) {
  closeSession()

  const host = document.createElement('div')
  host.className = 'md-reader-ai-host'
  host.setAttribute('data-mdr-ai', '1')
  const width = opts.isHint ? 340 : Math.min(560, window.innerWidth - 24)
  host.style.cssText = `position:fixed;margin:0;padding:0;border:none;background:transparent;width:${width}px;z-index:2147483647;pointer-events:auto;`
  const shadow = host.attachShadow({ mode: 'open' })

  const style = document.createElement('style')
  style.textContent = styleText
  shadow.appendChild(style)

  const card = document.createElement('div')
  card.className = 'card'

  // Header
  const header = document.createElement('div')
  header.className = 'header'
  const title = document.createElement('span')
  title.className = 'title'
  title.textContent = 'AI 解释'

  const select = document.createElement('select')
  select.className = 'model'
  select.title = '切换解释模型'
  const modelList = AI_MODELS.includes(opts.model) ? AI_MODELS : [opts.model, ...AI_MODELS]
  for (const m of modelList) {
    const o = document.createElement('option')
    o.value = m
    o.textContent = m
    select.appendChild(o)
  }
  select.value = opts.model
  select.addEventListener('change', () => {
    const chosen = select.value
    chrome.storage.local.set({ aiModel: chosen })
  })

  const closeBtn = document.createElement('button')
  closeBtn.className = 'close'
  closeBtn.type = 'button'
  closeBtn.title = '关闭 (Esc)'
  closeBtn.textContent = '×'
  closeBtn.addEventListener('click', e => {
    e.stopPropagation()
    closeSession()
  })

  header.appendChild(title)
  header.appendChild(select)
  header.appendChild(closeBtn)
  card.appendChild(header)

  if (opts.selectedText) {
    const quote = document.createElement('div')
    quote.className = 'quote'
    quote.textContent = opts.selectedText
    quote.title = '选中的原文'
    card.appendChild(quote)
  }

  const body = document.createElement('div')
  body.className = 'body'
  const initialAnswer = document.createElement('div')
  initialAnswer.className = 'a-text'
  body.appendChild(initialAnswer)

  const initialStatus = document.createElement('div')
  initialStatus.className = 'status'
  body.appendChild(initialStatus)
  card.appendChild(body)

  // Bottom follow-up input (hint 模式隐藏输入框)
  let inputEl: HTMLInputElement | null = null
  let sendBtn: HTMLButtonElement | null = null
  if (!opts.isHint) {
    const row = document.createElement('div')
    row.className = 'input-row'
    inputEl = document.createElement('input')
    inputEl.className = 'input'
    inputEl.type = 'text'
    inputEl.placeholder = '点击此处继续追问… (Enter 发送，Esc 关闭)'
    inputEl.addEventListener('keydown', e => {
      e.stopPropagation()
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (e as any).keyCode !== 229) {
        e.preventDefault()
        void sendFollowUp()
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        closeSession()
      }
    })
    inputEl.addEventListener('keyup', e => e.stopPropagation())

    sendBtn = document.createElement('button')
    sendBtn.className = 'send'
    sendBtn.type = 'button'
    sendBtn.textContent = '发送'
    sendBtn.addEventListener('click', e => {
      e.stopPropagation()
      void sendFollowUp()
    })
    row.appendChild(inputEl)
    row.appendChild(sendBtn)
    card.appendChild(row)
  }

  // 阻止弹窗内部点击冒泡触发页面自身的点击/选词监听
  host.addEventListener('pointerdown', e => e.stopPropagation())
  host.addEventListener('click', e => e.stopPropagation())
  host.addEventListener('mousedown', e => e.stopPropagation())

  shadow.appendChild(card)
  computePosition(host, width, opts.rect)
  ;(document.body || document.documentElement).appendChild(host)

  session = {
    host,
    shadow,
    selectedText: opts.selectedText,
    messages: [],
    busy: false,
    port: null,
    reqId: 0,
    answerEl: initialAnswer,
    statusEl: initialStatus,
    sendBtn,
    inputEl,
    gotContent: false,
    answerRaw: '',
  }

  window.addEventListener('pointerdown', onGlobalPointerDown, true)
  window.addEventListener('keydown', onGlobalKeyDown, true)

  if (opts.isHint) {
    if (opts.hintText) initialAnswer.textContent = opts.hintText
    initialStatus.textContent = ''
    hintTimer = window.setTimeout(() => closeSession(), 3200)
  }

  return session
}

function setBusy(s: ActiveSession, busy: boolean) {
  s.busy = busy
  if (s.sendBtn) {
    s.sendBtn.disabled = busy
    s.sendBtn.textContent = busy ? '生成中…' : '发送'
  }
}

function askCurrentModel(s: ActiveSession, model: string) {
  closeSessionConnectionOnly(s)
  const myReqId = s.reqId
  s.gotContent = false
  s.answerRaw = ''
  setBusy(s, true)
  if (s.answerEl) s.answerEl.textContent = ''
  if (s.statusEl) {
    s.statusEl.className = 'status'
    s.statusEl.textContent = '正在连接模型…'
  }

  const port = chrome.runtime.connect({ name: AI_PORT_NAME })
  s.port = port

  port.onMessage.addListener((msg: any) => {
    if (!session || session !== s || s.reqId !== myReqId) return
    if (msg?.type === 'chunk' && typeof msg.text === 'string') {
      if (!s.gotContent) {
        s.gotContent = true
        if (s.answerEl) s.answerEl.textContent = ''
        if (s.statusEl) s.statusEl.textContent = ''
      }
      s.answerRaw += msg.text
      if (s.answerEl) s.answerEl.textContent = s.answerRaw
      scrollBodyToBottom(s.shadow)
    } else if (msg?.type === 'thinking') {
      if (!s.gotContent && s.statusEl) s.statusEl.textContent = '模型正在思考…'
    } else if (msg?.type === 'done') {
      setBusy(s, false)
      s.port = null
      if (s.gotContent) {
        s.messages.push({ role: 'assistant', content: s.answerRaw })
      }
      if (s.statusEl && s.gotContent) s.statusEl.textContent = ''
      if (s.answerEl && s.gotContent) {
        renderRichText(s.answerEl, s.answerRaw)
      }
      try { port.disconnect() } catch (_) { /* noop */ }
    } else if (msg?.type === 'error') {
      setBusy(s, false)
      s.port = null
      if (s.statusEl) {
        s.statusEl.className = 'status error'
        s.statusEl.textContent = `请求失败：${msg.error || '未知错误'}`
      }
      try { port.disconnect() } catch (_) { /* noop */ }
    }
  })

  port.onDisconnect.addListener(() => {
    if (session && session === s && s.reqId === myReqId && s.busy) {
      // 非主动断开且还在 busy，说明后台中断/异常
      setBusy(s, false)
      if (!s.gotContent && s.statusEl) {
        s.statusEl.className = 'status error'
        s.statusEl.textContent = '连接中断，请重新按 Alt+Q 或点击发送重试。'
      }
    }
  })

  port.postMessage({ type: 'chat', messages: s.messages, model })
}

function closeSessionConnectionOnly(s: ActiveSession) {
  s.reqId++
  try { s.port?.disconnect() } catch (_) { /* noop */ }
  s.port = null
}

async function sendFollowUp() {
  const s = session
  if (!s || s.busy || !s.inputEl || !s.selectedText) return
  const q = s.inputEl.value.trim()
  if (!q) return
  s.inputEl.value = ''
  if (s.statusEl) s.statusEl.textContent = ''
  const body = s.shadow.querySelector('.body') as HTMLElement

  const qLabel = document.createElement('div')
  qLabel.className = 'q-label'
  qLabel.textContent = `问：${q}`
  const newAns = document.createElement('div')
  newAns.className = 'a-text'
  const newStatus = document.createElement('div')
  newStatus.className = 'status'
  body.appendChild(qLabel)
  body.appendChild(newAns)
  body.appendChild(newStatus)
  s.answerEl = newAns
  s.statusEl = newStatus

  s.messages.push({ role: 'user', content: q })
  const sel = s.shadow.querySelector('.model') as HTMLSelectElement | null
  askCurrentModel(s, sel?.value || DEFAULT_AI_MODEL)
}

async function triggerExplain() {
  if (window.top !== window) return
  const now = Date.now()
  if (now - lastTriggerAt < 500) return
  lastTriggerAt = now
  const selection = window.getSelection()
  const text = selection ? selection.toString().trim() : ''
  const rect = selection && selection.rangeCount > 0
    ? selection.getRangeAt(0).getBoundingClientRect()
    : null

  const settings = await loadAiSettings()
  if (!text) {
    createCard({
      selectedText: '',
      rect,
      model: settings.model || DEFAULT_AI_MODEL,
      isHint: true,
      hintText: '请先用鼠标选中一段文字，再按 Alt+Q 进行 AI 解释。',
    })
    return
  }

  const s = createCard({
    selectedText: text,
    rect,
    model: settings.model || DEFAULT_AI_MODEL,
  })

  const systemPrompt = buildSystemPrompt(document.title || '')
  s.messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `【选中内容】\n${text}` },
  ]
  askCurrentModel(s, settings.model || DEFAULT_AI_MODEL)
}

// 监听后台快捷键消息（若浏览器命令快捷键触发）
chrome.runtime.onMessage.addListener((msg: any) => {
  if (msg?.type === AI_MSG_EXPLAIN) {
    void triggerExplain()
  }
})

// 主触发：页面 window 捕获阶段 Alt+Q 监听（避免 Linux GTK 截走 Alt+字母 命令快捷键）
window.addEventListener('keydown', e => {
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'q') {
    e.preventDefault()
    e.stopImmediatePropagation()
    void triggerExplain()
  }
}, true)
