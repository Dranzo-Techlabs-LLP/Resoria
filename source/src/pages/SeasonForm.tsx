// ------------------------------------------------------------------
//  Configuration → Rooms → Seasonal rates → Add season / Edit season.
//  A season has a name, its dates and a rate for each room (dormitory in full and per bed,
//  Party Hall for the full day and per hour). Quick fill sets every rate at once from the
//  weekday or weekend rates plus or minus a percentage; each rate can then be changed.
// ------------------------------------------------------------------
import { useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { can, useAuth } from '../auth/AuthContext'
import { useStore } from '../data/store'
import { fmtDate, formatINR } from '../lib/format'
import { nightsOf } from '../lib/booking'
import { priceUnits, unitLabel } from '../lib/pricing'
import { PageTitle } from '../components/ui/PageTitle'
import { ErrorNote, SectionCard, newId, useSaveState, wholeNumber } from '../components/config/kit'
import { UnitName, addOne, unitGroups } from '../components/config/RoomPricingSettings'
import { fieldCls, labelCls, outlineBtnCls, solidBtnCls } from '../components/styles'
import type { Season } from '../types'

const LIST = '/configuration/rooms?tab=seasons'
const thCls = 'py-2.5 pr-4 text-left text-xs font-semibold uppercase tracking-[0.12em] text-slate-500'
const thRight = 'py-2.5 pl-4 text-right text-xs font-semibold uppercase tracking-[0.12em] text-slate-500'

export function SeasonForm() {
  const { id } = useParams()
  const { user } = useAuth()
  const { data, saveSettings } = useStore()
  const navigate = useNavigate()
  const seasons = data.settings.seasons
  const editing = id ? seasons.find((s) => s.id === id) : undefined
  const { run, saving, error, setError } = useSaveState()

  const [name, setName] = useState(editing?.name ?? '')
  const [from, setFrom] = useState(editing?.from ?? '')
  const [to, setTo] = useState(editing?.to ?? '')
  const [rates, setRates] = useState<Record<string, string>>(() =>
    Object.fromEntries(priceUnits().map((u) => [u.key, editing?.rates[u.key] ? String(editing.rates[u.key]) : ''])))
  const [base, setBase] = useState<'weekday' | 'weekend'>('weekday')
  const [pct, setPct] = useState('')
  const [fillNote, setFillNote] = useState('')

  const std = useMemo(() => new Map(data.settings.unitRates.map((r) => [r.unit, r])), [data.settings.unitRates])
  const groups = unitGroups()
  const nights = from && to && to >= from ? nightsOf({ checkIn: from, checkOut: addOne(to) }) : 0

  if (!can(user, 'edit_villas')) return <Navigate to={LIST} replace />
  if (id && !editing) {
    return (
      <>
        <PageTitle title="Season not found" back={{ to: LIST, label: 'Seasonal rates' }} />
        <p className="text-[15px] text-slate-600">This season may have been deleted.</p>
      </>
    )
  }

  const baseRate = (key: string) => {
    const r = std.get(key)
    if (!r) return 0
    return base === 'weekend' ? r.weekend || r.weekday : r.weekday
  }

  function quickFill() {
    const p = Number(pct)
    if (pct.trim() === '' || !Number.isFinite(p) || p < -90 || p > 500) { setFillNote('Enter a percentage from −90 to 500, e.g. 20 for 20% more.'); return }
    let filled = 0
    const next = { ...rates }
    for (const u of priceUnits()) {
      const b = baseRate(u.key)
      if (b > 0) { next[u.key] = String(Math.round((b * (100 + p)) / 100)); filled += 1 }
    }
    setRates(next)
    setFillNote(filled
      ? `${filled} ${filled === 1 ? 'rate' : 'rates'} filled at ${base} rate ${p >= 0 ? '+' : '−'}${Math.abs(p)}%. Rooms without a ${base} rate were left as they were.`
      : `No ${base} rates are set yet. Set them in the Weekday & weekend tab, or enter the rates below.`)
  }

  async function save() {
    const n = name.trim()
    if (!n) { setError('Give the season a name, e.g. Christmas & New Year.'); return }
    if (!from || !to) { setError('Choose the first and last night of the season.'); return }
    if (to < from) { setError('The last night can’t be before the first night.'); return }
    const out: Record<string, number> = {}
    for (const u of priceUnits()) {
      const v = rates[u.key].trim()
      if (v === '') continue
      const x = wholeNumber(v)
      if (x === null || x > 10000000) { setError(`Enter the rate of ${unitLabel(u.key)} in whole rupees.`); return }
      if (x > 0) out[u.key] = x
    }
    if (!Object.keys(out).length) { setError('Enter at least one rate, or use quick fill.'); return }
    const clash = seasons.find((s) => s.id !== editing?.id && from <= s.to && s.from <= to && Object.keys(out).some((k) => s.rates[k]))
    if (clash) { setError(`These dates overlap ${clash.name} (${fmtDate(clash.from)} – ${fmtDate(clash.to)}) for the same rooms. A night can have only one seasonal rate.`); return }
    const row: Season = { id: editing?.id ?? newId(), name: n, from, to, rates: out }
    const next = editing ? seasons.map((s) => (s.id === editing.id ? row : s)) : [...seasons, row]
    if (await run(() => saveSettings('seasons', next))) navigate(LIST)
  }

  return (
    <>
      <PageTitle title={editing ? 'Edit season' : 'Add season'} subtitle={editing ? editing.name : 'Dates and a rate for each room. Rooms left empty keep their weekday and weekend rates.'}
        back={{ to: LIST, label: 'Seasonal rates' }} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <SectionCard title="Season details">
            <div className="space-y-4">
              <label className="block">
                <span className={labelCls}>Season name*</span>
                <input value={name} maxLength={80} placeholder="e.g. Christmas & New Year" onChange={(e) => setName(e.target.value)} className={fieldCls} />
              </label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className={labelCls}>Start date (first night)*</span>
                  <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (to && to < e.target.value) setTo(e.target.value) }} className={fieldCls} />
                </label>
                <label className="block">
                  <span className={labelCls}>End date (last night)*</span>
                  <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={fieldCls} />
                </label>
              </div>
              <p className="text-sm text-slate-500">Every night from the start date to the end date is charged the season rate, weekdays and weekends alike.</p>
            </div>
          </SectionCard>

          <SectionCard title="Rate per room" description="Rate on each night of the season. The Party Hall’s per-hour rate applies to hourly bookings on these dates.">
            <div className="mb-5 rounded-xl bg-sand px-4 py-3.5">
              <div className={labelCls}>Quick fill</div>
              <div className="flex flex-wrap items-center gap-2.5 text-[15px] text-slate-700">
                <span>Every rate =</span>
                <select value={base} onChange={(e) => setBase(e.target.value as 'weekday' | 'weekend')} className={`${fieldCls} !w-auto`} aria-label="Fill from">
                  <option value="weekday">Weekday rate</option>
                  <option value="weekend">Weekend rate</option>
                </select>
                <span>+</span>
                <input inputMode="decimal" value={pct} placeholder="20" onChange={(e) => setPct(e.target.value.replace(/[^\d.-]/g, '').slice(0, 6))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); quickFill() } }}
                  className={`${fieldCls} nums !w-24 text-right`} aria-label="Percentage" />
                <span>%</span>
                <button type="button" onClick={quickFill} className={outlineBtnCls}>Fill rates</button>
              </div>
              {fillNote && <p className="mt-2 text-[13px] text-slate-600" role="status">{fillNote}</p>}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[15px] sm:min-w-[520px]">
                <thead>
                  <tr className="border-b border-[#eee8dc]">
                    <th scope="col" className={thCls}>Room</th>
                    <th scope="col" className={`${thRight} hidden sm:table-cell`}>{base === 'weekend' ? 'Weekend' : 'Weekday'} rate</th>
                    <th scope="col" className={thRight}>Season (₹)</th>
                  </tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={g.category} className="divide-y divide-[#eee8dc]">
                    <tr><th scope="rowgroup" colSpan={3} className="pt-5 pb-1.5 text-left text-xs font-semibold uppercase tracking-[0.14em] text-[#5b6b4f]">{g.category}</th></tr>
                    {g.units.map((u) => {
                      const b = baseRate(u.key)
                      return (
                        <tr key={u.key}>
                          <td className="py-2.5 pr-3 sm:pr-4">
                            <UnitName unit={u} />
                            <div className="nums text-[13px] text-slate-500 sm:hidden">{base === 'weekend' ? 'Weekend' : 'Weekday'} {b > 0 ? formatINR(b) : 'not set'}</div>
                          </td>
                          <td className="nums hidden py-2.5 pl-4 text-right text-slate-500 sm:table-cell">{b > 0 ? formatINR(b) : 'Not set'}</td>
                          <td className="py-2 pl-2 sm:pl-4">
                            <input type="number" inputMode="numeric" min={0} step={1} value={rates[u.key]} placeholder="No change"
                              aria-label={`${unitLabel(u.key)} season rate`} onChange={(e) => setRates({ ...rates, [u.key]: e.target.value })}
                              className={`${fieldCls} nums ml-auto w-[120px] text-right sm:w-full sm:max-w-[160px]`} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </SectionCard>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-8">
          <SectionCard title="Summary">
            <dl className="space-y-3 text-[15px]">
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Season</dt><dd className="min-w-0 text-right font-semibold break-words text-dark">{name.trim() || '—'}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Dates</dt><dd className="nums text-right font-semibold text-dark">{from && to ? `${fmtDate(from)} – ${fmtDate(to)}` : '—'}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Nights</dt><dd className="nums font-semibold text-dark">{nights || '—'}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Rates set</dt><dd className="nums font-semibold text-dark">{Object.values(rates).filter((v) => Number(v) > 0).length} of {priceUnits().length}</dd></div>
            </dl>
            {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
            <div className="mt-5 flex flex-col gap-2.5">
              <button type="button" onClick={save} disabled={saving} className={solidBtnCls}>{saving ? 'Saving…' : editing ? 'Save season' : 'Add season'}</button>
              <button type="button" onClick={() => navigate(LIST)} disabled={saving} className={outlineBtnCls}>Cancel</button>
            </div>
          </SectionCard>
        </aside>
      </div>
    </>
  )
}
