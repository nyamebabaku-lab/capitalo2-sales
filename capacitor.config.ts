// Two Android apps from one project: APP=shop (default) → Capital O2 Shop, APP=manager → Capital O2 Manager.
import type { CapacitorConfig } from '@capacitor/cli';

const APP = (process.env.APP || 'shop') as 'shop' | 'manager' | 'super';
const META = {
  shop: { id: 'com.capitalo2.returns.shop', name: 'Capital O2 Shop' },
  manager: { id: 'com.capitalo2.returns.manager', name: 'Capital O2 Manager' },
  super: { id: 'com.capitalo2.returns.superadmin', name: 'O2 Super Admin' },
}[APP];

const config: CapacitorConfig = {
  appId: META.id,
  appName: META.name,
  webDir: `build/${APP}`,
  android: { path: `android-${APP}`, backgroundColor: '#1a431e' },
  plugins: {
    StatusBar: { backgroundColor: '#1a431e', style: 'DARK' },
    LocalNotifications: { smallIcon: 'ic_stat_notify', iconColor: '#4d9a1f' },
  },
};

export default config;
