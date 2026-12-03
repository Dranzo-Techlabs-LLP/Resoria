import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { KebabMenu } from '../ui/KebabMenu'
import { useStore } from '../../data/store'
import { PAY_METHODS } from '../../lib/booking'
import { fmtDate, formatINR, TODAY_ISO } from '../../lib/format'
import { payeePath, payStatus, type ExpenseLine, type PayStatus } from '../../lib/expenses'
import type { Vendor } from '../../types'
import { Modal } from '../ui/Modal'
import { Pill, type PillTone } from '../ui/Pill'
import { ChoiceChips } from '../ui/Chips'
import { useToast } from '../ui/Toast'
import { fieldAreaCls, fieldCls, labelCls, outlineBtnCls, solidBtnCls } from '../styles'
import { errMsg, FieldError, FormError } from '../inventory/shared'

const STATUS_TONE: Record<PayStatus, PillTone> = { Paid: 'green', 'Partially Paid': 'blue', Pending: 'amber' }

export function PayStatusPill({ status }: { status: PayStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{status}</Pill>
}

/** The payee, linked to its vendor / supplier / agent page (employees have no page). */
export function PayeeLink({ line, className = '' }: { line: Pick<ExpenseLine, 'payee' | 'payeeKind'>; className?: string }) {
  const to = payeePath(line)
  if (!line.payee) return <span className="text-slate-400">—</span>
  if (!to) return <span className={className}>{line.payee}</span>
  return (
    <Link to={to} onClick={(e) => e.stopPropagation()} className={`font-medium text-dark underline underline-offset-2 hover:text-ink-hover ${className}`}>
      {line.payee}
    </Link>
  )
}

/** Amounts as in the reference: pending in the due colour when there is something left. */
export function Money({ n, tone }: { n: number; tone?: 'paid' | 'due' | 'strong' }) {
  const cls = tone === 'due' && n > 0 ? 'text-due' : tone === 'strong' ? 'font-semibold text-dark' : tone === 'paid' && n > 0 ? 'text-[#24603e]' : ''
  return <span className={`nums whitespace-nowrap ${cls}`}>{formatINR(n)}</span>
}

/** ⋮ menu of a row: Edit / Remove. */
export function RowMenu({ label, onEdit, onRemove }: { label: string; onEdit: () => void; onRemove: () => void }) {
  return <KebabMenu label={`Actions for ${label}`} items={[{ label: 'Edit', onClick: onEdit }, { label: 'Remove', onClick: onRemove, danger: true }]} />
}

/** Blue note on the Inventory / B2B tabs and their detail pages. */
export function InfoNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-[#d5e1ec] bg-[#e9f0f6] px-4 py-3 text-[15px] text-[#2c4a63]">{children}</p>
}

// ---- Record payment --------------------------------------------------------

/** Record a payment of any expense row: an Expenses-page expense, a stock purchase, or a B2B commission. */
export function RecordPaymentModal({ line, onClose }: { line: ExpenseLine; onClose: () => void }) {
  const { payExpense, payPurchase, payCommission } = useStore()
  const toast = useToast()
  const [amount, setAmount] = useState(String(line.pending))
  const [date, setDate] = useState(TODAY_ISO)
  const [method, setMethod] = useState<string>('')
  const [external, setExternal] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const n = Number(amount)
  const valid = amount.trim() !== '' && Number.isInteger(n) && n > 0 && n <= line.pending
  const after = valid ? line.pending - n : null
  const nextStatus = after === null ? null : payStatus(line.total, line.paid + n)
  const minDate = line.kind === 'b2b' ? undefined : line.date

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!valid) errs.amount = !Number.isInteger(n) ? 'Enter the amount in whole rupees.' : `Enter an amount between ₹1 and ${formatINR(line.pending)}.`
    if (!date) errs.date = 'Select the payment date.'
    else if (date > TODAY_ISO) errs.date = 'The payment date can’t be in the future.'
    else if (minDate && date < minDate) errs.date = `The payment date can’t be before the expense date (${fmtDate(minDate)}).`
    if (!external && !method) errs.method = 'Select the payment mode.'
    setErrors(errs)
    setFormError('')
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      if (line.kind === 'manual') await payExpense(line.key, { date, amount: n, method })
      else if (line.kind === 'inventory' && line.purchase) await payPurchase(line.purchase.ref, { date, amount: n, method })
      else if (line.kind === 'b2b' && line.booking) await payCommission({ bookingRef: line.booking.ref, date, amount: n, ...(external ? { external: true } : { method }) })
      else throw new Error('This expense can’t take a payment here.')
      toast.show('Payment recorded', `${line.no} · ${formatINR(n)}${external ? ' collected by the agent' : ` · ${method}`}`)
      onClose()
    } catch (err) {
      setFormError(errMsg(err))
      setSaving(false)
    }
  }

  const row = (label: string, value: ReactNode) => (
    <div className="flex items-center justify-between gap-3"><dt className="text-slate-600">{label}</dt><dd className="nums font-semibold text-dark">{value}</dd></div>
  )
  return (
    <Modal title="Record payment" subtitle={[line.no, line.payee, line.description].filter(Boolean).join(' · ')} onClose={() => { if (!saving) onClose() }} size="lg">
      <form onSubmit={submit} noValidate className="space-y-4">
        <dl className="space-y-1.5 rounded-xl bg-sand px-4 py-3 text-[15px]">
          {row(line.kind === 'b2b' ? 'Commission ID' : 'Expense ID', line.no)}
          {row(line.kind === 'b2b' ? 'Commission amount' : 'Total expense amount', formatINR(line.total))}
          {row('Previously paid', formatINR(line.paid))}
          {row('Pending amount', <span className="text-due">{formatINR(line.pending)}</span>)}
        </dl>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pay-amount" className={labelCls}>Payment amount*</label>
            <input id="pay-amount" type="number" inputMode="numeric" min={1} max={line.pending} step={1} className={fieldCls} value={amount}
              onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} aria-describedby={errors.amount ? 'pay-amount-err' : undefined} />
            <FieldError id="pay-amount-err">{errors.amount}</FieldError>
          </div>
          <div>
            <label htmlFor="pay-date" className={labelCls}>Payment date*</label>
            <input id="pay-date" type="date" className={fieldCls} value={date} min={minDate} max={TODAY_ISO}
              onChange={(e) => setDate(e.target.value)} aria-invalid={!!errors.date} aria-describedby={errors.date ? 'pay-date-err' : undefined} />
            <FieldError id="pay-date-err">{errors.date}</FieldError>
          </div>
        </div>
        {line.kind === 'b2b' && (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 px-4 py-3">
            <input type="checkbox" checked={external} onChange={(e) => setExternal(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#0b241e]" />
            <span>
              <span className="block text-[15px] font-medium text-dark">Collected by the agent</span>
              <span className="block text-sm text-slate-500">The agent kept this commission from what the guest paid them, so no money leaves the resort. It counts as settled on the booking.</span>
            </span>
          </label>
        )}
        {!external && (
          <div>
            <span className={labelCls} id="pay-mode-label">Payment mode*</span>
            <div aria-labelledby="pay-mode-label"><ChoiceChips options={PAY_METHODS} value={method} onChange={(v) => { setMethod(v); setErrors((p) => ({ ...p, method: '' })) }} /></div>
            <FieldError>{errors.method}</FieldError>
          </div>
        )}
        {after !== null && nextStatus && (
          <p className="text-sm text-slate-600">
            {after === 0 ? `This clears the balance · status becomes ${nextStatus}` : `Remaining after payment: ${formatINR(after)} · status ${nextStatus === line.status ? 'stays' : 'becomes'} ${nextStatus}`}
          </p>
        )}
        <FormError>{formError}</FormError>
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
          <button type="button" onClick={onClose} disabled={saving} className={outlineBtnCls}>Cancel</button>
          <button type="submit" disabled={saving} className={`${solidBtnCls} flex-1`}>{saving ? 'Saving…' : 'Save payment'}</button>
        </div>
      </form>
    </Modal>
  )
}

// ---- Add / edit vendor -----------------------------------------------------

/** `lockName`: adding contact details for a supplier known only from stock purchases, which find
 *  it by name, so the name stays as it is (it can be renamed afterwards with Edit details). */
export function VendorModal({ vendor, initialName = '', lockName = false, onClose, onSaved }: { vendor?: Vendor; initialName?: string; lockName?: boolean; onClose: () => void; onSaved?: (v: Vendor) => void }) {
  const { addVendor, updateVendor } = useStore()
  const toast = useToast()
  const [f, setF] = useState({
    name: vendor?.name ?? initialName, contactPerson: vendor?.contactPerson ?? '', phone: vendor?.phone ?? '', email: vendor?.email ?? '', address: vendor?.address ?? '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const ready = !!f.name.trim() && !!f.phone.trim() && !!f.address.trim()
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready) return
    if (!/^\+?[\d\s-]{6,20}$/.test(f.phone.trim())) { setError('Enter a valid phone number.'); return }
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) { setError('Enter a valid email, or leave it blank.'); return }
    setSaving(true)
    setError('')
    const body = { name: f.name.trim(), contactPerson: f.contactPerson.trim(), phone: f.phone.trim(), email: f.email.trim(), address: f.address.trim() }
    try {
      if (vendor) {
        await updateVendor(vendor.id, body)
        toast.show('Vendor updated', body.name)
        onSaved?.({ ...vendor, ...body })
        onClose()
      } else {
        const v = await addVendor(body)
        toast.show('Vendor added', v.name)
        onSaved?.(v)
        onClose()
      }
    } catch (err) {
      setError(errMsg(err))
      setSaving(false)
    }
  }

  return (
    <Modal title={vendor ? 'Edit vendor / supplier' : lockName ? 'Add contact details' : 'Add new vendor/Supplier'} onClose={() => { if (!saving) onClose() }} size="lg">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="v-name" className={labelCls}>Vendor / supplier name*</label>
            <input id="v-name" className={`${fieldCls} ${lockName ? '!bg-slate-50 text-slate-600' : ''}`} value={f.name} onChange={set('name')} readOnly={lockName} placeholder="Enter vendor name" autoFocus={!lockName} maxLength={120} />
          </div>
          <div>
            <label htmlFor="v-contact" className={labelCls}>Contact person</label>
            <input id="v-contact" className={fieldCls} value={f.contactPerson} onChange={set('contactPerson')} placeholder="Enter name" maxLength={120} />
          </div>
          <div>
            <label htmlFor="v-phone" className={labelCls}>Phone number*</label>
            <input id="v-phone" type="tel" inputMode="tel" className={fieldCls} value={f.phone} onChange={set('phone')} placeholder="Enter phone" maxLength={20} />
          </div>
          <div>
            <label htmlFor="v-email" className={labelCls}>Email</label>
            <input id="v-email" type="email" className={fieldCls} value={f.email} onChange={set('email')} placeholder="Enter email" maxLength={160} />
          </div>
        </div>
        <div>
          <label htmlFor="v-address" className={labelCls}>Address*</label>
          <textarea id="v-address" rows={2} className={fieldAreaCls} value={f.address} onChange={set('address')} placeholder="Enter address" maxLength={500} />
        </div>
        <FormError>{error}</FormError>
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
          <button type="button" onClick={onClose} disabled={saving} className={outlineBtnCls}>Cancel</button>
          <button type="submit" disabled={!ready || saving} className={`${solidBtnCls} flex-1`}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}
