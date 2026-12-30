import { readFileSync } from 'node:fs';
// Kept export name to simplify the existing static build; no iframe or CloudBase host.
export function buildPvBeaconHeadTags(raw=readFileSync('assets/js/config.js','utf8')){
  const cfg=raw.match(/pageviews\s*:\s*\{([\s\S]*?)\n\s*\},/)?.[1]||'';
  if(/enabled\s*:\s*false/.test(cfg))return '';
  try {
    const origin=new URL(cfg.match(/apiUrl\s*:\s*"([^"]*)"/)?.[1]||'').origin;
    if(!origin.startsWith('https://'))return '';
    return `<link rel="dns-prefetch" href="${origin}">\n  <link rel="preconnect" href="${origin}" crossorigin>`;
  }catch{return '';}
}
