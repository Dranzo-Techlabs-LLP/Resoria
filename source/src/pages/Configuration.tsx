import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { can, useAuth } from '../auth/AuthContext'
import { useStore } from '../data/store'
import { sourceType } from '../lib/booking'
import { PageTitle } from '../components/ui/PageTitle'
import { InventoryMaster } from '../components/inventory/InventoryMaster'
import { TabBar, pickTab, type TabDef } from '../components/config/TabBar'
import { AgentsSettings } from '../components/config/AgentsSettings'
import { NamedListSettings } from '../components/config/NamedListSettings'
import { MenuSettings } from '../components/config/MenuSettings'
import { HallRatesSettings } from '../components/config/HallRatesSettings'
import { SeasonsSettings, WeeklyRatesSettings } from '../components/config/RoomPricingSettings'
import { EmployeesSettings } from '../components/config/EmployeesSettings'
import { VendorsSettings } from '../components/config/VendorsSettings'
import { sameName } from '../components/config/kit'
import type { CurrentUser } from '../auth/AuthContext'
import { RoomsSettings } from './Rooms'
import { InvoiceSettingsSection } from './Invoice'

/** Configuration sections, in sidebar order (Configuration's sub-menu). */
export const CONFIG_SECTIONS = [
  { key: 'rooms', label: 'Rooms', subtitle: 'Rooms, their capacity and rates: weekday, weekend and seasonal.' },
  { key: 'sources', label: 'Sources', subtitle: 'OTA platforms and management members offered as booking sources.' },
  { key: 'restaurant', label: 'Restaurant', subtitle: 'Menu items added to in-house bookings as food expenses.' },
  { key: 'inventory', label: 'Inventory', subtitle: 'Stock items, units and minimum levels.' },
  { key: 'departments', label: 'Departments', subtitle: 'Departments that stock is issued to.' },
  { key: 'expenses', label: 'Expenses', subtitle: 'Prices used when adding expenses to an in-house booking.' },
  { key: 'employees', label: 'Employees', subtitle: 'Staff paid through Expenses → Emp Salary.' },
  { key: 'vendors', label: 'Vendor/Agency', subtitle: 'Vendors paid through Expenses and the B2B agents that send bookings.' },
  { key: 'invoice', label: 'Invoice', subtitle: 'Invoice numbering, terms and what the bills show.' },
] as const
export type ConfigSection = (typeof CONFIG_SECTIONS)[number]['key']

/** Sections a user can open: Inventory needs the inventory right (or configuration). */
export function configSectionsFor(user: CurrentUser | null) {
  return CONFIG_SECTIONS.filter((s) => {
    if (s.key === 'inventory') return can(user, 'view_inventory') || can(user, 'manage_config')
    // The staff list (names, phones) is only sent to users who can see Expenses or manage configuration
    if (s.key === 'employees') return can(user, 'view_expenses') || can(user, 'manage_config')
    return true
  })
}

/** Older links (/configuration?tab=…) → their section and tab. */
const LEGACY: Record<string, string> = {
  rooms: '/configuration/rooms', pricing: '/configuration/rooms?tab=rates', agents: '/configuration/vendors?tab=agents',
  ota: '/configuration/sources?tab=ota', referrers: '/configuration/sources?tab=referrers', menu: '/configuration/restaurant',
  hall: '/configuration/expenses', inventory: '/configuration/inventory', departments: '/configuration/departments', invoice: '/configuration/invoice',
}

/** /configuration: the first section, or the section an older ?tab= link points to. */
export function ConfigurationIndex() {
  const [params] = useSearchParams()
  return <Navigate to={LEGACY[params.get('tab') ?? ''] ?? '/configuration/rooms'} replace />
}

type RoomsTab = 'rooms' | 'rates' | 'seasons'
const ROOMS_TABS: TabDef<RoomsTab>[] = [
  { key: 'rooms', label: 'Rooms' },
  { key: 'rates', label: 'Weekday & weekend' },
  { key: 'seasons', label: 'Seasonal rates' },
]
type SourcesTab = 'ota' | 'referrers'
const SOURCES_TABS: TabDef<SourcesTab>[] = [
  { key: 'ota', label: 'OTA platforms' },
  { key: 'referrers', label: 'Management referrals' },
]
type VendorsTab = 'vendors' | 'agents'
const VENDORS_TABS: TabDef<VendorsTab>[] = [
  { key: 'vendors', label: 'Vendors' },
  { key: 'agents', label: 'B2B agents' },
]

export function Configuration() {
  const { user } = useAuth()
  const { data, saveSettings } = useStore()
  const { section } = useParams()
  const [params] = useSearchParams()
  const canConfig = can(user, 'manage_config')
  const sections = configSectionsFor(user)
  const current = sections.find((s) => s.key === section)
  if (!current) return <Navigate to="/configuration/rooms" replace />

  // Bookings that name an OTA platform / referrer (by source detail), so names in use stay put.
  const usedBy = (type: ReturnType<typeof sourceType>) => (name: string) =>
    data.bookings.filter((b) => sourceType(b) === type && sameName(b.sourceDetail ?? '', name)).length
  const tab = params.get('tab')

  return (
    <>
      <PageTitle title={current.label} subtitle={current.subtitle} />

      {current.key === 'rooms' && (() => {
        const active = pickTab(ROOMS_TABS, tab)
        return (
          <>
            <TabBar tabs={ROOMS_TABS} active={active} label="Rooms sections" />
            {active === 'rooms' && <RoomsSettings />}
            {active === 'rates' && <WeeklyRatesSettings />}
            {active === 'seasons' && <SeasonsSettings />}
          </>
        )
      })()}

      {current.key === 'sources' && (() => {
        const active = pickTab(SOURCES_TABS, tab)
        return (
          <>
            <TabBar tabs={SOURCES_TABS} active={active} label="Source lists" />
            {active === 'ota' && (
              <NamedListSettings
                key="ota"
                title="OTA platforms"
                description="Online travel platforms offered when a booking's source is OTA."
                noun="platform"
                placeholder="e.g. Booking.com"
                emptyText="No OTA platforms yet. Add the ones you sell on, e.g. Booking.com, Agoda, MakeMyTrip, Airbnb."
                items={data.settings.otaPlatforms}
                hasActive
                activeHint="Only active platforms can be picked on new bookings."
                canEdit={canConfig}
                usage={usedBy('OTA')}
                persist={(items) => saveSettings('otaPlatforms', items)}
              />
            )}
            {active === 'referrers' && (
              <NamedListSettings
                key="referrers"
                title="Management referrals"
                description="Management members who can refer bookings. They appear in Referred By when a booking's source is Management Referral."
                noun="referrer"
                placeholder="e.g. Dr. Suresh"
                emptyText="No referrers yet. Add the management members allowed to refer bookings."
                items={data.settings.referrers}
                hasActive
                activeHint="Only active members can be picked on new bookings."
                canEdit={canConfig}
                usage={usedBy('Referral')}
                persist={(items) => saveSettings('referrers', items)}
              />
            )}
          </>
        )
      })()}

      {current.key === 'restaurant' && <MenuSettings canEdit={canConfig} />}
      {current.key === 'inventory' && <InventoryMaster />}
      {current.key === 'departments' && (
        <NamedListSettings
          key="departments"
          title="Departments"
          description="Departments that stock is issued to in Inventory → Record usage. Renaming one doesn't change usage already recorded."
          noun="department"
          placeholder="e.g. Housekeeping"
          emptyText="No departments yet. Add the ones that use stock, e.g. Housekeeping, Kitchen, Front Office, Maintenance, Pool."
          items={data.settings.departments.map((name) => ({ id: name, name, active: true }))}
          hasActive={false}
          canEdit={canConfig}
          persist={(items) => saveSettings('departments', items.map((i) => i.name))}
        />
      )}
      {current.key === 'expenses' && <HallRatesSettings canEdit={canConfig} />}
      {current.key === 'employees' && <EmployeesSettings canEdit={canConfig} />}

      {current.key === 'vendors' && (() => {
        const active = pickTab(VENDORS_TABS, tab)
        return (
          <>
            <TabBar tabs={VENDORS_TABS} active={active} label="Vendor and agency lists" />
            {active === 'vendors' && <VendorsSettings />}
            {active === 'agents' && <AgentsSettings canEdit={canConfig} />}
          </>
        )
      })()}

      {current.key === 'invoice' && <InvoiceSettingsSection />}
    </>
  )
}
