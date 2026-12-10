import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

/**
 * تبدیل نسخه معنایی (X.Y.Z) به کد نسخه عددی اکیداً صعودی اندروید (versionCode)
 * فرمول: X * 10000 + Y * 100 + Z
 * مثال:
 *   1.10.0 -> 11000
 *   1.11.0 -> 11100
 *   1.11.1 -> 11101
 *   2.0.0  -> 20000
 */
export function computeAndroidVersionCode(versionStr) {
  const clean = String(versionStr || '1.0.0').trim().replace(/^v/i, '');
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  const major = parts[0] || 1;
  const minor = parts[1] || 0;
  const patch = parts[2] || 0;
  return major * 10000 + minor * 100 + patch;
}

const pkgPath = path.join(rootDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const versionName = String(pkg.version || '1.11.0').trim();
const versionCode = computeAndroidVersionCode(versionName);

const keystoreB64Path = path.join(
  rootDir,
  'scripts',
  'android-signing',
  'nasim-permanent-keystore.b64'
);
const certInfoPath = path.join(
  rootDir,
  'scripts',
  'android-signing',
  'certificate-sha256.txt'
);

if (!fs.existsSync(keystoreB64Path)) {
  console.error('ERROR: Permanent Android signing keystore not found at:', keystoreB64Path);
  process.exit(1);
}

const certInfoText = fs.existsSync(certInfoPath)
  ? fs.readFileSync(certInfoPath, 'utf8')
  : '';
const sha256Match = certInfoText.match(/sha256 Fingerprint=([0-9A-F:]+)/i);
const signingSha256 =
  sha256Match?.[1] ||
  '4A:2A:13:56:0E:28:13:2D:21:F4:2A:77:23:B8:1E:CA:2F:36:80:E8:B2:CB:F3:52:BB:EE:61:54:7B:C1:E5:26';

console.log(`Configuring Android project for in-place update compatibility:`);
console.log(`  applicationId : ir.nasim.payroll`);
console.log(`  versionName   : ${versionName}`);
console.log(`  versionCode   : ${versionCode}`);
console.log(`  signingSHA256 : ${signingSha256}`);

const androidAppDir = path.join(rootDir, 'android', 'app');
if (!fs.existsSync(androidAppDir)) {
  console.error('ERROR: android/app directory does not exist. Run "npx cap add android" first.');
  process.exit(1);
}

// ۱. استخراج فایل Keystore دائمی در android/app/nasim-permanent-signing.p12
const keystoreB64 = fs.readFileSync(keystoreB64Path, 'utf8').trim();
const keystoreBuffer = Buffer.from(keystoreB64, 'base64');
const targetKeystorePath = path.join(androidAppDir, 'nasim-permanent-signing.p12');
fs.writeFileSync(targetKeystorePath, keystoreBuffer);
console.log(`  Keystore written to ${targetKeystorePath} (${keystoreBuffer.length} bytes)`);

// ۲. به‌روزرسانی android/app/build.gradle با versionCode، versionName و کلید امضای ثابت
const buildGradlePath = path.join(androidAppDir, 'build.gradle');
let gradleContent = fs.readFileSync(buildGradlePath, 'utf8');

gradleContent = gradleContent.replace(
  /applicationId\s+["'][^"']+["']/,
  'applicationId "ir.nasim.payroll"'
);
gradleContent = gradleContent.replace(
  /versionCode\s+\d+/,
  `versionCode ${versionCode}`
);
gradleContent = gradleContent.replace(
  /versionName\s+["'][^"']+["']/,
  `versionName "${versionName}"`
);

const signingConfigBlock = `
    signingConfigs {
        nasimPermanent {
            storeFile file("nasim-permanent-signing.p12")
            storePassword "nasimpayroll2026"
            keyAlias "nasimpayroll"
            keyPassword "nasimpayroll2026"
            storeType "PKCS12"
            v1SigningEnabled true
            v2SigningEnabled true
        }
    }
`;

if (!gradleContent.includes('nasimPermanent')) {
  gradleContent = gradleContent.replace(
    /buildTypes\s*\{/,
    `${signingConfigBlock}\n    buildTypes {\n        debug {\n            signingConfig signingConfigs.nasimPermanent\n        }`
  );
  gradleContent = gradleContent.replace(
    /release\s*\{/,
    `release {\n            signingConfig signingConfigs.nasimPermanent`
  );
}

fs.writeFileSync(buildGradlePath, gradleContent, 'utf8');
console.log(`  Updated ${buildGradlePath} with versionCode=${versionCode}, versionName="${versionName}" and permanent signingConfig.`);

// ۳. اطمینان از فعال بودن allowBackup و مجوز ذخیره فایل در AndroidManifest.xml
const manifestPath = path.join(androidAppDir, 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (manifest.includes('android:allowBackup="false"')) {
    manifest = manifest.replace('android:allowBackup="false"', 'android:allowBackup="true"');
  }
  if (!manifest.includes('WRITE_EXTERNAL_STORAGE')) {
    manifest = manifest.replace(
      '<application',
      '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />\n    <application'
    );
  }
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(`  Verified AndroidManifest.xml allowBackup=true and storage permissions.`);
}

// ۳.۵. جایگزینی خودکار آیکن یکپارچه اپلیکیشن در تمام چگالی‌های اندروید (Launcher و Adaptive)
const androidIconsSrcRoot = path.join(rootDir, 'scripts', 'android-icons');
const androidResDir = path.join(androidAppDir, 'src', 'main', 'res');
if (fs.existsSync(androidIconsSrcRoot)) {
  const densities = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  let copiedIconFiles = 0;
  for (const density of densities) {
    const srcDensityDir = path.join(androidIconsSrcRoot, density);
    const dstDensityDir = path.join(androidResDir, density);
    if (fs.existsSync(srcDensityDir)) {
      fs.mkdirSync(dstDensityDir, { recursive: true });
      for (const fileName of fs.readdirSync(srcDensityDir)) {
        if (fileName.endsWith('.png')) {
          fs.copyFileSync(path.join(srcDensityDir, fileName), path.join(dstDensityDir, fileName));
          copiedIconFiles += 1;
        }
      }
    }
  }
  const valuesDir = path.join(androidResDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  const bgColorXmlPath = path.join(valuesDir, 'ic_launcher_background.xml');
  fs.writeFileSync(
    bgColorXmlPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#12335D</color>\n</resources>\n`,
    'utf8'
  );
  const stringsXmlPath = path.join(valuesDir, 'strings.xml');
  const appDisplayName = 'حقوق و دستمزد نسیم';
  if (fs.existsSync(stringsXmlPath)) {
    let stringsXml = fs.readFileSync(stringsXmlPath, 'utf8');
    stringsXml = stringsXml.replace(
      /<string name="app_name">[\s\S]*?<\/string>/,
      `<string name="app_name">${appDisplayName}</string>`
    );
    stringsXml = stringsXml.replace(
      /<string name="title_activity_main">[\s\S]*?<\/string>/,
      `<string name="title_activity_main">${appDisplayName}</string>`
    );
    fs.writeFileSync(stringsXmlPath, stringsXml, 'utf8');
  } else {
    fs.writeFileSync(
      stringsXmlPath,
      `<?xml version='1.0' encoding='utf-8'?>\n<resources>\n    <string name="app_name">${appDisplayName}</string>\n    <string name="title_activity_main">${appDisplayName}</string>\n    <string name="package_name">ir.nasim.payroll</string>\n    <string name="custom_url_scheme">ir.nasim.payroll</string>\n</resources>\n`,
      'utf8'
    );
  }
  console.log(`  Synced ${copiedIconFiles} unified Android launcher/adaptive icons + #12335D background + app_name="${appDisplayName}".`);
}

// ۴. تزریق پل بومی (NasimAndroidBridge) در MainActivity.java برای:
//    - خوانش مستقیم نسخه واقعی APK از PackageManager اندروید
//    - ذخیره مستقیم فایل‌ها (PDF, PNG, HTML, CSV, JSON) در پوشه عمومی Downloads گوشی (Download/NasimPayroll) + باز کردن پنجره اشتراک‌گذاری/مشاهده
//    - چاپ بومی اسناد HTML از طریق Android PrintManager
const mainActivityDir = path.join(
  androidAppDir,
  'src',
  'main',
  'java',
  'ir',
  'nasim',
  'payroll'
);
fs.mkdirSync(mainActivityDir, { recursive: true });
const mainActivityPath = path.join(mainActivityDir, 'MainActivity.java');

const mainActivityJava = `package ir.nasim.payroll;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private WebView printWebView;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            webView.addJavascriptInterface(new NasimAndroidBridge(), "NasimAndroidBridge");
        }
    }

    public class NasimAndroidBridge {
        @JavascriptInterface
        public String getInstalledPackageInfoJson() {
            try {
                PackageManager pm = getPackageManager();
                PackageInfo pInfo = pm.getPackageInfo(getPackageName(), 0);
                long vCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? pInfo.getLongVersionCode()
                    : pInfo.versionCode;
                JSONObject obj = new JSONObject();
                obj.put("packageName", getPackageName());
                obj.put("versionName", pInfo.versionName != null ? pInfo.versionName : "${versionName}");
                obj.put("versionCode", vCode);
                obj.put("firstInstallTime", pInfo.firstInstallTime);
                obj.put("lastUpdateTime", pInfo.lastUpdateTime);
                obj.put("androidRelease", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "");
                obj.put("sdkInt", Build.VERSION.SDK_INT);
                obj.put("deviceModel", (Build.MANUFACTURER + " " + Build.MODEL).trim());
                obj.put("signingSha256", "${signingSha256}");
                obj.put("inPlaceUpdateSupported", true);
                obj.put("source", "android_package_manager");
                return obj.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public String saveBase64FileToDownloads(String base64Data, String fileName, String mimeType, boolean openOrShareAfterSave) {
            JSONObject result = new JSONObject();
            try {
                String cleanBase64 = base64Data != null ? base64Data : "";
                int commaIndex = cleanBase64.indexOf(',');
                if (commaIndex >= 0) {
                    cleanBase64 = cleanBase64.substring(commaIndex + 1);
                }
                byte[] bytes = Base64.decode(cleanBase64, Base64.DEFAULT);

                String safeFileName = (fileName != null && !fileName.trim().isEmpty())
                    ? fileName.trim().replaceAll("[\\\\\\\\/:*?\\"<>|]+", "_")
                    : ("NasimPayroll_" + System.currentTimeMillis());
                String resolvedMime = (mimeType != null && !mimeType.trim().isEmpty())
                    ? mimeType.trim()
                    : "application/octet-stream";

                Uri savedUri = null;
                String displayPath = "پوشه دانلودهای گوشی (Download/NasimPayroll/" + safeFileName + ")";

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeFileName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, resolvedMime);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NasimPayroll");
                    savedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (savedUri != null) {
                        try (OutputStream os = resolver.openOutputStream(savedUri)) {
                            if (os != null) {
                                os.write(bytes);
                                os.flush();
                            }
                        }
                    }
                } else {
                    File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File nasimDir = new File(downloadsDir, "NasimPayroll");
                    if (!nasimDir.exists()) {
                        nasimDir.mkdirs();
                    }
                    File outFile = new File(nasimDir, safeFileName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    try {
                        savedUri = FileProvider.getUriForFile(
                            MainActivity.this,
                            getPackageName() + ".fileprovider",
                            outFile
                        );
                    } catch (Exception ignored) {
                        savedUri = null;
                    }
                }

                // Fallback copy in app cache for reliable Intent sharing if MediaStore URI isn't present
                if (savedUri == null) {
                    File exportCacheDir = new File(getCacheDir(), "exports");
                    if (!exportCacheDir.exists()) {
                        exportCacheDir.mkdirs();
                    }
                    File cacheFile = new File(exportCacheDir, safeFileName);
                    try (FileOutputStream fos = new FileOutputStream(cacheFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    try {
                        savedUri = FileProvider.getUriForFile(
                            MainActivity.this,
                            getPackageName() + ".fileprovider",
                            cacheFile
                        );
                    } catch (Exception ignored) {
                        savedUri = null;
                    }
                }

                final Uri finalUri = savedUri;
                final String finalFileName = safeFileName;
                final String finalMime = resolvedMime;
                final String finalDisplayPath = displayPath;

                runOnUiThread(() -> {
                    Toast.makeText(
                        MainActivity.this,
                        "ذخیره شد در: " + finalDisplayPath,
                        Toast.LENGTH_LONG
                    ).show();

                    if (openOrShareAfterSave && finalUri != null) {
                        try {
                            Intent shareIntent = new Intent(Intent.ACTION_SEND);
                            shareIntent.setType(finalMime);
                            shareIntent.putExtra(Intent.EXTRA_STREAM, finalUri);
                            shareIntent.putExtra(Intent.EXTRA_TITLE, finalFileName);
                            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            Intent chooser = Intent.createChooser(shareIntent, "باز کردن یا اشتراک‌گذاری فایل: " + finalFileName);
                            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(chooser);
                        } catch (Exception ignored) {
                        }
                    }
                });

                result.put("status", "saved");
                result.put("fileName", safeFileName);
                result.put("savedPath", displayPath);
                if (savedUri != null) {
                    result.put("uri", savedUri.toString());
                }
                return result.toString();
            } catch (Exception e) {
                try {
                    result.put("status", "error");
                    result.put("error", e.getMessage() != null ? e.getMessage() : "خطا در ذخیره فایل در حافظه گوشی");
                } catch (Exception ignored) {
                }
                return result.toString();
            }
        }

        @JavascriptInterface
        public boolean printHtmlDocument(String htmlContent, String jobTitle) {
            try {
                final String safeTitle = (jobTitle != null && !jobTitle.trim().isEmpty())
                    ? jobTitle.trim()
                    : "NasimPayroll_Document";
                runOnUiThread(() -> {
                    try {
                        WebView webView = new WebView(MainActivity.this);
                        webView.getSettings().setJavaScriptEnabled(false);
                        webView.setWebViewClient(new WebViewClient() {
                            @Override
                            public void onPageFinished(WebView view, String url) {
                                PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                                if (printManager != null) {
                                    PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(safeTitle);
                                    PrintAttributes.Builder builder = new PrintAttributes.Builder();
                                    builder.setMediaSize(PrintAttributes.MediaSize.ISO_A4);
                                    printManager.print(safeTitle, adapter, builder.build());
                                }
                                printWebView = null;
                            }
                        });
                        printWebView = webView;
                        webView.loadDataWithBaseURL("file:///android_asset/", htmlContent, "text/html", "UTF-8", null);
                    } catch (Exception ignored) {
                    }
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }
}
`;

fs.writeFileSync(mainActivityPath, mainActivityJava, 'utf8');
console.log(`  Injected NasimAndroidBridge into ${mainActivityPath}`);
console.log('ANDROID_RELEASE_CONFIGURATION_COMPLETED=OK');
