import { useEffect, useRef } from 'react'
import { Chart } from 'chart.js'
import { DARK, chartConfig } from './lib/charts'
import type { ChartData } from './lib/api'

export default function ChartView({ chart }: { chart: ChartData }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    const instance = new Chart(canvasRef.current, chartConfig(chart, DARK, true))
    return () => instance.destroy()
  }, [chart])

  return <div className="chart-box"><canvas ref={canvasRef} role="img" aria-label={chart.title || 'Chart'} /></div>
}
