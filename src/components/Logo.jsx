/** The round globe-and-leaf emblem from the Capital O2 logo (used for small square spots and app icons). */
export default function Logo({ className = 'h-10 w-10' }) {
  return <img src="./capitalo2-badge.png" alt="" className={`${className} rounded-2xl bg-white object-contain p-0.5`} />;
}

/**
 * The full Capital O2 logo. Its "Home of Natural Remedies" line is white, so on light
 * backgrounds it sits on a dark green strip (`onLight`) to keep the line readable.
 */
/**
 * Living Bitters product photo (cropped to the product, no advert words). Strong: fills the opening
 * screens under a dark green shade, sitting low so it stays behind the form, not the title.
 * Otherwise: faint, in the bottom-right corner, away from page headings.
 */
export function BrandBackdrop({ strong = false }) {
  if (strong) {
    return (
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <img src="./capitalo2-bitters.jpg" alt="" className="absolute bottom-0 left-1/2 w-[min(150vw,900px)] max-w-none -translate-x-1/2 opacity-30 blur-[1px]" />
        <div className="absolute inset-0 bg-gradient-to-b from-brand-950 via-brand-950/85 to-brand-950/70" />
      </div>
    );
  }
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden md:left-60" aria-hidden="true">
      <img src="./capitalo2-bitters.jpg" alt="" className="absolute -bottom-6 -right-10 w-[min(85vw,560px)] opacity-[0.08] blur-[1px] dark:opacity-[0.10]" style={{ maskImage: 'radial-gradient(closest-side, #000 60%, transparent)', WebkitMaskImage: 'radial-gradient(closest-side, #000 60%, transparent)' }} />
    </div>
  );
}

export function FullLogo({ className = 'h-12', onLight = false }) {
  const img = <img src="./capitalo2-logo.png" alt="Capital O2 — Home of Natural Remedies" className={`${className} w-auto object-contain`} />;
  if (!onLight) return img;
  return <span className="inline-flex rounded-xl bg-brand-950 px-2.5 py-1.5">{img}</span>;
}
