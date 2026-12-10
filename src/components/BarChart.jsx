import { useEffect, useRef, useState } from 'react';
import { money } from '../lib/format';

/**
 * One-series column chart (sales per day / week / month). Thin columns with rounded tops on a
 * recessive grid, hover/tap tooltip, and days still to come drawn as empty outlines.
 */
export default function BarChart({ data, cur, height = 220 }) {
  const box = useRef(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const padL = 52; const padR = 8; const padT = 12; const padB = 26;
  const iw = w - padL - padR; const ih = height - padT - padB;
  const max = Math.max(1, ...data.map((d) => d.total));
  const step = niceStep(max / 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const slot = iw / Math.max(1, data.length);
  const bw = Math.max(3, Math.min(28, slot * 0.62));
  const every = Math.ceil(data.length / Math.floor(iw / 34));
  const y = (v) => padT + ih - (v / top) * ih;
  const h = hover != null ? data[hover] : null;
  return (
    <div ref={box} className="relative w-full select-none">
      <svg width={w} height={height} role="img" aria-label="Sales over the period">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} className="stroke-slate-200 dark:stroke-white/10" strokeWidth="1" />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="fill-slate-500 text-[10px]">{short(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = padL + slot * i + slot / 2;
          const bh = Math.max(d.total > 0 ? 2 : 0, (d.total / top) * ih);
          return (
            <g key={d.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === i ? null : i)}>
              <rect x={padL + slot * i} y={padT} width={slot} height={ih} fill="transparent" />
              {hover === i && <rect x={padL + slot * i} y={padT} width={slot} height={ih} className="fill-slate-100 dark:fill-white/5" />}
              {d.future
                ? <rect x={cx - bw / 2} y={padT + ih - 3} width={bw} height={3} rx="1.5" className="fill-slate-200 dark:fill-white/10" />
                : <path d={roundTop(cx - bw / 2, padT + ih - bh, bw, bh, Math.min(4, bw / 2, bh))} className="fill-brand-600 dark:fill-brand-400" />}
              {(i % every === 0) && <text x={cx} y={height - 8} textAnchor="middle" className="fill-slate-500 text-[10px]">{d.label}</text>}
            </g>
          );
        })}
        <line x1={padL} x2={w - padR} y1={padT + ih} y2={padT + ih} className="stroke-slate-300 dark:stroke-white/20" strokeWidth="1" />
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink-900 px-2.5 py-1.5 text-xs text-white shadow-lg" style={{ left: Math.min(w - 70, Math.max(70, padL + slot * hover + slot / 2)) }}>
          <p className="font-semibold">{h.from === h.to ? h.label : `${h.from.slice(5)} → ${h.to.slice(5)}`}</p>
          <p>{h.future ? 'Not yet' : `${money(h.total, cur)} · ${h.count} sales`}</p>
        </div>
      )}
    </div>
  );
}

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
const short = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}m` : v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v));
/** Column with rounded top corners only, sitting square on the baseline. */
function roundTop(x, y, w, h, r) {
  if (h <= 0) return '';
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
