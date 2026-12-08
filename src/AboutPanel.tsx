import { useEffect, useRef } from 'react'
import { Icon } from './components/Icon'

export type AboutSection = 'overview' | 'upload' | 'summary' | 'powerpoint' | 'image' | 'analyst' | 'history'

const FLOW = [
  { title: 'Browser', body: 'React + TypeScript (Vite). Forms, charts, downloads. Never sees API keys.' },
  { title: 'FastAPI backend', body: 'Routes in backend/api/routes validate input, enforce upload limits and scope everything to your workspace ID.' },
  { title: 'Services', body: 'Text extraction, AI prompts, PowerPoint builder, image processing, DuckDB data engine.' },
  { title: 'AI providers', body: 'Groq (text and the analyst/verifier agents) · Pollinations or OpenAI (images).' },
]

export default function AboutPanel({ section, onClose }: { section: AboutSection | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!section) return
    closeRef.current?.focus()
    bodyRef.current?.querySelector(`#about-${section}`)?.scrollIntoView({ block: 'start' })
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [section, onClose])

  if (!section) return null
  return (
    <div className="about-overlay" onClick={onClose}>
      <aside className="about-panel" role="dialog" aria-modal="true" aria-labelledby="about-title" onClick={(event) => event.stopPropagation()}>
        <header className="about-head">
          <div><p className="eyebrow">How it works</p><h2 id="about-title">Naikworks architecture</h2></div>
          <button ref={closeRef} type="button" className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="about-body" ref={bodyRef}>
          <section id="about-overview">
            <p>Naikworks is an AI workspace with two areas. <strong>Studio</strong> turns documents into summaries, PowerPoint decks and images. <strong>Data Analyst</strong> answers questions about large spreadsheets and draws charts. All AI calls happen on the server, so provider keys never reach the browser.</p>
            <div className="flow">{FLOW.map((step, index) => (
              <div className="flow-step" key={step.title}><span className="flow-num">{index + 1}</span><div><strong>{step.title}</strong><p>{step.body}</p></div></div>
            ))}</div>
            <p className="muted">Storage: generation history in SQLite/PostgreSQL (SQLAlchemy); generated files and datasets on disk, per workspace. Your workspace is an anonymous ID stored in this browser.</p>
          </section>

          <section id="about-upload">
            <h3><Icon name="upload" /> Upload bar</h3>
            <p><b>What:</b> one place to add PDF, Word, PowerPoint, text and CSV documents, shared by Summary and PowerPoint.</p>
            <p><b>How:</b> files are checked for type and size (20 MB each, 8 max) in the browser. The server extracts text (PyMuPDF, python-docx, python-pptx), checks Office archives for zip bombs, and processes them in memory.</p>
          </section>

          <section id="about-summary">
            <h3><Icon name="summary" /> Summary</h3>
            <p><b>What:</b> a summary with headings, key takeaways and bullets, downloadable as TXT or PDF.</p>
            <p><b>How:</b> extracted text from all files is merged. Long documents are <i>condensed</i> to fit the AI’s per-request limit: every heading is kept, along with the opening sentences of every section. Then one AI call (JSON mode, one automatic retry) writes the summary.</p>
          </section>

          <section id="about-powerpoint">
            <h3><Icon name="slides" /> PowerPoint</h3>
            <p><b>What:</b> an editable .pptx deck with speaker notes. Upload a project report and leave the topic empty, and the deck follows the report’s own structure and facts.</p>
            <p><b>How:</b> the condensed document goes to the larger AI model with instructions to follow its sections (problem, objectives, method, results, conclusion) and to use only its real numbers. python-pptx then lays out the themed slides. The optional AI cover image is generated at the same time.</p>
          </section>

          <section id="about-image">
            <h3><Icon name="image" /> Image</h3>
            <p><b>What:</b> an original image in a chosen style, cropped to Instagram sizes (1:1, 4:5, 9:16).</p>
            <p><b>How:</b> your prompt is combined with a style guide and sent to OpenAI (if a key is set) or the free Pollinations service. Pillow then crops it to exact pixel sizes and removes the free provider’s watermark strip.</p>
          </section>

          <section id="about-analyst">
            <h3><Icon name="database" /> Data Analyst (multi-agent)</h3>
            <p><b>What:</b> upload CSV, Excel, JSON or Parquet (up to 200 MB) and ask anything: counts, trends, projections, filters, charts. You can download a PNG of each chart and a CSV of all result rows.</p>
            <ol className="pipeline-list">
              <li><b>Ingest:</b> the file is streamed to disk, converted to Parquet with DuckDB, and profiled (types, ranges, top values).</li>
              <li><b>Analyst agent</b> (gpt-oss-120b) sees only that profile and writes one SQL query plus a chart plan.</li>
              <li><b>Sandbox:</b> DuckDB runs the query on <i>every row</i>. It is read-only, a single SELECT, can’t access other files, and times out after 30 s. Errors go back to the analyst so it can fix itself.</li>
              <li><b>Verifier agent</b> (gpt-oss-20b) checks the result against your question using totals and first/last rows. It can send the query back, and it writes the final answer.</li>
              <li><b>Fact check (code):</b> every number in the answer must exist in the data. Otherwise it is rewritten or marked “Check this”.</li>
            </ol>
            <p className="muted">Why not RAG? A vector search returns a few similar chunks, but “how many” and “trend” need all rows. Text-to-SQL is exact.</p>
          </section>

          <section id="about-history">
            <h3><Icon name="history" /> Recent creations &amp; refresh</h3>
            <p>Everything you create is saved for this workspace and can be downloaded again. Results and inputs are remembered in this browser, so reloading the page keeps them. Each tool has its own <Icon name="refresh" size={14} /> button to reset just that tool. Uploaded files must be added again after a reload.</p>
          </section>

          <section>
            <h3>Privacy</h3>
            <p>Document text, image prompts, and dataset column summaries and result previews are sent to the configured AI providers. Full datasets stay on the server. Don’t upload sensitive material unless those providers are approved for it.</p>
          </section>
        </div>
      </aside>
    </div>
  )
}
