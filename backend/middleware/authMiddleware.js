const jwt = require('jsonwebtoken');
const db = require('../config/db');

const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      token = req.headers.authorization.split(' ')[1];

      // Decode token
      const jwtSecret = process.env.JWT_SECRET;
      if (!jwtSecret && process.env.NODE_ENV === 'production') {
        throw new Error('JWT_SECRET environment variable is missing in production');
      }
      const decoded = jwt.verify(token, jwtSecret || 'fallback_secret_key');

      // Get user from the db
      const { rows } = await db.query(
        'SELECT id, username, email, role, avatar_url, bio, is_profile_completed, COALESCE(must_reset_password, FALSE) AS must_reset_password, COALESCE(token_balance, 0)::numeric(12,2) AS token_balance FROM users WHERE id = $1',
        [decoded.id]
      );
      
      if (rows.length === 0) {
        res.status(401);
        throw new Error('Not authorized, user not found');
      }

      req.user = rows[0];
      next();
    } catch (error) {
      console.error(error);
      res.status(401);
      next(new Error('Not authorized, token failed'));
    }
  }

  if (!token) {
    res.status(401);
    next(new Error('Not authorized, no token'));
  }
};

const authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      res.status(403);
      return next(new Error(`User role ${req.user.role} is not authorized to access this route`));
    }
    next();
  };
};

module.exports = { protect, authorize };
