import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus } from 'lucide-react'
import { can, useAuth } from '../../auth/AuthContext'
import { useStore } from '../../data/store'
import { VendorModal } from '../expenses/ExpenseUi'
import { solidBtnCls } from '../styles'
import type { Vendor } from '../../types'
import { EmptyRow, ListRow, ReadOnlyNote, RowList, SectionCard, rowBtnCls } from './kit'

/** Configuration → Vendor/Agency → Vendors: suppliers and service providers paid through Expenses. */
export function VendorsSettings() {
  const { user } = useAuth()
  const { data } = useStore()
  const canView = can(user, 'view_expenses')
  const canEdit = can(user, 'edit_expenses')
  const [editing, setEditing] = useState<Vendor | 'new' | null>(null)
  const vendors = [...data.vendors].sort((a, b) => a.name.localeCompare(b.name))

  if (!canView) {
    return (
      <SectionCard title="Vendors">
        <EmptyRow>Vendors are shown to users who can view Expenses.</EmptyRow>
      </SectionCard>
    )
  }
  return (
    <SectionCard
      title="Vendors"
      description="Suppliers and service providers paid through Expenses. Open one to see what was bought and paid."
      action={canEdit && <button type="button" onClick={() => setEditing('new')} className={solidBtnCls}><Plus size={17} /> Add vendor</button>}
    >
      {vendors.length === 0 ? (
        <EmptyRow>No vendors yet. They are added here or while entering an expense.</EmptyRow>
      ) : (
        <RowList>
          {vendors.map((v) => (
            <ListRow
              key={v.id}
              title={<Link to={`/expenses/vendors/${encodeURIComponent(v.name)}`} className="hover:underline">{v.name}</Link>}
              meta={[v.id, v.contactPerson, v.phone, v.email].filter(Boolean).join(' · ')}
              actions={canEdit && <button type="button" onClick={() => setEditing(v)} className={rowBtnCls()} aria-label={`Edit ${v.name}`}><Pencil size={15} /> Edit</button>}
            />
          ))}
        </RowList>
      )}
      {!canEdit && <ReadOnlyNote>You have read-only access to vendors.</ReadOnlyNote>}
      {editing && <VendorModal vendor={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </SectionCard>
  )
}
