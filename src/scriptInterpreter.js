import { COLOR_SWATCHES } from './scriptBlocks.js';

const MAX_INSTRUCTIONS_PER_TICK = 400;

function rotateAroundY(x, z, radians) {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: x * cos + z * sin, z: -x * sin + z * cos };
}

// "Forward" at rotationY = 0 points along world +X (turning still rotates
// this direction, so a block can still curve/spin its path - only the
// baseline axis changed from -Z to +X).
function forwardDelta(steps, dt, rotationY) {
  return rotateAroundY(steps * dt, 0, rotationY);
}

// Advances one entity's script by dt seconds, but only while entity.running
// is true - scripts sit idle until explicitly started (see runScript below).
// Mutates entity.position, entity.rotationY, entity.color, entity.blockType,
// entity.execStack, entity.waitRemaining, entity.running.
//
// Semantics mirror Scratch: every instruction that isn't `wait` runs
// instantly and the interpreter keeps going within the same frame, so a
// `forever` loop full of motion blocks reads as continuous motion. Two yield
// points keep a runaway script from ever blocking a frame: (1) starting a
// `wait`, and (2) completing one full pass through a loop body. Unlike a
// `forever`-wrapped script, a plain sequential script simply stops (sets
// entity.running = false) once it runs off the end, rather than looping.
//
// `onDuplicate`, if given, is called synchronously whenever a `duplicate`
// node executes - the interpreter has no way to touch the world or other
// entities itself (it only knows about the one entity it's ticking), so
// entities.js supplies this hook and does the actual block placement there.
export function tickEntity(entity, dt, { onDuplicate } = {}) {
  if (!entity.running) return;
  if (!entity.script || entity.script.length === 0) {
    entity.running = false;
    return;
  }
  if (!entity.execStack || entity.execStack.length === 0) {
    entity.execStack = [{ body: entity.script, index: 0, kind: 'root' }];
    entity.waitRemaining = 0;
  }

  if (entity.waitRemaining > 0) {
    entity.waitRemaining -= dt;
    if (entity.waitRemaining > 0) return;
    entity.waitRemaining = 0;
  }

  let budget = MAX_INSTRUCTIONS_PER_TICK;
  const stack = entity.execStack;

  while (budget-- > 0) {
    if (stack.length === 0) {
      entity.running = false;
      return;
    }
    const frame = stack[stack.length - 1];

    if (frame.index >= frame.body.length) {
      if (frame.kind === 'forever') {
        frame.index = 0;
        return; // one full pass per frame
      }
      if (frame.kind === 'repeat') {
        frame.remaining -= 1;
        if (frame.remaining > 0) {
          frame.index = 0;
          return; // one full pass per frame
        }
        stack.pop();
        continue;
      }
      stack.pop();
      continue;
    }

    const node = frame.body[frame.index];
    frame.index++;

    switch (node.type) {
      case 'move_forward': {
        const delta = forwardDelta(node.steps, dt, entity.rotationY);
        entity.position.x += delta.x;
        entity.position.z += delta.z;
        break;
      }
      case 'move_up':
        entity.position.y += node.steps * dt;
        break;
      case 'move_y':
        entity.position.y += node.amount * dt;
        break;
      case 'turn':
        entity.rotationY += (node.degrees * Math.PI) / 180 * dt;
        break;
      case 'go_home':
        entity.position.copy(entity.homePosition);
        entity.rotationY = 0;
        break;
      case 'wait':
        entity.waitRemaining = Math.max(0, node.seconds);
        if (entity.waitRemaining > 0) return; // yield
        break;
      case 'set_color':
        entity.color = node.color;
        break;
      case 'random_color':
        entity.color = COLOR_SWATCHES[Math.floor(Math.random() * COLOR_SWATCHES.length)];
        break;
      case 'set_block_type':
        entity.blockType = node.blockType;
        break;
      case 'duplicate':
        onDuplicate?.();
        break;
      case 'repeat':
        stack.push({ body: node.body || [], index: 0, kind: 'repeat', remaining: node.times });
        break;
      case 'forever':
        stack.push({ body: node.body || [], index: 0, kind: 'forever' });
        break;
      default:
        break;
    }
  }
}

export function resetExecution(entity) {
  entity.execStack = null;
  entity.waitRemaining = 0;
}

// Starts (or restarts) a script from the top. This is the only thing that
// sets entity.running = true - scripts never self-trigger.
export function runScript(entity) {
  resetExecution(entity);
  entity.running = true;
}
