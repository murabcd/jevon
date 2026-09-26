import { lazy } from "react"

const loadRecharts = () => import("recharts")

export const Bar = lazy(() =>
  loadRecharts().then(({ Bar }) => ({ default: Bar }))
)
export const BarChart = lazy(() =>
  loadRecharts().then(({ BarChart }) => ({ default: BarChart }))
)
export const BarStack = lazy(() =>
  loadRecharts().then(({ BarStack }) => ({ default: BarStack }))
)
export const CartesianGrid = lazy(() =>
  loadRecharts().then(({ CartesianGrid }) => ({ default: CartesianGrid }))
)
export const Legend = lazy(() =>
  loadRecharts().then(({ Legend }) => ({ default: Legend }))
)
export const Pie = lazy(() =>
  loadRecharts().then(({ Pie }) => ({ default: Pie }))
)
export const PieChart = lazy(() =>
  loadRecharts().then(({ PieChart }) => ({ default: PieChart }))
)
export const ResponsiveContainer = lazy(() =>
  loadRecharts().then(({ ResponsiveContainer }) => ({
    default: ResponsiveContainer,
  }))
)
export const Tooltip = lazy(() =>
  loadRecharts().then(({ Tooltip }) => ({ default: Tooltip }))
)
export const XAxis = lazy(() =>
  loadRecharts().then(({ XAxis }) => ({ default: XAxis }))
)
