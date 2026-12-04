/**
 * JobXApply Zero-Dependency Secret & Credential Scanner
 * Scans workspace files, Git commit history, and extension release ZIPs
 * without printing secret values.
 */

const { execSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");

const PATTERNS = [
  { name: "Razorpay Live Key", regex: /\brzp_live_[A-Za-z0-9]{10,}\b/g },
  { name: "Stripe Live Key", regex: /\bsk_live_[A-Za-z0-9]{10,}\b/g },
  { name: "GitHub Token", regex: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: "Google API Key", regex: /\bAIza[0-9A-Za-z\-_]{35}\b/g },
  { name: "Resend API Key", regex: /\bre_[A-Za-z0-9_]{20,}\b/g },
  { name: "Private Key Block", regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: "PostgreSQL Credential URI", regex: /postgres(?:ql)?:\/\/[^:\s"']+:(?!<)[^@\s"']+@[^\s"']+/gi },
  { name: "Supabase Service Role JWT", regex: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g }
];

// Known intentionally public Supabase anon key (safe for frontend client use, RLS-protected)
const PUBLIC_ANON_REF = "fbyjrfrejgzcpqtdwudu";

function isSafeKnownPublic(match, line) {
  try {
    const parts = match.split(".");
    if (parts.length === 3 && match.startsWith("eyJhbGci")) {
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
      if (payload.role === "anon" && payload.ref === PUBLIC_ANON_REF) return true;
    }
  } catch (e) {}
  return false;
}

const findings = [];

function scanText(sourceLabel, content) {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const pat of PATTERNS) {
      pat.regex.lastIndex = 0;
      let m;
      while ((m = pat.regex.exec(line)) !== null) {
        if (pat.name === "Supabase Service Role JWT" && isSafeKnownPublic(m[0], line)) continue;
        findings.push({ source: sourceLabel, line: i + 1, category: pat.name });
      }
    }
  }
}

function walkDir(dir, baseLabel = "") {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", ".gemini"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = baseLabel ? `${baseLabel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      walkDir(full, rel);
    } else {
      if (rel === "backend/.env") continue; // gitignored local-only env
      if (/\.(png|jpg|jpeg|webp|ico|pdf|zip|woff2?)$/i.test(entry.name)) continue;
      try {
        const text = fs.readFileSync(full, "utf8");
        scanText(`workspace:${rel}`, text);
      } catch (e) {}
    }
  }
}

console.log("======================================================");
console.log("JOBXAPPLY COMPLETE SECRET SCAN (WORKSPACE + GIT + ZIP)");
console.log("======================================================");

// 1. Scan workspace files (tracked + untracked + unstaged)
walkDir(ROOT);
console.log("  [OK] Scanned workspace files (excluding gitignored backend/.env & binaries)");

// 2. Scan full git commit history (diff patches)
try {
  const gitDiffAll = execSync("git log --all -p --unified=0", { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, encoding: "utf8" });
  let curCommit = "unknown";
  let curFile = "unknown";
  const lines = gitDiffAll.split(/\r?\n/);
  for (const line of lines) {
    if (line.startsWith("commit ")) curCommit = line.slice(7, 15);
    else if (line.startsWith("+++ b/")) curFile = line.slice(6);
    else if (line.startsWith("+") && !line.startsWith("+++")) {
      for (const pat of PATTERNS) {
        pat.regex.lastIndex = 0;
        let m;
        while ((m = pat.regex.exec(line)) !== null) {
          if (pat.name === "Supabase Service Role JWT" && isSafeKnownPublic(m[0], line)) continue;
          findings.push({ source: `git:${curCommit}:${curFile}`, line: 0, category: pat.name });
        }
      }
    }
  }
  console.log("  [OK] Scanned full Git commit history across all branches");
} catch (e) {
  console.warn("  [WARN] Git history scan error:", e.message);
}

// 3. Scan inside Edge & Universal extension ZIP artifacts
for (const zipName of ["backend/jobxapply-edge-extension.zip", "backend/jobxapply-extension.zip"]) {
  const zipPath = path.join(ROOT, zipName);
  if (!fs.existsSync(zipPath)) continue;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-zipscan-"));
  try {
    execSync(`powershell -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${tmpDir}' -Force"`, { stdio: "ignore" });
    walkDir(tmpDir, `zip:${zipName}`);
    console.log(`  [OK] Scanned archive contents of ${zipName}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

console.log(`\nSECRET SCAN RESULT: ${findings.length} unexpected secret(s) found.`);
if (findings.length > 0) {
  for (const f of findings) {
    console.error(`  [ALERT] ${f.category} detected at ${f.source}${f.line ? `:${f.line}` : ""}`);
  }
  process.exit(1);
}
process.exit(0);
