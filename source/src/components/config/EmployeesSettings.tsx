import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../data/store'
import { Modal } from '../ui/Modal'
import { Pill } from '../ui/Pill'
import { fieldCls, labelCls, solidBtnCls } from '../styles'
import type { Employee } from '../../types'
import {
  ActiveCheck, DeleteModal, EmptyRow, ErrorNote, ListRow, ModalActions, ReadOnlyNote, RowList, SectionCard, newId, rowBtnCls, sameName, useSaveState,
} from './kit'

const BLANK = { name: '', code: '', designation: '', phone: '', active: true }

/** Configuration → Employees: the staff picked on Emp Salary expenses (name, employee ID, designation). */
export function EmployeesSettings({ canEdit }: { canEdit: boolean }) {
  const { data, saveSettings } = useStore()
  const employees = data.settings.employees
  const { run, saving, error, setError, saved } = useSaveState()
  const [editId, setEditId] = useState<string | null>(null) // '' while adding
  const [form, setForm] = useState(BLANK)
  const [deleting, setDeleting] = useState<Employee | null>(null)
  const persist = (next: Employee[]) => run(() => saveSettings('employees', next))

  // Salary expenses already paid to an employee (by name): such an employee can be made inactive, not deleted
  const salariesOf = (name: string) => data.expenses.filter((e) => e.category === 'Emp Salary' && sameName(e.details?.employeeName ?? e.payee ?? '', name)).length

  function openAdd() { setError(''); setForm(BLANK); setEditId('') }
  function openEdit(e: Employee) {
    setError('')
    setForm({ name: e.name, code: e.code, designation: e.designation, phone: e.phone, active: e.active })
    setEditId(e.id)
  }
  async function submit() {
    if (editId === null) return
    const name = form.name.trim().replace(/\s+/g, ' ')
    const code = form.code.trim().toUpperCase()
    if (!name) { setError('Enter the employee’s name.'); return }
    if (form.phone.trim() && !/^\+?[\d\s-]{6,20}$/.test(form.phone.trim())) { setError('Enter a valid phone number, or leave it blank.'); return }
    if (code && employees.some((e) => e.id !== editId && sameName(e.code, code))) { setError(`Employee ID ${code} is already used.`); return }
    const row: Employee = { id: editId || newId(), name, code, designation: form.designation.trim(), phone: form.phone.trim(), active: form.active }
    const next = editId ? employees.map((e) => (e.id === editId ? row : e)) : [...employees, row]
    if (await persist(next)) setEditId(null)
  }
  async function remove() {
    if (!deleting) return
    if (await persist(employees.filter((e) => e.id !== deleting.id))) setDeleting(null)
  }

  return (
    <SectionCard
      title="Employees"
      description="Staff paid through Expenses → Emp Salary. Pick an employee there and the ID and designation fill in."
      saved={saved && editId === null && !deleting}
      action={canEdit && <button type="button" onClick={openAdd} className={solidBtnCls}><Plus size={17} /> Add employee</button>}
    >
      {employees.length === 0 ? (
        <EmptyRow>No employees yet. Add the staff you pay salaries to.</EmptyRow>
      ) : (
        <RowList>
          {employees.map((e) => {
            const used = salariesOf(e.name)
            return (
              <ListRow
                key={e.id}
                title={e.name}
                tag={!e.active && <Pill tone="grey">Inactive</Pill>}
                meta={[e.code, e.designation, e.phone, used ? `${used} salary ${used === 1 ? 'payment' : 'payments'}` : ''].filter(Boolean).join(' · ') || 'No details yet'}
                actions={canEdit && (
                  <>
                    <button type="button" onClick={() => openEdit(e)} className={rowBtnCls()} aria-label={`Edit ${e.name}`}><Pencil size={15} /> Edit</button>
                    <button type="button" onClick={() => { setError(''); setDeleting(e) }} disabled={used > 0} title={used ? 'Has salary payments: make the employee inactive instead.' : undefined}
                      className={rowBtnCls(true)} aria-label={`Delete ${e.name}`}><Trash2 size={15} /> Delete</button>
                  </>
                )}
              />
            )
          })}
        </RowList>
      )}
      {!canEdit && <ReadOnlyNote />}

      {editId !== null && (
        <Modal title={editId ? 'Edit employee' : 'Add employee'} onClose={() => { if (!saving) setEditId(null) }}>
          <div className="space-y-4">
            <label className="block">
              <span className={labelCls}>Name*</span>
              <input value={form.name} maxLength={120} autoFocus placeholder="e.g. Anil Kumar" onChange={(e) => setForm({ ...form, name: e.target.value })} className={fieldCls} />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={labelCls}>Employee ID</span>
                <input value={form.code} maxLength={20} placeholder="e.g. EMP-014" onChange={(e) => setForm({ ...form, code: e.target.value })} className={fieldCls} />
              </label>
              <label className="block">
                <span className={labelCls}>Designation</span>
                <input value={form.designation} maxLength={80} placeholder="e.g. Housekeeping" onChange={(e) => setForm({ ...form, designation: e.target.value })} className={fieldCls} />
              </label>
            </div>
            <label className="block">
              <span className={labelCls}>Phone</span>
              <input type="tel" value={form.phone} maxLength={20} placeholder="Optional" onChange={(e) => setForm({ ...form, phone: e.target.value })} className={fieldCls} />
            </label>
            <ActiveCheck checked={form.active} onChange={(v) => setForm({ ...form, active: v })} hint="Only active employees can be picked on new salary expenses." />
            {error && <ErrorNote>{error}</ErrorNote>}
          </div>
          <ModalActions onCancel={() => setEditId(null)} onSave={submit} saving={saving} label={editId ? 'Save employee' : 'Add employee'} />
        </Modal>
      )}
      {deleting && (
        <DeleteModal title="Delete employee?" name={deleting.name} message="The employee is removed from the list. Expenses already recorded keep the name."
          error={error} saving={saving} onCancel={() => setDeleting(null)} onConfirm={remove} />
      )}
    </SectionCard>
  )
}
