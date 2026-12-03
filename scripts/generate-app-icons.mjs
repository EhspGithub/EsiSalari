import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const masterDir = path.join(rootDir, 'assets');
const masterPngPath = path.join(masterDir, 'app-icon.png');
const masterSvgPath = path.join(masterDir, 'app-icon-source.svg');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function runConvert(args) {
  execFileSync('convert', args, { stdio: 'inherit' });
}

/**
 * تولید آیکن پایه باکیفیت 1024x1024 در صورت نبودن فایل assets/app-icon.png
 * هر زمان تصویر لوگوی اختصاصی در مسیر assets/app-icon.png قرار داده شود،
 * با اجرای `npm run icons:sync` تمام خروجی‌های ویندوز، اندروید، iOS و وب/PWA به‌صورت یکپارچه بازتولید می‌شوند.
 */
function ensureMasterIcon() {
  ensureDir(masterDir);
  if (fs.existsSync(masterPngPath) && fs.statSync(masterPngPath).size > 4096) {
    console.log(`Using existing master icon: ${masterPngPath}`);
    return;
  }

  // ساخت مستقیم تصویر پایه 1024x1024 با دستورهای بومی ImageMagick (بدون نیاز به rsvg-convert)
  runConvert([
    '-size',
    '1024x1024',
    'gradient:#0E284D-#235898',
    '-alpha',
    'set',
    // برش گوشه‌های گرد (rounded squircle)
    '(',
    '-size',
    '1024x1024',
    'xc:none',
    '-fill',
    'white',
    '-draw',
    'roundrectangle 0,0 1023,1023 220,220',
    ')',
    '-compose',
    'DstIn',
    '-composite',
    '-compose',
    'Over',
    // حاشیه ظریف درخشان داخلی
    '-fill',
    'none',
    '-stroke',
    'rgba(125,211,252,0.28)',
    '-strokewidth',
    '10',
    '-draw',
    'roundrectangle 28,28 996,996 196,196',
    // کارت اصلی فیش حقوقی (سفید)
    '-stroke',
    'none',
    '-fill',
    'rgba(255,255,255,0.97)',
    '-draw',
    'roundrectangle 195,180 829,844 76,76',
    // نوار سرصفحه فیروزه‌ای/آبی روی کارت
    '-fill',
    '#0EA5E9',
    '-draw',
    'roundrectangle 195,180 829,335 76,76',
    '-draw',
    'rectangle 195,260 829,335',
    // نشانگر عنوان داخل سرصفحه
    '-fill',
    'rgba(255,255,255,0.95)',
    '-draw',
    'roundrectangle 500,238 750,276 19,19',
    '-draw',
    'circle 288,257 288,232',
    // ردیف ۱ (بند حقوقی آبی روشن)
    '-fill',
    '#E0F2FE',
    '-draw',
    'roundrectangle 268,395 756,456 20,20',
    '-fill',
    '#0E284D',
    '-draw',
    'roundrectangle 525,414 720,438 12,12',
    '-fill',
    '#0284C7',
    '-draw',
    'roundrectangle 300,414 440,438 12,12',
    // ردیف ۲
    '-fill',
    '#F1F5F9',
    '-draw',
    'roundrectangle 268,490 756,551 20,20',
    '-fill',
    '#1E3A5F',
    '-draw',
    'roundrectangle 495,509 720,533 12,12',
    '-fill',
    '#64748B',
    '-draw',
    'roundrectangle 300,509 420,533 12,12',
    // ردیف ۳
    '-fill',
    '#F1F5F9',
    '-draw',
    'roundrectangle 268,585 756,646 20,20',
    '-fill',
    '#1E3A5F',
    '-draw',
    'roundrectangle 545,604 720,628 12,12',
    '-fill',
    '#64748B',
    '-draw',
    'roundrectangle 300,604 455,628 12,12',
    // باکس خالص پرداختی با دایره سبز تأیید
    '-fill',
    '#0F2D59',
    '-draw',
    'roundrectangle 268,684 756,780 28,28',
    '-fill',
    '#FFFFFF',
    '-draw',
    'roundrectangle 442,718 716,746 14,14',
    '-fill',
    '#10B981',
    '-draw',
    'circle 342,732 342,698',
    '-fill',
    'none',
    '-stroke',
    '#FFFFFF',
    '-strokewidth',
    '11',
    '-draw',
    'stroke-linecap round stroke-linejoin round polyline 326,733 338,745 360,720',
    '-define',
    'png:color-type=6',
    masterPngPath,
  ]);
  console.log(`Generated high-resolution master icon at ${masterPngPath}`);
}

function generatePng(destPath, size) {
  ensureDir(path.dirname(destPath));
  runConvert([
    masterPngPath,
    '-resize',
    `${size}x${size}`,
    '-strip',
    '-define',
    'png:color-type=6',
    destPath,
  ]);
}

function generateOpaquePng(destPath, size, bgHex = '#12335D') {
  ensureDir(path.dirname(destPath));
  runConvert([
    masterPngPath,
    '-resize',
    `${size}x${size}`,
    '-background',
    bgHex,
    '-alpha',
    'remove',
    '-alpha',
    'off',
    '-strip',
    destPath,
  ]);
}

function generateRoundPng(destPath, size) {
  ensureDir(path.dirname(destPath));
  const half = size / 2;
  const radius = half - 1;
  runConvert([
    masterPngPath,
    '-resize',
    `${size}x${size}`,
    '-alpha',
    'set',
    '(',
    '+clone',
    '-alpha',
    'extract',
    '-draw',
    `fill black polygon 0,0 0,${size} ${size},${size} ${size},0 fill white circle ${half},${half} ${half},${half - radius}`,
    ')',
    '-alpha',
    'off',
    '-compose',
    'CopyOpacity',
    '-composite',
    '-strip',
    destPath,
  ]);
}

function generateAdaptiveForegroundPng(destPath, size) {
  ensureDir(path.dirname(destPath));
  const inner = Math.round(size * 0.66);
  runConvert([
    masterPngPath,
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

function generateMultiResIco(destPath, sizes = [16, 24, 32, 48, 64, 128, 256]) {
  ensureDir(path.dirname(destPath));
  runConvert([
    masterPngPath,
    '-define',
    `icon:auto-resize=${sizes.join(',')}`,
    destPath,
  ]);
}

function main() {
  ensureMasterIcon();

  // 1. Windows Tauri 2 icons
  const tauriIconsDir = path.join(rootDir, 'src-tauri', 'icons');
  generatePng(path.join(tauriIconsDir, '32x32.png'), 32);
  generatePng(path.join(tauriIconsDir, '128x128.png'), 128);
  generatePng(path.join(tauriIconsDir, '128x128@2x.png'), 256);
  generatePng(path.join(tauriIconsDir, 'icon.png'), 512);
  generateMultiResIco(path.join(tauriIconsDir, 'icon.ico'), [16, 24, 32, 48, 64, 128, 256]);
  console.log('Synced Tauri 2 Windows icons in src-tauri/icons/');

  // 2. Windows Electron icons
  const electronDir = path.join(rootDir, 'electron');
  generatePng(path.join(electronDir, 'icon.png'), 512);
  generateMultiResIco(path.join(electronDir, 'icon.ico'), [16, 24, 32, 48, 64, 128, 256]);
  console.log('Synced Electron Windows icons in electron/');

  // 3. Web & PWA icons
  const publicDir = path.join(rootDir, 'public');
  generateMultiResIco(path.join(publicDir, 'favicon.ico'), [16, 32, 48]);
  generatePng(path.join(publicDir, 'favicon-32x32.png'), 32);
  generatePng(path.join(publicDir, 'apple-touch-icon.png'), 180);
  generatePng(path.join(publicDir, 'icon-192.png'), 192);
  generatePng(path.join(publicDir, 'icon-512.png'), 512);
  console.log('Synced Web & PWA icons in public/');

  // 4. Android Launcher & Adaptive Icons (injected into android/app/src/main/res by configure-android-release.mjs)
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
    generatePng(path.join(dir, 'ic_launcher.png'), d.launcher);
    generateRoundPng(path.join(dir, 'ic_launcher_round.png'), d.launcher);
    generateAdaptiveForegroundPng(path.join(dir, 'ic_launcher_foreground.png'), d.foreground);
  }
  console.log('Synced Android mipmap launcher & adaptive icons in scripts/android-icons/');

  // 5. iOS AppIcon (1024x1024 opaque)
  const iosIconsDir = path.join(rootDir, 'scripts', 'ios-icons');
  generateOpaquePng(path.join(iosIconsDir, 'AppIcon-512@2x.png'), 1024, '#12335D');
  console.log('Synced iOS 1024x1024 AppIcon in scripts/ios-icons/');

  console.log('MULTI_PLATFORM_ICONS_SYNCED=OK');
}

main();
