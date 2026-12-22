import {Path, DataUtils} from 'three';

// The original 78 × 78 path from лого.svg, including the two longer points.
const logoPath = 'M25.924 32.5532L11.2667 13.6893C10.0503 12.1283 12.0573 10.1111 13.6285 11.3275L32.5329 25.924C33.2121 26.4511 34.2156 26.0355 34.3271 25.1739L37.2971 1.47485C37.5404 -0.491618 40.3887 -0.491618 40.6421 1.47485L43.683 25.1638C43.7945 26.0254 44.798 26.4308 45.4772 25.9037L74.1836 2.10333C75.7446 0.886963 77.7618 2.89398 76.5454 4.46514L52.076 32.5127C51.5489 33.1918 51.9645 34.1953 52.8261 34.3068L76.5251 37.2768C78.4916 37.5201 78.4916 40.3684 76.5251 40.6218L52.8362 43.6628C51.9746 43.7743 51.5692 44.7778 52.0963 45.4569L66.7536 64.3107C67.97 65.8717 65.963 67.8889 64.3918 66.6725L45.4873 52.076C44.8082 51.5489 43.8047 51.9645 43.6932 52.8261L40.7232 76.5251C40.4799 78.4916 37.6316 78.4916 37.3782 76.5251L34.3372 52.8362C34.2257 51.9746 33.2222 51.5692 32.5431 52.0963L4.54621 76.586C2.98518 77.8023 0.968038 75.7953 2.1844 74.2242L25.924 45.4873C26.4511 44.8082 26.0355 43.8047 25.1739 43.6932L1.47488 40.7232C-0.491627 40.4799 -0.491627 37.6316 1.47488 37.3782L25.1637 34.3372C26.0254 34.2257 26.4308 33.2222 25.9037 32.5431L25.924 32.5532Z';
const logo = new Path2D(logoPath);
const logoSizes = {star: .318, minimal: .245, lattice: .32, blind: .32};
const dieSize = logoSizes.star;
export const dieWidth = 512;
export const printScale = 1536;

// Work in units of the short edge. Red carries the foil, green the blind embossing.
export function makePrint(portrait, variant) {
  const logoSize = logoSizes[variant];
  const size = printScale;
  const canvas = document.createElement('canvas');
  canvas.width = portrait ? size : size * 1.5;
  canvas.height = portrait ? size * 1.5 : size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(size, size);
  ctx.lineCap = 'round';

  if (variant === 'star') drawWaves(ctx, portrait);
  if (variant === 'lattice' || variant === 'blind') drawLattice(ctx, variant === 'blind', portrait);
  star(ctx, 0, 0, logoSize);
  return {canvas, dieScale: printScale / dieWidth * dieSize / logoSize};
}

function star(ctx, x, y, extent, ink = '#ff0000', stroke = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(extent / 78, extent / 78);
  ctx.translate(-39, -39);
  ctx.fillStyle = ink;
  ctx.fill(logo);
  if (stroke) {
    ctx.strokeStyle = ink;
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke * 78 / extent;
    ctx.stroke(logo);
  }
  ctx.restore();
}

function drawLattice(ctx, blind, portrait) {
  // Widen the mobile print mask without changing the relief or grid spacing.
  const extra = blind && portrait ? .0012 : 0;
  const pitch = .18;
  const ink = blind ? '#00ff00' : '#ff0000';
  ctx.lineWidth = blind ? .0028 + extra : .0016;
  ctx.strokeStyle = ink;
  ctx.beginPath();
  // In grid coordinates the central diamond is a square. Stop the inner
  // diagonals at its border so all four sides keep their full line weight.
  ctx.save();
  ctx.rotate(Math.PI/4);
  const step = pitch/Math.SQRT2;
  for (let direction = 0; direction < 2; direction++) {
    for (let i = -8; i <= 8; i++) {
      const offset = i*step;
      ctx.moveTo(-1, offset);
      if (Math.abs(i) < 2) {
        ctx.lineTo(-2*step, offset);
        ctx.moveTo(2*step, offset);
      }
      ctx.lineTo(1, offset);
    }
    ctx.rotate(Math.PI/2);
  }
  ctx.restore();
  ctx.stroke();
  // Alternate rows have a half-step offset, so each intersection carries a mark.
  for (let row = -9; row <= 9; row++) {
    for (let col = -5; col <= 5; col++) {
      const column = 2*col + (row & 1);
      if (Math.abs(column) + Math.abs(row) < 4) continue;
      star(ctx, column*pitch/2, row*pitch/2, .042, ink, extra);
    }
  }
}

function drawWaves(ctx, portrait) {
  // Transpose the sweep along the long edge on a phone. Keep the mark upright.
  function point(x, y) {
    return portrait ? [-y, -x] : [x, y];
  }

  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.scale(sign, sign);
    for (let i = 0; i <= 27; i++) {
      const t = i / 27;
      ctx.beginPath();
      ctx.moveTo(...point(-.9, .18 - t * .65));
      ctx.bezierCurveTo(...point(-.43, .22 - t * .62), ...point(-.52, -.29 - t * .16),
        ...point(-.018, -.31 - t * .058));
      ctx.bezierCurveTo(...point(.37, -.325 + t * .01), ...point(.48, -.46 + t * .33),
        ...point(.69 + t * .35, -.75));
      ctx.lineWidth = i === 4 ? .00165 : .00265;
      ctx.strokeStyle = i === 4 ? '#ff0000' : '#00ff00';
      ctx.stroke();
    }
    ctx.restore();
  }

  const satellites = [
    [-.547, .245, .058], [-.46, .187, .021], [-.388, .282, .014],
    [-.314, -.088, .027], [-.195, -.214, .014],
    [.505, -.226, .068], [.604, -.117, .023], [.341, .081, .029],
    [.24, .216, .016], [.49, -.056, .013]
  ];
  for (const [x, y, diameter] of satellites) star(ctx, ...point(x, y), diameter);
  ctx.fillStyle = '#ff0000';
  for (const [x, y, radius] of [
    [-.585,.17,.003],[-.495,.301,.005],[-.427,.228,.003],[-.364,.16,.004],
    [-.277,-.14,.005],[-.256,-.056,.0024],[-.085,-.214,.003],
    [.315,.151,.0045],[.438,-.163,.004],[.539,-.135,.0035],[.575,-.238,.0048],
    [.442,-.05,.0028],[.16,.237,.0035]
  ]) {
    ctx.beginPath();
    ctx.arc(...point(x,y),radius,0,Math.PI*2);
    ctx.fill();
  }
}

// Keep the straight rays as exact segments. Only the rounded joins need sampling.
function dieOutline() {
  const path = new Path();
  for (const [_, command, args] of logoPath.matchAll(/([MLC])([^MLCZ]+)/g)) {
    const points = args.trim().split(/\s+/).map(Number);
    if (command === 'M') path.moveTo(...points);
    if (command === 'L') path.lineTo(...points);
    if (command === 'C') path.bezierCurveTo(...points);
  }
  path.closePath();
  return path.getPoints(12).map(p => p.subScalar(39).multiplyScalar(dieSize * printScale / 78));
}

// The same high-precision die serves every size and orientation.
let dieData;
export function getDieData() {
  if (dieData) return dieData;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = dieWidth;
  const ctx = canvas.getContext('2d');
  ctx.translate(dieWidth/2, dieWidth/2);
  ctx.scale(printScale, printScale);
  star(ctx, 0, 0, dieSize);
  const image = ctx.getImageData(0, 0, dieWidth, dieWidth);
  const height = new Float32Array(dieWidth * dieWidth);
  const outline = dieOutline();
  const segments = [];
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i-1], b = outline[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    if (dx || dy) segments.push({a, dx, dy, inverse: 1 / (dx*dx + dy*dy)});
  }

  for (let i = 0; i < height.length; i++) {
    if (!image.data[i*4+3]) continue;
    const x = i % dieWidth + .5 - dieWidth/2;
    const y = Math.floor(i / dieWidth) + .5 - dieWidth/2;
    let nearest = Infinity;
    for (const {a, dx, dy, inverse} of segments) {
      const px = x - a.x, py = y - a.y;
      const t = Math.min(1, Math.max(0, (px*dx + py*dy) * inverse));
      const rx = px - t*dx, ry = py - t*dy;
      nearest = Math.min(nearest, rx*rx + ry*ry);
    }
    const distance = Math.sqrt(nearest);
    // Keep the bevel rising all the way to the intersection of the rays.
    // Capping the distance here creates a flat reflective patch at the centre.
    height[i] = .54 * (1 - Math.exp(-distance / 7)) + .46 * distance / 82;

  }


  // Soften the rolled edge in floating point, keeping the foil mask sharp.
  const buffer = new Float32Array(height.length);
  for (const [source, dest, stride] of [[height, buffer, 1], [buffer, height, dieWidth]]) {
    for (let i = 2*stride; i < source.length - 2*stride; i++) {
      dest[i] = (source[i-2*stride] + 4*source[i-stride] + 6*source[i]
        + 4*source[i+stride] + source[i+2*stride]) / 16;
    }
  }
  // Differentiate the full-precision field, independently of the 8-bit print.
  dieData = new Uint16Array(height.length * 4);
  for (let i = dieWidth*2; i < height.length - dieWidth*2; i++) {
    const horizontal = (height[i-2] - height[i+2]) * 1.9;
    const vertical = (height[i+2*dieWidth] - height[i-2*dieWidth]) * 1.9;
    dieData[i*4] = DataUtils.toHalfFloat(horizontal);
    dieData[i*4+1] = DataUtils.toHalfFloat(vertical);
    dieData[i*4+2] = DataUtils.toHalfFloat(height[i]);
  }
  return dieData;
}

export function cottonGrain() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  let seed = 585;
  function random() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const pixels = ctx.createImageData(512, 512);
  for (let i=0; i<pixels.data.length; i+=4) {
    const grey = 255 * (random() * .52 + random() * .48);
    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = grey;
    pixels.data[i+3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  for (let i=0; i<27000; i++) {
    const x=random()*512, y=random()*512, a=random()*Math.PI, len=random()*6+1;
    ctx.strokeStyle = i%2 ? 'rgba(255,255,255,.32)' : 'rgba(0,0,0,.32)';
    ctx.lineWidth = .4 + random()*.9;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(x+Math.cos(a)*len,y+Math.sin(a)*len);
    ctx.stroke();
  }
  // Keep the original height in red for foil. Wrap the slope samples
  // across tile edges and account for CanvasTexture's flipped Y axis.
  const relief = ctx.getImageData(0,0,512,512);
  const h = (x,y) => relief.data[((y & 511)*512+(x & 511))*4];
  for (let y=0; y<512; y++) {
    for (let x=0; x<512; x++) {
      const i = (y*512+x)*4;
      relief.data[i+1] = 127.5 + .68*(h(x-1,y)-h(x+1,y));
      relief.data[i+2] = 127.5 + .68*(h(x,y+1)-h(x,y-1));
    }
  }
  ctx.putImageData(relief,0,0);
  return canvas;
}
