import { AI_PORT_NAME, loadAiSettings } from './config'

/** 注册 AI 流式对话后台通道（使用 Port 长连接支持流式推送与断连取消） */
export function setupAiStreamHandler() {
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== AI_PORT_NAME) return
    let abortCtrl: AbortController | null = null

    port.onDisconnect.addListener(() => {
      abortCtrl?.abort()
      abortCtrl = null
    })

    port.onMessage.addListener(async (msg: any) => {
      if (msg?.type !== 'chat' || !Array.isArray(msg.messages)) return
      abortCtrl?.abort()
      const ctrl = new AbortController()
      abortCtrl = ctrl

      try {
        const settings = await loadAiSettings()
        if (!settings.apiKey) {
          safePost(port, { type: 'error', error: '未配置 API key（缺少本地 hub-key）' })
          return
        }
        const model = typeof msg.model === 'string' && msg.model ? msg.model : settings.model

        const bases = [settings.baseUrl, settings.fallbackBaseUrl].filter(
          (b, i, arr) => b && arr.indexOf(b) === i,
        )

        let resp: Response | null = null
        let lastErr: any = null
        for (let i = 0; i < bases.length; i++) {
          try {
            resp = await fetch(`${bases[i]}/chat/completions`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${settings.apiKey}`,
                'Content-Type': 'application/json',
                Accept: 'text/event-stream',
              },
              body: JSON.stringify({ model, stream: true, messages: msg.messages }),
              signal: ctrl.signal,
            })
            // 网络连通且拿到了响应就采用；5xx 时若是内网首选可尝试公网兜底一次
            if (resp.ok || i === bases.length - 1 || (resp.status < 500 && resp.status !== 502)) {
              break
            }
            lastErr = new Error(`HTTP ${resp.status}`)
          } catch (e: any) {
            if (e?.name === 'AbortError') throw e
            lastErr = e
          }
        }

        if (!resp) throw lastErr || new Error('无法连接 api-hub')

        if (!resp.ok) {
          const errText = await resp.text()
          let detail = errText.slice(0, 300)
          try {
            const j = JSON.parse(errText)
            if (j?.error) detail = typeof j.error === 'string' ? j.error : (j.error.message || detail)
          } catch (_) { /* non-JSON */ }
          safePost(port, { type: 'error', error: `HTTP ${resp.status}: ${detail}` })
          return
        }

        if (!resp.body) {
          const text = await resp.text()
          const answer = extractContentFromJson(text)
          if (answer) safePost(port, { type: 'chunk', text: answer })
          safePost(port, { type: 'done' })
          return
        }

        const reader = resp.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        const handleLine = (raw: string) => {
          const line = raw.trim()
          if (!line.startsWith('data:')) return false
          const payload = line.slice(5).trim()
          if (payload === '[DONE]') return true
          try {
            const data = JSON.parse(payload)
            if (data?.error) {
              const errMsg = typeof data.error === 'string' ? data.error : (data.error.message || '上游错误')
              safePost(port, { type: 'error', error: String(errMsg) })
              return true
            }
            const delta = data?.choices?.[0]?.delta
            const content = delta?.content
            const reasoning = delta?.reasoning_content
            if (typeof content === 'string' && content) {
              safePost(port, { type: 'chunk', text: content })
            } else if (typeof reasoning === 'string' && reasoning) {
              safePost(port, { type: 'thinking' })
            }
          } catch (_) { /* ignore incomplete JSON chunk */ }
          return false
        }

        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''
          let stop = false
          for (const l of lines) {
            if (handleLine(l)) { stop = true; break }
          }
          if (stop) {
            try { await reader.cancel() } catch (_) { /* noop */ }
            break
          }
        }
        if (buffer.trim()) handleLine(buffer)
        safePost(port, { type: 'done' })
      } catch (err: any) {
        if (err?.name === 'AbortError') return
        safePost(port, { type: 'error', error: err?.message || String(err) })
      }
    })
  })
}

function safePost(port: chrome.runtime.Port, msg: any) {
  try { port.postMessage(msg) } catch (_) { /* port closed */ }
}

function extractContentFromJson(text: string): string {
  try {
    const j = JSON.parse(text)
    const msg = j?.choices?.[0]?.message
    return msg?.content || ''
  } catch (_) {
    return ''
  }
}

/** 后台快捷键触发时转发给当前标签页（与页面内 Alt+Q 捕获监听配合，500ms 防抖去重） */
export function notifyActiveTabExplain() {
  chrome.tabs.query({ currentWindow: true, active: true }, tabs => {
    if (!tabs.length || tabs[0].id === undefined) return
    try {
      chrome.tabs.sendMessage(tabs[0].id!, { type: 'mdr-ai-explain' }, () => {
        void chrome.runtime.lastError
      })
    } catch (_) { /* restricted page */ }
  })
}
