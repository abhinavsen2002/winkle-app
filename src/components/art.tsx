import logoUrl from '../assets/winkle-logo.svg';
import brandLogoUrl from '../assets/winkle-brand-logo.svg';

/** BRAND LOGO: the playful ";" wink. Source of truth: brand/winkle-brand-logo-playful.svg (keep src/assets copy in sync). App icons still use brand/mark.svg. */
export function Mark({ size = 34 }: { size?: number }) {
  return <img src={brandLogoUrl} width={size} height={size} alt="" aria-hidden="true" />;
}

/** FULL LOGO: "w;nkle" bubble wordmark. Source of truth: brand/winkle-full-logo-playful.svg (keep src/assets and site/ copies in sync). */
export function Brand() {
  return (
    <div className="brand">
      <img className="brand-logo" src={logoUrl} alt="Winkle" height={72} />
    </div>
  );
}

function Pair({ x, y, r, cls }: { x: number; y: number; r: number; cls: string }) {
  const d = r * 0.62; // centre offset: circles overlap by ~38%
  const h = Math.sqrt(r * r - d * d);
  return (
    <g className={`float ${cls}`}>
      <circle cx={x - d} cy={y} r={r} fill="#D9542F" />
      <circle cx={x + d} cy={y} r={r} fill="#56705A" />
      <path d={`M${x} ${y - h}A${r} ${r} 0 0 1 ${x} ${y + h}A${r} ${r} 0 0 1 ${x} ${y - h}Z`} fill="#F2C9B8" />
    </g>
  );
}

const SCATTER: [number, number, number, boolean][] = [
  [28, 46, 7, true], [70, 150, 5, false], [52, 100, 9, false], [118, 28, 6, false], [176, 160, 7, true],
  [210, 22, 5, true], [300, 150, 6, false], [318, 30, 8, true], [410, 52, 6, false], [440, 140, 8, true],
  [458, 90, 5, false], [388, 168, 5, true], [16, 160, 5, false], [262, 172, 4, true], [150, 70, 4, false],
];

/** Gentle illustration for the welcome screen: pairs finding each other, nobody swiping. */
export function Hero() {
  return (
    <svg viewBox="0 0 480 190" role="img" aria-label="Pairs of people meeting">
      {SCATTER.map(([x, y, r, w], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={w ? '#D9542F' : '#56705A'} opacity="0.35" />
      ))}
      <Pair x={128} y={112} r={30} cls="a" />
      <Pair x={246} y={72} r={40} cls="b" />
      <Pair x={358} y={120} r={30} cls="c" />
    </svg>
  );
}
