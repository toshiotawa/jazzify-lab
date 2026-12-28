import { mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const root = join(import.meta.dirname, '..');
const art = join(root, 'src/game/balloonLongTone/art');
const generated = join(root, 'scripts/blender/sources');

mkdirSync(art, { recursive: true });

const sampleKey = (data, width, height, channels) => {
  const points = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
    [Math.floor(width / 2), 0],
    [Math.floor(width / 2), height - 1],
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  for (const [x, y] of points) {
    const i = (y * width + x) * channels;
    r += data[i] ?? 0;
    g += data[i + 1] ?? 0;
    b += data[i + 2] ?? 0;
  }
  return [r / points.length, g / points.length, b / points.length];
};

const keyMagenta = async (input, output, width) => {
  const image = sharp(input).resize({ width, withoutEnlargement: true }).ensureAlpha();
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const [kr, kg, kb] = sampleKey(data, info.width, info.height, 4);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const dist = Math.hypot(r - kr, g - kg, b - kb);
    const spill = Math.max(0, Math.min(r, b) - g);
    const magenta = spill > 28 && r > 120 && b > 70;
    let alpha = data[i + 3] ?? 255;
    if (dist < 86 || (magenta && dist < 165)) alpha = 0;
    else if (dist < 150 || magenta) {
      const fade = Math.min(1, Math.max(0, (Math.min(dist, 170) - 86) / 64));
      alpha = Math.round(alpha * fade);
    }
    if (spill > 8) {
      data[i] = Math.round(r - spill * 0.92);
      data[i + 2] = Math.round(b - spill * 0.92);
    }
    const nr = data[i] ?? 0;
    const ng = data[i + 1] ?? 0;
    const nb = data[i + 2] ?? 0;
    if (alpha > 0 && nr > ng + 6 && nb + 8 > ng) {
      data[i] = Math.round(ng + (nr - ng) * 0.12);
      data[i + 2] = Math.round(ng + (nb - ng) * 0.18);
    }
    if (alpha < 18) alpha = 0;
    if (alpha === 0) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
    }
    data[i + 3] = alpha;
  }
  const keyed = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .blur(0.8)
    .trim({ threshold: 8 })
    .png()
    .toBuffer();
  await sharp(keyed)
    .webp({ quality: 82, alphaQuality: 90, effort: 5 })
    .toFile(output);
};

const writeSoftCloud = async (output) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240">
    <defs>
      <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="3.2"/>
      </filter>
    </defs>
    <g filter="url(#soft)" fill="#ffffff">
      <ellipse cx="118" cy="150" rx="72" ry="38"/>
      <ellipse cx="214" cy="146" rx="96" ry="46"/>
      <ellipse cx="312" cy="154" rx="68" ry="34"/>
      <ellipse cx="150" cy="112" rx="52" ry="40"/>
      <ellipse cx="214" cy="96" rx="64" ry="48"/>
      <ellipse cx="276" cy="114" rx="50" ry="38"/>
      <ellipse cx="186" cy="128" rx="40" ry="28"/>
    </g>
  </svg>`;
  await sharp(Buffer.from(svg))
    .webp({ quality: 82, alphaQuality: 90, effort: 5 })
    .toFile(output);
};

const extractGloss = async (input, output) => {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const alpha = data[i + 3] ?? 0;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const highlight = Math.max(0, Math.min(255, (lum - 18) * 2.4));
    const nextAlpha = Math.round((highlight / 255) * alpha);
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = nextAlpha < 12 ? 0 : nextAlpha;
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .webp({ quality: 80, alphaQuality: 85 })
    .toFile(output);
};

const writeRainbow = async (source, output) => {
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const stops = [
    [255, 90, 122],
    [255, 179, 71],
    [255, 230, 109],
    [94, 224, 160],
    [77, 183, 255],
    [181, 123, 255],
  ];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      const alpha = data[i + 3] ?? 0;
      if (alpha === 0) continue;
      const t = Math.min(0.999, Math.max(0, (x / info.width) * 0.55 + (y / info.height) * 0.45));
      const scaled = t * (stops.length - 1);
      const index = Math.floor(scaled);
      const f = scaled - index;
      const a = stops[index] ?? stops[0];
      const b = stops[Math.min(stops.length - 1, index + 1)] ?? a;
      const shade = ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0)) / (3 * 255);
      data[i] = Math.round((a[0] + (b[0] - a[0]) * f) * (0.45 + 0.55 * shade));
      data[i + 1] = Math.round((a[1] + (b[1] - a[1]) * f) * (0.45 + 0.55 * shade));
      data[i + 2] = Math.round((a[2] + (b[2] - a[2]) * f) * (0.45 + 0.55 * shade));
    }
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .webp({ quality: 82, alphaQuality: 88 })
    .toFile(output);
};

await sharp(join(generated, 'balloon-sky.jpg'))
  .resize({ width: 720, withoutEnlargement: true })
  .webp({ quality: 72 })
  .toFile(join(art, 'sky.webp'));

await keyMagenta(join(generated, 'balloon-cloud-a.jpg'), join(art, 'cloud-0.webp'), 420);
await keyMagenta(join(generated, 'balloon-cloud-b.jpg'), join(art, 'cloud-1.webp'), 520);
await writeSoftCloud(join(art, 'cloud-2.webp'));

const pngs = readdirSync(art).filter((name) => name.endsWith('.png'));
for (const name of pngs) {
  const input = join(art, name);
  const output = join(art, name.replace(/\.png$/, '.webp'));
  if (name.startsWith('gloss-')) await extractGloss(input, output);
  else {
    await sharp(input)
      .webp({ quality: 80, alphaQuality: 85 })
      .toFile(output);
  }
  unlinkSync(input);
}

for (let index = 0; index < 12; index += 1) {
  const frame = String(index).padStart(2, '0');
  await writeRainbow(join(art, `balloon-${frame}.webp`), join(art, `rainbow-${frame}.webp`));
}
try {
  unlinkSync(join(art, 'balloon-rainbow.webp'));
} catch {
  // Previous single rainbow frame may already be gone.
}

const files = readdirSync(art).filter((name) => name.endsWith('.webp'));
let total = 0;
for (const name of files) {
  const size = statSync(join(art, name)).size;
  total += size;
  process.stdout.write(`${name} ${size}\n`);
}
process.stdout.write(`total ${total}\n`);
if (total > 1.5 * 1024 * 1024) {
  throw new Error(`art total ${total} exceeds 1.5MB`);
}
