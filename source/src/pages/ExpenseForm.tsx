import { useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Upload, X } from 'lucide-react'
import { useStore } from '../data/store'
import { readFileUpload, type ExpenseWrite, type FileUpload } from '../lib/api'
import { PAY_METHODS } from '../lib/booking'
import { formatINR, TODAY_ISO } from '../lib/format'
import {
  ADMIN_TYPES, FOOD_CATEGORIES, KITCHEN_UNITS, MAINTENANCE_TYPES, MANUAL_CATEGORIES, MARKETING_TYPES, PAY_STATUSES, payStatus,
  TRANSPORT_TYPES, UTILITY_TYPES, type PayStatus,
} from '../lib/expenses'
import { cardTitleCls, fieldAreaCls, fieldCls, labelCls, outlineBtnCls, refCardCls, solidBtnCls } from '../components/styles'
import { PageTitle } from '../components/ui/PageTitle'
import { ChoiceChips } from '../components/ui/Chips'
import { useToast } from '../components/ui/Toast'
import { errMsg, FieldError, FormError } from '../components/inventory/shared'
import { VendorModal } from '../components/expenses/ExpenseUi'
import { withCurrent } from '../components/inventory/shared'
import type { ExpenseDetails } from '../types'

type Form = {
  date: string
  category: string
  description: string
  amount: string
  vendorId: string
  notes: string
  // category fields (as typed)
  employeeId: string
  employeeName: string
  designation: string
  salaryMonth: string
  totalItems: string
  foodCategory: string
  quantity: string
  unit: string
  utilityType: string
  billingPeriod: string
  billNumber: string
  maintenanceType: string
  transportType: string
  vehicleNumber: string
  expenseType: string
  marketingType: string
  // payment (new expenses only)
  status: PayStatus | ''
  paidAmount: string
  method: string
}
type Key = keyof Form

const BLANK: Form = {
  date: TODAY_ISO, category: '', description: '', amount: '', vendorId: '', notes: '',
  employeeId: '', employeeName: '', designation: '', salaryMonth: '', totalItems: '', foodCategory: '', quantity: '', unit: '',
  utilityType: '', billingPeriod: '', billNumber: '', maintenanceType: '', transportType: '', vehicleNumber: '', expenseType: '', marketingType: '',
  status: '', paidAmount: '', method: '',
}

/** Category fields: [key, label, required, kind, options]. */
type FieldDef = { k: Key; label: string; required: boolean; kind: 'text' | 'select' | 'month' | 'number'; options?: readonly string[]; placeholder?: string; max?: number }
const CATEGORY_FIELDS: Record<string, FieldDef[]> = {
  'Emp Salary': [
    { k: 'employeeName', label: 'Employee name', required: true, kind: 'text', placeholder: 'Enter employee name', max: 120 },
    { k: 'employeeId', label: 'Employee ID', required: false, kind: 'text', placeholder: 'e.g. EMP-014', max: 20 },
    { k: 'designation', label: 'Designation', required: false, kind: 'text', placeholder: 'e.g. Head Chef', max: 80 },
    { k: 'salaryMonth', label: 'Salary month', required: true, kind: 'month' },
  ],
  Laundry: [{ k: 'totalItems', label: 'Total items', required: true, kind: 'number', placeholder: 'Number of items' }],
  Kitchen: [
    { k: 'foodCategory', label: 'Food category', required: true, kind: 'select', options: FOOD_CATEGORIES },
    { k: 'quantity', label: 'Quantity', required: true, kind: 'number', placeholder: 'e.g. 85' },
    { k: 'unit', label: 'Unit', required: true, kind: 'select', options: KITCHEN_UNITS },
  ],
  Utilities: [
    { k: 'utilityType', label: 'Utility type', required: true, kind: 'select', options: UTILITY_TYPES },
    { k: 'billingPeriod', label: 'Billing period', required: true, kind: 'month' },
    { k: 'billNumber', label: 'Bill number', required: false, kind: 'text', placeholder: 'e.g. KS-884213', max: 40 },
  ],
  Maintenance: [{ k: 'maintenanceType', label: 'Maintenance type', required: true, kind: 'select', options: MAINTENANCE_TYPES }],
  Transportation: [
    { k: 'transportType', label: 'Transport type', required: true, kind: 'select', options: TRANSPORT_TYPES },
    { k: 'vehicleNumber', label: 'Vehicle number', required: false, kind: 'text', placeholder: 'e.g. KL-11-AB-4521', max: 20 },
  ],
  Administrative: [{ k: 'expenseType', label: 'Expense type', required: true, kind: 'select', options: ADMIN_TYPES }],
  Marketing: [{ k: 'marketingType', label: 'Marketing type', required: true, kind: 'select', options: MARKETING_TYPES }],
  Other: [],
}
const DESC_LABEL: Record<string, string> = { Kitchen: 'Item / description', Maintenance: 'Work description', Marketing: 'Campaign / activity' }
const VENDOR_LABEL: Record<string, string> = { Laundry: 'Laundry vendor', Kitchen: 'Supplier', Utilities: 'Provider', Maintenance: 'Vendor / service provider', Marketing: 'Agency / vendor' }

const whole = (s: string) => (s.trim() !== '' && /^\d+$/.test(s.trim()) ? Number(s) : NaN)

function detailsOf(f: Form): ExpenseDetails {
  const fields = CATEGORY_FIELDS[f.category] ?? []
  const out: Record<string, string | number> = {}
  for (const d of fields) {
    const v = f[d.k].trim()
    if (d.kind === 'number') { if (v !== '') out[d.k] = Number(v) } else out[d.k] = v
  }
  return out as ExpenseDetails
}

export function ExpenseForm() {
  const { id } = useParams()
  const editing = id !== undefined
  const { data, addExpense, updateExpense } = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  const current = editing ? data.expenses.find((e) => e.id === id) : undefined

  const [f, setF] = useState<Form>(() => {
    if (!current) return BLANK
    const det = current.details ?? {}
    const str = (v: unknown) => (v === undefined || v === null ? '' : String(v))
    return {
      ...BLANK,
      date: current.date, category: current.category, description: current.description, amount: String(current.amount),
      vendorId: current.vendorId ?? '', notes: current.notes ?? '',
      employeeId: str(det.employeeId), employeeName: str(det.employeeName), designation: str(det.designation), salaryMonth: str(det.salaryMonth),
      totalItems: str(det.totalItems), foodCategory: str(det.foodCategory), quantity: str(det.quantity), unit: str(det.unit),
      utilityType: str(det.utilityType), billingPeriod: str(det.billingPeriod), billNumber: str(det.billNumber),
      maintenanceType: str(det.maintenanceType), transportType: str(det.transportType), vehicleNumber: str(det.vehicleNumber),
      expenseType: str(det.expenseType), marketingType: str(det.marketingType),
    }
  })
  const [bill, setBill] = useState<FileUpload | null>(null)
  const [removeBill, setRemoveBill] = useState(false)
  const [billError, setBillError] = useState('')
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [addingVendor, setAddingVendor] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const vendors = useMemo(() => [...data.vendors].sort((a, b) => a.name.localeCompare(b.name)), [data.vendors])
  const paidBefore = (current?.payments ?? []).reduce((s, p) => s + p.amount, 0)
  const firstPayment = (current?.payments ?? []).reduce<string>((m, p) => (!m || p.date < m ? p.date : m), '')

  if (editing && !current) {
    // Not an Expenses-page expense (or no longer there)
    return <Navigate to="/expenses" replace />
  }
  if (current && (current.sourceRef || current.category === 'Inventory Purchase' || current.category === 'B2B Commission')) {
    return <Navigate to={`/expenses/${encodeURIComponent(current.id)}`} replace />
  }

  const set = (k: Key) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setF((p) => ({ ...p, [k]: e.target.value }))
    if (errors[k]) setErrors((p) => ({ ...p, [k]: undefined }))
    setFormError('')
  }
  const total = whole(f.amount)
  const totalOk = Number.isFinite(total) && total > 0
  const isSalary = f.category === 'Emp Salary'
  const fields = CATEGORY_FIELDS[f.category] ?? []
  // Emp Salary: employees from Configuration → Employees; picking one fills the ID and designation
  const employees = data.settings.employees.filter((e) => e.active)
  const pickEmployee = (e: ChangeEvent<HTMLInputElement>) => {
    const name = e.target.value
    const emp = employees.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
    setF((p) => ({ ...p, employeeName: name, ...(emp ? { employeeId: emp.code || p.employeeId, designation: emp.designation || p.designation } : {}) }))
    if (errors.employeeName) setErrors((p) => ({ ...p, employeeName: undefined }))
    setFormError('')
  }

  // Payment numbers for the summary
  const paidNow = editing ? paidBefore
    : f.status === 'Paid' ? (totalOk ? total : 0)
      : f.status === 'Partially Paid' ? (Number.isFinite(whole(f.paidAmount)) ? whole(f.paidAmount) : 0) : 0
  const pendingNow = Math.max(0, (totalOk ? total : 0) - paidNow)

  function validate(): Partial<Record<Key, string>> {
    const e: Partial<Record<Key, string>> = {}
    if (!f.date) e.date = 'Select the date'
    else if (f.date > TODAY_ISO) e.date = 'The date can’t be in the future'
    else if (editing && firstPayment && f.date > firstPayment) e.date = 'The date can’t be after the first payment'
    if (!f.category) e.category = 'Select a category'
    if (!f.description.trim()) e.description = 'Description is required'
    if (!totalOk) e.amount = f.amount.trim() && !/^\d+$/.test(f.amount.trim()) ? 'Enter the amount in whole rupees' : 'Enter an amount greater than ₹0'
    else if (editing && total < paidBefore) e.amount = `The total can’t be less than the ${formatINR(paidBefore)} already paid`
    if (!isSalary && !f.vendorId) e.vendorId = 'Select a vendor'
    for (const d of fields) {
      const v = f[d.k].trim()
      if (d.required && !v) e[d.k] = d.kind === 'select' || d.kind === 'month' ? `Select the ${d.label.toLowerCase()}` : `${d.label} is required`
      else if (v && d.kind === 'number') {
        const n = Number(v)
        if (!Number.isFinite(n) || n <= 0) e[d.k] = `Enter the ${d.label.toLowerCase()} (more than 0)`
        else if (d.k === 'totalItems' && !Number.isInteger(n)) e[d.k] = 'Enter a whole number of items'
      }
    }
    if (!editing) {
      if (!f.status) e.status = 'Select the payment status'
      if (f.status === 'Partially Paid') {
        const p = whole(f.paidAmount)
        if (!Number.isFinite(p) || p <= 0) e.paidAmount = 'Enter the amount paid'
        else if (totalOk && p >= total) e.paidAmount = `A partial payment must be less than ${formatINR(total)}`
      }
      if ((f.status === 'Paid' || f.status === 'Partially Paid') && !f.method) e.method = 'Select the payment mode'
    }
    return e
  }

  async function onBill(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBillError('')
    try {
      setBill(await readFileUpload(file))
      setRemoveBill(false)
    } catch (err) {
      setBillError(errMsg(err))
    }
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    const errs = validate()
    setErrors(errs)
    const n = Object.keys(errs).length
    if (n) {
      const allMissing = (Object.keys(errs) as Key[]).every((k) => !String(f[k] ?? '').trim())
      setFormError(allMissing ? `Please fill the ${n} required field${n === 1 ? '' : 's'}.` : `Please correct the ${n} highlighted field${n === 1 ? '' : 's'}.`)
      const first = document.querySelector<HTMLElement>(`[data-field="${Object.keys(errs)[0]}"]`)
      first?.focus()
      return
    }
    setFormError('')
    setSaving(true)
    const body: ExpenseWrite = {
      date: f.date, category: f.category, description: f.description.trim(), amount: total,
      ...(isSalary ? {} : { vendorId: f.vendorId }),
      details: detailsOf(f), notes: f.notes.trim(),
      ...(bill ? { bill } : {}), ...(removeBill ? { removeBill: true } : {}),
    }
    try {
      if (editing && current) {
        await updateExpense(current.id, body)
        toast.show('Expense updated', `${current.no} · ${formatINR(total)}`)
        navigate(`/expenses/${encodeURIComponent(current.id)}`)
      } else {
        const status = f.status as PayStatus
        body.payment = status === 'Pending' ? { status } : { status, amount: status === 'Paid' ? total : whole(f.paidAmount), method: f.method }
        const newId = await addExpense(body)
        toast.show('Expense added', `${f.category} · ${formatINR(total)} · ${status}`)
        navigate(`/expenses/${encodeURIComponent(newId)}`)
      }
    } catch (err) {
      setFormError(errMsg(err))
      setSaving(false)
    }
  }

  const inputCls = (k: Key) => `${fieldCls} ${errors[k] ? '!border-red-400 !bg-red-50/60' : ''}`
  const field = (k: Key, label: string, required: boolean, control: ReactNode) => (
    <div>
      <label htmlFor={`x-${k}`} className={labelCls}>{label}{required && '*'}</label>
      {control}
      <FieldError id={`x-${k}-err`}>{errors[k]}</FieldError>
    </div>
  )
  const aria = (k: Key) => ({ id: `x-${k}`, 'data-field': k, 'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `x-${k}-err` : undefined })

  const billName = bill?.name ?? (!removeBill ? current?.billName : '') ?? ''
  const back = editing && current ? { to: `/expenses/${encodeURIComponent(current.id)}`, label: 'Back to expense' } : { to: '/expenses', label: 'Back to Expenses' }
  const status: PayStatus | '' = editing ? payStatus(totalOk ? total : current?.amount ?? 0, paidBefore) : f.status

  return (
    <div>
      <PageTitle
        title={editing ? 'Edit Expense' : 'Add Expense'}
        subtitle={editing ? `${current?.no ?? ''} · update the expense details` : 'Record a new expense and its payment'}
        back={back}
      />
      <form onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          {/* ---- Expense details ---- */}
          <section className={`${refCardCls} p-5 sm:p-6`} aria-labelledby="exp-details-h">
            <h2 id="exp-details-h" className={`${cardTitleCls} mb-4`}>Expense details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {field('date', 'Date', true,
                <input type="date" max={TODAY_ISO} value={f.date} onChange={set('date')} className={inputCls('date')} {...aria('date')} />)}
              {field('category', 'Category', true,
                <select value={f.category} onChange={set('category')} className={inputCls('category')} {...aria('category')}>
                  <option value="" disabled>Select category</option>
                  {MANUAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>)}
              {fields.map((d) => field(d.k, d.label, d.required,
                d.kind === 'select' ? (
                  <select value={f[d.k]} onChange={set(d.k)} className={inputCls(d.k)} {...aria(d.k)}>
                    <option value="" disabled>Select {d.label.toLowerCase()}</option>
                    {withCurrent(d.options ?? [], f[d.k]).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : d.kind === 'month' ? (
                  <input type="month" value={f[d.k]} onChange={set(d.k)} className={inputCls(d.k)} {...aria(d.k)} />
                ) : d.kind === 'number' ? (
                  <input type="number" inputMode="decimal" min={0} step={d.k === 'totalItems' ? 1 : 'any'} value={f[d.k]} onChange={set(d.k)}
                    placeholder={d.placeholder} className={inputCls(d.k)} {...aria(d.k)} />
                ) : d.k === 'employeeName' && employees.length > 0 ? (
                  <>
                    <input value={f[d.k]} onChange={pickEmployee} list="exp-employees" placeholder="Pick or type the employee" maxLength={d.max} className={inputCls(d.k)} {...aria(d.k)} />
                    <datalist id="exp-employees">
                      {employees.map((x) => <option key={x.id} value={x.name}>{[x.code, x.designation].filter(Boolean).join(' · ')}</option>)}
                    </datalist>
                  </>
                ) : (
                  <input value={f[d.k]} onChange={set(d.k)} placeholder={d.placeholder} maxLength={d.max} className={inputCls(d.k)} {...aria(d.k)} />
                )))}
              {field('description', DESC_LABEL[f.category] ?? 'Description', true,
                <input value={f.description} onChange={set('description')} placeholder="Enter description" maxLength={255} className={inputCls('description')} {...aria('description')} />)}
              {!isSalary && (
                <div>
                  <label htmlFor="x-vendorId" className={labelCls}>{VENDOR_LABEL[f.category] ?? 'Vendor / supplier'}*</label>
                  <select value={f.vendorId} onChange={set('vendorId')} className={inputCls('vendorId')} {...aria('vendorId')}>
                    <option value="" disabled>Select vendor</option>
                    {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                  <FieldError id="x-vendorId-err">{errors.vendorId}</FieldError>
                  <button type="button" onClick={() => setAddingVendor(true)} className="mt-2 text-sm font-medium text-dark underline underline-offset-2 hover:text-ink-hover">
                    + Add new vendor / supplier
                  </button>
                </div>
              )}
              {field('amount', isSalary ? 'Total salary' : 'Total amount', true,
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-slate-500">₹</span>
                  <input type="number" inputMode="numeric" min={1} step={1} value={f.amount} onChange={set('amount')} placeholder="0"
                    className={`${inputCls('amount')} !pl-8`} {...aria('amount')} />
                </div>)}
              <div>
                <span className={labelCls} id="x-bill-label">Upload bill (optional)</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => fileRef.current?.click()} aria-labelledby="x-bill-label"
                    className={`${fieldCls} flex items-center justify-between gap-2 text-left`}>
                    <span className={`truncate ${billName ? 'text-slate-900' : 'text-slate-400'}`}>{billName || 'Upload bill'}</span>
                    <Upload size={17} aria-hidden className="shrink-0 text-slate-600" />
                  </button>
                  {billName && (
                    <button type="button" aria-label="Remove the bill" onClick={() => { setBill(null); if (current?.billName) setRemoveBill(true) }}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50">
                      <X size={17} aria-hidden />
                    </button>
                  )}
                </div>
                <input ref={fileRef} type="file" accept="application/pdf,image/*" onChange={onBill} className="sr-only" tabIndex={-1} aria-hidden />
                <p className="mt-1.5 text-xs text-slate-500">PDF or image, up to 5 MB.</p>
                <FieldError>{billError}</FieldError>
              </div>
            </div>
          </section>

          {/* ---- Payment details ---- */}
          <section className={`${refCardCls} p-5 sm:p-6`} aria-labelledby="exp-pay-h">
            <h2 id="exp-pay-h" className={`${cardTitleCls} mb-4`}>Payment details</h2>
            {editing ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <ReadField label="Total expense amount" value={formatINR(totalOk ? total : 0)} />
                <ReadField label="Amount paid" value={formatINR(paidBefore)} />
                <ReadField label="Pending amount" value={formatINR(pendingNow)} />
                <p className="text-sm text-slate-500 sm:col-span-3">Status: <strong className="font-semibold text-dark">{status}</strong>. Record further payments from the expense page.</p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <ReadField label="Total expense amount" value={formatINR(totalOk ? total : 0)} />
                <div>
                  <span className={labelCls} id="x-status-label">Payment status*</span>
                  <div aria-labelledby="x-status-label" data-field="status" tabIndex={-1}>
                    <ChoiceChips options={PAY_STATUSES} value={f.status} onChange={(v) => { setF((p) => ({ ...p, status: v })); setErrors((p) => ({ ...p, status: undefined, paidAmount: undefined, method: undefined })) }} className="!flex-nowrap !gap-2 [&>button]:flex-1 [&>button]:justify-center [&>button]:whitespace-nowrap [&>button]:!px-2" />
                  </div>
                  <FieldError>{errors.status}</FieldError>
                </div>
                {f.status === 'Paid' && <ReadField label="Amount paid" value={formatINR(totalOk ? total : 0)} />}
                {f.status === 'Partially Paid' && field('paidAmount', 'Amount paid', true,
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-slate-500">₹</span>
                    <input type="number" inputMode="numeric" min={1} step={1} value={f.paidAmount} onChange={set('paidAmount')} placeholder="0"
                      className={`${inputCls('paidAmount')} !pl-8`} {...aria('paidAmount')} />
                  </div>)}
                {f.status && <ReadField label="Pending amount" value={formatINR(pendingNow)} />}
                {(f.status === 'Paid' || f.status === 'Partially Paid') && (
                  <div className="sm:col-span-2">
                    <span className={labelCls} id="x-method-label">Payment mode*</span>
                    <div aria-labelledby="x-method-label" data-field="method" tabIndex={-1}>
                      <ChoiceChips options={PAY_METHODS} value={f.method} onChange={(v) => { setF((p) => ({ ...p, method: v })); setErrors((p) => ({ ...p, method: undefined })) }} />
                    </div>
                    <FieldError>{errors.method}</FieldError>
                  </div>
                )}
                {f.status === 'Pending' && <p className="text-sm text-slate-500 sm:col-span-2">Amount paid and payment mode appear once a payment is recorded.</p>}
              </div>
            )}
          </section>

          {/* ---- Notes ---- */}
          <section className={`${refCardCls} p-5 sm:p-6`} aria-labelledby="exp-notes-h">
            <h2 id="exp-notes-h" className={`${cardTitleCls} mb-4`}>Notes</h2>
            <label htmlFor="x-notes" className="sr-only">Notes</label>
            <textarea id="x-notes" rows={3} value={f.notes} onChange={set('notes')} maxLength={2000} placeholder="Optional notes or additional information" className={fieldAreaCls} />
          </section>
        </div>

        {/* ---- Summary ---- */}
        <aside className={`${refCardCls} p-5 lg:sticky lg:top-6`} aria-label="Expense summary">
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Expense summary</div>
          <dl className="space-y-2 text-[15px]">
            <div className="flex justify-between gap-3"><dt className="text-slate-600">Total expense amount</dt><dd className="nums font-semibold text-dark">{formatINR(totalOk ? total : 0)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-600">Paid amount</dt><dd className="nums font-semibold text-[#24603e]">{formatINR(paidNow)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-600">Pending amount</dt><dd className="nums font-semibold text-due">{formatINR(pendingNow)}</dd></div>
          </dl>
          <div className="mt-5 flex flex-col gap-2.5">
            <button type="submit" disabled={saving} className={solidBtnCls}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Save expense'}</button>
            <Link to={back.to} className={outlineBtnCls}>Cancel</Link>
          </div>
          {formError && <div className="mt-4"><FormError>{formError}</FormError></div>}
        </aside>
      </form>

      {addingVendor && (
        <VendorModal
          onClose={() => setAddingVendor(false)}
          onSaved={(v) => { setF((p) => ({ ...p, vendorId: v.id })); setErrors((p) => ({ ...p, vendorId: undefined })) }}
        />
      )}
    </div>
  )
}

function ReadField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className={labelCls}>{label}</div>
      <div className="nums flex h-11 items-center rounded-xl bg-sand px-3.5 text-[15px] text-slate-700">{value}</div>
    </div>
  )
}
