// The app icon for Capital O2 Daily Sales Returns — deliberately different from the hostel app's
// (which is the plain O2 logo on white): dark green tile, O2 globe on a white disc, gold "SALES" band
// and a corner badge (shop = bag, manager = bar chart, desktop = receipt).
import { readFileSync } from 'fs';
const logo = `data:image/png;base64,${readFileSync(new URL('../public/icon-512.png', import.meta.url)).toString('base64')}`;
const BADGE = {
  shop: '<path d="M6 7h12l-1 13H7L6 7z" fill="none" stroke="#1a431e" stroke-width="2.2" stroke-linejoin="round"/><path d="M9 9V6a3 3 0 0 1 6 0v3" fill="none" stroke="#1a431e" stroke-width="2.2" stroke-linecap="round"/>',
  manager: '<path d="M6 19V12M12 19V6M18 19v-9" stroke="#1a431e" stroke-width="3" stroke-linecap="round"/>',
  super: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" fill="none" stroke="#1a431e" stroke-width="2.2" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" fill="none" stroke="#1a431e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  desktop: '<path d="M7 4h10v16l-2.5-1.5L12 20l-2.5-1.5L7 20z" fill="none" stroke="#1a431e" stroke-width="2" stroke-linejoin="round"/><path d="M9.5 9h5M9.5 12.5h5" stroke="#1a431e" stroke-width="2" stroke-linecap="round"/>',
};
/** Full icon (square tile). shape: 'square' | 'round' | 'none' (fills the canvas, for adaptive backgrounds). */
export function iconHtml(kind = 'shop', { shape = 'square', fg = false } = {}) {
  const radius = shape === 'round' ? '50%' : shape === 'square' ? '22%' : '0';
  const bg = fg ? 'transparent' : kind === 'super' ? 'radial-gradient(circle at 30% 20%,#334155 0%,#0b1220 70%)' : 'radial-gradient(circle at 30% 20%,#2f7a24 0%,#1a431e 70%)';
  const s = fg ? 0.62 : 1; // adaptive foreground keeps inside the safe zone
  return `<html><body style="margin:0;background:transparent"><div style="width:100vw;height:100vh;border-radius:${radius};background:${bg};position:relative;overflow:hidden">
  <div style="position:absolute;left:50%;top:50%;width:${100 * s}%;height:${100 * s}%;transform:translate(-50%,-50%)">
    <div style="position:absolute;left:19%;top:7%;width:62%;height:62%;border-radius:50%;overflow:hidden;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2vw 4vw rgba(0,0,0,.3)">
      <img src="${logo}" style="width:106%;flex:none;transform:translateX(1%)">
    </div>
    <div style="position:absolute;left:8%;right:8%;top:73%;height:18%;border-radius:4vw;background:#f5b70a;display:flex;align-items:center;justify-content:center;font:900 13vw/1 Arial,sans-serif;letter-spacing:.06em;color:#1a431e">${kind === 'super' ? 'ADMIN' : 'SALES'}</div>
    <div style="position:absolute;right:5%;top:5%;width:27%;height:27%;border-radius:50%;background:#f5b70a;border:1.6vw solid #1a431e;display:flex;align-items:center;justify-content:center">
      <svg viewBox="0 0 24 24" style="width:62%;height:62%">${BADGE[kind]}</svg>
    </div>
  </div></div></body></html>`;
}
