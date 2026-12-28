import { readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const art = join(import.meta.dirname, '..', 'src/game/fingeringRainbow/art');
const pngs = readdirSync(art).filter((name) => name.endsWith('.png'));

for (const name of pngs) {
  const input = join(art, name);
  const output = join(art, name.replace(/\.png$/, '.webp'));
  await sharp(input)
    .webp({ quality: 82, alphaQuality: 90, effort: 5 })
    .toFile(output);
  unlinkSync(input);
}

let total = 0;
for (const name of readdirSync(art).filter((file) => file.endsWith('.webp'))) {
  const size = statSync(join(art, name)).size;
  total += size;
  process.stdout.write(`${name} ${size}\n`);
}
process.stdout.write(`total ${total}\n`);
if (total > 1.2 * 1024 * 1024) {
  throw new Error(`art total ${total} exceeds 1.2MB`);
}
