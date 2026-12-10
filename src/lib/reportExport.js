// Report exports: an A4 PDF and a CSV that opens in Excel.
import { saveFile } from './exportFile';
import { dayLabel } from './format';
import { COMPANY, APP_NAME } from '../config';

/** The Capital O2 logo as a data URL for the PDF header (skipped if it can't be loaded). */
async function loadLogo() {
  try {
    const b = await (await fetch('./capitalo2-logo.png')).blob();
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
  } catch { return null; }
}
const fileBase = (title) => title.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
const C = (n) => `GHC ${(Number(n) || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; // the built-in PDF font has no ₵
const pct = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v}%`);

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function reportCsv(r, title) {
  const rows = [];
  const add = (...cells) => rows.push(cells.map(csvCell).join(','));
  add(COMPANY); add(title); add(`Period`, `${r.from} to ${r.end}`); add('');
  add('Summary', 'Amount (GH₵)');
  add('Total sales', r.now.total); add('Number of sales', r.now.count); add('Average sale', r.avgSale);
  add('Before discounts', r.now.gross); add('Discounts given', r.now.discount);
  add('Cash', r.now.cash); add('MoMo', r.now.momo); add('Credit', r.now.credit);
  add('Expenses', r.now.expenses); add('Sales less expenses', r.now.net);
  add('Paid in (deposits)', r.deposited); add('Still to pay in', r.owed);
  add(`Previous period ${r.prevRange.from} to ${r.prevRange.to}`, r.prev.total); add('Change %', r.change ?? '');
  add('');
  if (r.shops.length) {
    add('By shop', 'Sales', 'Change %', 'Count', 'Cash', 'MoMo', 'Credit', 'Discounts', 'Expenses', 'Net', 'Paid in', 'Still owed');
    for (const s of r.shops) add(s.name, s.total, s.change ?? '', s.count, s.cash, s.momo, s.credit, s.discount, s.expenses, s.net, s.deposited, s.owed);
    add('');
  }
  if (r.trend.length) {
    add('Period part', 'From', 'To', 'Sales', 'Count');
    for (const t of r.trend) add(t.label, t.from, t.to, t.future ? '' : t.total, t.future ? '' : t.count);
    add('');
  }
  add('Product', 'Category', 'Units sold', 'Sales', 'Share %');
  for (const p of r.products) add(p.name, p.category, p.units, p.amount, p.share);
  add('');
  add('Category', 'Units', 'Sales');
  for (const c of r.categories) add(c.category, c.units, c.amount);
  add('');
  add('Staff', 'Sales count', 'Sales', 'Discounts given');
  for (const s of r.staff) add(s.name, s.count, s.total, s.discount);
  await saveFile(`${fileBase(title)}.csv`, new Blob([`\uFEFF${rows.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
}

export async function reportPdf(r, title) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const green = [46, 125, 50];
  doc.setFillColor(12, 37, 16); doc.rect(0, 0, W, 72, 'F');
  const logo = await loadLogo();
  if (logo) doc.addImage(logo, 'PNG', 28, 8, 146, 56);
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(COMPANY, W - 32, 32, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(196, 236, 108); doc.text(APP_NAME, W - 32, 48, { align: 'right' });
  doc.setTextColor(20, 20, 20); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(title, 32, 100);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(110, 110, 110);
  doc.text(`${dayLabel(r.from, true)} – ${dayLabel(r.end, true)} · compared with ${dayLabel(r.prevRange.from, true)} – ${dayLabel(r.prevRange.to, true)}`, 32, 116);
  const head = { fillColor: green, textColor: 255 };
  const opt = (startY, h, body, extra = {}) => autoTable(doc, { startY, theme: 'grid', styles: { fontSize: 8.5, cellPadding: 4 }, headStyles: head, head: [h], body, ...extra });
  opt(130, ['Total sales', 'Change', 'Sales', 'Average', 'Discounts', 'Expenses', 'Net'], [[C(r.now.total), pct(r.change), r.now.count, C(r.avgSale), C(r.now.discount), C(r.now.expenses), C(r.now.net)]]);
  opt(doc.lastAutoTable.finalY + 8, ['Cash', 'MoMo', 'Credit', 'Paid in (deposits)', 'Still to pay in'], [[C(r.now.cash), C(r.now.momo), C(r.now.credit), C(r.deposited), C(r.owed)]]);
  const section = (t) => { const y = doc.lastAutoTable.finalY + 22; doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(20, 20, 20); doc.text(t, 32, y); return y + 6; };
  const right = (from) => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + from, { halign: 'right' }]));
  if (r.shops.length > 1 || !r.shopId) opt(section('By shop'), ['Shop', 'Sales', 'Change', 'Cash', 'MoMo', 'Credit', 'Expenses', 'Paid in', 'Owed'], r.shops.map((s) => [s.name, C(s.total), pct(s.change), C(s.cash), C(s.momo), C(s.credit), C(s.expenses), C(s.deposited), C(s.owed)]), { columnStyles: right(1) });
  if (r.trend.length) opt(section('Sales over the period'), ['Part', 'From', 'To', 'Sales', 'Count'], r.trend.filter((t) => !t.future).map((t) => [t.label, t.from, t.to, C(t.total), t.count]), { columnStyles: right(3) });
  opt(section('Top products'), ['Product', 'Category', 'Units', 'Sales', 'Share'], r.top.map((p) => [p.name, p.category, p.units, C(p.amount), `${p.share}%`]), { columnStyles: right(2) });
  opt(section('Slow movers (least sold)'), ['Product', 'Units', 'Sales'], r.slow.map((p) => [p.name, p.units, C(p.amount)]), { columnStyles: right(1) });
  opt(section('By category'), ['Category', 'Units', 'Sales'], r.categories.map((c) => [c.category, c.units, C(c.amount)]), { columnStyles: right(1) });
  opt(section('By staff'), ['Staff', 'Sales', 'Amount', 'Discounts'], r.staff.map((s) => [s.name, s.count, C(s.total), C(s.discount)]), { columnStyles: right(1) });
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(150, 150, 150); doc.text(`Generated ${new Date().toLocaleString()} · page ${i} of ${n}`, 32, doc.internal.pageSize.getHeight() - 18); }
  await saveFile(`${fileBase(title)}.pdf`, doc.output('blob'));
}
