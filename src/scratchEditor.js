import { BLOCK_DEFS, CATEGORY_COLORS, COLOR_SWATCHES, blockDef, createNode } from './scriptBlocks.js';
import { resetExecution } from './scriptInterpreter.js';
import { ENTITY_BLOCK_TYPES } from './blocks.js';

let modalEl, paletteEl, workspaceEl, colorPreviewEl;
let initialized = false;

let currentEntity = null;
let onCloseCallback = null;
let onDestroyCallback = null;
let slotEls = [];
let dragState = null;

function ensureDom() {
  if (initialized) return;
  modalEl = document.getElementById('scratch-modal');
  modalEl.innerHTML = `
    <div class="scratch-panel">
      <div class="scratch-header">
        <h2><span class="swatch-preview" id="scratch-color-preview"></span>Program this block</h2>
        <div class="scratch-header-actions">
          <button type="button" class="scratch-destroy" title="This is the only way to remove this block">Destroy Block</button>
          <button type="button" class="scratch-close">Done</button>
        </div>
      </div>
      <div class="scratch-body">
        <div class="scratch-palette"></div>
        <div class="scratch-workspace"></div>
      </div>
    </div>
  `;
  paletteEl = modalEl.querySelector('.scratch-palette');
  workspaceEl = modalEl.querySelector('.scratch-workspace');
  colorPreviewEl = modalEl.querySelector('#scratch-color-preview');
  modalEl.querySelector('.scratch-close').addEventListener('click', () => closeScriptEditor());
  modalEl.querySelector('.scratch-destroy').addEventListener('click', () => {
    const entity = currentEntity;
    const destroy = onDestroyCallback;
    closeScriptEditor();
    if (entity && destroy) destroy(entity);
  });

  buildPalette();

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && currentEntity) closeScriptEditor();
  });

  initialized = true;
}

function buildPalette() {
  const categories = [];
  for (const def of BLOCK_DEFS) if (!categories.includes(def.category)) categories.push(def.category);
  const catLabel = { motion: 'Motion', control: 'Control', looks: 'Looks' };

  for (const cat of categories) {
    const catEl = document.createElement('div');
    catEl.className = 'palette-category';
    const h = document.createElement('h3');
    h.textContent = catLabel[cat] || cat;
    catEl.appendChild(h);

    for (const def of BLOCK_DEFS.filter((b) => b.category === cat)) {
      const b = document.createElement('div');
      b.className = 'palette-block';
      b.style.setProperty('--cat-color', CATEGORY_COLORS[cat]);
      b.textContent = def.label + (def.hasBody ? ' …' : '');
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        beginDrag(e, createNode(def.type), def);
      });
      catEl.appendChild(b);
    }
    paletteEl.appendChild(catEl);
  }
}

export function openScriptEditor(entity, { onClose, onDestroy } = {}) {
  ensureDom();
  currentEntity = entity;
  onCloseCallback = onClose || null;
  onDestroyCallback = onDestroy || null;
  modalEl.classList.remove('hidden');
  renderWorkspace();
}

export function isScriptEditorOpen() {
  return currentEntity !== null;
}

export function closeScriptEditor() {
  if (!modalEl) return;
  modalEl.classList.add('hidden');
  currentEntity = null;
  onDestroyCallback = null;
  const cb = onCloseCallback;
  onCloseCallback = null;
  if (cb) cb();
}

function renderWorkspace() {
  slotEls = [];
  workspaceEl.innerHTML = '';
  colorPreviewEl.style.background = currentEntity.color;
  renderBlockList(currentEntity.script, workspaceEl, 'Drag blocks here to program this block');
}

function renderBlockList(arr, container, rootHint) {
  if (arr.length === 0) {
    if (rootHint) {
      const hint = document.createElement('div');
      hint.className = 'workspace-empty-hint';
      hint.textContent = rootHint;
      container.appendChild(hint);
    }
    container.appendChild(makeSlot(arr, 0, true));
    return;
  }
  container.appendChild(makeSlot(arr, 0));
  arr.forEach((node, i) => {
    container.appendChild(makeBlockEl(node, arr));
    container.appendChild(makeSlot(arr, i + 1));
  });
}

function makeSlot(arr, index, empty = false) {
  const el = document.createElement('div');
  el.className = 'slot' + (empty ? ' empty' : '');
  el._dropTarget = { arr, index };
  slotEls.push(el);
  return el;
}

function makeBlockEl(node, parentArr) {
  const def = blockDef(node.type);
  const wrapper = document.createElement('div');
  wrapper.className = 'block';
  wrapper.style.setProperty('--cat-color', CATEGORY_COLORS[def.category]);

  const row = document.createElement('div');
  row.className = 'block-row';

  const label = document.createElement('span');
  label.className = 'block-label';
  label.textContent = def.label;
  row.appendChild(label);

  for (const p of def.params) {
    if (p.type === 'number') {
      const input = document.createElement('input');
      input.type = 'number';
      input.className = 'block-param';
      input.value = node[p.key];
      if (p.step !== undefined) input.step = p.step;
      if (p.min !== undefined) input.min = p.min;
      input.addEventListener('pointerdown', (e) => e.stopPropagation());
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        node[p.key] = Number.isFinite(v) ? v : p.default;
      });
      row.appendChild(input);
    } else if (p.type === 'color') {
      const swatches = document.createElement('span');
      swatches.className = 'block-swatches';
      for (const c of COLOR_SWATCHES) {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'block-swatch' + (node[p.key] === c ? ' selected' : '');
        sw.style.background = c;
        sw.addEventListener('pointerdown', (e) => e.stopPropagation());
        sw.addEventListener('click', (e) => {
          e.stopPropagation();
          node[p.key] = c;
          renderWorkspace();
        });
        swatches.appendChild(sw);
      }
      row.appendChild(swatches);
    } else if (p.type === 'blockType') {
      const swatches = document.createElement('span');
      swatches.className = 'block-swatches';
      for (const bt of ENTITY_BLOCK_TYPES) {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'block-swatch' + (node[p.key] === bt.id ? ' selected' : '');
        sw.style.background = bt.color;
        sw.title = bt.name;
        sw.addEventListener('pointerdown', (e) => e.stopPropagation());
        sw.addEventListener('click', (e) => {
          e.stopPropagation();
          node[p.key] = bt.id;
          renderWorkspace();
        });
        swatches.appendChild(sw);
      }
      row.appendChild(swatches);
    }
  }

  if (def.unit) {
    const unit = document.createElement('span');
    unit.className = 'block-unit';
    unit.textContent = def.unit;
    row.appendChild(unit);
  }

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'block-delete';
  del.textContent = '×';
  del.addEventListener('pointerdown', (e) => e.stopPropagation());
  del.addEventListener('click', (e) => {
    e.stopPropagation();
    const idx = parentArr.indexOf(node);
    if (idx >= 0) parentArr.splice(idx, 1);
    resetExecution(currentEntity);
    renderWorkspace();
  });
  row.appendChild(del);

  row.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const idx = parentArr.indexOf(node);
    if (idx === -1) return;
    parentArr.splice(idx, 1);
    resetExecution(currentEntity);
    renderWorkspace();
    beginDrag(e, node, def);
  });

  wrapper.appendChild(row);

  if (def.hasBody) {
    const body = document.createElement('div');
    body.className = 'block-body';
    body.style.setProperty('--cat-color', CATEGORY_COLORS[def.category]);
    renderBlockList(node.body, body, null);
    wrapper.appendChild(body);
  }

  return wrapper;
}

function beginDrag(e, node, def) {
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.style.background = CATEGORY_COLORS[def.category];
  ghost.textContent = def.label;
  document.body.appendChild(ghost);

  dragState = { node, def, ghost, activeSlotEl: null, overPalette: false };
  positionGhost(e.clientX, e.clientY);
  updateActiveSlot(e.clientX, e.clientY);

  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd, { once: true });
}

function positionGhost(x, y) {
  dragState.ghost.style.left = `${x}px`;
  dragState.ghost.style.top = `${y}px`;
}

function onDragMove(e) {
  positionGhost(e.clientX, e.clientY);
  updateActiveSlot(e.clientX, e.clientY);
}

function updateActiveSlot(x, y) {
  if (dragState.activeSlotEl) dragState.activeSlotEl.classList.remove('active');
  dragState.activeSlotEl = null;
  dragState.overPalette = false;

  const paletteRect = paletteEl.getBoundingClientRect();
  if (x >= paletteRect.left && x <= paletteRect.right && y >= paletteRect.top && y <= paletteRect.bottom) {
    dragState.overPalette = true;
    return;
  }

  let best = null;
  let bestDist = Infinity;
  for (const slot of slotEls) {
    const r = slot.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (x < r.left - 40 || x > r.right + 40) continue;
    const cy = r.top + r.height / 2;
    const dist = Math.abs(y - cy);
    if (dist < bestDist && dist < 60) {
      bestDist = dist;
      best = slot;
    }
  }
  if (best) {
    best.classList.add('active');
    dragState.activeSlotEl = best;
  }
}

function onDragEnd() {
  window.removeEventListener('pointermove', onDragMove);
  const { node, activeSlotEl, overPalette, ghost } = dragState;
  ghost.remove();

  if (!overPalette) {
    if (activeSlotEl && activeSlotEl._dropTarget) {
      const { arr, index } = activeSlotEl._dropTarget;
      arr.splice(index, 0, node);
    } else {
      currentEntity.script.push(node);
    }
  }
  // else: dropped on the palette -> discarded (trash)

  resetExecution(currentEntity);
  dragState = null;
  renderWorkspace();
}
