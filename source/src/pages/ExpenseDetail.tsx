import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { can, useAuth } from '../auth/AuthContext'
import { useStore } from '../data/store'
import { api, openFile } from '../lib/api'
import { fmtDate, formatINR } from '../lib/format'
import { commissionRate, expenseLines, expensesListPath, monthText, type ExpenseLine } from '../lib/expenses'
import { cardTitleCls, linkCls, outlineBtnCls, outlineDangerBtnCls, refCardCls, solidBtnCls } from '../components/styles'
import { PageTitle } from '../components/ui/PageTitle'
import { Pill } from '../components/ui/Pill'
import { PayProgress } from '../components/ui/PayProgress'
import { useToast } from '../components/ui/Toast'
import { DeleteModal } from '../components/config/kit'
import { BillLink, errMsg } from '../components/inventory/shared'
import { InfoNote, PayeeLink, PayStatusPill, RecordPaymentModal } from '../components/expenses/ExpenseUi'
import { NotFound } from './NotFound'

/** Expense details: an Expenses-page expense, an inventory purchase expense, or a B2B booking's commission. */
export function ExpenseDetail() {
  const { id, ref } = useParams()
  const { data, deleteExpense } = useStore()
  const { user } = useAuth()
  const canEdit = can(user, 'edit_expenses')
  const navigate = useNavigate()
  const toast = useToast()
  const [paying, setPaying] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [removeState, setRemoveState] = useState({ saving: false, error: '' })

  const line = useMemo(() => {
    const key = ref !== undefined ? `com:${ref}` : id
    return expenseLines(data).find((l) => l.key === key)
  }, [data, id, ref])

  if (!line) return <NotFound />

  const e = line.expense
  const det = e?.details ?? {}
  const pct = line.total > 0 ? (line.paid / line.total) * 100 : 0
  // Back to the Expenses tab last open; the expense's own tab when there is none
  const listPath = expensesListPath(line.kind === 'manual' ? slug(line.tab) : line.kind)

  async function remove() {
    if (!line) return
    setRemoveState({ saving: true, error: '' })
    try {
      await deleteExpense(line.key)
      toast.show('Expense removed', `${line.no} · ${formatINR(line.total)}`)
      navigate(listPath)
    } catch (err) {
      setRemoveState({ saving: false, error: errMsg(err) })
    }
  }

  // ---- Information grid ----
  const info: [string, ReactNode][] = [
    [line.kind === 'b2b' ? 'Commission ID' : 'Expense ID', line.no],
    [line.kind === 'b2b' ? 'Booking date' : 'Expense date', fmtDate(line.date)],
    ['Category', line.tab],
  ]
  if (line.kind === 'manual') {
    if (line.tab === 'Emp Salary') {
      info.push(['Employee name', det.employeeName || line.payee || '—'], ['Employee ID', det.employeeId || '—'], ['Designation', det.designation || '—'], ['Salary month', monthText(det.salaryMonth)])
    }
    if (det.totalItems) info.push(['Total items', `${det.totalItems} items`])
    if (det.foodCategory) info.push(['Food category', det.foodCategory])
    if (det.quantity) info.push(['Quantity', `${det.quantity} ${det.unit ?? ''}`.trim()])
    if (det.utilityType) info.push(['Utility type', det.utilityType])
    if (det.billingPeriod) info.push(['Billing period', monthText(det.billingPeriod)])
    if (det.billNumber) info.push(['Bill number', det.billNumber])
    if (det.maintenanceType) info.push(['Maintenance type', det.maintenanceType])
    if (det.transportType) info.push(['Transport type', det.transportType])
    if (line.tab === 'Transportation') info.push(['Vehicle number', det.vehicleNumber || '—'])
    if (det.expenseType) info.push(['Expense type', det.expenseType])
    if (det.marketingType) info.push(['Marketing type', det.marketingType])
  }
  info.push(['Description', line.description || '—'])
  if (line.tab !== 'Emp Salary') info.push([line.kind === 'b2b' ? 'Agent' : 'Vendor / supplier', <PayeeLink line={line} />])
  if (line.kind === 'manual') info.push(['Uploaded bill', e?.billName ? <ManualBill id={line.key} name={e.billName} /> : 'No bill attached'])
  if (line.kind === 'inventory') {
    const p = line.purchase
    info.push(['Purchase ref ID', p ? <Link to={`/inventory/history?q=${encodeURIComponent(p.ref)}`} className={linkCls}>{p.ref}</Link> : e?.sourceRef ?? '—'])
    info.push(['Uploaded bill', p?.billName ? <span className="inline-flex items-center gap-1.5">{p.billName} · <BillLink purchaseRef={p.ref} /></span> : 'No bill attached'])
  }
  if (line.kind === 'b2b' && line.booking) {
    const b = line.booking
    info.push(
      ['Booking ID', <Link to={`/bookings/${encodeURIComponent(b.ref)}`} className={linkCls}>{b.ref}</Link>],
      ['Guest name', b.guest],
      ['Stay', `${fmtDate(b.checkIn)} – ${fmtDate(b.checkOut)}`],
      ['Commission rate', `${commissionRate(b)} of ${formatINR(b.total)}`],
    )
    if (b.status === 'cancelled') info.push(['Booking status', 'Cancelled — only what was already paid counts'])
  }
  if (e?.notes) info.push(['Notes', <span className="whitespace-pre-line">{e.notes}</span>])

  const managedBy = line.kind === 'inventory' ? 'Managed in Inventory' : line.kind === 'b2b' ? 'Managed in Bookings' : ''
  const canPay = canEdit && line.pending > 0 && (line.kind !== 'b2b' || line.booking?.status !== 'cancelled')

  return (
    <div>
      <PageTitle
        back={{ to: listPath, label: 'Back to Expenses' }}
        title={<span className="nums">{line.no}</span>}
        tag={<span className="flex items-center gap-2"><Pill tone="grey">{line.tab}</Pill><PayStatusPill status={line.status} /></span>}
        actions={line.kind === 'manual' && canEdit ? (
          <>
            <Link to={`/expenses/${encodeURIComponent(line.key)}/edit`} className={outlineBtnCls}>Edit</Link>
            <button type="button" onClick={() => { setRemoveState({ saving: false, error: '' }); setRemoving(true) }} className={outlineDangerBtnCls}>Remove</button>
          </>
        ) : managedBy ? <Pill tone="grey">{managedBy}</Pill> : undefined}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section className={`${refCardCls} p-5 sm:p-6`} aria-labelledby="exp-info-h">
            <h2 id="exp-info-h" className={`${cardTitleCls} mb-4`}>Expense information</h2>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {info.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</dt>
                  <dd className="mt-1 break-words text-[16px] text-dark">{value}</dd>
                </div>
              ))}
            </dl>
            {line.kind === 'inventory' && (
              <div className="mt-5"><InfoNote>This expense comes from an inventory purchase and can’t be edited or removed here. Changes are made in the original purchase in Inventory.</InfoNote></div>
            )}
            {line.kind === 'b2b' && (
              <div className="mt-5"><InfoNote>This expense is generated automatically and cannot be edited or removed here. Changes are made in the original booking commission.</InfoNote></div>
            )}
          </section>

          <PaymentHistory line={line} />
        </div>

        <aside className={`${refCardCls} p-5 sm:p-6 lg:sticky lg:top-6`} aria-labelledby="exp-pay-h">
          <h2 id="exp-pay-h" className={`${cardTitleCls} mb-4`}>Payment summary</h2>
          <dl className="space-y-2 text-[15px]">
            <div className="flex justify-between gap-3"><dt className="text-slate-600">Total amount</dt><dd className="nums font-semibold text-dark">{formatINR(line.total)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-600">Total paid</dt><dd className="nums font-semibold text-[#24603e]">{formatINR(line.paid)}</dd></div>
            {line.pending > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-600">Pending amount</dt><dd className="nums font-semibold text-due">{formatINR(line.pending)}</dd></div>}
          </dl>
          <PayProgress percent={pct} thick className="mt-4" />
          {line.pending === 0 ? (
            <p className="mt-3 text-sm text-[#24603e]">Fully paid. No payment is due.</p>
          ) : canPay ? (
            <button type="button" onClick={() => setPaying(true)} className={`${solidBtnCls} mt-5`}>Record payment</button>
          ) : null}
        </aside>
      </div>

      {paying && <RecordPaymentModal line={line} onClose={() => setPaying(false)} />}
      {removing && (
        <DeleteModal
          title="Remove expense?"
          confirmLabel="Remove"
          name={`${line.no} · ${line.description}`}
          message={<>This removes the expense of {formatINR(line.total)} to {line.payee || 'the payee'}{line.paid ? <> and its {formatINR(line.paid)} of recorded payments</> : null}.</>}
          error={removeState.error}
          saving={removeState.saving}
          onCancel={() => setRemoving(false)}
          onConfirm={remove}
        />
      )}
    </div>
  )
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

function ManualBill({ id, name }: { id: string; name: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function open() {
    setBusy(true)
    setError('')
    try {
      await openFile(api.expenseBillPath(id))
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="break-all">{name}</span> ·
      <button type="button" onClick={open} disabled={busy} className={linkCls}>{busy ? 'Opening…' : 'View'}</button>
      {error && <span className="block w-full text-sm text-red-700">{error}</span>}
    </span>
  )
}

export function PaymentHistory({ line, title = 'Payment history' }: { line: ExpenseLine; title?: string }) {
  const rows = [...line.payments].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.no < b.no ? 1 : -1))
  return (
    <section className={`${refCardCls} overflow-hidden`} aria-labelledby={`ph-${line.key}`}>
      <h2 id={`ph-${line.key}`} className={`${cardTitleCls} px-5 pt-5 pb-4 sm:px-6`}>{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px]">
          <thead className="bg-[#faf8f3]">
            <tr>
              {['Date', 'Payment ID', 'Payment mode'].map((h) => <th key={h} scope="col" className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 sm:px-6">{h}</th>)}
              <th scope="col" className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 sm:px-6">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={`${p.no}-${i}`} className="border-t border-[#eeeae1]">
                <td className="px-5 py-3.5 text-[15px] whitespace-nowrap sm:px-6">{fmtDate(p.date)}</td>
                <td className="nums px-5 py-3.5 text-[15px] sm:px-6">{p.no || <span className="text-slate-400">{line.kind === 'inventory' ? 'Paid at purchase' : '—'}</span>}</td>
                <td className="px-5 py-3.5 text-[15px] sm:px-6">{p.method || <span className="text-slate-400">—</span>}</td>
                <td className="nums px-5 py-3.5 text-right text-[15px] font-semibold text-[#24603e] sm:px-6">+{formatINR(p.amount)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr className="border-t border-[#eeeae1]"><td colSpan={4} className="px-5 py-10 text-center text-[15px] text-slate-500">No payments recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
