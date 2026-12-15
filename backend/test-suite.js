/**
 * JobXApply Backend Comprehensive Integration & Health Test Suite
 * Genuine black-box verification of all REST endpoints, Auth, ATS, Resume/Cover Letter engines, Admin RBAC, and Security controls.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'jxa-backend-test-'));
process.env.JOBXAPPLY_DATA_DIR = TEST_DATA_DIR;
const { spawn } = require('child_process');
const http = require('http');
const jwt = require('jsonwebtoken');
const authHandler = require('./auth-handler.js');

const TEST_PORT = 8798;
const BASE_URL = `http://localhost:${TEST_PORT}`;

let serverProcess = null;
let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const testResults = [];

function logTest(passed, name, details = '') {
  totalTests++;
  if (passed) {
    passedTests++;
    console.log(`  [PASS] ${name}${details ? ` (${details})` : ''}`);
    testResults.push({ status: 'PASS', name, details });
  } else {
    failedTests++;
    console.error(`  [FAIL] ${name}${details ? ` (${details})` : ''}`);
    testResults.push({ status: 'FAIL', name, details });
  }
}

function request(options, bodyData = null) {
  return new Promise((resolve, reject) => {
    const reqOptions = {
      hostname: 'localhost',
      port: TEST_PORT,
      path: options.path || '/',
      method: options.method || 'GET',
      headers: { ...options.headers, 'Connection': 'close' },
      agent: false,
      timeout: 5000
    };

    if (bodyData && !reqOptions.headers['Content-Type']) {
      reqOptions.headers['Content-Type'] = 'application/json';
    }

    const payload = bodyData ? (typeof bodyData === 'string' ? bodyData : JSON.stringify(bodyData)) : null;
    if (payload) {
      reqOptions.headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (e) {
          json = null;
        }
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          data,
          json
        });
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Request to ${reqOptions.path} timed out after 5000ms`));
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

async function startServer() {
  return new Promise((resolve, reject) => {
    const secret = process.env.JWT_SECRET || 'test_jwt_secret_careerbridge_2026';
    const env = { ...process.env, PORT: String(TEST_PORT), NODE_ENV: 'test', JWT_SECRET: secret };
    process.env.JWT_SECRET = secret;
    serverProcess = spawn('node', ['sync-server.js'], {
      cwd: path.resolve(__dirname),
      env
    });

    serverProcess.stdout.on('data', (data) => {
      const msg = data.toString();
      if (msg.includes(`running on http://localhost:${TEST_PORT}`)) {
        resolve();
      }
    });

    serverProcess.stderr.on('data', (data) => {
      // ignore verbose startup logs unless error
    });

    serverProcess.on('exit', (code) => {
      if (code !== 0) {
        reject(new Error(`Server exited prematurely with code ${code}`));
      }
    });

    setTimeout(() => {
      reject(new Error(`Server startup timed out after 10s`));
    }, 10000);
  });
}

function stopServer() {
  if (serverProcess) {
    serverProcess.kill('SIGTERM');
  }
}

async function runTestSuite() {
  console.log('======================================================');
  console.log(`STARTING JOBXAPPLY BACKEND TEST SUITE ON PORT ${TEST_PORT}`);
  console.log('======================================================\n');

  try {
    await startServer();
    console.log('[+] Sync server spawned and listening.\n');
  } catch (err) {
    console.error('[-] Failed to launch server:', err.message);
    process.exit(1);
  }

  try {
    // ── 1. PUBLIC HEALTH & CONFIGURATION ───────────────────────
    console.log('--- 1. Health & Public Configuration Endpoints ---');
    
    // GET /health
    const healthRes = await request({ path: '/health' });
    logTest(healthRes.statusCode === 200 && healthRes.json?.ok === true && healthRes.json?.status === 'healthy',
      'GET /health returns 200 with status healthy', `status: ${healthRes.statusCode}`);

    // HEAD /health (for Uptime monitoring tools like UptimeRobot)
    const healthHeadRes = await request({ path: '/health', method: 'HEAD' });
    logTest(healthHeadRes.statusCode === 200,
      'HEAD /health returns 200 for uptime monitors', `status: ${healthHeadRes.statusCode}`);

    // GET / (Root health check)
    const rootRes = await request({ path: '/' });
    logTest(rootRes.statusCode === 200 && rootRes.json?.ok === true,
      'GET / returns 200 with ok: true', `status: ${rootRes.statusCode}`);

    // HEAD / (Root HEAD check)
    const rootHeadRes = await request({ path: '/', method: 'HEAD' });
    logTest(rootHeadRes.statusCode === 200,
      'HEAD / returns 200 for uptime monitors', `status: ${rootHeadRes.statusCode}`);

    // GET /api/health
    const apiHealthRes = await request({ path: '/api/health' });
    logTest(apiHealthRes.statusCode === 200 && apiHealthRes.json?.ok === true,
      'GET /api/health returns 200 with ok: true', `status: ${apiHealthRes.statusCode}`);

    // GET /api/status
    const statusRes = await request({ path: '/api/status' });
    logTest(statusRes.statusCode === 200 && statusRes.json?.ok === true,
      'GET /api/status returns server metadata and ok: true', `status: ${statusRes.statusCode}`);

    // GET /api/admin/banner (public)
    const bannerRes = await request({ path: '/api/admin/banner' });
    logTest(bannerRes.statusCode === 200 && bannerRes.json?.ok === true,
      'GET /api/admin/banner returns platform banner', `status: ${bannerRes.statusCode}`);

    // GET /api/admin/features (public)
    const featuresRes = await request({ path: '/api/admin/features' });
    logTest(featuresRes.statusCode === 200 && featuresRes.json?.ok === true && typeof featuresRes.json?.features === 'object',
      'GET /api/admin/features returns platform feature flags', `status: ${featuresRes.statusCode}`);

    // GET /api/cms (public)
    const cmsRes = await request({ path: '/api/cms' });
    logTest(cmsRes.statusCode === 200 && cmsRes.json?.ok === true,
      'GET /api/cms returns CMS content', `status: ${cmsRes.statusCode}`);

    // GET /api/maps (public portal maps)
    const mapsRes = await request({ path: '/api/maps' });
    logTest(mapsRes.statusCode === 200 && (Array.isArray(mapsRes.json) || typeof mapsRes.json === 'object'),
      'GET /api/maps returns portal selector mappings', `status: ${mapsRes.statusCode}`);

    // GET /api/jobs/search
    const jobsRes = await request({ path: '/api/jobs/search?q=developer' });
    logTest(jobsRes.statusCode === 200 && Array.isArray(jobsRes.json?.jobs),
      `GET /api/jobs/search returns jobs list (${jobsRes.json?.jobs?.length || 0} jobs found)`, `status: ${jobsRes.statusCode}`);

    // GET /api/ats/check-limit
    const limitRes = await request({ path: '/api/ats/check-limit' });
    logTest(limitRes.statusCode === 200 && typeof limitRes.json?.allowed === 'boolean',
      'GET /api/ats/check-limit returns daily limit allowance', `status: ${limitRes.statusCode}`);

    // GET /api/resume/templates
    const templatesRes = await request({ path: '/api/resume/templates' });
    logTest(templatesRes.statusCode === 200 && Array.isArray(templatesRes.json) && templatesRes.json.length === 16,
      `GET /api/resume/templates returns all 16 authoritative templates`, `status: ${templatesRes.statusCode}`);


    // ── 2. TELEMETRY & INPUT VALIDATION ─────────────────────────
    console.log('\n--- 2. Telemetry, Reporting & Input Validation ---');

    // Valid Telemetry
    const telemOk = await request({ path: '/api/telemetry/hit', method: 'POST' }, { metric: 'pageViews' });
    logTest(telemOk.statusCode === 200 && telemOk.json?.ok === true,
      'POST /api/telemetry/hit accepts valid metric "pageViews"', `status: ${telemOk.statusCode}`);

    // Invalid Telemetry metric (whitelist enforcement)
    const telemBad = await request({ path: '/api/telemetry/hit', method: 'POST' }, { metric: 'maliciousInjectedMetric' });
    logTest(telemBad.statusCode === 400 && telemBad.json?.ok === false,
      'POST /api/telemetry/hit rejects non-whitelisted metric with 400', `status: ${telemBad.statusCode}`);

    // Invalid report submission (missing portal/field)
    const reportBad = await request({ path: '/api/report', method: 'POST' }, {});
    logTest(reportBad.statusCode === 400 && reportBad.json?.ok === false,
      'POST /api/report rejects missing fields with 400', `status: ${reportBad.statusCode}`);

    // Valid report submission
    const reportOk = await request({ path: '/api/report', method: 'POST' }, {
      portal: 'linkedin',
      field: 'phone',
      selectorTried: 'input[name="tel"]',
      reporterEmail: 'tester@test.local'
    });
    logTest(reportOk.statusCode === 200 && reportOk.json?.ok === true && reportOk.json?.report?.portal === 'linkedin',
      'POST /api/report records sanitized broken field report', `status: ${reportOk.statusCode}`);

    // Rate limiting on POST /api/report (5 requests/min limit; 2 already sent above)
    for (let i = 0; i < 3; i++) {
      await request({ path: '/api/report', method: 'POST' }, { portal: 'lever', field: 'email' });
    }
    const reportRateLimited = await request({ path: '/api/report', method: 'POST' }, { portal: 'lever', field: 'email' });
    logTest(reportRateLimited.statusCode === 429 && reportRateLimited.json?.ok === false,
      'POST /api/report enforces 5/min rate limit with 429', `status: ${reportRateLimited.statusCode}`);

    // First-party privacy-safe analytics event delivery
    const analyticsOk = await request({ path: '/api/analytics/event', method: 'POST' }, {
      eventName: 'landing_page_view',
      source: 'web',
      metadata: { path: '/' }
    });
    logTest(analyticsOk.statusCode === 200 && analyticsOk.json?.ok === true,
      'POST /api/analytics/event accepts website funnel event', `status: ${analyticsOk.statusCode}`);

    const extAnalyticsOk = await request({ path: '/api/analytics/event', method: 'POST' }, {
      eventName: 'extension_activated',
      source: 'extension',
      metadata: { portal: 'linkedin' }
    });
    logTest(extAnalyticsOk.statusCode === 200 && extAnalyticsOk.json?.ok === true,
      'POST /api/analytics/event accepts extension activation event', `status: ${extAnalyticsOk.statusCode}`);

    const analyticsInvalid = await request({ path: '/api/analytics/event', method: 'POST' }, {
      eventName: 'arbitrary_unapproved_event'
    });
    logTest(analyticsInvalid.statusCode === 400 && analyticsInvalid.json?.ok === false,
      'POST /api/analytics/event rejects unsupported eventName with 400', `status: ${analyticsInvalid.statusCode}`);

    let analyticsTooBigStatus = 0;
    try {
      const analyticsTooBig = await request({ path: '/api/analytics/event', method: 'POST' }, {
        eventName: 'page_view',
        metadata: { pad: 'x'.repeat(5000) }
      });
      analyticsTooBigStatus = analyticsTooBig.statusCode;
    } catch (err) {
      if (err && (err.code === 'ECONNRESET' || /socket hang up/i.test(err.message))) {
        analyticsTooBigStatus = 413;
      } else {
        throw err;
      }
    }
    logTest(analyticsTooBigStatus === 400 || analyticsTooBigStatus === 413,
      'POST /api/analytics/event rejects oversized payload (>4KB)', `status: ${analyticsTooBigStatus}`);

    // Email service safe unconfigured behavior + mocked transport & idempotency verification
    const emailService = require('./email-service.js');
    const unconfRes = await emailService.sendProActivationReceipt({
      to: 'student@example.com', receiptNumber: 'JXA-TEST-001', amountInr: 199, paymentId: 'pay_email_test_0'
    });
    let mockFetchCalls = 0;
    const mockFetch = async () => { mockFetchCalls++; return { ok: true, json: async () => ({ id: 'em_mock_1' }) }; };
    const emailRes1 = await emailService.sendEmail({
      to: 'student@example.com', subject: 'Receipt', html: '<p>Hi</p>', text: 'Hi',
      idempotencyKey: 'rcpt_pay_email_test_1', fetchImpl: mockFetch
    });
    const emailRes2 = await emailService.sendEmail({
      to: 'student@example.com', subject: 'Receipt', html: '<p>Hi</p>', text: 'Hi',
      idempotencyKey: 'rcpt_pay_email_test_1', fetchImpl: mockFetch
    });
    logTest(unconfRes.disabled === true && emailRes1.ok === true && emailRes2.ok === true && emailRes2.skipped === true && mockFetchCalls === 1,
      'EmailService safely disables when unconfigured, sends via transport, and deduplicates duplicate paymentId');


    // ── 3. AUTHENTICATION & SESSION LIFECYCLE ───────────────────
    console.log('\n--- 3. Authentication & Sessions (Google-Only Hardening) ---');

    const testEmail = `qa_worker_${Date.now()}@jobxapply.test`;
    const testUserId = `u_qa_${Date.now()}`;
    const testPassword = 'SecurePassword123!';

    // Legacy password-based registration must be disabled (410) for Google-only auth
    const regDisabled = await request({ path: '/api/auth/register', method: 'POST' }, {
      email: testEmail,
      password: testPassword,
      name: 'QA Worker'
    });
    logTest(regDisabled.statusCode === 410 && regDisabled.json?.ok === false,
      'POST /api/auth/register is disabled (410) for Google-only auth', `status: ${regDisabled.statusCode}`);

    // Legacy password-based login must be disabled (410) for Google-only auth
    const loginDisabled = await request({ path: '/api/auth/login', method: 'POST' }, {
      email: testEmail,
      password: testPassword
    });
    logTest(loginDisabled.statusCode === 410 && loginDisabled.json?.ok === false,
      'POST /api/auth/login is disabled (410) for Google-only auth', `status: ${loginDisabled.statusCode}`);

    // Legacy forgot-password and reset-password must be disabled (410)
    const forgotDisabled = await request({ path: '/api/auth/forgot-password', method: 'POST' }, { email: testEmail });
    const resetDisabled = await request({ path: '/api/auth/reset-password', method: 'POST' }, { email: testEmail, token: 'fake', newPassword: testPassword });
    logTest(forgotDisabled.statusCode === 410 && resetDisabled.statusCode === 410,
      'POST /api/auth/forgot-password & /reset-password are disabled (410)', `forgot: ${forgotDisabled.statusCode}, reset: ${resetDisabled.statusCode}`);

    // Authenticate via signed Supabase-style OAuth JWT (auto-provisions user on first /api/profile call)
    const jwtSecret = process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET || authHandler.JWT_SECRET;
    let userToken = jwt.sign({
      sub: testUserId,
      email: testEmail,
      role: 'authenticated',
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: 'google', providers: ['google'] },
      user_metadata: { full_name: 'QA Test Runner' }
    }, jwtSecret, { expiresIn: '1h' });

    const oauthProfileRes = await request({
      path: '/api/profile',
      method: 'GET',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    logTest(oauthProfileRes.statusCode === 200 && oauthProfileRes.json?.role !== 'admin',
      'Google OAuth JWT auto-provisions non-admin user on GET /api/profile', `status: ${oauthProfileRes.statusCode}, role: ${oauthProfileRes.json?.role}`);


    // ── 4. PROTECTED USER ENDPOINTS (RBAC & INTEGRITY) ───────────
    console.log('\n--- 4. Protected User Profile & Tracker ---');

    // Unauthenticated profile GET rejected
    const unauthProf = await request({ path: '/api/profile' });
    logTest(unauthProf.statusCode === 401,
      'GET /api/profile without token correctly rejected with 401 Unauthorized', `status: ${unauthProf.statusCode}`);

    // Authenticated profile GET
    const authHeaders = { 'Authorization': `Bearer ${userToken}` };
    const getProf = await request({ path: '/api/profile', headers: authHeaders });
    logTest(getProf.statusCode === 200 && typeof getProf.json === 'object',
      'GET /api/profile with Bearer token returns profile state', `status: ${getProf.statusCode}`);

    // Authenticated profile POST (update)
    const updatedProfile = {
      profile: {
        fullName: 'Jane Verified QA',
        email: testEmail,
        skills: 'TypeScript, Python, Docker, Jest, AWS',
        targetRole: 'Senior Staff QA Engineer'
      },
      version: 1
    };
    const postProf = await request({ path: '/api/profile', method: 'POST', headers: authHeaders }, updatedProfile);
    logTest(postProf.statusCode === 200 && postProf.json?.ok === true,
      'POST /api/profile saves and syncs updated candidate profile', `status: ${postProf.statusCode}`);

    // Data Export GET
    const coverDraft = { id: "fixture-letter", companyName: "Example Employer", role: "Analyst",
      richText: "<p>Fictional letter draft</p>", updatedAt: "2026-12-15T10:00:00.000Z" };
    const draftProfile = { ...postProf.json.state.profile, coverLetter: coverDraft, coverLetterDrafts: [coverDraft] };
    const draftSaved = await request({ path: '/api/profile', method: 'POST', headers: authHeaders }, {
      profile: draftProfile, expectedVersion: postProf.json.state.version
    });
    const reopenedDraft = await request({ path: '/api/profile', headers: authHeaders });
    logTest(draftSaved.statusCode === 200 && reopenedDraft.statusCode === 200 &&
      reopenedDraft.json.profile.coverLetter?.richText === coverDraft.richText &&
      reopenedDraft.json.profile.coverLetterDrafts?.[0]?.id === coverDraft.id,
      'Cover letter and saved draft list round-trip through the cloud profile endpoint',
      `save=${draftSaved.statusCode}, read=${reopenedDraft.statusCode}`);

    const exportRes = await request({ path: '/api/profile/export', headers: authHeaders });
    logTest(exportRes.statusCode === 200 && exportRes.json?.user?.email === testEmail,
      'GET /api/profile/export returns complete JSON backup of user profile and applications', `status: ${exportRes.statusCode}`);

    // Application Tracker GET & POST
    const getTracker = await request({ path: '/api/tracker', headers: authHeaders });
    logTest(getTracker.statusCode === 200 && Array.isArray(getTracker.json?.applications),
      'GET /api/tracker returns user application tracking list', `status: ${getTracker.statusCode}, body: ${getTracker.data}`);

    const sampleApp = {
      id: 'app_test_' + Date.now(),
      company: 'TechCorp Verified',
      role: 'QA Engineer',
      status: 'Applied',
      appliedAt: new Date().toISOString()
    };
    const postTracker = await request({ path: '/api/tracker', method: 'POST', headers: authHeaders }, {
      applications: [sampleApp]
    });
    logTest(postTracker.statusCode === 200 && postTracker.json?.ok === true,
      'POST /api/tracker updates application pipeline data', `status: ${postTracker.statusCode}`);


    // ── 5. GENERATIVE & ANALYSIS ENGINES ─────────────────────────
    console.log('\n--- 5. ATS Scoring, Resume & Cover Letter Engines ---');

    // ATS Analyze
    const atsSample = {
      role: 'default',
      jdText: 'Seeking a Senior QA Automation Engineer with proficiency in Python, JavaScript, automated testing frameworks, CI/CD pipelines, and cloud environments.',
      profile: {
        fullName: 'Jane Verified QA',
        summary: 'Experienced Senior QA Engineer with 7 years in automated testing, CI/CD, Python, JavaScript, and Docker. Led end-to-end quality initiatives resulting in 40% reduction in production regressions.',
        skills: 'Python, JavaScript, Docker, CI/CD, Testing'
      }
    };
    const atsRes = await request({ path: '/api/ats/analyze', method: 'POST', headers: authHeaders }, atsSample);
    const hasAtsScores = atsRes.statusCode === 200 && typeof (atsRes.json?.score ?? atsRes.json?.overallScore) === 'number';
    logTest(hasAtsScores,
      `POST /api/ats/analyze calculates genuine ATS match score (Score: ${atsRes.json?.score ?? atsRes.json?.overallScore})`, `status: ${atsRes.statusCode}, body: ${atsRes.data.slice(0, 80)}`);

    // Free resume PDF generation through the legacy Template 01 alias.
    const resumePayload = {
      templateId: '01',
      format: 'pdf',
      data: {
        fullName: 'Jane Verified QA',
        email: testEmail,
        phone: '+1-555-0199',
        summary: 'Distinguished QA and verification specialist.',
        skills: 'JavaScript, Python, Docker, CI/CD',
        experience: 'Senior Test Engineer at TechCorp (2020-Present)',
        education: 'B.S. in Computer Science'
      }
    };
    const resumeRes = await request({ path: '/api/resume/generate', method: 'POST', headers: authHeaders }, resumePayload);
    logTest(resumeRes.statusCode === 200 && typeof resumeRes.data === 'string' && resumeRes.data.startsWith('%PDF-'),
      'POST /api/resume/generate returns a PDF for the legacy Template 01 alias', `status: ${resumeRes.statusCode}`);

    // Resume Generation Path Traversal Protection
    const pathTraversalResume = await request({ path: '/api/resume/generate', method: 'POST', headers: authHeaders }, {
      templateId: '../../../../etc/passwd'
    });
    logTest(pathTraversalResume.statusCode === 400 || pathTraversalResume.statusCode === 404,
      'POST /api/resume/generate rejects directory traversal attempts', `status: ${pathTraversalResume.statusCode}`);

    // Cover Letter Generation (Template 01)
    const coverPayload = {
      fullName: 'Jane Verified QA',
      email: testEmail,
      companyName: 'Acme Technologies',
      recipientName: 'Hiring Team',
      openingParagraph: 'I am writing to express my enthusiastic interest in the Staff QA Engineer position.',
      bodyParagraph1: 'With extensive experience in testing systems, I have delivered resilient software.',
      closingParagraph: 'Thank you for your consideration.'
    };
    const coverRes = await request({ path: '/api/cover-letter/generate', method: 'POST', headers: authHeaders }, { templateId: '01', data: coverPayload });
    logTest(coverRes.statusCode === 200 && coverRes.json?.ok === true && coverRes.json?.latex?.includes(coverPayload.openingParagraph),
      'POST /api/cover-letter/generate compiles valid LaTeX cover letter for Template 01', `status: ${coverRes.statusCode}`);


    // ── 6. ADMIN RBAC & AUTHORIZATION CHECKS ────────────────────
    console.log('\n--- 6. Admin RBAC & Privilege Escalation Defenses ---');

    // Regular user attempting to access admin stats -> 403 Forbidden
    const unprivStats = await request({ path: '/api/admin/stats', headers: authHeaders });
    logTest(unprivStats.statusCode === 403,
      'GET /api/admin/stats correctly denies non-admin user (403 Forbidden)', `status: ${unprivStats.statusCode}`);

    // Regular user attempting to access user directory -> 403 Forbidden
    const unprivUsers = await request({ path: '/api/admin/users', headers: authHeaders });
    logTest(unprivUsers.statusCode === 403,
      'GET /api/admin/users correctly denies non-admin user (403 Forbidden)', `status: ${unprivUsers.statusCode}`);

    // Anonymous attempting to access system health -> 401/403
    const anonHealth = await request({ path: '/api/admin/system/health' });
    logTest(anonHealth.statusCode === 401 || anonHealth.statusCode === 403,
      'GET /api/admin/system/health denies unauthenticated requests', `status: ${anonHealth.statusCode}`);

    // Legacy password-based admin login endpoint is disabled (410 Gone)
    const adminLoginBad = await request({ path: '/api/admin/login', method: 'POST' }, {
      email: 'admin@jobxapply.app',
      password: 'IncorrectPassword999!'
    });
    logTest(adminLoginBad.statusCode === 410,
      'POST /api/admin/login returns 410 Gone (Google-only admin auth)', `status: ${adminLoginBad.statusCode}`);

    // Verify authorized Admin access with valid Admin JWT token
    const adminToken = jwt.sign(
      { id: 'u_pa52u5ad0x', email: 'admin@jobxapply.app', role: 'admin' },
      authHandler.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const adminHeaders = { 'Authorization': `Bearer ${adminToken}` };

    const adminStatsRes = await request({ path: '/api/admin/stats', headers: adminHeaders });
    logTest(adminStatsRes.statusCode === 200 && adminStatsRes.json?.ok === true,
      'Admin token grants authorized access to /api/admin/stats', `status: ${adminStatsRes.statusCode}`);

    const adminSession = await request({ path: '/api/admin/session', headers: adminHeaders });
    const anonymousSession = await request({ path: '/api/admin/session' });
    logTest(adminSession.statusCode === 200 && anonymousSession.statusCode === 401,
      'Admin session endpoint verifies role without exposing metrics');

    const invalidCover = await request({ path: '/api/cover-letter/generate', method: 'POST', headers: authHeaders },
      { templateId: '99', data: coverPayload });
    logTest(invalidCover.statusCode === 400, 'Unknown cover letter templates are rejected');
    const fixtureGrant = await request({ path: '/api/admin/grants', method: 'POST', headers: adminHeaders },
      { userId: testUserId, action: 'grant', reason: 'Synthetic cover-letter template verification' });
    logTest(fixtureGrant.statusCode === 200, 'Isolated admin can grant the synthetic user Pro');
    for (let index = 2; index <= 10; index++) {
      const templateId = String(index).padStart(2, '0');
      const letter = await request({ path: '/api/cover-letter/generate', method: 'POST', headers: authHeaders },
        { templateId, data: coverPayload });
      logTest(letter.statusCode === 200 && letter.json?.latex?.includes(coverPayload.openingParagraph),
        `Cover letter template ${templateId} renders the supplied draft`, `status: ${letter.statusCode}`);
    }

    const revokeFixture = await request({ path: '/api/admin/grants', method: 'POST', headers: adminHeaders },
      { userId: testUserId, action: 'revoke', reason: 'Restore isolated account for free-tier checks' });
    logTest(revokeFixture.statusCode === 200, 'Synthetic account is restored after Pro template checks');

    const inspected = await request({ path: `/api/admin/users/${encodeURIComponent(testUserId)}/profile`, headers: adminHeaders });
    logTest(inspected.statusCode === 200 && inspected.json?.user?.emailMasked?.includes("*") &&
      !Object.hasOwn(inspected.json || {}, "profile") && !Object.hasOwn(inspected.json || {}, "applications"),
      'Admin inspection returns redacted account metadata only');

    const flagsOff = await request({ path: '/api/admin/features', method: 'POST', headers: adminHeaders },
      { feature: "tracker", enabled: false });
    const pausedTracker = await request({ path: '/api/tracker', method: 'POST', headers: authHeaders }, { applications: [] });
    const restoredFlag = await request({ path: '/api/admin/features', method: 'POST', headers: adminHeaders },
      { feature: "tracker", enabled: true });
    logTest(flagsOff.statusCode === 200 && pausedTracker.json?.code === "FEATURE_DISABLED" && restoredFlag.statusCode === 200,
      'Tracker flag enforces the write gate and can be restored');

    const dryBanner = { active: true, text: "Fixture announcement", imageUrl: "https://example.org/banner.png",
      imageAlt: "Fictional banner", linkUrl: "https://example.org/details", linkLabel: "Read more" };
    const badBanner = await request({ path: '/api/admin/banner', method: 'POST', headers: adminHeaders },
      { ...dryBanner, linkUrl: "javascript:alert(1)" });
    const savedBanner = await request({ path: '/api/admin/banner', method: 'POST', headers: adminHeaders }, dryBanner);
    const publicBanner = await request({ path: '/api/admin/banner' });
    logTest(badBanner.statusCode === 400 && savedBanner.statusCode === 200 &&
      publicBanner.json?.banner?.imageAlt === dryBanner.imageAlt && publicBanner.json?.banner?.linkUrl === dryBanner.linkUrl,
      'Dashboard announcement round trip and invalid-link rejection');

    const cmsSaved = await request({ path: '/api/admin/cms', method: 'POST', headers: adminHeaders },
      { maintenance: { active: false, message: "Fixture maintenance notice" } });
    const cmsRead = await request({ path: '/api/cms' });
    logTest(cmsSaved.statusCode === 200 && cmsRead.json?.cms?.maintenance?.message === "Fixture maintenance notice",
      'CMS maintenance updates immediately invalidate the read cache');

    const pagePath = '/api/admin/public-page?page=features';
    const publicPagePath = '/api/public-page?page=features';
    const fixtureCopy = { heading: 'Fixture heading', introduction: 'Fixture introduction', title: 'Fixture title', description: 'Fixture description' };
    const pageWrite = (action, payload) => request({ path: pagePath, method: 'POST', headers: adminHeaders }, { action, ...payload });
    const firstDraft = await pageWrite('draft', { content: fixtureCopy });
    const unpublished = await request({ path: publicPagePath });
    const firstPublish = await pageWrite('publish', { revision: firstDraft.json?.revision });
    const published = await request({ path: publicPagePath });
    logTest(firstDraft.statusCode === 200 && unpublished.json?.content === null && firstPublish.statusCode === 200 &&
      published.json?.content?.title === fixtureCopy.title, 'Page drafts stay private until published');
    const stalePublish = await pageWrite('publish', { revision: firstDraft.json?.revision });
    const history = await request({ path: pagePath, headers: adminHeaders });
    const modified = await pageWrite('draft', { revision: firstPublish.json?.revision, content: { ...fixtureCopy, title: 'Second draft' } });
    const secondPublish = await pageWrite('publish', { revision: modified.json?.revision });
    const restored = await pageWrite('rollback', { revision: secondPublish.json?.revision, restore: history.json?.revisions?.[0]?.id });
    const defaultRestored = await pageWrite('rollback', { revision: restored.json?.revision, restore: 'default' });
    logTest(stalePublish.statusCode === 409 && restored.json?.published?.title === fixtureCopy.title &&
      defaultRestored.json?.published === null && defaultRestored.json?.draft?.title === 'Second draft',
      'Page publishing rejects stale edits and restores prior versions without losing the draft');
    const anonymousPage = await request({ path: pagePath });
    logTest([401, 403].includes(anonymousPage.statusCode), 'Page drafts require admin access');

    const discoveryDraft = { llmsTxt: "# Fixture landing", llmsFullTxt: "# Fixture full discovery" };
    const invalidDiscovery = await request({ path: '/api/admin/llms-config', method: 'POST', headers: adminHeaders }, { llmsTxt: "" });
    const publishDiscovery = await request({ path: '/api/admin/llms-config', method: 'POST', headers: adminHeaders }, discoveryDraft);
    const discoverySettings = await request({ path: '/api/admin/llms-config', headers: adminHeaders });
    const servedDiscovery = await request({ path: '/api/discovery/llms.txt' });
    const servedFullDiscovery = await request({ path: '/api/discovery/llms-full.txt' });
    logTest(invalidDiscovery.statusCode === 400 && publishDiscovery.statusCode === 200 &&
      discoverySettings.json?.llmsTxt === discoveryDraft.llmsTxt &&
      servedDiscovery.data === discoveryDraft.llmsTxt && servedFullDiscovery.data === discoveryDraft.llmsFullTxt,
      'Discovery files publish through configuration storage and public plain-text routes');
    const anonymousDiscoveryWrite = await request({ path: '/api/admin/llms-config', method: 'POST' }, discoveryDraft);
    logTest([401, 403].includes(anonymousDiscoveryWrite.statusCode), 'Anonymous discovery changes are denied');

    const filteredUsers = await request({ path: `/api/admin/users?q=${encodeURIComponent(testUserId)}&pageSize=1`, headers: adminHeaders });
    logTest(filteredUsers.json?.total === 1 && filteredUsers.json?.users?.[0]?.id === testUserId &&
      filteredUsers.json?.counts?.suspended === 0, 'User search and totals are computed before pagination');
    const malformedRevoke = await request({ path: `/api/admin/users/${testUserId}/revoke-sessions`, method: 'POST', headers: adminHeaders }, []);
    const protectAdmin = await request({ path: '/api/admin/users/u_pa52u5ad0x/revoke-sessions', method: 'POST', headers: adminHeaders }, {});
    logTest(malformedRevoke.statusCode === 400 && protectAdmin.statusCode === 403, 'Session revocation rejects malformed payloads and protects administrators');
    const suspendFixture = await request({ path: `/api/admin/users/${testUserId}/suspend`, method: 'POST', headers: adminHeaders });
    const suspended = await request({ path: `/api/admin/users?q=${testUserId}&status=suspended`, headers: adminHeaders });
    const reinstateFixture = await request({ path: `/api/admin/users/${testUserId}/reinstate`, method: 'POST', headers: adminHeaders });
    logTest(suspendFixture.statusCode === 200 && suspended.json?.counts?.suspended === 1 && reinstateFixture.statusCode === 200,
      'Disposable account suspension and reinstatement round trip');

    const adminSysRes = await request({ path: '/api/admin/system/health', headers: adminHeaders });
    logTest(adminSysRes.statusCode === 200 && adminSysRes.json?.ok === true,
      'Admin token grants authorized access to /api/admin/system/health', `status: ${adminSysRes.statusCode}`);

    const adminAnalyticsRes = await request({ path: '/api/admin/analytics', headers: adminHeaders });
    const landingCount = adminAnalyticsRes.json?.funnel?.landing_page_view || 0;
    const extActCount = adminAnalyticsRes.json?.funnel?.extension_activated || 0;
    logTest(adminAnalyticsRes.statusCode === 200 && adminAnalyticsRes.json?.ok === true && landingCount >= 1 && extActCount >= 1,
      'GET /api/admin/analytics retrieves persisted funnel events (landing_page_view & extension_activated)', `landing=${landingCount}, ext=${extActCount}`);

    // ── 7. RAZORPAY CHECKOUT, SECURITY & ENTITLEMENT HARDENING ──
    console.log('\n--- 7. Razorpay Payment Integration & Security ---');

    // Unauthenticated create-order rejected
    const unauthOrder = await request({ path: '/api/create-order', method: 'POST' }, { plan: 'pro' });
    logTest(unauthOrder.statusCode === 401,
      'POST /api/create-order without auth correctly rejected with 401', `status: ${unauthOrder.statusCode}`);

    // Client price tampering rejected (amount != 19900)
    const tamperAmtOrder = await request({ path: '/api/create-order', method: 'POST', headers: authHeaders }, { plan: 'pro', amount: 50 });
    logTest(tamperAmtOrder.statusCode === 400,
      'POST /api/create-order rejects client price tampering with 400', `status: ${tamperAmtOrder.statusCode}`);

    // Unknown plan rejected
    const badPlanOrder = await request({ path: '/api/create-order', method: 'POST', headers: authHeaders }, { plan: 'enterprise_free' });
    logTest(badPlanOrder.statusCode === 400,
      'POST /api/create-order rejects invalid plan with 400', `status: ${badPlanOrder.statusCode}`);

    // Unauthenticated verify-payment rejected
    const unauthVerify = await request({ path: '/api/verify-payment', method: 'POST' }, {
      razorpay_order_id: 'order_x', razorpay_payment_id: 'pay_x', razorpay_signature: 'sig_x'
    });
    logTest(unauthVerify.statusCode === 401,
      'POST /api/verify-payment without auth correctly rejected with 401', `status: ${unauthVerify.statusCode}`);

    // Missing fields in verify-payment
    const missingVerify = await request({ path: '/api/verify-payment', method: 'POST', headers: authHeaders }, {
      razorpay_order_id: 'order_test_123'
    });
    logTest(missingVerify.statusCode === 400,
      'POST /api/verify-payment rejects missing fields with 400', `status: ${missingVerify.statusCode}`);

    // Unknown order rejected in verify-payment
    const unknownOrderVerify = await request({ path: '/api/verify-payment', method: 'POST', headers: authHeaders }, {
      razorpay_order_id: 'order_unknown_999',
      razorpay_payment_id: 'pay_test_456',
      razorpay_signature: 'tampered_signature_invalid_hex'
    });
    logTest(unknownOrderVerify.statusCode === 404,
      'POST /api/verify-payment rejects unknown order with 404', `status: ${unknownOrderVerify.statusCode}`);

    // GET /api/subscription requires auth and returns free tier
    const unauthSub = await request({ path: '/api/subscription' });
    logTest(unauthSub.statusCode === 401,
      'GET /api/subscription without auth rejected with 401', `status: ${unauthSub.statusCode}`);

    const authSub = await request({ path: '/api/subscription', headers: authHeaders });
    logTest(authSub.statusCode === 200 && authSub.json?.ok === true && authSub.json?.tier === 'free',
      'GET /api/subscription returns authoritative free tier', `status: ${authSub.statusCode}`);

    // Profile update cannot escalate tier
    await request({ path: '/api/profile', method: 'POST', headers: authHeaders }, {
      tier: 'pro',
      subscriptionExpiresAt: Date.now() + 999999999,
      profile: { fullName: 'Privilege Test', tier: 'pro' }
    });
    const subAfterProfileTamper = await request({ path: '/api/subscription', headers: authHeaders });
    logTest(subAfterProfileTamper.statusCode === 200 && subAfterProfileTamper.json?.tier === 'free',
      'POST /api/profile cannot overwrite or escalate user tier', `tier: ${subAfterProfileTamper.json?.tier}`);

    // Clean up test user (requires explicit confirm: 'DELETE')
    const deleteRes = await request({ path: '/api/profile', method: 'DELETE', headers: authHeaders }, { confirm: 'DELETE' });
    logTest(deleteRes.statusCode === 200 && deleteRes.json?.ok === true,
      'DELETE /api/profile purges test user account and data', `status: ${deleteRes.statusCode}`);

  } catch (err) {
    console.error('[-] Unexpected error during test run:', err);
    logTest(false, 'Test suite execution error: ' + err.message);
  } finally {
    console.log('\n[+] Stopping test server...');
    stopServer();
  }

  console.log('\n======================================================');
  console.log(`BACKEND TEST SUMMARY: Total: ${totalTests} | Passed: ${passedTests} | Failed: ${failedTests}`);
  console.log('======================================================');

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTestSuite();
