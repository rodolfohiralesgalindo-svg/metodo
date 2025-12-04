// Consolidated script: UI, canvas drawing and MathJax formula rendering
// Modelo de datos
let nodes = [];
let bars = [];
let loads = [];
let nextDofNumber = 1; // contador incremental para dofX y dofY

// selectores (esperan que existan en `index.html`)
const nodeX = document.getElementById('nodeX');
const nodeY = document.getElementById('nodeY');
const nodeSupport = document.getElementById('nodeSupport');
const addNodeBtn = document.getElementById('addNode');
const nodeListEl = document.getElementById('nodeList');
const barFrom = document.getElementById('barFrom');
const barTo = document.getElementById('barTo');
const addBarBtn = document.getElementById('addBar');
const barArea = document.getElementById('barArea');
const barListEl = document.getElementById('barList');
const loadX = document.getElementById('loadX');
const loadY = document.getElementById('loadY');
const loadValue = document.getElementById('loadValue');
const loadDir = document.getElementById('loadDir');
const addLoadBtn = document.getElementById('addLoad');
const loadListEl = document.getElementById('loadList');
const canvas = document.getElementById('canvas');
const ctx = canvas ? canvas.getContext('2d') : null;
const statusEl = document.getElementById('status');

// util ids
function nextId(coll) { return coll.length ? Math.max(...coll.map(c => c.id)) + 1 : 1 }

// UI helpers
function updateNodeSelects() {
  if (!barFrom || !barTo) return;
  barFrom.innerHTML = '';
  barTo.innerHTML = '';
  nodes.forEach(n => {
    const o1 = document.createElement('option'); o1.value = n.id; o1.text = `${n.name} (${n.x},${n.y})`; barFrom.appendChild(o1);
    const o2 = document.createElement('option'); o2.value = n.id; o2.text = `${n.name} (${n.x},${n.y})`; barTo.appendChild(o2);
  });
  renderNodeList(); renderBarList(); renderLoadList();
}

// Nombre por defecto A,B,C...
function formatName() {
  const used = new Set(nodes.map(n => n.name));
  for (let i = 1; i <= 26; i++) {
    const letter = String.fromCharCode(64 + i);
    if (!used.has(letter)) return letter;
  }
  let i = 1; while (used.has('N' + i)) i++;
  return 'N' + i;
}

// Render lists
function renderNodeList() {
  if (!nodeListEl) return;
  nodeListEl.innerHTML = '';
  if (!nodes.length) { nodeListEl.innerHTML = '<div class="muted">No hay nodos</div>'; return }
  nodes.forEach(n => {
    const r = document.createElement('div'); r.className = 'list-item';
    const reactionsCount = getSupportReactions(n.supportType).length;
    const left = document.createElement('div');
    left.innerHTML = `${n.name} — (${n.x},${n.y}) ${n.supportType !== 'none' ? '· ' + n.supportType : ''}${reactionsCount ? ` · R=${reactionsCount}` : ''}` +
      `<div style=\"margin-top:6px; display:flex; gap:6px; align-items:center; flex-wrap:wrap\">\n` +
      `<label style=\"font-size:11px;color:#444;display:flex;align-items:center;gap:4px\">dofX:<input class='dof-input' data-node='${n.id}' data-axis='x' type='number' value='${n.dofX ?? ''}' style='width:54px;padding:4px 6px;border:1px solid #d0d7de;border-radius:4px' /></label>` +
      `<label style=\"font-size:11px;color:#444;display:flex;align-items:center;gap:4px\">dofY:<input class='dof-input' data-node='${n.id}' data-axis='y' type='number' value='${n.dofY ?? ''}' style='width:54px;padding:4px 6px;border:1px solid #d0d7de;border-radius:4px' /></label>` +
      `</div>`;
    const actions = document.createElement('div');
    const del = document.createElement('button'); del.textContent = 'Eliminar'; del.className = 'ghost'; del.style.marginLeft = '6px';
    del.addEventListener('click', () => { if (confirm('Eliminar nodo? se eliminarán barras asociadas')) deleteNode(n.id) });
    actions.appendChild(del);
    r.appendChild(left); r.appendChild(actions); nodeListEl.appendChild(r);
  })
  // listeners para edición de dof
  nodeListEl.querySelectorAll('input.dof-input').forEach(inp => {
    inp.addEventListener('change', () => {
      const nodeId = Number(inp.getAttribute('data-node')); const axis = inp.getAttribute('data-axis');
      const node = nodes.find(x => x.id === nodeId); if (!node) return;
      const val = Number(inp.value); if (Number.isNaN(val)) return;
      if (axis === 'x') node.dofX = val; else node.dofY = val;
      draw();
    });
  });
}

function renderBarList() {
  if (!barListEl) return;
  barListEl.innerHTML = ''; if (!bars.length) { barListEl.innerHTML = '<div class="muted">No hay barras</div>'; return }
  bars.forEach(b => {
    const r = document.createElement('div'); r.className = 'list-item';
    const left = document.createElement('div');
    const n1 = nodes.find(n => n.id === b.from); const n2 = nodes.find(n => n.id === b.to);
    left.textContent = `${b.label} — ${n1 ? n1.name : '?'} ↔ ${n2 ? n2.name : '?'} · A=${b.area}`;
    const actions = document.createElement('div');
    const del = document.createElement('button'); del.textContent = 'Eliminar'; del.className = 'ghost'; del.addEventListener('click', () => { bars = bars.filter(x => x.id !== b.id); updateNodeSelects(); draw(); renderFormulas(); });
    actions.appendChild(del); r.appendChild(left); r.appendChild(actions); barListEl.appendChild(r);
  })
}

function renderLoadList() {
  if (!loadListEl) return;
  loadListEl.innerHTML = ''; if (!loads.length) { loadListEl.innerHTML = '<div class="muted">No hay cargas</div>'; return }
  loads.forEach(l => {
    const r = document.createElement('div'); r.className = 'list-item';
    const left = document.createElement('div'); left.textContent = `(${l.x},${l.y}) · ${l.value} kN · ${l.dir}`;
    const actions = document.createElement('div'); const del = document.createElement('button'); del.textContent = 'Eliminar'; del.className = 'ghost'; del.addEventListener('click', () => { loads = loads.filter(x => x.id !== l.id); draw(); renderLoadList(); renderFormulas(); });
    actions.appendChild(del); r.appendChild(left); r.appendChild(actions); loadListEl.appendChild(r);
  })
  // actualizar select para usar en cálculo de esfuerzo
  updateLoadSelectForStress();

  // Controles de guardar/cargar dentro de la sección de Cargas
  const controls = document.createElement('div');
  controls.style.marginTop = '10px';
  controls.innerHTML = `
    <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap">
      <button id="saveWorkspace" class="ghost">Guardar</button>
      <button id="loadWorkspace" class="ghost">Cargar último</button>
      <span class="muted" style="font-size:12px">Historial guardado</span>
    </div>
    <div id="saveHistory" style="margin-top:8px; display:flex; flex-direction:column; gap:6px"></div>
  `;
  loadListEl.appendChild(controls);
  // Enlazar acciones
  const saveBtn = controls.querySelector('#saveWorkspace');
  const loadBtn = controls.querySelector('#loadWorkspace');
  if (saveBtn) saveBtn.addEventListener('click', saveWorkspace);
  if (loadBtn) loadBtn.addEventListener('click', () => loadWorkspaceFromHistory());
  renderSaveHistory();
}

// Poblar select de cargas para la sección de cálculo de esfuerzo
function updateLoadSelectForStress() {
  const sel = document.getElementById('loadSelectForStress');
  if (!sel) return;
  sel.innerHTML = '';
  if (!loads.length) {
    const opt = document.createElement('option'); opt.value = ''; opt.text = '— No hay cargas —'; sel.appendChild(opt); return;
  }
  loads.forEach(l => {
    const opt = document.createElement('option'); opt.value = l.id;
    opt.text = `Carga ${l.id} — (${l.x},${l.y}) · ${l.value} kN · ${l.dir}`;
    sel.appendChild(opt);
  });
}

// CRUD
function addNode() {
  const x = Number(nodeX.value); const y = Number(nodeY.value);
  if (Number.isNaN(x) || Number.isNaN(y)) { alert('Introduce coordenadas válidas'); return }
  const id = nextId(nodes); const name = formatName();
  nodes.push({ id, name, x, y, supportType: nodeSupport.value, dofX: nextDofNumber++, dofY: nextDofNumber++ }); nodeX.value = ''; nodeY.value = '';
  updateNodeSelects(); draw(); renderFormulas();
}

function deleteNode(id) {
  nodes = nodes.filter(n => n.id !== id); bars = bars.filter(b => b.from !== id && b.to !== id); updateNodeSelects(); draw(); renderFormulas();
}

function addBar() {
  const from = Number(barFrom.value); const to = Number(barTo.value); const area = Number(barArea.value) || 1;
  if (!from || !to || from === to) { alert('Selecciona dos nodos diferentes'); return }
  if (bars.some(b => (b.from === from && b.to === to) || (b.from === to && b.to === from))) { alert('La barra ya existe'); return }
  const id = nextId(bars); const label = 'B' + id; bars.push({ id, label, from, to, area }); updateNodeSelects(); draw(); renderFormulas();
}

function addLoad() {
  const x = Number(loadX.value); const y = Number(loadY.value); const v = Number(loadValue.value);
  if (Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(v)) { alert('Introduce x,y y valor válidos'); return }
  const id = nextId(loads); loads.push({ id, x, y, value: v, dir: loadDir.value }); loadX.value = ''; loadY.value = ''; loadValue.value = ''; renderLoadList(); draw(); renderFormulas();
}

// Dibujo
function clearCanvas() { if (!ctx) return; ctx.clearRect(0, 0, canvas.width, canvas.height); }

// Ajusta el tamaño del canvas según la ventana (inicial y en resize)
function resizeCanvas() {
  if (!canvas) return;
  // Restaurar tamaño fijo original definido en el HTML
  // (dejar 500x400 como estaba antes de hacer el resize dinámico)
  const attrW = Number(canvas.getAttribute('width')) || 500;
  const attrH = Number(canvas.getAttribute('height')) || 400;
  canvas.width = attrW;
  canvas.height = attrH;
}

function draw() {
  if (!ctx) return;
  clearCanvas();
  // coordenadas: (0,0) en esquina inferior izquierda con margen
  const marginLeft = 60; const marginBottom = 60; const originX = marginLeft; const originY = canvas.height - marginBottom;

  // --- DIBUJAR CUADRÍCULA Y EJES ---
  const gridStep = 40; // px
  ctx.save();
  // fondo muy sutil
  ctx.fillStyle = '#fbfdff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#eef3fb';
  // verticales
  for (let x = originX; x <= canvas.width - 20; x += gridStep) {
    ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, canvas.height - marginBottom + 10); ctx.stroke();
  }
  for (let x = originX - gridStep; x >= 20; x -= gridStep) {
    ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, canvas.height - marginBottom + 10); ctx.stroke();
  }
  // horizontales (más claras)
  ctx.strokeStyle = '#f6f9fc';
  for (let y = originY; y >= 20; y -= gridStep) {
    ctx.beginPath(); ctx.moveTo(20, y); ctx.lineTo(canvas.width - 20, y); ctx.stroke();
  }
  for (let y = originY + gridStep; y <= canvas.height - 20; y += gridStep) {
    ctx.beginPath(); ctx.moveTo(20, y); ctx.lineTo(canvas.width - 20, y); ctx.stroke();
  }
  ctx.restore();

  // --- ETIQUETAS DE COORDENADAS ---
  ctx.save();
  ctx.fillStyle = '#7f8c97';
  ctx.font = '11px Inter, Arial, sans-serif';
  // X
  for (let x = originX, val = 0; x <= canvas.width - 20; x += gridStep, val += gridStep) {
    ctx.fillText(val, x, originY + 18);
  }
  for (let x = originX - gridStep, val = -gridStep; x >= 20; x -= gridStep, val -= gridStep) {
    ctx.fillText(val, x, originY + 18);
  }
  // Y
  for (let y = originY, val = 0; y >= 20; y -= gridStep, val += gridStep) {
    ctx.fillText(val, originX - 28, y + 4);
  }
  for (let y = originY + gridStep, val = -gridStep; y <= canvas.height - 20; y += gridStep, val -= gridStep) {
    ctx.fillText(val, originX - 28, y + 4);
  }
  ctx.restore();

  // --- EJES PRINCIPALES ---
  ctx.save(); ctx.strokeStyle = '#9aa6b2'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
  ctx.beginPath(); ctx.moveTo(originX, originY); ctx.lineTo(originX, 20); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(20, originY); ctx.lineTo(canvas.width - 20, originY); ctx.stroke(); ctx.setLineDash([]); ctx.restore();

  // dibujar barras (más elegante)
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  bars.forEach(b => {
    const n1 = nodes.find(n => n.id === b.from); const n2 = nodes.find(n => n.id === b.to); if (!n1 || !n2) return;
    const x1 = originX + n1.x, y1 = originY - n1.y, x2 = originX + n2.x, y2 = originY - n2.y;
    // barra principal
    ctx.beginPath(); ctx.strokeStyle = '#4a5568'; ctx.lineWidth = Math.max(4, (b.area || 1) * 2 + 2);
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    // brillo sutil
    ctx.beginPath(); ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1; ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  });

  // dibujar nodos y soportes (estilo mejorado)
  nodes.forEach(n => {
    const x = originX + n.x, y = originY - n.y;
    // sombra
    ctx.beginPath(); ctx.fillStyle = 'rgba(16,24,32,0.08)'; ctx.arc(x + 2, y + 4, 10, 0, Math.PI * 2); ctx.fill();
    // nodo principal
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fillStyle = '#1e88e5'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#0b4f88'; ctx.stroke();
    // pequeño brillo
    ctx.beginPath(); ctx.arc(x - 2, y - 2, 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
    // nombre arriba
    ctx.fillStyle = '#102027'; ctx.font = '600 13px Inter, Arial'; ctx.textAlign = 'center'; ctx.fillText(n.name, x, y - 44);
    // coordenadas en recuadro
    ctx.font = '12px Inter, Arial'; const coordText = `(${n.x},${n.y})`;
    const tw = ctx.measureText(coordText).width + 12;
    const bx = x - tw / 2, by = y - 36;
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.95)'; roundRect(ctx, bx, by, tw, 20, 6, true, false); ctx.restore();
    roundRectStroke(ctx, bx, by, tw, 20, 6, '#e53935');
    ctx.fillStyle = '#e53935'; ctx.fillText(coordText, x, by + 14);
    // soporte
    if (n.supportType === 'empotrado') drawFixedSupport(x, y);
    else if (n.supportType === 'simple') drawSimpleSupport(x, y);
    // reacciones asociadas
    drawSupportReactions(x, y, n.supportType);
    // flechas de DOF
    if (typeof n.dofX !== 'undefined' && typeof n.dofY !== 'undefined') drawNodeDOFArrows(x, y, n.dofX, n.dofY);
  });

  // dibujar cargas (flechas y etiquetas)
  loads.forEach(l => {
    const x = originX + l.x, y = originY - l.y;
    ctx.strokeStyle = '#d32f2f'; ctx.fillStyle = '#d32f2f'; ctx.lineWidth = 3; ctx.font = '13px Inter, Arial';
    if (l.dir === 'vertical') {
      const len = Math.min(120, Math.abs(l.value) * 5 + 16);
      const ay = l.value < 0 ? y + len : y - len;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, ay); ctx.stroke();
      drawArrowHead(x, ay, l.value < 0 ? 90 : -90, 10, '#d32f2f');
      drawLabelBox(x + 12, (y + ay) / 2 - 10, `${l.value} kN`, '#fff', '#d32f2f');
    } else {
      const len = Math.min(140, Math.abs(l.value) * 5 + 16); const ax = l.value < 0 ? x - len : x + len;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ax, y); ctx.stroke();
      drawArrowHead(ax, y, l.value < 0 ? 180 : 0, 10, '#d32f2f');
      drawLabelBox((x + ax) / 2 - 10, y - 22, `${l.value} kN`, '#fff', '#d32f2f');
    }
  });

  // origen
  ctx.save(); ctx.fillStyle = 'green'; ctx.beginPath(); ctx.arc(originX, originY, 4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#000'; ctx.font = '12px Arial'; ctx.fillText('(0,0)', originX + 10, originY + 4); ctx.restore();

  if (statusEl) statusEl.textContent = `Dibujado: ${nodes.length} nodos, ${bars.length} barras, ${loads.length} cargas`;
  updateDOFInfo();
  // cálculo automático de matrices global y KDD
  try { renderGlobalMatrix(); } catch (e) { /* noop */ }
  try { renderKDDMatrix(); } catch (e) { /* noop */ }
  try { renderKDDInverse(); } catch (e) { /* noop */ }
  try { renderReducedForceAndDisplacements(); } catch (e) { /* noop */ }
  try { renderForceMatrix(); } catch (e) { /* noop */ }
  try { renderGlobalPartitions(); } catch (e) { /* noop */ }
  try { renderAllElementMatrices(); } catch (e) { /* noop */ }
  // asegurar que la nueva matriz de reacciones AR se renderice
  try { renderAR(); } catch (e) { /* noop */ }
}

function drawFixedSupport(x, y) { if (!ctx) return; ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.lineTo(14, -20); ctx.lineTo(-14, -20); ctx.closePath(); ctx.fillStyle = '#555'; ctx.fill(); ctx.restore(); }
function drawSimpleSupport(x, y) { if (!ctx) return; ctx.save(); ctx.translate(x, y); ctx.strokeStyle = '#555'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.lineTo(0, 18); ctx.stroke(); ctx.restore(); }
// Determinar reacciones por tipo de soporte
function getSupportReactions(type) {
  if (type === 'simple') return ['vertical']; // 1 reacción según requerimiento
  if (type === 'empotrado') return ['vertical', 'horizontal']; // 2 reacciones
  return [];
}
// Dibujar reacciones (flechas estilizadas) cerca del nodo
function drawSupportReactions(x, y, supportType) {
  if (!ctx) return;
  const reactions = getSupportReactions(supportType);
  if (!reactions.length) return;
  const arrowColor = '#43a047';
  ctx.save(); ctx.strokeStyle = arrowColor; ctx.fillStyle = arrowColor; ctx.lineWidth = 3;
  reactions.forEach((dir, idx) => {
    if (dir === 'vertical') {
      // Flecha vertical hacia arriba
      const yStart = y + 24; const yEnd = y - 26;
      ctx.beginPath(); ctx.moveTo(x, yStart); ctx.lineTo(x, yEnd); ctx.stroke();
      drawArrowHead(x, yEnd, -90, 10, arrowColor);
      drawLabelBox(x + 12, yEnd - 16, 'Ry', '#e8f5e9', arrowColor);
    } else if (dir === 'horizontal') {
      // Flecha horizontal hacia la derecha
      const xStart = x - 30; const xEnd = x + 30; const yLine = y + 4;
      ctx.beginPath(); ctx.moveTo(xStart, yLine); ctx.lineTo(xEnd, yLine); ctx.stroke();
      drawArrowHead(xEnd, yLine, 0, 10, arrowColor);
      drawLabelBox(xEnd + 6, yLine - 10, 'Rx', '#e8f5e9', arrowColor);
    }
  });
  ctx.restore();
}

// Flechas para numeración de grados de libertad por dirección (independiente de coordenadas)
function drawNodeDOFArrows(x, y, dofX, dofY) {
  if (!ctx) return;
  const colorX = '#1565c0';
  const colorY = '#6a1b9a';
  // flecha X horizontal
  ctx.save(); ctx.strokeStyle = colorX; ctx.fillStyle = colorX; ctx.lineWidth = 2;
  const xStart = x - 18; const xEnd = x + 38; const yLine = y + 30;
  ctx.beginPath(); ctx.moveTo(xStart, yLine); ctx.lineTo(xEnd, yLine); ctx.stroke();
  drawArrowHead(xEnd, yLine, 0, 8, colorX);
  drawLabelBox(xEnd + 4, yLine - 16, `X${dofX}`, '#e3f2fd', colorX);
  ctx.restore();
  // flecha Y vertical
  ctx.save(); ctx.strokeStyle = colorY; ctx.fillStyle = colorY; ctx.lineWidth = 2;
  const yStart = y + 18; const yEnd = y - 46;
  ctx.beginPath(); ctx.moveTo(x + 32, yStart); ctx.lineTo(x + 32, yEnd); ctx.stroke();
  drawArrowHead(x + 32, yEnd, -90, 8, colorY);
  drawLabelBox(x + 40, yEnd - 18, `Y${dofY}`, '#f3e5f5', colorY);
  ctx.restore();
}

// Calcular grados de libertad: 2 * numNodos - totalReacciones
function computeDegreesOfFreedom() {
  const totalReactions = nodes.reduce((acc, n) => acc + getSupportReactions(n.supportType).length, 0);
  const dof = 2 * nodes.length - totalReactions;
  return { dof, totalReactions };
}

function updateDOFInfo() {
  const el = document.getElementById('dofInfo');
  if (!el) return;
  const { dof, totalReactions } = computeDegreesOfFreedom();
  // Mostrar solo el resultado solicitado
  el.textContent = `GDL: ${dof}`;
  el.style.color = dof >= 0 ? '#0b3d91' : '#b02a2a';
}

// Actualizar DOF cuando cambia la estructura
function structureChanged() { updateNodeSelects(); draw(); renderFormulas(); updateDOFInfo(); }

// Helpers visuales
function roundRect(ctx, x, y, w, h, r, fill, stroke) {
  if (typeof r === 'undefined') r = 5;
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

function roundRectStroke(ctx, x, y, w, h, r, color) {
  ctx.save(); ctx.strokeStyle = color || '#000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.stroke(); ctx.restore();
}

function drawLabelBox(x, y, text, bg = '#fff', color = '#333') {
  if (!ctx) return;
  ctx.save(); ctx.font = '12px Inter, Arial'; const w = ctx.measureText(text).width + 10; const h = 20;
  ctx.fillStyle = bg; roundRect(ctx, x, y, w, h, 6, true, false);
  ctx.strokeStyle = color; roundRectStroke(ctx, x, y, w, h, 6, color);
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(text, x + w / 2, y + h / 2);
  ctx.restore();
}

function drawArrowHead(x, y, angleDeg, size, color) {
  if (!ctx) return;
  const angle = (angleDeg * Math.PI) / 180;
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.moveTo(0, 0); ctx.lineTo(-size, -size / 1.6); ctx.lineTo(-size, size / 1.6); ctx.closePath(); ctx.fill(); ctx.restore();
}

// Renderizar fórmulas de cada barra (formato mejorado)
function renderFormulas() {
  const formulasDiv = document.getElementById('formulas');
  if (!formulasDiv) return;
  if (!bars.length) { formulasDiv.innerHTML = '<div class="muted">No hay fórmulas para mostrar</div>'; return; }
  const E = 29000; // módulo de Young por defecto
  let html = '<b>Fórmulas de cada barra</b>';
  bars.forEach(b => {
    const n1 = nodes.find(n => n.id === b.from);
    const n2 = nodes.find(n => n.id === b.to);
    if (!n1 || !n2) return;
    const dx = n2.x - n1.x;
    const dy = n2.y - n1.y;
    const L = Math.sqrt(dx * dx + dy * dy);
    const Cx = L === 0 ? 0 : dx / L;
    const Cy = L === 0 ? 0 : dy / L;
    const Cx2 = Cx * Cx;
    const Cy2 = Cy * Cy;
    const prod = Cx * Cy;
    const eaOverL = (E * b.area) / (L || 1);


  // Calcular y renderizar desplazamientos globales alineados bajo FDR
  let dispTable = '';
  try {
    const { labelsFree, KDD } = assembleKDD();
    if (labelsFree.length) {
      const invKDD = invertMatrixAdjugate(KDD);
      if (invKDD) {
        const FD_free = assembleReducedForceVectorFD(labelsFree);
        const deltaFree = invKDD.map(row => row.reduce((acc, v, j) => acc + v * FD_free[j], 0));
        const deltaGlobal = labels.map(lbl => {
          const idxFree = labelsFree.indexOf(lbl);
          return idxFree >= 0 ? deltaFree[idxFree] : 0;
        });
        const dRows = labels.map((lbl, i) => `<tr><th>${lbl}</th><td>${Number(deltaGlobal[i]).toExponential(6)}</td></tr>`).join('');
        dispTable = `<table class="matrix-table"><caption>Desplazamientos globales δ (alineados)</caption><thead><tr><th>DOF</th><th>δ</th></tr></thead><tbody>${dRows}</tbody></table>`;
      } else {
        dispTable = '<div class="muted">KDD es singular; no se pueden calcular desplazamientos.</div>';
      }
    } else {
      dispTable = '<div class="muted">No hay DOF libres; desplazamientos nulos.</div>';
    }
  } catch (e) {
    dispTable = '<div class="muted">Error calculando desplazamientos.</div>';
  }
    html += `
  
        <div class="formula-header">Barra ${b.label} — ${n1.name} → ${n2.name}</div>
        <div class="muted">Área: <b>${b.area}</b></div>
        <div class="formula-grid">
          <div class="formula-item"><div class="formula-label">Cx</div><div class="formula-value">\\(C_x = \\dfrac{${dx}}{${L.toFixed(2)}} = ${Cx.toFixed(4)}\\)</div></div>
          <div class="formula-item"><div class="formula-label">Cy</div><div class="formula-value">\\(C_y = \\dfrac{${dy}}{${L.toFixed(2)}} = ${Cy.toFixed(4)}\\)</div></div>
          <div class="formula-item"><div class="formula-label">Cx²</div><div class="formula-value">\\(C_x^{2} = (${Cx.toFixed(4)})^{2} = ${Cx2.toFixed(4)}\\)</div></div>
          <div class="formula-item"><div class="formula-label">Cy²</div><div class="formula-value">\\(C_y^{2} = (${Cy.toFixed(4)})^{2} = ${Cy2.toFixed(4)}\\)</div></div>
          <div class="formula-item"><div class="formula-label">Cx × Cy</div><div class="formula-value">\\(C_x \\times C_y = (${Cx.toFixed(4)}) \\times (${Cy.toFixed(4)}) = ${prod.toFixed(4)}\\)</div></div>
          <div class="formula-item"><div class="formula-label">L</div><div class="formula-value">\\(L = \\sqrt{(${dx})^{2} + (${dy})^{2}} = ${L.toFixed(2)}\\)</div></div>
        </div>
        <div class="result-box" style="display:block; margin-top:10px;">
          $$\\dfrac{EA}{L} = \\dfrac{${E} \\times ${b.area}}{${L.toFixed(2)}} = ${eaOverL.toFixed(2)}$$
        </div>
      </div>`;
  });
  formulasDiv.innerHTML = html;
  if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([formulasDiv]);
  // actualizar select para matriz elemental
  updateBarMatrixSelect();
}

// Poblar select de barras para la sección de matriz elemental
function updateBarMatrixSelect() {
  const sel = document.getElementById('barSelectMatrix');
  if (!sel) return;
  sel.innerHTML = '';
  if (!bars.length) {
    const opt = document.createElement('option'); opt.value = ''; opt.text = '— No hay barras —'; sel.appendChild(opt); return;
  }
  bars.forEach(b => {
    const n1 = nodes.find(n => n.id === b.from); const n2 = nodes.find(n => n.id === b.to);
    const opt = document.createElement('option'); opt.value = b.id; opt.text = `${b.label} — ${n1 ? n1.name : '?'}→${n2 ? n2.name : '?'}`; sel.appendChild(opt);
  });
}

// calcular componente axial de una carga puntual respecto a la barra
function computeAxialFromLoad(loadId, barId) {
  const l = loads.find(x => x.id === Number(loadId));
  const b = bars.find(x => x.id === Number(barId));
  if (!l || !b) return null;
  const n1 = nodes.find(n => n.id === b.from); const n2 = nodes.find(n => n.id === b.to);
  if (!n1 || !n2) return null;
  const dx = n2.x - n1.x; const dy = n2.y - n1.y; const L = Math.sqrt(dx*dx + dy*dy) || 1;
  const Cx = dx / L; const Cy = dy / L;
  // load.value already includes sign (e.g. negative = downward)
  // project based on load direction
  let N = 0;
  if (l.dir === 'vertical') {
    // vertical load vector dot bar direction = value * Cy
    N = Number(l.value) * Cy;
  } else {
    // horizontal
    N = Number(l.value) * Cx;
  }
  return { N, load: l };
}

// calcular la matriz de rigidez elemental en coordenadas globales para una barra (2D truss)
function computeElementStiffness(barId) {
  const b = bars.find(x => x.id === Number(barId)); if (!b) return null;
  const n1 = nodes.find(n => n.id === b.from); const n2 = nodes.find(n => n.id === b.to);
  if (!n1 || !n2) return null;
  const dx = n2.x - n1.x; const dy = n2.y - n1.y;
  const L = Math.sqrt(dx*dx + dy*dy) || 1;
  const Cx = dx / L; const Cy = dy / L;
  const E = 29000; // usar mismo E por defecto
  const k = (E * b.area) / L;
  // matriz 4x4
  const cxx = (Cx*Cx)*k; const cyy = (Cy*Cy)*k; const cxy = (Cx*Cy)*k;
  // build 4x4
  return [
    [ cxx, cxy, -cxx, -cxy ],
    [ cxy, cyy, -cxy, -cyy ],
    [ -cxx, -cxy, cxx, cxy ],
    [ -cxy, -cyy, cxy, cyy ]
  ];
}

// Mostrar la matriz elemental en el contenedor usando MathJax (pmatrix)
function renderElementMatrix(barId) {
  const container = document.getElementById('elementMatrix'); if (!container) return;
  const mat = computeElementStiffness(barId);
  if (!mat) { container.innerHTML = '<div class="muted">Seleccione una barra válida.</div>'; return; }
  // formatear números a 2 decimales
  const rows = mat.map(r => r.map(v => Number(v).toFixed(2)));
  // obtener numeración DOF X/Y de cada nodo extremo
  const b = bars.find(x => x.id === Number(barId));
  const n1 = nodes.find(n => n.id === (b ? b.from : null));
  const n2 = nodes.find(n => n.id === (b ? b.to : null));
  const dofLabels = [
    n1 && typeof n1.dofX !== 'undefined' ? `X${n1.dofX}` : 'X?',
    n1 && typeof n1.dofY !== 'undefined' ? `Y${n1.dofY}` : 'Y?',
    n2 && typeof n2.dofX !== 'undefined' ? `X${n2.dofX}` : 'X?',
    n2 && typeof n2.dofY !== 'undefined' ? `Y${n2.dofY}` : 'Y?'
  ];
  // construir matriz con encabezados (pmatrix + etiquetas arriba/izquierda)
  let headerTop = dofLabels.map(l => l).join(' \; ');
  // construir tabla HTML (fuente de verdad para alineación correcta)
  // título
  const sel = document.getElementById('barSelectMatrix');
  const label = sel && sel.selectedOptions && sel.selectedOptions[0] ? sel.selectedOptions[0].text : '';
  // vector de índices DOF para ensamblaje global en orden [Xi, Yi, Xj, Yj]
  const dofIndexVector = [
    n1 && typeof n1.dofX !== 'undefined' ? n1.dofX : null,
    n1 && typeof n1.dofY !== 'undefined' ? n1.dofY : null,
    n2 && typeof n2.dofX !== 'undefined' ? n2.dofX : null,
    n2 && typeof n2.dofY !== 'undefined' ? n2.dofY : null
  ];
  const indicesText = dofIndexVector.map(v => (v === null ? '?' : v)).join(', ');
  // encabezados visuales como badges (columnas y filas)
  const colBadges = dofLabels.map(l => `<span class="badge">${l}</span>`).join(' ');
  const rowBadges = dofLabels.map(l => `<span class="badge">${l}</span>`).join(' ');
  // plantilla de tabla HTML para alineación perfecta
  const tableHeader = [''].concat(dofLabels).map(h => `<th>${h}</th>`).join('');
  const tableRows = rows.map((r, i) => `<tr><th>${dofLabels[i]}</th>${r.map(v => `<td>${v}</td>`).join('')}</tr>`).join('');
  const tableHTML = `<table class=\"matrix-table\"><caption>Matriz elemental (alineada)</caption><thead><tr>${tableHeader}</tr></thead><tbody>${tableRows}</tbody></table>`;
  // selector 2x4 1/0 y núcleo 2x2 al lado
  const selCols = ['Xi','Yi','Xj','Yj'];
  const selRows = ['Xi','Xj'];
  const S2x4 = [ [1,0,0,0], [0,0,1,0] ];
  const selHeader = [''].concat(selCols).map(h => `<th>${h}</th>`).join('');
  const selBody = S2x4.map((r,i)=>`<tr><th>${selRows[i]}</th>${r.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('');
  // (selector y núcleo removidos por solicitud)
  // matriz de coordenadas de los nodos
  const barObj = bars.find(x => x.id === Number(barId));
  const n1c = barObj ? nodes.find(n => n.id === barObj.from) : null;
  const n2c = barObj ? nodes.find(n => n.id === barObj.to) : null;
  // Tabla 2×4 Dirección por nodo (Cx/Cy) con columnas [Xi, Yi, Xj, Yj]
  // Regla: si componente coord del nodo es 0 => 0; si no => Cx/Cy
  const dx_e = (n2c ? n2c.x : 0) - (n1c ? n1c.x : 0);
  const dy_e = (n2c ? n2c.y : 0) - (n1c ? n1c.y : 0);
  const L_e = Math.sqrt(dx_e*dx_e + dy_e*dy_e) || 1;
  const Cx_e = dx_e / L_e;
  const Cy_e = dy_e / L_e;
  const dirHeader = [''].concat(['Xi','Yi','Xj','Yj']).map(h => `<th>${h}</th>`).join('');
  // Patrón solicitado:
  // Fila D: [0, Cy, Cx, 0]
  // Fila A: [Cx, 0, 0, Cy]
  const rowNodeA = [ Number(Cx_e).toFixed(2), 0, 0, Number(Cy_e).toFixed(2) ];
  const rowNodeD = [ 0, Number(Cy_e).toFixed(2), Number(Cx_e).toFixed(2), 0 ];
  // Intercambiar filas: la fila 2 va arriba y la fila 1 abajo
  const dirRows = [
    `<tr><th>${n2c ? n2c.name : 'N2'}</th>${rowNodeD.map(v => `<td>${v}</td>`).join('')}</tr>`,
    `<tr><th>${n1c ? n1c.name : 'N1'}</th>${rowNodeA.map(v => `<td>${v}</td>`).join('')}</tr>`
  ].join('');
  const coordHTML = `<table class=\"matrix-table\"><caption>Dirección por nodo (Cx/Cy)</caption><thead><tr>${dirHeader}</tr></thead><tbody>${dirRows}</tbody></table>`;

  // Matriz 4×1 por barra: usar desplazamientos δ_D correspondientes a los DOF [Xi, Yi, Xj, Yj]
  const { labels } = assembleGlobalMatrix();
  const { labelsFree, deltaFree } = computeDeltaFree();
  const dispMap = new Map(labelsFree.map((l, i) => [l, deltaFree[i]]));
  const dLabels = [
    n1 && typeof n1.dofX !== 'undefined' ? `X${n1.dofX}` : null,
    n1 && typeof n1.dofY !== 'undefined' ? `Y${n1.dofY}` : null,
    n2 && typeof n2.dofX !== 'undefined' ? `X${n2.dofX}` : null,
    n2 && typeof n2.dofY !== 'undefined' ? `Y${n2.dofY}` : null
  ];
  const fHeader = ['DOF','δ'].map(h=>`<th>${h}</th>`).join('');
  const fRows = dLabels.map(lbl => {
    const name = lbl ?? '';
    const val = lbl ? dispMap.get(lbl) : undefined;
    const formatted = val !== undefined ? Number(val).toExponential(6) : '0.000000e+0';
    return `<tr><th>${name}</th><td>${formatted}</td></tr>`;
  }).join('');
  const forceHTML = `<table class=\"matrix-table\"><caption>Matriz de desplazamiento (4×1)</caption><thead><tr>${fHeader}</tr></thead><tbody>${fRows}</tbody></table>`;

  // Matriz de fuerza axial 2×1 = (Dirección por nodo 2×4) · (Fuerza 4×1)
  // Usamos el patrón actual de dirección: fila D [0, Cy, Cx, 0]; fila A [Cx, 0, 0, Cy]
  const dirRowD = [0, Number(Cy_e), Number(Cx_e), 0];
  const dirRowA = [Number(Cx_e), 0, 0, Number(Cy_e)];
  const Fnum = dLabels.map(lbl => {
    if (!lbl) return 0;
    const val = dispMap.get(lbl);
    return val !== undefined ? Number(val) : 0;
  });
  const ND = dirRowD.reduce((acc, v, i) => acc + v * Fnum[i], 0);
  const NA = dirRowA.reduce((acc, v, i) => acc + v * Fnum[i], 0);
  const axialHeader = ['Nodo','N'].map(h=>`<th>${h}</th>`).join('');
  const axialRows = [
    `<tr><th>${n2c ? n2c.name : 'D'}</th><td>${ND.toFixed(2)}</td></tr>`,
    `<tr><th>${n1c ? n1c.name : 'A'}</th><td>${NA.toFixed(2)}</td></tr>`
  ].join('');
  const axialHTML = `<table class=\"matrix-table\"><caption>Fuerza axial por nodo (2×1)</caption><thead><tr>${axialHeader}</tr></thead><tbody>${axialRows}</tbody></table>`;

  // F = (ND - NA) * (EA/L) por barra, etiquetado como F<label>
  const Edef = 29000;
  const Lbar = L_e;
  const k_e = (Edef * (b ? b.area : 0)) / (Lbar || 1);
  const Fbar = (ND - NA) * k_e;
  const barLabel = b ? b.label : '';
  const FinfoHTML = `<table class=\"matrix-table\"><caption>F${barLabel} — F = (N_D − N_A) · EA/L</caption><thead><tr><th>F${barLabel}</th></tr></thead><tbody><tr><td>${Fbar.toFixed(2)}</td></tr></tbody></table>`;
  container.innerHTML = `<span class=\"label\">Matriz elemental — ${label}</span>
    <div class=\"matrix-headers\"><span style=\"font-size:12px;color:#58606a\">Columnas:</span> ${colBadges}</div>
    <div style=\"display:grid; grid-template-columns: minmax(380px,1fr) 300px 240px 240px 220px; gap:20px; align-items:start; padding:8px 16px\">
      <div style=\"padding:4px 8px\">${tableHTML}</div>
      <div style=\"padding:4px 8px\">${coordHTML}</div>
      <div style=\"padding:4px 8px\">${forceHTML}</div>
      <div style=\"padding:4px 8px\">${axialHTML}</div>
      <div style=\"padding:4px 8px\">${FinfoHTML}</div>
    </div>
    <div class=\"matrix-rows\"><span style=\"font-size:12px;color:#58606a\">Filas:</span> ${rowBadges}</div>
    <div class=\"dof-vector\">Indices DOF [Xi, Yi, Xj, Yj]: [${indicesText}]</div>`;
  if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([container]);
}

// Mostrar automáticamente las matrices elementales de TODAS las barras
function renderAllElementMatrices() {
  const container = document.getElementById('elementMatrix'); if (!container) return;
  if (!bars.length) { container.innerHTML = '<div class="muted">No hay barras.</div>'; return; }
  let html = '<span class="label">Matrices elementales — todas las barras</span>';
  bars.forEach(b => {
    const mat = computeElementStiffness(b.id);
    if (!mat) return;
    const n1 = nodes.find(n => n.id === b.from);
    const n2 = nodes.find(n => n.id === b.to);
    const dofLabels = [
      n1 && typeof n1.dofX !== 'undefined' ? `X${n1.dofX}` : 'X?',
      n1 && typeof n1.dofY !== 'undefined' ? `Y${n1.dofY}` : 'Y?',
      n2 && typeof n2.dofX !== 'undefined' ? `X${n2.dofX}` : 'X?',
      n2 && typeof n2.dofY !== 'undefined' ? `Y${n2.dofY}` : 'Y?'
    ];
    const rows = mat.map(r => r.map(v => Number(v).toFixed(2)));
    const header = [''].concat(dofLabels).map(h => `<th>${h}</th>`).join('');
    const rowsHtml = rows.map((r, i) => `<tr><th>${dofLabels[i]}</th>${r.map(v => `<td>${v}</td>`).join('')}</tr>`).join('');
    const elementTable = `<table class=\"matrix-table\"><caption>${b.label} — (${n1 ? n1.name : '?'}→${n2 ? n2.name : '?'})</caption><thead><tr>${header}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
    // Selector 2×4 y núcleo 2×2 al lado para cada barra
    const selCols = ['Xi','Yi','Xj','Yj'];
    const selRows = ['Xi','Xj'];
    const S2x4 = [ [1,0,0,0], [0,0,1,0] ];
    const selHeader = [''].concat(selCols).map(h => `<th>${h}</th>`).join('');
    const selBody = S2x4.map((r,i)=>`<tr><th>${selRows[i]}</th>${r.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('');
    // (selector removido por solicitud)
    // Matriz Cx/Cy por nodo según regla: si componente coord es 0 => 0; si no => Cx/Cy
    const dx = (n2 ? n2.x : 0) - (n1 ? n1.x : 0);
    const dy = (n2 ? n2.y : 0) - (n1 ? n1.y : 0);
    const L = Math.sqrt(dx*dx + dy*dy) || 1;
    const Cx = dx / L;
    const Cy = dy / L;
    const dirHeader = [''].concat(['Xi','Yi','Xj','Yj']).map(h => `<th>${h}</th>`).join('');
    // Patrón solicitado en todas las barras:
    // Fila D: [0, Cy, Cx, 0]
    // Fila A: [Cx, 0, 0, Cy]
    const rowNodeA = [ Number(Cx).toFixed(2), 0, 0, Number(Cy).toFixed(2) ];
    const rowNodeD = [ 0, Number(Cy).toFixed(2), Number(Cx).toFixed(2), 0 ];
    const dirRows = [
      `<tr><th>${n2 ? n2.name : 'N2'}</th>${rowNodeD.map(v => `<td>${v}</td>`).join('')}</tr>`,
      `<tr><th>${n1 ? n1.name : 'N1'}</th>${rowNodeA.map(v => `<td>${v}</td>`).join('')}</tr>`
    ].join('');
    const coordTable = `<table class=\"matrix-table\"><caption>Dirección por nodo (Cx/Cy)</caption><thead><tr>${dirHeader}</tr></thead><tbody>${dirRows}</tbody></table>`;
    // Matriz 4×1 por barra usando desplazamientos δ_D
    const { labels } = assembleGlobalMatrix();
    const { labelsFree, deltaFree } = computeDeltaFree();
    const dispMap = new Map(labelsFree.map((l, i) => [l, deltaFree[i]]));
    const dLabels = [
      n1 && typeof n1.dofX !== 'undefined' ? `X${n1.dofX}` : null,
      n1 && typeof n1.dofY !== 'undefined' ? `Y${n1.dofY}` : null,
      n2 && typeof n2.dofX !== 'undefined' ? `X${n2.dofX}` : null,
      n2 && typeof n2.dofY !== 'undefined' ? `Y${n2.dofY}` : null
    ];
    const fHeader = ['DOF','δ'].map(h=>`<th>${h}</th>`).join('');
    const fRows = dLabels.map(lbl => {
      const name = lbl ?? '';
      const val = lbl ? dispMap.get(lbl) : undefined;
      const formatted = val !== undefined ? Number(val).toExponential(6) : '0.000000e+0';
      return `<tr><th>${name}</th><td>${formatted}</td></tr>`;
    }).join('');
    const forceTable = `<table class=\"matrix-table\"><caption>Matriz de desplazamiento (4×1)</caption><thead><tr>${fHeader}</tr></thead><tbody>${fRows}</tbody></table>`;

    // Matriz de fuerza axial 2×1 para cada barra
    const dirRowD = [0, Number(Cy), Number(Cx), 0];
    const dirRowA = [Number(Cx), 0, 0, Number(Cy)];
    const Fnum = dLabels.map(lbl => {
      if (!lbl) return 0;
      const val = dispMap.get(lbl);
      return val !== undefined ? Number(val) : 0;
    });
    const ND = dirRowD.reduce((acc, v, i) => acc + v * Fnum[i], 0);
    const NA = dirRowA.reduce((acc, v, i) => acc + v * Fnum[i], 0);
    const axialHeader = ['Nodo','N'].map(h=>`<th>${h}</th>`).join('');
    const axialRows = [
      `<tr><th>${n2 ? n2.name : 'D'}</th><td>${ND.toFixed(2)}</td></tr>`,
      `<tr><th>${n1 ? n1.name : 'A'}</th><td>${NA.toFixed(2)}</td></tr>`
    ].join('');
    const axialTable = `<table class=\"matrix-table\"><caption>Fuerza axial por nodo (2×1)</caption><thead><tr>${axialHeader}</tr></thead><tbody>${axialRows}</tbody></table>`;

    // F por barra: (ND − NA) * (EA/L)
    const Edef = 29000;
    const Lbar = L;
    const k_e = (Edef * b.area) / (Lbar || 1);
    const Fbar = (ND - NA) * k_e;
    const Finfo = `<table class=\"matrix-table\"><caption>F${b.label} — F = (N_D − N_A) · EA/L</caption><thead><tr><th>F${b.label}</th></tr></thead><tbody><tr><td>${Fbar.toFixed(2)}</td></tr></tbody></table>`;
    // (núcleo removido por solicitud)
            html += `<div style=\"display:grid; grid-template-columns: minmax(380px,1fr) 300px 240px 240px 220px; gap:20px; align-items:start; padding:8px 16px; margin-bottom:14px\">`+
              `<div style=\"padding:4px 8px\">${elementTable}</div>`+
                `<div style=\"padding:4px 8px\">${coordTable}</div>`+
                `<div style=\"padding:4px 8px\">${forceTable}</div>`+
                `<div style=\"padding:4px 8px\">${axialTable}</div>`+
                `<div style=\"padding:4px 8px\">${Finfo}</div>`+
          `</div>`;
  });
  container.innerHTML = html;
}

// Construir matriz local 4x4 y etiquetas DOF de una barra
function getBarMatrixWithLabels(barId) {
  const mat = computeElementStiffness(barId);
  const b = bars.find(x => x.id === Number(barId));
  const n1 = b ? nodes.find(n => n.id === b.from) : null;
  const n2 = b ? nodes.find(n => n.id === b.to) : null;
  const labels = [
    n1 && typeof n1.dofX !== 'undefined' ? `X${n1.dofX}` : null,
    n1 && typeof n1.dofY !== 'undefined' ? `Y${n1.dofY}` : null,
    n2 && typeof n2.dofX !== 'undefined' ? `X${n2.dofX}` : null,
    n2 && typeof n2.dofY !== 'undefined' ? `Y${n2.dofY}` : null
  ];
  return { mat, labels };
}

// Ensamblar matriz global sumando por etiquetas iguales (X1 con X1, X1Y1 con X1Y1, etc.)
function assembleGlobalMatrix() {
  // recolectar todas las etiquetas presentes en las barras
  const labelSet = new Set();
  bars.forEach(b => {
    const { labels } = getBarMatrixWithLabels(b.id);
    labels.forEach(l => { if (l) labelSet.add(l); });
  });
  // Orden personalizado solicitado: X1, Y2, X3, Y4, ...
  // Construimos la secuencia por número ascendente y elegimos X para impares, Y para pares
  const byNumber = Array.from(labelSet)
    .map(l => ({ label: l, n: Number(l.slice(1)), axis: l[0] }))
    .sort((a, b) => a.n - b.n);
  const wantedForN = (n) => (n % 2 === 1 ? `X${n}` : `Y${n}`);
  const labels = [];
  const maxN = byNumber.length ? Math.max(...byNumber.map(x => x.n)) : 0;
  for (let n = 1; n <= maxN; n++) {
    const desired = wantedForN(n);
    if (labelSet.has(desired)) labels.push(desired);
  }
  // Si existen etiquetas que no entraron por el patrón (p.ej. X2/Y1), añádelas al final manteniendo consistencia
  Array.from(labelSet)
    .filter(l => !labels.includes(l))
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
    .forEach(l => labels.push(l));
  const size = labels.length;
  const global = Array.from({ length: size }, () => Array(size).fill(0));
  // para cada barra, sumar sus contribuciones a las posiciones globales correspondientes
  bars.forEach(b => {
    const { mat, labels: localLabels } = getBarMatrixWithLabels(b.id);
    if (!mat || !localLabels.every(l => l !== null)) return;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const gi = labels.indexOf(localLabels[i]);
        const gj = labels.indexOf(localLabels[j]);
        if (gi >= 0 && gj >= 0) global[gi][gj] += mat[i][j];
      }
    }
  });
  return { labels, global };
}

function renderGlobalMatrix() {
  const container = document.getElementById('globalMatrix'); if (!container) return;
  const { labels, global } = assembleGlobalMatrix();
  if (!labels.length) { container.innerHTML = '<div class="muted">No hay matriz global para mostrar.</div>'; return; }
  // Reordenar y re-etiquetar según solicitud: X1..Xk, luego Y(k+1)..Y(total)
  const xs = labels.filter(l => l.startsWith('X')).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)));
  const ys = labels.filter(l => l.startsWith('Y')).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)));
  const ordered = xs.concat(ys);
  // Mapa de índices para reordenar filas/columnas
  const idxMap = ordered.map(l => labels.indexOf(l));
  const reordered = idxMap.map(i => idxMap.map(j => global[i][j]));
  // Etiquetas compactas: X1..Xk y Y(k+1)..Y(total)
  const k = xs.length; const total = ordered.length;
  const displayLabels = ordered.map((l, i) => {
    if (i < k) return `X${i+1}`;
    return `Y${i+1}`; // Y empieza en k+1 mostrado, pero el número total avanza consecutivo
  });
  const G = reordered.map(row => row.map(v => Number(v).toFixed(4)));
  const header = [''].concat(displayLabels).map(h => `<th>${h}</th>`).join('');
  const rowsHtml = G.map((row, i) => `<tr><th>${displayLabels[i]}</th>${row.map(v => `<td>${v}</td>`).join('')}</tr>`).join('');
  const table = `<table class="matrix-table"><caption>Matriz de rigidez global</caption><thead><tr>${header}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
  const orderInfo = `<div class="dof-vector">Orden mostrado: [${displayLabels.join(', ')}]</div>`;
  // desglose de contribución de cada barra
  let breakdown = '<div class="breakdown-list" style="margin-top:12px"><b>Contribución por barra:</b><br/>';
  bars.forEach(b => {
    const { mat, labels: localLabels } = getBarMatrixWithLabels(b.id);
    if (!mat) return;
    breakdown += `<b>${b.label}</b>: `;
    const parts = [];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const gi = ordered.indexOf(localLabels[i]);
        const gj = ordered.indexOf(localLabels[j]);
        if (gi >= 0 && gj >= 0 && Math.abs(mat[i][j]) > 1e-9) {
          parts.push(`${displayLabels[gi]}→${displayLabels[gj]}: ${mat[i][j].toFixed(2)}`);
        }
      }
    }
    breakdown += parts.join(' | ');
    breakdown += '<br/>';
  });
  breakdown += '</div>';
  container.innerHTML = `<span class="label">Matriz Global — DOF: ${ordered.length}</span>${orderInfo}${table}${breakdown}`;
}

// Dividir K global en bloques KDD, KRD, KDR, KRR según DOF libres/restringidos
function renderGlobalPartitions() {
  const container = document.getElementById('globalPartitions'); if (!container) return;
  const { labels, global } = assembleGlobalMatrix();
  if (!labels.length) { container.innerHTML = '<div class="muted">No hay matriz global para particionar.</div>'; return; }
  const { free, constrained } = getConstrainedAndFreeDOFs(labels);
  // Orden mostrado: X ascendente, luego Y ascendente
  const sortLabels = (arr) => arr.slice().sort((a,b) => {
    const ax = a[0] === 'X' ? 0 : 1;
    const bx = b[0] === 'X' ? 0 : 1;
    if (ax !== bx) return ax - bx;
    return Number(a.slice(1)) - Number(b.slice(1));
  });
  const freeOrdered = sortLabels(free);
  const resOrdered = sortLabels(constrained);
  const idxFree = freeOrdered.map(l => labels.indexOf(l)).filter(i => i >= 0);
  const idxRes = resOrdered.map(l => labels.indexOf(l)).filter(i => i >= 0);
  // extraer submatrices
  const sub = (rowsIdx, colsIdx) => rowsIdx.map(ri => colsIdx.map(ci => global[ri][ci]));
  const KDD = sub(idxFree, idxFree);
  const KRD = sub(idxRes, idxFree);
  const KDR = sub(idxFree, idxRes);
  const KRR = sub(idxRes, idxRes);
  // helper para tabla
  const makeTable = (title, rowLabels, colLabels, mat) => {
    const header = [''].concat(colLabels).map(h => `<th>${h}</th>`).join('');
    const body = mat.length ? mat.map((row, i) => `<tr><th>${rowLabels[i]}</th>${row.map(v => `<td>${Number(v).toFixed(4)}</td>`).join('')}</tr>`).join('') : '<tr><td colspan="2" class="muted">Vacío</td></tr>';
    return `<table class="matrix-table"><caption>${title}</caption><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
  };
  const tKDD = makeTable('KDD — DOF libres', freeOrdered, freeOrdered, KDD);
  const tKRD = makeTable('KRD — filas restringidas, cols libres', resOrdered, freeOrdered, KRD);
  const tKDR = makeTable('KDR — filas libres, cols restringidas', freeOrdered, resOrdered, KDR);
  const tKRR = makeTable('KRR — DOF restringidos', resOrdered, resOrdered, KRR);
  container.innerHTML = `<span class="label">Partición de K en bloques</span>${tKDD}${tKRD}${tKDR}${tKRR}`;
}

// Cálculo automático: ya se invoca en draw()

// Invertir matriz (Gauss-Jordan con pivoteo parcial). Devuelve null si singular.
function invertMatrix(mat) {
  const n = mat.length;
  // copiar matriz
  const A = mat.map(row => row.map(v => Number(v)));
  const I = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let col = 0; col < n; col++) {
    // buscar pivote máximo (partial pivoting)
    let pivotRow = col;
    let maxAbs = Math.abs(A[pivotRow][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(A[r][col]);
      if (val > maxAbs) { maxAbs = val; pivotRow = r; }
    }
    if (maxAbs < 1e-12) return null; // singular
    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [I[col], I[pivotRow]] = [I[pivotRow], I[col]];
    }
    // normalizar fila pivote
    const pivot = A[col][col];
    for (let c = 0; c < n; c++) { A[col][c] /= pivot; I[col][c] /= pivot; }
    // eliminar en otras filas
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      if (Math.abs(factor) < 1e-15) continue;
      for (let c = 0; c < n; c++) {
        A[r][c] -= factor * A[col][c];
        I[r][c] -= factor * I[col][c];
      }
    }
  }
  return I;
}

function renderGlobalInverseMatrix() {
  const container = document.getElementById('globalMatrixInverse'); if (!container) return;
  const { labels, global } = assembleGlobalMatrix();
  if (!labels.length) { container.innerHTML = '<div class="muted">No hay matriz global para invertir.</div>'; return; }
  const inv = invertMatrix(global);
  if (!inv) { container.innerHTML = '<div class="muted">La matriz global es singular (no invertible).</div>'; return; }
  const rowsHtml = inv.map((row, i) => `<tr><th>${labels[i]}</th>${row.map(v => `<td>${Number(v).toFixed(6)}</td>`).join('')}</tr>`).join('');
  const header = [''].concat(labels).map(h => `<th>${h}</th>`).join('');
  const table = `<table class="matrix-table"><caption>Matriz global inversa</caption><thead><tr>${header}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
  // Mostrar notación K^{-1} (elevando la matriz global a la -1)
  container.innerHTML = `<span class="label">Matriz Global Inversa — DOF: ${labels.length}</span>
    <div class="dof-vector" style="margin-top:6px">Notación: $$[K]^{-1}$$ donde $[K]$ es la matriz global ensamblada.</div>
    ${table}`;
  if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([container]);
}

// Botón para invertir matriz global
const invertGlobalBtn = document.getElementById('invertGlobalBtn');
if (invertGlobalBtn) invertGlobalBtn.addEventListener('click', () => { renderGlobalInverseMatrixAdj(); });

// Construir la matriz de fuerzas (vector F) siguiendo el orden global de DOF
function assembleForceVector(labels) {
  // labels: orden global (ej. X1, Y2, X3, Y4,...)
  const F = labels.map(lbl => {
    const axis = lbl[0]; const n = Number(lbl.slice(1));
    // encontrar nodo con dof correspondiente
    const node = nodes.find(nd => (axis === 'X' ? nd.dofX === n : nd.dofY === n));
    if (!node) return 0;
    // sumar cargas que coinciden en posición y dirección
    const sum = loads.reduce((acc, l) => {
      const samePos = Number(l.x) === Number(node.x) && Number(l.y) === Number(node.y);
      const sameDir = (axis === 'X' && l.dir === 'horizontal') || (axis === 'Y' && l.dir === 'vertical');
      return acc + (samePos && sameDir ? Number(l.value) : 0);
    }, 0);
    return sum;
  });
  return F;
}

function renderForceMatrix() {
  const container = document.getElementById('forceMatrix'); if (!container) return;
  // usar el mismo orden que la matriz global
  const { labels } = assembleGlobalMatrix();
  const F = assembleForceVector(labels);
  // dividir según GDL: FD (DOF libres) y FDR (restantes: restringidos)
  const { constrained } = getConstrainedAndFreeDOFs(labels);
  // Alinear FD con KDD: usar exactamente las mismas filas que KDD (labelsFree)
  const { labelsFree } = assembleKDD();
  const shownFree = labelsFree;
  const FD = assembleReducedForceVectorFD(shownFree);
  const FDR = constrained.map(lbl => {
    const idx = labels.indexOf(lbl);
    return idx >= 0 ? F[idx] : 0;
  });
  // Render FD
  const fdHeader = ['DOF', 'F'];
  const fdRows = shownFree.length ? shownFree.map((lbl, i) => `<tr><th>${lbl}</th><td>${Number(FD[i]).toFixed(2)}</td></tr>`).join('') : '<tr><td colspan="2" class="muted">Sin DOF libres</td></tr>';
  const fdTable = `<table class="matrix-table"><caption>FD — Fuerzas en DOF libres</caption><thead><tr><th>${fdHeader[0]}</th><th>${fdHeader[1]}</th></tr></thead><tbody>${fdRows}</tbody></table>`;
  // Render FDR (resto)
  const fdrHeader = ['DOF', 'F'];
  const fdrRows = constrained.length ? constrained.map((lbl, i) => `<tr><th>${lbl}</th><td>${Number(FDR[i]).toFixed(2)}</td></tr>`).join('') : '<tr><td colspan="2" class="muted">Sin DOF restringidos</td></tr>';
  const fdrTable = `<table class="matrix-table"><caption>FDR — Fuerzas en DOF restringidos</caption><thead><tr><th>${fdrHeader[0]}</th><th>${fdrHeader[1]}</th></tr></thead><tbody>${fdrRows}</tbody></table>`;
  container.innerHTML = `<span class="label">Vector de Fuerzas — Total DOF: ${labels.length}</span>${fdTable}${fdrTable}`;
}

// Helper: compute δ_D using KDD inverse and F_D (free DOFs only)
function computeDeltaFree() {
  const { labelsFree, KDD } = assembleKDD();
  if (!labelsFree.length) return { labelsFree: [], deltaFree: [] };
  const FD = assembleReducedForceVectorFD(labelsFree);
  const invKDD = invertMatrixAdjugate(KDD);
  if (!invKDD) return { labelsFree: [], deltaFree: [] };
  const deltaFree = invKDD.map(row => row.reduce((acc, v, j) => acc + v * FD[j], 0));
  return { labelsFree, deltaFree };
}

// Render AR = KRD · δ_D + FDR (reacciones en DOF restringidos)
function renderAR() {
  const container = document.getElementById('globalAR'); if (!container) return;
  const { labels, global } = assembleGlobalMatrix();
  const { free, constrained } = getConstrainedAndFreeDOFs(labels);
  const idxFree = free.map(l => labels.indexOf(l)).filter(i => i >= 0);
  const idxRes = constrained.map(l => labels.indexOf(l)).filter(i => i >= 0);
  // KRD: filas restringidas, columnas libres
  const KRD = idxRes.map(ri => idxFree.map(ci => global[ri][ci]));
  const { labelsFree, deltaFree } = computeDeltaFree();
  if (!labelsFree.length || !deltaFree.length) { container.innerHTML = '<div class="muted">No se pueden calcular AR: faltan DOF libres o KDD es singular.</div>'; return; }
  // map deltaFree to the idxFree order used for KRD
  const deltaByFreeLabel = new Map(labelsFree.map((l, i) => [l, deltaFree[i]]));
  const deltaVec = idxFree.map(i => deltaByFreeLabel.get(labels[i]) ?? 0);
  // FDR: fuerzas en DOF restringidos
  const F = assembleForceVector(labels);
  const FDR = idxRes.map(i => F[i]);
  // AR = KRD * δ_D + FDR
  const AR = KRD.map(row => row.reduce((acc, v, j) => acc + v * deltaVec[j], 0));
  const ARsum = AR.map((val, i) => val + (FDR[i] || 0));
  // Render
  const rows = idxRes.map((ri, i) => `<tr><th>${labels[ri]}</th><td>${Number(ARsum[i]).toFixed(4)}</td></tr>`).join('');
  const table = `<table class="matrix-table"><caption>AR = KRD·δ_D + FDR</caption><thead><tr><th>DOF restringido</th><th>AR</th></tr></thead><tbody>${rows}</tbody></table>`;
  container.innerHTML = `<span class="label">AR — tamaño: ${idxRes.length}</span>${table}`;
}

// (Se removió la sección de Matriz 1/0 y núcleo axial por solicitud)


    // --- Método del adjunto (adjugate): Inversa = Adj(K) / det(K) ---
    function determinantLU(mat) {
      const n = mat.length;
      const A = mat.map(r => r.map(Number));
      let det = 1;
      for (let i = 0; i < n; i++) {
        // pivoteo parcial
        let pivotRow = i;
        let maxAbs = Math.abs(A[i][i]);
        for (let r = i + 1; r < n; r++) {
          const val = Math.abs(A[r][i]);
          if (val > maxAbs) { maxAbs = val; pivotRow = r; }
        }
        if (maxAbs < 1e-14) return 0; // singular
        if (pivotRow !== i) {
          [A[i], A[pivotRow]] = [A[pivotRow], A[i]];
          det *= -1; // cambio de signo por swap
        }
        const pivot = A[i][i];
        det *= pivot;
        for (let r = i + 1; r < n; r++) {
          const factor = A[r][i] / pivot;
          for (let c = i; c < n; c++) {
            A[r][c] -= factor * A[i][c];
          }
        }
      }
      return det;
    }

    function minorMatrix(mat, row, col) {
      return mat.filter((_, r) => r !== row).map(rArr => rArr.filter((_, c) => c !== col));
    }

    function invertMatrixAdjugate(mat) {
      const n = mat.length;
      if (!n) return null;
      if (!mat.every(r => r.length === n)) return null;
      const det = determinantLU(mat);
      if (Math.abs(det) < 1e-14) return null;
      // matriz de cofactores
      const cof = Array.from({ length: n }, () => Array(n).fill(0));
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const minor = minorMatrix(mat, i, j);
          const md = determinantLU(minor);
          const sign = ((i + j) % 2 === 0) ? 1 : -1;
          cof[i][j] = sign * md;
        }
      }
      // adjunta = traspuesta de cofactores
      const adj = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => cof[j][i]));
      // inversa = adj / det
      return adj.map(r => r.map(v => v / det));
    }

    function renderGlobalInverseMatrixAdj() {
      const container = document.getElementById('globalMatrixInverse'); if (!container) return;
      const { labels, global } = assembleGlobalMatrix();
      if (!labels.length) { container.innerHTML = '<div class="muted">No hay matriz global para invertir.</div>'; return; }
      const inv = invertMatrixAdjugate(global);
      if (!inv) { container.innerHTML = '<div class="muted">La matriz global es singular (det≈0) — no se puede obtener inversa por adjunto.</div>'; return; }
      const rowsHtml = inv.map((row, i) => `<tr><th>${labels[i]}</th>${row.map(v => `<td>${Number(v).toExponential(6)}</td>`).join('')}</tr>`).join('');
      const header = [''].concat(labels).map(h => `<th>${h}</th>`).join('');
      const table = `<table class=\"matrix-table\"><caption>Inversa (método del adjunto)</caption><thead><tr>${header}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
      container.innerHTML = `<span class=\"label\">Matriz Global Inversa (Adjunto) — DOF: ${labels.length}</span>
        <div class=\"dof-vector\" style=\"margin-top:6px\">Definición: $$[K]^{-1} = \\frac{\\operatorname{Adj}(K)}{\\det(K)}$$</div>
        ${table}`;
      if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([container]);
    }

    // Determinar DOF restringidos por reacciones y libres (desplazamientos)
    function getConstrainedAndFreeDOFs(labels) {
      const constrained = new Set();
      // Por tipo de soporte: simple => Y restringido; empotrado => X e Y restringidos; none => libres
      nodes.forEach(n => {
        if (n.supportType === 'simple') {
          if (typeof n.dofY !== 'undefined') constrained.add(`Y${n.dofY}`);
        } else if (n.supportType === 'empotrado') {
          if (typeof n.dofX !== 'undefined') constrained.add(`X${n.dofX}`);
          if (typeof n.dofY !== 'undefined') constrained.add(`Y${n.dofY}`);
        }
      });
      const free = labels.filter(l => !constrained.has(l));
      return { constrained: Array.from(constrained), free };
    }

    // Ordenar DOF siguiendo el patrón X1, Y2, X3, Y4, ...
    function orderLabelsPattern(labelArray, desiredLen) {
      const set = new Set(labelArray);
      if (!set.size) return [];
      const maxN = Math.max(0, Number(desiredLen) || 0);
      const wantedForN = (n) => (n % 2 === 1 ? `X${n}` : `Y${n}`);
      const ordered = [];
      // construir solo la secuencia continua desde 1: X1, Y2, X3, Y4, ...
      for (let n = 1; n <= maxN; n++) {
        const desired = wantedForN(n);
        if (!set.has(desired)) break; // detener en el primer hueco para no saltar números
        ordered.push(desired);
      }
      return ordered;
    }

    // Construir submatriz KDD: tomar filas y columnas de K global correspondientes a DOF libres
    function assembleKDD() {
      const { labels, global } = assembleGlobalMatrix();
      const { free } = getConstrainedAndFreeDOFs(labels);
      // Selección: tomar los primeros GDL libres siguiendo orden X ascendente, luego Y ascendente
      const xs = free.filter(l => l.startsWith('X')).sort((a,b) => Number(a.slice(1)) - Number(b.slice(1)));
      const ys = free.filter(l => l.startsWith('Y')).sort((a,b) => Number(a.slice(1)) - Number(b.slice(1)));
      const orderedFree = xs.concat(ys);
      const { dof } = computeDegreesOfFreedom();
      const selected = orderedFree.slice(0, Math.max(0, dof));
      const missing = orderedFree.slice(selected.length);
      const idx = selected.map(l => labels.indexOf(l));
      const KDD = idx.map(i => idx.map(j => global[i][j]));
      return { labelsFree: selected, KDD, desiredSeq: selected, missing };
    }

    function renderKDDMatrix() {
      const container = document.getElementById('globalKDD'); if (!container) return;
      const { labelsFree, KDD, desiredSeq, missing } = assembleKDD();
      if (!labelsFree.length) { container.innerHTML = '<div class=\"muted\">No hay DOF libres para KDD.</div>'; return; }
      const G = KDD.map(row => row.map(v => Number(v).toFixed(4)));
      const header = [''].concat(labelsFree).map(h => `<th>${h}</th>`).join('');
      const rowsHtml = G.map((row, i) => `<tr><th>${labelsFree[i]}</th>${row.map(v => `<td>${v}</td>`).join('')}</tr>`).join('');
      const table = `<table class=\"matrix-table\"><caption>Submatriz KDD (DOF libres)</caption><thead><tr>${header}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
      const info1 = `<div class=\"dof-vector\">Secuencia deseada (por GDL=${desiredSeq.length}): [${desiredSeq.join(', ')}]</div>`;
      const info2 = missing.length ? `<div class=\"dof-vector\" style=\"color:#b02a2a\">Faltantes: [${missing.join(', ')}] — no incluidos por estar restringidos o inexistentes.</div>` : '';
      const info3 = `<div class=\"dof-vector\">DOF libres usados: [${labelsFree.join(', ')}]</div>`;
      container.innerHTML = `<span class=\"label\">KDD — tamaño: ${labelsFree.length}</span>${info1}${info2}${info3}${table}`;
    }

    // Inversa de KDD usando método del adjunto
    function renderKDDInverse() {
      const container = document.getElementById('kddInverse'); if (!container) return;
      const { labelsFree, KDD } = assembleKDD();
      if (!labelsFree.length) { container.innerHTML = '<div class="muted">No hay KDD para invertir.</div>'; return; }
      const inv = invertMatrixAdjugate(KDD);
      if (!inv) { container.innerHTML = '<div class="muted">KDD es singular (det≈0); no tiene inversa.</div>'; return; }
      const header = [''].concat(labelsFree).map(h => `<th>${h}</th>`).join('');
      const rowsHtml = inv.map((row, i) => `<tr><th>${labelsFree[i]}</th>${row.map(v => `<td>${Number(v).toExponential(6)}</td>`).join('')}</tr>`).join('');
      const table = `<table class="matrix-table"><caption>Inversa de KDD</caption><thead><tr>${header}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
      container.innerHTML = `<span class="label">[KDD]^{-1} — tamaño: ${labelsFree.length}</span>${table}`;
    }

// Matriz de fuerzas se calcula automáticamente en draw()

// Calcular esfuerzo axial simple: sigma = N / A
function computeElementStress(barId, axialForce) {
  const b = bars.find(x => x.id === Number(barId)); if (!b) return null;
  const area = Number(b.area) || 0;
  if (!area) return null;
  // axialForce is expected in kN (user input). We'll show stress in kN/unit_area.
  const sigma = Number(axialForce) / area; // kN per area unit
  return { sigma, area };
}

// Cálculo automático: ya se invoca en draw()

// KDD inversa y F_D/δ_D ahora se calculan automáticamente en draw()

function renderElementStress(barId, axialForce) {
  const container = document.getElementById('stressResult'); if (!container) return;
  const sel = document.getElementById('barSelectMatrix');
  const label = sel && sel.selectedOptions && sel.selectedOptions[0] ? sel.selectedOptions[0].text : '';
  if (!barId) { container.innerHTML = '<div class="muted">Seleccione una barra primero.</div>'; return; }
  if (axialForce === '' || axialForce === null || isNaN(Number(axialForce))) { container.innerHTML = '<div class="muted">Introduce un valor de fuerza axial (kN).</div>'; return; }
  const res = computeElementStress(barId, axialForce);
  if (!res) { container.innerHTML = '<div class="muted">No se puede calcular: área inválida.</div>'; return; }
  const sVal = res.sigma; const aVal = res.area;
  // Mostrar numérico y fórmula en LaTeX
  const numeric = `${sVal.toFixed(3)} (kN / unidad_area)`;
  const latex = `\\[\\sigma = \\dfrac{N}{A} = \\dfrac{${Number(axialForce).toFixed(2)}}{${aVal}} = ${sVal.toFixed(3)}\\]`;
  container.innerHTML = `<div class="label">Esfuerzo axial — ${label}</div><div class="stress-latex">$$${latex}$$</div><div style="margin-top:8px">Resultado: <span class="value">${numeric}</span></div>`;
  if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([container]);
}

// listener del botón calcular esfuerzo
const calcStressBtn = document.getElementById('calcStressBtn');
if (calcStressBtn) calcStressBtn.addEventListener('click', () => {
  const sel = document.getElementById('barSelectMatrix'); if (!sel) return;
  const barId = sel.value;
  const loadSel = document.getElementById('loadSelectForStress'); if (!loadSel) return;
  const loadId = loadSel.value;
  if (!loadId) { const container = document.getElementById('stressResult'); if (container) container.innerHTML = '<div class="muted">Seleccione una carga válida.</div>'; return; }
  const axial = computeAxialFromLoad(loadId, barId);
  if (!axial) { const container = document.getElementById('stressResult'); if (container) container.innerHTML = '<div class="muted">No se pudo proyectar la carga sobre la barra.</div>'; return; }
  // mostrar también valor proyectado y la carga origen
  const N = axial.N;
  renderElementStress(barId, N);
});

// listeners para la UI de matriz elemental
// Matrices elementales se renderizan automáticamente (todas las barras)

// listeners (si los elementos existen en la página)
if (addNodeBtn) addNodeBtn.addEventListener('click', function () { addNode(); renderFormulas(); });
if (addBarBtn) addBarBtn.addEventListener('click', function () { addBar(); renderFormulas(); });
if (addLoadBtn) addLoadBtn.addEventListener('click', function () { addLoad(); renderFormulas(); });
const clearNodesBtn = document.getElementById('clearNodes');
if (clearNodesBtn) clearNodesBtn.addEventListener('click', () => { if (confirm('Borrar todos los nodos y barras?')) { nodes = []; bars = []; updateNodeSelects(); draw(); renderFormulas(); } });
const clearAllBtn = document.getElementById('clearAll');
if (clearAllBtn) clearAllBtn.addEventListener('click', () => { if (confirm('Borrar toda la estructura?')) { nodes = []; bars = []; loads = []; updateNodeSelects(); draw(); renderFormulas(); } });

// --- Guardar/Cargar en almacenamiento local ---
const STORAGE_KEY = 'rodo_workspace_v1';
const STORAGE_HISTORY_KEY = 'rodo_workspace_history_v1';

function saveWorkspace() {
  try {
    const payload = {
      timestamp: Date.now(),
      nextDofNumber,
      nodes,
      bars,
      loads
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    // Append to history list
    const histRaw = localStorage.getItem(STORAGE_HISTORY_KEY);
    const hist = histRaw ? JSON.parse(histRaw) : [];
    const name = `Snap ${new Date(payload.timestamp).toLocaleString()}`;
    hist.push({ name, payload });
    localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(hist));
    const status = document.getElementById('status');
    if (status) status.textContent = 'Guardado localmente.';
    renderSaveHistory();
  } catch (e) {
    alert('No se pudo guardar localmente.');
  }
}

function loadWorkspace() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) { alert('No hay datos guardados.'); return; }
    const data = JSON.parse(raw);
    nextDofNumber = Number(data.nextDofNumber) || nextDofNumber;
    nodes = Array.isArray(data.nodes) ? data.nodes : [];
    bars = Array.isArray(data.bars) ? data.bars : [];
    loads = Array.isArray(data.loads) ? data.loads : [];
    updateNodeSelects(); renderLoadList(); draw(); renderFormulas();
    const status = document.getElementById('status');
    if (status) status.textContent = 'Datos cargados desde caché.';
  } catch (e) {
    alert('No se pudo cargar datos.');
  }
}

function loadWorkspaceFromHistory(index = null) {
  try {
    const histRaw = localStorage.getItem(STORAGE_HISTORY_KEY);
    const hist = histRaw ? JSON.parse(histRaw) : [];
    if (!hist.length) { alert('No hay historial guardado.'); return; }
    const item = index === null ? hist[hist.length - 1] : hist[index];
    if (!item) { alert('Índice de historial inválido.'); return; }
    const data = item.payload;
    nextDofNumber = Number(data.nextDofNumber) || nextDofNumber;
    nodes = Array.isArray(data.nodes) ? data.nodes : [];
    bars = Array.isArray(data.bars) ? data.bars : [];
    loads = Array.isArray(data.loads) ? data.loads : [];
    updateNodeSelects(); renderLoadList(); draw(); renderFormulas();
    const status = document.getElementById('status');
    if (status) status.textContent = `Cargado: ${item.name}`;
  } catch (e) {
    alert('No se pudo cargar del historial.');
  }
}

function deleteWorkspaceFromHistory(index) {
  try {
    const histRaw = localStorage.getItem(STORAGE_HISTORY_KEY);
    const hist = histRaw ? JSON.parse(histRaw) : [];
    if (index < 0 || index >= hist.length) return;
    hist.splice(index, 1);
    localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(hist));
    renderSaveHistory();
  } catch (e) {
    alert('No se pudo eliminar del historial.');
  }
}

function renderSaveHistory() {
  const container = document.getElementById('saveHistory');
  if (!container) return;
  const histRaw = localStorage.getItem(STORAGE_HISTORY_KEY);
  const hist = histRaw ? JSON.parse(histRaw) : [];
  if (!hist.length) { container.innerHTML = '<div class="muted">Sin historial</div>'; return; }
  container.innerHTML = '';
  hist.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'list-item';
    const left = document.createElement('div');
    left.textContent = item.name;
    const actions = document.createElement('div');
    const loadBtn = document.createElement('button');
    loadBtn.textContent = 'Cargar';
    loadBtn.className = 'ghost';
    loadBtn.addEventListener('click', () => loadWorkspaceFromHistory(idx));
    const delBtn = document.createElement('button');
    delBtn.textContent = 'Eliminar';
    delBtn.className = 'ghost';
    delBtn.style.marginLeft = '6px';
    delBtn.addEventListener('click', () => deleteWorkspaceFromHistory(idx));
    actions.appendChild(loadBtn);
    actions.appendChild(delBtn);
    row.appendChild(left);
    row.appendChild(actions);
    container.appendChild(row);
  });
}

// Crear botones de guardar/cargar si no existen en el HTML
function ensureSaveLoadButtons() {
  let saveBtn = document.getElementById('saveWorkspace');
  let loadBtn = document.getElementById('loadWorkspace');
  if (!saveBtn || !loadBtn) {
    const container = document.getElementById('status')?.parentElement || document.body;
    const wrap = document.createElement('div');
    wrap.style.margin = '10px 0';
    wrap.style.display = 'flex';
    wrap.style.gap = '8px';
    saveBtn = document.createElement('button');
    saveBtn.id = 'saveWorkspace';
    saveBtn.textContent = 'Guardar';
    saveBtn.className = 'ghost';
    loadBtn = document.createElement('button');
    loadBtn.id = 'loadWorkspace';
    loadBtn.textContent = 'Cargar';
    loadBtn.className = 'ghost';
    wrap.appendChild(saveBtn);
    wrap.appendChild(loadBtn);
    container.appendChild(wrap);
  }
  saveBtn.addEventListener('click', saveWorkspace);
  loadBtn.addEventListener('click', loadWorkspace);
}

// inicial con estructura simple de ejemplo
function initSample() {
  nextDofNumber = 1;
  // Asignación solicitada: D = (1,2), A = (3,4), y así sucesivamente
  nodes = [
    { id: 1, name: 'A', x: 0, y: 144, supportType: 'empotrado', dofX: 3, dofY: 4 },
    { id: 2, name: 'B', x: 108, y: 144, supportType: 'empotrado', dofX: 5, dofY: 6 },
    { id: 3, name: 'C', x: 216, y: 144, supportType: 'empotrado', dofX: 7, dofY: 8 },
    { id: 4, name: 'D', x: 108, y: 0, supportType: 'none', dofX: 1, dofY: 2 }
  ];
  bars = [{ id: 1, label: 'AD', from: 1, to: 4, area: 2 }, { id: 2, label: 'BD', from: 2, to: 4, area: 1 }, { id: 3, label: 'CD', from: 3, to: 4, area: 2 }];
  loads = [{ id: 1, x: 108, y: 0, value: -24, dir: 'vertical' }]; // ejemplo (value negative = hacia abajo)
  updateNodeSelects(); renderLoadList(); draw(); renderFormulas();
  ensureSaveLoadButtons();
}

// configurar canvas y arrancar
resizeCanvas();
initSample();

// No cambiar tamaño del canvas automáticamente; se mantiene el tamaño definido en el HTML

// --- Vector de fuerzas reducido F_D y desplazamientos δ_D ---
function assembleReducedForceVectorFD(labelsFree) {
  // Usa la misma lógica que assembleForceVector pero filtrada a DOF libres y en su orden
  return labelsFree.map(lbl => {
    const axis = lbl[0]; const n = Number(lbl.slice(1));
    const node = nodes.find(nd => (axis === 'X' ? nd.dofX === n : nd.dofY === n));
    if (!node) return 0;
    const sum = loads.reduce((acc, l) => {
      const samePos = Number(l.x) === Number(node.x) && Number(l.y) === Number(node.y);
      const sameDir = (axis === 'X' && l.dir === 'horizontal') || (axis === 'Y' && l.dir === 'vertical');
      return acc + (samePos && sameDir ? Number(l.value) : 0);
    }, 0);
    return sum;
  });
}

function renderReducedForceAndDisplacements() {
  const fdContainer = document.getElementById('globalFD');
  const dispContainer = document.getElementById('displacementsD');
  if (!fdContainer || !dispContainer) return;
  const { labelsFree, KDD } = assembleKDD();
  if (!labelsFree.length) { fdContainer.innerHTML = '<div class="muted">No hay DOF libres para F_D.</div>'; dispContainer.innerHTML = ''; return; }
  const FD = assembleReducedForceVectorFD(labelsFree);
  // Render F_D
  const fdRows = labelsFree.map((lbl, i) => `<tr><th>${lbl}</th><td>${Number(FD[i]).toFixed(2)}</td></tr>`).join('');
  const fdTable = `<table class="matrix-table"><caption>Vector de fuerzas reducido F_D</caption><thead><tr><th>DOF</th><th>F</th></tr></thead><tbody>${fdRows}</tbody></table>`;
  fdContainer.innerHTML = `<span class="label">F_D — tamaño: ${labelsFree.length}</span>${fdTable}`;
  // Calcular δ_D = [KDD]^{-1} · F_D (por adjunto)
  const invKDD = invertMatrixAdjugate(KDD);
  if (!invKDD) { dispContainer.innerHTML = '<div class="muted">KDD es singular; no se pueden obtener desplazamientos.</div>'; return; }
  const delta = invKDD.map(row => row.reduce((acc, v, j) => acc + v * FD[j], 0));
  // Agregar también los DOF restringidos (FDR) con desplazamiento 0
  const { labels } = assembleGlobalMatrix();
  const { constrained } = getConstrainedAndFreeDOFs(labels);
  const dFreeRows = labelsFree.map((lbl, i) => `<tr><th>${lbl}</th><td>${Number(delta[i]).toExponential(6)}</td></tr>`).join('');
  const dResRows = constrained.map(lbl => `<tr><th>${lbl}</th><td>0.000000e+0</td></tr>`).join('');
  const dTable = `<table class="matrix-table"><caption>Desplazamientos δ (incluye FDR=0)</caption><thead><tr><th>DOF</th><th>δ</th></tr></thead><tbody>${dFreeRows}${dResRows}</tbody></table>`;
  dispContainer.innerHTML = `<span class="label">δ — libres: ${labelsFree.length} · restringidos: ${constrained.length}</span>${dTable}`;
}
