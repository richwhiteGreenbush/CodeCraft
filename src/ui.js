import { PLACEABLE_BLOCKS, BLOCK } from './blocks.js';

const KEY_TO_INDEX = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5 };

export function setupHotbar({ iconCanvases, onSelect }) {
  const container = document.getElementById('hotbar');
  const iconKeys = ['grass', 'dirt', 'rock', 'wood', 'glass'];
  const slots = [];

  PLACEABLE_BLOCKS.forEach((block, i) => {
    const slot = document.createElement('div');
    slot.className = 'hotbar-slot';
    if (block.id === BLOCK.PROGRAMMABLE) {
      slot.style.background = `linear-gradient(135deg, ${block.color}, #7a1f57)`;
      const glyph = document.createElement('span');
      glyph.className = 'programmable-glyph';
      glyph.textContent = '</>';
      slot.appendChild(glyph);
    } else {
      const canvas = iconCanvases[iconKeys[i]];
      if (canvas) slot.style.backgroundImage = `url(${canvas.toDataURL()})`;
    }

    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = String(i + 1);
    slot.appendChild(key);

    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = block.name;
    slot.appendChild(label);

    slot.addEventListener('click', () => select(i));
    container.appendChild(slot);
    slots.push(slot);
  });

  function select(index) {
    slots.forEach((s, i) => s.classList.toggle('active', i === index));
    onSelect(PLACEABLE_BLOCKS[index].id);
  }

  window.addEventListener('keydown', (e) => {
    if (e.code in KEY_TO_INDEX) select(KEY_TO_INDEX[e.code]);
  });

  select(0);
}

export function setupOverlay({ onPlay }) {
  const overlay = document.getElementById('overlay');
  overlay.addEventListener('click', () => onPlay());
  return {
    show(message) {
      if (message) overlay.querySelector('.cta').textContent = message;
      overlay.classList.remove('hidden');
    },
    hide() {
      overlay.classList.add('hidden');
    },
  };
}
