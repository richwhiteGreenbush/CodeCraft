import * as THREE from 'three';

const CANVAS_W = 896;
const CANVAS_H = 570;
const SIGN_WIDTH = 5.6;
const SIGN_HEIGHT = SIGN_WIDTH * (CANVAS_H / CANVAS_W);
const POST_HEIGHT = 0.7;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSignCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#141820';
  roundRect(ctx, 0, 0, CANVAS_W, CANVAS_H, 28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 5;
  roundRect(ctx, 5, 5, CANVAS_W - 10, CANVAS_H - 10, 25);
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 56px sans-serif';
  ctx.fillText('CodeCraft', 48, 42);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = '400 30px sans-serif';
  ctx.fillText('Click to look around', 48, 112);

  const rows = [
    ['Mouse', 'look around'],
    ['W A S D', 'move  ·  Space jump  ·  Shift sprint'],
    ['Left click', 'break block (pink blocks are protected)'],
    ['Right click', 'place block, or program/run a pink block'],
    ['1–6', 'select block type'],
    ['Esc', 'release mouse'],
  ];

  let y = 195;
  for (const [key, desc] of rows) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 27px sans-serif';
    ctx.fillText(key, 48, y);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = '400 25px sans-serif';
    ctx.fillText(desc, 280, y);
    y += 58;
  }

  return canvas;
}

// A freestanding in-world sign showing the controls, planted near spawn so
// players see it as they arrive but aren't blocked from moving by a UI modal.
export function createEntryBillboard() {
  const group = new THREE.Group();

  const texture = new THREE.CanvasTexture(drawSignCanvas());
  texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(SIGN_WIDTH, SIGN_HEIGHT),
    new THREE.MeshBasicMaterial({ map: texture })
  );
  sign.position.set(0, POST_HEIGHT + SIGN_HEIGHT / 2, 0);
  group.add(sign);

  const postMat = new THREE.MeshStandardMaterial({ color: 0x5a3d22 });
  const postGeo = new THREE.BoxGeometry(0.22, POST_HEIGHT, 0.22);
  for (const dx of [-SIGN_WIDTH / 2 + 0.4, SIGN_WIDTH / 2 - 0.4]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(dx, POST_HEIGHT / 2, 0);
    post.castShadow = true;
    group.add(post);
  }

  return group;
}
