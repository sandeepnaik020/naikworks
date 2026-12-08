import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import AboutPanel from './AboutPanel'
import type { AboutSection } from './AboutPanel'
import DataAnalyst from './DataAnalyst'
import { Icon } from './components/Icon'
import type { IconName } from './components/Icon'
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
import { usePersistentState } from './lib/usePersistentState'

type UploadEntry = { id: string; file: File }
type ImageRatio = '1:1' | '4:5' | '9:16'

const MAX_FILE_SIZE = 20 * 1024 * 1024
const DOCUMENT_EXTENSIONS = new Set(['pdf', 'docx', 'pptx', 'txt', 'md', 'csv'])
const IMAGE_STYLES = [
  ['minimalist', 'Minimalist'], ['cinematic', 'Cinematic'], ['vintage', 'Vintage'], ['moody', 'Moody'],
  ['luxury', 'Luxury'], ['pinterest-inspired', 'Pinterest'], ['film-photography', 'Film'], ['editorial', 'Editorial'],
]
const SUMMARY_LENGTHS: SummaryLength[] = ['short', 'medium', 'detailed']
const RATIOS: ImageRatio[] = ['1:1', '4:5', '9:16']
const HISTORY_LABELS: Record<string, string> = { summary: 'SUM', presentation: 'PPT', image: 'IMG', analysis: 'CSV', dataset: 'DATA' }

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

function ToolHead({ icon, title, description, onInfo, onReset }: { icon: IconName; title: string; description: string; onInfo: () => void; onReset: () => void }) {
  return (
    <header className="tool-head">
      <span className="tool-icon"><Icon name={icon} size={20} /></span>
      <div className="tool-title"><h2>{title}</h2><p>{description}</p></div>
      <div className="tool-actions">
        <button type="button" className="icon-button" title={`How ${title} works`} aria-label={`How ${title} works`} onClick={onInfo}><Icon name="info" size={16} /></button>
        <button type="button" className="icon-button" title={`Reset ${title}`} aria-label={`Reset ${title}`} onClick={onReset}><Icon name="refresh" size={16} /></button>
      </div>
    </header>
  )
}

function App() {
  const fileInput = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const [view, setView] = useState<'studio' | 'data'>(() => (window.location.hash === '#data' ? 'data' : 'studio'))
  const [about, setAbout] = useState<AboutSection | null>(null)
  const [uploads, setUploads] = useState<UploadEntry[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [notice, setNotice] = useState('')
  const [apiHealth, setApiHealth] = useState<ApiHealth | null>(null)
  const [isCheckingApi, setIsCheckingApi] = useState(false)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)

  const [summaryLength, setSummaryLength] = usePersistentState<SummaryLength>('nw.summary.length', 'medium')
  const [summaryText, setSummaryText] = usePersistentState('nw.summary.text', '')
  const [summary, setSummary] = usePersistentState<SummaryResponse | null>('nw.summary.result', null)
  const [isSummarizing, setIsSummarizing] = useState(false)
  const [summaryError, setSummaryError] = useState('')

  const [topic, setTopic] = usePersistentState('nw.deck.topic', '')
  const [slideCount, setSlideCount] = usePersistentState('nw.deck.count', '8')
  const [presentationStyle, setPresentationStyle] = usePersistentState('nw.deck.style', 'editorial')
  const [presentationTheme, setPresentationTheme] = usePersistentState('nw.deck.theme', 'sage')
  const [includeCoverImage, setIncludeCoverImage] = usePersistentState('nw.deck.cover', false)
  const [presentationResult, setPresentationResult] = usePersistentState<PresentationResponse | null>('nw.deck.result', null)
  const [isMakingDeck, setIsMakingDeck] = useState(false)
  const [presentationError, setPresentationError] = useState('')

  const [imagePrompt, setImagePrompt] = usePersistentState('nw.image.prompt', '')
  const [imageStyle, setImageStyle] = usePersistentState('nw.image.style', 'editorial')
  const [imageRatio, setImageRatio] = usePersistentState<ImageRatio>('nw.image.ratio', '4:5')
  const [imageResult, setImageResult] = usePersistentState<ImageResponse | null>('nw.image.result', null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [isGeneratingImage, setIsGeneratingImage] = useState(false)
  const [imageError, setImageError] = useState('')

  const documentFiles = uploads.map((upload) => upload.file)

  const refreshHistory = useCallback(async () => {
    setIsLoadingHistory(true)
    try {
      setHistory(await fetchHistory())
    } catch {
      // History is optional while the API is unavailable.
    } finally {
      setIsLoadingHistory(false)
    }
  }, [])

  const checkApi = useCallback(async () => {
    setIsCheckingApi(true)
    try {
      setApiHealth(await fetchApiHealth())
    } catch {
      setApiHealth(null)
    } finally {
      setIsCheckingApi(false)
    }
  }, [])

  function showPreview(blob: Blob) {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = URL.createObjectURL(blob)
    setImagePreview(previewUrlRef.current)
  }

  useEffect(() => {
    // Initial load: plain promises (no synchronous loading-state updates inside the effect).
    fetchHistory().then(setHistory).catch(() => undefined)
    fetchApiHealth().then(setApiHealth).catch(() => setApiHealth(null))
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  // After a page reload, fetch the remembered image again from the server.
  useEffect(() => {
    if (!imageResult || previewUrlRef.current) return
    getImagePreview(imageResult.preview_url).then(showPreview).catch(() => setImageResult(null))
  }, [imageResult, setImageResult])

  function addFiles(fileList: FileList | File[]) {
    const errors: string[] = []
    const accepted: UploadEntry[] = []
    for (const file of Array.from(fileList)) {
      if (!DOCUMENT_EXTENSIONS.has(fileExtension(file.name))) errors.push(`${file.name}: unsupported type.`)
      else if (file.size > MAX_FILE_SIZE) errors.push(`${file.name}: larger than 20 MB.`)
      else accepted.push({ id: crypto.randomUUID(), file })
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
      void refreshHistory()
    } catch (error) {
      setSummaryError(formatError(error))
    } finally {
      setIsSummarizing(false)
    }
  }

  function resetSummary() {
    setSummary(null)
    setSummaryText('')
    setSummaryLength('medium')
    setSummaryError('')
  }

  async function handleSummaryDownload(format: 'txt' | 'pdf') {
    if (!summary) return
    try {
      saveDownload(await downloadFile(`/summaries/${summary.id}/download?format=${format}`), `naikworks-summary.${format}`)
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
    form.set('topic', topic.trim())
    form.set('slide_count', slideCount)
    form.set('style', presentationStyle)
    form.set('theme', presentationTheme)
    form.set('include_cover_image', String(includeCoverImage))
    documentFiles.forEach((file) => form.append('files', file, file.name))
    try {
      setPresentationResult(await generatePresentation(form))
      void refreshHistory()
    } catch (error) {
      setPresentationError(formatError(error))
    } finally {
      setIsMakingDeck(false)
    }
  }

  function resetPresentation() {
    setPresentationResult(null)
    setTopic('')
    setSlideCount('8')
    setPresentationStyle('editorial')
    setPresentationTheme('sage')
    setIncludeCoverImage(false)
    setPresentationError('')
  }

  async function handlePresentationDownload() {
    if (!presentationResult) return
    try {
      saveDownload(await downloadFile(presentationResult.download_url), `naikworks-${slugify(presentationResult.topic)}.pptx`)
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
      showPreview(await getImagePreview(result.preview_url))
      setImageResult(result)
      void refreshHistory()
    } catch (error) {
      setImageError(formatError(error))
    } finally {
      setIsGeneratingImage(false)
    }
  }

  function resetImage() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = null
    setImagePreview(null)
    setImageResult(null)
    setImagePrompt('')
    setImageStyle('editorial')
    setImageRatio('4:5')
    setImageError('')
  }

  async function handleImageDownload() {
    if (!imageResult) return
    try {
      saveDownload(await downloadFile(imageResult.download_url), `naikworks-instagram-${imageResult.aspect_ratio.replace(':', 'x')}.png`)
    } catch (error) {
      setImageError(formatError(error))
    }
  }

  async function downloadHistoryItem(item: HistoryItem) {
    if (!item.download_url) return
    try {
      const extension = item.kind === 'presentation' ? 'pptx' : item.kind === 'image' ? 'png' : item.kind === 'analysis' ? 'csv' : 'txt'
      saveDownload(await downloadFile(item.download_url), `naikworks-${item.kind}-${item.id.slice(0, 8)}.${extension}`)
    } catch (error) {
      setNotice(formatError(error))
    }
  }

  function switchView(tab: 'studio' | 'data') {
    setView(tab)
    window.history.replaceState(null, '', tab === 'data' ? '#data' : '#studio')
    if (tab === 'studio') void refreshHistory()
  }

  const closeAbout = useCallback(() => setAbout(null), [])
  const textReady = apiHealth?.text_ai_configured
  const imageReady = apiHealth?.image_ai_configured
  const deckReady = topic.trim().length >= 4 || documentFiles.length > 0

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#studio" onClick={() => switchView('studio')} aria-label="Naikworks home"><span className="brand-icon" aria-hidden="true">n</span>naikworks</a>
        <nav className="tabs" aria-label="Workspace">
          <button type="button" className={view === 'studio' ? 'selected' : ''} aria-pressed={view === 'studio'} onClick={() => switchView('studio')}>Studio</button>
          <button type="button" className={view === 'data' ? 'selected' : ''} aria-pressed={view === 'data'} onClick={() => switchView('data')}>Data Analyst</button>
        </nav>
        <div className="topbar-right">
          <button type="button" className="status-button" onClick={() => void checkApi()} title="Re-check the API and AI providers">
            <span className={`status-dot ${textReady ? 'ok' : 'warn'}`} />{textReady ? `Text · ${apiHealth?.ai_provider}` : apiHealth ? 'Add Groq key' : 'API offline'}
            <span className={`status-dot ${imageReady ? 'ok' : 'warn'}`} />{imageReady ? `Images · ${apiHealth?.image_provider ?? 'on'}` : 'Images off'}
            <span className={isCheckingApi ? 'spin' : ''}><Icon name="refresh" size={13} /></span>
          </button>
          <button type="button" className="icon-button about-button" onClick={() => setAbout('overview')} aria-label="About this app and its architecture" title="How Naikworks works"><Icon name="info" /></button>
        </div>
      </header>

      <main id="top">
        <div hidden={view !== 'data'}><DataAnalyst onInfo={() => setAbout('analyst')} /></div>

        <div hidden={view !== 'studio'}>
          <section className="hero">
            <p className="eyebrow">AI document studio</p>
            <h1>Summaries, slide decks and visuals from your documents</h1>
            <p>Upload once, then use any of the three tools side by side. Everything is saved to your workspace and stays here when you reload.</p>
          </section>

          <section className="upload-bar" aria-label="Upload documents">
            <div
              className={`dropzone ${isDragging ? 'active' : ''}`}
              onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false) }}
              onDrop={(event) => { event.preventDefault(); setIsDragging(false); addFiles(event.dataTransfer.files) }}
            >
              <input ref={fileInput} className="file-input" type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md,.csv" onChange={(event) => { if (event.target.files) addFiles(event.target.files) }} />
              <span className="drop-icon"><Icon name="upload" size={22} /></span>
              <div><strong>Drop documents here</strong><span>PDF, DOCX, PPTX, TXT, MD, CSV · up to 20 MB each · max 8</span></div>
              <div className="drop-actions">
                <button type="button" className="icon-button" title="How uploads work" aria-label="How uploads work" onClick={() => setAbout('upload')}><Icon name="info" size={16} /></button>
                {uploads.length > 0 && <button type="button" className="btn-ghost" onClick={() => { setUploads([]); setNotice('') }}>Clear</button>}
                <button type="button" className="btn-ghost" onClick={() => fileInput.current?.click()}>Browse</button>
              </div>
            </div>
            <div className="file-chips">
              {uploads.length ? uploads.map((upload) => (
                <span className="file-chip" key={upload.id} title={upload.file.name}>
                  <b>{fileExtension(upload.file.name).toUpperCase()}</b>{upload.file.name}<small>{formatBytes(upload.file.size)}</small>
                  <button type="button" aria-label={`Remove ${upload.file.name}`} onClick={() => setUploads((current) => current.filter((item) => item.id !== upload.id))}><Icon name="close" size={12} /></button>
                </span>
              )) : <span className="muted">No files yet. Summary reads them, and PowerPoint builds the deck from them.</span>}
            </div>
            {notice && <p className="notice" role="alert">{notice}</p>}
          </section>

          <section className="tools-grid">
            <article className="tool-card accent-green" id="summary">
              <ToolHead icon="summary" title="Summary" description="Key points from your files or pasted text" onInfo={() => setAbout('summary')} onReset={resetSummary} />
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
                  <div className="result-actions"><button type="button" className="btn-ghost" onClick={() => void handleSummaryDownload('txt')}><Icon name="download" size={14} /> TXT</button><button type="button" className="btn-ghost" onClick={() => void handleSummaryDownload('pdf')}><Icon name="download" size={14} /> PDF</button></div>
                </> : <div className="placeholder">{isSummarizing ? 'Reading your documents…' : 'Your summary will appear here.'}</div>}
              </div>
            </article>

            <article className="tool-card accent-orange" id="powerpoint">
              <ToolHead icon="slides" title="PowerPoint" description="An editable deck built from your files" onInfo={() => setAbout('powerpoint')} onReset={resetPresentation} />
              <form className="tool-form" onSubmit={(event) => void handlePresentation(event)}>
                <label className="label" htmlFor="topic">Topic {documentFiles.length > 0 && <em>optional: the deck follows your files</em>}</label>
                <textarea id="topic" rows={2} maxLength={200} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder={documentFiles.length ? 'Leave empty to build from the uploaded report' : 'e.g. Solar energy adoption in India, or upload a report'} />
                <div className="field-row">
                  <label><span className="label">Slides</span><select value={slideCount} onChange={(event) => setSlideCount(event.target.value)}>{[3, 5, 8, 10, 12, 15, 20].map((number) => <option key={number} value={number}>{number}</option>)}</select></label>
                  <label><span className="label">Style</span><select value={presentationStyle} onChange={(event) => setPresentationStyle(event.target.value)}><option value="editorial">Editorial</option><option value="minimal">Minimal</option><option value="modern">Modern</option><option value="cinematic">Cinematic</option><option value="luxury">Luxury</option></select></label>
                  <label><span className="label">Theme</span><select value={presentationTheme} onChange={(event) => setPresentationTheme(event.target.value)}><option value="sage">Sage</option><option value="midnight">Midnight</option><option value="sand">Sand</option><option value="rose">Rose</option></select></label>
                </div>
                <label className="check"><input type="checkbox" checked={includeCoverImage} onChange={(event) => setIncludeCoverImage(event.target.checked)} />Add an AI cover image</label>
                <button className="btn-primary" type="submit" disabled={isMakingDeck || !deckReady}>
                  {isMakingDeck ? <><Spinner />Building deck…</> : documentFiles.length ? `Build deck from ${documentFiles.length} file${documentFiles.length > 1 ? 's' : ''}` : 'Generate PowerPoint'}
                </button>
                {presentationError && <p className="error" role="alert">{presentationError}</p>}
              </form>
              <div className="result">
                {presentationResult ? <>
                  <p className="result-title">{presentationResult.topic}<small>{presentationResult.slide_count} slides</small></p>
                  <ol className="slide-list">{presentationResult.slide_titles.map((title, index) => <li key={`${index}-${title}`}>{title}</li>)}</ol>
                  <div className="result-actions"><button type="button" className="btn-primary small" onClick={() => void handlePresentationDownload()}><Icon name="download" size={14} /> Download .pptx</button></div>
                </> : <div className="placeholder">{isMakingDeck ? 'Reading the files and writing slides…' : documentFiles.length ? 'The deck will follow the structure and facts of your files.' : 'Your slide outline will appear here.'}</div>}
              </div>
            </article>

            <article className="tool-card accent-violet" id="image">
              <ToolHead icon="image" title="Image" description="Instagram-ready AI photo" onInfo={() => setAbout('image')} onReset={resetImage} />
              <form className="tool-form" onSubmit={(event) => void handleImage(event)}>
                <label className="label" htmlFor="image-prompt">Describe the image</label>
                <textarea id="image-prompt" rows={3} maxLength={1200} value={imagePrompt} onChange={(event) => setImagePrompt(event.target.value)} placeholder="A sunlit breakfast table with fresh figs…" />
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
                {imageResult && imagePreview ? <>
                  <img className="generated" src={imagePreview} alt={`AI-generated ${imageResult.style} image: ${imageResult.prompt}`} />
                  <div className="result-actions"><span className="muted">{imageResult.style.replaceAll('-', ' ')} · {imageResult.aspect_ratio}</span><button type="button" className="btn-primary small" onClick={() => void handleImageDownload()}><Icon name="download" size={14} /> PNG</button></div>
                </> : <div className="placeholder">{isGeneratingImage ? 'Generating… usually 5–20 seconds.' : 'Your image will appear here.'}</div>}
              </div>
            </article>
          </section>

          <p className="privacy-note">Document text and prompts are sent to your configured AI providers (text: {apiHealth?.ai_provider ?? 'Groq'}, images: {apiHealth?.image_provider ?? 'image provider'}). Don’t upload sensitive material unless those providers are approved for it.</p>

          <section className="history">
            <div className="history-head">
              <h2>Recent creations</h2>
              <div className="tool-actions">
                <button className="icon-button" type="button" title="About history" aria-label="About history" onClick={() => setAbout('history')}><Icon name="info" size={16} /></button>
                <button className="btn-ghost" type="button" onClick={() => void refreshHistory()} disabled={isLoadingHistory}><span className={isLoadingHistory ? 'spin' : ''}><Icon name="refresh" size={14} /></span> Refresh</button>
              </div>
            </div>
            {history.length ? <div className="history-list">{history.map((item) => (
              <article className="history-row" key={item.id}>
                <span className={`history-type ${item.kind}`}>{HISTORY_LABELS[item.kind] ?? item.kind.slice(0, 4).toUpperCase()}</span>
                <span className="history-title">{item.title}</span>
                <span className="muted">{new Date(item.created_at).toLocaleDateString()}</span>
                {item.has_download ? <button className="icon-button" type="button" aria-label={`Download ${item.title}`} onClick={() => void downloadHistoryItem(item)}><Icon name="download" size={16} /></button> : <span />}
              </article>
            ))}</div> : <p className="muted">Your summaries, decks, images and analyses will be listed here.</p>}
          </section>
        </div>
      </main>

      <footer className="footer">
        <span className="made-by">Made with <span className="heart"><Icon name="heart" size={14} filled /></span> by <strong>Sandeep Naik</strong></span>
        <span>Naikworks · React · TypeScript · FastAPI · DuckDB</span>
      </footer>

      <AboutPanel section={about} onClose={closeAbout} />
    </div>
  )
}

export default App
