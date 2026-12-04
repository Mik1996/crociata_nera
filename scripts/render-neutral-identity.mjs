#!/usr/bin/env node
// Draws the neutral pictures of an installation that is not the demo: a plain iron shield with a gold
// edge (no Supercell asset, no clan of ours), used until the administrators upload a logo.
//   public/images/neutral-crest.webp       crest of the build (logo, clans without a crest, announcements)
//   scripts/neutral-identity/*             icons laid over public/ by scripts/apply-install.mjs
// Uses the backend's sharp: `npm run neutral-identity` (re-run after changing the shield).
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(join(ROOT, 'backend/package.json'))('sharp');
const ICONS = join(ROOT, 'scripts/neutral-identity');

/** The shield, 352 × 512 (the proportions of the demo's crest). */
const SHIELD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 352 512" width="352" height="512">
  <defs>
    <linearGradient id="iron" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5b6068"/>
      <stop offset="0.5" stop-color="#33363c"/>
      <stop offset="1" stop-color="#1c1e22"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f1d58a"/>
      <stop offset="0.5" stop-color="#c79a3c"/>
      <stop offset="1" stop-color="#7d5a1b"/>
    </linearGradient>
  </defs>
  <path d="M176 24 L328 72 V236 C328 352 262 438 176 488 C90 438 24 352 24 236 V72 Z" fill="url(#gold)"/>
  <path d="M176 46 L308 88 V236 C308 340 250 418 176 462 C102 418 44 340 44 236 V88 Z" fill="url(#iron)"/>
  <path d="M176 70 L286 104 V236 C286 328 236 398 176 436 C116 398 66 328 66 236 V104 Z" fill="none" stroke="url(#gold)" stroke-width="4"/>
  <path d="M96 336 L176 236 L256 336" fill="none" stroke="url(#gold)" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M176 106 L188 134 L218 136 L195 155 L203 184 L176 168 L149 184 L157 155 L134 136 L164 134 Z" fill="url(#gold)"/>
  <g fill="url(#gold)">
    <circle cx="74" cy="96" r="7"/><circle cx="278" cy="96" r="7"/>
    <circle cx="60" cy="300" r="7"/><circle cx="292" cy="300" r="7"/>
  </g>
</svg>`;

/** The shield on an opaque square (icons of the home screens); `fill` = share of the side it takes. */
async function icon(size, fill) {
  const height = Math.round(size * fill);
  const crest = await sharp(Buffer.from(SHIELD)).resize({ height }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: '#111214' } })
    .composite([{ input: crest, gravity: 'centre' }])
    .png()
    .toBuffer();
}

/** The shield alone on transparency (browser tabs). */
const tabIcon = (size) => sharp(Buffer.from(SHIELD)).resize({ width: size, height: size, fit: 'contain', background: '#0000' }).png().toBuffer();

/** An .ico holding PNG pictures (accepted by every current browser). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size % 256, entry);
    header.writeUInt8(size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

mkdirSync(ICONS, { recursive: true });
await sharp(Buffer.from(SHIELD)).webp({ quality: 90 }).toFile(join(ROOT, 'public/images/neutral-crest.webp'));
writeFileSync(join(ICONS, 'favicon-32.png'), await tabIcon(32));
writeFileSync(join(ICONS, 'apple-touch-icon.png'), await icon(180, 0.78));
writeFileSync(join(ICONS, 'icon-192.png'), await icon(192, 0.82));
writeFileSync(join(ICONS, 'icon-512.png'), await icon(512, 0.82));
// Maskable: the picture inside the safe zone (a circle of 80% of the side).
writeFileSync(join(ICONS, 'icon-maskable-192.png'), await icon(192, 0.62));
writeFileSync(join(ICONS, 'icon-maskable-512.png'), await icon(512, 0.62));
writeFileSync(
  join(ICONS, 'favicon.ico'),
  ico([
    { size: 16, data: await tabIcon(16) },
    { size: 32, data: await tabIcon(32) },
    { size: 48, data: await tabIcon(48) },
  ]),
);
console.log('[neutral-identity] public/images/neutral-crest.webp and scripts/neutral-identity/ drawn');
