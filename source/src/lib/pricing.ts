// ------------------------------------------------------------------
//  Room pricing (Configuration → Room pricing).
//
//  Each night of a stay is priced per room from its category:
//    1. a seasonal rate whose dates include the night (wins over everything)
//    2. the weekend rate on a weekend night (Friday and Saturday unless changed)
//    3. the weekday rate (also used on weekend nights when no weekend rate is set)
//    4. the room's own base rate (Configuration → Rooms), kept as a fallback for
//       categories without standard pricing
//  A night with none of these has no price: the amount is then entered by hand.
// ------------------------------------------------------------------
import { effectiveRate } from '../data/store'
import { addDays } from './booking'
import { parseISO } from './format'
import { roomCategory } from './config'
import type { AppData, SeasonalRate } from '../types'

export type RateKind = 'seasonal' | 'weekend' | 'weekday' | 'base' | 'none'

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

export interface NightPrice {
  rate: number
  kind: RateKind
  season?: SeasonalRate
}

type PricingData = Pick<AppData, 'settings' | 'villaOverrides'>

/** Day of the week of a night (0 = Sunday … 6 = Saturday), read from its date. */
export function dayOfWeek(iso: string): number {
  return parseISO(iso).getDay()
}

/** The seasonal rate of a category on a night, if one covers it. */
export function seasonOn(data: PricingData, category: string, night: string): SeasonalRate | undefined {
  return data.settings.seasonalRates.find((s) => s.category === category && s.from <= night && night <= s.to)
}

/** Price of one room for the night of `night` (the date the guest sleeps there). */
export function nightPrice(data: PricingData, room: string, night: string): NightPrice {
  const category = roomCategory(room)
  if (category) {
    const season = seasonOn(data, category, night)
    if (season && season.rate > 0) return { rate: season.rate, kind: 'seasonal', season }
    const std = data.settings.standardRates.find((s) => s.category === category)
    if (std) {
      const weekend = data.settings.weekendNights.includes(dayOfWeek(night))
      if (weekend && std.weekend > 0) return { rate: std.weekend, kind: 'weekend' }
      if (std.weekday > 0) return { rate: std.weekday, kind: 'weekday' }
    }
  }
  const base = effectiveRate(room, data as AppData)
  return base > 0 ? { rate: base, kind: 'base' } : { rate: 0, kind: 'none' }
}

export interface RoomStayPrice {
  room: string
  nights: number
  amount: number // sum of its nightly prices (priced nights only)
  average: number // amount ÷ nights, whole rupees: the room's nightly rate for splitting a group booking
  unpriced: number // nights without any rate
  uniform: boolean // every night at the same rate
}

export interface StayPrice {
  /** Σ every room's nights; 0 when any night has no rate (the amount is then entered by hand). */
  total: number
  complete: boolean
  rooms: RoomStayPrice[]
  /** Rooms with at least one night that has no rate. */
  missing: string[]
  /** How many room-nights were priced each way, for the "how it was worked out" line. */
  counts: { weekday: number; weekend: number; base: number; seasons: { name: string; nights: number }[] }
}

/** Prices a stay night by night for each room. Check-out day is not a night. */
export function priceStay(data: PricingData, rooms: string[], checkIn: string, checkOut: string): StayPrice {
  const empty: StayPrice = { total: 0, complete: false, rooms: [], missing: [], counts: { weekday: 0, weekend: 0, base: 0, seasons: [] } }
  if (!checkIn || !checkOut || checkOut <= checkIn || rooms.length === 0) return empty
  const nights: string[] = []
  for (let d = checkIn; d < checkOut && nights.length < 366; d = addDays(d, 1)) nights.push(d)

  const counts = { weekday: 0, weekend: 0, base: 0, seasons: [] as { name: string; nights: number }[] }
  const perRoom = rooms.map((room) => {
    let amount = 0
    let unpriced = 0
    const rates = new Set<number>()
    for (const night of nights) {
      const p = nightPrice(data, room, night)
      if (p.kind === 'none') { unpriced += 1; continue }
      amount += p.rate
      rates.add(p.rate)
      if (p.kind === 'seasonal' && p.season) {
        const s = counts.seasons.find((x) => x.name === p.season!.name)
        if (s) s.nights += 1
        else counts.seasons.push({ name: p.season.name, nights: 1 })
      } else if (p.kind === 'weekday' || p.kind === 'weekend' || p.kind === 'base') counts[p.kind] += 1
    }
    return { room, nights: nights.length, amount, average: Math.round(amount / nights.length), unpriced, uniform: rates.size === 1 && unpriced === 0 }
  })
  const missing = perRoom.filter((r) => r.unpriced > 0).map((r) => r.room)
  const complete = missing.length === 0
  return { total: complete ? perRoom.reduce((s, r) => s + r.amount, 0) : 0, complete, rooms: perRoom, missing, counts }
}

/** "2 weekday nights · 1 weekend night · 3 nights Christmas" (room-nights for a group). */
export function describeCounts(c: StayPrice['counts'], group: boolean): string {
  const unit = (n: number) => (group ? (n === 1 ? 'room-night' : 'room-nights') : n === 1 ? 'night' : 'nights')
  const parts: string[] = []
  if (c.weekday) parts.push(`${c.weekday} weekday ${unit(c.weekday)}`)
  if (c.weekend) parts.push(`${c.weekend} weekend ${unit(c.weekend)}`)
  for (const s of c.seasons) parts.push(`${s.nights} ${unit(s.nights)} ${s.name}`)
  if (c.base) parts.push(`${c.base} ${unit(c.base)} at the room's base rate`)
  return parts.join(' · ')
}

/** Status of a season on a given day: before, during or after its dates. */
export function seasonStatus(s: Pick<SeasonalRate, 'from' | 'to'>, today: string): 'upcoming' | 'active' | 'ended' {
  if (today < s.from) return 'upcoming'
  if (today > s.to) return 'ended'
  return 'active'
}
