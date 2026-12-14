// ------------------------------------------------------------------
//  Room pricing (Configuration → Rooms → Weekday & weekend, Seasonal rates).
//
//  Every room has its own rates. A dormitory has two: the full dormitory and per bed; the Party Hall
//  has two: the full day and per hour. Each of these "units" has a weekday, a weekend and (during a
//  season) a seasonal rate. Each night of a stay is priced on its own:
//    1. the rate of a season whose dates include the night
//    2. the weekend rate on a weekend night (Friday and Saturday unless changed)
//    3. the weekday rate (also used on weekend nights when no weekend rate is set)
//    4. the room's base rate (Configuration → Rooms), a fallback for a room's own rate only
//  A night with none of these has no price: the amount is then entered by hand.
// ------------------------------------------------------------------
import { effectiveRate } from '../data/store'
import { addDays } from './booking'
import { parseISO } from './format'
import { ROOMS, roomCategory } from './config'
import type { AppData, RoomLine, RoomLineType, Season } from '../types'

export type RateKind = 'season' | 'weekend' | 'weekday' | 'base' | 'none'
export type UnitKind = 'room' | 'bed' | 'hour'

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

type PricingData = Pick<AppData, 'settings' | 'villaOverrides'>

export const isDorm = (room: string) => roomCategory(room) === 'Dormitory'
export const isHall = (room: string) => roomCategory(room) === 'Party Hall'

/** "Haven", "Dorm 1#bed", "Party Hall#hour". */
export const unitKey = (room: string, kind: UnitKind = 'room') => (kind === 'room' ? room : `${room}#${kind}`)
export function unitParts(key: string): { room: string; kind: UnitKind } {
  const [room, kind] = key.split('#')
  return { room, kind: kind === 'bed' || kind === 'hour' ? kind : 'room' }
}

export interface PriceUnit {
  key: string
  room: string
  kind: UnitKind
  category: string
  /** What the rate is for: "Per night", "Full dormitory · per night", "Per bed · per night", "Full day", "Per hour". */
  per: string
}

/** Every rate set in Configuration → Rooms, in room order. */
export function priceUnits(): PriceUnit[] {
  const out: PriceUnit[] = []
  for (const r of ROOMS) {
    if (r.category === 'Dormitory') {
      out.push({ key: unitKey(r.name), room: r.name, kind: 'room', category: r.category, per: 'Full dormitory · per night' })
      out.push({ key: unitKey(r.name, 'bed'), room: r.name, kind: 'bed', category: r.category, per: 'Per bed · per night' })
    } else if (r.category === 'Party Hall') {
      out.push({ key: unitKey(r.name), room: r.name, kind: 'room', category: r.category, per: 'Full day' })
      out.push({ key: unitKey(r.name, 'hour'), room: r.name, kind: 'hour', category: r.category, per: 'Per hour' })
    } else {
      out.push({ key: unitKey(r.name), room: r.name, kind: 'room', category: r.category, per: 'Per night' })
    }
  }
  return out
}

/** "Dorm 1 · per bed", "Party Hall · per hour", "Haven". */
export function unitLabel(key: string): string {
  const { room, kind } = unitParts(key)
  return kind === 'bed' ? `${room} · per bed` : kind === 'hour' ? `${room} · per hour` : room
}

/** Day of the week of a night (0 = Sunday … 6 = Saturday), read from its date. */
export function dayOfWeek(iso: string): number {
  return parseISO(iso).getDay()
}
export const isWeekend = (data: PricingData, iso: string) => data.settings.weekendNights.includes(dayOfWeek(iso))

export interface DayRate {
  rate: number
  kind: RateKind
  season?: Season
}

/** The season that sets a rate for this unit on this date, if any. */
export function seasonFor(data: PricingData, unit: string, date: string): Season | undefined {
  return data.settings.seasons.find((s) => s.from <= date && date <= s.to && (s.rates[unit] ?? 0) > 0)
}

/** Rate of one unit on one night (or day): season → weekend → weekday → base rate. */
export function rateOn(data: PricingData, unit: string, date: string): DayRate {
  const season = seasonFor(data, unit, date)
  if (season) return { rate: season.rates[unit], kind: 'season', season }
  const std = data.settings.unitRates.find((u) => u.unit === unit)
  if (std) {
    if (isWeekend(data, date) && std.weekend > 0) return { rate: std.weekend, kind: 'weekend' }
    if (std.weekday > 0) return { rate: std.weekday, kind: 'weekday' }
  }
  const { room, kind } = unitParts(unit)
  if (kind === 'room') {
    const base = effectiveRate(room, data as AppData)
    if (base > 0) return { rate: base, kind: 'base' }
  }
  return { rate: 0, kind: 'none' }
}

// ---- What is picked for each room on a booking ----

export interface RoomChoice {
  room: string
  type: RoomLineType
  guests?: number // dorm-partial
  hours?: number // hall-hourly
}

/** How a room is booked when it is just picked: a dormitory in full, the hall for the full day. */
export function defaultType(room: string): RoomLineType {
  return isDorm(room) ? 'dorm-full' : isHall(room) ? 'hall-day' : 'room'
}

export interface LinePrice extends RoomChoice {
  unit: string
  nights: number
  /** Unit rate: ₹ per night (per bed per night, per hour); the average when the nights differ. */
  rate: number
  uniform: boolean // one rate for every night
  calc: number // rate(s) × quantity: 0 when a night has no rate
  unpriced: number // nights (or the hall's hours day) without any rate
}

function stayNights(checkIn: string, checkOut: string): string[] {
  const nights: string[] = []
  if (!checkIn || !checkOut || checkOut <= checkIn) return nights
  for (let d = checkIn; d < checkOut && nights.length < 366; d = addDays(d, 1)) nights.push(d)
  return nights
}

/** Prices one room of a booking, night by night. The hall by the hour is priced on the check-in day. */
export function priceLine(data: PricingData, c: RoomChoice, checkIn: string, checkOut: string): LinePrice {
  const nights = stayNights(checkIn, checkOut)
  if (c.type === 'hall-hourly') {
    const unit = unitKey(c.room, 'hour')
    const d = nights.length ? rateOn(data, unit, checkIn) : { rate: 0, kind: 'none' as const }
    const hours = c.hours ?? 0
    return { ...c, unit, nights: nights.length, rate: d.rate, uniform: true, calc: d.rate * hours, unpriced: d.kind === 'none' ? 1 : 0 }
  }
  const unit = unitKey(c.room, c.type === 'dorm-partial' ? 'bed' : 'room')
  let sum = 0
  let unpriced = 0
  const rates = new Set<number>()
  for (const n of nights) {
    const d = rateOn(data, unit, n)
    if (d.kind === 'none') { unpriced += 1; continue }
    sum += d.rate
    rates.add(d.rate)
  }
  const mult = c.type === 'dorm-partial' ? c.guests ?? 0 : 1
  return {
    ...c, unit, nights: nights.length,
    rate: nights.length ? Math.round(sum / nights.length) : 0,
    uniform: rates.size <= 1 && unpriced === 0,
    calc: unpriced ? 0 : sum * mult,
    unpriced,
  }
}

export interface StayPricing {
  lines: LinePrice[]
  /** Σ every line; 0 when any line has a night without a rate (the amount is then entered by hand). */
  total: number
  complete: boolean
  missing: string[] // rooms with a night (or the hall's day) without a rate
}

export function priceChoices(data: PricingData, choices: RoomChoice[], checkIn: string, checkOut: string): StayPricing {
  const lines = choices.map((c) => priceLine(data, c, checkIn, checkOut))
  const missing = lines.filter((l) => l.unpriced > 0).map((l) => l.room)
  const complete = lines.length > 0 && missing.length === 0
  return { lines, total: complete ? lines.reduce((s, l) => s + l.calc, 0) : 0, complete, missing }
}

/** Each night of the stay with the rate that applies: a season's name, Weekend or Weekday. */
export function nightKinds(data: PricingData, checkIn: string, checkOut: string): { date: string; label: string; kind: 'season' | 'weekend' | 'weekday' }[] {
  return stayNights(checkIn, checkOut).map((date) => {
    const season = data.settings.seasons.find((s) => s.from <= date && date <= s.to)
    if (season) return { date, label: season.name, kind: 'season' as const }
    return isWeekend(data, date) ? { date, label: 'Weekend', kind: 'weekend' as const } : { date, label: 'Weekday', kind: 'weekday' as const }
  })
}

/**
 * Splits a total over lines in proportion to their calculated amounts (equal shares when nothing was
 * calculated): when staff change the total, every room's amount changes by the same percentage.
 * Whole rupees; the last line takes the rounding so the amounts add up to the total.
 */
export function scaleAmounts(calcs: number[], total: number): number[] {
  if (!calcs.length) return []
  const sum = calcs.reduce((s, c) => s + c, 0)
  const weights = sum > 0 ? calcs : calcs.map(() => 1)
  const wsum = weights.reduce((s, w) => s + w, 0)
  let given = 0
  return weights.map((w, i) => {
    const a = i === weights.length - 1 ? total - given : Math.round((total * w) / wsum)
    given += a
    return a
  })
}

// ---- Wording ----

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function lineTypeLabel(type: RoomLineType): string {
  switch (type) {
    case 'dorm-full': return 'Full dormitory'
    case 'dorm-partial': return 'Partial booking'
    case 'hall-day': return 'Full day'
    case 'hall-hourly': return 'Hourly'
    default: return 'Room'
  }
}

/** "2 nights", "12 guests × 2 nights", "2 days", "4 hours". */
export function lineQtyText(l: Pick<RoomLine, 'type' | 'nights' | 'guests' | 'hours'>): string {
  if (l.type === 'hall-hourly') return plural(l.hours ?? 0, 'hour', 'hours')
  if (l.type === 'hall-day') return plural(l.nights, 'day', 'days')
  if (l.type === 'dorm-partial') return `${plural(l.guests ?? 0, 'guest', 'guests')} × ${plural(l.nights, 'night', 'nights')}`
  return plural(l.nights, 'night', 'nights')
}

/** Unit of a line's rate: "/ night", "/ bed / night", "/ day", "/ hour". */
export function lineRateUnit(type: RoomLineType): string {
  return type === 'hall-hourly' ? '/ hour' : type === 'hall-day' ? '/ day' : type === 'dorm-partial' ? '/ bed / night' : '/ night'
}

/** Chip text once a dormitory / the hall is set: "Dorm 1 · Full", "Dorm 1 · 12 guests", "Party Hall · 4 hrs". */
export function choiceText(c: RoomChoice): string {
  switch (c.type) {
    case 'dorm-full': return `${c.room} · Full`
    case 'dorm-partial': return `${c.room} · ${plural(c.guests ?? 0, 'guest', 'guests')}`
    case 'hall-day': return `${c.room} · Full day`
    case 'hall-hourly': return `${c.room} · ${c.hours ?? 0} ${c.hours === 1 ? 'hr' : 'hrs'}`
    default: return c.room
  }
}

/** Status of a season on a given day: before, during or after its dates. */
export function seasonStatus(s: Pick<Season, 'from' | 'to'>, today: string): 'upcoming' | 'active' | 'ended' {
  if (today < s.from) return 'upcoming'
  if (today > s.to) return 'ended'
  return 'active'
}
