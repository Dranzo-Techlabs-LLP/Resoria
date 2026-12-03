// Permission catalog — order matches the Roles & Rights checklist exactly.
export const PERMISSIONS: { key: string; label: string }[] = [
  { key: 'view_payments', label: 'View payments' },
  { key: 'record_payments', label: 'Record payments / refunds' },
  { key: 'view_expenses', label: 'View expenses' },
  { key: 'edit_expenses', label: 'Add / edit expenses' },
  { key: 'view_accounting', label: 'View revenue & accounting' },
  { key: 'view_users', label: 'View users' },
  { key: 'manage_users', label: 'Add / edit users & rights' },
  { key: 'edit_invoice', label: 'Edit invoice number series' },
  { key: 'view_bookings', label: 'View bookings' },
  { key: 'edit_bookings', label: 'Create / edit bookings' },
  { key: 'cancel_bookings', label: 'Cancel bookings' },
  { key: 'view_calendar', label: 'View booking calendar' },
  { key: 'view_dashboard', label: 'View dashboard' },
  { key: 'view_reports', label: 'View & export reports' },
  { key: 'view_villas', label: 'View rooms' },
  { key: 'edit_villas', label: 'Edit room settings' },
  { key: 'view_inventory', label: 'View inventory' },
  { key: 'edit_inventory', label: 'Add stock / record usage' },
  { key: 'manage_config', label: 'Edit configuration (agents, menu, hall pricing, inventory items)' },
  { key: 'view_ratings', label: 'View guest ratings' },
  { key: 'manage_ratings', label: 'Add / reply to guest ratings, share feedback links' },
]

export const ALL_RIGHTS: string[] = PERMISSIONS.map((p) => p.key)

export const ROLE_DEFAULTS: Record<string, string[]> = {
  Administrator: [...ALL_RIGHTS],
  Manager: [
    'view_dashboard', 'view_calendar', 'view_bookings', 'edit_bookings', 'cancel_bookings',
    'view_accounting', 'view_expenses', 'edit_expenses', 'view_reports', 'view_villas',
    'view_payments', 'record_payments', 'view_users', 'view_inventory', 'edit_inventory', 'view_ratings', 'manage_ratings',
  ],
  'Front Desk': [
    'view_dashboard', 'view_calendar', 'view_bookings', 'edit_bookings',
    'view_payments', 'record_payments', 'view_villas', 'view_ratings', 'manage_ratings',
  ],
  B2B: ['view_dashboard', 'view_calendar', 'view_bookings', 'edit_bookings'],
  Owner: [
    'view_dashboard', 'view_calendar', 'view_bookings', 'view_accounting',
    'view_expenses', 'view_reports', 'view_villas', 'view_payments', 'view_inventory', 'view_ratings',
  ],
}

/** Stored expense categories (Expenses page tabs: Inventory = "Inventory Purchase", B2B = "B2B Commission"). */
export const EXPENSE_CATEGORIES = [
  'Inventory Purchase', 'B2B Commission', 'Emp Salary', 'Laundry', 'Kitchen', 'Utilities', 'Maintenance', 'Transportation',
  'Administrative', 'Marketing', 'Other',
]

// Soft-tinted pill classes per expense category.
export const CATEGORY_PILL: Record<string, string> = {
  'B2B Commission': 'bg-violet-100 text-violet-700',
  'Inventory Purchase': 'bg-emerald-100 text-emerald-800',
  'Emp Salary': 'bg-sky-100 text-sky-700',
  Maintenance: 'bg-amber-100 text-amber-800',
  Laundry: 'bg-teal-100 text-teal-700',
}

export const PAYMENT_METHODS = ['Cash', 'UPI', 'Card', 'Bank Transfer']

export const BOOKING_STATUSES = [
  'enquiry', 'hold', 'confirmed', 'checked in', 'completed', 'cancelled',
] as const

export const ROLE_NAMES = ['Administrator', 'Manager', 'Front Desk', 'B2B', 'Owner']
