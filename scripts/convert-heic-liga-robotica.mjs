// Convierte las fotos HEIC del post "Streaming a 3 cámaras en la Liga Chilena
// de Robótica" (iPhone) a JPG base, con rotación EXIF y redimensionado a 1600px.
//
// sharp no decodifica HEIC en este build (libvips sin HEVC), por eso el paso
// HEIC->JPG usa ImageMagick. Luego el pipeline estándar genera WebP/AVIF y las
// variantes responsive/card (resize -> responsive -> optimize -> hashes).
//
// Se corre manualmente: node scripts/convert-heic-liga-robotica.mjs

import { readdirSync, statSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const SRC = 'C:\\Users\\carlo\\Downloads\\Photos-1-001 (10)';
const DEST = 'public/images/blog';
const MAX_WIDTH = 1600;
const JPEG_QUALITY = 88;
const MAGICK = 'C:\\Program Files\\ImageMagick-7.1.2-Q16-HDRI\\magick.exe';

// Nombre de salida limpio (kebab-case) por archivo HEIC.
const NAME_MAP = {
  'camara ptz.heic': 'streaming-liga-chilena-robotica-camara-ptz',
  'equipo dar2.heic': 'streaming-liga-chilena-robotica-equipo-dar2',
  'pista laptop.heic': 'streaming-liga-chilena-robotica-pista-laptop',
  'pista robot.heic': 'streaming-liga-chilena-robotica-pista-robot',
  'pista team.heic': 'streaming-liga-chilena-robotica-pista-team',
  'robots.heic': 'streaming-liga-chilena-robotica-robots',
  'setup vmix.heic': 'streaming-liga-chilena-robotica-setup-vmix',
  'tems programando.heic': 'streaming-liga-chilena-robotica-teams-programando',
};

mkdirSync(DEST, { recursive: true });

function heicToJpg(srcPath, jpgPath, width, quality) {
  // stdio: 'inherit' (no pipe): bajo el sandbox de DSH no se puede capturar la
  // salida de otro proceso por pipe (EPERM). Los errores salen directo a consola.
  const res = spawnSync(MAGICK, [srcPath, '-auto-orient', '-resize', `${width}x`, '-quality', String(quality), jpgPath], { stdio: 'inherit' });
  if (res.status !== 0) throw new Error(`ImageMagick salió con código ${res.status}`);
}

console.log(`Convirtiendo HEIC de "${SRC}" -> ${DEST}\n`);
for (const f of readdirSync(SRC)) {
  if (!/\.heic$/i.test(f)) continue;
  const base = NAME_MAP[f];
  if (!base) {
    console.warn(`  Sin mapeo para: ${f}`);
    continue;
  }
  const srcPath = join(SRC, f);
  const jpgPath = join(DEST, base + '.jpg');
  try {
    heicToJpg(srcPath, jpgPath, MAX_WIDTH, JPEG_QUALITY);
    const size = statSync(jpgPath).size;
    console.log(`${base.padEnd(48)} ${(size / 1024).toFixed(0).padStart(5)}KB`);
  } catch (e) {
    console.warn(`  Error ${f}: ${e.message}`);
  }
}
console.log('\nListo. Siguiente paso: elegir hero, luego resize -> responsive -> card -> optimize -> hashes.');
