/** Background, primary, secondary, accent, highlight. */
export type Palette = [string, string, string, string, string];

export const PALETTES: { name: string; colors: Palette }[] = [
  { name: 'Hyperlight', colors: ['#03031f', '#1626ff', '#b43cff', '#ff5a14', '#f4f0ff'] },
  { name: 'Cyan rush', colors: ['#01010f', '#0a1cff', '#7a3cff', '#12d6c0', '#ffffff'] },
  { name: 'Vault', colors: ['#0508c8', '#1a5cff', '#ff4fb4', '#19e0d0', '#ffffff'] },
  { name: 'Slipstream', colors: ['#07031a', '#a12be0', '#ff8ff0', '#0c8fb5', '#ffffff'] },
  { name: 'Umber', colors: ['#120402', '#6e1a10', '#c98a4a', '#1f8a56', '#fff3dc'] },
  { name: 'Solar', colors: ['#0d0208', '#ff4d12', '#ffc04a', '#a01ae0', '#fff6df'] },
  { name: 'Glacier', colors: ['#00101c', '#0a86c9', '#d9fbff', '#4a5cff', '#ffffff'] },
  { name: 'Toxic', colors: ['#020d05', '#18d44e', '#eaff3b', '#0b5cff', '#fbffe8'] },
  { name: 'Rose gas', colors: ['#14020c', '#ff2e63', '#ffb199', '#6a2cff', '#fff1ec'] },
  { name: 'Mint', colors: ['#041d10', '#0c7a4c', '#bfffe2', '#7a1420', '#f2fff8'] },
  { name: 'Signal', colors: ['#000b0a', '#00c78a', '#e8fff4', '#146cff', '#ffffff'] },
  { name: 'Chrome', colors: ['#050608', '#56627a', '#c9d6ea', '#2a6bff', '#ffffff'] },
];

export function hsl(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** Harmonic palettes: a dark ground, two related hues, and one that opposes them. */
export function randomPalette(r: () => number): Palette {
  if (r() < 0.45) return PALETTES[Math.floor(r() * PALETTES.length)].colors;
  const h = r() * 360;
  const side = r() < 0.5 ? 1 : -1;
  const second = h + side * (25 + r() * 40);
  const accent = h + side * (150 + r() * 50);
  // Yellows and greens read far brighter than blues at equal lightness.
  const even = (hue: number, l: number) => l * (1 - 0.28 * Math.max(0, Math.cos(((hue - 100) * Math.PI) / 180)));
  return [
    hsl(h - side * 15 * r(), 0.75 + r() * 0.25, 0.03 + r() * 0.07),
    hsl(h, 0.85 + r() * 0.15, even(h, 0.46 + r() * 0.1)),
    hsl(second, 0.7 + r() * 0.3, even(second, 0.55 + r() * 0.13)),
    hsl(accent, 0.8 + r() * 0.2, even(accent, 0.48 + r() * 0.1)),
    hsl(second, 0.6, 0.95),
  ];
}
