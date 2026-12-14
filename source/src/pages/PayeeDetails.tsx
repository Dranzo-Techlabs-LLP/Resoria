import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { can, useAuth } from '../auth/AuthContext'
import { useStore } from '../data/store'
import { fmtDate, formatINR } from '../lib/format'
import {
  commissionRate, expenseLines, inRange, PAY_STATUSES, RANGE_LABELS, rangeDates, type ExpenseLine, type PayStatus, type RangeKey,
} from '../lib/expenses'
import { cardTitleCls, fieldCls, linkCls, outlineBtnCls, refCardCls } from '../components/styles'
import { PageTitle } from '../components/ui/PageTitle'
import { KpiCard } from '../components/ui/KpiCard'
import { PayStatusPill, VendorModal } from '../components/expenses/ExpenseUi'

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const th = 'px-3 py-3 leading-snug text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-500'
const thR = `${th} !text-right`
const td = 'px-3 py-3.5 align-middle text-[15px] text-dark'
const tdR = `${td} nums text-right`

function Profile({ fields }: { fields: [string, ReactNode][] }) {
  return (
    <section className={`${refCardCls} mb-6 p-5 sm:p-6`} aria-labelledby="profile-h">
      <h2 id="profile-h" className={`${cardTitleCls} mb-4`}>Profile information</h2>
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {fields.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</dt>
            <dd className="mt-1 break-words text-[16px] text-dark">{value || <span className="text-slate-400">—</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function GreenKpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#e6e1d6] bg-white px-5 py-5">
      <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</div>
      <div className="nums mt-3 font-display text-[30px] font-semibold leading-none text-[#24603e]">{value}</div>
    </div>
  )
}

function Filters({ range, setRange, status, setStatus }: { range: RangeKey; setRange: (r: RangeKey) => void; status: PayStatus | ''; setStatus: (s: PayStatus | '') => void }) {
  return (
    <div className="flex flex-wrap gap-3 px-5 pb-4 sm:px-6">
      <label>
        <span className="sr-only">Date range</span>
        <select value={range} onChange={(e) => setRange(e.target.value as RangeKey)} className={`${fieldCls} !w-44`}>
          {(Object.keys(RANGE_LABELS) as RangeKey[]).filter((k) => k !== 'custom').map((k) => <option key={k} value={k}>{k === 'all' ? 'Date range' : RANGE_LABELS[k]}</option>)}
        </select>
      </label>
      <label>
        <span className="sr-only">Payment status</span>
        <select value={status} onChange={(e) => setStatus(e.target.value as PayStatus | '')} className={`${fieldCls} !w-44`}>
          <option value="">Payment status</option>
          {PAY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
    </div>
  )
}

function Card({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className={`${refCardCls} mb-6 overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4 sm:px-6">
        <h2 className={cardTitleCls}>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  )
}

function Empty({ cols, children }: { cols: number; children: ReactNode }) {
  return <tr className="border-t border-[#eeeae1]"><td colSpan={cols} className="px-4 py-10 text-center text-[15px] text-slate-500">{children}</td></tr>
}

/** Payments of a set of lines, newest first. */
function paymentsOf(lines: ExpenseLine[]) {
  return lines
    .flatMap((l) => l.payments.map((p) => ({ ...p, line: l })))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.no < b.no ? 1 : -1))
}

// ---- Vendor / supplier --------------------------------------------------------

export function VendorDetails() {
  const { name = '' } = useParams()
  const { data } = useStore()
  const { user } = useAuth()
  const canEdit = can(user, 'edit_expenses')
  const navigate = useNavigate()
  const [range, setRange] = useState<RangeKey>('all')
  const [status, setStatus] = useState<PayStatus | ''>('')
  const [editing, setEditing] = useState(false)

  const vendor = data.vendors.find((v) => sameName(v.name, name))
  const lines = useMemo(
    () => expenseLines(data).filter((l) => l.payeeKind === 'vendor' && (vendor && l.expense?.vendorId ? l.expense.vendorId === vendor.id : sameName(l.payee, name))),
    [data, vendor, name],
  )
  const supplierOnly = lines.length > 0 && lines.every((l) => l.kind === 'inventory')
  const kind = supplierOnly ? 'Supplier' : 'Vendor'
  const total = lines.reduce((s, l) => s + l.total, 0)
  const paid = lines.reduce((s, l) => s + l.paid, 0)
  const dates = rangeDates(range, { from: '', to: '' })
  const shown = lines.filter((l) => inRange(l.date, dates) && (!status || l.status === status))
  const payments = paymentsOf(lines)
  const title = vendor?.name ?? lines[0]?.payee ?? name

  if (!vendor && !lines.length) {
    return (
      <div>
        <PageTitle title={name} subtitle="Vendor Details" back={{ to: '/expenses', label: 'Back to Expenses' }} />
        <p className="text-[15px] text-slate-600">No vendor or supplier with this name.</p>
      </div>
    )
  }

  return (
    <div>
      <PageTitle
        title={title}
        subtitle={`${kind} Details`}
        back={{ to: '/expenses', label: 'Back to Expenses' }}
        actions={canEdit && (
          <button type="button" onClick={() => setEditing(true)} className={outlineBtnCls}>{vendor ? 'Edit details' : 'Add contact details'}</button>
        )}
      />
      <Profile fields={[
        [`${kind} name`, title],
        ['Contact person', vendor?.contactPerson],
        ['Phone', vendor?.phone],
        ['Email', vendor?.email],
        ['Address', vendor?.address],
        ...(vendor ? [['Vendor ID', vendor.id] as [string, ReactNode]] : []),
      ]} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Total expenses" value={formatINR(total)} sub="All categories" />
        <GreenKpi label="Total paid" value={formatINR(paid)} />
        <KpiCard label="Pending amount" value={formatINR(total - paid)} tone="due" />
        <KpiCard label="Total transactions" value={lines.length} />
      </div>

      <Card title="Transaction history">
        <Filters range={range} setRange={setRange} status={status} setStatus={setStatus} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead className="bg-[#faf8f3]">
              <tr>
                <th className={th}>Expense date</th><th className={th}>Expense ID</th><th className={th}>Category</th><th className={th}>Description</th>
                <th className={thR}>Total</th><th className={thR}>Paid</th><th className={thR}>Pending</th><th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <tr key={l.key} className="cursor-pointer border-t border-[#eeeae1] hover:bg-[#fbfaf6]" onClick={() => navigate(l.path)}>
                  <td className={`${td} whitespace-nowrap`}>{fmtDate(l.date)}</td>
                  <td className={td}><Link to={l.path} onClick={(e) => e.stopPropagation()} className={`${linkCls} nums whitespace-nowrap`}>{l.no}</Link></td>
                  <td className={td}>{l.tab}</td>
                  <td className={td}>{l.description}</td>
                  <td className={`${tdR} font-semibold`}>{formatINR(l.total)}</td>
                  <td className={tdR}>{formatINR(l.paid)}</td>
                  <td className={`${tdR} ${l.pending ? 'text-due' : ''}`}>{formatINR(l.pending)}</td>
                  <td className={td}><PayStatusPill status={l.status} /></td>
                </tr>
              ))}
              {!shown.length && <Empty cols={8}>{lines.length ? 'No transactions match these filters.' : 'No transactions yet.'}</Empty>}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Payment history">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead className="bg-[#faf8f3]">
              <tr><th className={th}>Payment date</th><th className={th}>Payment ID</th><th className={th}>Related expense</th><th className={th}>Payment mode</th><th className={thR}>Payment amount</th></tr>
            </thead>
            <tbody>
              {payments.map((p, i) => (
                <tr key={`${p.no}-${i}`} className="border-t border-[#eeeae1]">
                  <td className={`${td} whitespace-nowrap`}>{fmtDate(p.date)}</td>
                  <td className={`${td} nums font-semibold`}>{p.no || <span className="font-normal text-slate-400">Paid at purchase</span>}</td>
                  <td className={td}><Link to={p.line.path} className={linkCls}>{p.line.kind === 'inventory' ? p.line.purchase?.ref ?? p.line.no : p.line.description || p.line.no}</Link></td>
                  <td className={td}>{p.method || <span className="text-slate-400">—</span>}</td>
                  <td className={`${tdR} font-semibold`}>{formatINR(p.amount)}</td>
                </tr>
              ))}
              {!payments.length && <Empty cols={5}>No payments recorded yet.</Empty>}
            </tbody>
          </table>
        </div>
      </Card>

      {editing && (
        <VendorModal
          vendor={vendor}
          initialName={title}
          lockName={!vendor}
          onClose={() => setEditing(false)}
          onSaved={(v) => { if (!sameName(v.name, name)) navigate(`/expenses/vendors/${encodeURIComponent(v.name)}`, { replace: true }) }}
        />
      )}
    </div>
  )
}

// ---- B2B agent ------------------------------------------------------------------

export function AgentDetails() {
  const { name = '' } = useParams()
  const { data } = useStore()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [range, setRange] = useState<RangeKey>('all')
  const [status, setStatus] = useState<PayStatus | ''>('')

  const agent = data.settings.agents.find((a) => sameName(a.name, name))
  const lines = useMemo(() => expenseLines(data).filter((l) => l.kind === 'b2b' && sameName(l.payee, name)), [data, name])
  const bookings = lines.filter((l) => l.booking?.status !== 'cancelled')
  const bookingTotal = bookings.reduce((s, l) => s + (l.booking?.total ?? 0), 0)
  const total = lines.reduce((s, l) => s + l.total, 0)
  const paid = lines.reduce((s, l) => s + l.paid, 0)
  const dates = rangeDates(range, { from: '', to: '' })
  const shown = lines.filter((l) => inRange(l.date, dates) && (!status || l.status === status))
  const payments = paymentsOf(lines)
  const title = agent?.name ?? lines[0]?.payee ?? name

  return (
    <div>
      <PageTitle
        title={title}
        subtitle="B2B Agent Details"
        back={{ to: '/expenses?tab=b2b', label: 'Back to Expenses' }}
        actions={agent && can(user, 'manage_config') ? <Link to="/configuration/vendors?tab=agents" className={outlineBtnCls}>Edit in Configuration</Link> : undefined}
      />
      <Profile fields={[
        ['Agent name', title],
        ['Agent ID', agent?.code],
        ['Contact person', agent?.contactPerson],
        ['Phone', agent?.phone],
        ['Email', agent?.email],
        ['Address', agent?.address],
        ['Commission', agent ? (agent.commissionType === 'percent' ? `${agent.commissionValue}% of the booking` : `${formatINR(agent.commissionValue)} per booking`) : ''],
        ['Status', agent ? (agent.active ? 'Active' : 'Inactive') : 'Not in Configuration'],
      ]} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Total bookings" value={bookings.length} />
        <KpiCard label="Total booking amount" value={formatINR(bookingTotal)} />
        <KpiCard label="Total commission" value={formatINR(total)} />
        <GreenKpi label="Commission paid" value={formatINR(paid)} />
        <KpiCard label="Pending commission" value={formatINR(total - paid)} tone="due" />
      </div>

      <Card title="Commission records">
        <Filters range={range} setRange={setRange} status={status} setStatus={setStatus} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="bg-[#faf8f3]">
              <tr>
                <th className={th}>Commission ID</th><th className={th}>Booking ID</th><th className={th}>Booking date</th><th className={th}>Guest name</th>
                <th className={thR}>Booking amount</th><th className={thR}>Rate</th><th className={thR}>Commission</th><th className={thR}>Paid</th>
                <th className={thR}>Pending</th><th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <tr key={l.key} className="cursor-pointer border-t border-[#eeeae1] hover:bg-[#fbfaf6]" onClick={() => navigate(l.path)}>
                  <td className={td}><Link to={l.path} onClick={(e) => e.stopPropagation()} className={`${linkCls} nums whitespace-nowrap`}>{l.no}</Link></td>
                  <td className={`${td} nums whitespace-nowrap`}>{l.booking?.ref}</td>
                  <td className={`${td} whitespace-nowrap`}>{fmtDate(l.date)}</td>
                  <td className={td}>{l.booking?.guest}</td>
                  <td className={tdR}>{formatINR(l.booking?.total ?? 0)}</td>
                  <td className={tdR}>{l.booking ? commissionRate(l.booking) : '—'}</td>
                  <td className={`${tdR} font-semibold`}>{formatINR(l.total)}</td>
                  <td className={tdR}>{formatINR(l.paid)}</td>
                  <td className={`${tdR} ${l.pending ? 'text-due' : ''}`}>{formatINR(l.pending)}</td>
                  <td className={td}><PayStatusPill status={l.status} /></td>
                </tr>
              ))}
              {!shown.length && <Empty cols={10}>{lines.length ? 'No commission records match these filters.' : 'No commission records yet.'}</Empty>}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Agent payment history">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead className="bg-[#faf8f3]">
              <tr><th className={th}>Payment date</th><th className={th}>Payment ID</th><th className={th}>Commission ID</th><th className={th}>Payment mode</th><th className={thR}>Amount paid</th></tr>
            </thead>
            <tbody>
              {payments.map((p, i) => (
                <tr key={`${p.no}-${i}`} className="border-t border-[#eeeae1]">
                  <td className={`${td} whitespace-nowrap`}>{fmtDate(p.date)}</td>
                  <td className={`${td} nums font-semibold`}>{p.no || <span className="font-normal text-slate-400">—</span>}</td>
                  <td className={td}><Link to={p.line.path} className={`${linkCls} nums`}>{p.line.no}</Link></td>
                  <td className={td}>{p.method || <span className="text-slate-400">—</span>}</td>
                  <td className={`${tdR} font-semibold`}>{formatINR(p.amount)}</td>
                </tr>
              ))}
              {!payments.length && <Empty cols={5}>No payments recorded yet.</Empty>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
