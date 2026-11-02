import sharp from 'sharp'; import fs from 'fs';
for (const f of fs.readdirSync('/tmp').filter(f=>f.startsWith('m13-')&&f.endsWith('.png'))) {
  const id=f.slice(4,-4), o='public/img/m13/'+id;
  for (const w of [800,1600]) { const s=sharp('/tmp/'+f).resize(w); await s.clone().webp({quality:82}).toFile(`${o}-${w}.webp`); await s.clone().avif({quality:58}).toFile(`${o}-${w}.avif`); }
}
