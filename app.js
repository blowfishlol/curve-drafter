// ── Constants & state ────────────────────────────────────────
const N = 100; // series size — make configurable by changing this

let curves    = [];    // { id, name, data, minV, maxV, type, sources, op, pos }
let drawData  = new Array(N).fill(null);
let drawPrev  = null;
let isDrawing = false;
let dragCard      = null;  // { id, el, ox, oy }
let dropTarget    = null;  // id of card currently hovered over during drag
let editingCurveId  = null; // id of created curve being edited
let editingMergedId = null; // id of merged curve being edited
let activeTab = 'draw';
let selectedOp = 'add';

// ── Utilities ────────────────────────────────────────────────
const uid   = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function fmt(n) {
  if (!isFinite(n)) return '—';
  const a = Math.abs(n);
  return a >= 10000 ? n.toExponential(1) : a === 0 ? '0' : n.toFixed(a < 1 ? 2 : a < 10 ? 1 : 0);
}

// ── Overlay helpers ──────────────────────────────────────────
function closeOv(id) { document.getElementById(id).classList.remove('open'); }

document.querySelectorAll('.overlay').forEach(ov => {
  let downOnBackdrop = false;
  ov.addEventListener('mousedown', e => { downOnBackdrop = e.target === ov; });
  ov.addEventListener('mouseup',   e => {
    if (downOnBackdrop && e.target === ov) ov.classList.remove('open');
    downOnBackdrop = false;
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelectorAll('.overlay.open').forEach(ov => ov.classList.remove('open'));
});

// ── Tab switching ────────────────────────────────────────────
function showTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((b, i) => b.classList.toggle('active', i === (tab === 'draw' ? 0 : 1)));
  document.getElementById('pane-draw').classList.toggle('active', tab === 'draw');
  document.getElementById('pane-paste').classList.toggle('active', tab === 'paste');
}

// ── Draw canvas ──────────────────────────────────────────────
const canvas = document.getElementById('draw-canvas');
const ctx    = canvas.getContext('2d');

function openCreate() {
  editingCurveId = null;
  drawData = new Array(N).fill(null);
  drawPrev = null;
  document.getElementById('c-name').value  = '';
  document.getElementById('c-paste').value = '';
  document.getElementById('c-min').value   = '0';
  document.getElementById('c-max').value   = '100';
  document.querySelector('#create-ov h2').textContent = 'New Curve';
  document.querySelector('#create-ov .btn-primary').textContent = 'Create Curve';
  showTab('draw');
  document.getElementById('create-ov').classList.add('open');
  requestAnimationFrame(() => { resizeCanvas(); paintCanvas(); });
  setTimeout(() => document.getElementById('c-name').focus(), 50);
}

function resizeCanvas() {
  const w = canvas.clientWidth;
  if (canvas.width !== w) { canvas.width = w; canvas.height = 150; }
}

function clearDraw() { drawData = new Array(N).fill(null); paintCanvas(); }
function fillZero()  { drawData = new Array(N).fill(0);    paintCanvas(); }

function getMinMax() {
  const lo = parseFloat(document.getElementById('c-min').value);
  const hi = parseFloat(document.getElementById('c-max').value);
  return [isNaN(lo) ? 0 : lo, isNaN(hi) ? 100 : hi];
}

function paintCanvas() {
  const w = canvas.width, h = canvas.height;
  const [minV, maxV] = getMinMax();
  const range = maxV - minV || 1;
  const toY = v => h - ((v - minV) / range) * h;

  ctx.fillStyle = '#0a0a16';
  ctx.fillRect(0, 0, w, h);

  // Grid
  ctx.strokeStyle = '#17172a';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const gy = (i / 4) * h;
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    const gx = (i / 4) * w;
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
  }

  // Zero line
  if (minV < 0 && maxV > 0) {
    ctx.strokeStyle = '#22224a';
    ctx.setLineDash([4, 4]);
    const zy = toY(0);
    ctx.beginPath(); ctx.moveTo(0, zy); ctx.lineTo(w, zy); ctx.stroke();
    ctx.setLineDash([]);
  }

  // Axis labels
  ctx.fillStyle = '#28285060';
  ctx.font = '10px system-ui';
  ctx.textAlign = 'left';
  ctx.fillText(fmt(maxV), 4, 12);
  ctx.fillText(fmt(minV), 4, h - 4);

  // Drawn points
  const pts = [];
  for (let i = 0; i < N; i++) {
    if (drawData[i] !== null) pts.push({ x: (i / (N - 1)) * w, y: toY(drawData[i]) });
  }
  if (pts.length === 0) return;

  ctx.strokeStyle = '#e94560';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap  = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();

  if (pts.length === 1) {
    ctx.fillStyle = '#e94560';
    ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, 3, 0, Math.PI * 2); ctx.fill();
  }
}

function canvasXY(e) {
  const r = canvas.getBoundingClientRect();
  const cx = e.touches ? e.touches[0].clientX : e.clientX;
  const cy = e.touches ? e.touches[0].clientY : e.clientY;
  return { x: (cx - r.left) * (canvas.width / r.width), y: (cy - r.top) * (canvas.height / r.height) };
}

function applyStroke(from, to) {
  const w = canvas.width, h = canvas.height;
  const [minV, maxV] = getMinMax();
  const range = maxV - minV || 1;
  const xi1 = clamp(Math.round((from.x / w) * (N - 1)), 0, N - 1);
  const xi2 = clamp(Math.round((to.x   / w) * (N - 1)), 0, N - 1);
  const v1  = minV + (1 - clamp(from.y / h, 0, 1)) * range;
  const v2  = minV + (1 - clamp(to.y   / h, 0, 1)) * range;
  const lo  = Math.min(xi1, xi2), hi = Math.max(xi1, xi2);
  for (let i = lo; i <= hi; i++) {
    const t = hi === lo ? 0 : (i - lo) / (hi - lo);
    drawData[i] = xi1 <= xi2 ? v1 + t * (v2 - v1) : v2 + (1 - t) * (v1 - v2);
  }
}

canvas.addEventListener('mousedown', e => {
  isDrawing = true; drawPrev = canvasXY(e);
  applyStroke(drawPrev, drawPrev); paintCanvas();
});
canvas.addEventListener('mousemove', e => {
  if (!isDrawing) return;
  const cur = canvasXY(e); applyStroke(drawPrev, cur); drawPrev = cur; paintCanvas();
});
window.addEventListener('mouseup', () => { isDrawing = false; drawPrev = null; });

document.getElementById('c-min').addEventListener('input', paintCanvas);
document.getElementById('c-max').addEventListener('input', paintCanvas);

// ── Create curve ─────────────────────────────────────────────
function fillNulls(arr) {
  let last = null;
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] !== null) last = arr[i]; else if (last !== null) arr[i] = last;
  }
  last = null;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] !== null) last = arr[i]; else arr[i] = last ?? 0;
  }
  return arr;
}

function createCurve() {
  const name = document.getElementById('c-name').value.trim();
  if (!name) { alert('Please enter a curve name.'); return; }

  let data;
  if (activeTab === 'draw') {
    if (drawData.every(v => v === null)) { alert('Please draw a curve on the canvas.'); return; }
    data = fillNulls(drawData.slice());
  } else {
    const raw = document.getElementById('c-paste').value.trim();
    if (!raw) { alert('Please paste some numbers.'); return; }
    const nums = raw.split('\n').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
    if (!nums.length) { alert('No valid numbers found.'); return; }
    data = nums.slice(0, N);
    const last = data[data.length - 1];
    while (data.length < N) data.push(last);
  }

  if (editingCurveId) {
    const curve = curves.find(c => c.id === editingCurveId);
    if (curve) {
      curve.name = name;
      curve.data = data;
      curve.minV = Math.min(...data);
      curve.maxV = Math.max(...data);
      updateCard(curve);
      recomputeDependents(curve.id);
    }
    editingCurveId = null;
  } else {
    addCurve({
      id: uid(), name, data,
      minV: Math.min(...data), maxV: Math.max(...data),
      type: 'created', sources: [], op: null,
      pos: randomPos()
    });
  }
  closeOv('create-ov');
}

// ── Merge ────────────────────────────────────────────────────
function openMerge(preSelected = [], editId = null) {
  editingMergedId = editId;
  const existing = editId ? curves.find(c => c.id === editId) : null;

  document.getElementById('m-name').value = existing?.name ?? '';
  // Exclude the curve being edited from the source list to prevent self-reference
  document.getElementById('m-list').innerHTML = curves
    .filter(c => c.id !== editId)
    .map(c => `
      <div class="cli">
        <input type="checkbox" id="mc-${c.id}" data-id="${c.id}"
          ${(preSelected.includes(c.id) || existing?.sources.includes(c.id)) ? 'checked' : ''}>
        <label for="mc-${c.id}">${c.name}</label>
      </div>`).join('');

  const op = existing?.op ?? 'add';
  document.querySelectorAll('.op-btn').forEach(b => b.classList.toggle('active', b.dataset.op === op));
  selectedOp = op;

  document.querySelector('#merge-ov h2').textContent = existing ? 'Edit Merged Curve' : 'Merge Curves';
  document.querySelector('#merge-ov .btn-primary').textContent = existing ? 'Save Changes' : 'Create Merged Curve';

  document.getElementById('merge-ov').classList.add('open');
  setTimeout(() => document.getElementById('m-name').focus(), 50);
}

document.getElementById('op-grid').addEventListener('click', e => {
  const btn = e.target.closest('.op-btn');
  if (!btn) return;
  document.querySelectorAll('.op-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  selectedOp = btn.dataset.op;
});

function computeMerge(srcs, op) {
  const data = new Array(N);
  for (let i = 0; i < N; i++) {
    const vals = srcs.map(c => c.data[i]);
    switch (op) {
      case 'add':      data[i] = vals.reduce((a, b) => a + b, 0); break;
      case 'subtract': data[i] = vals.reduce((a, b) => a - b); break;
      case 'multiply': data[i] = vals.reduce((a, b) => a * b, 1); break;
      case 'average':  data[i] = vals.reduce((a, b) => a + b, 0) / vals.length; break;
      case 'min':      data[i] = Math.min(...vals); break;
      case 'max':      data[i] = Math.max(...vals); break;
    }
  }
  return data;
}

function doMerge() {
  const name = document.getElementById('m-name').value.trim();
  if (!name) { alert('Please enter a name.'); return; }
  const checked = [...document.querySelectorAll('#m-list input:checked')];
  if (checked.length < 2) { alert('Select at least 2 curves.'); return; }
  const sourceIds = checked.map(el => el.dataset.id);
  const srcs = sourceIds.map(id => curves.find(c => c.id === id));
  const data = computeMerge(srcs, selectedOp);

  if (editingMergedId) {
    const curve = curves.find(c => c.id === editingMergedId);
    if (curve) {
      curve.name = name;
      curve.sources = sourceIds;
      curve.op = selectedOp;
      curve.data = data;
      curve.minV = Math.min(...data);
      curve.maxV = Math.max(...data);
      updateCard(curve);
      recomputeDependents(curve.id);
      renderArrows();
    }
    editingMergedId = null;
  } else {
    addCurve({
      id: uid(), name, data,
      minV: Math.min(...data), maxV: Math.max(...data),
      type: 'merged', sources: sourceIds, op: selectedOp,
      pos: randomPos()
    });
  }
  closeOv('merge-ov');
}

// ── Board ────────────────────────────────────────────────────
function randomPos() {
  const b = document.getElementById('board');
  return {
    x: 40 + Math.random() * Math.max(0, b.clientWidth  - 240),
    y: 40 + Math.random() * Math.max(0, b.clientHeight - 180)
  };
}

function addCurve(curve) {
  curves.push(curve);
  renderCard(curve);
  renderArrows();
  document.getElementById('merge-btn').disabled = curves.length < 2;
  document.getElementById('empty').style.display = 'none';
}

const OP_SYM = { add: '+', subtract: '−', multiply: '×', average: 'avg', min: 'min', max: 'max' };

// ── Edit & Delete ─────────────────────────────────────────────
function editCurve(id) {
  const curve = curves.find(c => c.id === id);
  if (!curve) return;
  if (curve.type === 'merged') {
    openMerge([], id);
    return;
  }
  // Pre-fill create modal with existing data
  editingCurveId = id;
  drawData = curve.data.slice();
  drawPrev = null;
  document.getElementById('c-name').value  = curve.name;
  document.getElementById('c-paste').value = curve.data.join('\n');
  document.getElementById('c-min').value   = String(curve.minV);
  document.getElementById('c-max').value   = String(curve.maxV);
  document.querySelector('#create-ov h2').textContent = 'Edit Curve';
  document.querySelector('#create-ov .btn-primary').textContent = 'Save Changes';
  showTab('draw');
  document.getElementById('create-ov').classList.add('open');
  requestAnimationFrame(() => { resizeCanvas(); paintCanvas(); });
  setTimeout(() => document.getElementById('c-name').focus(), 50);
}

function updateCard(curve) {
  const el = document.getElementById(`card-${curve.id}`);
  if (!el) return;
  el.querySelector('.card-name').textContent = curve.name;
  el.querySelector('.card-name').title = curve.name;
  el.querySelector('.card-chart').innerHTML = sparklineSVG(curve.data, 180, 52);
  const spans = el.querySelectorAll('.card-meta span');
  spans[0].textContent = fmt(curve.minV);
  spans[2].textContent = fmt(curve.maxV);
  if (curve.type === 'merged') {
    const parts = curve.sources.map(sid => curves.find(c => c.id === sid)?.name ?? '?');
    const f = el.querySelector('.card-formula');
    if (f) f.textContent = parts.join(` ${OP_SYM[curve.op] ?? curve.op} `);
  }
}

function recomputeDependents(id) {
  curves.filter(c => c.type === 'merged' && c.sources.includes(id)).forEach(merged => {
    const srcs = merged.sources.map(sid => curves.find(c => c.id === sid)).filter(Boolean);
    if (srcs.length < 2) return;
    merged.data = computeMerge(srcs, merged.op);
    merged.minV = Math.min(...merged.data);
    merged.maxV = Math.max(...merged.data);
    updateCard(merged);
    recomputeDependents(merged.id);
  });
}

function getDependents(id) {
  const deps = [];
  function collect(cid) {
    curves.filter(c => c.type === 'merged' && c.sources.includes(cid)).forEach(c => {
      if (!deps.includes(c.id)) { deps.push(c.id); collect(c.id); }
    });
  }
  collect(id);
  return deps;
}

function deleteCurve(id) {
  const curve = curves.find(c => c.id === id);
  if (!curve) return;
  const deps = getDependents(id);
  if (deps.length > 0) {
    const names = deps.map(did => curves.find(c => c.id === did)?.name).join(', ');
    if (!confirm(`Deleting "${curve.name}" will also delete: ${names}.\n\nContinue?`)) return;
  }
  [...deps, id].forEach(did => {
    curves.splice(curves.findIndex(c => c.id === did), 1);
    document.getElementById(`card-${did}`)?.remove();
  });
  renderArrows();
  document.getElementById('merge-btn').disabled = curves.length < 2;
  if (curves.length === 0) document.getElementById('empty').style.display = '';
}

function sparklineSVG(data, w, h) {
  if (!data || data.length < 2) return '';
  const minV  = Math.min(...data), maxV = Math.max(...data);
  const range = maxV - minV || 1;
  const pad   = 2;
  const sx = i => ((i / (data.length - 1)) * w).toFixed(2);
  const sy = v => (h - pad - ((v - minV) / range) * (h - 2 * pad)).toFixed(2);
  const pts   = data.map((v, i) => `${sx(i)},${sy(v)}`).join(' ');
  const baseY = minV >= 0 ? h - pad : maxV <= 0 ? pad : parseFloat(sy(0));
  return `<polygon points="${sx(0)},${baseY} ${pts} ${sx(data.length - 1)},${baseY}" fill="rgba(233,69,96,.18)" stroke="none"/>
<polyline points="${pts}" fill="none" stroke="#e94560" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`;
}

function renderCard(curve) {
  const board = document.getElementById('board');
  const el = document.createElement('div');
  el.className = 'card';
  el.id = `card-${curve.id}`;
  el.style.left = `${curve.pos.x}px`;
  el.style.top  = `${curve.pos.y}px`;

  const badgeClass = curve.type === 'merged' ? 'badge-m' : 'badge-c';
  const badgeLabel = curve.type === 'merged' ? 'Merged' : 'Curve';

  let formula = '';
  if (curve.type === 'merged') {
    const parts = curve.sources.map(id => curves.find(c => c.id === id)?.name ?? '?');
    formula = `<div class="card-formula">${parts.join(` ${OP_SYM[curve.op] ?? curve.op} `)}</div>`;
  }

  el.innerHTML = `
    <div class="card-actions">
      <button class="card-act" title="Edit">✏</button>
      <button class="card-act del" title="Delete">✕</button>
    </div>
    <div class="card-head">
      <span class="badge ${badgeClass}">${badgeLabel}</span>
      <div class="card-name" title="${curve.name}">${curve.name}</div>
    </div>
    <div class="card-body">
      <svg class="card-chart" viewBox="0 0 180 52" preserveAspectRatio="none">
        ${sparklineSVG(curve.data, 180, 52)}
      </svg>
      <div class="card-meta">
        <span>${fmt(curve.minV)}</span>
        <span style="color:var(--dim)">${N} pts</span>
        <span>${fmt(curve.maxV)}</span>
      </div>
      ${formula}
    </div>`;

  el.querySelector('.card-act:not(.del)').addEventListener('click',  e => { e.stopPropagation(); editCurve(curve.id); });
  el.querySelector('.card-act.del').addEventListener('click',        e => { e.stopPropagation(); deleteCurve(curve.id); });
  el.querySelectorAll('.card-act').forEach(btn => btn.addEventListener('mousedown', e => e.stopPropagation()));

  el.addEventListener('mousedown', e => {
    e.preventDefault();
    dragCard = { id: curve.id, el, ox: e.clientX - curve.pos.x, oy: e.clientY - curve.pos.y };
    el.classList.add('dragging');
  });

  board.appendChild(el);
}

// ── Drag on board ────────────────────────────────────────────
const board = document.getElementById('board');

board.addEventListener('mousemove', e => {
  if (!dragCard) return;
  const curve = curves.find(c => c.id === dragCard.id);
  if (!curve) return;
  curve.pos.x = Math.max(0, e.clientX - dragCard.ox);
  curve.pos.y = Math.max(0, e.clientY - dragCard.oy);
  dragCard.el.style.left = `${curve.pos.x}px`;
  dragCard.el.style.top  = `${curve.pos.y}px`;
  renderArrows();

  // Detect drop target: check if dragged card's center is inside another card
  const dr = dragCard.el.getBoundingClientRect();
  const cx = dr.left + dr.width / 2;
  const cy = dr.top  + dr.height / 2;
  const prev = dropTarget;
  dropTarget = null;
  for (const c of curves) {
    if (c.id === dragCard.id) continue;
    const r = document.getElementById(`card-${c.id}`)?.getBoundingClientRect();
    if (r && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
      dropTarget = c.id;
      break;
    }
  }
  if (prev !== dropTarget) {
    if (prev)        document.getElementById(`card-${prev}`)?.classList.remove('drop-target');
    if (dropTarget)  document.getElementById(`card-${dropTarget}`)?.classList.add('drop-target');
  }
});

function stopDrag() {
  if (!dragCard) return;
  dragCard.el.classList.remove('dragging');
  if (dropTarget) {
    document.getElementById(`card-${dropTarget}`)?.classList.remove('drop-target');
    const ids = [dragCard.id, dropTarget];
    dragCard = null; dropTarget = null;
    openMerge(ids);
  } else {
    dragCard = null; dropTarget = null;
  }
}
board.addEventListener('mouseup', stopDrag);
window.addEventListener('mouseup', stopDrag);

// ── Arrows ───────────────────────────────────────────────────
function renderArrows() {
  const svg = document.getElementById('board-svg');
  [...svg.children].forEach(el => { if (el.tagName !== 'defs') svg.removeChild(el); });

  const br = board.getBoundingClientRect();

  // Returns the point where the line from el's center toward (toX, toY) exits el's border.
  function edgePoint(el, toX, toY) {
    const r  = el.getBoundingClientRect();
    const cx = r.left - br.left + r.width  / 2;
    const cy = r.top  - br.top  + r.height / 2;
    const hw = r.width / 2, hh = r.height / 2;
    const dx = toX - cx, dy = toY - cy;
    if (dx === 0 && dy === 0) return { x: cx, y: cy + hh, side: 'bottom' };

    let side, t;
    if (Math.abs(dy) * hw > Math.abs(dx) * hh) {
      side = dy > 0 ? 'bottom' : 'top';
      t = hh / Math.abs(dy);
    } else {
      side = dx > 0 ? 'right' : 'left';
      t = hw / Math.abs(dx);
    }
    return { x: cx + dx * t, y: cy + dy * t, side };
  }

  // Returns a bezier control point that bends the curve out perpendicular to the exit side.
  function cp(pt, dist) {
    const offsets = { right: [dist, 0], left: [-dist, 0], bottom: [0, dist], top: [0, -dist] };
    const [ox, oy] = offsets[pt.side];
    return { x: pt.x + ox, y: pt.y + oy };
  }

  curves.filter(c => c.type === 'merged').forEach(merged => {
    const tEl = document.getElementById(`card-${merged.id}`);
    if (!tEl) return;
    const tr  = tEl.getBoundingClientRect();
    const tcx = tr.left - br.left + tr.width  / 2;
    const tcy = tr.top  - br.top  + tr.height / 2;

    merged.sources.forEach(srcId => {
      const sEl = document.getElementById(`card-${srcId}`);
      if (!sEl) return;
      const sr  = sEl.getBoundingClientRect();
      const scx = sr.left - br.left + sr.width  / 2;
      const scy = sr.top  - br.top  + sr.height / 2;

      const src  = edgePoint(sEl, tcx, tcy);
      const tgt  = edgePoint(tEl, scx, scy);
      const dist = Math.max(40, Math.hypot(tgt.x - src.x, tgt.y - src.y) * 0.4);
      const c1   = cp(src, dist);
      const c2   = cp(tgt, dist);

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M ${src.x} ${src.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${tgt.x} ${tgt.y}`);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', '#4a4aaa');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-dasharray', '6 3');
      path.setAttribute('marker-end', 'url(#arr)');
      svg.appendChild(path);
    });
  });
}
