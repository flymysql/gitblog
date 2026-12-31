// ============================================================================
// 构建期：JS 打包 + CSS/JS 压缩，并同步 HTML 中的资源引用
// 保留源码 assets/js|css 供开发/后台使用；读者页 HTML 指向 assets/dist/*.min.*
// ============================================================================
import esbuild from 'esbuild';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import {
  readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync, unlinkSync,
} from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const DIST = 'assets/dist';

const JS_ENTRIES = {
  'home.min.js': 'assets/js/home.js',
  'post.min.js': 'assets/js/post.js',
  'tags.min.js': 'assets/js/tags.js',
  'archives.min.js': 'assets/js/archives.js',
  'series.min.js': 'assets/js/series.js',
  'notes.min.js': 'assets/js/notes.js',
  'tools.min.js': 'assets/js/tools.js',
  'tool-age.min.js': 'assets/js/tool-age.js',
  'tool-fortune.min.js': 'assets/js/tool-fortune.js',
  'tool-json.min.js': 'assets/js/tool-json.js',
  'tool-codec.min.js': 'assets/js/tool-codec.js',
  'tool-timestamp.min.js': 'assets/js/tool-timestamp.js',
  'tool-regex.min.js': 'assets/js/tool-regex.js',
  'tool-qrcode.min.js': 'assets/js/tool-qrcode.js',
  'tool-image.min.js': 'assets/js/tool-image.js',
  'tool-network.min.js': 'assets/js/tool-network.js',
  'tool-farm-seed.min.js': 'assets/js/tool-farm-seed.js',
  'tool-major.min.js': 'assets/js/tool-major.js',
};

const CSS_ENTRIES = {
  'common.min.css': 'assets/css/common.css',
  'home.min.css': 'assets/css/home.css',
  'post.min.css': 'assets/css/post.css',
  'tools.min.css': 'assets/css/tools.css',
  'admin.min.css': 'assets/css/admin.css',
};

/** 读者页 JS：源码 → dist */
export const JS_DIST_MAP = Object.fromEntries(
  Object.entries(JS_ENTRIES).map(([out, src]) => [src, `${DIST}/${out}`]),
);

/** 读者页 CSS：源码 → dist */
export const CSS_DIST_MAP = Object.fromEntries(
  Object.entries(CSS_ENTRIES).map(([out, src]) => [src, `${DIST}/${out}`]),
);

function readVersion() {
  const raw = readFileSync('assets/js/config.js', 'utf8');
  return (raw.match(/VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1] || '0';
}

function walkHtmlFiles(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'admin') continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkHtmlFiles(full, acc);
    else if (name.endsWith('.html')) acc.push(full);
  }
  return acc;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 将 HTML 中的 assets/js|css 引用替换为 dist 压缩版 */
export function rewriteHtmlAssetRefs(html, version) {
  let out = html;
  const v = version || readVersion();

  for (const [src, dist] of Object.entries(CSS_DIST_MAP)) {
    for (const prefix of ['', '/']) {
      const from = `${prefix}${src}`;
      const to = `${prefix}${dist}`;
      out = out.replace(
        new RegExp(`${escapeRe(from)}\\?v=[^"'\\s>]+`, 'g'),
        `${to}?v=${v}`,
      );
    }
  }

  for (const [src, dist] of Object.entries(JS_DIST_MAP)) {
    for (const prefix of ['', '/']) {
      const from = `${prefix}${src}`;
      const to = `${prefix}${dist}`;
      out = out.replace(
        new RegExp(`${escapeRe(from)}\\?v=[^"'\\s>]+`, 'g'),
        `${to}?v=${v}`,
      );
    }
  }

  // 预渲染页等已指向 dist 时，仅刷新 ?v= 缓存版本
  for (const dist of [...Object.values(CSS_DIST_MAP), ...Object.values(JS_DIST_MAP)]) {
    for (const prefix of ['', '/']) {
      const path = `${prefix}${dist}`;
      out = out.replace(
        new RegExp(`${escapeRe(path)}\\?v=[^"'\\s>]+`, 'g'),
        `${path}?v=${v}`,
      );
    }
  }

  return out;
}

function syncSwPrecache(version) {
  if (!existsSync('sw.js')) return;
  let sw = readFileSync('sw.js', 'utf8');
  sw = sw.replace(/const SW_VERSION = '[^']+';/, `const SW_VERSION = '${version}';`);

  const assetUrls = [
    ...Object.values(CSS_DIST_MAP),
    ...Object.values(JS_DIST_MAP),
  ].map(p => `'${p}?v=${version}'`);

  if (/const PRECACHE_ASSETS = \[[\s\S]*?\];/.test(sw)) {
    sw = sw.replace(
      /const PRECACHE_ASSETS = \[[\s\S]*?\];/,
      `const PRECACHE_ASSETS = [\n  ${assetUrls.join(',\n  ')},\n];`,
    );
  } else {
    sw = sw.replace(
      /const OFFLINE_URL = 'offline\.html';/,
      `const OFFLINE_URL = 'offline.html';\n\nconst PRECACHE_ASSETS = [\n  ${assetUrls.join(',\n  ')},\n];`,
    );
    sw = sw.replace(
      /cache\.addAll\(PRECACHE_URLS\.map/,
      'cache.addAll([...PRECACHE_URLS, ...PRECACHE_ASSETS].map',
    );
  }

  writeFileSync('sw.js', sw);
}

function inlineCssImports(entryPath, seen = new Set()) {
  const abs = resolve(entryPath);
  if (seen.has(abs)) return '';
  seen.add(abs);
  let css = readFileSync(abs, 'utf8');
  css = css.replace(/@import\s+['"]([^'"]+)['"]\s*;/g, (_, rel) => {
    const imported = resolve(dirname(abs), rel);
    return inlineCssImports(imported, seen);
  });
  return css;
}

// The optional WebGL room stays out of the homepage bundle and SW precache.
// Its shader, meshes and baked lightmap need to come from the same build.
export async function bundleStudio() {
  if (!existsSync('studio/src/app.js')) return;
  const digest = path => createHash('sha256').update(readFileSync(join('studio', path))).digest('hex').slice(0, 12);
  const versions = Object.fromEntries(readdirSync('studio/assets').sort()
    .filter(name => /\.(webp|bin)$/.test(name)).map(name => [name, digest('assets/' + name)]));
  const tracks = existsSync('studio/music') ? readdirSync('studio/music', { withFileTypes: true })
    .filter(file => file.isFile() && !file.name.startsWith('.') && /\.(mp3|m4a|ogg|opus|wav)$/i.test(file.name))
    .map(file => file.name).sort()
    .map(name => 'music/' + encodeURIComponent(name) + '?v=' + digest('music/' + name)) : [];
  await esbuild.build({
    entryPoints: { room: 'studio/src/app.js' },
    outdir: 'studio/dist', bundle: true, format: 'esm', minify: true,
    target: 'es2022', legalComments: 'inline',
    define: { STUDIO_ASSETS: JSON.stringify(versions), STUDIO_MUSIC: JSON.stringify(tracks) },
    // Keep Three's multiline GLSL sources escaped in the generated script.
    supported: { 'template-literal': false },
  });
  const entry = 'studio/index.html';
  const previous = readFileSync(entry, 'utf8');
  // Give the visitor a view of the room and the shelves in the first HTML
  // response, even on links where a single large transfer stalls its peers.
  const poster = async (name, width) => {
    const image = await sharp('studio/assets/' + name + '.webp').resize(width).webp({quality: 48}).toBuffer();
    return 'data:image/webp;base64,' + image.toString('base64');
  };
  const [phone, desktop] = await Promise.all([poster('phone',300),poster('room',600)]);
  const posts = JSON.parse(readFileSync('data/posts.json', 'utf8')).posts
    .filter(p => p.urlKey && p.title && !p.draft)
    .map(({urlKey,title,tags,author,date,updated,page}) => ({urlKey,title,tags,author,date,updated,page}));
  const html = previous.replace(/((?:dist\/room\.(?:css|js)|assets\/[\w.-]+\.(?:bin|webp)))(?:\?v=[\da-f]+)?/g,
    (_, path) => path + '?v=' + digest(path))
    .replace(/(data-poster="phone" srcset=")[^"]*/, (_, prefix) => prefix + phone)
    .replace(/(data-poster="desktop" src=")[^"]*/, (_, prefix) => prefix + desktop)
    .replace(/(<script id="shelf-index" type="application\/json">)[^<]*/,
      (_, prefix) => prefix + JSON.stringify(posts).replaceAll('<', '\\u003c'));
  if (html !== previous) writeFileSync(entry, html);
}

export async function bundleAssets() {
  mkdirSync(DIST, { recursive: true });
  const version = readVersion();

  await bundleStudio();

  for (const [out, src] of Object.entries(JS_ENTRIES)) {
    await esbuild.build({
      entryPoints: [src],
      outfile: join(DIST, out),
      bundle: true,
      minify: true,
      format: 'esm',
      target: ['es2020'],
      legalComments: 'none',
      logLevel: 'warning',
    });
  }

  for (const [out, src] of Object.entries(CSS_ENTRIES)) {
    const inlined = inlineCssImports(src);
    const tmp = join(DIST, `.tmp-${out}`);
    writeFileSync(tmp, inlined);
    await esbuild.build({
      entryPoints: [tmp],
      outfile: join(DIST, out),
      minify: true,
      logLevel: 'warning',
    });
    try { unlinkSync(tmp); } catch { /* ignore */ }
  }

  const htmlFiles = [
    'index.html', 'post.html', 'tags.html', 'archives.html', 'series.html', 'notes.html',
    '404.html', 'offline.html',
    ...walkHtmlFiles('post'),
    ...walkHtmlFiles('tools'),
  ].filter(f => existsSync(f));

  let synced = 0;
  for (const file of htmlFiles) {
    const raw = readFileSync(file, 'utf8');
    const next = rewriteHtmlAssetRefs(raw, version);
    if (next !== raw) {
      writeFileSync(file, next);
      synced++;
    }
  }

  syncSwPrecache(version);

  console.log(
    `bundle: ${Object.keys(JS_ENTRIES).length} JS + ${Object.keys(CSS_ENTRIES).length} CSS → ${DIST}/ (html synced: ${synced})`
  );
  return { version, synced };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  bundleAssets().catch(e => {
    console.error(e);
    process.exit(1);
  });
}
