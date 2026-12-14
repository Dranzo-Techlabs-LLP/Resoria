import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { can, useAuth } from '../../auth/AuthContext'
import { useStore } from '../../data/store'
import { ROOM_CATEGORIES } from '../../lib/config'
import { fmtDate, formatINR, toISO } from '../../lib/format'
import { nightsOf } from '../../lib/booking'
import { WEEKDAY_NAMES, priceUnits, seasonStatus, type PriceUnit } from '../../lib/pricing'
import { fieldCls, labelCls, outlineBtnCls, solidBtnCls } from '../styles'
import type { Season, UnitRate } from '../../types'
import { DeleteModal, EmptyRow, ErrorNote, ListRow, ReadOnlyNote, RowList, SectionCard, rowBtnCls, useSaveState, wholeNumber } from './kit'

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const thCls = 'py-2.5 pr-4 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-500'
const thRight = 'py-2.5 pl-4 text-right text-xs font-semibold uppercase tracking-[0.12em] text-slate-500'

const listDays = (days: number[]) => (days.length ? days.map((d) => WEEKDAY_NAMES[d]).join(', ') : 'none (every night uses the weekday rate)')

/** Price units grouped by room category, in display order. */
export function unitGroups(): { category: string; units: PriceUnit[] }[] {
  const units = priceUnits()
  return ROOM_CATEGORIES.map((category) => ({ category, units: units.filter((u) => u.category === category) }))
}

/** "Haven", "Dorm 1 — full", "Dorm 1 — per bed": the first column of the rate tables. */
export function UnitName({ unit }: { unit: PriceUnit }) {
  return (
    <>
      <div className="font-medium text-dark">{unit.kind === 'room' ? unit.room : <span className="text-slate-500">{unit.room}</span>}</div>
      <div className="text-[13px] text-slate-500">{unit.per}</div>
    </>
  )
}

/** Configuration → Rooms → Weekday & weekend: the weekend nights and every room's weekday and weekend rate. */
export function WeeklyRatesSettings() {
  const { user } = useAuth()
  const canEdit = can(user, 'edit_villas')
  const { data, saveSettings } = useStore()
  const { run, saving, error, setError, saved } = useSaveState()
  const rates = data.settings.unitRates
  const weekend = data.settings.weekendNights
  const rateOf = (k: string): UnitRate | undefined => rates.find((r) => r.unit === k)
  const [draft, setDraft] = useState<Record<string, { weekday: string; weekend: string }> | null>(null)
  const [days, setDays] = useState<number[]>(weekend)
  const groups = unitGroups()

  function startEdit() {
    setError('')
    setDays(weekend)
    setDraft(Object.fromEntries(priceUnits().map((u) => {
      const r = rateOf(u.key)
      return [u.key, { weekday: r?.weekday ? String(r.weekday) : '', weekend: r?.weekend ? String(r.weekend) : '' }]
    })))
  }
  const setRow = (k: string, patch: Partial<{ weekday: string; weekend: string }>) => setDraft((d) => d && { ...d, [k]: { ...d[k], ...patch } })

  async function save() {
    if (!draft) return
    const out: UnitRate[] = []
    for (const u of priceUnits()) {
      const r = draft[u.key]
      const name = `${u.room} (${u.per.toLowerCase()})`
      const wd = r.weekday.trim() === '' ? 0 : wholeNumber(r.weekday)
      const we = r.weekend.trim() === '' ? 0 : wholeNumber(r.weekend)
      if (wd === null || wd > 10000000) { setError(`Enter the weekday rate of ${name} in whole rupees.`); return }
      if (we === null || we > 10000000) { setError(`Enter the weekend rate of ${name} in whole rupees.`); return }
      if (wd > 0 || we > 0) out.push({ unit: u.key, weekday: wd, weekend: we })
    }
    const sortedDays = [...days].sort((a, b) => a - b)
    const ok = await run(async () => {
      if (sortedDays.join() !== weekend.join()) await saveSettings('weekendNights', sortedDays)
      await saveSettings('unitRates', out)
    })
    if (ok) setDraft(null)
  }

  const shown = (n?: number) => (n && n > 0 ? <span className="nums font-semibold text-dark">{formatINR(n)}</span> : null)

  return (
    <SectionCard
      title="Weekday & weekend rates"
      description={<>The rate of every room, dormitory and the Party Hall on weekdays and on weekend nights. Weekend nights: <span className="font-medium text-dark">{listDays(weekend)}</span>. A season’s rate replaces these on its dates.</>}
      saved={saved && !draft}
      action={canEdit && !draft && <button type="button" onClick={startEdit} className={solidBtnCls}><Pencil size={16} /> Edit rates</button>}
    >
      {draft && (
        <fieldset className="mb-6">
          <legend className={labelCls}>Weekend nights</legend>
          <p className="mb-2 text-sm text-slate-500">Nights charged at the weekend rate, by the date the guest stays the night (Friday = the night from Friday to Saturday).</p>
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
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[15px] sm:min-w-[560px]">
          <thead>
            <tr className="border-b border-[#eee8dc]">
              <th scope="col" className={thCls}>Room</th>
              <th scope="col" className={`${thRight} pl-2 sm:pl-4`}>Weekday (₹)</th>
              <th scope="col" className={`${thRight} pl-2 sm:pl-4`}>Weekend (₹)</th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.category} className="divide-y divide-[#eee8dc]">
              <tr><th scope="rowgroup" colSpan={3} className="pt-5 pb-1.5 text-left text-xs font-semibold uppercase tracking-[0.14em] text-[#5b6b4f]">{g.category}</th></tr>
              {g.units.map((u) => {
                const r = rateOf(u.key)
                return (
                  <tr key={u.key}>
                    <td className="py-2.5 pr-2 sm:pr-4"><UnitName unit={u} /></td>
                    {draft ? (
                      <>
                        <td className="py-2 pl-2 sm:pl-4">
                          <input type="number" inputMode="numeric" min={0} step={1} value={draft[u.key].weekday} placeholder="Not set"
                            aria-label={`${u.room} ${u.per} weekday rate`} onChange={(e) => setRow(u.key, { weekday: e.target.value })} className={`${fieldCls} nums ml-auto min-w-[88px] max-w-[160px] px-2.5 text-right sm:px-3.5`} />
                        </td>
                        <td className="py-2 pl-2 sm:pl-4">
                          <input type="number" inputMode="numeric" min={0} step={1} value={draft[u.key].weekend} placeholder={draft[u.key].weekday || 'Not set'} title="Leave empty to charge the weekday rate"
                            aria-label={`${u.room} ${u.per} weekend rate`} onChange={(e) => setRow(u.key, { weekend: e.target.value })} className={`${fieldCls} nums ml-auto min-w-[88px] max-w-[160px] px-2.5 text-right sm:px-3.5`} />
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2.5 pl-2 text-right sm:pl-4">{shown(r?.weekday) ?? <span className="text-slate-500">Not set</span>}</td>
                        <td className="py-2.5 pl-2 text-right sm:pl-4">{shown(r?.weekend) ?? <span className="text-slate-500">{r?.weekday ? 'Same as weekday' : 'Not set'}</span>}</td>
                      </>
                    )}
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
      </div>

      {draft && (
        <>
          {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={save} disabled={saving} className={solidBtnCls}>{saving ? 'Saving…' : 'Save rates'}</button>
            <button type="button" onClick={() => { setError(''); setDraft(null) }} disabled={saving} className={outlineBtnCls}>Cancel</button>
          </div>
          <p className="mt-3 text-sm text-slate-500">Leave the weekend rate empty to charge the weekday rate every night. A room left without rates uses its base rate from the Rooms tab.</p>
        </>
      )}
      {!canEdit && <ReadOnlyNote>You have read-only access to room rates.</ReadOnlyNote>}
    </SectionCard>
  )
}

/** Configuration → Rooms → Seasonal rates: the seasons, each with its dates and a rate per room. */
export function SeasonsSettings() {
  const { user } = useAuth()
  const canEdit = can(user, 'edit_villas')
  const { data, saveSettings } = useStore()
  const { run, saving, error, setError, saved } = useSaveState()
  const seasons = data.settings.seasons
  const today = toISO(new Date())
  const [deleting, setDeleting] = useState<Season | null>(null)

  async function removeSeason() {
    if (!deleting) return
    if (await run(() => saveSettings('seasons', seasons.filter((s) => s.id !== deleting.id)))) setDeleting(null)
  }

  return (
    <SectionCard
      title="Seasonal rates"
      description="Rates for set dates (festivals, holidays, peak season). On a season’s dates its rate replaces the weekday and weekend rate of each room it sets."
      saved={saved && !deleting}
      action={canEdit && <Link to="/configuration/rooms/seasons/new" className={solidBtnCls}><Plus size={17} /> Add season</Link>}
    >
      {seasons.length === 0 ? (
        <EmptyRow>No seasons yet. Add one for each peak period, e.g. Christmas & New Year.</EmptyRow>
      ) : (
        <RowList>
          {seasons.map((s) => {
            const status = seasonStatus(s, today)
            const nights = nightsOf({ checkIn: s.from, checkOut: addOne(s.to) })
            const values = Object.values(s.rates).filter((v) => v > 0)
            const lo = Math.min(...values)
            const hi = Math.max(...values)
            return (
              <ListRow
                key={s.id}
                title={canEdit ? <Link to={`/configuration/rooms/seasons/${encodeURIComponent(s.id)}`} className="hover:underline">{s.name}</Link> : s.name}
                tag={<StatusPill status={status} />}
                meta={<span className="nums">{fmtDate(s.from)} – {fmtDate(s.to)} · {nights} {nights === 1 ? 'night' : 'nights'} · {values.length} {values.length === 1 ? 'rate' : 'rates'}, <span className="font-semibold text-dark">{lo === hi ? formatINR(lo) : `${formatINR(lo)} – ${formatINR(hi)}`}</span></span>}
                actions={canEdit && (
                  <>
                    <Link to={`/configuration/rooms/seasons/${encodeURIComponent(s.id)}`} className={rowBtnCls()} aria-label={`Edit ${s.name}`}><Pencil size={15} /> Edit</Link>
                    <button type="button" onClick={() => { setError(''); setDeleting(s) }} className={rowBtnCls(true)} aria-label={`Delete ${s.name}`}><Trash2 size={15} /> Delete</button>
                  </>
                )}
              />
            )
          })}
        </RowList>
      )}
      {!canEdit && <ReadOnlyNote>You have read-only access to room rates.</ReadOnlyNote>}
      {deleting && (
        <DeleteModal
          title="Delete season?"
          name={deleting.name}
          message={<>Nights from {fmtDate(deleting.from)} to {fmtDate(deleting.to)} will use the weekday and weekend rates again on new bookings. Bookings already made keep their amounts.</>}
          error={error}
          saving={saving}
          onCancel={() => setDeleting(null)}
          onConfirm={removeSeason}
        />
      )}
    </SectionCard>
  )
}

export function addOne(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return toISO(new Date(y, m - 1, d + 1))
}

export function StatusPill({ status }: { status: 'upcoming' | 'active' | 'ended' }) {
  const look = status === 'active' ? 'bg-[#e3efe6] text-[#24603e]' : status === 'upcoming' ? 'bg-sand text-dark' : 'bg-slate-100 text-slate-500'
  const text = status === 'active' ? 'Active now' : status === 'upcoming' ? 'Upcoming' : 'Ended'
  return <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-medium ${look}`}>{text}</span>
}
