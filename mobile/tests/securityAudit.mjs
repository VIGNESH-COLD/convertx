import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(MOBILE_ROOT, "..");

const checks = [];
function check(name, pass, detail) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} — ${name}${detail ? `: ${detail}` : ""}`);
}

// 1. Removed backend & remote clients
for (const rel of ["backend", "docker-compose.yml", "render.yaml", "mobile/src/services/api.ts", "mobile/src/services/ws.ts"]) {
  check(`Removed ${rel}`, !fs.existsSync(path.join(REPO_ROOT, rel)));
}

// 2. Zero network / remote download references in app/src/modules
const scanDirs = ["mobile/src", "mobile/app", "mobile/modules"];
const forbidden = [
  /services\/api/,
  /services\/ws/,
  /10\.0\.2\.2/,
  /localhost:8000/,
  /huggingface\.co/i,
  /HttpURLConnection/,
  /rembg\/releases/,
  /Cloud mode/i,
];
const hits = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "build", ".gradle", ".expo"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx|js|kt|java|gradle)$/.test(entry.name)) {
      const content = fs.readFileSync(full, "utf8");
      for (const re of forbidden) {
        if (re.test(content)) hits.push(`${path.relative(REPO_ROOT, full)} matched ${re}`);
      }
    }
  }
}
for (const d of scanDirs) walk(path.join(REPO_ROOT, d));
check("Zero remote/backend code references", hits.length === 0, hits.length ? hits.join("; ") : "clean");

// 3. Archive security guards in ConvertXArchiveModule.kt
const archiveKt = fs.readFileSync(
  path.join(MOBILE_ROOT, "modules/convertx-archive/android/src/main/java/com/convertx/archive/ConvertXArchiveModule.kt"),
  "utf8"
);
check("Archive path traversal guard", archiveKt.includes("Blocked path traversal entry"));
check("Archive bomb size guard (150 MB)", archiveKt.includes("maxTotalUncompressedBytes"));
check("Archive symlink/device guard", archiveKt.includes("isSymbolicLink") && archiveKt.includes("isBlockDevice"));

// 4. Safe XML validation in outputValidator.ts
const validatorTs = fs.readFileSync(path.join(MOBILE_ROOT, "src/services/localConverters/outputValidator.ts"), "utf8");
check("Structural XMLValidator checks", validatorTs.includes("XMLValidator.validate"));

// 5. Release APK permission check (if APK exists)
const apkPath = path.join(MOBILE_ROOT, "android/app/build/outputs/apk/release/app-release.apk");
if (fs.existsSync(apkPath)) {
  const aapt2 = "/opt/android-sdk/build-tools/35.0.0/aapt2";
  if (fs.existsSync(aapt2)) {
    const perms = execSync(`${aapt2} dump permissions "${apkPath}"`, { encoding: "utf8" });
    check("Release APK excludes android.permission.INTERNET", !perms.includes("android.permission.INTERNET"));
  }
}

const failed = checks.filter((c) => !c.pass);
const reportPath = path.join(__dirname, "reports/security-audit.json");
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify({ generated_at: new Date().toISOString(), checks, passed: checks.length - failed.length, failed: failed.length }, null, 2));
console.log(`\nSecurity audit: ${checks.length - failed.length}/${checks.length} passed -> ${reportPath}`);
process.exit(failed.length === 0 ? 0 : 1);
