import * as simpleIcons from 'simple-icons';

// Clean 24x24 line/stroke icons for tools not present in simple-icons
// (rendered with currentColor so they adapt to both light and dark cards)
const CUSTOM_ICONS = {
  csharp: {
    type: 'stroke',
    body: `<polygon points="12,2 21,7 21,17 12,22 3,17 3,7" stroke-width="1.8" stroke-linejoin="round" fill="none"/>
<path d="M10.5 9.6a3 3 0 1 0 0 4.8" stroke-width="1.9" stroke-linecap="round" fill="none"/>
<path d="M14.2 9.2l-.7 5.6M16.8 9.2l-.7 5.6M12.8 11h4.6M12.5 13.1h4.6" stroke-width="1.4" stroke-linecap="round" fill="none"/>`,
  },
  java: {
    type: 'stroke',
    body: `<path d="M5 11h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5v-4z" stroke-width="1.8" stroke-linejoin="round" fill="none"/>
<path d="M16 12h2a2.2 2.2 0 0 1 0 4.4h-2" stroke-width="1.8" stroke-linecap="round" fill="none"/>
<path d="M4 21h13" stroke-width="1.8" stroke-linecap="round" fill="none"/>
<path d="M8.5 8c0-1.6 1.8-1.6 1.8-3.4M12.5 8c0-1.6 1.8-1.6 1.8-3.4" stroke-width="1.6" stroke-linecap="round" fill="none"/>`,
  },
  sqlserver: {
    type: 'stroke',
    body: `<ellipse cx="12" cy="6" rx="7.5" ry="3" stroke-width="1.8" fill="none"/>
<path d="M4.5 6v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6" stroke-width="1.8" fill="none"/>
<path d="M4.5 12v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6" stroke-width="1.8" fill="none"/>
<rect x="8.5" y="10.2" width="2.2" height="2.2" rx="0.4" fill="currentColor" stroke="none"/>
<rect x="13.3" y="10.2" width="2.2" height="2.2" rx="0.4" fill="currentColor" stroke="none"/>`,
  },
  aiven: {
    type: 'stroke',
    body: `<path d="M6.8 18h10.4a4.2 4.2 0 0 0 .8-8.32A5.5 5.5 0 0 0 7.2 8.2a3.8 3.8 0 0 0-.4 9.8z" stroke-width="1.8" stroke-linejoin="round" fill="none"/>
<rect x="10.5" y="11" width="3" height="3" rx="0.5" fill="currentColor" stroke="none"/>`,
  },
  mail: {
    type: 'stroke',
    body: `<rect x="3" y="5" width="18" height="14" rx="2" stroke-width="1.8" fill="none"/>
<path d="M3.8 6.4L12 13l8.2-6.6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  },
  linkedin: {
    type: 'stroke',
    body: `<rect x="3" y="3" width="18" height="18" rx="3" stroke-width="1.8" fill="none"/>
<rect x="7" y="10" width="2.2" height="7" rx="0.4" fill="currentColor" stroke="none"/>
<rect x="7" y="6.8" width="2.2" height="2.2" rx="0.5" fill="currentColor" stroke="none"/>
<path d="M11.8 17v-7h2v1.2c.6-.9 1.6-1.4 2.8-1.4 2 0 3.2 1.3 3.2 3.6V17h-2.2v-3.2c0-1.2-.5-1.9-1.6-1.9-1.1 0-2 .8-2 2.1V17h-2.2z" fill="currentColor" stroke="none"/>`,
  },
  efcore: {
    type: 'stroke',
    body: `<rect x="4" y="4" width="6" height="6" rx="1" stroke-width="1.8" fill="none"/>
<rect x="14" y="4" width="6" height="6" rx="1" stroke-width="1.8" fill="none"/>
<rect x="9" y="14" width="6" height="6" rx="1" stroke-width="1.8" fill="none"/>
<path d="M10 7h4M7 10v2l5 2M17 10v2l-5 2" stroke-width="1.6" stroke-linecap="round" fill="none"/>`,
  },
  fallback: {
    type: 'stroke',
    body: `<rect x="4" y="4" width="7" height="7" rx="1.2" stroke-width="1.8" fill="none"/>
<rect x="13" y="4" width="7" height="7" rx="1.2" stroke-width="1.8" fill="none"/>
<rect x="4" y="13" width="7" height="7" rx="1.2" stroke-width="1.8" fill="none"/>
<rect x="13" y="13" width="7" height="7" rx="1.2" fill="currentColor" stroke="none"/>`,
  },
};

// Map common alias slugs to simple-icons export names
const SIMPLE_ICON_ALIASES = {
  nodejs: 'siNodedotjs',
  'node.js': 'siNodedotjs',
  js: 'siJavascript',
  javascript: 'siJavascript',
  ts: 'siTypescript',
  typescript: 'siTypescript',
  '.net': 'siDotnet',
  dotnet: 'siDotnet',
  csharp: null,
  'c#': null,
  java: null,
  springboot: 'siSpringboot',
  'spring-boot': 'siSpringboot',
  sqlserver: null,
  aiven: null,
  linkedin: null,
  mail: null,
  email: 'siGmail',
  gmail: 'siGmail',
  github: 'siGithub',
  instagram: 'siInstagram',
  git: 'siGit',
  docker: 'siDocker',
  mysql: 'siMysql',
  redis: 'siRedis',
  neo4j: 'siNeo4j',
  githubactions: 'siGithubactions',
  jsonwebtokens: 'siJsonwebtokens',
  jwt: 'siJsonwebtokens',
  swagger: 'siSwagger',
  railway: 'siRailway',
  postgresql: 'siPostgresql',
  sqlite: 'siSqlite',
  mongodb: 'siMongodb',
  python: 'siPython',
  react: 'siReact',
  nextjs: 'siNextdotjs',
  tailwindcss: 'siTailwindcss',
  linux: 'siLinux',
  postman: 'siPostman',
};

export function getIconMarkup(slug, size, color) {
  const key = String(slug || '').toLowerCase().trim();
  let siKey = SIMPLE_ICON_ALIASES[key];
  if (siKey === undefined) {
    siKey = 'si' + key.charAt(0).toUpperCase() + key.slice(1).replace(/[^a-z0-9]/gi, '');
  }

  const icon = siKey ? simpleIcons[siKey] : null;
  if (icon && icon.path) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" xmlns="http://www.w3.org/2000/svg"><path d="${icon.path}"/></svg>`;
  }

  const custom = CUSTOM_ICONS[key] || CUSTOM_ICONS.fallback;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" color="${color}" stroke="${color}" fill="none" xmlns="http://www.w3.org/2000/svg">${custom.body}</svg>`;
}

// Crisp 5x7 bitmap pixel font for A-Z, 0-9, -, ., space
export const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// Deterministic Mulberry32 PRNG
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
