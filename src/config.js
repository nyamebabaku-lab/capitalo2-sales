import { Capacitor } from '@capacitor/core';

export const IS_NATIVE = Capacitor.isNativePlatform();
/** Android builds are either the shop app (attendants + shop managers) or the manager app (owner + warehouse). */
export const APP_ROLE = import.meta.env.VITE_ROLE || '';
export const DEMO = import.meta.env.VITE_DEMO === '1' || !import.meta.env.VITE_SUPABASE_URL;
export const APP_NAME = 'Capital O2 Daily Sales Returns';
/** Fits in the sidebar and under the phone icon. */
export const APP_SHORT = 'Daily Sales Returns';
export const COMPANY = 'Capital O2 Natural Health Ltd';
export const PHONE_DOMAIN = 'phone.o2stock.app';
/** Local build for recording how-to videos: demo backend with the real shops and products, no demo banner. */
export const VIDEO = DEMO && import.meta.env.VITE_VIDEO === '1';
export const STORE_KEY = VIDEO ? 'o2stock-video' : DEMO ? 'o2stock-demo' : 'o2stock-live';
/** Which roles each Android app is for. */
export const APP_ROLES = { shop: ['attendant', 'manager'], manager: ['owner', 'accounts', 'warehouse'], desktop: ['owner', 'accounts', 'warehouse', 'manager', 'attendant'] };
