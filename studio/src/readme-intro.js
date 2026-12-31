// README excerpts are plain text. Never insert them as HTML or load their links.
function plain(line) {
  return line
    .replace(/<[^<>\n]+>/g, '')
    .replace(/!\[[^\[\]]*\](?:\([^)]*\)|\[[^\]]*\])?/g, '')
    .replace(/\[([^\[\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, '$1')
    .replace(/\*\*|__|`+|~~/g, '')
    .replace(/(^|\s)([*_])([^*_]+)\2(?=\s|$|[.,，。])/g, '$1$3')
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim();
}

export function readmeIntro(markdown) {
  if (typeof markdown !== 'string') return '';
  const lines = markdown.slice(0, 16384).replace(/\r/g, '')
    .replace(/^\uFEFF?---\n[\s\S]*?\n---\n/, '')
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<(script|style|h[1-6])\b[^>]*>[\s\S]*?(?:<\/\1>|$)/gi, '')
    .split('\n');
  const paragraphs = [];
  let fence = '', paragraph = '';
  for (let i = 0; i <= lines.length; i++) {
    const raw = lines[i] || '';
    let line = raw.trim().replace(/^>\s*/, '');
    if (fence) {
      if (line.startsWith(fence)) fence = '';
      continue;
    }
    const marker = line.match(/^(`{3,}|~{3,})/)?.[1];
    const heading = /^#|^(?:=+|-{3,})$/.test(line) || /^(?:=+|-+)\s*$/.test(lines[i+1]);
    if (marker) fence = marker;
    if (heading || marker || /^(?: {4}|\t)/.test(raw) ||
        /^(?:\||[-*+]\s|\d+[.)]\s|[│└├]|\[[^\]]+\]:|https?:)/.test(line)) line = '';
    line = plain(line);
    if (/^(?:maintained by|powered by|由 .+ 维护|english\b|(?:简体)?中文\s*[·|]|docs?[:：]|文档[:：])/i.test(line) ||
        /^(?:\$\s|(?:npm|npx|pnpm|yarn|pip3?|brew|curl|wget|git clone)\s)/i.test(line) ||
        / [·|] .+ [·|] /.test(line) || !/[\p{L}\p{N}]/u.test(line)) line = '';
    if (line) {
      paragraph += (paragraph ? ' ' : '') + line;
    } else if (paragraph) {
      if (paragraph.length >= 6) paragraphs.push(paragraph);
      paragraph = '';
    }
    if (paragraphs.length === 2 || (heading && paragraphs.length)) break;
  }
  const chars = Array.from(paragraphs.join('\n\n'));
  if (chars.length <= 350) return chars.join('');
  const excerpt = chars.slice(0,349).join('').trimEnd();
  const stop = Math.max(...['。','！','？','. ','! ','? '].map(mark => excerpt.lastIndexOf(mark)));
  return stop > 150 ? excerpt.slice(0,stop+1) : excerpt + '…';
}
