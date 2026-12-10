// Phone notifications. On Android they are local notifications; in the browser they use the
// Notification API once the person allows it. A toast is always shown inside the app too.
import { IS_NATIVE } from '../config';
import { toast } from '../components/toast';

let nid = 1;
export async function notify(title, body) {
  toast.info(title, body);
  try {
    if (IS_NATIVE) {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({ notifications: [{ id: nid++, title, body }] });
      return;
    }
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg?.showNotification) await reg.showNotification(title, { body, icon: './icon-192.png', badge: './icon-192.png' });
    else new Notification(title, { body, icon: './icon-192.png' });
  } catch { /* the in-app toast is enough */ }
}

export function notifyState() {
  if (IS_NATIVE) return 'native';
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

export async function askNotify() {
  if (IS_NATIVE) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const r = await LocalNotifications.requestPermissions();
    return r.display === 'granted' ? 'granted' : 'denied';
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.requestPermission();
}
