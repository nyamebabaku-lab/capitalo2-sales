// Copied from src/data/tables.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Every table the app keeps on the phone. Each row has an `id` and an `updated_at`.
// Ledger-style tables (moves, sales, payments) are only ever added to or voided — never edited in place.
export const TABLES = ['settings', 'shops', 'staff', 'products', 'variants', 'batches', 'moves', 'sales', 'expenses', 'customers', 'payments', 'transfers', 'deposits', 'counts', 'messages', 'alerts'];
export const ROLES = {
  owner: { label: 'Owner / Admin', short: 'Owner' },
  accounts: { label: 'Accounts officer', short: 'Accounts' },
  warehouse: { label: 'Warehouse keeper', short: 'Warehouse' },
  manager: { label: 'Shop manager', short: 'Manager' },
  attendant: { label: 'Sales attendant', short: 'Attendant' },
};
/** Owner and accounts see every shop. */
export const isHQ = (me) => me?.role === 'owner' || me?.role === 'accounts';
export const EXPENSE_CATEGORIES = ['Transport', 'Electricity', 'Water', 'Rent', 'Cleaning', 'Food', 'Airtime / data', 'Repairs', 'Other'];
export const emptyDb = () => Object.fromEntries(TABLES.map((t) => [t, []]));
