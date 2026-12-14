/**
 * Allowlisted Extension Packager for JobXApply
 * Builds production extension ZIPs from extension/ excluding dev-only files.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const EXT_DIR = path.join(ROOT, "extension");
const STAGE_DIR = path.join(ROOT, ".tmp-ext-stage");

const ALLOWLIST_FILES = [
  "manifest.json",
  "background.js",
  "content.js",
  "portal-support.js",
  "jd-extractor.js",
  "shared.js",
  "popup.html",
  "popup.js",
  "sidepanel.html",
  "sidepanel.css",
  "sidepanel.js",
  "profile.html",
  "profile.js",
  "jd-matcher.js",
  "profile-match.js",
  "cover-letter-engine.js",
  "cover-letter-content.js",
  "resume-pdf-builder.js",
  "targeted-resume-client.js",
  "workspace-page.js",
  "mock-profile-data.js",
  "icon.png"
];

const ALLOWLIST_DIRS = ["icons", "assets", "styles"];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry.startsWith(".") || entry.endsWith(".zip") || entry.endsWith(".map")) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function main() {
  if (fs.existsSync(STAGE_DIR)) fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });

  for (const file of ALLOWLIST_FILES) {
    const src = path.join(EXT_DIR, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(STAGE_DIR, file));
    }
  }
  for (const dir of ALLOWLIST_DIRS) {
    const src = path.join(EXT_DIR, dir);
    if (fs.existsSync(src)) {
      copyRecursive(src, path.join(STAGE_DIR, dir));
    }
  }

  for (const name of ["skill-taxonomy", "section-classifier", "layout-normalizer", "jd-parser", "ats-assessment"]) {
    const filename = name + ".js";
    const canonical = path.join(ROOT, "frontend", "assets", "js", "parsing", filename);
    const bundled = path.join(STAGE_DIR, "assets", "match", filename);
    if (!fs.readFileSync(canonical).equals(fs.readFileSync(bundled))) {
      throw new Error(`Refresh extension/assets/match/${filename} from the canonical parser before packaging.`);
    }
  }

  if (!fs.readFileSync(path.join(ROOT, "frontend", "assets", "js", "cover-letter-content.js"))
    .equals(fs.readFileSync(path.join(STAGE_DIR, "cover-letter-content.js")))) {
    throw new Error("Refresh extension/cover-letter-content.js from the website engine before packaging.");
  }

  // Verify production manifest invariants
  const manifest = JSON.parse(fs.readFileSync(path.join(STAGE_DIR, "manifest.json"), "utf8"));
  // Chromium uses the first 128 bits of the SPKI hash for unpacked installs.
  const id = crypto.createHash("sha256").update(Buffer.from(manifest.key, "base64"))
    .digest("hex").slice(0, 32).replace(/./g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
  if (id !== "knilojmcoopohbcnkclbikgfcnbblhnl") throw new Error("Unexpected unpacked extension identity");
  const ecMatches = manifest.externally_connectable?.matches || [];
  if (ecMatches.length !== 1 || ecMatches[0] !== "https://jobxapply.netlify.app/*") {
    throw new Error(`Invalid production externally_connectable: ${JSON.stringify(ecMatches)}`);
  }
  if (fs.existsSync(path.join(STAGE_DIR, "manifest.dev.json"))) {
    throw new Error("manifest.dev.json must not be included in production ZIP");
  }

  const targets = [
    path.join(ROOT, "frontend", "jobxapply-extension.zip"),
    path.join(ROOT, "backend", "jobxapply-extension.zip"),
    path.join(ROOT, "backend", "jobxapply-edge-extension.zip")
  ];

  for (const target of targets) {
    if (fs.existsSync(target)) fs.unlinkSync(target);
    if (process.platform === "win32") {
      execFileSync("powershell", [
        "-NoProfile",
        "-Command",
        `Compress-Archive -Path '${STAGE_DIR}\\*' -DestinationPath '${target}' -Force`
      ], { stdio: "inherit" });
    } else {
      execFileSync("zip", ["-r", target, "."], { cwd: STAGE_DIR, stdio: "inherit" });
    }
    console.log(`[PACKAGED] ${path.relative(ROOT, target)} sha256=${sha256File(target)}`);
  }

  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
}

main();
