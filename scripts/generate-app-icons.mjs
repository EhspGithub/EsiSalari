import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const masterDir = path.join(rootDir, 'assets');
const masterIconPath = path.join(masterDir, 'app-icon.png');
const masterMarkPath = path.join(masterDir, 'app-mark-transparent.png');

const BRAND_TOP_HEX = '#193F70';
const BRAND_BOTTOM_HEX = '#0E254A';
const BRAND_SOLID_HEX = '#143462';

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function runConvert(args) {
  execFileSync('convert', args, { stdio: 'inherit' });
}

function assertMasterAssetsExist() {
  ensureDir(masterDir);
  if (!fs.existsSync(masterIconPath) || fs.statSync(masterIconPath).size < 4096) {
    throw new Error(`Master icon not found or invalid: ${masterIconPath}`);
  }
  if (!fs.existsSync(masterMarkPath) || fs.statSync(masterMarkPath).size < 2048) {
    throw new Error(`Master transparent mark not found or invalid: ${masterMarkPath}`);
  }
  console.log(`Using official master icon: ${masterIconPath}`);
  console.log(`Using official transparent mark: ${masterMarkPath}`);
}

function generateResizedPng(srcPath, destPath, size) {
  ensureDir(path.dirname(destPath));
  runConvert([
    srcPath,
    '-filter',
    'Lanczos',
    '-resize',
    `${size}x${size}`,
    '-strip',
    '-define',
    'png:color-type=6',
    destPath,
  ]);
}

/**
 * تولید آیکن تمام‌صفحه مات (بدون شفافیت) با گرادیان دقیق برند نسیم + نشان شفاف در مرکز
 * مناسب برای AppIcon اپل (iOS 1024x1024)، apple-touch-icon و icon-maskable بدون لبه‌های خالی گوشه
 */
function generateFullBleedOpaqueIcon(destPath, size, markRatio = 0.86) {
  ensureDir(path.dirname(destPath));
  const markSize = Math.round(size * markRatio);
  runConvert([
    '-size',
    `${size}x${size}`,
    `gradient:${BRAND_TOP_HEX}-${BRAND_BOTTOM_HEX}`,
    '(',
    masterMarkPath,
    '-filter',
    'Lanczos',
    '-resize',
    `${markSize}x${markSize}`,
    ')',
    '-gravity',
    'center',
    '-compose',
    'Over',
    '-composite',
    '-alpha',
    'off',
    '-strip',
    destPath,
  ]);
}

function generateRoundLauncherPng(destPath, size) {
  ensureDir(path.dirname(destPath));
  const half = size / 2;
  const radius = half - 0.5;
  const markSize = Math.round(size * 0.82);
  runConvert([
    '-size',
    `${size}x${size}`,
    `gradient:${BRAND_TOP_HEX}-${BRAND_BOTTOM_HEX}`,
    '(',
    masterMarkPath,
    '-filter',
    'Lanczos',
    '-resize',
    `${markSize}x${markSize}`,
    ')',
    '-gravity',
    'center',
    '-compose',
    'Over',
    '-composite',
    '-alpha',
    'set',
    '(',
    '-size',
    `${size}x${size}`,
    'xc:none',
    '-fill',
    'white',
    '-draw',
    `circle ${half},${half} ${half},${half - radius}`,
    ')',
    '-compose',
    'DstIn',
    '-composite',
    '-strip',
    '-define',
    'png:color-type=6',
    destPath,
  ]);
}

/**
 * تولید لایه جلویی Adaptive Icon اندروید از نشان شفاف در ناحیه امن استاندارد (64%)
 */
function generateAdaptiveForegroundPng(destPath, size) {
  ensureDir(path.dirname(destPath));
  const inner = Math.round(size * 0.64);
  runConvert([
    masterMarkPath,
    '-filter',
    'Lanczos',
    '-resize',
    `${inner}x${inner}`,
    '-gravity',
    'center',
    '-background',
    'none',
    '-extent',
    `${size}x${size}`,
    '-strip',
    '-define',
    'png:color-type=6',
    destPath,
  ]);
}

/**
 * تولید صفحه شروع (Splash Screen) با گرادیان برند نسیم و نشان مرکزی شفاف
 */
function generateSplashPng(destPath, width, height) {
  ensureDir(path.dirname(destPath));
  const markSize = Math.round(Math.min(width, height) * 0.34);
  runConvert([
    '-size',
    `${width}x${height}`,
    `gradient:${BRAND_TOP_HEX}-${BRAND_BOTTOM_HEX}`,
    '(',
    masterMarkPath,
    '-filter',
    'Lanczos',
    '-resize',
    `${markSize}x${markSize}`,
    ')',
    '-gravity',
    'center',
    '-compose',
    'Over',
    '-composite',
    '-alpha',
    'off',
    '-strip',
    destPath,
  ]);
}

function generateMultiResIco(destPath, sizes = [16, 24, 32, 48, 64, 128, 256]) {
  ensureDir(path.dirname(destPath));
  runConvert([
    masterIconPath,
    '-filter',
    'Lanczos',
    '-define',
    `icon:auto-resize=${sizes.join(',')}`,
    destPath,
  ]);
}

function main() {
  assertMasterAssetsExist();

  // 1. Windows Tauri 2 icons
  const tauriIconsDir = path.join(rootDir, 'src-tauri', 'icons');
  generateResizedPng(masterIconPath, path.join(tauriIconsDir, '32x32.png'), 32);
  generateResizedPng(masterIconPath, path.join(tauriIconsDir, '128x128.png'), 128);
  generateResizedPng(masterIconPath, path.join(tauriIconsDir, '128x128@2x.png'), 256);
  generateResizedPng(masterIconPath, path.join(tauriIconsDir, 'icon.png'), 512);
  generateMultiResIco(path.join(tauriIconsDir, 'icon.ico'), [16, 24, 32, 48, 64, 128, 256]);
  console.log('Synced Tauri 2 Windows icons in src-tauri/icons/');

  // 2. Windows Electron icons
  const electronDir = path.join(rootDir, 'electron');
  generateResizedPng(masterIconPath, path.join(electronDir, 'icon.png'), 512);
  generateMultiResIco(path.join(electronDir, 'icon.ico'), [16, 24, 32, 48, 64, 128, 256]);
  console.log('Synced Electron Windows icons in electron/');

  // 3. Web & PWA icons (favicon + apple-touch + standard + maskable)
  const publicDir = path.join(rootDir, 'public');
  generateMultiResIco(path.join(publicDir, 'favicon.ico'), [16, 32, 48]);
  generateResizedPng(masterIconPath, path.join(publicDir, 'favicon-32x32.png'), 32);
  generateFullBleedOpaqueIcon(path.join(publicDir, 'apple-touch-icon.png'), 180, 0.84);
  generateResizedPng(masterIconPath, path.join(publicDir, 'icon-192.png'), 192);
  generateResizedPng(masterIconPath, path.join(publicDir, 'icon-512.png'), 512);
  generateFullBleedOpaqueIcon(path.join(publicDir, 'icon-maskable-512.png'), 512, 0.72);
  console.log('Synced Web & PWA icons in public/');

  // 4. Optimized in-app brand logos (inlined cleanly into web, Electron, Tauri, Android & Standalone HTML)
  const inAppBrandDir = path.join(rootDir, 'src', 'assets', 'brand');
  generateResizedPng(masterIconPath, path.join(inAppBrandDir, 'nasim-icon.png'), 256);
  generateResizedPng(masterMarkPath, path.join(inAppBrandDir, 'nasim-mark.png'), 256);
  console.log('Synced optimized in-app brand assets in src/assets/brand/');

  // 5. Android Launcher & Adaptive Icons (injected into android/app/src/main/res by configure-android-release.mjs)
  const androidDensities = [
    { name: 'mipmap-mdpi', launcher: 48, foreground: 108 },
    { name: 'mipmap-hdpi', launcher: 72, foreground: 162 },
    { name: 'mipmap-xhdpi', launcher: 96, foreground: 216 },
    { name: 'mipmap-xxhdpi', launcher: 144, foreground: 324 },
    { name: 'mipmap-xxxhdpi', launcher: 192, foreground: 432 },
  ];
  const androidIconsRoot = path.join(rootDir, 'scripts', 'android-icons');
  for (const d of androidDensities) {
    const dir = path.join(androidIconsRoot, d.name);
    generateResizedPng(masterIconPath, path.join(dir, 'ic_launcher.png'), d.launcher);
    generateRoundLauncherPng(path.join(dir, 'ic_launcher_round.png'), d.launcher);
    generateAdaptiveForegroundPng(path.join(dir, 'ic_launcher_foreground.png'), d.foreground);
  }
  console.log('Synced Android mipmap launcher & adaptive icons in scripts/android-icons/');

  // 6. Android Splash Screens (portrait & landscape)
  const androidSplashDir = path.join(rootDir, 'scripts', 'android-splash');
  generateSplashPng(path.join(androidSplashDir, 'splash-port.png'), 1080, 1920);
  generateSplashPng(path.join(androidSplashDir, 'splash-land.png'), 1920, 1080);
  console.log('Synced Android splash assets in scripts/android-splash/');

  // 7. iOS AppIcon (1024x1024 full-bleed opaque, Apple-compliant with zero alpha) + Splash
  const iosIconsDir = path.join(rootDir, 'scripts', 'ios-icons');
  generateFullBleedOpaqueIcon(path.join(iosIconsDir, 'AppIcon-512@2x.png'), 1024, 0.86);
  generateSplashPng(path.join(iosIconsDir, 'Splash-2732.png'), 1366, 1366);
  console.log(`Synced iOS 1024x1024 AppIcon & Splash in scripts/ios-icons/ (bg=${BRAND_SOLID_HEX})`);

  console.log('MULTI_PLATFORM_ICONS_SYNCED=OK');
}

main();
