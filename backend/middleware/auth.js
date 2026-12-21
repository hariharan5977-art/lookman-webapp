const jwt = require('jsonwebtoken');

function verifyToken(header) {
  // jwt.verify throws when the token is bad or JWT_SECRET is missing
  return jwt.verify(String(header || '').replace(/^Bearer /, ''), process.env.JWT_SECRET);
}

// Route guard: only a token issued by login() gets through
function requireAdmin(req, res, next) {
  try {
    verifyToken(req.headers.authorization);
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Your admin session has expired. Log out and log in again.' });
  }
  next();
}

module.exports = { verifyToken, requireAdmin };
