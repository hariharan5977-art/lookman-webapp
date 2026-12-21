const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, '../data/db.json');
const COMPANY = 'LOOKMAN DISTRIBUTION PRIVATE LIMITED';

// The password lives only as ADMIN_PASSWORD_HASH in the environment (see scripts/setAdminPassword.js).
// There is deliberately no default password or signing key: without both, nobody can log in.
function adminUsername() {
  const db = fs.existsSync(DB_PATH) ? JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) : {};
  return String(db.admin?.username || 'lookman@lookmanai.com').toLowerCase();
}

function verifyToken(header) {
  // jwt.verify throws when the token is bad or JWT_SECRET is missing
  return jwt.verify(String(header || '').replace(/^Bearer /, ''), process.env.JWT_SECRET);
}

// POST /api/auth/login
exports.login = async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ success: false, message: 'Username and password are required' });
  }

  const { JWT_SECRET, ADMIN_PASSWORD_HASH } = process.env;
  if (!JWT_SECRET || !ADMIN_PASSWORD_HASH) {
    console.error('Admin login is off: set JWT_SECRET and ADMIN_PASSWORD_HASH (node backend/scripts/setAdminPassword.js).');
    return res.status(503).json({ success: false, message: 'Admin login is not set up on the server yet.' });
  }

  const passwordMatches = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
  if (!passwordMatches || username.trim().toLowerCase() !== adminUsername()) {
    return res.status(401).json({ success: false, message: 'Invalid email/username or password' });
  }

  const user = { username: adminUsername(), role: 'administrator', company: COMPANY };
  res.json({ success: true, token: jwt.sign(user, JWT_SECRET, { expiresIn: '24h' }), user });
};

// GET /api/auth/me
exports.getMe = (req, res) => {
  try {
    res.json({ success: true, user: verifyToken(req.headers.authorization) });
  } catch (err) {
    res.status(401).json({ success: false, message: 'Invalid or expired session token' });
  }
};

// Route guard: only a token issued by login() gets through
exports.requireAdmin = (req, res, next) => {
  try {
    verifyToken(req.headers.authorization);
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Your admin session has expired. Log out and log in again.' });
  }
  next();
};
