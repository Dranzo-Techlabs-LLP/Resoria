// ------------------------------------------------------------------
//  Add / Edit booking → Stay details → Rooms.
//  Rooms are picked once the dates are in. A room another booking holds on those dates shows
//  "Booked" and can't be picked. A dormitory opens a pop-up (full dormitory or partial booking by
//  the guest), the Party Hall too (full day or hourly); once confirmed the chip shows the choice and
//  a click on it edits or removes it. "Book all property" picks every free room in one click.
// ------------------------------------------------------------------
import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { useStore } from '../../data/store'
import { ROOM_NAMES, roomCapacity } from '../../lib/config'
import { fmtDateShort, formatINR } from '../../lib/format'
import { choiceText, isDorm, isHall, priceLine, type RoomChoice } from '../../lib/pricing'
import { capsLabelCls, fieldCls, labelCls, outlineBtnCls, solidBtnCls } from '../styles'
import { chipCls } from '../ui/Chips'
import { Modal } from '../ui/Modal'
import type { Booking, RoomLineType } from '../../types'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function RoomPicker({
  choices, onChange, taken, checkIn, checkOut, allProperty, onAllProperty, freeRooms, locked, message,
}: {
  choices: RoomChoice[]
  onChange: (next: RoomChoice[]) => void
  /** Rooms another booking holds on a night of the stay. */
  taken: Map<string, Booking>
  checkIn: string
  checkOut: string
  allProperty: boolean
  onAllProperty: (on: boolean) => void
  freeRooms: string[]
  locked: boolean // in-house: nothing changes
  message?: string
}) {
  const datesOk = !!checkIn && !!checkOut && checkOut > checkIn
  const [open, setOpen] = useState<string | null>(null) // dormitory / hall pop-up
  const byRoom = new Map(choices.map((c) => [c.room, c]))
  const off = !datesOk || locked

  function toggle(room: string) {
    const c = byRoom.get(room)
    if (isDorm(room) || isHall(room)) { setOpen(room); return }
    onChange(c ? choices.filter((x) => x.room !== room) : [...choices, { room, type: 'room' }])
  }
  function save(next: RoomChoice | null, room: string) {
    const rest = choices.filter((x) => x.room !== room)
    onChange(next ? [...rest, next] : rest)
    setOpen(null)
  }

  return (
    <div role="group" aria-labelledby="bk-rooms-label">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span id="bk-rooms-label" className={`${capsLabelCls} !mb-0`}>Rooms*</span>
        {!locked && datesOk && (allProperty ? (
          <button type="button" onClick={() => onAllProperty(false)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-ink bg-ink px-4 text-sm font-medium text-white hover:bg-ink-hover">
            All property · <span className="underline underline-offset-2">Clear</span>
          </button>
        ) : freeRooms.length > 0 && (
          <button type="button" onClick={() => onAllProperty(true)}
            className="inline-flex h-9 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-medium text-dark hover:bg-slate-50">
            Book all property{freeRooms.length < ROOM_NAMES.length ? ` (${freeRooms.length} free)` : ''}
          </button>
        ))}
      </div>

      <div className={`flex flex-wrap gap-2.5 ${!datesOk ? 'opacity-50' : ''}`}>
        {ROOM_NAMES.map((room) => {
          const c = byRoom.get(room)
          const booked = !c && taken.has(room)
          const b = taken.get(room)
          const special = isDorm(room) || isHall(room)
          if (booked) {
            return (
              <span key={room} title={b ? `Booked by ${b.guest} (${b.ref}), ${fmtDateShort(b.checkIn)} – ${fmtDateShort(b.checkOut)}` : undefined}
                className={`${chipCls(false)} cursor-not-allowed !border-dashed !bg-canvas !text-slate-400`} aria-disabled="true">
                {room}<span className="ml-2 text-[11px] font-semibold uppercase tracking-[0.1em]">Booked</span>
              </span>
            )
          }
          return (
            <button key={room} type="button" aria-pressed={!!c} disabled={off || allProperty}
              onClick={() => toggle(room)}
              className={`${chipCls(!!c)} ${allProperty && c ? 'disabled:!opacity-100' : ''} gap-2`}
              aria-label={c && special ? `${choiceText(c)}, edit` : undefined}>
              {c ? choiceText(c) : room}
              {c && special && !allProperty && <Pencil size={14} aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      {message
        ? <p className="mt-2 text-[13px] text-red-700">{message}</p>
        : !datesOk
          ? <p className="mt-2 text-[13px] text-slate-500">Enter the check-in and check-out dates to pick rooms.</p>
          : allProperty
            ? <p className="mt-2 text-[13px] text-slate-500">Every free room is booked: the dormitories in full and the Party Hall for the full day. Clear to pick rooms one by one.</p>
            : taken.size > 0 && <p className="mt-2 text-[13px] text-slate-500">Rooms marked Booked are taken on these dates.</p>}

      {open && (
        <RoomOptionModal room={open} current={byRoom.get(open)} checkIn={checkIn} checkOut={checkOut}
          onClose={() => setOpen(null)} onSave={(c) => save(c, open)} />
      )}
    </div>
  )
}

/** Dormitory: Full dormitory / Partial booking (guests). Party Hall: Full day / Hourly (hours). */
function RoomOptionModal({ room, current, checkIn, checkOut, onClose, onSave }: {
  room: string
  current?: RoomChoice
  checkIn: string
  checkOut: string
  onClose: () => void
  onSave: (c: RoomChoice | null) => void
}) {
  const { data } = useStore()
  const dorm = isDorm(room)
  const fullType: RoomLineType = dorm ? 'dorm-full' : 'hall-day'
  const partType: RoomLineType = dorm ? 'dorm-partial' : 'hall-hourly'
  const [type, setType] = useState<RoomLineType>(current?.type ?? fullType)
  const [qty, setQty] = useState(String((dorm ? current?.guests : current?.hours) ?? ''))
  const [error, setError] = useState('')

  const cap = data.villaOverrides[room]?.maxGuests ?? roomCapacity(room).max
  const maxQty = dorm ? cap : 24
  const n = Number(qty || 0)
  const nights = priceLine(data, { room, type: fullType }, checkIn, checkOut).nights
  const full = priceLine(data, { room, type: fullType }, checkIn, checkOut)
  const part = priceLine(data, { room, type: partType, guests: n, hours: n }, checkIn, checkOut)
  const unitRate = priceLine(data, { room, type: partType, guests: 1, hours: 1 }, checkIn, checkOut)

  function confirm() {
    if (type === fullType) { onSave({ room, type }); return }
    if (!Number.isInteger(n) || n < 1 || n > maxQty) {
      setError(dorm ? `Enter the number of guests, from 1 to ${maxQty}.` : 'Enter the number of hours, from 1 to 24.')
      return
    }
    onSave(dorm ? { room, type, guests: n } : { room, type, hours: n })
  }

  const option = (t: RoomLineType, title: string, rate: string, children?: React.ReactNode) => {
    const on = type === t
    return (
      <div className={`rounded-xl border transition-colors ${on ? 'border-ink bg-[#f6f4ee]' : 'border-slate-300 bg-white'}`}>
        <button type="button" role="radio" aria-checked={on} onClick={() => { setType(t); setError('') }}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
          <span className="flex items-center gap-3">
            <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-ink' : 'border-slate-400'}`}>
              {on && <span className="h-2 w-2 rounded-full bg-ink" />}
            </span>
            <span className="font-medium text-dark">{title}</span>
          </span>
          <span className="nums text-sm text-slate-600">{rate}</span>
        </button>
        {on && children && <div className="border-t border-[#e6e1d6] px-4 pt-3 pb-4">{children}</div>}
      </div>
    )
  }

  const money = (x: number) => (x > 0 ? formatINR(x) : '—')
  const fullRate = full.unpriced ? 'No rate set' : `${money(full.rate)} ${dorm ? '/ night' : '/ day'}${full.uniform ? '' : ' (avg)'}`
  const partRate = unitRate.unpriced ? 'No rate set' : `${money(unitRate.rate)} ${dorm ? '/ bed / night' : '/ hour'}${unitRate.uniform ? '' : ' (avg)'}`

  return (
    <Modal title={room} subtitle={`${fmtDateShort(checkIn)} – ${fmtDateShort(checkOut)} · ${plural(nights, 'night', 'nights')}`} onClose={onClose}>
      <div className="space-y-3" role="radiogroup" aria-label={`How ${room} is booked`}>
        {option(fullType, dorm ? 'Full dormitory' : 'Full day', fullRate)}
        {option(partType, dorm ? 'Partial booking' : 'Hourly', partRate, (
          <>
            <label htmlFor="bk-room-qty" className={labelCls}>{dorm ? 'Number of guests*' : 'Number of hours*'}</label>
            <input id="bk-room-qty" inputMode="numeric" autoFocus className={`${fieldCls} nums`} value={qty}
              placeholder={dorm ? `1 to ${maxQty}` : '1 to 24'}
              onChange={(e) => { setQty(e.target.value.replace(/\D/g, '').slice(0, 3)); setError('') }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirm() } }} />
            <p className="nums mt-2 text-sm text-slate-600">
              {n > 0 && !unitRate.unpriced
                ? dorm
                  ? <>{plural(n, 'guest', 'guests')} × {money(unitRate.rate)} × {plural(nights, 'night', 'nights')} = <span className="font-semibold text-dark">{money(part.calc)}</span></>
                  : <>{plural(n, 'hour', 'hours')} × {money(unitRate.rate)} = <span className="font-semibold text-dark">{money(part.calc)}</span></>
                : dorm ? `Up to ${maxQty} guests.` : 'Charged on the check-in day.'}
            </p>
          </>
        ))}
        {type === fullType && !full.unpriced && (
          <p className="nums text-sm text-slate-600">
            Total for {plural(nights, dorm ? 'night' : 'day', dorm ? 'nights' : 'days')}: <span className="font-semibold text-dark">{money(full.calc)}</span>
          </p>
        )}
        {error && <p className="text-[13px] text-red-700">{error}</p>}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" onClick={confirm} className={solidBtnCls}>Confirm</button>
        <button type="button" onClick={onClose} className={outlineBtnCls}>Cancel</button>
        {current && (
          <button type="button" onClick={() => onSave(null)} className="ml-auto text-[15px] font-medium text-red-700 underline underline-offset-2 hover:text-red-800">
            Remove {room}
          </button>
        )}
      </div>
    </Modal>
  )
}
