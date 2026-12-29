declare const __MD_READER_AI_KEY__: string
declare const __MD_READER_AI_BASE__: string
declare const __MD_READER_AI_FALLBACK_BASE__: string

export const AI_PORT_NAME = 'mdr-ai-chat'
export const AI_MSG_EXPLAIN = 'mdr-ai-explain'
export const AI_MODELS = ['hermes', 'trae', 'gpt-6-astra', 'gpt-6.2-sol', 'abli']
export const DEFAULT_AI_MODEL = 'hermes'

export const AI_LOCAL_BASE = typeof __MD_READER_AI_BASE__ === 'string' && __MD_READER_AI_BASE__
  ? __MD_READER_AI_BASE__
  : 'http://10.126.126.1:3100/v1'
export const AI_PUBLIC_BASE = typeof __MD_READER_AI_FALLBACK_BASE__ === 'string' && __MD_READER_AI_FALLBACK_BASE__
  ? __MD_READER_AI_FALLBACK_BASE__
  : 'https://api.chaim.ink/v1'
export const AI_BUILTIN_KEY = typeof __MD_READER_AI_KEY__ === 'string' ? __MD_READER_AI_KEY__ : ''

export interface AiSettings {
  model: string
  baseUrl: string
  fallbackBaseUrl: string
  apiKey: string
}

export function buildSystemPrompt(pageTitle: string): string {
  return [
    '你是阅读网页时的即时解释助手。用户会选中一段文字请你解释。',
    '要求：',
    '1. 若选中文字是外语（如英文），先用简短的一行给出准确中文翻译，再解释核心含义或关键术语；若是中文，直接解释其中的概念、术语、公式或段落含义。',
    '2. 默认简明扼要（约150~300字，简单词句更短），条理清晰；用户追问时再按需展开。',
    '3. 直接给出内容，不要“好的”“当然”“已收到”之类的客套话或复述，也不要评价这段文字本身是不是测试文本；无论如何都围绕其中的概念、词语或句子给出有用的解释或翻译。',
    pageTitle ? `（选文所在网页标题：《${pageTitle.slice(0, 120)}》，仅作背景参考。）` : '',
  ].filter(Boolean).join('\n')
}

export function loadAiSettings(): Promise<AiSettings> {
  return new Promise(resolve => {
    chrome.storage.local.get(['aiModel', 'aiBaseUrl', 'aiKey'], (data: any) => {
      const model = data?.aiModel || DEFAULT_AI_MODEL
      resolve({
        model,
        baseUrl: (data?.aiBaseUrl || AI_LOCAL_BASE).replace(/\/+$/, ''),
        fallbackBaseUrl: AI_PUBLIC_BASE,
        apiKey: data?.aiKey || AI_BUILTIN_KEY,
      })
    })
  })
}
