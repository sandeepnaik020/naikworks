import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export type VisualPage = {
  dataUrl: string
  label: string
}

export type ProcessedUpload = {
  visualPages: VisualPage[]
  kind: string
}

export function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read this image.'))
    reader.readAsDataURL(file)
  })
}

async function renderPdfPages(file: File): Promise<VisualPage[]> {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
  GlobalWorkerOptions.workerSrc = pdfWorker
  const loadingTask = getDocument({ data: await file.arrayBuffer() })
  const pdf = await loadingTask.promise
  const visualPages: VisualPage[] = []

  try {
    for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 8); pageNumber += 1) {
      const page = await pdf.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 0.6 })
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      if (context) {
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        await page.render({ canvas, canvasContext: context, viewport }).promise
        visualPages.push({ dataUrl: canvas.toDataURL('image/jpeg', 0.78), label: `Page ${pageNumber}` })
      }
      canvas.width = 0
      canvas.height = 0
      page.cleanup()
    }
  } finally {
    await loadingTask.destroy()
  }
  return visualPages
}

export async function processUpload(file: File): Promise<ProcessedUpload> {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (file.type.startsWith('image/')) {
    return { visualPages: [{ dataUrl: await fileToDataUrl(file), label: file.name }], kind: 'Image' }
  }
  if (extension === 'pdf') {
    return { visualPages: await renderPdfPages(file), kind: 'PDF document' }
  }
  if (extension === 'docx') return { visualPages: [], kind: 'Word document' }
  if (extension === 'pptx') return { visualPages: [], kind: 'PowerPoint presentation' }
  return { visualPages: [], kind: `${extension.toUpperCase()} file` }
}
