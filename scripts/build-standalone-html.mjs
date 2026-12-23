import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version;
if (!version) throw new Error('Missing package version');

console.log(`Building self-contained offline standalone HTML for v${version}...`);

// 1. Build single-chunk production bundle (inlineDynamicImports: true, cssCodeSplit: false)
execSync('npx vite build --base=./', {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    STANDALONE_SINGLEFILE: 'true',
  },
});

const distDir = path.join(rootDir, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');
let html = fs.readFileSync(indexHtmlPath, 'utf8');

// 2. Remove external modulepreload & manifest hints (all code & icon will be inlined)
html = html.replace(/<link\s+[^>]*rel=["'](?:modulepreload|manifest)["'][^>]*>\s*/gi, '');

// 2.5 Inline local PNG/ICO favicon links as data URIs so offline standalone HTML keeps the exact app icon
html = html.replace(/<link\b[^>]*>/gi, (tag) => {
  if (!/rel=["'](?:icon|apple-touch-icon)["']/i.test(tag)) return tag;
  const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
  if (!hrefMatch) return tag;
  const href = hrefMatch[1];
  if (/^(?:https?:|data:)/i.test(href)) return tag;
  const cleanRel = href.replace(/^\.\//, '').replace(/^\//, '');
  const assetPath = path.join(distDir, cleanRel);
  if (!fs.existsSync(assetPath)) return '';
  const mime = cleanRel.endsWith('.ico') ? 'image/x-icon' : 'image/png';
  const b64 = fs.readFileSync(assetPath).toString('base64');
  return tag.replace(href, `data:${mime};base64,${b64}`);
});

// 3. Inline all local CSS stylesheets referenced in dist/index.html (any attribute order)
html = html.replace(/<link\b[^>]*>/gi, (tag) => {
  if (!/rel=["']stylesheet["']/i.test(tag)) return tag;
  const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
  if (!hrefMatch) return tag;
  const href = hrefMatch[1];
  if (/^https?:\/\//i.test(href)) return tag;
  const cleanRel = href.replace(/^\.\//, '').replace(/^\//, '');
  const cssPath = path.join(distDir, cleanRel);
  if (!fs.existsSync(cssPath)) return tag;
  const cssContent = fs.readFileSync(cssPath, 'utf8').replace(/<\/style>/gi, '<\\/style>');
  return `<style data-inlined-css="${path.basename(cleanRel)}">\n${cssContent}\n</style>`;
});

// 4. Inline all local JS bundles, bundling into a single file://-safe IIFE with defined import.meta
const inlinedScripts = [];
html = html.replace(
  /<script\s+[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
  (match, src) => {
    if (/^https?:\/\//i.test(src)) {
      return match;
    }
    const cleanRel = src.replace(/^\.\//, '').replace(/^\//, '');
    const jsPath = path.join(distDir, cleanRel);
    if (!fs.existsSync(jsPath)) return match;

    const transformed = esbuild.buildSync({
      entryPoints: [jsPath],
      bundle: true,
      format: 'iife',
      minify: true,
      write: false,
      target: ['es2020'],
      define: {
        'import.meta.resolve': 'undefined',
        'import.meta.url': '"file:///index.html"',
        'import.meta.env': JSON.stringify({
          MODE: 'production',
          PROD: true,
          DEV: false,
          BASE_URL: './',
          SSR: false,
        }),
      },
    });

    const jsCode = transformed.outputFiles[0].text
      .replace(/<\/script>/gi, '<\\/script>')
      .replace(/<!--/g, '<\\!--');
    inlinedScripts.push(jsCode);
    return '';
  }
);

if (inlinedScripts.length === 0) {
  throw new Error('No local JS bundle found in dist/index.html to inline!');
}

// 5. Verify every inlined script parses cleanly with zero syntax errors BEFORE writing HTML
for (let i = 0; i < inlinedScripts.length; i++) {
  try {
    new vm.Script(inlinedScripts[i], { filename: `standalone-chunk-${i}.js` });
  } catch (err) {
    throw new Error(`Inlined script #${i} failed JavaScript syntax verification: ${err.message}`);
  }
}

// 6. CRITICAL: Use function replacer () => ... so $&, $', $` inside minified JS are NEVER corrupted!
const combinedScriptsTag = inlinedScripts
  .map((code) => `<script>\n${code}\n</script>`)
  .join('\n');

html = html.replace('</body>', () => `${combinedScriptsTag}\n</body>`);

// 7. Self-containment audit: ensure NO external ./assets/ links remain
const leftoverAssetRefs = html.match(/\b(?:src|href)=["']\.?\/?assets\/[^"']+["']/gi);
if (leftoverAssetRefs && leftoverAssetRefs.length > 0) {
  throw new Error(`Standalone HTML still contains external asset references: ${leftoverAssetRefs.join(', ')}`);
}

// 8. Re-extract inline <script> from final written HTML and verify syntax end-to-end
const outDir = path.join(rootDir, 'release-builds');
fs.mkdirSync(outDir, { recursive: true });
const outFileName = `NasimPayroll-Web-HTML-v${version}.html`;
const outFilePath = path.join(outDir, outFileName);
fs.writeFileSync(outFilePath, html, 'utf8');

const writtenHtml = fs.readFileSync(outFilePath, 'utf8');
const scriptMatch = writtenHtml.match(/<script>([\s\S]*?)<\/script>/);
if (!scriptMatch || !scriptMatch[1]) {
  throw new Error('Final written standalone HTML does not contain an inline <script> block!');
}
new vm.Script(scriptMatch[1], { filename: outFileName });

const sizeBytes = fs.statSync(outFilePath).size;
const sizeKB = (sizeBytes / 1024).toFixed(1);
console.log(`STANDALONE_HTML_SYNTAX_VERIFIED=OK`);
console.log(`STANDALONE_HTML_READY=${outFileName}`);
console.log(`STANDALONE_HTML_PATH=${outFilePath}`);
console.log(`STANDALONE_HTML_BYTES=${sizeBytes}`);
console.log(`STANDALONE_HTML_KB=${sizeKB}`);
