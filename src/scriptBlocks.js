// Shared vocabulary between the drag-and-drop editor (scratchEditor.js) and
// the runtime interpreter (scriptInterpreter.js), so both agree on what a
// block "is" without duplicating the list.

import { BLOCK } from './blocks.js';

export const CATEGORY_COLORS = {
  motion: '#4C97FF',
  control: '#FFAB19',
  looks: '#9966FF',
};

export const COLOR_SWATCHES = [
  '#ff4fa3', '#ff5b5b', '#ffb03b', '#ffe93b', '#7ee36b',
  '#3bd6ff', '#5b6bff', '#c15bff', '#ffffff', '#2b2b2b',
];

export const BLOCK_DEFS = [
  {
    type: 'move_forward',
    category: 'motion',
    label: 'Move forward',
    unit: 'steps/sec',
    params: [{ key: 'steps', type: 'number', default: 2, step: 0.5 }],
  },
  {
    type: 'move_up',
    category: 'motion',
    label: 'Move up',
    unit: 'steps/sec',
    params: [{ key: 'steps', type: 'number', default: 2, step: 0.5, min: 0 }],
  },
  {
    type: 'move_y',
    category: 'motion',
    label: 'Move Y by',
    unit: 'units/sec',
    params: [{ key: 'amount', type: 'number', default: 1, step: 0.5 }],
  },
  {
    type: 'turn',
    category: 'motion',
    label: 'Turn right',
    unit: 'deg/sec',
    params: [{ key: 'degrees', type: 'number', default: 90, step: 15 }],
  },
  {
    type: 'go_home',
    category: 'motion',
    label: 'Return to start',
    params: [],
  },
  {
    type: 'wait',
    category: 'control',
    label: 'Wait',
    unit: 'sec',
    params: [{ key: 'seconds', type: 'number', default: 1, step: 0.1, min: 0 }],
  },
  {
    type: 'repeat',
    category: 'control',
    label: 'Repeat',
    unit: 'times',
    params: [{ key: 'times', type: 'number', default: 4, step: 1, min: 1 }],
    hasBody: true,
  },
  {
    type: 'forever',
    category: 'control',
    label: 'Forever',
    params: [],
    hasBody: true,
  },
  {
    type: 'duplicate',
    category: 'control',
    label: 'Duplicate this block',
    params: [],
  },
  {
    type: 'set_color',
    category: 'looks',
    label: 'Set color',
    params: [{ key: 'color', type: 'color', default: '#ff4fa3' }],
  },
  {
    type: 'random_color',
    category: 'looks',
    label: 'Random color',
    params: [],
  },
  {
    type: 'set_block_type',
    category: 'looks',
    label: 'Set block type',
    // What this entity leaves behind (a regular, non-programmable block)
    // when it duplicates - see ENTITY_BLOCK_TYPES in blocks.js.
    params: [{ key: 'blockType', type: 'blockType', default: BLOCK.GRASS }],
  },
];

export function blockDef(type) {
  return BLOCK_DEFS.find((b) => b.type === type);
}

// Fresh instance of a block node (with default param values) for dropping
// a new copy from the palette into a workspace.
export function createNode(type) {
  const def = blockDef(type);
  const node = { type };
  for (const p of def.params) node[p.key] = p.default;
  if (def.hasBody) node.body = [];
  return node;
}
