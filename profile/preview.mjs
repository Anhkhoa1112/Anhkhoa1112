import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const config = JSON.parse(await fs.readFile(path.join(__dirname, 'config.json'), 'utf8'));
const PORT = Number(process.env.PORT) || 4173;

function stackHtml(mode) {
  const pic = (name, alt, width) =>
    `<img alt="${alt}" src="/profile/cards/${name}-${mode}.svg" style="width:${width};height:auto;display:inline-block;vertical-align:top;">`;

  const projects = config.projects || [];
  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((p, o) => {
      const idx = i + o;
      return `<a href="${p.url}" target="_blank" rel="noreferrer" style="width:49%;display:inline-block;">${pic(`project-${idx}`, p.name, '100%')}</a>`;
    });
    projectRows.push(`<div class="row pair">${pair.join('')}</div>`);
  }

  const links = (config.links || [])
    .map(
      (l, idx) =>
        `<a href="${l.url}" target="_blank" rel="noreferrer" style="width:23.5%;display:inline-block;">${pic(`link-${idx}`, l.label, '100%')}</a>`
    )
    .join('');

  return `
    <div class="row">${pic('header', 'Header', '100%')}</div>
    <div class="row">${pic('about', 'About', '100%')}</div>
    <div class="row">${pic('stack', 'Tech Stack', '100%')}</div>
    <div class="row pair">
      ${pic('stats', 'Stats', '49%')}
      ${pic('languages', 'Languages', '49%')}
    </div>
    <div class="row">${pic('streak', 'Streak', '100%')}</div>
    <div class="row">${pic('projects-heading', 'Projects Heading', '100%')}</div>
    ${projectRows.join('\n')}
    <div class="row links">${links}</div>
    <div class="row">${pic('footer', 'Footer', '100%')}</div>
  `;
}

function buildPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${config.username} — Profile README Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #1b1f24;
      color: #f0f6fc;
      padding: 24px 16px 48px;
    }
    header {
      max-width: 1840px;
      margin: 0 auto 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
    }
    header h1 { font-size: 18px; margin: 0; }
    header p { margin: 0; font-size: 13px; color: #8b949e; }
    .controls { display: flex; gap: 8px; }
    button {
      background: #21262d;
      color: #f0f6fc;
      border: 1px solid #30363d;
      border-radius: 6px;
      padding: 6px 12px;
      font-size: 13px;
      cursor: pointer;
    }
    button.active { background: #E1141A; border-color: #E1141A; }
    .grid {
      max-width: 1840px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
    }
    .grid.single { grid-template-columns: minmax(0, 896px); justify-content: center; }
    .pane {
      border-radius: 12px;
      padding: 24px;
      max-width: 896px;
      width: 100%;
      margin: 0 auto;
      border: 1px solid rgba(128,128,128,0.28);
    }
    .pane.light { background: #ffffff; color: #1f2328; }
    .pane.dark { background: #0d1117; color: #e6edf3; }
    .pane-label {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin: 0 0 14px;
      opacity: 0.7;
    }
    .row { margin-bottom: 12px; }
    .pair { display: flex; justify-content: space-between; align-items: stretch; gap: 0; }
    .links { display: flex; justify-content: space-between; align-items: stretch; gap: 0; }
    @media (max-width: 1100px) {
      .grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${config.username} — Animated SVG Profile README Preview</h1>
      <p>Showing light &amp; dark cards at GitHub README width (896px container).</p>
    </div>
    <div class="controls">
      <button id="btn-both" class="active" onclick="setMode('both')">Side by Side</button>
      <button id="btn-light" onclick="setMode('light')">Light Only</button>
      <button id="btn-dark" onclick="setMode('dark')">Dark Only</button>
    </div>
  </header>
  <main id="grid" class="grid">
    <section id="pane-light" class="pane light">
      <p class="pane-label">GitHub Light Mode (#ffffff)</p>
      ${stackHtml('light')}
    </section>
    <section id="pane-dark" class="pane dark">
      <p class="pane-label">GitHub Dark Mode (#0d1117)</p>
      ${stackHtml('dark')}
    </section>
  </main>
  <script>
    function setMode(m) {
      const grid = document.getElementById('grid');
      const light = document.getElementById('pane-light');
      const dark = document.getElementById('pane-dark');
      document.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      document.getElementById('btn-' + m).classList.add('active');
      if (m === 'both') {
        grid.className = 'grid';
        light.style.display = '';
        dark.style.display = '';
      } else if (m === 'light') {
        grid.className = 'grid single';
        light.style.display = '';
        dark.style.display = 'none';
      } else {
        grid.className = 'grid single';
        light.style.display = 'none';
        dark.style.display = '';
      }
    }
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(buildPage());
    return;
  }
  if (urlPath.startsWith('/profile/cards/') && urlPath.endsWith('.svg')) {
    const file = path.join(rootDir, urlPath.replace(/^\/+/, ''));
    if (!file.startsWith(path.join(__dirname, 'cards'))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    try {
      const svg = await fs.readFile(file);
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(svg);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}`);
});
