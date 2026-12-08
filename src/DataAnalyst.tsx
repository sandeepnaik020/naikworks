import { useEffect, useRef, useState } from 'react'
import ChartView from './ChartView'
import { Icon } from './components/Icon'
import { exportChartPng } from './lib/charts'
import { askDataset, downloadFile, getDataset, saveDownload, uploadDataset } from './lib/api'
import type { AnalysisResult, Dataset } from './lib/api'
import { usePersistentState } from './lib/usePersistentState'

const MAX_SAVED_ANSWERS = 10

const DATA_EXTENSIONS = ['csv', 'tsv', 'xlsx', 'json', 'jsonl', 'ndjson', 'parquet']
const MAX_DATA_BYTES = 200 * 1024 * 1024
const PIPELINE = ['Analyst agent is writing SQL…', 'Running the query on every row…', 'Verifier agent is checking the answer…']

function formatError(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function cell(value: unknown) {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'number') return Number.isInteger(value) ? value.toLocaleString() : value.toLocaleString(undefined, { maximumFractionDigits: 4 })
  return String(value)
}

function typeBadge(type: string) {
  const upper = type.toUpperCase()
  if (/INT|DOUBLE|FLOAT|DECIMAL|REAL/.test(upper)) return '#'
  if (/DATE|TIME/.test(upper)) return '◷'
  if (upper.startsWith('BOOL')) return '◐'
  return 'Aa'
}

function DataTable({ columns, rows, max = 50 }: { columns: string[]; rows: Record<string, unknown>[]; max?: number }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{rows.slice(0, max).map((row, index) => <tr key={index}>{columns.map((column) => <td key={column}>{cell(row[column])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

type AnswerCardProps = { result: AnalysisResult; datasetName: string; busy: boolean; onRerun: () => void; onRemove: () => void }

function AnswerCard({ result, datasetName, busy, onRerun, onRemove }: AnswerCardProps) {
  const [error, setError] = useState('')
  const base = `${datasetName.replace(/\.[^.]+$/, '')}-${result.id.slice(0, 6)}`

  async function downloadCsv() {
    try {
      saveDownload(await downloadFile(result.download_url), `${base}.csv`)
    } catch (caught) {
      setError(formatError(caught))
    }
  }

  return (
    <article className="answer-card">
      <header className="answer-head">
        <h3>{result.question}</h3>
        <div className="answer-tools">
          <span className={`verify-badge ${result.verified ? 'ok' : 'warn'}`} title={result.verification_note || 'Checked by the verifier agent and the numeric fact check.'}>
            <Icon name={result.verified ? 'check' : 'alert'} size={13} />{result.verified ? 'Verified' : 'Check this'}
          </span>
          <button type="button" className="icon-button" title="Run this question again" aria-label="Run this question again" disabled={busy} onClick={onRerun}><Icon name="refresh" size={15} /></button>
          <button type="button" className="icon-button" title="Remove this answer" aria-label="Remove this answer" onClick={onRemove}><Icon name="trash" size={15} /></button>
        </div>
      </header>
      <p className="answer-text">{result.answer}</p>
      {!result.verified && result.verification_note && <p className="verify-note">Reviewer note: {result.verification_note}</p>}
      {result.insights.length > 0 && <ul className="insights">{result.insights.map((insight) => <li key={insight}>{insight}</li>)}</ul>}

      {result.chart && <div className="answer-chart">
        <ChartView chart={result.chart} />
        <div className="answer-actions">
          {result.chart.note && <span className="muted">{result.chart.note}</span>}
          <button type="button" className="btn-ghost" onClick={() => exportChartPng(result.chart!, `${base}.png`)}><Icon name="download" size={14} /> Chart PNG</button>
        </div>
      </div>}

      {result.columns.length > 0 && result.row_count > 0 && <>
        <DataTable columns={result.columns} rows={result.rows} />
        <div className="answer-actions">
          <span className="muted">{result.row_count.toLocaleString()} row{result.row_count === 1 ? '' : 's'}{result.row_count > 50 ? ' · first 50 shown' : ''}{result.truncated ? ' · capped' : ''}</span>
          <button type="button" className="btn-primary small" onClick={() => void downloadCsv()}><Icon name="download" size={14} /> All rows CSV</button>
        </div>
      </>}
      {result.row_count === 0 && <p className="muted">The query returned no rows.</p>}

      <details className="how">
        <summary>How this was computed</summary>
        {result.plan && <p>{result.plan}</p>}
        <pre><code>{result.sql}</code></pre>
        <ol>{result.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
      </details>
      {error && <p className="error" role="alert">{error}</p>}
    </article>
  )
}

export default function DataAnalyst({ onInfo }: { onInfo: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [dataset, setDataset] = usePersistentState<Dataset | null>('nw.data.dataset', null)
  const [isUploading, setIsUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [question, setQuestion] = useState('')
  const [isAsking, setIsAsking] = useState(false)
  const [pipelineStep, setPipelineStep] = useState(0)
  const [answers, setAnswers] = usePersistentState<AnalysisResult[]>('nw.data.answers', [])
  const [error, setError] = useState('')
  const [showSample, setShowSample] = useState(false)

  // After a reload, make sure the remembered dataset still exists on the server.
  const datasetId = dataset?.id
  useEffect(() => {
    if (!datasetId) return
    getDataset(datasetId).catch(() => {
      setDataset(null)
      setAnswers([])
      setError('Your previous dataset is no longer on the server. Please upload it again.')
    })
  }, [datasetId, setDataset, setAnswers])

  function resetAll() {
    setDataset(null)
    setAnswers([])
    setQuestion('')
    setError('')
    setShowSample(false)
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    if (!DATA_EXTENSIONS.includes(extension)) {
      setError('Upload a CSV, TSV, Excel (.xlsx), JSON/JSONL, or Parquet file.')
      return
    }
    if (file.size > MAX_DATA_BYTES) {
      setError('Data files are limited to 200 MB.')
      return
    }
    setError('')
    setIsUploading(true)
    try {
      setDataset(await uploadDataset(file))
      setAnswers([])
    } catch (caught) {
      setError(formatError(caught))
    } finally {
      setIsUploading(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function ask(text: string, replaceId?: string) {
    const trimmed = text.trim()
    if (!dataset || !trimmed || isAsking) return
    setError('')
    setIsAsking(true)
    setPipelineStep(0)
    const timer = window.setInterval(() => setPipelineStep((step) => Math.min(step + 1, PIPELINE.length - 1)), 1400)
    try {
      const history = [...answers].reverse().map((answer) => ({ question: answer.question, sql: answer.sql }))
      const result = await askDataset(dataset.id, trimmed, history)
      const compact = { ...result, rows: result.rows.slice(0, 50) }  // keep saved answers small
      setAnswers((current) => [compact, ...current.filter((answer) => answer.id !== replaceId)].slice(0, MAX_SAVED_ANSWERS))
      setQuestion('')
    } catch (caught) {
      setError(formatError(caught))
    } finally {
      window.clearInterval(timer)
      setIsAsking(false)
    }
  }

  return (
    <section className="analyst" aria-label="AI data analyst">
      <div className="analyst-intro">
        <p className="eyebrow">Multi-agent data analyst</p>
        <h1>Ask your data anything</h1>
        <p>Upload a large CSV, Excel, JSON or Parquet file. Ask who, why, how many, trends, projections or “filter everything about X”. An analyst agent writes a query that runs on <strong>every row</strong>, a verifier agent checks it, and you can download the chart and the data.</p>
      </div>

      <div className="analyst-layout">
        <aside className="dataset-panel">
          <div className="panel-head">
            <span className="tool-icon small"><Icon name="database" size={16} /></span><strong>Dataset</strong>
            <div className="tool-actions">
              <button type="button" className="icon-button" title="How the Data Analyst works" aria-label="How the Data Analyst works" onClick={onInfo}><Icon name="info" size={16} /></button>
              <button type="button" className="icon-button" title="Reset Data Analyst" aria-label="Reset Data Analyst" onClick={resetAll}><Icon name="refresh" size={16} /></button>
            </div>
          </div>
          <div
            className={`dropzone data-drop ${isDragging ? 'active' : ''}`}
            onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false) }}
            onDrop={(event) => { event.preventDefault(); setIsDragging(false); void handleFile(event.dataTransfer.files[0]) }}
          >
            <input ref={fileInput} className="file-input" type="file" accept=".csv,.tsv,.xlsx,.json,.jsonl,.ndjson,.parquet" onChange={(event) => void handleFile(event.target.files?.[0])} />
            <span className="drop-icon"><Icon name="upload" size={20} /></span>
            <div><strong>{isUploading ? 'Uploading & profiling…' : dataset ? 'Replace dataset' : 'Drop a data file'}</strong><span>CSV · Excel · JSON · Parquet · up to 200 MB</span></div>
            <button type="button" className="btn-ghost" disabled={isUploading} onClick={() => fileInput.current?.click()}>{isUploading ? '…' : 'Browse'}</button>
          </div>

          {dataset ? <div className="dataset-card">
            <p className="dataset-name" title={dataset.filename}>{dataset.filename}</p>
            <div className="dataset-stats"><div><strong>{dataset.row_count.toLocaleString()}</strong><span>rows</span></div><div><strong>{dataset.columns.length}</strong><span>columns</span></div></div>
            <ul className="column-list">{dataset.columns.map((column) => (
              <li key={column.name} title={`${column.type} · ~${column.distinct ?? '?'} distinct · ${column.null_percent}% empty`}>
                <i>{typeBadge(column.type)}</i><span>{column.name}</span><small>{column.null_percent ? `${column.null_percent}% empty` : ''}</small>
              </li>
            ))}</ul>
            <button type="button" className="text-link" onClick={() => setShowSample((value) => !value)}>{showSample ? 'Hide sample rows' : 'Show sample rows'}</button>
          </div> : <p className="muted">Your data is converted to a fast columnar format and profiled. Only the column summary and small result previews are sent to the AI — never the whole file.</p>}
        </aside>

        <div className="qa-panel">
          {dataset && showSample && <DataTable columns={dataset.columns.map((column) => column.name)} rows={dataset.sample_rows} max={5} />}
          <form className="ask-form" onSubmit={(event) => { event.preventDefault(); void ask(question) }}>
            <textarea
              rows={2}
              maxLength={1000}
              value={question}
              disabled={!dataset}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void ask(question) } }}
              placeholder={dataset ? 'e.g. What is the monthly trend of revenue? Project the next 6 months.' : 'Upload a dataset first…'}
            />
            <button className="btn-primary" type="submit" disabled={!dataset || isAsking || question.trim().length < 3}>{isAsking ? <span className="spinner" aria-hidden="true" /> : <><Icon name="send" size={16} /> Ask</>}</button>
          </form>
          {dataset && <div className="suggestions">{dataset.suggestions.map((suggestion) => <button type="button" key={suggestion} disabled={isAsking} onClick={() => { setQuestion(suggestion); void ask(suggestion) }}>{suggestion}</button>)}</div>}
          {error && <p className="error" role="alert">{error}</p>}

          {isAsking && <div className="pipeline" aria-live="polite">{PIPELINE.map((label, index) => <span key={label} className={index < pipelineStep ? 'done' : index === pipelineStep ? 'active' : ''}>{index < pipelineStep ? '✓' : index === pipelineStep ? '●' : '○'} {label}</span>)}</div>}

          {answers.length > 0 && <div className="answers-bar"><span className="muted">{answers.length} answer{answers.length === 1 ? '' : 's'} · saved in this browser</span><button type="button" className="btn-ghost" onClick={() => setAnswers([])}><Icon name="trash" size={14} /> Clear answers</button></div>}
          {answers.length ? answers.map((result) => <AnswerCard key={result.id} result={result} datasetName={dataset?.filename ?? 'data'} busy={isAsking} onRerun={() => void ask(result.question, result.id)} onRemove={() => setAnswers((current) => current.filter((answer) => answer.id !== result.id))} />)
            : !isAsking && <div className="placeholder qa-empty">{dataset ? 'Ask a question or tap a suggestion above.' : 'Answers, charts and downloadable tables will appear here.'}</div>}
        </div>
      </div>
      <p className="privacy-note">ⓘ Column names, a few sample values and query-result previews are sent to your configured AI provider; the full dataset stays on your Naikworks server. Don’t upload sensitive data unless that provider is approved for it. Projections are simple linear trends, not guarantees.</p>
    </section>
  )
}
