import { useEffect, useMemo } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Home as HomeIcon, ShoppingCart, Receipt, Boxes, Package, Menu, Users, Truck, Landmark, BarChart3, ClipboardCheck, Contact } from 'lucide-react';
import { useStore, sync, useMe, savePrefs, signOut } from './data/store';
import { IS_NATIVE, APP_ROLE, APP_ROLES, DEMO, VIDEO, APP_SHORT } from './config';
import Layout from './components/Layout';
import { AppLock } from './components/AppLock';
import { Toasts } from './components/ui';
import { FullLogo, BrandBackdrop } from './components/Logo';
import Auth, { NoProfile, WrongApp, ChoosePin, DeviceGate, MustUpdate } from './screens/Auth';
import Home from './screens/Home';
import Sell from './screens/Sell';
import Sales from './screens/Sales';
import DayEnd from './screens/DayEnd';
import Expenses from './screens/Expenses';
import Stock from './screens/Stock';
import Products from './screens/Products';
import Team from './screens/Team';
import More from './screens/More';
import Transfers from './screens/Transfers';
import Deposits from './screens/Deposits';
import Reports from './screens/Reports';
import Counts from './screens/Counts';
import Customers from './screens/Customers';
import Alerts from './screens/Alerts';
import Opening from './screens/Opening';
import { needsOpening } from './lib/opening';
import { countTodo, countNotices } from './lib/counts';
import { depositTodo, depositNotices, todoCount } from './lib/depositTodo';
import { today } from './lib/dates';
import { money } from './lib/format';
import { isHQ } from './data/tables';
import { transferTodo, transferNotices } from './lib/transfers';
import { notify, askNotify, notifyState } from './lib/notify';
import { useMaps } from './lib/useData';

function Splash() {
  return <div className="flex min-h-screen items-center justify-center bg-brand-950 px-8"><BrandBackdrop strong /><div className="relative"><FullLogo className="h-24 max-w-full animate-pulse" /></div></div>;
}

/** Keeps data fresh: on start, when the internet comes back, when the app reopens, and every minute. */
function useSyncLoop(active) {
  useEffect(() => {
    if (!active) return undefined;
    sync();
    const on = () => { useStore.setState({ online: true }); sync(); };
    const off = () => useStore.setState({ online: false });
    const vis = () => document.visibilityState === 'visible' && sync();
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    document.addEventListener('visibilitychange', vis);
    const t = setInterval(() => document.visibilityState === 'visible' && sync(), 60000);
    let sub;
    if (IS_NATIVE) sub = import('@capacitor/app').then(({ App: A }) => A.addListener('appStateChange', (s) => s.isActive && sync()));
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      document.removeEventListener('visibilitychange', vis);
      clearInterval(t);
      sub?.then?.((h) => h?.remove?.());
    };
  }, [active]);
}

/** Announces new deliveries, requests, differences and deposit checks/queries once each (phone notification + toast). */
function useNotices(me, maps, depTodo) {
  const transfers = useStore((s) => s.db.transfers);
  const lastSync = useStore((s) => s.lastSync);
  const counts = useStore((s) => s.db.counts);
  useEffect(() => {
    if (!me || !lastSync) return;
    const seen = new Set(useStore.getState().prefs.notified || []);
    const name = (id) => maps.shops[id]?.name || 'a shop';
    const all = [...transferNotices(transfers, me, name, (id) => maps.shops[id]?.kind === 'warehouse'), ...depositNotices(depTodo, name, (n) => money(n)), ...countNotices(counts, me, name)];
    const fresh = all.filter((n) => !seen.has(n.key));
    if (!fresh.length) return;
    // Many at once (e.g. first sign-in): one summary instead of a pile of alerts.
    if (fresh.length > 3) notify(`${fresh.length} things need your attention`, fresh.slice(0, 3).map((n) => n.title).join(' · '));
    else fresh.forEach((n) => notify(n.title, n.body));
    savePrefs({ notified: [...seen, ...fresh.map((n) => n.key)].slice(-500) });
  }, [transfers, depTodo, counts, me, lastSync, maps]);
  // On the phone apps, ask for notification permission once.
  useEffect(() => { if (me && notifyState() === 'native') askNotify().catch(() => {}); }, [me]);
}

import { PAGE_FEATURE } from './lib/features';
const offFor = (features) => (n) => features?.[PAGE_FEATURE[n.to]] !== false;

function navFor(role, todo, depCount, cntCount, features) {
  return navItems(role, todo, depCount, cntCount).filter(offFor(features));
}
function navItems(role, todo, depCount, cntCount) {
  const home = { to: '/', end: true, icon: HomeIcon, label: 'Home' };
  const sell = { to: '/sell', icon: ShoppingCart, label: 'Sell' };
  const sales = { to: '/sales', icon: Receipt, label: 'Sales' };
  const stock = { to: '/stock', icon: Boxes, label: 'Stock' };
  const products = { to: '/products', icon: Package, label: 'Products' };
  const team = { to: '/team', icon: Users, label: 'Shops & staff', sideOnly: true };
  const more = { to: '/more', icon: Menu, label: 'More' };
  const transfers = { to: '/transfers', icon: Truck, label: role === 'manager' || role === 'attendant' ? 'Deliveries' : 'Transfers', badge: todo };
  const deposits = { to: '/deposits', icon: Landmark, label: role === 'manager' ? 'Deposits' : 'Returns', badge: depCount };
  const reports = { to: '/reports', icon: BarChart3, label: 'Reports' };
  const customers = { to: '/customers', icon: Contact, label: 'Customers', sideOnly: true };
  const checks = { to: '/counts', icon: ClipboardCheck, label: 'Stock checks', badge: cntCount, sideOnly: true };
  if (role === 'owner') return [home, reports, deposits, transfers, { ...sales, sideOnly: true }, customers, { ...stock, sideOnly: true }, { ...products, sideOnly: true }, checks, team, more];
  if (role === 'accounts') return [home, reports, deposits, sales, customers, stock, checks, more];
  if (role === 'warehouse') return [home, transfers, stock, products, checks, more];
  if (role === 'manager') return [home, sell, sales, deposits, transfers, customers, { ...stock, sideOnly: true }, checks, { ...reports, sideOnly: true }, more];
  return [home, sell, sales, stock, customers, { ...checks, badge: 0 }, more];
}

export default function App() {
  const hydrated = useStore((s) => s.hydrated);
  const session = useStore((s) => s.session);
  const lastSync = useStore((s) => s.lastSync);
  const dark = useStore((s) => s.prefs.dark);
  const me = useMe();
  const maps = useMaps();
  const { shops } = maps;
  const transfers = useStore((s) => s.db.transfers);
  const todo = transferTodo(transfers, me, (id) => shops[id]?.kind === 'warehouse').length;
  const sales = useStore((s) => s.db.sales);
  const expenses = useStore((s) => s.db.expenses);
  const deposits = useStore((s) => s.db.deposits);
  const td = today();
  const payments = useStore((s) => s.db.payments);
  const depTodo = useMemo(() => depositTodo({ me, sales, expenses, deposits, today: td, payments }), [me, sales, expenses, deposits, td, payments]);
  useNotices(me, maps, depTodo);
  const counts = useStore((s) => s.db.counts);
  const cnt = countTodo(counts, me);
  const cntCount = cnt.approve.length + cnt.rejected.length;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', !!dark);
    if (IS_NATIVE) import('@capacitor/status-bar').then(({ StatusBar }) => StatusBar.setBackgroundColor({ color: dark || !me ? '#0c2510' : '#fafaf9' }).catch(() => {}));
  }, [dark, me]);
  const device = useStore((st) => st.device);
  const release = useStore((st) => st.release);
  useSyncLoop(hydrated && !!session);

  let body;
  if (!hydrated) body = <Splash />;
  else if (!session) body = <Auth />;
  else if (!me) body = lastSync ? <NoProfile /> : <Splash />;
  else if (APP_ROLE && !APP_ROLES[APP_ROLE]?.includes(me.role)) body = <WrongApp />;
  else if (!DEMO && device && !device.allowed && device.status !== 'unknown') body = <DeviceGate device={device} />;
  else if (release?.required) body = <MustUpdate release={release} />;
  else if ((!DEMO || VIDEO) && me.pin_temp) body = <ChoosePin name={me.name} />;
  else if (device?.features?.opening !== false && needsOpening(me, counts, shops)) body = <Opening />;
  else {
    const r = me.role;
    const canSell = r === 'attendant' || r === 'manager';
    const on = (f) => device?.features?.[f] !== false;
    body = (
      <Routes>
        <Route element={<Layout nav={navFor(r, todo, todoCount(depTodo), cntCount, device?.features)} sub={me.shop_id ? shops[me.shop_id]?.name : undefined} />}>
          <Route index element={<Home />} />
          {canSell && <Route path="sell" element={<Sell />} />}
          {canSell && on('dayend') && <Route path="dayend" element={<DayEnd />} />}
          {r !== 'warehouse' && <Route path="sales" element={<Sales />} />}
          {on('counts') && <Route path="counts" element={<Counts />} />}
          {r !== 'warehouse' && on('customers') && <Route path="customers" element={<Customers />} />}
          {r === 'owner' && <Route path="alerts" element={<Alerts />} />}
          {(r === 'manager' || isHQ(me)) && on('reports') && <Route path="reports" element={<Reports />} />}
          {(r === 'manager' || isHQ(me)) && on('deposits') && <Route path="deposits" element={<Deposits />} />}
          {r !== 'warehouse' && on('expenses') && <Route path="expenses" element={<Expenses />} />}
          <Route path="stock" element={<Stock />} />
          <Route path="products" element={<Products />} />
          {r === 'owner' && <Route path="team" element={<Team />} />}
          {on('transfers') && <Route path="transfers" element={<Transfers />} />}
          <Route path="more" element={<More />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    );
  }
  return (
    <HashRouter>
      <AppLock user={!hydrated ? undefined : session ? { id: session.userId, name: me?.name } : null} appName={APP_SHORT} color="#1a431e" onSignOut={signOut} logo={<div style={{ width: '100%', maxWidth: 300 }}><FullLogo className="mx-auto h-20 max-w-full" /></div>}>
        {body}
      </AppLock>
      <Toasts />
    </HashRouter>
  );
}
