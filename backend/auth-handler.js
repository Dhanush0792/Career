const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const db = require("./db");
const crypto = require("crypto");

require("dotenv").config();
const _jwtSecretFromEnv = process.env.JWT_SECRET;
if (!_jwtSecretFromEnv) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("FATAL: JWT_SECRET environment variable must be set in production.");
  }
  console.warn(
    "[AUTH] WARNING: JWT_SECRET environment variable is not set. " +
    "A random secret has been generated for this session. " +
    "All existing user sessions will be INVALIDATED on every server restart. " +
    "Set JWT_SECRET in your .env file or environment for persistent sessions."
  );
}
const JWT_SECRET = _jwtSecretFromEnv || require("crypto").randomBytes(64).toString("hex");

// ── Validators ─────────────────────────────────────────────────────────────
const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

function validateEmail(email) {
  return typeof email === "string" && EMAIL_REGEX.test(email.trim()) && email.length <= 255;
}

function validatePassword(password) {
  if (typeof password !== "string") return { ok: false, reason: "Password must be a string" };
  if (password.length < 8) return { ok: false, reason: "Password must be at least 8 characters" };
  if (password.length > 128) return { ok: false, reason: "Password must be at most 128 characters" };
  if (!/[A-Z]/.test(password)) return { ok: false, reason: "Password must contain at least one uppercase letter" };
  if (!/[0-9]/.test(password)) return { ok: false, reason: "Password must contain at least one digit" };
  if (!/[^A-Za-z0-9]/.test(password)) return { ok: false, reason: "Password must contain at least one special character (!@#$%^&* etc.)" };
  return { ok: true };
}

function sendJson(res, code, payload) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
  res.statusCode = code;
  res.end(JSON.stringify(payload));
}

// Register user
async function registerUser(req, res, bodyData) {
  try {
    const { email, password, name } = bodyData;
    
    if (!validateEmail(email)) {
      return sendJson(res, 400, { ok: false, error: "Invalid email format" });
    }
    
    const pwVal = validatePassword(password);
    if (!pwVal.ok) {
      return sendJson(res, 400, { ok: false, error: pwVal.reason });
    }
    
    // Check if user already exists
    const existing = await db.getUserByEmail(email);
    if (existing) {
      return sendJson(res, 400, { ok: false, error: "User with this email already exists" });
    }
    
    // Hash password and create user
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await db.createUser({ email, name: name || "", passwordHash });
    
    // Generate JWT token
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
    
    // Set secure HttpOnly session cookie
    res.setHeader("Set-Cookie", `token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800`);

    sendJson(res, 201, {
      ok: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    });
  } catch (err) {
    console.error("Register error:", err);
    sendJson(res, 500, { ok: false, error: "Registration failed: " + err.message });
  }
}

// Login user
async function loginUser(req, res, bodyData, helpers = {}) {
  try {
    const { email, password } = bodyData;
    
    if (!email || !password) {
      return sendJson(res, 400, { ok: false, error: "Email and password are required" });
    }

    if (helpers.isAccountLocked && helpers.isAccountLocked(email)) {
      return sendJson(res, 429, { ok: false, error: "Account temporarily locked due to excessive failed attempts. Please try again in 15 minutes." });
    }
    
    const user = await db.getUserByEmail(email);
    if (!user || !user.passwordHash) {
      if (helpers.recordLoginFailure) helpers.recordLoginFailure(email);
      return sendJson(res, 401, { ok: false, error: "Invalid email or password" });
    }
    if (user.status === "suspended") {
      return sendJson(res, 403, { ok: false, error: "Account is suspended. Please contact support." });
    }
    
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      if (helpers.recordLoginFailure) helpers.recordLoginFailure(email);
      return sendJson(res, 401, { ok: false, error: "Invalid email or password" });
    }

    if (helpers.clearLoginFailures) helpers.clearLoginFailures(email);
    
    // Generate JWT token
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
    
    // Set secure HttpOnly session cookie
    const isSecureCookie = process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https";
    res.setHeader("Set-Cookie", `token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict${isSecureCookie ? "; Secure" : ""}; Max-Age=604800`);

    sendJson(res, 200, {
      ok: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    });
  } catch (err) {
    console.error("Login error:", err);
    sendJson(res, 500, { ok: false, error: "Login failed: " + err.message });
  }
}

// Dedicated Admin Login Handler
async function loginAdmin(req, res, bodyData, helpers = {}) {
  try {
    const { email, password } = bodyData;
    
    if (!email || !password) {
      return sendJson(res, 400, { ok: false, error: "Email and master password are required." });
    }

    if (helpers.isAccountLocked && helpers.isAccountLocked(email)) {
      return sendJson(res, 429, { ok: false, error: "Account temporarily locked due to excessive failed attempts. Please try again in 15 minutes." });
    }
    
    const user = await db.getUserByEmail(email);
    if (!user || !user.passwordHash) {
      if (helpers.recordLoginFailure) helpers.recordLoginFailure(email);
      return sendJson(res, 401, { ok: false, error: "Invalid credentials or administrative privileges required." });
    }
    if (user.status === "suspended") {
      return sendJson(res, 403, { ok: false, error: "Account is suspended." });
    }
    
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      if (helpers.recordLoginFailure) helpers.recordLoginFailure(email);
      return sendJson(res, 401, { ok: false, error: "Invalid credentials or administrative privileges required." });
    }

    if (user.role !== "admin") {
      return sendJson(res, 403, { ok: false, error: "Access Denied: Administrative role required." });
    }
    
    if (helpers.clearLoginFailures) helpers.clearLoginFailures(email);
    if (helpers.logAdminActivity) helpers.logAdminActivity(`Admin authenticated: ${user.email}`);

    // Generate dedicated JWT token
    const token = jwt.sign(
      { id: user.id, email: user.email, role: "admin" },
      JWT_SECRET,
      { expiresIn: "12h" }
    );

    // Set secure HttpOnly session cookie
    const isSecureCookie = process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https";
    res.setHeader("Set-Cookie", `token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict${isSecureCookie ? "; Secure" : ""}; Max-Age=43200`);
    
    sendJson(res, 200, {
      ok: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: "admin"
      }
    });
  } catch (err) {
    console.error("Admin login error:", err);
    sendJson(res, 500, { ok: false, error: "Admin authentication service error." });
  }
}

// Update user account details
async function updateUserAccount(req, res, bodyData, activeUser) {
  try {
    const { name } = bodyData;
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, error: "Authentication required" });
    }

    const user = await db.getUserById(activeUser.id);
    if (!user) {
      return sendJson(res, 404, { ok: false, error: "User not found" });
    }

    let updatedName = user.name;
    if (name && name.trim() !== user.name) {
      if (name.trim().length < 2 || name.trim().length > 100) {
        return sendJson(res, 400, { ok: false, error: "Name must be between 2 and 100 characters" });
      }
      updatedName = name.trim();
    }

    await db.updateUserCredentials(activeUser.id, {
      email: user.email,
      name: updatedName,
      passwordHash: user.passwordHash
    });

    sendJson(res, 200, {
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        name: updatedName,
        role: user.role
      }
    });
  } catch (err) {
    console.error("Update account error:", err);
    sendJson(res, 500, { ok: false, error: "Account update failed" });
  }
}

// Forgot password token generation
async function forgotPassword(req, res, bodyData) {
  return sendJson(res, 400, { ok: false, error: "Password recovery is deprecated. Please sign in using Google Sign-In." });
}

// Reset password execution
async function resetPassword(req, res, bodyData) {
  return sendJson(res, 400, { ok: false, error: "Password reset is deprecated. Please sign in using Google Sign-In." });
}

// Bounded in-memory L1 + durable PG token revocation cache (SEC-12 / F-17 / INFRA-01)
const MAX_REVOKED_TOKENS = 10000;
const revokedTokens = new Map(); // sha256(token) -> expiresAtMs

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function pruneRevokedTokens() {
  const now = Date.now();
  for (const [tokHash, exp] of revokedTokens.entries()) {
    if (exp && now > exp) revokedTokens.delete(tokHash);
  }
  while (revokedTokens.size >= MAX_REVOKED_TOKENS) {
    const oldest = revokedTokens.keys().next().value;
    if (oldest === undefined) break;
    revokedTokens.delete(oldest);
  }
}

function revokeToken(token) {
  if (token && typeof token === "string") {
    const clean = token.trim();
    if (!clean) return false;
    let expMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
    try {
      const decoded = jwt.decode(clean);
      if (decoded && typeof decoded.exp === "number") {
        expMs = decoded.exp * 1000;
      }
    } catch (e) {}
    const h = hashToken(clean);
    pruneRevokedTokens();
    revokedTokens.set(h, expMs);
    if (typeof db.recordRevokedToken === "function") {
      db.recordRevokedToken(h, expMs).catch(() => {});
    }
    return true;
  }
  return false;
}

function isTokenRevoked(token) {
  if (!token || typeof token !== "string") return false;
  const clean = token.trim();
  if (!clean) return false;
  const h = hashToken(clean);
  if (!revokedTokens.has(h)) return false;
  const expMs = revokedTokens.get(h);
  if (expMs && Date.now() > expMs) {
    revokedTokens.delete(h);
    return false;
  }
  return true;
}

async function isTokenRevokedAsync(token) {
  if (isTokenRevoked(token)) return true;
  if (!token || typeof token !== "string") return false;
  const clean = token.trim();
  if (!clean) return false;
  const h = hashToken(clean);
  if (typeof db.isTokenHashRevoked === "function") {
    const pgRevoked = await db.isTokenHashRevoked(h);
    if (pgRevoked) {
      pruneRevokedTokens();
      revokedTokens.set(h, Date.now() + 3600000);
      return true;
    }
  }
  return false;
}

// Middleware helper
function verifyToken(req) {
  let token = null;
  const authHeader = req.headers && req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7).trim();
  } else if (req.headers && req.headers.cookie) {
    const match = req.headers.cookie.match(/(?:^|;\s*)token=([^;]+)/);
    if (match) {
      try { token = decodeURIComponent(match[1]).trim(); } catch { return null; }
    }
  }
  if (!token) {
    return null;
  }
  if (isTokenRevoked(token)) {
    return null;
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded && decoded.iss && decoded.iss !== "jobxapply") return null;
    if (decoded && decoded.aud && decoded.aud !== "jobxapply") return null;
    return decoded;
  } catch (e) {
    return null;
  }
}

module.exports = {
  registerUser,
  loginUser,
  loginAdmin,
  updateUserAccount,
  forgotPassword,
  resetPassword,
  verifyToken,
  revokeToken,
  isTokenRevoked,
  isTokenRevokedAsync,
  revokedTokens,
  JWT_SECRET
};

