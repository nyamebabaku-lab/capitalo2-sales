// Receipt photos and screenshots. They are shrunk on the phone (so they send quickly on weak data),
// kept in IndexedDB until sent, and loaded from the server when someone else opens them.
import { idbStorage } from './idbStorage';

const key = (id) => `o2stock-file:${id}`;
export const savePhoto = (id, dataUrl) => idbStorage.setItem(key(id), dataUrl);
export const loadPhoto = (id) => idbStorage.getItem(key(id));

/** Image file → JPEG data URL, longest side at most `max` px. */
export async function compressImage(file, max = 1600, quality = 0.78) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}
