import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import { getIconMarkup, makeRng, PIXEL_FONT_5X7 } from './icons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const dataPath = path.join(__dirname, 'data', 'github.json');
const cardsDir = path.join(__dirname, 'cards');
const readmePath = path.join(rootDir, 'README.md');

const FONT_REGULAR_PATH = path.join(
  rootDir,
  'node_modules',
  '@fontsource',
  'jetbrains-mono',
  'files',
  'jetbrains-mono-latin-400-normal.woff2'
);
const FONT_BOLD_PATH = path.join(
  rootDir,
  'node_modules',
  '@fontsource',
  'jetbrains-mono',
  'files',
  'jetbrains-mono-latin-700-normal.woff2'
);

const CYCLE_SEC = 12;

// Escape text for safe SVG XML output
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortHash(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex').slice(0, 7);
}

function formatNumber(n) {
  return new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0));
}

function formatShortDate(iso) {
  if (!iso) return 'N/A';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[m - 1]} ${d}, ${y}`;
}

function formatDateRange(start, end) {
  if (!start || !end) return 'No active streak';
  if (start === end) return formatShortDate(start);
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (sy === ey) {
    return `${months[sm - 1]} ${sd} - ${months[em - 1]} ${ed}, ${ey}`;
  }
  return `${months[sm - 1]} ${sd}, ${sy} - ${months[em - 1]} ${ed}, ${ey}`;
}

// Color helpers for generating 7 portrait shades from the accent palette
function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex([r, g, b]) {
  const to = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
}

function getPortraitShades(palette, mode) {
  // 7 shades ordered from darkest-luminance pixel -> lightest-luminance pixel.
  // Light card: dark hair/eyes = deep crimson-black, bright skin/shirt = soft blush.
  // Dark card:  dark hair/eyes = deep maroon near bg, bright skin/shirt = warm coral-cream.
  const sq = palette.squares;
  if (mode === 'light') {
    const deepest = lerpColor('#1E0507', sq[4], 0.25);
    return [
      deepest,                       // 0: darkest (hair, pupils)
      sq[4],                         // 1: very dark red (#9A0B10)
      lerpColor(sq[4], sq[3], 0.55), // 2: deep crimson
      sq[3],                         // 3: vibrant accent (#E1141A)
      sq[2],                         // 4: coral (#F08A80)
      sq[1],                         // 5: soft blush (#F7C6BF)
      lerpColor(sq[1], palette.card, 0.55), // 6: bright skin/shirt highlight
    ];
  }
  // Dark mode flipped so highlights are bright and hair is dark, reading clearly as a face
  const creamHighlight = lerpColor(sq[4], '#FFF0EB', 0.68);
  return [
    sq[0],                           // 0: darkest (hair, pupils)
    sq[1],                           // 1: deep maroon (#5A0D12)
    sq[2],                           // 2: crimson (#9A1218)
    sq[3],                           // 3: vibrant red (#E1141A)
    sq[4],                           // 4: bright coral (#FF5A5E)
    lerpColor(sq[4], '#FFD2C9', 0.5),// 5: warm skin mid-highlight
    creamHighlight,                  // 6: bright skin/shirt highlight
  ];
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let idx = 0;

  for (let lineNo = 0; lineNo < maxLines && idx < words.length; lineNo++) {
    let line = words[idx++];
    while (idx < words.length && line.length + 1 + words[idx].length <= maxChars) {
      line += ' ' + words[idx++];
    }
    lines.push(line);
  }

  if (idx < words.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.length > maxChars - 3 ? last.slice(0, maxChars - 3) + '...' : last + '...';
  }
  return lines;
}

// Compute deterministic sample data when profile/data/github.json does not exist
function buildSampleData(login) {
  const rng = makeRng(20261221);
  const endDate = new Date('2026-12-21T00:00:00Z');
  const startDate = new Date(endDate);
  startDate.setUTCDate(startDate.getUTCDate() - 364);

  // Align start back to Sunday so weeks form clean GitHub columns
  const dayOfWeek = startDate.getUTCDay();
  startDate.setUTCDate(startDate.getUTCDate() - dayOfWeek);

  const weeks = [];
  let totalContributions = 0;
  const cursor = new Date(startDate);
  const allDays = [];

  // Force one visible 18-day longest streak around mid-year
  const streakStartIdx = 175;
  const streakLen = 18;
  let dayIdx = 0;

  while (cursor <= endDate) {
    const contributionDays = [];
    for (let d = 0; d < 7 && cursor <= endDate; d++) {
      const iso = cursor.toISOString().slice(0, 10);
      const inLongest = dayIdx >= streakStartIdx && dayIdx < streakStartIdx + streakLen;
      const inCurrent = cursor >= new Date(endDate.getTime() - 4 * 86400000);
      let count = 0;
      if (inLongest || inCurrent) {
        count = 2 + Math.floor(rng() * 9);
      } else {
        const roll = rng();
        if (roll > 0.56) count = 1 + Math.floor(rng() * 3);
        if (roll > 0.78) count = 4 + Math.floor(rng() * 5);
        if (roll > 0.91) count = 9 + Math.floor(rng() * 7);
      }
      const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 9 ? 3 : 4;
      totalContributions += count;
      const entry = { date: iso, contributionCount: count, level };
      contributionDays.push(entry);
      allDays.push(entry);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      dayIdx += 1;
    }
    weeks.push({ contributionDays });
  }

  let longest = { count: 0, start: '', end: '' };
  let run = 0;
  let runStart = '';
  for (const day of allDays) {
    if (day.contributionCount > 0) {
      if (run === 0) runStart = day.date;
      run += 1;
      if (run >= longest.count) longest = { count: run, start: runStart, end: day.date };
    } else {
      run = 0;
    }
  }
  let current = { count: 0, start: '', end: '' };
  let idx = allDays.length - 1;
  if (allDays[idx]?.contributionCount === 0 && idx > 0 && allDays[idx - 1].contributionCount > 0) idx -= 1;
  if (allDays[idx]?.contributionCount > 0) {
    const end = allDays[idx].date;
    let start = end;
    let count = 0;
    while (idx >= 0 && allDays[idx].contributionCount > 0) {
      start = allDays[idx].date;
      count += 1;
      idx -= 1;
    }
    current = { count, start, end };
  }

  return {
    isSample: true,
    login,
    followers: 12,
    stats: {
      commits: 428,
      prs: 36,
      issues: 19,
      stars: 24,
      repos: 14,
    },
    languages: [
      { name: 'Java', percent: 29, color: '#B07219' },
      { name: 'C#', percent: 26, color: '#178600' },
      { name: 'TypeScript', percent: 25, color: '#3178C6' },
      { name: 'Dart', percent: 6, color: '#00B4AB' },
      { name: 'PHP', percent: 5, color: '#4F5D95' },
      { name: 'Other', percent: 9, color: '#9E8C88' },
    ],
    calendar: {
      totalContributions,
      weeks,
    },
    streaks: { longest, current },
  };
}

// Extract 40x40 portrait grid from the photo with automatic background detection & face framing
async function buildPortraitGrid(photoRelPath) {
  const fullPath = path.resolve(rootDir, photoRelPath);
  const src = sharp(fullPath);
  const { data, info } = await src.raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;

  const getPx = (x, y) => {
    const cx = Math.max(0, Math.min(width - 1, Math.floor(x)));
    const cy = Math.max(0, Math.min(height - 1, Math.floor(y)));
    const i = (cy * width + cx) * channels;
    return [data[i], data[i + 1], data[i + 2]];
  };

  // Sample background from top/side corners
  const samples = [
    getPx(6, 6),
    getPx(width - 7, 6),
    getPx(6, Math.floor(height * 0.2)),
    getPx(width - 7, Math.floor(height * 0.2)),
    getPx(Math.floor(width * 0.15), 6),
    getPx(Math.floor(width * 0.85), 6),
  ];
  const bg = [0, 1, 2].map((c) => Math.round(samples.reduce((s, p) => s + p[c], 0) / samples.length));
  const colorDist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  // Detect foreground head bounds so we can frame the face cleanly
  let minX = width;
  let maxX = 0;
  let minY = height;
  for (let y = 0; y < Math.floor(height * 0.65); y += 3) {
    for (let x = 0; x < width; x += 3) {
      if (colorDist(getPx(x, y), bg) > 65) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
      }
    }
  }

  // Fallback square crop if detection is empty
  const headWidth = maxX > minX ? maxX - minX : width * 0.55;
  const centerX = maxX > minX ? (minX + maxX) / 2 : width / 2;
  const cropSize = Math.round(Math.min(width, Math.max(headWidth * 1.48, height * 0.6)));
  const left = Math.max(0, Math.min(width - cropSize, Math.round(centerX - cropSize / 2)));
  const top = Math.max(0, Math.min(height - cropSize, Math.round(minY - cropSize * 0.08)));

  const gridSize = 40;
  const resized = await sharp(fullPath)
    .extract({ left, top, width: cropSize, height: cropSize })
    .resize(gridSize, gridSize, { kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const fgLuminances = [];
  const cells = [];

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const i = (row * gridSize + col) * resized.info.channels;
      const rgb = [resized.data[i], resized.data[i + 1], resized.data[i + 2]];
      const isBg = colorDist(rgb, bg) < 62;
      const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
      cells.push({ row, col, isBg, lum });
      if (!isBg) fgLuminances.push(lum);
    }
  }

  // Quantile equalization over foreground luminances so hair, eyes, nose, lips & shirt all use the 7 shades
  fgLuminances.sort((a, b) => a - b);
  const skinLo = fgLuminances[Math.floor(fgLuminances.length * 0.25)] ?? 40;
  const skinHi = fgLuminances[Math.floor(fgLuminances.length * 0.92)] ?? 245;

  for (const cell of cells) {
    if (cell.isBg) {
      cell.shade = -1;
    } else if (cell.lum < skinLo * 0.55) {
      // Hair, pupils, deepest shadows
      cell.shade = 0;
    } else if (cell.lum < skinLo * 0.85) {
      // Dark eyebrows, eyelashes, inner shadows
      cell.shade = 1;
    } else {
      // Stretch face, lips, nose, neck & shirt across shades 2..6
      const norm = Math.max(0, Math.min(1, (cell.lum - skinLo * 0.85) / Math.max(1, skinHi - skinLo * 0.85)));
      cell.shade = Math.min(6, 2 + Math.floor(norm * 5));
    }
  }

  return { gridSize, cells };
}

// Allocate 100 grid cells across top languages using largest-remainder method
function allocateWaffle(languages) {
  if (!languages || languages.length === 0) {
    return [{ name: 'Code', percent: 100, count: 100, color: '#888888' }];
  }
  const top = languages.slice(0, 5);
  const restSize = languages.slice(5).reduce((s, l) => s + (l.percent || 0), 0);
  const items = top.map((l) => ({
    name: l.name,
    raw: Number(l.percent) || 0,
    color: l.color || '#888888',
  }));
  if (restSize > 0.4) {
    items.push({ name: 'Other', raw: restSize, color: '#9E8C88' });
  }
  const sumRaw = items.reduce((s, i) => s + i.raw, 0) || 1;
  const normalized = items.map((i) => ({
    ...i,
    exact: (i.raw / sumRaw) * 100,
    floor: Math.floor((i.raw / sumRaw) * 100),
  }));
  let remainder = 100 - normalized.reduce((s, i) => s + i.floor, 0);
  const byFrac = [...normalized].sort((a, b) => (b.exact - b.floor) - (a.exact - a.floor));
  for (let k = 0; k < byFrac.length && remainder > 0; k++) {
    byFrac[k].floor += 1;
    remainder -= 1;
  }
  return normalized
    .filter((i) => i.floor > 0)
    .map((i) => ({
      name: i.name,
      percent: Math.round(i.exact * 10) / 10,
      count: i.floor,
      color: i.color,
    }));
}

// Embed subsetted JetBrains Mono (400 & 700) containing only characters used in this SVG
async function buildFontFaceCss(fontRegularBuf, fontBoldBuf, svgBodyText) {
  // Strip XML tags so we only subset actual visible text glyphs (plus safe ASCII fallback digits/punct)
  const textOnly = svgBodyText
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  const uniqueChars = Array.from(new Set(textOnly + ' 0123456789.,-:/')).join('');

  const [subReg, subBold] = await Promise.all([
    subsetFont(fontRegularBuf, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(fontBoldBuf, uniqueChars, { targetFormat: 'woff2' }),
  ]);

  const b64Reg = Buffer.from(subReg).toString('base64');
  const b64Bold = Buffer.from(subBold).toString('base64');

  return `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url(data:font/woff2;base64,${b64Reg}) format('woff2');
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  font-display: block;
  src: url(data:font/woff2;base64,${b64Bold}) format('woff2');
}`.trim();
}

function wrapSvg({ width, height, title, fontCss, styleCss, defs = '', body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>
    ${fontCss}
    * { box-sizing: border-box; }
    text { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
    ${styleCss}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
      .anim-reset {
        opacity: 1 !important;
        transform: none !important;
        stroke-dashoffset: 0 !important;
      }
    }
  </style>
  ${defs ? `<defs>${defs}</defs>` : ''}
  ${body}
</svg>\n`;
}

// Helper: generate wave keyframes synced to the 12s cycle
// Base style stays opacity:1 (resting state = finished card).
function makeWaveKeyframes(name, startPct, endPct, clearStartPct, clearEndPct, extra = {}) {
  const fromTransform = extra.fromTransform || 'scale(0.35)';
  const peakTransform = extra.peakTransform || 'scale(1.06)';
  const toTransform = extra.toTransform || 'scale(1)';
  const clearTransform = extra.clearTransform || 'scale(0.45)';
  const midPct = Number((startPct + (endPct - startPct) * 0.72).toFixed(2));
  return `
@keyframes ${name} {
  0%, ${startPct.toFixed(2)}% { opacity: 0; transform: ${fromTransform}; }
  ${midPct}% { opacity: 1; transform: ${peakTransform}; }
  ${endPct.toFixed(2)}%, ${clearStartPct.toFixed(2)}% { opacity: 1; transform: ${toTransform}; }
  ${clearEndPct.toFixed(2)}%, 100% { opacity: 0; transform: ${clearTransform}; }
}`;
}

function sampleBadge(x, y, palette) {
  return `
  <g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="96" height="22" rx="5" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
    <rect x="8" y="8" width="6" height="6" rx="1.5" fill="${palette.squares[3]}"/>
    <text x="20" y="15" font-size="10" font-weight="700" fill="${palette.secondaryText}">Sample data</text>
  </g>`;
}

// =========================================================================
// CARD 1: HEADER (1280 x 420)
// =========================================================================
function renderHeaderCard({ config, portrait, palette, mode }) {
  const W = 1280;
  const H = 420;
  const shades = getPortraitShades(palette, mode);

  // Portrait 40x40 on the left
  const pSize = 7;
  const pGap = 1.5;
  const pStep = pSize + pGap; // 8.5px -> 340px total
  const pX = 42;
  const pY = 40;

  let portraitCss = '';
  const buckets = 20;
  for (let b = 0; b < buckets; b++) {
    const s = 0.5 + b * 0.75; // 0.5% -> 14.75%
    const e = s + 4.5;
    const cs = 87.5 + b * 0.35;
    const ce = Math.min(98.5, cs + 4.5);
    portraitCss += makeWaveKeyframes(`pf${b}`, s, e, cs, ce, {
      fromTransform: 'scale(0.1)',
      peakTransform: 'scale(1.08)',
      clearTransform: 'scale(0.15)',
    });
    portraitCss += `.pf${b} { animation: pf${b} ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;
  }

  let portraitSvg = `<rect x="${pX - 10}" y="${pY - 10}" width="${40 * pStep - pGap + 20}" height="${40 * pStep - pGap + 20}" rx="12" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>`;
  for (const c of portrait.cells) {
    const cx = (pX + c.col * pStep).toFixed(1);
    const cy = (pY + c.row * pStep).toFixed(1);
    const bucket = Math.min(buckets - 1, Math.floor((c.col + c.row) / 4.1));
    if (c.shade < 0) {
      portraitSvg += `<rect class="pf${bucket} anim-reset" x="${cx}" y="${cy}" width="${pSize}" height="${pSize}" rx="1.6" fill="${palette.squares[0]}" opacity="0.45"/>`;
    } else {
      portraitSvg += `<rect class="pf${bucket} anim-reset" x="${cx}" y="${cy}" width="${pSize}" height="${pSize}" rx="1.6" fill="${shades[c.shade]}"/>`;
    }
  }

  // Right side: 5x7 pixel font name on a contribution-style grid of squares
  const shortName = String(config.shortName || config.username || 'DEV').toUpperCase().slice(0, 8);
  const nameCols = shortName.length * 5 + Math.max(0, shortName.length - 1);
  const padCols = 2;
  const cols = nameCols + padCols * 2;
  const rows = 11; // 2 top + 7 glyph + 2 bottom
  const availW = 816;
  const cellStep = Math.floor((availW / cols) * 10) / 10;
  const cellGap = Math.max(2, Math.round(cellStep * 0.16 * 10) / 10);
  const cellSize = Number((cellStep - cellGap).toFixed(1));
  const gridW = cols * cellStep - cellGap;
  const gridH = rows * cellStep - cellGap;
  const gX = Math.round(420 + (availW - gridW) / 2);
  const gY = 74;

  // Determine which cells belong to the name glyphs
  const isNameCell = Array.from({ length: rows }, () => Array(cols).fill(false));
  for (let i = 0; i < shortName.length; i++) {
    const ch = shortName[i];
    const glyph = PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' '];
    const startCol = padCols + i * 6;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] === '1') {
          isNameCell[2 + r][startCol + c] = true;
        }
      }
    }
  }

  const rng = makeRng(11122026);
  let nameCss = '';
  const nameBuckets = 24;
  for (let b = 0; b < nameBuckets; b++) {
    const s = 6 + (b / nameBuckets) * 16; // 6% -> 22%
    const e = s + 4.2;
    const cs = 87.5 + (b / nameBuckets) * 4.5;
    const ce = Math.min(98.5, cs + 4.2);
    // Name squares morph from random low shade to vibrant accent
    nameCss += `
@keyframes nl${b} {
  0%, ${s.toFixed(2)}% { opacity: 0.25; fill: ${palette.squares[1]}; transform: scale(0.86); }
  ${(s + 2).toFixed(2)}% { opacity: 1; fill: ${palette.squares[4]}; transform: scale(1.1); }
  ${e.toFixed(2)}%, ${cs.toFixed(2)}% { opacity: 1; fill: ${palette.squares[3]}; transform: scale(1); }
  ${ce.toFixed(2)}%, 100% { opacity: 0.22; fill: ${palette.squares[0]}; transform: scale(0.88); }
}
.nl${b} { animation: nl${b} ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;
  }

  // Soft light sweep moving across the lit name letters during hold
  const sweepW = 140;
  nameCss += `
@keyframes nameSweep {
  0%, 28% { transform: translateX(-${sweepW}px); opacity: 0; }
  31% { opacity: 1; }
  52% { transform: translateX(${Math.ceil(gridW + sweepW)}px); opacity: 1; }
  55%, 62% { transform: translateX(${Math.ceil(gridW + sweepW)}px); opacity: 0; }
  63% { transform: translateX(-${sweepW}px); opacity: 0; }
  66% { opacity: 0.75; }
  84% { transform: translateX(${Math.ceil(gridW + sweepW)}px); opacity: 0.75; }
  87%, 100% { transform: translateX(${Math.ceil(gridW + sweepW)}px); opacity: 0; }
}
.name-sweep { opacity: 0; animation: nameSweep ${CYCLE_SEC}s ease-in-out infinite; }
@keyframes headerText {
  0%, 16% { opacity: 0; transform: translateY(8px); }
  26%, 89% { opacity: 1; transform: translateY(0); }
  95%, 100% { opacity: 0; transform: translateY(-4px); }
}
.header-text { animation: headerText ${CYCLE_SEC}s ease-out infinite; }`;

  let bgGridSvg = '';
  let nameClipRects = '';
  let nameSquaresSvg = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const rx = (gX + c * cellStep).toFixed(1);
      const ry = (gY + r * cellStep).toFixed(1);
      const randRoll = rng();
      const bgLevel = randRoll > 0.78 ? 2 : randRoll > 0.45 ? 1 : 0;
      if (isNameCell[r][c]) {
        const b = Math.min(nameBuckets - 1, Math.floor((c / cols) * nameBuckets));
        // Base random square underneath for authentic graph feel
        bgGridSvg += `<rect x="${rx}" y="${ry}" width="${cellSize}" height="${cellSize}" rx="3" fill="${palette.squares[bgLevel]}"/>`;
        nameSquaresSvg += `<rect class="nl${b} anim-reset" x="${rx}" y="${ry}" width="${cellSize}" height="${cellSize}" rx="3" fill="${palette.squares[3]}"/>`;
        nameClipRects += `<rect x="${rx}" y="${ry}" width="${cellSize}" height="${cellSize}" rx="3"/>`;
      } else {
        bgGridSvg += `<rect x="${rx}" y="${ry}" width="${cellSize}" height="${cellSize}" rx="3" fill="${palette.squares[bgLevel]}" opacity="${bgLevel === 0 ? '0.68' : '0.42'}"/>`;
      }
    }
  }

  const defs = `
    <clipPath id="name-clip">${nameClipRects}</clipPath>
    <linearGradient id="sweep-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${mode === 'dark' ? '#FFFFFF' : '#FFF6F4'}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${mode === 'dark' ? '#FFFFFF' : '#FFF6F4'}" stop-opacity="${mode === 'dark' ? '0.58' : '0.72'}"/>
      <stop offset="100%" stop-color="${mode === 'dark' ? '#FFFFFF' : '#FFF6F4'}" stop-opacity="0"/>
    </linearGradient>`;

  const infoY = gY + gridH + 40;
  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <!-- Top right subtle status -->
  <g class="header-text anim-reset">
    <rect x="${W - 180}" y="30" width="8" height="8" rx="2" fill="${palette.squares[3]}"/>
    <text x="${W - 164}" y="38" font-size="13" font-weight="700" fill="${palette.secondaryText}">@${esc(config.username)}</text>
    <text x="422" y="38" font-size="13" font-weight="400" fill="${palette.secondaryText}">$ whoami</text>
  </g>
  ${portraitSvg}
  <!-- Name Pixel Grid -->
  <g>
    ${bgGridSvg}
    ${nameSquaresSvg}
    <g clip-path="url(#name-clip)">
      <rect class="name-sweep" x="${gX}" y="${gY}" width="${sweepW}" height="${gridH}" fill="url(#sweep-grad)"/>
    </g>
  </g>
  <!-- Role & Location -->
  <g class="header-text anim-reset">
    <text x="422" y="${infoY}" font-size="21" font-weight="700" fill="${palette.text}">${esc(config.role)}</text>
    <g transform="translate(422, ${infoY + 22})">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${palette.squares[3]}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 21s-7-5.686-7-11a7 7 0 1 1 14 0c0 5.314-7 11-7 11z"/>
        <circle cx="12" cy="10" r="2.5"/>
      </svg>
      <text x="24" y="13" font-size="15" font-weight="400" fill="${palette.secondaryText}">${esc(config.location)}</text>
      <rect x="290" y="5" width="6" height="6" rx="1.5" fill="${palette.squares[2]}"/>
      <text x="306" y="13" font-size="15" font-weight="400" fill="${palette.secondaryText}">${esc(config.fullName)}</text>
    </g>
  </g>`;

  return { width: W, height: H, title: `${config.fullName} — GitHub Profile Header`, styleCss: portraitCss + nameCss, defs, body };
}

// =========================================================================
// CARD 2: ABOUT (git log --graph) (1280 x 296)
// =========================================================================
function renderAboutCard({ config, palette }) {
  const W = 1280;
  const commits = config.about || [];
  const rowH = 52;
  const topY = 82;
  const H = Math.max(250, topY + commits.length * rowH + 22);
  const lineX = 56;
  const totalLineLen = Math.max(0, (commits.length - 1) * rowH);

  let styleCss = `
@keyframes drawLine {
  0%, 3% { stroke-dashoffset: ${totalLineLen}; }
  26%, 89% { stroke-dashoffset: 0; }
  95%, 100% { stroke-dashoffset: ${totalLineLen}; }
}
.branch-line {
  stroke-dasharray: ${totalLineLen};
  stroke-dashoffset: 0;
  animation: drawLine ${CYCLE_SEC}s ease-in-out infinite;
}`;

  let rowsSvg = '';
  commits.forEach((c, idx) => {
    const y = topY + idx * rowH;
    const sha = shortHash(c.message);
    const s = 4 + idx * 5.5;
    const e = s + 6;
    const cs = 89 + idx * 1.1;
    const ce = Math.min(97.5, cs + 4.5);
    styleCss += `
@keyframes cmt${idx} {
  0%, ${s.toFixed(1)}% { opacity: 0; transform: translateX(-10px); }
  ${e.toFixed(1)}%, ${cs.toFixed(1)}% { opacity: 1; transform: translateX(0); }
  ${ce.toFixed(1)}%, 100% { opacity: 0; transform: translateX(8px); }
}
.cmt${idx} { animation: cmt${idx} ${CYCLE_SEC}s ease-out infinite; }`;

    const isHead = idx === 0;
    const headBadge = isHead
      ? `<g transform="translate(0, -14)">
           <rect x="0" y="0" width="112" height="22" rx="5" fill="${palette.squares[0]}" stroke="${palette.squares[3]}" stroke-width="1"/>
           <text x="56" y="15" text-anchor="middle" font-size="11.5" font-weight="700" fill="${palette.squares[3]}">(HEAD -&gt; main)</text>
         </g>`
      : '';
    const msgX = isHead ? 290 : 164;
    const nodeFill = isHead ? palette.squares[3] : palette.squares[2];
    const nodeStroke = isHead ? palette.squares[4] : palette.squares[3];

    rowsSvg += `
  <g class="cmt${idx} anim-reset">
    <rect x="${lineX - 7}" y="${y - 7}" width="14" height="14" rx="3" fill="${nodeFill}" stroke="${nodeStroke}" stroke-width="1.5"/>
    <text x="84" y="${y + 5}" font-size="14.5" font-weight="700" fill="${palette.squares[3]}">${esc(sha)}</text>
    <g transform="translate(164, ${y})">${headBadge}</g>
    <text x="${msgX}" y="${y + 5}" font-size="15.5" font-weight="${isHead ? '700' : '400'}" fill="${palette.text}">${esc(c.message)}</text>
    <text x="${W - 42}" y="${y + 5}" text-anchor="end" font-size="13.5" font-weight="400" fill="${palette.secondaryText}">${esc(c.date)}</text>
  </g>`;
  });

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <!-- Header bar -->
  <rect x="34" y="24" width="10" height="10" rx="2" fill="${palette.squares[4]}"/>
  <rect x="50" y="24" width="10" height="10" rx="2" fill="${palette.squares[3]}"/>
  <rect x="66" y="24" width="10" height="10" rx="2" fill="${palette.squares[2]}"/>
  <text x="92" y="34" font-size="14" font-weight="700" fill="${palette.text}">$ git log --graph --oneline -n ${commits.length}</text>
  <text x="${W - 42}" y="34" text-anchor="end" font-size="12.5" fill="${palette.secondaryText}">branch: main</text>
  <line x1="28" y1="48" x2="${W - 28}" y2="48" stroke="${palette.border}" stroke-width="1"/>
  <!-- Branch line -->
  <line class="branch-line anim-reset" x1="${lineX}" y1="${topY}" x2="${lineX}" y2="${topY + totalLineLen}" stroke="${palette.squares[2]}" stroke-width="3" stroke-linecap="round"/>
  ${rowsSvg}`;

  return { width: W, height: H, title: 'About — git log graph', styleCss, body };
}

// =========================================================================
// CARD 3: STACK (8 tiles per row, flipping in one by one) (1280 x 332)
// =========================================================================
function renderStackCard({ config, palette }) {
  const W = 1280;
  const items = (config.stack || []).slice(0, 16);
  const perRow = 8;
  const numRows = Math.ceil(items.length / perRow);
  const tileW = 136;
  const tileH = 108;
  const gapX = 16;
  const gapY = 16;
  const startX = Math.round((W - (perRow * tileW + (perRow - 1) * gapX)) / 2);
  const startY = 74;
  const H = startY + numRows * tileH + (numRows - 1) * gapY + 30;

  let styleCss = '';
  let tilesSvg = '';

  items.forEach((item, idx) => {
    const row = Math.floor(idx / perRow);
    const col = idx % perRow;
    const tx = startX + col * (tileW + gapX);
    const ty = startY + row * (tileH + gapY);

    const s = 2 + idx * 1.3;
    const e = s + 6.5;
    const cs = 87.5 + idx * 0.45;
    const ce = Math.min(98, cs + 4);

    styleCss += `
@keyframes flip${idx} {
  0%, ${s.toFixed(1)}% { opacity: 0; transform: scaleX(0.05) translateY(4px); }
  ${(s + 3.8).toFixed(1)}% { opacity: 1; transform: scaleX(1.04) translateY(-1px); }
  ${e.toFixed(1)}%, ${cs.toFixed(1)}% { opacity: 1; transform: scaleX(1) translateY(0); }
  ${ce.toFixed(1)}%, 100% { opacity: 0; transform: scaleX(0.05); }
}
.flip${idx} {
  animation: flip${idx} ${CYCLE_SEC}s ease-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}`;

    const icon = getIconMarkup(item.icon || item.name, 36, palette.squares[3]);
    tilesSvg += `
  <g transform="translate(${tx}, ${ty})">
    <g class="flip${idx} anim-reset">
      <rect x="0" y="0" width="${tileW}" height="${tileH}" rx="12" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1.2"/>
      <rect x="${tileW - 14}" y="10" width="5" height="5" rx="1.2" fill="${palette.squares[2]}" opacity="0.7"/>
      <g transform="translate(${(tileW - 36) / 2}, 22)">${icon}</g>
      <text x="${tileW / 2}" y="86" text-anchor="middle" font-size="13" font-weight="700" fill="${palette.text}">${esc(item.name)}</text>
    </g>
  </g>`;
  });

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <rect x="34" y="25" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
  <text x="58" y="36" font-size="17" font-weight="700" fill="${palette.text}">Tech Stack</text>
  <text x="${W - 38}" y="36" text-anchor="end" font-size="13" fill="${palette.secondaryText}">${items.length} tools</text>
  <line x1="28" y1="54" x2="${W - 28}" y2="54" stroke="${palette.border}" stroke-width="1"/>
  ${tilesSvg}`;

  return { width: W, height: H, title: 'Tech Stack', styleCss, body };
}

// =========================================================================
// CARD 4: STATS (half width 630 x 350, stacked log-scale towers)
// =========================================================================
function renderStatsCard({ data, palette }) {
  const W = 630;
  const H = 350;
  const stats = data.stats || { commits: 0, prs: 0, issues: 0, stars: 0, repos: 0 };
  const entries = [
    { key: 'Commits', value: stats.commits || 0 },
    { key: 'PRs', value: stats.prs || 0 },
    { key: 'Issues', value: stats.issues || 0 },
    { key: 'Stars', value: stats.stars || 0 },
    { key: 'Repos', value: stats.repos || 0 },
  ];

  const maxBlocks = 10;
  const maxLog = Math.max(...entries.map((e) => Math.log10(e.value + 1)), 1);
  const blockW = 66;
  const blockH = 15;
  const blockGap = 5;
  const baseY = 286;
  const startX = 62;
  const colStep = 110;

  let styleCss = '';
  let towersSvg = '';

  entries.forEach((entry, ci) => {
    const cx = startX + ci * colStep;
    const blocks =
      entry.value === 0
        ? 1
        : Math.max(2, Math.min(maxBlocks, Math.round((Math.log10(entry.value + 1) / maxLog) * maxBlocks)));

    for (let bi = 0; bi < blocks; bi++) {
      const by = baseY - (bi + 1) * (blockH + blockGap);
      const level = Math.min(4, 1 + Math.floor((bi / Math.max(1, blocks - 1)) * 3));
      const color = entry.value === 0 ? palette.squares[0] : palette.squares[level];
      const s = 3 + ci * 2.5 + bi * 1.4;
      const e = s + 4.5;
      const cs = 87 + ci * 0.9 + (blocks - 1 - bi) * 0.4;
      const ce = Math.min(98.5, cs + 4);
      const k = `blk_${ci}_${bi}`;

      styleCss += `
@keyframes ${k} {
  0%, ${s.toFixed(1)}% { opacity: 0; transform: translateY(-28px); }
  ${(s + 3).toFixed(1)}% { opacity: 1; transform: translateY(3px); }
  ${e.toFixed(1)}%, ${cs.toFixed(1)}% { opacity: 1; transform: translateY(0); }
  ${ce.toFixed(1)}%, 100% { opacity: 0; transform: translateY(10px); }
}
.${k} { animation: ${k} ${CYCLE_SEC}s ease-out infinite; }`;

      towersSvg += `<rect class="${k} anim-reset" x="${cx}" y="${by}" width="${blockW}" height="${blockH}" rx="4" fill="${color}"/>`;
    }

    // Value label right on top of the tower
    const topBlockY = baseY - blocks * (blockH + blockGap) - 10;
    const ls = 6 + ci * 2.5 + blocks * 1.4;
    const le = ls + 4.5;
    styleCss += `
@keyframes lbl_${ci} {
  0%, ${ls.toFixed(1)}% { opacity: 0; transform: translateY(-6px); }
  ${le.toFixed(1)}%, 88% { opacity: 1; transform: translateY(0); }
  94%, 100% { opacity: 0; }
}
.lbl_${ci} { animation: lbl_${ci} ${CYCLE_SEC}s ease-out infinite; }`;

    towersSvg += `
    <text class="lbl_${ci} anim-reset" x="${cx + blockW / 2}" y="${topBlockY}" text-anchor="middle" font-size="18" font-weight="700" fill="${palette.text}">${esc(formatNumber(entry.value))}</text>
    <text x="${cx + blockW / 2}" y="${baseY + 26}" text-anchor="middle" font-size="13.5" font-weight="700" fill="${palette.secondaryText}">${esc(entry.key)}</text>`;
  });

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <rect x="28" y="25" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
  <text x="50" y="36" font-size="17" font-weight="700" fill="${palette.text}">Stats</text>
  ${data.isSample ? sampleBadge(W - 122, 19, palette) : `<text x="${W - 28}" y="35" text-anchor="end" font-size="12" fill="${palette.secondaryText}">log scale</text>`}
  <line x1="24" y1="54" x2="${W - 24}" y2="54" stroke="${palette.border}" stroke-width="1"/>
  <line x1="42" y1="${baseY}" x2="${W - 42}" y2="${baseY}" stroke="${palette.border}" stroke-width="1.5"/>
  ${towersSvg}
  <text x="42" y="${H - 14}" font-size="11" fill="${palette.secondaryText}">Log-scaled block towers · ${formatNumber(data.followers || 0)} followers</text>`;

  return { width: W, height: H, title: 'GitHub Stats', styleCss, body };
}

// =========================================================================
// CARD 5: LANGUAGES (half width 630 x 350, 10x10 waffle grid)
// =========================================================================
function renderLanguagesCard({ config, data, palette }) {
  const W = 630;
  const H = 350;
  const excluded = new Set((config.languages?.exclude || []).map((n) => n.toLowerCase().trim()));
  const filteredLangs = (data.languages || []).filter((l) => !excluded.has(String(l.name || '').toLowerCase().trim()));
  const items = allocateWaffle(filteredLangs);

  const cellSize = 20;
  const cellGap = 4;
  const step = cellSize + cellGap;
  const gx = 36;
  const gy = 82;

  // Build 100 cells filled left-to-right, bottom-to-top (or top-to-bottom)
  const cellList = [];
  let cursor = 0;
  items.forEach((item, idx) => {
    for (let k = 0; k < item.count && cursor < 100; k++) {
      cellList.push({ idx: cursor, color: item.color, langIdx: idx });
      cursor += 1;
    }
  });
  while (cursor < 100) {
    cellList.push({ idx: cursor, color: palette.squares[0], langIdx: -1 });
    cursor += 1;
  }

  let styleCss = '';
  const buckets = 25;
  for (let b = 0; b < buckets; b++) {
    const s = 2 + b * 0.9;
    const e = s + 4.5;
    const cs = 87.5 + b * 0.3;
    const ce = Math.min(98.5, cs + 4);
    styleCss += makeWaveKeyframes(`wf${b}`, s, e, cs, ce, {
      fromTransform: 'scale(0.15)',
      peakTransform: 'scale(1.1)',
      clearTransform: 'scale(0.2)',
    });
    styleCss += `.wf${b} { animation: wf${b} ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;
  }

  let gridSvg = '';
  for (const cell of cellList) {
    const r = Math.floor(cell.idx / 10);
    const c = cell.idx % 10;
    const x = gx + c * step;
    const y = gy + r * step;
    const b = Math.min(buckets - 1, Math.floor((cell.idx / 100) * buckets));
    gridSvg += `<rect class="wf${b} anim-reset" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="4" fill="${cell.color}"/>`;
  }

  // Legend on the right
  const legX = gx + 10 * step + 34;
  let legendSvg = '';
  items.forEach((item, idx) => {
    const ly = gy + 24 + idx * 38;
    const s = 6 + idx * 3.5;
    const e = s + 5;
    styleCss += `
@keyframes lg_${idx} {
  0%, ${s.toFixed(1)}% { opacity: 0; transform: translateX(8px); }
  ${e.toFixed(1)}%, 88% { opacity: 1; transform: translateX(0); }
  94%, 100% { opacity: 0; }
}
.lg_${idx} { animation: lg_${idx} ${CYCLE_SEC}s ease-out infinite; }`;

    legendSvg += `
    <g transform="translate(${legX}, ${ly})">
      <g class="lg_${idx} anim-reset">
        <rect x="0" y="-12" width="14" height="14" rx="3.5" fill="${item.color}"/>
        <text x="24" y="0" font-size="14.5" font-weight="700" fill="${palette.text}">${esc(item.name)}</text>
        <text x="${W - legX - 36}" y="0" text-anchor="end" font-size="14" font-weight="400" fill="${palette.secondaryText}">${item.count}%</text>
        <line x1="0" y1="12" x2="${W - legX - 36}" y2="12" stroke="${palette.border}" stroke-width="1" opacity="0.6"/>
      </g>
    </g>`;
  });

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <rect x="28" y="25" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
  <text x="50" y="36" font-size="17" font-weight="700" fill="${palette.text}">Languages</text>
  ${data.isSample ? sampleBadge(W - 122, 19, palette) : `<text x="${W - 28}" y="35" text-anchor="end" font-size="12" fill="${palette.secondaryText}">1 sq = 1%</text>`}
  <line x1="24" y1="54" x2="${W - 24}" y2="54" stroke="${palette.border}" stroke-width="1"/>
  ${gridSvg}
  ${legendSvg}`;

  return { width: W, height: H, title: 'Top Languages', styleCss, body };
}

// =========================================================================
// CARD 6: STREAK (full width 1280 x 312, year calendar + longest highlight)
// =========================================================================
function renderStreakCard({ data, palette, mode }) {
  const W = 1280;
  const H = 312;
  const weeks = data.calendar?.weeks || [];
  const streaks = data.streaks || { longest: { count: 0, start: '', end: '' }, current: { count: 0, start: '', end: '' } };
  const total = data.calendar?.totalContributions || 0;

  const cell = 13;
  const gap = 3;
  const step = cell + gap; // 16px
  const gx = 62;
  const gy = 98;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Map longest streak dates in chronological order for sequential highlight animation
  const longestDates = [];
  for (const w of weeks) {
    for (const d of w.contributionDays || []) {
      if (streaks.longest.count > 0 && d.date >= streaks.longest.start && d.date <= streaks.longest.end) {
        longestDates.push(d.date);
      }
    }
  }
  const longestIndex = new Map(longestDates.map((d, i) => [d, i]));

  let styleCss = '';
  const weekBuckets = 18;
  for (let b = 0; b < weekBuckets; b++) {
    const s = 2 + b * 0.75; // 2% -> 15.5%
    const e = s + 4;
    const cs = 87.5 + b * 0.35;
    const ce = Math.min(98.5, cs + 4);
    styleCss += makeWaveKeyframes(`wk${b}`, s, e, cs, ce, {
      fromTransform: 'scale(0.2)',
      peakTransform: 'scale(1.08)',
      clearTransform: 'scale(0.25)',
    });
    styleCss += `.wk${b} { animation: wk${b} ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;
  }

  // Highlight ring animation for longest streak squares (lights up one day at a time!)
  const ringColor = mode === 'dark' ? '#FFFFFF' : '#1E0B0C';
  const maxStagger = Math.max(1, longestDates.length);
  for (let i = 0; i < longestDates.length; i++) {
    const s = 20 + (i / maxStagger) * 18; // 20% -> 38%
    const e = s + 2.5;
    styleCss += `
@keyframes sr${i} {
  0%, ${s.toFixed(2)}% { opacity: 0; transform: scale(0.6); }
  ${(s + 1.4).toFixed(2)}% { opacity: 1; transform: scale(1.22); }
  ${e.toFixed(2)}%, 87% { opacity: 1; transform: scale(1); }
  93%, 100% { opacity: 0; transform: scale(0.6); }
}
.sr${i} { animation: sr${i} ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;
  }

  let monthLabels = '';
  let lastMonth = -1;
  let calSvg = '';
  let streakRingsSvg = '';

  const startDateObj = weeks[0]?.contributionDays?.[0]?.date;
  const endDateObj = weeks[weeks.length - 1]?.contributionDays?.slice(-1)?.[0]?.date;

  weeks.forEach((week, wi) => {
    const wx = gx + wi * step;
    const firstDay = week.contributionDays?.[0];
    if (firstDay) {
      const m = Number(firstDay.date.split('-')[1]) - 1;
      if (m !== lastMonth && wi < weeks.length - 2) {
        monthLabels += `<text x="${wx}" y="${gy - 10}" font-size="11.5" fill="${palette.secondaryText}">${monthNames[m]}</text>`;
        lastMonth = m;
      }
    }
    const b = Math.min(weekBuckets - 1, Math.floor((wi / Math.max(1, weeks.length)) * weekBuckets));
    for (const day of week.contributionDays || []) {
      const dt = new Date(day.date + 'T00:00:00Z');
      const dow = dt.getUTCDay();
      const dy = gy + dow * step;
      const lvl = day.level ?? (day.contributionCount === 0 ? 0 : Math.min(4, Math.ceil(day.contributionCount / 3)));
      const inLongest = longestIndex.has(day.date);

      calSvg += `<rect class="wk${b} anim-reset" x="${wx}" y="${dy}" width="${cell}" height="${cell}" rx="2.8" fill="${palette.squares[lvl]}"/>`;
      if (inLongest) {
        const si = longestIndex.get(day.date);
        streakRingsSvg += `<rect class="sr${si} anim-reset" x="${wx - 1}" y="${dy - 1}" width="${cell + 2}" height="${cell + 2}" rx="3.4" fill="${palette.squares[4]}" stroke="${ringColor}" stroke-width="1.6"/>`;
      }
    }
  });

  // Weekday labels
  const dayLabels = `
    <text x="${gx - 8}" y="${gy + 1 * step + 10}" text-anchor="end" font-size="10.5" fill="${palette.secondaryText}">Mon</text>
    <text x="${gx - 8}" y="${gy + 3 * step + 10}" text-anchor="end" font-size="10.5" fill="${palette.secondaryText}">Wed</text>
    <text x="${gx - 8}" y="${gy + 5 * step + 10}" text-anchor="end" font-size="10.5" fill="${palette.secondaryText}">Fri</text>`;

  // Legend below graph
  const legendY = gy + 7 * step + 28;
  const legendSvg = `
    <g transform="translate(${gx}, ${legendY})">
      <text x="0" y="10" font-size="11.5" fill="${palette.secondaryText}">Less</text>
      ${palette.squares.map((sq, i) => `<rect x="${36 + i * 16}" y="0" width="12" height="12" rx="2.5" fill="${sq}"/>`).join('')}
      <text x="${36 + 5 * 16 + 4}" y="10" font-size="11.5" fill="${palette.secondaryText}">More</text>
      <rect x="200" y="-1" width="14" height="14" rx="3" fill="${palette.squares[4]}" stroke="${ringColor}" stroke-width="1.6"/>
      <text x="222" y="10" font-size="11.5" fill="${palette.secondaryText}">Longest streak highlighted</text>
    </g>`;

  // Right-side summary metrics panel
  const px = gx + weeks.length * step + 34;
  const pw = W - px - 32;
  const metrics = [
    { label: 'Total contributions', value: `${formatNumber(total)}`, sub: formatDateRange(startDateObj, endDateObj), accent: false },
    { label: 'Current streak', value: `${streaks.current.count} days`, sub: formatDateRange(streaks.current.start, streaks.current.end), accent: false },
    { label: 'Longest streak', value: `${streaks.longest.count} days`, sub: formatDateRange(streaks.longest.start, streaks.longest.end), accent: true },
  ];

  let metricsSvg = '';
  metrics.forEach((m, i) => {
    const my = 76 + i * 74;
    const s = 12 + i * 5;
    const e = s + 6;
    styleCss += `
@keyframes sm_${i} {
  0%, ${s}% { opacity: 0; transform: translateX(10px); }
  ${e}%, 88% { opacity: 1; transform: translateX(0); }
  94%, 100% { opacity: 0; }
}
.sm_${i} { animation: sm_${i} ${CYCLE_SEC}s ease-out infinite; }`;

    metricsSvg += `
    <g transform="translate(${px}, ${my})">
      <g class="sm_${i} anim-reset">
        <rect x="0" y="0" width="${pw}" height="62" rx="10" fill="${palette.squares[0]}" stroke="${m.accent ? palette.squares[3] : palette.border}" stroke-width="${m.accent ? '1.6' : '1'}"/>
        <text x="16" y="21" font-size="11.5" font-weight="700" fill="${m.accent ? palette.squares[3] : palette.secondaryText}">${esc(m.label)}</text>
        <text x="16" y="46" font-size="22" font-weight="700" fill="${palette.text}">${esc(m.value)}</text>
        <text x="${pw - 14}" y="46" text-anchor="end" font-size="11" fill="${palette.secondaryText}">${esc(m.sub)}</text>
      </g>
    </g>`;
  });

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <rect x="34" y="25" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
  <text x="58" y="36" font-size="17" font-weight="700" fill="${palette.text}">Contribution Streak</text>
  ${data.isSample ? sampleBadge(W - 128, 19, palette) : `<text x="${W - 34}" y="35" text-anchor="end" font-size="12.5" fill="${palette.secondaryText}">last 52 weeks</text>`}
  <line x1="28" y1="54" x2="${W - 28}" y2="54" stroke="${palette.border}" stroke-width="1"/>
  ${monthLabels}
  ${dayLabels}
  ${calSvg}
  ${streakRingsSvg}
  ${legendSvg}
  ${metricsSvg}`;

  return { width: W, height: H, title: 'Contribution Streak Calendar', styleCss, body };
}

// =========================================================================
// CARD 7a: PROJECTS HEADING (1280 x 80)
// =========================================================================
function renderProjectsHeadingCard({ config, palette }) {
  const W = 1280;
  const H = 80;
  const count = (config.projects || []).length;

  let styleCss = '';
  let dotsSvg = '';
  for (let i = 0; i < 6; i++) {
    const s = 2 + i * 2;
    const e = s + 4;
    styleCss += makeWaveKeyframes(`pd${i}`, s, e, 88 + i * 0.6, 97, {
      fromTransform: 'scale(0.2)',
      peakTransform: 'scale(1.15)',
      clearTransform: 'scale(0.2)',
    });
    styleCss += `.pd${i} { animation: pd${i} ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;
    const color = palette.squares[Math.min(4, Math.max(1, i - 1))];
    dotsSvg += `<rect class="pd${i} anim-reset" x="${W - 170 + i * 18}" y="33" width="12" height="12" rx="3" fill="${color}"/>`;
  }

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <rect x="34" y="31" width="16" height="16" rx="4" fill="${palette.squares[3]}"/>
  <text x="62" y="45" font-size="20" font-weight="700" fill="${palette.text}">Featured Projects</text>
  <text x="292" y="45" font-size="14" fill="${palette.secondaryText}">${count} repositories · click any card to open</text>
  ${dotsSvg}`;

  return { width: W, height: H, title: 'Featured Projects', styleCss, body };
}

// =========================================================================
// CARD 7b: PROJECT CARD (630 x 196)
// =========================================================================
function renderProjectCard({ project, index, palette }) {
  const W = 630;
  const H = 196;
  const lines = wrapText(project.description, 66, 2);

  const s = 3 + index * 3.5;
  const e = s + 6;
  let styleCss = `
@keyframes pjIn {
  0%, ${s}% { opacity: 0; transform: translateY(10px); }
  ${e}%, 89% { opacity: 1; transform: translateY(0); }
  95%, 100% { opacity: 0; transform: translateY(-6px); }
}
.pj-in { animation: pjIn ${CYCLE_SEC}s ease-out infinite; }`;

  // Subtle decorative 8-square accent meter at top right
  let barSvg = '';
  for (let i = 0; i < 6; i++) {
    const bs = s + i * 1.4;
    const be = bs + 3.5;
    styleCss += makeWaveKeyframes(`pb${i}`, bs, be, 88 + i * 0.5, 96, {
      fromTransform: 'scale(0.1)',
      peakTransform: 'scale(1.15)',
      clearTransform: 'scale(0.2)',
    });
    styleCss += `.pb${i} { animation: pb${i} ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;
    const lvl = i >= 4 ? 3 : i >= 2 ? 2 : 1;
    barSvg += `<rect class="pb${i} anim-reset" x="${W - 102 + i * 12}" y="28" width="8" height="8" rx="2" fill="${palette.squares[lvl]}"/>`;
  }

  // Tags (positioned cleanly after language label)
  const langName = project.language || 'Code';
  let tagX = Math.max(138, Math.round(50 + langName.length * 8.6 + 22));
  let tagsSvg = '';
  (project.tags || []).slice(0, 3).forEach((tag) => {
    const tw = Math.max(58, Math.round(tag.length * 7.8 + 20));
    if (tagX + tw > W - 64) return;
    tagsSvg += `
    <rect x="${tagX}" y="138" width="${tw}" height="26" rx="6" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
    <text x="${tagX + tw / 2}" y="155" text-anchor="middle" font-size="11.5" font-weight="700" fill="${palette.secondaryText}">${esc(tag)}</text>`;
    tagX += tw + 10;
  });

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <g class="pj-in anim-reset">
    <rect x="28" y="25" width="14" height="14" rx="3.5" fill="${palette.squares[3]}"/>
    <text x="52" y="38" font-size="20" font-weight="700" fill="${palette.text}">${esc(project.name)}</text>
    ${barSvg}
    <text x="28" y="76" font-size="14" fill="${palette.secondaryText}">${esc(lines[0] || '')}</text>
    <text x="28" y="99" font-size="14" fill="${palette.secondaryText}">${esc(lines[1] || '')}</text>
    <line x1="28" y1="122" x2="${W - 28}" y2="122" stroke="${palette.border}" stroke-width="1"/>
    <!-- Language swatch -->
    <rect x="28" y="144" width="14" height="14" rx="3.5" fill="${project.languageColor || palette.squares[3]}"/>
    <text x="50" y="156" font-size="13.5" font-weight="700" fill="${palette.text}">${esc(project.language || 'Code')}</text>
    ${tagsSvg}
    <text x="${W - 28}" y="156" text-anchor="end" font-size="16" font-weight="700" fill="${palette.squares[3]}">-&gt;</text>
  </g>`;

  return { width: W, height: H, title: `${project.name} — ${project.description}`, styleCss, body };
}

// =========================================================================
// CARD 8: LINK BUTTON CARD (300 x 92)
// =========================================================================
function renderLinkCard({ link, index, palette }) {
  const W = 300;
  const H = 92;
  const icon = getIconMarkup(link.icon || link.label, 28, palette.squares[3]);
  const s = 2 + index * 3;
  const e = s + 6;
  const styleCss = `
@keyframes lkIn {
  0%, ${s}% { opacity: 0; transform: scale(0.92); }
  ${e}%, 89% { opacity: 1; transform: scale(1); }
  95%, 100% { opacity: 0; transform: scale(0.94); }
}
.lk-in { animation: lkIn ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="14" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <g class="lk-in anim-reset">
    <rect x="18" y="18" width="56" height="56" rx="12" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
    <g transform="translate(32, 32)">${icon}</g>
    <text x="90" y="42" font-size="17" font-weight="700" fill="${palette.text}">${esc(link.label)}</text>
    <text x="90" y="63" font-size="12.5" fill="${palette.secondaryText}">${esc(link.value || '')}</text>
  </g>
  <rect x="${W - 22}" y="14" width="8" height="8" rx="2" fill="${palette.squares[2]}"/>`;

  return { width: W, height: H, title: `${link.label} — ${link.value}`, styleCss, body };
}

// =========================================================================
// CARD 9: FOOTER (1280 x 106, git push origin main + square bar)
// =========================================================================
function renderFooterCard({ palette }) {
  const W = 1280;
  const H = 106;
  const count = 24;
  const sqSize = 18;
  const sqGap = 6;
  const barX = 356;
  const barY = 44;

  let styleCss = '';
  let squaresSvg = '';
  for (let i = 0; i < count; i++) {
    const s = 6 + (i / count) * 26; // 6% -> 32%
    const e = s + 2.5;
    const cs = 89 + (i / count) * 4;
    const ce = Math.min(98.5, cs + 2.5);
    const fill = palette.squares[Math.min(4, 1 + Math.floor((i / count) * 4))];
    styleCss += `
@keyframes ft_${i} {
  0%, ${s.toFixed(2)}% { fill: ${palette.squares[0]}; transform: scale(0.9); }
  ${(s + 1.2).toFixed(2)}% { fill: ${palette.squares[4]}; transform: scale(1.12); }
  ${e.toFixed(2)}%, ${cs.toFixed(2)}% { fill: ${fill}; transform: scale(1); }
  ${ce.toFixed(2)}%, 100% { fill: ${palette.squares[0]}; transform: scale(0.9); }
}
.ft_${i} { animation: ft_${i} ${CYCLE_SEC}s ease-out infinite; transform-box: fill-box; transform-origin: center; }`;

    squaresSvg += `<rect class="ft_${i} anim-reset" x="${barX + i * (sqSize + sqGap)}" y="${barY}" width="${sqSize}" height="${sqSize}" rx="4" fill="${fill}"/>`;
  }

  styleCss += `
@keyframes ftDone {
  0%, 33% { opacity: 0; transform: translateX(-8px); }
  38%, 88% { opacity: 1; transform: translateX(0); }
  94%, 100% { opacity: 0; transform: translateX(6px); }
}
.ft-done { animation: ftDone ${CYCLE_SEC}s ease-out infinite; }`;

  const body = `
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>
  <rect x="34" y="47" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
  <text x="58" y="59" font-size="16" font-weight="700" fill="${palette.text}">$ git push origin main</text>
  ${squaresSvg}
  <g class="ft-done anim-reset">
    <text x="${W - 38}" y="59" text-anchor="end" font-size="16" font-weight="700" fill="${palette.squares[3]}">Everything up-to-date</text>
  </g>`;

  return { width: W, height: H, title: 'git push origin main — Everything up-to-date', styleCss, body };
}

// =========================================================================
// README GENERATOR
// =========================================================================
function pictureTag(name, alt, width) {
  return `<picture>
    <source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg">
    <img alt="${esc(alt)}" src="./profile/cards/${name}-light.svg" width="${width}">
  </picture>`;
}

function generateReadme(config) {
  const projects = config.projects || [];
  const links = config.links || [];

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((p, offset) => {
      const idx = i + offset;
      return `<a href="${esc(p.url)}">
    ${pictureTag(`project-${idx}`, `${p.name}: ${p.description}`, '49%')}
  </a>`;
    });
    projectRows.push(`<p align="center">\n  ${pair.join('\n  ')}\n</p>`);
  }

  const linkRow = links
    .map(
      (l, idx) => `<a href="${esc(l.url)}">
    ${pictureTag(`link-${idx}`, `${l.label}: ${l.value}`, '23%')}
  </a>`
    )
    .join('\n  ');

  return `<p align="center">
  ${pictureTag('header', `${config.fullName} — ${config.role}`, '100%')}
</p>

<p align="center">
  ${pictureTag('about', `About ${config.fullName} as git log graph`, '100%')}
</p>

<p align="center">
  ${pictureTag('stack', `Tech stack: ${(config.stack || []).map((s) => s.name).join(', ')}`, '100%')}
</p>

<p align="center">
  ${pictureTag('stats', `${config.username} GitHub statistics`, '49%')}
  ${pictureTag('languages', `${config.username} top programming languages`, '49%')}
</p>

<p align="center">
  ${pictureTag('streak', `${config.username} GitHub contribution streak calendar`, '100%')}
</p>

<p align="center">
  ${pictureTag('projects-heading', 'Featured Projects', '100%')}
</p>

${projectRows.join('\n\n')}

<p align="center">
  ${linkRow}
</p>

<p align="center">
  ${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;
}

// =========================================================================
// MAIN
// =========================================================================
async function main() {
  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));

  let data;
  try {
    const raw = await fs.readFile(dataPath, 'utf8');
    data = JSON.parse(raw);
    console.log(`Loaded fetched GitHub data from ${path.relative(rootDir, dataPath)}`);
  } catch {
    data = buildSampleData(config.username);
    console.log('No profile/data/github.json found — rendering with clearly labeled Sample data.');
  }

  const [fontRegularBuf, fontBoldBuf, portrait] = await Promise.all([
    fs.readFile(FONT_REGULAR_PATH),
    fs.readFile(FONT_BOLD_PATH),
    buildPortraitGrid(config.photo),
  ]);

  await fs.mkdir(cardsDir, { recursive: true });

  const jobs = [];
  for (const mode of ['light', 'dark']) {
    const palette = config.theme[mode];

    jobs.push({ name: `header-${mode}.svg`, spec: renderHeaderCard({ config, portrait, palette, mode }) });
    jobs.push({ name: `about-${mode}.svg`, spec: renderAboutCard({ config, palette }) });
    jobs.push({ name: `stack-${mode}.svg`, spec: renderStackCard({ config, palette }) });
    jobs.push({ name: `stats-${mode}.svg`, spec: renderStatsCard({ data, palette }) });
    jobs.push({ name: `languages-${mode}.svg`, spec: renderLanguagesCard({ config, data, palette }) });
    jobs.push({ name: `streak-${mode}.svg`, spec: renderStreakCard({ data, palette, mode }) });
    jobs.push({ name: `projects-heading-${mode}.svg`, spec: renderProjectsHeadingCard({ config, palette }) });

    (config.projects || []).forEach((project, index) => {
      jobs.push({
        name: `project-${index}-${mode}.svg`,
        spec: renderProjectCard({ project, index, palette }),
      });
    });

    (config.links || []).forEach((link, index) => {
      jobs.push({
        name: `link-${index}-${mode}.svg`,
        spec: renderLinkCard({ link, index, palette }),
      });
    });

    jobs.push({ name: `footer-${mode}.svg`, spec: renderFooterCard({ palette }) });
  }

  await Promise.all(
    jobs.map(async ({ name, spec }) => {
      const fontCss = await buildFontFaceCss(fontRegularBuf, fontBoldBuf, spec.body);
      const svg = wrapSvg({ ...spec, fontCss });
      await fs.writeFile(path.join(cardsDir, name), svg, 'utf8');
    })
  );

  const readme = generateReadme(config);
  await fs.writeFile(readmePath, readme, 'utf8');

  console.log(`Rendered ${jobs.length} SVG cards to profile/cards/ and updated README.md`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
