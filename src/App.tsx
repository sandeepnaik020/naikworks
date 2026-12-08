import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { formatBytes, processUpload } from './lib/documentProcessing'
import type { ProcessedUpload, VisualPage } from './lib/documentProcessing'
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
  HistoryItem,
  ApiHealth,
  ImageResponse,
  PresentationResponse,
  SummaryLength,
  SummaryResponse,
} from './lib/api'

type UploadState = 'reading' | 'ready' | 'error'
type UploadEntry = {
  id: string
  file: File
  state: UploadState
  kind: string
  visualPages: VisualPage[]
  error?: string
}
type GeneratedImage = ImageResponse & { localPreview: string }

const MAX_FILE_SIZE = 20 * 1024 * 1024
const DOCUMENT_EXTENSIONS = new Set(['pdf', 'docx', 'pptx', 'txt', 'md', 'csv'])
const SUPPORTED_EXTENSIONS = new Set([...DOCUMENT_EXTENSIONS, 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'])
const IMAGE_STYLES = [
  ['minimalist', 'Minimalist'], ['cinematic', 'Cinematic'], ['vintage', 'Vintage'], ['moody', 'Moody'],
  ['luxury', 'Luxury'], ['pinterest-inspired', 'Pinterest'], ['film-photography', 'Film photography'], ['editorial', 'Editorial'],
]

function fileExtension(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

function fileTone(kind: string) {
  if (kind.includes('PDF')) return 'pdf'
  if (kind.includes('Word')) return 'word'
  if (kind.includes('PowerPoint')) return 'slides'
  if (kind === 'Image') return 'image'
  return 'text'
}

function formatError(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function App() {
  const fileInput = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const [uploads, setUploads] = useState<UploadEntry[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [isSummarizing, setIsSummarizing] = useState(false)
  const [isMakingDeck, setIsMakingDeck] = useState(false)
  const [isGeneratingImage, setIsGeneratingImage] = useState(false)
  const [notice, setNotice] = useState('')
  const [summaryError, setSummaryError] = useState('')
  const [presentationError, setPresentationError] = useState('')
  const [imageError, setImageError] = useState('')
  const [summaryLength, setSummaryLength] = useState<SummaryLength>('medium')
  const [summaryText, setSummaryText] = useState('')
  const [summary, setSummary] = useState<SummaryResponse | null>(null)
  const [topic, setTopic] = useState('')
  const [slideCount, setSlideCount] = useState('8')
  const [presentationStyle, setPresentationStyle] = useState('editorial')
  const [presentationTheme, setPresentationTheme] = useState('sage')
  const [includeCoverImage, setIncludeCoverImage] = useState(false)
  const [presentationResult, setPresentationResult] = useState<PresentationResponse | null>(null)
  const [imagePrompt, setImagePrompt] = useState('')
  const [imageStyle, setImageStyle] = useState('editorial')
  const [imageRatio, setImageRatio] = useState<'1:1' | '4:5' | '9:16'>('4:5')
  const [generatedImage, setGeneratedImage] = useState<GeneratedImage | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [apiHealth, setApiHealth] = useState<ApiHealth | null>(null)

  const readyUploads = useMemo(() => uploads.filter((upload) => upload.state === 'ready'), [uploads])
  const isProcessing = uploads.some((upload) => upload.state === 'reading')
  const documentUploads = readyUploads.filter((upload) => DOCUMENT_EXTENSIONS.has(fileExtension(upload.file.name)))
  const visualPages = readyUploads.flatMap((upload) => upload.visualPages.map((page) => ({ ...page, source: upload.file.name })))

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

  async function addFiles(fileList: FileList | File[]) {
    const selected = Array.from(fileList)
    if (!selected.length) return
    setNotice('')
    const entries: UploadEntry[] = []
    const errors: string[] = []

    for (const [index, file] of selected.entries()) {
      const extension = fileExtension(file.name)
      if (!SUPPORTED_EXTENSIONS.has(extension)) {
        errors.push(`${file.name}: unsupported file type.`)
        continue
      }
      if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name}: larger than the 20 MB limit.`)
        continue
      }
      entries.push({ id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`, file, state: 'reading', kind: 'Reading file', visualPages: [] })
    }

    if (entries.length) {
      setUploads((current) => [...current, ...entries])
      for (const entry of entries) {
        try {
          const result: ProcessedUpload = await processUpload(entry.file)
          setUploads((current) => current.map((item) => item.id === entry.id ? { ...item, state: 'ready', kind: result.kind, visualPages: result.visualPages } : item))
        } catch (error) {
          setUploads((current) => current.map((item) => item.id === entry.id ? { ...item, state: 'error', error: formatError(error) } : item))
        }
      }
    }

    if (errors.length) setNotice(errors.join(' '))
    if (fileInput.current) fileInput.current.value = ''
  }

  function removeUpload(id: string) {
    setUploads((current) => current.filter((upload) => upload.id !== id))
  }

  async function handleSummary(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSummarizing) return
    setSummaryError('')
    setIsSummarizing(true)
    try {
      const result = await summarizeFiles(documentUploads.map((upload) => upload.file), summaryText, summaryLength)
      setSummary(result)
      await refreshHistory()
    } catch (error) {
      setSummaryError(formatError(error))
    } finally {
      setIsSummarizing(false)
    }
  }

  async function handleSummaryDownload(format: 'txt' | 'pdf') {
    if (!summary) return
    setSummaryError('')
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
    documentUploads.forEach(({ file }) => form.append('files', file, file.name))
    try {
      const result = await generatePresentation(form)
      const file = await downloadFile(result.download_url)
      saveDownload(file, `naikworks-${result.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'presentation'}.pptx`)
      setPresentationResult(result)
      await refreshHistory()
    } catch (error) {
      setPresentationError(formatError(error))
    } finally {
      setIsMakingDeck(false)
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
      const extension = item.kind === 'presentation' ? 'pptx' : item.kind === 'image' ? 'png' : 'txt'
      saveDownload(blob, `naikworks-${item.kind}-${item.id.slice(0, 8)}.${extension}`)
    } catch (error) {
      setNotice(formatError(error))
    }
  }

  function handleDrop(event: React.DragEvent<HTMLElement>) {
    event.preventDefault()
    setIsDragging(false)
    void addFiles(event.dataTransfer.files)
  }

  return (
    <div className="workspace">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Naikworks home"><span className="brand-icon" aria-hidden="true">n.</span><span>naikworks<span className="brand-period">.</span></span></a>
        <nav className="topnav" aria-label="Page navigation">
          <a href="#workspace">Workspace</a><a href="#quick-read">Summary</a><a href="#presentation-generator">PowerPoint</a><a href="#image-generator">Image studio</a>
        </nav>
        <div className={`privacy-tag ${apiHealth?.text_ai_configured ? 'provider-connected' : ''}`} title={apiHealth?.image_ai_configured ? 'Text and image AI providers are configured.' : 'Text AI uses Groq. Image generation needs a separate image-provider key.'}><span />{apiHealth?.text_ai_configured ? `${apiHealth.ai_provider} AI connected` : 'Add Groq key to enable AI'}</div>
      </header>

      <main id="home">
        <section className="welcome-row">
          <div className="welcome-copy">
            <p className="kicker"><span className="kicker-line" /> YOUR FILES, WITH THE STORY PULLED TOGETHER</p>
            <h1>Make sense of<br /><em>the whole picture.</em></h1>
            <p className="welcome-description">Create clear summaries, polished presentations, and on-brand imagery with a thoughtful set of AI tools—all in one place.</p>
            <div className="promise-row"><span className="promise-icon">✳</span> Files are sent to your configured Naikworks backend and AI provider.</div>
          </div>
          <div className="welcome-art" aria-label="Naikworks file studio illustration">
            <div className="art-backdrop" /><div className="paper paper-back"><span /> <i /> <i /> <i /></div>
            <div className="paper paper-front"><span className="paper-badge">NW</span><strong>Good ideas<br />come together.</strong><i /><i /><i /></div>
            <div className="art-orbit orbit-a" /><div className="art-orbit orbit-b" />
            <span className="art-star star-a">✳</span><span className="art-star star-b">✦</span><span className="art-label">A clearer view, in a few clicks</span>
          </div>
        </section>

        <section className="upload-section" id="workspace">
          <div className="section-heading"><div><p className="section-index">01 <span>/</span> ADD YOUR MATERIAL</p><h2>Start with your files</h2></div><p className="section-aside">PDF, Word, PowerPoint, text, spreadsheets-as-CSV, or images.<br />Up to 20 MB per file.</p></div>
          <div className={`dropzone ${isDragging ? 'dropzone-active' : ''}`} onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false) }} onDrop={handleDrop}>
            <input ref={fileInput} className="file-input" type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.gif,.avif" onChange={(event) => { if (event.target.files) void addFiles(event.target.files) }} />
            <div className="upload-symbol"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15.5v3A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-3" /></svg></div>
            <div className="dropzone-copy"><h3>Drop your files here</h3><p>We’ll prepare them for the selected AI tool.</p></div>
            <button type="button" className="browse-button" onClick={() => fileInput.current?.click()}>Browse files <span>↗</span></button>
            <div className="accepted-types"><span>PDF</span><span>DOCX</span><span>PPTX</span><span>TXT</span><span>CSV</span><span>IMAGES</span></div>
          </div>
          {notice && <p className="notice" role="alert">{notice}</p>}
        </section>

        <section className="results-section" id="quick-read">
          <div className="section-heading results-heading"><div><p className="section-index">02 <span>/</span> AI DOCUMENT SUMMARY</p><h2>A good place to begin</h2></div><div className="result-stats"><div><strong>{documentUploads.length.toString().padStart(2, '0')}</strong><span>DOCS READY</span></div><div><strong>{visualPages.length.toLocaleString()}</strong><span>VISUALS READY</span></div></div></div>
          <div className="brief-layout">
            <div className="file-list-panel">
              <div className="panel-topline"><div><span className="panel-dot" /> YOUR BATCH</div><span>{uploads.length} {uploads.length === 1 ? 'FILE' : 'FILES'}</span></div>
              {uploads.length ? <div className="file-list">{uploads.map((upload) => <article className="file-row" key={upload.id}>
                <div className={`file-type ${fileTone(upload.kind)}`} aria-hidden="true">{upload.state === 'reading' ? <span className="mini-spinner" /> : upload.state === 'error' ? '!' : fileTone(upload.kind).toUpperCase().slice(0, 3)}</div>
                <div className="file-info"><strong title={upload.file.name}>{upload.file.name}</strong><span>{upload.state === 'reading' ? 'Preparing preview…' : upload.state === 'error' ? upload.error : `${upload.kind} · ${formatBytes(upload.file.size)}`}</span></div>
                <div className={`file-state ${upload.state}`}>{upload.state === 'ready' ? 'READY' : upload.state === 'reading' ? 'READING' : 'ISSUE'}</div>
                <button className="remove-file" type="button" aria-label={`Remove ${upload.file.name}`} onClick={() => removeUpload(upload.id)}>×</button>
              </article>)}</div> : <div className="empty-files"><span className="empty-file-icon">＋</span><strong>Your file list will appear here</strong><p>Add a document or image above to begin your brief.</p></div>}
              <div className="file-list-foot"><span>BACKEND SESSION</span><span><i /> {isProcessing ? 'PREPARING' : 'READY WHEN YOU ARE'}</span></div>
            </div>

            <article className="summary-card">
              <div className="summary-header"><span className="summary-icon">✳</span><span>THE QUICK READ</span><span className="local-chip">AI</span></div>
              {summary ? <div className="summary-output">
                <h3>Your summary, at a glance.</h3>
                <p className="summary-copy">{summary.summary}</p>
                {summary.headings.length > 0 && <div className="summary-subsection"><span>HEADINGS</span><div className="theme-pills">{summary.headings.map((heading) => <span key={heading}>{heading}</span>)}</div></div>}
                {summary.key_takeaways.length > 0 && <div className="summary-subsection"><span>KEY TAKEAWAYS</span><ul>{summary.key_takeaways.slice(0, 4).map((point) => <li key={point}>{point}</li>)}</ul></div>}
                <div className="summary-downloads"><button type="button" className="small-download" onClick={() => void handleSummaryDownload('txt')}>Download TXT</button><button type="button" className="small-download" onClick={() => void handleSummaryDownload('pdf')}>Download PDF</button></div>
              </div> : <div className="summary-empty"><span className="summary-empty-art">↗</span><h3>Your summary starts here</h3><p>Summarize your uploaded documents, or paste text below. Choose how much detail you need.</p><span className="summary-method">POWERED BY YOUR CONFIGURED AI MODEL</span></div>}
              <form className="summary-form" onSubmit={(event) => void handleSummary(event)}>
                <label className="field-label" htmlFor="summary-text">ADD OR PASTE TEXT <span>OPTIONAL</span></label>
                <textarea id="summary-text" className="text-input summary-text-input" rows={3} maxLength={120000} value={summaryText} onChange={(event) => setSummaryText(event.target.value)} placeholder="Paste notes or an excerpt to include in the summary…" />
                <div className="summary-form-footer"><label className="compact-select-label" htmlFor="summary-length">LENGTH<select id="summary-length" className="compact-select" value={summaryLength} onChange={(event) => setSummaryLength(event.target.value as SummaryLength)}><option value="short">Short</option><option value="medium">Medium</option><option value="detailed">Detailed</option></select></label><button className="deck-button" type="submit" disabled={isSummarizing || isProcessing || (!documentUploads.length && !summaryText.trim())}>{isSummarizing ? 'Summarizing…' : 'Generate AI summary'}<span aria-hidden="true">↗</span></button></div>
                {summaryError && <p className="tool-error" role="alert">{summaryError}</p>}
              </form>
            </article>
          </div>
          <div className="method-note"><span>ⓘ</span> Document text is sent to your configured AI provider for processing. Don’t upload sensitive material unless your provider and deployment are approved for it.</div>
        </section>

        <section className="tool-section" id="presentation-generator">
          <div className="section-heading"><div><p className="section-index">03 <span>/</span> AI POWERPOINT GENERATOR</p><h2>Give your idea a good story.</h2></div><p className="section-aside">An editable presentation, built around<br />your topic and optional reference files.</p></div>
          <div className="tool-card presentation-tool">
            <form className="tool-form" onSubmit={(event) => void handlePresentation(event)}>
              <label className="field-label" htmlFor="presentation-topic">PRESENTATION TOPIC</label>
              <textarea id="presentation-topic" className="text-input topic-input" rows={2} minLength={4} maxLength={200} required value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. A launch plan for a sustainable homeware brand" />
              <div className="form-grid">
                <label className="form-field"><span>SLIDE COUNT</span><select value={slideCount} onChange={(event) => setSlideCount(event.target.value)}>{[3, 5, 8, 10, 12, 15, 20].map((number) => <option key={number} value={number}>{number} slides</option>)}</select></label>
                <label className="form-field"><span>PRESENTATION STYLE</span><select value={presentationStyle} onChange={(event) => setPresentationStyle(event.target.value)}><option value="editorial">Editorial</option><option value="minimal">Minimal</option><option value="modern">Modern</option><option value="cinematic">Cinematic</option><option value="luxury">Luxury</option></select></label>
                <label className="form-field"><span>COLOR THEME</span><select value={presentationTheme} onChange={(event) => setPresentationTheme(event.target.value)}><option value="sage">Sage &amp; cream</option><option value="midnight">Midnight</option><option value="sand">Warm sand</option><option value="rose">Soft rose</option></select></label>
              </div>
              <div className="reference-note"><span className="panel-dot" /> {documentUploads.length ? `${documentUploads.length} ready document${documentUploads.length === 1 ? '' : 's'} will be used as reference material.` : 'Add documents above to use them as reference material.'}</div>
              <label className="checkbox-row"><input type="checkbox" checked={includeCoverImage} onChange={(event) => setIncludeCoverImage(event.target.checked)} /><span>Generate an AI cover image <small>(uses an additional image-generation call)</small></span></label>
              <div className="tool-submit-row"><button className="deck-button" type="submit" disabled={isMakingDeck || isProcessing || !topic.trim()}>{isMakingDeck ? 'Writing slides & building deck…' : 'Generate PowerPoint'}<span aria-hidden="true">↗</span></button><span className="summary-footnote">{slideCount} slides · Editable .pptx</span></div>
              {presentationError && <p className="tool-error" role="alert">{presentationError}</p>}
              {presentationResult && <div className="success-message"><strong>Presentation ready:</strong> “{presentationResult.topic}” · {presentationResult.slide_count} slides <button type="button" className="text-button" onClick={async () => { try { const file = await downloadFile(presentationResult.download_url); saveDownload(file, 'naikworks-presentation.pptx') } catch (error) { setPresentationError(formatError(error)) } }}>Download again</button></div>}
            </form>
            <div className="tool-art"><div className="tool-art-orbit" /><div className="tool-art-sheet"><span>NAIKWORKS / STORY DECK</span><strong>Your idea,<br />beautifully told.</strong><i /><i /><i /></div><span className="tool-art-star">✳</span><span className="tool-art-caption">INTRO  →  INSIGHT  →  NEXT STEP</span></div>
          </div>
        </section>

        <section className="photo-section" id="photo-page">
          <div className="section-heading photo-heading"><div><p className="section-index">04 <span>/</span> YOUR PHOTO PAGE</p><h2>All the visuals, one lovely view.</h2></div><p className="section-aside">A single contact sheet for your images<br />and the first pages of your PDFs.</p></div>
          {visualPages.length ? <div className="photo-wall">{visualPages.map((page, index) => <figure className={`photo-tile photo-tile-${index % 6}`} key={`${page.source}-${page.label}-${index}`}><img src={page.dataUrl} alt={`${page.label} from ${page.source}`} loading="lazy" /><figcaption><span>{page.label}</span><span>{page.source}</span></figcaption></figure>)}</div> : <div className="photo-empty"><div className="photo-empty-shapes"><span>✳</span><span>◒</span><span>▧</span></div><div><strong>Your visual page is waiting.</strong><p>Upload images or PDFs to gather their pages into one clean, contact-sheet view.</p></div><span className="photo-empty-count">0 VISUALS</span></div>}
          {visualPages.length > 0 && <p className="photo-caption">A contact sheet made from {visualPages.length} {visualPages.length === 1 ? 'visual' : 'visuals'} across {new Set(visualPages.map((page) => page.source)).size} {new Set(visualPages.map((page) => page.source)).size === 1 ? 'file' : 'files'}.</p>}
        </section>

        <section className="tool-section image-section" id="image-generator">
          <div className="section-heading"><div><p className="section-index">05 <span>/</span> AI INSTAGRAM PHOTO GENERATOR</p><h2>A little moodboard magic.</h2></div><p className="section-aside">Create an original image in a considered style<br />and a post-ready Instagram crop.</p></div>
          <div className="image-tool-layout">
            <form className="tool-card image-form" onSubmit={(event) => void handleImage(event)}>
              <label className="field-label" htmlFor="image-prompt">DESCRIBE THE IMAGE</label>
              <textarea id="image-prompt" className="text-input image-prompt-input" rows={4} minLength={8} maxLength={1200} required value={imagePrompt} onChange={(event) => setImagePrompt(event.target.value)} placeholder="A sunlit breakfast table, linen, fresh figs, quiet morning shadows…" />
              <div className="field-block"><span className="field-label">CHOOSE AN AESTHETIC</span><div className="style-chips">{IMAGE_STYLES.map(([value, label]) => <button key={value} type="button" className={`style-chip ${imageStyle === value ? 'selected' : ''}`} aria-pressed={imageStyle === value} onClick={() => setImageStyle(value)}>{label}</button>)}</div></div>
              <div className="field-block"><span className="field-label">INSTAGRAM FORMAT</span><div className="ratio-options">{(['1:1', '4:5', '9:16'] as const).map((ratio) => <button key={ratio} type="button" className={`ratio-option ${imageRatio === ratio ? 'selected' : ''}`} aria-pressed={imageRatio === ratio} onClick={() => setImageRatio(ratio)}><i className={`ratio-icon ratio-${ratio.replace(':', '-')}`} />{ratio}{ratio === '4:5' ? ' · Portrait' : ''}</button>)}</div></div>
              <button className="deck-button generate-image-button" type="submit" disabled={isGeneratingImage || !imagePrompt.trim()}>{isGeneratingImage ? 'Creating your image…' : 'Generate image'}<span aria-hidden="true">↗</span></button>
              {imageError && <p className="tool-error" role="alert">{imageError}</p>}
            </form>
            <div className={`image-preview-card ${generatedImage ? 'has-image' : ''}`}>
              {generatedImage ? <><img className={`generated-image ratio-preview-${generatedImage.aspect_ratio.replace(':', '-')}`} src={generatedImage.localPreview} alt={`AI-generated ${generatedImage.style} image: ${generatedImage.prompt}`} /><div className="generated-image-details"><div><span>{generatedImage.style.replaceAll('-', ' ')}</span><span>{generatedImage.aspect_ratio}</span></div><button className="download-image-button" type="button" onClick={() => void handleImageDownload()}>Download PNG <span>↓</span></button></div></> : <div className="image-preview-empty"><div className="preview-art"><span className="preview-sun" /><span className="preview-hill hill-one" /><span className="preview-hill hill-two" /><span className="preview-leaf">✳</span></div><span className="preview-caption">YOUR NEXT FAVORITE FRAME</span><p>Your generated image will appear here.</p></div>}
            </div>
          </div>
          <div className="method-note"><span>ⓘ</span> Image prompts are sent to your configured image provider. Images are cropped to exact Instagram dimensions after generation.</div>
        </section>

        <section className="history-section" aria-labelledby="history-title">
          <div className="section-heading"><div><p className="section-index">06 <span>/</span> SAVED IN THIS WORKSPACE</p><h2 id="history-title">Recent creations</h2></div><button className="text-button" type="button" onClick={() => void refreshHistory()}>Refresh history ↻</button></div>
          {history.length ? <div className="history-list">{history.map((item) => <article className="history-row" key={item.id}><span className={`history-type ${item.kind}`}>{item.kind === 'summary' ? 'TXT' : item.kind === 'presentation' ? 'PPT' : 'IMG'}</span><span className="history-title">{item.title}</span><span className="history-date">{new Date(item.created_at).toLocaleDateString()}</span>{item.has_download && <button className="small-download" type="button" onClick={() => void downloadHistoryItem(item)}>Download ↗</button>}</article>)}</div> : <div className="history-empty">Your AI summaries, presentations, and images will be saved here for this browser session.</div>}
        </section>

        <section className="closing-card"><div className="closing-mark">n.</div><div><p>FILES IN, CLARITY OUT</p><h2>Thoughtful work starts with a clear view.</h2></div><a href="#workspace">Back to workspace <span>↑</span></a><span className="closing-spark" aria-hidden="true">✳</span></section>
      </main>
      <footer className="footer"><a className="brand" href="#home"><span className="brand-icon">n.</span><span>naikworks<span className="brand-period">.</span></span></a><span>Made for good work and fresh perspectives.</span><span>YOUR WORKSPACE, YOURS.</span></footer>
    </div>
  )
}

export default App
