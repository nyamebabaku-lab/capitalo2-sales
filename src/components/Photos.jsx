import { useEffect, useState } from 'react';
import { Camera, ImagePlus, X, Loader2, ImageOff } from 'lucide-react';
import { api } from '../data/store';
import { loadPhoto, compressImage } from '../lib/photos';
import { toast } from './toast';
import { cx } from './ui';

/** Loads a photo from this phone first, otherwise from the server. */
export function usePhoto(id) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const local = await loadPhoto(id);
        const s = local || await api.getFile(id);
        if (live) { if (s) setSrc(s); else setFailed(true); }
      } catch { if (live) setFailed(true); }
    })();
    return () => { live = false; };
  }, [id]);
  return { src, failed };
}

export function Thumb({ id, onOpen, className }) {
  const { src, failed } = usePhoto(id);
  return (
    <button type="button" onClick={() => src && onOpen?.(src)} className={cx('flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10', className)} aria-label="Open photo">
      {src ? <img src={src} alt="Receipt" className="h-full w-full object-cover" /> : failed ? <ImageOff className="h-5 w-5 text-slate-400" /> : <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
    </button>
  );
}

export function Viewer({ src, onClose }) {
  if (!src) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-3" onClick={onClose}>
      <img src={src} alt="Receipt" className="max-h-full max-w-full rounded-lg object-contain" />
      <button className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full bg-white/15 p-2 text-white" onClick={onClose} aria-label="Close"><X className="h-6 w-6" /></button>
    </div>
  );
}

/** Take a photo with the camera or choose screenshots from the gallery. Gives back compressed data URLs. */
export function PhotoPicker({ value, onChange }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    try {
      const out = [];
      for (const f of files) out.push(await compressImage(f));
      onChange([...value, ...out]);
    } catch { toast.error('Could not read that picture', 'Try another photo or screenshot.'); } finally { setBusy(false); }
  };
  const btn = 'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold';
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <label className={cx(btn, 'bg-brand-600 text-white')}><Camera className="h-4 w-4" />Take photo<input type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} /></label>
        <label className={cx(btn, 'border border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-transparent dark:text-slate-200')}><ImagePlus className="h-4 w-4" />Screenshot / gallery<input type="file" accept="image/*" multiple className="hidden" onChange={pick} /></label>
        {busy && <Loader2 className="h-5 w-5 animate-spin self-center text-slate-400" />}
      </div>
      {value.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {value.map((src, i) => (
            <div key={i} className="relative">
              <img src={src} alt="" className="h-20 w-16 rounded-lg object-cover ring-1 ring-slate-200" />
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-600 p-0.5 text-white" aria-label="Remove"><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
