import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const dir = join(process.cwd(), 'public', 'mapv2', 'stamps')
mkdirSync(dir, { recursive: true })
const ink = '#3a3226'
const wrap = (body) => `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="currentColor" stroke="${ink}" stroke-linejoin="round" stroke-linecap="round">\n${body}\n</svg>\n`
const stamps = {
mountain_1: `<path d="M8 58 L32 10 L56 58 Z" stroke-width="1.6"/><path d="M32 10 L40 28 L28 28 Z" fill="#f4f2ec" stroke-width="1"/><path d="M18 58 L28 36 M46 58 L38 38" fill="none" stroke-width="0.8" opacity="0.7"/>`,
mountain_2: `<path d="M6 58 L24 18 L34 34 L44 14 L58 58 Z" stroke-width="1.5"/><path d="M24 18 L29 30 L20 30 Z" fill="#f4f2ec" stroke-width="0.9"/><path d="M44 14 L48 26 L40 26 Z" fill="#f4f2ec" stroke-width="0.9"/><path d="M16 58 L22 42 M50 58 L46 40" fill="none" stroke-width="0.7" opacity="0.65"/>`,
mountain_3: `<path d="M4 58 L20 28 L28 40 L36 22 L48 40 L60 58 Z" stroke-width="1.4"/><path d="M36 22 L41 34 L32 34 Z" fill="#f4f2ec" stroke-width="0.9"/><path d="M12 58 L18 46 M52 58 L46 44 M30 58 L32 48" fill="none" stroke-width="0.7" opacity="0.6"/>`,
hill_1: `<path d="M6 58 Q20 36 32 40 Q46 34 58 58 Z" stroke-width="1.4"/><path d="M14 58 Q24 46 32 48 Q42 44 50 58" fill="none" stroke-width="0.8" opacity="0.55"/>`,
volcano_1: `<path d="M10 58 L26 22 L38 22 L54 58 Z" stroke-width="1.5"/><path d="M26 22 Q32 16 38 22" fill="none" stroke-width="1.4"/><path d="M30 18 Q32 8 36 14" fill="none" stroke="#8a4a32" stroke-width="1.2"/><circle cx="32" cy="20" r="2.2" fill="#6a3a28" stroke="none"/><path d="M18 58 L24 40 M46 58 L40 38" fill="none" stroke-width="0.7" opacity="0.6"/>`,
rock_1: `<path d="M14 58 L12 40 L22 32 L34 36 L46 30 L52 44 L50 58 Z" stroke-width="1.4"/><path d="M22 32 L26 46 M34 36 L36 50 M46 30 L44 46" fill="none" stroke-width="0.7" opacity="0.55"/>`,
tree_conifer_1: `<path d="M32 58 L29 48 L35 48 Z" stroke-width="1"/><path d="M32 14 L18 36 L46 36 Z" stroke-width="1.3"/><path d="M32 26 L16 48 L48 48 Z" stroke-width="1.3"/><path d="M24 28 L32 20 M40 28 L32 20 M22 42 L32 32 M42 42 L32 32" fill="none" stroke-width="0.6" opacity="0.45"/>`,
tree_conifer_2: `<path d="M32 58 L28 46 L36 46 Z" stroke-width="1"/><path d="M32 8 L20 28 L44 28 Z" stroke-width="1.2"/><path d="M32 20 L16 40 L48 40 Z" stroke-width="1.2"/><path d="M32 34 L14 54 L50 54 Z" stroke-width="1.2"/>`,
tree_broad_1: `<path d="M32 58 L30 40 L34 40 Z" stroke-width="1.1"/><circle cx="32" cy="28" r="16" stroke-width="1.3"/><path d="M22 26 Q32 18 42 28 M20 34 Q32 26 44 34" fill="none" stroke-width="0.6" opacity="0.4"/>`,
tree_broad_2: `<path d="M32 58 L29 42 L35 42 Z" stroke-width="1.1"/><ellipse cx="26" cy="30" rx="12" ry="14" stroke-width="1.2"/><ellipse cx="40" cy="32" rx="11" ry="13" stroke-width="1.2"/><ellipse cx="32" cy="24" rx="10" ry="11" stroke-width="1.2"/>`,
bush_1: `<ellipse cx="22" cy="48" rx="10" ry="8" stroke-width="1.1"/><ellipse cx="34" cy="46" rx="12" ry="9" stroke-width="1.1"/><ellipse cx="46" cy="50" rx="8" ry="7" stroke-width="1.1"/><path d="M18 50 Q28 42 40 48" fill="none" stroke-width="0.5" opacity="0.4"/>`,
grass_1: `<path d="M18 58 Q16 40 20 34" fill="none" stroke-width="1.3"/><path d="M26 58 Q24 36 28 30" fill="none" stroke-width="1.3"/><path d="M34 58 Q36 38 32 32" fill="none" stroke-width="1.3"/><path d="M42 58 Q44 42 40 36" fill="none" stroke-width="1.3"/><path d="M48 58 Q50 46 46 42" fill="none" stroke-width="1.2"/>`,
dune_1: `<path d="M4 58 Q18 40 32 48 Q46 36 60 58 Z" stroke-width="1.3"/><path d="M10 56 Q22 46 34 52 Q46 44 56 56" fill="none" stroke-width="0.7" opacity="0.5"/>`,
}
for (const [id, body] of Object.entries(stamps)) writeFileSync(join(dir, id + '.svg'), wrap(body), 'utf8')
console.log('stamps', Object.keys(stamps).length)
