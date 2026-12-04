import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import { can, useAuth } from '../auth/AuthContext'
import { useStore } from '../data/store'
import { fmtDate, formatINR, TODAY_ISO } from '../lib/format'
import {
  commissionRate, EXPENSE_TABS, expenseLines, inRange, monthText, PAY_STATUSES, RANGE_LABELS, rangeDates, rememberExpensesTab,
  type ExpenseLine, type PayStatus, type RangeKey,
} from '../lib/expenses'
import { fieldCls, solidBtnCls } from '../components/styles'
import { PageTitle } from '../components/ui/PageTitle'
import { KpiCard } from '../components/ui/KpiCard'
import { pickTab, TabBar, type TabDef } from '../components/config/TabBar'
import { DeleteModal } from '../components/config/kit'
import { tableWrapCls, thCls as thBase, trCls, tdCls as tdBase, errMsg } from '../components/inventory/shared'
import { InfoNote, Money, PayeeLink, PayStatusPill, RowMenu } from '../components/expenses/ExpenseUi'
import { useToast } from '../components/ui/Toast'

const PAGE_SIZE = 12
// Two-line headers and tighter cells (as in the reference) so ten columns fit beside the sidebar
const thCls = `${thBase} !whitespace-normal !px-3 leading-snug`
const thNumCls = `${thCls} !text-right`
const tdCls = `${tdBase} !px-3`
const tdNumCls = `${tdCls} nums text-right`
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const TABS: TabDef<string>[] = [{ key: 'all', label: 'All' }, ...EXPENSE_TABS.map((t) => ({ key: slug(t), label: t }))]
const TAB_LABEL: Record<string, string> = Object.fromEntries(TABS.map((t) => [t.key, t.label]))

// ---- Columns per tab ---------------------------------------------------------

interface Col {
  label: string
  num?: boolean
  cell: (l: ExpenseLine) => ReactNode
}
const d = (l: ExpenseLine) => l.expense?.details ?? {}
const dash = (v?: string | number) => (v === undefined || v === '' || v === null ? '—' : v)
const dateCol: Col = { label: 'Expense date', cell: (l) => <span className="block min-w-[64px]">{fmtDate(l.date)}</span> }
const idCol: Col = { label: 'Expense ID', cell: (l) => <span className="nums whitespace-nowrap">{l.no}</span> }
const descCol = (label = 'Description'): Col => ({ label, cell: (l) => <span className="line-clamp-2 min-w-[140px]">{l.description || '—'}</span> })
const payeeCol = (label = 'Paid to'): Col => ({ label, cell: (l) => <PayeeLink line={l} /> })
const moneyCols = (totalLabel = 'Total amount'): Col[] => [
  { label: totalLabel, num: true, cell: (l) => <Money n={l.total} tone="strong" /> },
  { label: 'Paid amount', num: true, cell: (l) => <Money n={l.paid} /> },
  { label: 'Pending amount', num: true, cell: (l) => <Money n={l.pending} tone="due" /> },
  { label: 'Payment status', cell: (l) => <PayStatusPill status={l.status} /> },
]

const COLUMNS: Record<string, Col[]> = {
  all: [dateCol, idCol, { label: 'Category', cell: (l) => l.tab }, descCol(), payeeCol(), ...moneyCols()],
  inventory: [
    dateCol, idCol,
    { label: 'Purchase ref ID', cell: (l) => <span className="nums whitespace-nowrap">{l.purchase?.ref ?? l.expense?.sourceRef ?? '—'}</span> },
    payeeCol('Supplier name'),
    { label: 'Purchased items', cell: (l) => <span className="line-clamp-2 min-w-[160px]">{purchasedItems(l)}</span> },
    ...moneyCols(),
  ],
  b2b: [
    { label: 'Booking date', cell: (l) => <span className="block min-w-[64px]">{fmtDate(l.date)}</span> },
    { label: 'Booking ID', cell: (l) => l.booking ? <Link to={`/bookings/${encodeURIComponent(l.booking.ref)}`} onClick={(e) => e.stopPropagation()} className="nums whitespace-nowrap font-medium underline underline-offset-2">{l.booking.ref}</Link> : '—' },
    { label: 'Commission ID', cell: (l) => <span className="nums whitespace-nowrap">{l.no}</span> },
    payeeCol('Agent name'),
    { label: 'Guest name', cell: (l) => l.booking?.guest ?? '—' },
    { label: 'Booking amount', num: true, cell: (l) => <Money n={l.booking?.total ?? 0} /> },
    { label: 'Commission rate', num: true, cell: (l) => (l.booking ? commissionRate(l.booking) : '—') },
    ...moneyCols('Commission amount'),
  ],
  'emp-salary': [
    dateCol, idCol,
    { label: 'Employee ID', cell: (l) => <span className="nums">{dash(d(l).employeeId)}</span> },
    { label: 'Employee name', cell: (l) => dash(d(l).employeeName ?? l.payee) },
    { label: 'Designation', cell: (l) => dash(d(l).designation) },
    { label: 'Salary month', cell: (l) => <span className="whitespace-nowrap">{monthText(d(l).salaryMonth)}</span> },
    ...moneyCols('Total salary'),
  ],
  laundry: [
    dateCol, idCol, payeeCol('Laundry vendor'),
    { label: 'Total items', num: true, cell: (l) => (d(l).totalItems ? `${d(l).totalItems} items` : '—') },
    ...moneyCols(),
  ],
  kitchen: [
    dateCol, idCol, descCol('Item / description'),
    { label: 'Food category', cell: (l) => dash(d(l).foodCategory) },
    payeeCol('Supplier'),
    { label: 'Quantity', num: true, cell: (l) => (d(l).quantity ? <span className="whitespace-nowrap">{d(l).quantity} {d(l).unit}</span> : '—') },
    ...moneyCols(),
  ],
  utilities: [
    dateCol, idCol,
    { label: 'Utility type', cell: (l) => dash(d(l).utilityType) },
    payeeCol('Provider'),
    { label: 'Billing period', cell: (l) => <span className="whitespace-nowrap">{monthText(d(l).billingPeriod)}</span> },
    { label: 'Bill number', cell: (l) => <span className="nums">{dash(d(l).billNumber)}</span> },
    ...moneyCols(),
  ],
  maintenance: [
    dateCol, idCol,
    { label: 'Maintenance type', cell: (l) => dash(d(l).maintenanceType) },
    descCol('Work description'), payeeCol('Vendor / service provider'), ...moneyCols(),
  ],
  transportation: [
    dateCol, idCol,
    { label: 'Type', cell: (l) => dash(d(l).transportType) },
    { label: 'Vehicle number', cell: (l) => <span className="nums whitespace-nowrap">{dash(d(l).vehicleNumber)}</span> },
    descCol(), payeeCol(), ...moneyCols(),
  ],
  administrative: [
    dateCol, idCol, { label: 'Expense type', cell: (l) => dash(d(l).expenseType) }, descCol(), payeeCol(), ...moneyCols(),
  ],
  marketing: [
    dateCol, idCol, descCol('Campaign / activity'), { label: 'Marketing type', cell: (l) => dash(d(l).marketingType) },
    payeeCol('Agency / vendor'), ...moneyCols(),
  ],
  other: [dateCol, idCol, descCol(), payeeCol(), ...moneyCols()],
}

/** "Water Bottle ×100, Toilet Cleaner ×20 L" (the description of an inventory line is "PUR-00001 · items"). */
function purchasedItems(l: ExpenseLine): string {
  const i = l.description.indexOf(' · ')
  return (i >= 0 ? l.description.slice(i + 3) : l.description) || '—'
}

// ---- Page ----------------------------------------------------------------------

export function Expenses() {
  const { data, deleteExpense } = useStore()
  const { user } = useAuth()
  const canEdit = can(user, 'edit_expenses')
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const tab = pickTab(TABS, params.get('tab'))
  useEffect(() => { rememberExpensesTab(tab) }, [tab])

  const [query, setQuery] = useState('')
  const [range, setRange] = useState<RangeKey>('all')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [payee, setPayee] = useState('')
  const [status, setStatus] = useState<PayStatus | ''>('')
  const [page, setPage] = useState(0)
  const [removing, setRemoving] = useState<ExpenseLine | null>(null)
  const [removeState, setRemoveState] = useState({ saving: false, error: '' })

  const lines = useMemo(() => expenseLines(data), [data])
  const dates = rangeDates(range, custom)

  // KPIs: the chosen date range, or this month when no range is chosen
  const kpiRange: [string, string] = range === 'all' ? rangeDates('this-month', custom) : dates
  const kpi = useMemo(() => {
    const inR = lines.filter((l) => inRange(l.date, kpiRange))
    const total = inR.reduce((s, l) => s + l.total, 0)
    const paid = inR.reduce((s, l) => s + l.paid, 0)
    return { total, paid, pending: total - paid }
  }, [lines, kpiRange[0], kpiRange[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  const kpiWhen = range === 'all' ? `This month · ${monthText(TODAY_ISO.slice(0, 7)).replace(/^(\w+)/, (m) => longMonth(m))}` : RANGE_LABELS[range] === 'Custom range'
    ? `${custom.from ? fmtDate(custom.from) : 'Start'} – ${custom.to ? fmtDate(custom.to) : 'today'}`
    : RANGE_LABELS[range]

  const payees = useMemo(() => [...new Set(lines.map((l) => l.payee).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [lines])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return lines.filter((l) => {
      if (tab !== 'all' && slug(l.tab) !== tab) return false
      if (!inRange(l.date, dates)) return false
      if (payee && l.payee !== payee) return false
      if (status && l.status !== status) return false
      if (q) {
        const hay = [l.no, l.description, l.payee, l.tab, l.purchase?.ref, l.booking?.ref, l.booking?.guest].join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [lines, tab, query, dates[0], dates[1], payee, status]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setPage(0), [tab, query, range, custom.from, custom.to, payee, status])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const shown = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
  const cols = COLUMNS[tab] ?? COLUMNS.all
  const hasMenu = canEdit && shown.some((l) => l.kind === 'manual')
  const filtered = query || range !== 'all' || payee || status

  async function remove() {
    if (!removing) return
    setRemoveState({ saving: true, error: '' })
    try {
      await deleteExpense(removing.key)
      toast.show('Expense removed', `${removing.no} · ${formatINR(removing.total)}`)
      setRemoving(null)
      setRemoveState({ saving: false, error: '' })
    } catch (e) {
      setRemoveState({ saving: false, error: errMsg(e) })
    }
  }

  return (
    <div>
      <PageTitle
        title="Expenses"
        subtitle="Manage and track all resort expenses and payments."
        actions={canEdit && (
          <Link to="/expenses/new" className={solidBtnCls}><Plus size={17} aria-hidden /> Add Expense</Link>
        )}
      />

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <KpiCard label="Total expenses" value={formatINR(kpi.total)} sub={kpiWhen} />
        <div className="rounded-2xl border border-[#e6e1d6] bg-white px-5 py-5">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Total paid</div>
          <div className="nums mt-3 font-display text-[34px] font-semibold leading-none text-[#24603e]">{formatINR(kpi.paid)}</div>
          <div className="mt-3 text-sm text-slate-500">Paid {range === 'all' ? 'this month' : 'in this period'}</div>
        </div>
        <KpiCard label="Pending payments" value={formatINR(kpi.pending)} tone="due" sub={`Outstanding ${range === 'all' ? 'this month' : 'in this period'}`} />
      </div>

      <div className="mb-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <label className="relative block">
          <span className="sr-only">Search expenses</span>
          <Search size={17} aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by expense ID, description or vendor" className={`${fieldCls} !pl-10`}
          />
        </label>
        <label className="block">
          <span className="sr-only">Date range</span>
          <select value={range} onChange={(e) => setRange(e.target.value as RangeKey)} className={`${fieldCls} lg:w-44`}>
            {(Object.keys(RANGE_LABELS) as RangeKey[]).map((k) => <option key={k} value={k}>{k === 'all' ? 'Date range' : RANGE_LABELS[k]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="sr-only">Paid to</span>
          <select value={payee} onChange={(e) => setPayee(e.target.value)} className={`${fieldCls} lg:w-48`}>
            <option value="">Paid to</option>
            {payees.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="sr-only">Payment status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as PayStatus | '')} className={`${fieldCls} lg:w-44`}>
            <option value="">Payment status</option>
            {PAY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>
      {range === 'custom' && (
        <div className="-mt-2 mb-5 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">From</span>
            <input type="date" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className={`${fieldCls} w-44`} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">To</span>
            <input type="date" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className={`${fieldCls} w-44`} />
          </label>
        </div>
      )}

      <TabBar tabs={TABS} active={tab} label="Expense categories" />

      {tab === 'inventory' && (
        <div className="mb-4"><InfoNote>Inventory purchases appear here automatically from Inventory → Add Stock. Edit and Remove are handled from the original purchase in Inventory.</InfoNote></div>
      )}
      {tab === 'b2b' && (
        <div className="mb-4"><InfoNote>Commission records are generated automatically from eligible B2B bookings. Edit and Remove are not available here.</InfoNote></div>
      )}

      <div className={tableWrapCls}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="bg-[#faf8f3]">
              <tr>
                {cols.map((c) => <th key={c.label} scope="col" className={c.num ? thNumCls : thCls}>{c.label}</th>)}
                {hasMenu && <th scope="col" className={thCls}><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <tr
                  key={l.key}
                  className={`${trCls} cursor-pointer hover:bg-[#fbfaf6]`}
                  onClick={() => navigate(l.path)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) navigate(l.path) }}
                  tabIndex={0}
                  aria-label={`${l.no} · ${l.description}`}
                >
                  {cols.map((c) => <td key={c.label} className={c.num ? tdNumCls : tdCls}>{c.cell(l)}</td>)}
                  {hasMenu && (
                    <td className={`${tdCls} w-14 text-right`}>
                      {l.kind === 'manual' && (
                        <RowMenu label={l.no} onEdit={() => navigate(`/expenses/${encodeURIComponent(l.key)}/edit`)} onRemove={() => { setRemoveState({ saving: false, error: '' }); setRemoving(l) }} />
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {!shown.length && (
                <tr className={trCls}>
                  <td colSpan={cols.length + (hasMenu ? 1 : 0)} className="px-4 py-12 text-center text-[15px] text-slate-500">
                    {filtered ? 'No expenses match these filters.' : tab === 'all' ? 'No expenses yet.' : `No ${TAB_LABEL[tab]} expenses yet.`}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eeeae1] px-4 py-3.5 text-sm text-slate-500">
          <span>
            {rows.length ? `Showing ${current * PAGE_SIZE + 1}–${current * PAGE_SIZE + shown.length} of ${rows.length} · latest first` : 'Showing 0 of 0'}
          </span>
          {pages > 1 && (
            <div className="flex items-center gap-2">
              <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)} className="h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-dark hover:bg-slate-50 disabled:opacity-40">Previous</button>
              <span className="nums">Page {current + 1} of {pages}</span>
              <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-dark hover:bg-slate-50 disabled:opacity-40">Next</button>
            </div>
          )}
        </div>
      </div>

      {removing && (
        <DeleteModal
          title="Remove expense?"
          confirmLabel="Remove"
          name={`${removing.no} · ${removing.description}`}
          message={<>This removes the expense of {formatINR(removing.total)} to {removing.payee || 'the payee'}{removing.paid ? <> and its {formatINR(removing.paid)} of recorded payments</> : null}.</>}
          error={removeState.error}
          saving={removeState.saving}
          onCancel={() => setRemoving(null)}
          onConfirm={remove}
        />
      )}
    </div>
  )
}

/** "Nov" → "November" for the KPI line. */
function longMonth(short: string): string {
  const i = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(short.slice(0, 3))
  return i < 0 ? short : new Date(2000, i, 1).toLocaleDateString('en-IN', { month: 'long' })
}
