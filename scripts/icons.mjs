// Renders Android launcher icons, splash and notification icon (headless Chromium): node scripts/icons.mjs <res dir> <shop|manager>
// Also: node scripts/icons.mjs --web  → public/app-icon-192.png, app-icon-512.png, app-apple-touch.png; --desktop → desktop/icon.png (1024)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync } from 'fs';
import { iconHtml } from './app-icon.mjs';
const [dir, kind = 'shop'] = process.argv.slice(2);
const exe = `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`;
const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage();
// Tiny viewports can hang headless Chromium, so draw at 512 px and shrink on a canvas.
async function render(html, w, h, path) {
  const big = w < 256 || h < 256;
  const W = big ? (w >= h ? 512 : Math.round((512 * w) / h)) : w;
  const H = big ? (h >= w ? 512 : Math.round((512 * h) / w)) : h;
  await p.setViewportSize({ width: W, height: H });
  await p.setContent(html); await p.waitForTimeout(60);
  const buf = await p.screenshot({ omitBackground: true });
  if (!big) return writeFileSync(path, buf);
  const out = await p.evaluate(async ({ src, w, h }) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/png').split(',')[1];
  }, { src: `data:image/png;base64,${buf.toString('base64')}`, w, h });
  writeFileSync(path, Buffer.from(out, 'base64'));
}
if (dir === '--web') {
  await render(iconHtml('shop', { shape: 'none' }), 192, 192, 'public/app-icon-192.png');
  await render(iconHtml('shop', { shape: 'none' }), 512, 512, 'public/app-icon-512.png');
  await render(iconHtml('shop', { shape: 'none' }), 180, 180, 'public/app-apple-touch.png');
} else if (dir === '--desktop') {
  await render(iconHtml('desktop', { shape: 'square' }), 1024, 1024, 'desktop/icon.png');
} else {
  const logo = `data:image/png;base64,${readFileSync('public/icon-512.png').toString('base64')}`;
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    const m = `${dir}/mipmap-${d}`; mkdirSync(m, { recursive: true });
    const s = Math.round(48 * k);
    await render(iconHtml(kind, { shape: 'square' }), s, s, `${m}/ic_launcher.png`);
    await render(iconHtml(kind, { shape: 'round' }), s, s, `${m}/ic_launcher_round.png`);
    const f = Math.round(108 * k);
    await render(iconHtml(kind, { shape: 'none', fg: true }), f, f, `${m}/ic_launcher_foreground.png`);
    const dr = `${dir}/drawable-${d}`; mkdirSync(dr, { recursive: true });
    const n = Math.round(24 * k);
    await render(`<html><body style="margin:0;background:transparent"><svg viewBox="0 0 24 24" style="width:100vw;height:100vh"><path d="M5 20V13M12 20V5M19 20v-10" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></svg></body></html>`, n, n, `${dr}/ic_stat_notify.png`);
  }
  mkdirSync(`${dir}/drawable`, { recursive: true });
  await render(`<html><body style="margin:0;background:#1a431e;display:flex;align-items:center;justify-content:center;height:100vh"><div style="background:#fff;border-radius:50%;width:46vw;height:46vw;display:flex;align-items:center;justify-content:center"><img src="${logo}" style="width:92%"></div></body></html>`, 1080, 1920, `${dir}/drawable/splash.png`);
  writeFileSync(`${dir}/values/ic_launcher_background.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1A431E</color>\n</resources>\n');
}
await b.close();
