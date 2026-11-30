import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version || '1.1.0';

console.log(`Building standalone offline HTML for v${version}...`);

// 1. Build standard production bundle with relative base path
execSync('npx vite build --base=./', { cwd: rootDir, stdio: 'inherit' });

const distDir = path.join(rootDir, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');
let html = fs.readFileSync(indexHtmlPath, 'utf8');

// 2. Inline all local CSS stylesheets referenced in dist/index.html
html = html.replace(
  /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi,
  (match, href) => {
    if (/^https?:\/\//i.test(href)) {
      return match;
    }
    const cleanRel = href.replace(/^\.\//, '').replace(/^\//, '');
    const cssPath = path.join(distDir, cleanRel);
    if (!fs.existsSync(cssPath)) return match;
    const cssContent = fs.readFileSync(cssPath, 'utf8');
    return `<style data-inlined-href="${cleanRel}">\n${cssContent}\n</style>`;
  }
);

// 3. Inline all local JS bundles and convert ES module bundle to IIFE for 100% file:// offline compatibility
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

    // Bundle into IIFE with esbuild so opening via file:// works without CORS or module issues
    const transformed = esbuild.buildSync({
      entryPoints: [jsPath],
      bundle: true,
      format: 'iife',
      minify: true,
      write: false,
      target: ['es2020'],
    });

    const jsCode = transformed.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
    inlinedScripts.push(jsCode);
    return '';
  }
);

// Inject inlined IIFE scripts right before </body> so #root is guaranteed in DOM
const combinedScriptsTag = inlinedScripts
  .map((code) => `<script>\n${code}\n</script>`)
  .join('\n');

html = html.replace('</body>', `${combinedScriptsTag}\n</body>`);

// 4. Write output into release-builds/
const outDir = path.join(rootDir, 'release-builds');
fs.mkdirSync(outDir, { recursive: true });
const outFileName = `ParsianPayroll-Standalone-v${version}.html`;
const outFilePath = path.join(outDir, outFileName);
fs.writeFileSync(outFilePath, html, 'utf8');

const sizeBytes = fs.statSync(outFilePath).size;
const sizeKB = (sizeBytes / 1024).toFixed(1);
console.log(`STANDALONE_HTML_READY=${outFileName}`);
console.log(`STANDALONE_HTML_PATH=${outFilePath}`);
console.log(`STANDALONE_HTML_BYTES=${sizeBytes}`);
console.log(`STANDALONE_HTML_KB=${sizeKB}`);
