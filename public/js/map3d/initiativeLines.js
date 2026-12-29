// Initiative of the turn over the 3D view: a line from the general to each of his units, with Strategy − distance,
// then the die added to it, then the total. A unit without a general shows its die alone.
//   const lines = createInitiativeLines({ container, world, units, anchorOf, colorOf });
//   lines.show(rolls, ms)   rolls: [{ u, base, dist, d20, score }]
//   lines.update()          once per frame
//   lines.clear()
const CSS = `
.kb-init { position:absolute; inset:0; z-index:4; pointer-events:none; overflow:hidden; }
.kb-init svg { position:absolute; inset:0; width:100%; height:100%; }
.kb-init line { stroke-width:3; stroke-linecap:round; }
.kb-init line.ink { stroke:#000; stroke-width:7; }
.kb-init .tag { position:absolute; display:flex; align-items:center; gap:5px; padding:2px 8px; background:#fff; color:#000; border:3px solid #000;
  box-shadow:3px 3px 0 var(--c); font:900 13px var(--hud-body, sans-serif); white-space:nowrap; font-variant-numeric:tabular-nums; }
.kb-init .tag .die { padding:0 5px; background:var(--hud-red, #D8352A); color:#fff; }
.kb-init .tag.total { background:#000; color:#fff; font-size:18px; }
`;

export function createInitiativeLines({ container, world, units, anchorOf, colorOf }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'kb-init';
  root.hidden = true;
  container.appendChild(root);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  root.appendChild(svg);
  let rows = [], start = 0, length = 0;

  function clear() {
    rows = [];
    svg.replaceChildren();
    for (const el of [...root.querySelectorAll('.tag')]) el.remove();
    root.hidden = true;
  }

  function line(cls, color) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    if (cls) el.setAttribute('class', cls);
    if (color) el.setAttribute('stroke', color);
    svg.appendChild(el);
    return el;
  }

  function show(rolls, ms) {
    clear();
    const shown = units();
    for (const r of rolls || []) {
      const u = shown.find((x) => x.id === r.u);
      if (!u) continue;
      const general = r.dist ? shown.find((x) => x.isGeneral && x.playerId === u.playerId) : null;
      const color = colorOf(u.playerId);
      const tag = document.createElement('div');
      tag.className = 'tag';
      tag.style.setProperty('--c', color);
      root.appendChild(tag);
      rows.push({ r, u, general, tag, stage: -1, ink: general ? line('ink') : null, stroke: general ? line('', color) : null });
    }
    start = performance.now();
    length = ms;
    root.hidden = !rows.length;
  }

  // 0: Strategy − distance, 1: the die joins it, 2: the total
  function write(row, stage) {
    const { r, tag } = row;
    const die = `<span class="die">${r.d20}</span>`;
    tag.classList.toggle('total', stage === 2);
    if (stage === 2) tag.textContent = String(r.score);
    else if (r.base == null) tag.innerHTML = die;
    else if (stage === 1) tag.innerHTML = `${r.base} + ${die}`;
    else tag.textContent = r.dist ? `${r.base + r.dist} − ${r.dist}` : String(r.base);
    row.stage = stage;
  }

  function update() {
    if (!rows.length) return;
    const k = (performance.now() - start) / length;
    if (k >= 1) { clear(); return; }
    root.style.opacity = String(Math.min(1, (1 - k) * 8));
    const stage = k < 0.35 ? 0 : k < 0.65 ? 1 : 2;
    const grow = Math.min(1, k / 0.2);
    for (const row of rows) {
      if (row.stage !== stage) write(row, stage);
      const p = world.projectToScreen(anchorOf(row.u).clone());
      row.tag.style.display = p.visible ? '' : 'none';
      row.tag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, 6px)`;
      if (!row.general) continue;
      const g = world.projectToScreen(anchorOf(row.general).clone());
      const visible = p.visible && g.visible;
      for (const el of [row.ink, row.stroke]) {
        el.style.display = visible ? '' : 'none';
        el.setAttribute('x1', g.x);
        el.setAttribute('y1', g.y);
        el.setAttribute('x2', g.x + (p.x - g.x) * grow);
        el.setAttribute('y2', g.y + (p.y - g.y) * grow);
      }
    }
  }

  return { show, update, clear };
}
