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

// ۳. اطمینان از فعال بودن allowBackup در AndroidManifest.xml جهت حفظ کامل داده‌های کاربر
const manifestPath = path.join(androidAppDir, 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (manifest.includes('android:allowBackup="false"')) {
    manifest = manifest.replace('android:allowBackup="false"', 'android:allowBackup="true"');
    fs.writeFileSync(manifestPath, manifest, 'utf8');
  }
  console.log(`  Verified AndroidManifest.xml allowBackup=true.`);
}

// ۴. تزریق پل بومی (NasimAndroidBridge) در MainActivity.java برای خوانش مستقیم نسخه واقعی APK از PackageManager اندروید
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

import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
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
    }
}
`;

fs.writeFileSync(mainActivityPath, mainActivityJava, 'utf8');
console.log(`  Injected NasimAndroidBridge into ${mainActivityPath}`);
console.log('ANDROID_RELEASE_CONFIGURATION_COMPLETED=OK');
