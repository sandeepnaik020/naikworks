import { Chart, registerables } from 'chart.js'
import type { ChartConfiguration } from 'chart.js'
import type { ChartData } from './api'

Chart.register(...registerables)

const PALETTE = ['#74d3a0', '#f2a66a', '#a99bf0', '#6cc5f0', '#f07ca0', '#e8d46a', '#5fd1c8', '#c58af0', '#9aa0ab', '#f08a6c']

type Theme = { text: string; grid: string; background?: string }
export const DARK: Theme = { text: '#c9ccd3', grid: '#2d323d' }
const LIGHT: Theme = { text: '#1f2328', grid: '#e3e5e8', background: '#ffffff' }

export function chartConfig(chart: ChartData, theme: Theme, animate: boolean): ChartConfiguration {
  const isPie = chart.type === 'pie'
  const isScatter = chart.type === 'scatter'
  const type = isPie ? 'doughnut' : chart.type === 'area' ? 'line' : chart.type
  const datasets = chart.datasets.map((dataset, index) => {
    const color = PALETTE[index % PALETTE.length]
    return {
      label: dataset.label,
      data: dataset.data as never[],
      borderColor: isPie ? theme.background ?? '#1a1d24' : color,
      backgroundColor: isPie ? chart.labels.map((_, i) => PALETTE[i % PALETTE.length]) : chart.type === 'area' ? `${color}33` : chart.type === 'bar' ? `${color}cc` : color,
      borderDash: dataset.projected ? [6, 5] : undefined,
      fill: chart.type === 'area',
      tension: 0,
      pointRadius: isScatter ? 2.5 : chart.labels.length > 60 ? 0 : 2.5,
      borderWidth: isPie ? 2 : 2,
      spanGaps: false,
    }
  })
  const axis = (label: string) => ({
    title: { display: Boolean(label), text: label, color: theme.text },
    ticks: { color: theme.text, maxRotation: 45, autoSkip: true, maxTicksLimit: 14 },
    grid: { color: theme.grid },
  })
  return {
    type: type as 'line',
    data: { labels: isScatter ? undefined : (chart.labels as string[]), datasets: datasets as never },
    options: {
      responsive: animate,
      maintainAspectRatio: false,
      animation: animate ? undefined : false,
      interaction: { mode: isScatter || isPie ? 'nearest' : 'index', intersect: false },
      plugins: {
        title: { display: Boolean(chart.title), text: chart.title, color: theme.text, font: { size: 14, weight: 'bold' } },
        legend: { display: isPie || chart.datasets.length > 1, labels: { color: theme.text } },
      },
      scales: isPie ? {} : {
        x: { ...axis(chart.x_label), type: isScatter ? 'linear' : 'category' },
        y: { ...axis(chart.y_label), beginAtZero: chart.type === 'bar' },
      },
    } as never,
    plugins: theme.background ? [{
      id: 'background',
      beforeDraw: (instance: Chart) => {
        const { ctx, width, height } = instance
        ctx.save()
        ctx.fillStyle = theme.background as string
        ctx.fillRect(0, 0, width, height)
        ctx.restore()
      },
    }] : [],
  }
}

/** Renders a light, high-resolution copy off-screen so the PNG is paper/slide ready. */
export function exportChartPng(chart: ChartData, filename: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 900
  const instance = new Chart(canvas, chartConfig(chart, LIGHT, false))
  const url = instance.toBase64Image('image/png', 1)
  instance.destroy()
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
}
