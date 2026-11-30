import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { can, useAuth } from '../../auth/AuthContext'
import { useStore } from '../../data/store'
import { ROOM_CATEGORIES, roomsByCategory } from '../../lib/config'
import { fmtDate, formatINR, toISO } from '../../lib/format'
import { nightsOf } from '../../lib/booking'
import { WEEKDAY_NAMES, seasonStatus } from '../../lib/pricing'
import { fieldCls, labelCls, outlineBtnCls, solidBtnCls } from '../styles'
import { Modal } from '../ui/Modal'
import type { SeasonalRate, StandardRate } from '../../types'
import { DeleteModal, EmptyRow, ErrorNote, ListRow, ModalActions, ReadOnlyNote, RowList, SectionCard, newId, rowBtnCls, useSaveState, wholeNumber } from './kit'

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const thCls = 'py-2.5 pr-4 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-500'
const thRight = 'py-2.5 pl-4 text-right text-xs font-semibold uppercase tracking-[0.12em] text-slate-500'

const roomsOf = (category: string) => roomsByCategory().find((g) => g.category === category)?.rooms.map((r) => r.name) ?? []
const listDays = (days: number[]) => (days.length ? days.map((d) => WEEKDAY_NAMES[d]).join(', ') : 'none (every night uses the weekday rate)')

/** Configuration → Room pricing: standard (weekday / weekend) and seasonal nightly rates per room category. */
export function RoomPricingSettings() {
  const { user } = useAuth()
  const canEdit = can(user, 'edit_villas')
  return (
    <div className="space-y-6">
      <p className="text-[15px] text-slate-600">
        Nightly prices for each room category. A new booking works out its amount night by night: a seasonal rate when the night falls in a
        season, otherwise the weekend or weekday rate. Staff can still change the amount on the booking.
      </p>
      <StandardPricing canEdit={canEdit} />
      <SeasonalPricing canEdit={canEdit} />
    </div>
  )
}

// ---------------- Standard pricing ----------------

interface DraftStd { category: string; weekday: string; weekend: string }

function StandardPricing({ canEdit }: { canEdit: boolean }) {
  const { data, saveSettings } = useStore()
  const { run, saving, error, setError, saved } = useSaveState()
  const rates = data.settings.standardRates
  const weekend = data.settings.weekendNights
  const rateOf = (c: string): StandardRate | undefined => rates.find((r) => r.category === c)
  const [draft, setDraft] = useState<DraftStd[] | null>(null)
  const [days, setDays] = useState<number[]>(weekend)

  function startEdit() {
    setError('')
    setDays(weekend)
    setDraft(ROOM_CATEGORIES.map((c) => {
      const r = rateOf(c)
      return { category: c, weekday: r?.weekday ? String(r.weekday) : '', weekend: r?.weekend ? String(r.weekend) : '' }
    }))
  }
  const setRow = (c: string, patch: Partial<DraftStd>) => setDraft((d) => d && d.map((r) => (r.category === c ? { ...r, ...patch } : r)))

  async function save() {
    if (!draft) return
    const out: StandardRate[] = []
    for (const r of draft) {
      const wd = r.weekday.trim() === '' ? 0 : wholeNumber(r.weekday)
      const we = r.weekend.trim() === '' ? 0 : wholeNumber(r.weekend)
      if (wd === null || wd > 10000000) { setError(`Enter the ${r.category} weekday rate in whole rupees.`); return }
      if (we === null || we > 10000000) { setError(`Enter the ${r.category} weekend rate in whole rupees.`); return }
      if (wd > 0 || we > 0) out.push({ category: r.category, weekday: wd, weekend: we })
    }
    const sortedDays = [...days].sort((a, b) => a - b)
    const ok = await run(async () => {
      await saveSettings('standardRates', out)
      if (sortedDays.join() !== weekend.join()) await saveSettings('weekendNights', sortedDays)
    })
    if (ok) setDraft(null)
  }

  const shown = (n?: number) => (n && n > 0 ? <span className="nums font-semibold text-dark">{formatINR(n)}</span> : null)

  return (
    <SectionCard
      title="Standard pricing"
      description={<>Weekday and weekend rate per night for each room category, used whenever no season applies. Weekend nights: <span className="font-medium text-dark">{listDays(weekend)}</span>.</>}
      saved={saved && !draft}
      action={canEdit && !draft && <button type="button" onClick={startEdit} className={solidBtnCls}><Pencil size={16} /> Edit standard pricing</button>}
    >
      {!draft ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-[15px]">
            <thead>
              <tr className="border-b border-[#eee8dc]">
                <th scope="col" className={thCls}>Room category</th>
                <th scope="col" className={thRight}>Weekday / night</th>
                <th scope="col" className={thRight}>Weekend / night</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee8dc]">
              {ROOM_CATEGORIES.map((c) => {
                const r = rateOf(c)
                return (
                  <tr key={c}>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-dark">{c}</div>
                      <div className="text-sm text-slate-500">{roomsOf(c).join(', ')}</div>
                    </td>
                    <td className="py-3 pl-4 text-right">{shown(r?.weekday) ?? <span className="text-slate-500">Not set</span>}</td>
                    <td className="py-3 pl-4 text-right">
                      {shown(r?.weekend) ?? <span className="text-slate-500">{r?.weekday ? 'Same as weekday' : 'Not set'}</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {rates.length === 0 && (
            <p className="mt-3 text-sm text-slate-500">No standard pricing yet. Until it is set, bookings use each room's base rate from Configuration → Rooms.</p>
          )}
        </div>
      ) : (
        <div>
          <div className="space-y-3">
            <div className="hidden grid-cols-[minmax(0,1.4fr)_1fr_1fr] gap-3 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 sm:grid">
              <span>Room category</span><span>Weekday (₹ / night)</span><span>Weekend (₹ / night)</span>
            </div>
            {draft.map((r) => (
              <div key={r.category} className="grid grid-cols-2 items-center gap-3 sm:grid-cols-[minmax(0,1.4fr)_1fr_1fr]">
                <div className="col-span-2 sm:col-span-1">
                  <div className="font-medium text-dark">{r.category}</div>
                  <div className="text-sm text-slate-500">{roomsOf(r.category).join(', ')}</div>
                </div>
                <label className="block">
                  <span className="mb-1 block text-xs text-slate-500 sm:sr-only">Weekday</span>
                  <input type="number" inputMode="numeric" min={0} step={1} value={r.weekday} placeholder="Not set" aria-label={`${r.category} weekday rate`}
                    onChange={(e) => setRow(r.category, { weekday: e.target.value })} className={fieldCls} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-slate-500 sm:sr-only">Weekend</span>
                  <input type="number" inputMode="numeric" min={0} step={1} value={r.weekend} placeholder="Same as weekday" aria-label={`${r.category} weekend rate`}
                    onChange={(e) => setRow(r.category, { weekend: e.target.value })} className={fieldCls} />
                </label>
              </div>
            ))}
          </div>

          <fieldset className="mt-6">
            <legend className={labelCls}>Weekend nights</legend>
            <p className="mb-2 text-sm text-slate-500">The nights charged at the weekend rate, by the date the guest stays the night (Friday = the night from Friday to Saturday).</p>
            <div className="flex flex-wrap gap-2">
              {SHORT_DAYS.map((d, i) => {
                const on = days.includes(i)
                return (
                  <button key={d} type="button" aria-pressed={on} aria-label={WEEKDAY_NAMES[i]}
                    onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i])}
                    className={`h-10 min-w-12 rounded-xl border px-3 text-sm font-medium transition-colors ${on ? 'border-dark bg-dark text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                    {d}
                  </button>
                )
              })}
            </div>
          </fieldset>

          {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={save} disabled={saving} className={solidBtnCls}>{saving ? 'Saving…' : 'Save standard pricing'}</button>
            <button type="button" onClick={() => { setError(''); setDraft(null) }} disabled={saving} className={outlineBtnCls}>Cancel</button>
          </div>
          <p className="mt-3 text-sm text-slate-500">Leave the weekend rate empty to charge the weekday rate every night. Leave both empty for a category to use each room's base rate.</p>
        </div>
      )}
      {!canEdit && <ReadOnlyNote>You have read-only access to room pricing.</ReadOnlyNote>}
    </SectionCard>
  )
}

// ---------------- Seasonal pricing ----------------

interface DraftSeason { id: string; category: string; name: string; from: string; to: string; rate: string }

function SeasonalPricing({ canEdit }: { canEdit: boolean }) {
  const { data, saveSettings } = useStore()
  const { run, saving, error, setError, saved } = useSaveState()
  const seasons = data.settings.seasonalRates
  const today = toISO(new Date())
  const [editing, setEditing] = useState<DraftSeason | null>(null)
  const [deleting, setDeleting] = useState<SeasonalRate | null>(null)

  function openNew() {
    setError('')
    setEditing({ id: '', category: '', name: '', from: '', to: '', rate: '' })
  }
  function openEdit(s: SeasonalRate) {
    setError('')
    setEditing({ id: s.id, category: s.category, name: s.name, from: s.from, to: s.to, rate: String(s.rate) })
  }

  async function saveSeason() {
    if (!editing) return
    const e = editing
    const name = e.name.trim()
    const rate = wholeNumber(e.rate)
    if (!e.category) { setError('Choose the room category.'); return }
    if (!name) { setError('Give the season a name, e.g. Christmas & New Year.'); return }
    if (!e.from || !e.to) { setError('Choose the first and last night of the season.'); return }
    if (e.to < e.from) { setError('The last night can’t be before the first night.'); return }
    if (rate === null || rate < 1 || rate > 10000000) { setError('Enter the rate per night in whole rupees (more than ₹0).'); return }
    const clash = seasons.find((s) => s.id !== e.id && s.category === e.category && e.from <= s.to && s.from <= e.to)
    if (clash) { setError(`These dates overlap ${clash.name} (${fmtDate(clash.from)} – ${fmtDate(clash.to)}) for ${e.category}. A night can have only one seasonal rate.`); return }
    const row: SeasonalRate = { id: e.id || newId(), category: e.category, name, from: e.from, to: e.to, rate }
    const next = e.id ? seasons.map((s) => (s.id === e.id ? row : s)) : [...seasons, row]
    if (await run(() => saveSettings('seasonalRates', next))) setEditing(null)
  }

  async function removeSeason() {
    if (!deleting) return
    if (await run(() => saveSettings('seasonalRates', seasons.filter((s) => s.id !== deleting.id)))) setDeleting(null)
  }

  const groups = ROOM_CATEGORIES.map((c) => ({ category: c, items: seasons.filter((s) => s.category === c) })).filter((g) => g.items.length > 0)

  return (
    <SectionCard
      title="Seasonal pricing"
      description="Rates for set dates (festivals, holidays, peak season) per room category. During a season its rate replaces the weekday and weekend rates."
      saved={saved && !editing && !deleting}
      action={canEdit && <button type="button" onClick={openNew} className={solidBtnCls}><Plus size={17} /> Add season</button>}
    >
      {groups.length === 0 ? (
        <EmptyRow>No seasonal rates yet. Add one for each peak period, e.g. Christmas & New Year for Premium rooms.</EmptyRow>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.category} aria-label={`${g.category} seasons`}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{g.category}</h3>
              <RowList>
                {g.items.map((s) => {
                  const status = seasonStatus(s, today)
                  const nights = nightsOf({ checkIn: s.from, checkOut: addOne(s.to) })
                  return (
                    <ListRow
                      key={s.id}
                      title={s.name}
                      tag={<StatusPill status={status} />}
                      meta={<span className="nums">{fmtDate(s.from)} – {fmtDate(s.to)} · {nights} {nights === 1 ? 'night' : 'nights'} · <span className="font-semibold text-dark">{formatINR(s.rate)}</span> / night</span>}
                      actions={canEdit && (
                        <>
                          <button type="button" onClick={() => openEdit(s)} className={rowBtnCls()} aria-label={`Edit ${s.name}`}><Pencil size={15} /> Edit</button>
                          <button type="button" onClick={() => { setError(''); setDeleting(s) }} className={rowBtnCls(true)} aria-label={`Delete ${s.name}`}><Trash2 size={15} /> Delete</button>
                        </>
                      )}
                    />
                  )
                })}
              </RowList>
            </section>
          ))}
        </div>
      )}
      {!canEdit && <ReadOnlyNote>You have read-only access to room pricing.</ReadOnlyNote>}

      {editing && (
        <Modal title={editing.id ? 'Edit season' : 'Add season'} subtitle={editing.id ? editing.name : 'Seasonal rate for one room category'} onClose={() => { if (!saving) setEditing(null) }}>
          <div className="space-y-4">
            <label className="block">
              <span className={labelCls}>Room category*</span>
              <select value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} className={fieldCls}>
                <option value="">Choose a category</option>
                {ROOM_CATEGORIES.map((c) => <option key={c} value={c}>{c} ({roomsOf(c).join(', ')})</option>)}
              </select>
            </label>
            <label className="block">
              <span className={labelCls}>Season name*</span>
              <input value={editing.name} maxLength={80} placeholder="e.g. Christmas & New Year" onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={fieldCls} />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={labelCls}>Start date (first night)*</span>
                <input type="date" value={editing.from} onChange={(e) => setEditing({ ...editing, from: e.target.value, to: editing.to && editing.to < e.target.value ? e.target.value : editing.to })} className={fieldCls} />
              </label>
              <label className="block">
                <span className={labelCls}>End date (last night)*</span>
                <input type="date" value={editing.to} min={editing.from || undefined} onChange={(e) => setEditing({ ...editing, to: e.target.value })} className={fieldCls} />
              </label>
            </div>
            <label className="block">
              <span className={labelCls}>Rate per night (₹)*</span>
              <input type="number" inputMode="numeric" min={1} step={1} value={editing.rate} placeholder="0" onChange={(e) => setEditing({ ...editing, rate: e.target.value })} className={fieldCls} />
            </label>
            <p className="text-sm text-slate-500">
              Every night from the start date to the end date is charged this rate, weekdays and weekends alike. A guest checking out the morning after the end date stays only season nights.
            </p>
            {error && <ErrorNote>{error}</ErrorNote>}
          </div>
          <ModalActions onCancel={() => setEditing(null)} onSave={saveSeason} saving={saving} label={editing.id ? 'Save season' : 'Add season'} />
        </Modal>
      )}
      {deleting && (
        <DeleteModal
          title="Delete season?"
          name={`${deleting.name} · ${deleting.category}`}
          message={<>Nights from {fmtDate(deleting.from)} to {fmtDate(deleting.to)} will use the standard rates again on new bookings. Bookings already made keep their amounts.</>}
          error={error}
          saving={saving}
          onCancel={() => setDeleting(null)}
          onConfirm={removeSeason}
        />
      )}
    </SectionCard>
  )
}

function addOne(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return toISO(new Date(y, m - 1, d + 1))
}

function StatusPill({ status }: { status: 'upcoming' | 'active' | 'ended' }) {
  const look = status === 'active' ? 'bg-[#e3efe6] text-[#24603e]' : status === 'upcoming' ? 'bg-sand text-dark' : 'bg-slate-100 text-slate-500'
  const text = status === 'active' ? 'Active now' : status === 'upcoming' ? 'Upcoming' : 'Ended'
  return <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-medium ${look}`}>{text}</span>
}
