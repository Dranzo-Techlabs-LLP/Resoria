// ------------------------------------------------------------------
//  Expenses flow: one list of everything the resort pays out.
//
//  Three kinds of rows share the Expenses page:
//    · manual     expenses entered on the Expenses page (Kitchen, Utilities, Emp Salary…), with their
//                 own payments (Paid / Partially Paid / Pending)
//    · inventory  the expense an Inventory → Add Stock purchase creates; it is paid through the purchase
//    · b2b        a B2B booking's commission; its payments are the "B2B Commission" rows (paid to the
//                 agent, or collected by the agent from the guest)
// ------------------------------------------------------------------
import { B2B_CATEGORY } from '../data/store'
import { sourceType } from './booking'
import { TODAY_ISO } from './format'
import type { AppData, Booking, Expense, StockPurchase } from '../types'

export const INVENTORY_CATEGORY = 'Inventory Purchase'

/** Tabs of the Expenses page, in order. */
export const EXPENSE_TABS = [
  'Inventory', 'B2B', 'Emp Salary', 'Laundry', 'Kitchen', 'Utilities', 'Maintenance', 'Transportation', 'Administrative', 'Marketing', 'Other',
] as const
export type ExpenseTab = (typeof EXPENSE_TABS)[number]

/** Categories a person enters on the Add Expense form. */
export const MANUAL_CATEGORIES = ['Emp Salary', 'Laundry', 'Kitchen', 'Utilities', 'Maintenance', 'Transportation', 'Administrative', 'Marketing', 'Other'] as const
export type ManualCategory = (typeof MANUAL_CATEGORIES)[number]

export const FOOD_CATEGORIES = ['Vegetables', 'Fruits', 'Meat & Seafood', 'Dairy', 'Groceries', 'Beverages', 'Bakery', 'Fuel', 'Other']
export const KITCHEN_UNITS = ['Kg', 'g', 'Litre', 'Nos', 'Pcs', 'Pack', 'Box', 'Dozen', 'Tray', 'Cylinder']
export const UTILITY_TYPES = ['Electricity', 'Water', 'Internet', 'Gas', 'Phone', 'Other']
export const MAINTENANCE_TYPES = ['Electrical', 'Plumbing', 'AC service', 'Carpentry', 'Painting', 'Civil work', 'Pool', 'Garden', 'Appliance repair', 'Other']
export const TRANSPORT_TYPES = ['Fuel', 'Taxi', 'Vehicle rental', 'Vehicle repair', 'Toll & parking', 'Other']
export const ADMIN_TYPES = ['Licence', 'Software', 'Stationery', 'Bank charges', 'Professional fees', 'Taxes & fees', 'Other']
export const MARKETING_TYPES = ['Search ads', 'Social media ads', 'Photography', 'Print', 'Influencer', 'Event', 'Other']

export type PayStatus = 'Paid' | 'Partially Paid' | 'Pending'
export const PAY_STATUSES: PayStatus[] = ['Paid', 'Partially Paid', 'Pending']

export function payStatus(total: number, paid: number): PayStatus {
  return paid <= 0 ? 'Pending' : paid >= total ? 'Paid' : 'Partially Paid'
}

/** The tab an expense row belongs to. */
export function tabOf(category: string): string {
  if (category === INVENTORY_CATEGORY) return 'Inventory'
  if (category === B2B_CATEGORY) return 'B2B'
  return category
}

/** One payment as listed on a detail / vendor page. */
export interface LinePayment {
  no: string // PAY-0001 ('' when it has none, e.g. paid at purchase)
  date: string
  amount: number
  method: string // 'Collected by agent' for commission the agent kept
}

export interface ExpenseLine {
  key: string // expense id, or "com:RE-00025"
  kind: 'manual' | 'inventory' | 'b2b'
  no: string // EXP-0001 / COM-00025
  date: string
  tab: string // Inventory / B2B / Kitchen…
  description: string
  payee: string
  payeeKind: 'vendor' | 'agent' | 'employee'
  total: number
  paid: number
  pending: number
  status: PayStatus
  payments: LinePayment[]
  /** Where the row opens. */
  path: string
  expense?: Expense
  purchase?: StockPurchase
  booking?: Booking
}

/** "Stock purchase · PUR-00001 · Supplier · Rice ×10 (Partially Paid)" → "PUR-00001 · Rice ×10". */
function cleanPurchaseText(s: string, supplier = ''): string {
  const parts = s.replace(/ \((Unpaid|Partially Paid)\)$/, '').replace(/^Stock purchase · /, '').split(' · ')
  if (parts.length > 2 && supplier && parts[1].trim().toLowerCase() === supplier.trim().toLowerCase()) parts.splice(1, 1)
  return parts.join(' · ')
}

/** COM-00025 for booking RE-00025. */
export function commissionNo(ref: string): string {
  const digits = ref.match(/(\d+)\s*$/)?.[1]
  return `COM-${digits ?? ref}`
}

/** Agent name of a B2B booking. */
export function agentOf(b: Booking): string {
  return b.sourceDetail?.trim() || 'Agent not set'
}

export function payeePath(line: Pick<ExpenseLine, 'payee' | 'payeeKind'>): string | null {
  if (!line.payee || line.payeeKind === 'employee') return null
  if (line.payeeKind === 'agent') return line.payee === 'Agent not set' ? null : `/expenses/agents/${encodeURIComponent(line.payee)}`
  return `/expenses/vendors/${encodeURIComponent(line.payee)}`
}

function manualLine(e: Expense): ExpenseLine {
  const payments = (e.payments ?? []).map((p) => ({ no: p.no, date: p.date, amount: p.amount, method: p.method }))
  const paid = payments.reduce((s, p) => s + p.amount, 0)
  return {
    key: e.id, kind: 'manual', no: e.no || '—', date: e.date, tab: e.category, description: e.description,
    payee: e.payee ?? '', payeeKind: e.category === 'Emp Salary' ? 'employee' : 'vendor',
    total: e.amount, paid, pending: Math.max(0, e.amount - paid), status: payStatus(e.amount, paid), payments,
    path: `/expenses/${encodeURIComponent(e.id)}`, expense: e,
  }
}

function inventoryLine(e: Expense, p: StockPurchase | undefined): ExpenseLine {
  const total = p?.total ?? e.amount
  const paid = p?.paidAmount ?? 0
  const later = p?.payments ?? []
  // The first payment was entered with the purchase itself; later ones are listed separately
  const atPurchase = paid - later.reduce((s, x) => s + x.amount, 0)
  const payments: LinePayment[] = [
    ...(atPurchase > 0 ? [{ no: '', date: p?.date ?? e.date, amount: atPurchase, method: '' }] : []),
    ...later.map((x) => ({ no: x.no ?? '', date: x.date, amount: x.amount, method: x.method })),
  ]
  return {
    key: e.id, kind: 'inventory', no: e.no || '—', date: e.date, tab: 'Inventory', description: cleanPurchaseText(e.description, p?.supplier ?? e.payee ?? ''),
    payee: e.payee || p?.supplier || '', payeeKind: 'vendor',
    total, paid, pending: Math.max(0, total - paid), status: payStatus(total, paid), payments,
    path: `/expenses/${encodeURIComponent(e.id)}`, expense: e, purchase: p,
  }
}

function commissionLine(b: Booking, rows: Expense[]): ExpenseLine {
  const paid = rows.reduce((s, r) => s + r.amount, 0)
  // A cancelled booking keeps only what was already paid
  const total = b.status === 'cancelled' ? paid : Math.max(b.commission ?? 0, paid)
  const payments = rows
    .map((r) => ({ no: r.payNo ?? '', date: r.date, amount: r.amount, method: r.external ? 'Collected by agent' : r.payMethod ?? '' }))
    .sort((a, b2) => (a.date < b2.date ? -1 : a.date > b2.date ? 1 : 0))
  return {
    key: `com:${b.ref}`, kind: 'b2b', no: commissionNo(b.ref), date: b.createdAt || b.checkIn, tab: 'B2B',
    description: `Commission · ${b.ref} · ${b.guest}`, payee: agentOf(b), payeeKind: 'agent',
    total, paid, pending: Math.max(0, total - paid), status: payStatus(total, paid), payments,
    path: `/expenses/commission/${encodeURIComponent(b.ref)}`, booking: b,
  }
}

/** Every expense row, newest first. */
export function expenseLines(data: AppData): ExpenseLine[] {
  const purchases = new Map(data.inventory.purchases.map((p) => [p.ref, p]))
  const b2bBy = new Map<string, Expense[]>()
  const lines: ExpenseLine[] = []
  for (const e of data.expenses) {
    if (e.category === B2B_CATEGORY) {
      const k = (e.bookingRef ?? '').trim().toLowerCase()
      if (k) b2bBy.set(k, [...(b2bBy.get(k) ?? []), e])
      continue
    }
    lines.push(e.sourceRef || e.category === INVENTORY_CATEGORY ? inventoryLine(e, e.sourceRef ? purchases.get(e.sourceRef) : undefined) : manualLine(e))
  }
  for (const b of data.bookings) {
    if (sourceType(b) !== 'B2B') continue
    const rows = b2bBy.get(b.ref.toLowerCase()) ?? []
    if ((b.commission ?? 0) <= 0 && rows.length === 0) continue
    const line = commissionLine(b, rows)
    if (line.total > 0) lines.push(line)
  }
  return lines.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.no < b.no ? 1 : -1))
}

/** Commission rate of a B2B booking: "10%" (from the commission and the booking amount). */
export function commissionRate(b: Booking): string {
  if (!b.total || !b.commission) return '—'
  const pct = (b.commission / b.total) * 100
  return `${Math.round(pct * 10) / 10}%`
}

// ---- Date ranges -----------------------------------------------------------

export type RangeKey = 'all' | 'this-month' | 'last-month' | 'last-3' | 'this-year' | 'custom'
export const RANGE_LABELS: Record<RangeKey, string> = {
  all: 'All dates', 'this-month': 'This month', 'last-month': 'Last month', 'last-3': 'Last 3 months', 'this-year': 'This year', custom: 'Custom range',
}

function monthStart(iso: string, back = 0): string {
  const [y, m] = iso.split('-').map(Number)
  const d = new Date(y, m - 1 - back, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
function monthEnd(iso: string): string {
  const [y, m] = iso.split('-').map(Number)
  const d = new Date(y, m, 0)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** [from, to] (inclusive ISO dates; '' = open) of a range. */
export function rangeDates(key: RangeKey, custom: { from: string; to: string }, today = TODAY_ISO): [string, string] {
  switch (key) {
    case 'this-month': return [monthStart(today), monthEnd(today)]
    case 'last-month': { const s = monthStart(today, 1); return [s, monthEnd(s)] }
    case 'last-3': return [monthStart(today, 2), monthEnd(today)]
    case 'this-year': return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`]
    case 'custom': return [custom.from, custom.to]
    default: return ['', '']
  }
}
export function inRange(date: string, [from, to]: [string, string]): boolean {
  return (!from || date >= from) && (!to || date <= to)
}

/** "Oct 2026" for 2026-10. */
export function monthText(ym?: string): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return '—'
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
}

// ---- The Expenses tab last open, so leaving an expense returns to it ----

const LIST_TAB_KEY = 'resoria.expenses.tab'

export function rememberExpensesTab(tab: string): void {
  try { sessionStorage.setItem(LIST_TAB_KEY, tab) } catch { /* storage blocked: fall back to the expense's own tab */ }
}

/** The Expenses list on the tab last open there, or on `fallbackTab` when none is remembered. */
export function expensesListPath(fallbackTab: string): string {
  let tab = ''
  try { tab = sessionStorage.getItem(LIST_TAB_KEY) ?? '' } catch { /* storage blocked */ }
  return `/expenses?tab=${encodeURIComponent(tab || fallbackTab)}`
}
