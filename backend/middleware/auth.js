import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { isValidUuid } from './validation.js';

export function signToken(user) {
  return jwt.sign(
    { sub: String(user.id), role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' },
  );
}

export async function protect(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    res.status(401).json({ message: 'Authentication required' });
    return;
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!isValidUuid(payload.sub)) {
      res.status(401).json({ message: 'Invalid or expired token' });
      return;
    }

    const user = await User.findById(payload.sub);

    if (!user) {
      res.status(401).json({ message: 'Authentication required' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ message: 'Authentication required' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({ message: 'Insufficient permissions' });
      return;
    }

    next();
  };
}

export async function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    next();
    return;
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (isValidUuid(payload.sub)) {
      const user = await User.findById(payload.sub);
      if (user) {
        req.user = user;
      }
    }
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.debug('Optional auth token verification failed:', error.message);
    }
  }

  next();
}
