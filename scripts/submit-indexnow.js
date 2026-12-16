/**
 * scripts/submit-indexnow.js
 * Submits public canonical URLs to the IndexNow protocol (Bing, Yandex, Seznam, Naver).
 *
 * Usage:
 *   node scripts/submit-indexnow.js --dry-run          # Validate URLs and payload without network call
 *   node scripts/submit-indexnow.js --live             # Submit all public URLs (run ONLY after deploy)
 *   node scripts/submit-indexnow.js --live --urls=/pricing.html,/about.html
 */

const fs = require('fs');
const https = require('https');
const path = require('path');

const HOST = 'jobxapply.netlify.app';
const KEY = process.env.INDEXNOW_KEY || 'fe9404f5dfb88d761a52cc46c2a68db5';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;

const { DOMAIN, PUBLIC_ROUTES } = require('./generate-sitemap');
const approvedUrls = new Set(PUBLIC_ROUTES.map(route => DOMAIN + route.path));

const args = process.argv.slice(2);
const isLive = args.includes('--live');
const isDryRun = args.includes('--dry-run') || !isLive;
const urlsArg = args.find(a => a.startsWith('--urls='));

let targetUrls = [...approvedUrls];
if (urlsArg) {
  const paths = urlsArg.replace('--urls=', '').split(',').map(s => s.trim()).filter(Boolean);
  targetUrls = paths.map(p => (p.startsWith('http') ? p : `https://${HOST}${p.startsWith('/') ? p : '/' + p}`));
}

const validatedUrls = [...new Set(targetUrls)];
if (validatedUrls.some(url => !approvedUrls.has(url))) {
  console.error('Only approved public canonical URLs can be submitted.');
  process.exit(1);
}
const keyFilePath = path.join(__dirname, '..', 'frontend', `${KEY}.txt`);
const keyFileExists = fs.existsSync(keyFilePath);

const payload = JSON.stringify({
  host: HOST,
  key: KEY,
  keyLocation: KEY_LOCATION,
  urlList: validatedUrls
});

if (!keyFileExists || fs.readFileSync(keyFilePath, 'utf8').trim() !== KEY) {
  console.error('IndexNow key file missing or mismatched.');
  process.exit(1);
}

if (isDryRun) {
  console.log('[DRY-RUN] IndexNow validation report:');
  console.log(`  Host: ${HOST}`);
  console.log(`  Key file present (${KEY}.txt): ${keyFileExists}`);
  console.log(`  Valid public URLs: ${validatedUrls.length}`);
  console.log('  Re-run with --live after production deploy to submit.');
  process.exit(keyFileExists && validatedUrls.length > 0 ? 0 : 1);
}

const options = {
  hostname: 'api.indexnow.org',
  port: 443,
  path: '/indexnow',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload)
  }
};

console.log(`Submitting ${validatedUrls.length} public URLs to IndexNow (api.indexnow.org)...`);

const req = https.request(options, (res) => {
  console.log(`IndexNow Response Status: ${res.statusCode} ${res.statusMessage}`);
  let data = '';
  res.on('data', (chunk) => { data += chunk; });
  res.on('end', () => {
    if (res.statusCode === 200 || res.statusCode === 202) {
      console.log('Successfully submitted all URLs to IndexNow.');
    } else {
      console.log(`Response body: ${data || '(empty)'}`);
      process.exitCode = 1;
    }
  });
});

req.on('error', (e) => {
  console.error(`IndexNow submission error: ${e.message}`);
  process.exitCode = 1;
});

req.write(payload);
req.end();
