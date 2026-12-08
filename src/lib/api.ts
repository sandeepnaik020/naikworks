const API_ROOT = '/api/v1'
const SESSION_KEY = 'naikworks-workspace-id'

export type SummaryLength = 'short' | 'medium' | 'detailed'
export type SummaryResponse = {
  id: string
  summary: string
  headings: string[]
  key_takeaways: string[]
  bullet_points: string[]
  source_files: string[]
  length: SummaryLength
  created_at: string
}

export type PresentationResponse = {
  id: string
  topic: string
  slide_count: number
  slide_titles: string[]
  download_url: string
  created_at: string
}

export type ImageResponse = {
  id: string
  prompt: string
  style: string
  aspect_ratio: '1:1' | '4:5' | '9:16'
  preview_url: string
  download_url: string
  created_at: string
}

export type HistoryItem = {
  id: string
  kind: 'summary' | 'presentation' | 'image' | 'analysis' | 'dataset'
  title: string
  created_at: string
  has_download: boolean
  download_url?: string | null
}

export type ApiHealth = {
  status: string
  service: string
  ai_provider: string
  text_ai_configured: boolean
  image_ai_configured: boolean
  image_provider?: string
}

function sessionId() {
  let value = window.localStorage.getItem(SESSION_KEY)
  if (!value) {
    value = window.crypto.randomUUID()
    window.localStorage.setItem(SESSION_KEY, value)
  }
  return value
}

function headers(extra?: HeadersInit): Headers {
  const result = new Headers(extra)
  result.set('X-Session-ID', sessionId())
  return result
}

async function getError(response: Response) {
  try {
    const body = await response.json() as { detail?: string | Array<{ msg?: string }> }
    if (typeof body.detail === 'string') return body.detail
    if (Array.isArray(body.detail)) return body.detail.map((item) => item.msg).filter(Boolean).join(' ')
  } catch {
    // Keep a useful message when a proxy returns a non-JSON error.
  }
  return `Request failed (${response.status}). Is the Naikworks API running?`
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, {
    ...init,
    headers: headers(init?.headers),
  })
  if (!response.ok) throw new Error(await getError(response))
  return response.json() as Promise<T>
}

async function requestBlob(path: string) {
  const response = await fetch(`${API_ROOT}${path}`, { headers: headers() })
  if (!response.ok) throw new Error(await getError(response))
  return response.blob()
}

export function summarizeFiles(files: File[], text: string, length: SummaryLength) {
  const form = new FormData()
  form.set('length', length)
  if (text.trim()) form.set('text', text.trim())
  files.forEach((file) => form.append('files', file, file.name))
  return requestJson<SummaryResponse>('/summaries', { method: 'POST', body: form })
}

export function generatePresentation(form: FormData) {
  return requestJson<PresentationResponse>('/presentations', { method: 'POST', body: form })
}

export function generateImage(input: { prompt: string; style: string; aspect_ratio: string }) {
  return requestJson<ImageResponse>('/images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function getImagePreview(path: string) {
  return requestBlob(path.replace(/^\/api\/v1/, ''))
}

export function downloadFile(path: string) {
  return requestBlob(path.replace(/^\/api\/v1/, ''))
}

export async function fetchHistory() {
  return requestJson<HistoryItem[]>('/history?limit=12')
}

export function fetchApiHealth() {
  return requestJson<ApiHealth>('/health')
}

export function saveDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

// ---------------------------------------------------------------- data analyst

export type DatasetColumn = {
  name: string
  type: string
  distinct: number | null
  null_percent: number
  min: unknown
  max: unknown
  top_values?: unknown[]
}

export type Dataset = {
  id: string
  filename: string
  row_count: number
  columns: DatasetColumn[]
  sample_rows: Record<string, unknown>[]
  suggestions: string[]
}

export type ChartData = {
  type: 'bar' | 'line' | 'area' | 'scatter' | 'pie'
  title: string
  x_label: string
  y_label: string
  note: string
  labels: unknown[]
  datasets: { label: string; data: unknown[]; projected?: boolean }[]
}

export type AnalysisResult = {
  id: string
  question: string
  answer: string
  insights: string[]
  verified: boolean
  verification_note: string
  sql: string
  plan: string
  steps: string[]
  columns: string[]
  rows: Record<string, unknown>[]
  row_count: number
  truncated: boolean
  chart: ChartData | null
  download_url: string
  created_at: string
}

export function uploadDataset(file: File) {
  const form = new FormData()
  form.set('file', file, file.name)
  return requestJson<Dataset>('/datasets', { method: 'POST', body: form })
}

export function askDataset(datasetId: string, question: string, history: { question: string; sql: string }[]) {
  return requestJson<AnalysisResult>(`/datasets/${datasetId}/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history: history.slice(-3) }),
  })
}

export function getDataset(datasetId: string) {
  return requestJson<Dataset>(`/datasets/${datasetId}`)
}
