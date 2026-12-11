// Build time par public/ folder padh kar posters, categories aur fonts ki list banata hai.
// Yahan kuch edit karne ki zaroorat nahi hai.
import fs from 'node:fs';
import path from 'node:path';

const IMG_RE = /\.(jpg|jpeg|png|webp|avif|gif)$/i;
const FONT_RE = /\.(woff2|woff|ttf|otf)$/i;
const FONT_FORMAT = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

export function getBaseUrl() {
  const b = import.meta.env.BASE_URL;
  return b.endsWith('/') ? b : `${b}/`;
}

export function toCategoryName(folder) {
  return folder.replace(/[-_]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getLocalPosters(baseUrl = getBaseUrl()) {
  const dir = path.join(process.cwd(), 'public', 'posters');
  const list = [];
  if (!fs.existsSync(dir)) return list;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && IMG_RE.test(entry.name)) {
      list.push({ url: encodeURI(`${baseUrl}posters/${entry.name}`), category: 'Trending' });
    } else if (entry.isDirectory()) {
      const cat = toCategoryName(entry.name);
      for (const file of fs.readdirSync(path.join(dir, entry.name))) {
        if (IMG_RE.test(file)) {
          list.push({ url: encodeURI(`${baseUrl}posters/${entry.name}/${file}`), category: cat });
        }
      }
    }
  }
  return list;
}

// [{ name, count }] — har category me kitne posters hain
export function getCategories(posters = getLocalPosters()) {
  const map = new Map();
  for (const p of posters) map.set(p.category, (map.get(p.category) || 0) + 1);
  return [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
}

// public/fonts/ me jo bhi font file daloge, wo yahan apne aap aa jayegi.
// File ka naam hi font ka naam banega: "Tiro-Devanagari-Hindi.ttf" -> "Tiro Devanagari Hindi"
export function getLocalFonts(baseUrl = getBaseUrl()) {
  const dir = path.join(process.cwd(), 'public', 'fonts');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => FONT_RE.test(f))
    .sort()
    .map((file) => {
      const ext = file.split('.').pop().toLowerCase();
      const label = file.replace(FONT_RE, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
      return {
        label,
        family: `Posty ${label}`,
        url: `${baseUrl}fonts/${encodeURIComponent(file)}`,
        format: FONT_FORMAT[ext],
      };
    });
}
