import { useEffect, useRef, useState } from 'react'
import './App.css'
import DataAnalyst from './DataAnalyst'
import {
  downloadFile,
  fetchApiHealth,
  fetchHistory,
  generateImage,
  generatePresentation,
  getImagePreview,
  saveDownload,
  summarizeFiles,
} from './lib/api'
import type {
  ApiHealth,
  HistoryItem,
  ImageResponse,
  PresentationResponse,
  SummaryLength,
  SummaryResponse,
} from './lib/api'

type UploadEntry = { id: string; file: File }
type GeneratedImage = ImageResponse & { localPreview: string }
type ImageRatio = '1:1' | '4:5' | '9:16'

const MAX_FILE_SIZE = 20 * 1024 * 1024
const DOCUMENT_EXTENSIONS = new Set(['pdf', 'docx', 'pptx', 'txt', 'md', 'csv'])
const IMAGE_STYLES = [
  ['minimalist', 'Minimalist'], ['cinematic', 'Cinematic'], ['vintage', 'Vintage'], ['moody', 'Moody'],
  ['luxury', 'Luxury'], ['pinterest-inspired', 'Pinterest'], ['film-photography', 'Film'], ['editorial', 'Editorial'],
]
const SUMMARY_LENGTHS: SummaryLength[] = ['short', 'medium', 'detailed']
const RATIOS: ImageRatio[] = ['1:1', '4:5', '9:16']

function fileExtension(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatError(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'presentation'
}

function Spinner() {
  return <span className="spinner" aria-hidden="true" />
}

function App() {
  const fileInput = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const [uploads, setUploads] = useState<UploadEntry[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [view, setView] = useState<'studio' | 'data'>(() => (window.location.hash === '#data' ? 'data' : 'studio'))
  const [notice, setNotice] = useState('')
  const [apiHealth, setApiHealth] = useState<ApiHealth | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])

  const [summaryLength, setSummaryLength] = useState<SummaryLength>('medium')
  const [summaryText, setSummaryText] = useState('')
  const [summary, setSummary] = useState<SummaryResponse | null>(null)
  const [isSummarizing, setIsSummarizing] = useState(false)
  const [summaryError, setSummaryError] = useState('')

  const [topic, setTopic] = useState('')
  const [slideCount, setSlideCount] = useState('8')
  const [presentationStyle, setPresentationStyle] = useState('editorial')
  const [presentationTheme, setPresentationTheme] = useState('sage')
  const [includeCoverImage, setIncludeCoverImage] = useState(false)
  const [presentationResult, setPresentationResult] = useState<PresentationResponse | null>(null)
  const [isMakingDeck, setIsMakingDeck] = useState(false)
  const [presentationError, setPresentationError] = useState('')

  const [imagePrompt, setImagePrompt] = useState('')
  const [imageStyle, setImageStyle] = useState('editorial')
  const [imageRatio, setImageRatio] = useState<ImageRatio>('4:5')
  const [generatedImage, setGeneratedImage] = useState<GeneratedImage | null>(null)
  const [isGeneratingImage, setIsGeneratingImage] = useState(false)
  const [imageError, setImageError] = useState('')

  const documentFiles = uploads.map((upload) => upload.file)

  useEffect(() => {
    void fetchHistory().then(setHistory).catch(() => undefined)
    void fetchApiHealth().then(setApiHealth).catch(() => setApiHealth(null))
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  async function refreshHistory() {
    try {
      setHistory(await fetchHistory())
    } catch {
      // History is optional while the API is unavailable.
    }
  }

  function addFiles(fileList: FileList | File[]) {
    const errors: string[] = []
    const accepted: UploadEntry[] = []
    for (const file of Array.from(fileList)) {
      if (!DOCUMENT_EXTENSIONS.has(fileExtension(file.name))) {
        errors.push(`${file.name}: unsupported type.`)
      } else if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name}: larger than 20 MB.`)
      } else {
        accepted.push({ id: crypto.randomUUID(), file })
      }
    }
    setUploads((current) => [...current, ...accepted].slice(0, 8))
    setNotice(errors.join(' '))
    if (fileInput.current) fileInput.current.value = ''
  }

  async function handleSummary(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSummarizing) return
    setSummaryError('')
    setIsSummarizing(true)
    try {
      setSummary(await summarizeFiles(documentFiles, summaryText, summaryLength))
      await refreshHistory()
    } catch (error) {
      setSummaryError(formatError(error))
    } finally {
      setIsSummarizing(false)
    }
  }

  async function handleSummaryDownload(format: 'txt' | 'pdf') {
    if (!summary) return
    try {
      const blob = await downloadFile(`/summaries/${summary.id}/download?format=${format}`)
      saveDownload(blob, `naikworks-summary.${format}`)
    } catch (error) {
      setSummaryError(formatError(error))
    }
  }

  async function handlePresentation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isMakingDeck) return
    setPresentationError('')
    setIsMakingDeck(true)
    const form = new FormData()
    form.set('topic', topic)
    form.set('slide_count', slideCount)
    form.set('style', presentationStyle)
    form.set('theme', presentationTheme)
    form.set('include_cover_image', String(includeCoverImage))
    documentFiles.forEach((file) => form.append('files', file, file.name))
    try {
      const result = await generatePresentation(form)
      setPresentationResult(result)
      await refreshHistory()
    } catch (error) {
      setPresentationError(formatError(error))
    } finally {
      setIsMakingDeck(false)
    }
  }

  async function handlePresentationDownload() {
    if (!presentationResult) return
    try {
      const file = await downloadFile(presentationResult.download_url)
      saveDownload(file, `naikworks-${slugify(presentationResult.topic)}.pptx`)
    } catch (error) {
      setPresentationError(formatError(error))
    }
  }

  async function handleImage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isGeneratingImage) return
    setImageError('')
    setIsGeneratingImage(true)
    try {
      const result = await generateImage({ prompt: imagePrompt, style: imageStyle, aspect_ratio: imageRatio })
      const imageBlob = await getImagePreview(result.preview_url)
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      const localPreview = URL.createObjectURL(imageBlob)
      previewUrlRef.current = localPreview
      setGeneratedImage({ ...result, localPreview })
      await refreshHistory()
    } catch (error) {
      setImageError(formatError(error))
    } finally {
      setIsGeneratingImage(false)
    }
  }

  async function handleImageDownload() {
    if (!generatedImage) return
    try {
      const blob = await downloadFile(generatedImage.download_url)
      saveDownload(blob, `naikworks-instagram-${generatedImage.aspect_ratio.replace(':', 'x')}.png`)
    } catch (error) {
      setImageError(formatError(error))
    }
  }

  async function downloadHistoryItem(item: HistoryItem) {
    if (!item.download_url) return
    try {
      const blob = await downloadFile(item.download_url)
      const extension = item.kind === 'presentation' ? 'pptx' : item.kind === 'image' ? 'png' : item.kind === 'analysis' ? 'csv' : 'txt'
      saveDownload(blob, `naikworks-${item.kind}-${item.id.slice(0, 8)}.${extension}`)
    } catch (error) {
      setNotice(formatError(error))
    }
  }

  function handleDrop(event: React.DragEvent<HTMLElement>) {
    event.preventDefault()
    setIsDragging(false)
    addFiles(event.dataTransfer.files)
  }

  const textReady = apiHealth?.text_ai_configured
  const imageReady = apiHealth?.image_ai_configured

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Naikworks home"><span className="brand-icon" aria-hidden="true">n.</span>naikworks</a>
        <nav className="tabs" aria-label="Workspace">
          {(['studio', 'data'] as const).map((tab) => (
            <button key={tab} type="button" className={view === tab ? 'selected' : ''} aria-pressed={view === tab} onClick={() => { setView(tab); window.history.replaceState(null, '', tab === 'data' ? '#data' : '#studio'); if (tab === 'studio') void refreshHistory() }}>
              {tab === 'studio' ? 'Studio' : 'Data Analyst'}
            </button>
          ))}
        </nav>
        <div className="status-pills">
          <span className={`status-pill ${textReady ? 'ok' : 'warn'}`}><i />{textReady ? `Text AI · ${apiHealth?.ai_provider}` : apiHealth ? 'Add Groq key' : 'API offline'}</span>
          <span className={`status-pill ${imageReady ? 'ok' : 'warn'}`}><i />{imageReady ? `Images · ${apiHealth?.image_provider ?? 'ready'}` : 'Images off'}</span>
        </div>
      </header>

      <main id="top">
        <div hidden={view !== 'data'}><DataAnalyst /></div>
        <div hidden={view !== 'studio'}>
        <section className="hero">
          <h1>Turn documents into <span className="grad">summaries, slides &amp; visuals</span></h1>
          <p>Upload once, then summarize, build an editable PowerPoint, or create an Instagram-ready image — all side by side.</p>
        </section>

        <section className="upload-bar" aria-label="Upload documents">
          <div
            className={`dropzone ${isDragging ? 'active' : ''}`}
            onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false) }}
            onDrop={handleDrop}
          >
            <input ref={fileInput} className="file-input" type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md,.csv" onChange={(event) => { if (event.target.files) addFiles(event.target.files) }} />
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15.5v3A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-3" /></svg>
            <div><strong>Drop documents here</strong><span>PDF, DOCX, PPTX, TXT, MD, CSV · up to 20 MB each · max 8</span></div>
            <button type="button" className="btn-ghost" onClick={() => fileInput.current?.click()}>Browse</button>
          </div>
          <div className="file-chips">
            {uploads.length ? uploads.map((upload) => (
              <span className="file-chip" key={upload.id} title={upload.file.name}>
                <b>{fileExtension(upload.file.name).toUpperCase()}</b>{upload.file.name}<small>{formatBytes(upload.file.size)}</small>
                <button type="button" aria-label={`Remove ${upload.file.name}`} onClick={() => setUploads((current) => current.filter((item) => item.id !== upload.id))}>×</button>
              </span>
            )) : <span className="muted">No files yet — files are used by Summary and as PowerPoint reference material.</span>}
          </div>
          {notice && <p className="notice" role="alert">{notice}</p>}
        </section>

        <section className="tools-grid">
          {/* 1. Summary */}
          <article className="tool-card accent-green" id="summary">
            <header className="tool-head"><span className="tool-icon">≡</span><div><h2>Summary</h2><p>Key points from your files or pasted text</p></div></header>
            <form className="tool-form" onSubmit={(event) => void handleSummary(event)}>
              <label className="label" htmlFor="summary-text">Paste text <em>optional</em></label>
              <textarea id="summary-text" rows={4} maxLength={120000} value={summaryText} onChange={(event) => setSummaryText(event.target.value)} placeholder="Paste notes or an article…" />
              <span className="label">Length</span>
              <div className="segmented">{SUMMARY_LENGTHS.map((value) => <button key={value} type="button" className={summaryLength === value ? 'selected' : ''} aria-pressed={summaryLength === value} onClick={() => setSummaryLength(value)}>{value}</button>)}</div>
              <button className="btn-primary" type="submit" disabled={isSummarizing || (!documentFiles.length && !summaryText.trim())}>
                {isSummarizing ? <><Spinner />Summarizing…</> : `Summarize ${documentFiles.length ? `${documentFiles.length} file${documentFiles.length > 1 ? 's' : ''}` : 'text'}`}
              </button>
              {summaryError && <p className="error" role="alert">{summaryError}</p>}
            </form>
            <div className="result">
              {summary ? <>
                <p className="summary-text">{summary.summary}</p>
                {summary.key_takeaways.length > 0 && <><span className="label">Key takeaways</span><ul>{summary.key_takeaways.map((point) => <li key={point}>{point}</li>)}</ul></>}
                {summary.headings.length > 0 && <div className="tags">{summary.headings.map((heading) => <span key={heading}>{heading}</span>)}</div>}
                <div className="result-actions"><button type="button" className="btn-ghost" onClick={() => void handleSummaryDownload('txt')}>TXT ↓</button><button type="button" className="btn-ghost" onClick={() => void handleSummaryDownload('pdf')}>PDF ↓</button></div>
              </> : <div className="placeholder">{isSummarizing ? 'Reading your documents…' : 'Your summary will appear here.'}</div>}
            </div>
          </article>

          {/* 2. PowerPoint */}
          <article className="tool-card accent-orange" id="powerpoint">
            <header className="tool-head"><span className="tool-icon">▤</span><div><h2>PowerPoint</h2><p>An editable .pptx deck from a topic</p></div></header>
            <form className="tool-form" onSubmit={(event) => void handlePresentation(event)}>
              <label className="label" htmlFor="topic">Topic</label>
              <textarea id="topic" rows={2} minLength={4} maxLength={200} required value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. Solar energy adoption in India" />
              <div className="field-row">
                <label><span className="label">Slides</span><select value={slideCount} onChange={(event) => setSlideCount(event.target.value)}>{[3, 5, 8, 10, 12, 15, 20].map((number) => <option key={number} value={number}>{number}</option>)}</select></label>
                <label><span className="label">Style</span><select value={presentationStyle} onChange={(event) => setPresentationStyle(event.target.value)}><option value="editorial">Editorial</option><option value="minimal">Minimal</option><option value="modern">Modern</option><option value="cinematic">Cinematic</option><option value="luxury">Luxury</option></select></label>
                <label><span className="label">Theme</span><select value={presentationTheme} onChange={(event) => setPresentationTheme(event.target.value)}><option value="sage">Sage</option><option value="midnight">Midnight</option><option value="sand">Sand</option><option value="rose">Rose</option></select></label>
              </div>
              <label className="check"><input type="checkbox" checked={includeCoverImage} onChange={(event) => setIncludeCoverImage(event.target.checked)} />Add an AI cover image</label>
              <button className="btn-primary" type="submit" disabled={isMakingDeck || topic.trim().length < 4}>
                {isMakingDeck ? <><Spinner />Building deck…</> : 'Generate PowerPoint'}
              </button>
              {presentationError && <p className="error" role="alert">{presentationError}</p>}
            </form>
            <div className="result">
              {presentationResult ? <>
                <p className="result-title">{presentationResult.topic}<small>{presentationResult.slide_count} slides</small></p>
                <ol className="slide-list">{presentationResult.slide_titles.map((title, index) => <li key={`${index}-${title}`}>{title}</li>)}</ol>
                <div className="result-actions"><button type="button" className="btn-primary small" onClick={() => void handlePresentationDownload()}>Download .pptx ↓</button></div>
              </> : <div className="placeholder">{isMakingDeck ? 'Writing slides…' : documentFiles.length ? `${documentFiles.length} uploaded file(s) will be used as reference.` : 'Your slide outline will appear here.'}</div>}
            </div>
          </article>

          {/* 3. Image */}
          <article className="tool-card accent-violet" id="image">
            <header className="tool-head"><span className="tool-icon">◐</span><div><h2>Image</h2><p>Instagram-ready AI photo</p></div></header>
            <form className="tool-form" onSubmit={(event) => void handleImage(event)}>
              <label className="label" htmlFor="image-prompt">Describe the image</label>
              <textarea id="image-prompt" rows={3} minLength={8} maxLength={1200} required value={imagePrompt} onChange={(event) => setImagePrompt(event.target.value)} placeholder="A sunlit breakfast table with fresh figs…" />
              <span className="label">Aesthetic</span>
              <div className="chips">{IMAGE_STYLES.map(([value, label]) => <button key={value} type="button" className={imageStyle === value ? 'selected' : ''} aria-pressed={imageStyle === value} onClick={() => setImageStyle(value)}>{label}</button>)}</div>
              <span className="label">Format</span>
              <div className="segmented">{RATIOS.map((ratio) => <button key={ratio} type="button" className={imageRatio === ratio ? 'selected' : ''} aria-pressed={imageRatio === ratio} onClick={() => setImageRatio(ratio)}>{ratio}</button>)}</div>
              <button className="btn-primary" type="submit" disabled={isGeneratingImage || imagePrompt.trim().length < 8}>
                {isGeneratingImage ? <><Spinner />Creating image…</> : 'Generate image'}
              </button>
              {imageError && <p className="error" role="alert">{imageError}</p>}
            </form>
            <div className="result">
              {generatedImage ? <>
                <img className="generated" src={generatedImage.localPreview} alt={`AI-generated ${generatedImage.style} image: ${generatedImage.prompt}`} />
                <div className="result-actions"><span className="muted">{generatedImage.style.replaceAll('-', ' ')} · {generatedImage.aspect_ratio}</span><button type="button" className="btn-primary small" onClick={() => void handleImageDownload()}>PNG ↓</button></div>
              </> : <div className="placeholder">{isGeneratingImage ? 'Painting… usually 5–20 seconds.' : 'Your image will appear here.'}</div>}
            </div>
          </article>
        </section>

        <p className="privacy-note">ⓘ Document text and prompts are sent to your configured AI providers (text: {apiHealth?.ai_provider ?? 'Groq'}, images: {apiHealth?.image_provider ?? 'image provider'}). Don’t upload sensitive material unless those providers are approved for it.</p>

        <section className="history">
          <div className="history-head"><h2>Recent creations</h2><button className="btn-ghost" type="button" onClick={() => void refreshHistory()}>Refresh ↻</button></div>
          {history.length ? <div className="history-list">{history.map((item) => (
            <article className="history-row" key={item.id}>
              <span className={`history-type ${item.kind}`}>{({ summary: 'SUM', presentation: 'PPT', image: 'IMG', analysis: 'CSV', dataset: 'DATA' } as Record<string, string>)[item.kind] ?? item.kind.slice(0, 4).toUpperCase()}</span>
              <span className="history-title">{item.title}</span>
              <span className="muted">{new Date(item.created_at).toLocaleDateString()}</span>
              {item.has_download && <button className="btn-ghost" type="button" onClick={() => void downloadHistoryItem(item)}>↓</button>}
            </article>
          ))}</div> : <p className="muted">Your summaries, decks and images for this browser will be listed here.</p>}
        </section>
        </div>
      </main>

      <footer className="footer"><span>naikworks</span><span>React · TypeScript · FastAPI</span></footer>
    </div>
  )
}

export default App
