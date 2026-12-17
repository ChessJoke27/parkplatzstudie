// Einfache SVG-Diagramme ohne Bibliothek.
import { h, s, fmtPct } from './util.js';

/** Farbe für eine Belegungsquote (frei = grün … belegt = rot) */
export function quoteColor(q) {
  if (q == null) return 'var(--empty)';
  if (q < 0.2) return 'var(--frei)';
  if (q < 0.4) return 'color-mix(in srgb, var(--frei) 55%, var(--unklar))';
  if (q <= 0.75) return 'var(--unklar)';
  if (q <= 0.9) return 'color-mix(in srgb, var(--belegt) 65%, var(--unklar))';
  return 'var(--belegt)';
}
export function quoteSoft(q) {
  if (q == null) return 'var(--surface-2)';
  return `color-mix(in srgb, ${quoteColor(q)} ${Math.round(18 + q * 0)}%, var(--surface))`;
}

/** Säulendiagramm: items [{label, value(0..1|null), onClick}] */
export function barChart(items, { height = 170, highlight } = {}) {
  const W = 360, H = height, L = 30, R = 4, T = 8, B = 20;
  const n = Math.max(items.length, 1);
  const bw = (W - L - R) / n;
  const y = v => T + (H - T - B) * (1 - v);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Belegungsquote je Parkplatz' });
  for (const g of [0, 0.25, 0.5, 0.75, 1]) {
    svg.appendChild(s('line', { x1: L, x2: W - R, y1: y(g), y2: y(g), class: 'grid-line' }));
    svg.appendChild(s('text', { x: L - 4, y: y(g) + 3, 'text-anchor': 'end' }, `${g * 100}%`));
  }
  items.forEach((it, i) => {
    const x = L + i * bw;
    const v = it.value;
    const g = s('g', { style: { cursor: it.onClick ? 'pointer' : 'default' } });
    g.appendChild(s('rect', { x, y: T, width: bw, height: H - T - B, fill: 'transparent' }));
    if (v != null) {
      const hh = Math.max((H - T - B) * v, v === 0 ? 1.5 : 0);
      g.appendChild(s('rect', { x: x + bw * 0.12, y: y(0) - hh, width: Math.max(bw * 0.76, 1), height: hh, rx: Math.min(1.5, bw / 4), fill: quoteColor(v), opacity: highlight && !highlight(it) ? 0.35 : 1 }));
    } else {
      g.appendChild(s('rect', { x: x + bw * 0.12, y: y(0) - 1, width: Math.max(bw * 0.76, 1), height: 1, fill: 'var(--ink-3)' }));
    }
    g.appendChild(s('title', {}, `${it.label}: ${fmtPct(v)}`));
    if (it.onClick) g.addEventListener('click', it.onClick);
    svg.appendChild(g);
    const every = n > 40 ? 10 : n > 20 ? 5 : 1;
    if (i % every === 0 || i === n - 1) svg.appendChild(s('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle' }, it.short ?? it.label));
  });
  svg.appendChild(s('line', { x1: L, x2: W - R, y1: y(0), y2: y(0), class: 'axis' }));
  return svg;
}

/** Linie über die Zeit: points [{t: ISO, v: 0..1}] */
export function lineChart(points, { height = 150, yLabel } = {}) {
  const W = 360, H = height, L = 30, R = 8, T = 8, B = 20;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': yLabel || 'Verlauf' });
  const pts = points.filter(p => p.v != null);
  const y = v => T + (H - T - B) * (1 - v);
  for (const g of [0, 0.5, 1]) {
    svg.appendChild(s('line', { x1: L, x2: W - R, y1: y(g), y2: y(g), class: 'grid-line' }));
    svg.appendChild(s('text', { x: L - 4, y: y(g) + 3, 'text-anchor': 'end' }, `${g * 100}%`));
  }
  if (!pts.length) return svg;
  const t0 = new Date(pts[0].t).getTime(), t1 = new Date(pts[pts.length - 1].t).getTime();
  const span = Math.max(t1 - t0, 1);
  const x = t => pts.length === 1 ? (L + W - R) / 2 : L + (W - L - R) * ((new Date(t).getTime() - t0) / span);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  svg.appendChild(s('path', { d, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
  for (const p of pts) svg.appendChild(s('circle', { cx: x(p.t), cy: y(p.v), r: 2.3, fill: 'var(--accent)' }, s('title', {}, fmtPct(p.v))));
  const fmt = t => { const d = new Date(t); return `${d.getDate()}.${d.getMonth() + 1}.`; };
  svg.appendChild(s('text', { x: L, y: H - 6 }, fmt(pts[0].t)));
  svg.appendChild(s('text', { x: W - R, y: H - 6, 'text-anchor': 'end' }, fmt(pts[pts.length - 1].t)));
  return svg;
}

/** Horizontale Balken: rows [{label, value, n}] */
export function hBars(rows) {
  return h('div', { class: 'stack' }, rows.map(r => h('div', {},
    h('div', { class: 'row between small' }, h('span', {}, r.label), h('span', { class: 'num muted' }, `${fmtPct(r.value)} · n=${r.n}`)),
    h('div', { class: 'meter' }, h('i', { style: { width: `${(r.value ?? 0) * 100}%`, background: quoteColor(r.value) } })))));
}

/** Heatmap als CSS-Grid: rowLabels, colLabels, cell(r,c) -> {text, q} */
export function heatmap(rowLabels, colLabels, cell, { onRow } = {}) {
  const g = h('div', { class: 'heat', style: { gridTemplateColumns: `minmax(44px,auto) repeat(${colLabels.length}, 1fr)` } });
  g.appendChild(h('div', { class: 'hdr' }, ''));
  colLabels.forEach(c => g.appendChild(h('div', { class: 'hdr' }, c)));
  rowLabels.forEach((r, ri) => {
    g.appendChild(h('div', { class: 'hdr', onclick: onRow ? () => onRow(ri) : null }, r));
    colLabels.forEach((_, ci) => {
      const c = cell(ri, ci);
      const el = h('div', {}, c.text);
      el.style.background = c.bg ?? (c.q == null ? 'var(--surface-2)' : `color-mix(in srgb, ${quoteColor(c.q)} ${25 + Math.round(c.q * 60)}%, var(--surface))`);
      if (c.color) el.style.color = c.color;
      if (onRow) el.addEventListener('click', () => onRow(ri));
      g.appendChild(el);
    });
  });
  return g;
}
