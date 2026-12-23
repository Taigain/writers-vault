import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const dir = join(process.cwd(), 'public', 'mapv2', 'tex')
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'parchment_tile.svg'), `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse">
      <rect width="32" height="32" fill="#e8d9b0"/>
      <circle cx="4" cy="6" r="0.6" fill="#c4b48a" opacity="0.35"/>
      <circle cx="18" cy="14" r="0.5" fill="#b7a67c" opacity="0.3"/>
      <circle cx="28" cy="26" r="0.55" fill="#c4b48a" opacity="0.28"/>
      <circle cx="10" cy="24" r="0.4" fill="#d8c89a" opacity="0.4"/>
    </pattern>
  </defs>
  <rect width="256" height="256" fill="url(#g)"/>
</svg>
`, 'utf8')
writeFileSync(join(dir, 'sea_tile.svg'), `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="#2e8b9a"/>
  <g fill="none" stroke="#1f6f7d" stroke-width="1" opacity="0.45">
    <path d="M0 32 Q32 24 64 32 T128 32 T192 32 T256 32"/>
    <path d="M0 96 Q32 88 64 96 T128 96 T192 96 T256 96"/>
    <path d="M0 160 Q32 152 64 160 T128 160 T192 160 T256 160"/>
    <path d="M0 224 Q32 216 64 224 T128 224 T192 224 T256 224"/>
  </g>
  <g fill="none" stroke="#ffffff" stroke-width="0.6" opacity="0.18">
    <path d="M0 48 Q40 40 80 48 T160 48 T256 48"/>
    <path d="M0 176 Q40 168 80 176 T160 176 T256 176"/>
  </g>
</svg>
`, 'utf8')
writeFileSync(join(dir, 'grain_overlay.svg'), `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="none"/>
  <g fill="#3a3226">
    <circle cx="8" cy="12" r="0.7" opacity="0.22"/>
    <circle cx="40" cy="28" r="0.5" opacity="0.18"/>
    <circle cx="72" cy="8" r="0.6" opacity="0.2"/>
    <circle cx="104" cy="36" r="0.45" opacity="0.16"/>
    <circle cx="136" cy="16" r="0.55" opacity="0.2"/>
    <circle cx="168" cy="44" r="0.5" opacity="0.17"/>
    <circle cx="200" cy="20" r="0.6" opacity="0.19"/>
    <circle cx="232" cy="40" r="0.45" opacity="0.15"/>
    <circle cx="24" cy="72" r="0.5" opacity="0.18"/>
    <circle cx="88" cy="88" r="0.6" opacity="0.2"/>
    <circle cx="152" cy="76" r="0.4" opacity="0.16"/>
    <circle cx="216" cy="96" r="0.55" opacity="0.18"/>
    <circle cx="16" cy="140" r="0.5" opacity="0.17"/>
    <circle cx="64" cy="160" r="0.6" opacity="0.2"/>
    <circle cx="120" cy="148" r="0.45" opacity="0.16"/>
    <circle cx="184" cy="172" r="0.55" opacity="0.19"/>
    <circle cx="240" cy="156" r="0.5" opacity="0.15"/>
    <circle cx="48" cy="208" r="0.5" opacity="0.18"/>
    <circle cx="112" cy="224" r="0.6" opacity="0.2"/>
    <circle cx="176" cy="212" r="0.45" opacity="0.16"/>
    <circle cx="224" cy="236" r="0.55" opacity="0.18"/>
    <circle cx="8" cy="248" r="0.4" opacity="0.14"/>
    <circle cx="248" cy="8" r="0.45" opacity="0.14"/>
  </g>
</svg>
`, 'utf8')
console.log('tex 3')
