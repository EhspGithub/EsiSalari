import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const pkgPath = path.resolve(__dirname, 'package.json');
  const pkg = fs.existsSync(pkgPath)
    ? JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
    : { version: '1.11.0' };
  const appVersion = String(pkg.version || '1.11.0').trim();
  const vParts = appVersion.split('.').map((n: string) => parseInt(n, 10) || 0);
  const appVersionCode = (vParts[0] || 1) * 10000 + (vParts[1] || 0) * 100 + (vParts[2] || 0);

  const certInfoPath = path.resolve(__dirname, 'scripts/android-signing/certificate-sha256.txt');
  const certInfoText = fs.existsSync(certInfoPath) ? fs.readFileSync(certInfoPath, 'utf8') : '';
  const shaMatch = certInfoText.match(/sha256 Fingerprint=([0-9A-F:]+)/i);
  const signingSha256 =
    shaMatch?.[1] ||
    '4A:2A:13:56:0E:28:13:2D:21:F4:2A:77:23:B8:1E:CA:2F:36:80:E8:B2:CB:F3:52:BB:EE:61:54:7B:C1:E5:26';

  return {
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_VERSION_CODE__: JSON.stringify(appVersionCode),
      __APP_PACKAGE_ID__: JSON.stringify('ir.nasim.payroll'),
      __APP_SIGNING_SHA256__: JSON.stringify(signingSha256),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build:
      process.env.STANDALONE_SINGLEFILE === 'true'
        ? {
            cssCodeSplit: false,
            assetsInlineLimit: 100000000,
            rollupOptions: {
              output: {
                inlineDynamicImports: true,
              },
            },
          }
        : undefined,
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
