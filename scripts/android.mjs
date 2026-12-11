// Builds the Android apps: node scripts/android.mjs [shop|manager ...] [--apk]
// For each app: live web build (VITE_ROLE) → Android project (created once) → icons, signing → cap sync → (--apk) signed APK in release/.
import { execSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'fs';
import { homedir } from 'os';

const args = process.argv.slice(2);
const apk = args.includes('--apk');
const apps = args.filter((a) => !a.startsWith('--'));
const list = apps.length ? apps : ['shop', 'manager'];
const VERSION = process.env.VERSION_CODE || '1';
const FILE = { shop: 'Capital-O2-Shop', manager: 'Capital-O2-Manager', super: 'O2-Super-Admin' };
const env = { ...process.env, JAVA_HOME: process.env.JAVA_HOME || `${homedir()}/jdk21`, ANDROID_HOME: process.env.ANDROID_HOME || `${homedir()}/android-sdk`, VERSION_CODE: VERSION };
env.PATH = `${env.JAVA_HOME}/bin:${env.PATH}`;
env.LD_LIBRARY_PATH = `${homedir()}/.cache/chromium-libs/root/usr/lib/x86_64-linux-gnu`;
env.FONTCONFIG_FILE = `${homedir()}/.cache/chromium-libs/fonts.conf`;
const run = (cmd, extra = {}, cwd) => execSync(cmd, { stdio: 'inherit', cwd, env: { ...env, ...extra } });
const patch = (file, fn) => { const a = readFileSync(file, 'utf8'); const b = fn(a); if (b !== a) writeFileSync(file, b); };

function prepare(app) {
  const dir = `android-${app}`;
  const res = `${dir}/app/src/main/res`;
  run(`node scripts/icons.mjs ${res} ${app}`);
  for (const f of ['splash.png']) for (const d of ['drawable-land-hdpi', 'drawable-land-mdpi', 'drawable-land-xhdpi', 'drawable-land-xxhdpi', 'drawable-land-xxxhdpi', 'drawable-port-hdpi', 'drawable-port-mdpi', 'drawable-port-xhdpi', 'drawable-port-xxhdpi', 'drawable-port-xxxhdpi']) if (existsSync(`${res}/${d}/${f}`)) rmSync(`${res}/${d}/${f}`);
  patch(`${dir}/app/build.gradle`, (s) => {
    s = s.replace(/versionCode \d+\n\s*versionName "[^"]*"/, 'versionCode((System.getenv("VERSION_CODE") ?: "1").toInteger())\n        versionName "1.0." + (System.getenv("VERSION_CODE") ?: "1")');
    if (!s.includes('signingConfigs')) {
      s = s.replace('    buildTypes {\n        release {\n            minifyEnabled false', `    signingConfigs {
        release {
            def ks = System.getenv("ANDROID_KEYSTORE_PATH")
            if (ks) {
                storeFile file(ks)
                storeType "pkcs12"
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) signingConfig signingConfigs.release
            minifyEnabled false`);
    }
    return s;
  });
  patch(`${dir}/app/src/main/AndroidManifest.xml`, (s) => (s.includes('POST_NOTIFICATIONS') ? s : s.replace('<uses-permission android:name="android.permission.INTERNET" />', '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n    <uses-permission android:name="android.permission.CAMERA" />')));
}

const keyInfo = readFileSync(`${homedir()}/projects/o2stock-signing/README-KEEP-SAFE.txt`, 'utf8');
const sign = { ANDROID_KEYSTORE_PATH: `${homedir()}/projects/o2stock-signing/o2stock-upload.p12`, ANDROID_KEY_ALIAS: 'o2stock', ANDROID_KEYSTORE_PASSWORD: keyInfo.match(/Password: (\S+)/)[1] };
mkdirSync('release', { recursive: true });
for (const app of list) {
  run('npx vite build', { VITE_ROLE: app, OUT_DIR: `build/${app}` });
  if (!existsSync(`android-${app}`)) run('npx cap add android', { APP: app });
  prepare(app);
  run('npx cap sync android', { APP: app });
  if (apk) {
    run('chmod +x gradlew && ./gradlew --no-daemon -q assembleRelease', sign, `android-${app}`);
    copyFileSync(`android-${app}/app/build/outputs/apk/release/app-release.apk`, `release/${FILE[app]}.apk`);
    console.log(`→ release/${FILE[app]}.apk`);
  }
}
