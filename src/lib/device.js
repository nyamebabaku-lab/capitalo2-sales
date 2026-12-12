// This install's identity for the Super Admin: a random id kept on the device (a wipe makes a new one),
// plus what kind of device it is. Sent with every server request as the `x-device-id` header.
import { IS_NATIVE, APP_ROLE } from '../config';

const KEY = 'o2stock-device-id';
export const BUILD = Number(import.meta.env.VITE_BUILD || 0);
export const VERSION = import.meta.env.VITE_VERSION || '';

export function deviceId() {
  let id = null;
  try { id = localStorage.getItem(KEY); } catch { /* blocked */ }
  if (!id) {
    id = (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
    try { localStorage.setItem(KEY, id); } catch { /* blocked */ }
  }
  return id;
}
/** Short code people can read out to the Super Admin ("my device code is 7KQ2-…"). */
export const shortCode = (id = deviceId()) => id.replace(/-/g, '').slice(0, 8).toUpperCase().replace(/(.{4})/, '$1-');

export const APP_KIND = APP_ROLE || (typeof navigator !== 'undefined' && /Electron/.test(navigator.userAgent) ? 'desktop' : 'web');

export function deviceInfo() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const android = ua.match(/Android ([\d.]+);\s*([^;)]+?)(?:\sBuild|\))/);
  const ios = ua.match(/(iPhone|iPad).*?OS (\d+[_\d]*)/);
  const win = /Windows NT/.test(ua);
  return {
    app: APP_KIND,
    platform: IS_NATIVE ? 'android' : /Electron/.test(ua) ? 'windows' : ios ? 'iphone' : android ? 'android-web' : win ? 'windows-web' : 'web',
    model: android ? android[2].trim() : ios ? ios[1] : win ? 'Windows PC' : /Mac OS/.test(ua) ? 'Mac' : 'Browser',
    os: android ? `Android ${android[1]}` : ios ? `iOS ${ios[2].replace(/_/g, '.')}` : win ? 'Windows' : '',
    browser: /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : '',
    version: VERSION || 'web', build: BUILD,
  };
}

/** Feature switches the Super Admin can turn off (per everyone / shop / person / device). */
export const FEATURES = {
  customers: 'Customers & debtors',
  loyalty: 'Loyalty points',
  marketing: 'Marketing texts to customers',
  returns: 'Returns to warehouse',
  transfers: 'Transfers & deliveries',
  deposits: 'Deposits / daily returns',
  reports: 'Sales reports',
  expenses: 'Expenses',
  dayend: 'Day-end totals',
  counts: 'Stock checks',
  opening: 'Opening stock count (first sign-in)',
};
