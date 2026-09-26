import { afterEach, beforeEach, expect, test } from "bun:test"
import {
  loadDashboard,
  saveDashboard,
  type DashboardSession,
} from "../src/lib/dashboard-session"
import type { Snapshot } from "../src/hooks/use-classifier"

const values = new Map<string, string>()
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => {
    values.set(key, value)
  },
  removeItem: (key: string) => {
    values.delete(key)
  },
}

beforeEach(() => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  })
  values.clear()
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage")
})

const session: DashboardSession = {
  fileName: "messages.xlsx",
  rows: [{ sheetRow: 2, message: "Where is my order?", reference: "Delivery" }],
  availableRows: 21881,
  categories: ["Delivery", "Payment"],
}

const snapshot: Snapshot = {
  processed: 1,
  categorized: 1,
  failed: 0,
  costUsd: 0.002,
  priced: 1,
  counts: { Delivery: 1 },
  results: { 0: "Delivery" },
  confidenceBuckets: [{}, {}, { Delivery: 1 }],
  animation: 1,
  flights: [{ id: 1, message: "Where is my order?", category: "Delivery" }],
}

test("restores the sampled comparison and chart data without replaying flights", () => {
  saveDashboard(session, { jev: snapshot, dify: snapshot })

  const restored = loadDashboard()
  expect(restored?.session).toEqual(session)
  expect(restored?.snapshots.jev.processed).toBe(1)
  expect(restored?.snapshots.dify.costUsd).toBe(0.002)
  expect(restored?.snapshots.jev.confidenceBuckets[2].Delivery).toBe(1)
  expect(restored?.snapshots.jev.flights).toEqual([])
})

test("clears the saved comparison when starting another", () => {
  saveDashboard(session, { jev: snapshot, dify: snapshot })
  saveDashboard(null, { jev: snapshot, dify: snapshot })

  expect(loadDashboard()).toBeNull()
})

test("ignores malformed saved state", () => {
  storage.setItem("jevon:comparison:v1", '{"version":1,"session":{}}')

  expect(loadDashboard()).toBeNull()
})
