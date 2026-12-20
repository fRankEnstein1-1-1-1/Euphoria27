import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { COOKIE_NAME } from '../utils/session.js';

export async function requireLogin(req, res, next) {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) {
        throw new AppError(401, 'NOT_LOGGED_IN', 'Please sign in');
    }

    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
        throw new AppError(
            401,
            'SESSION_EXPIRED',
            'Your session has expired, please sign in again',
        );
    }

    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) {
        throw new AppError(401, 'NOT_LOGGED_IN', 'Please sign in');
    }

    if (user.requiresPassword() && !payload.pw) {
        throw new AppError(
            401,
            'PASSWORD_REQUIRED',
            'Password verification is required for this account',
        );
    }

    req.user = user;
    next();
}

export function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user) {
            throw new AppError(401, 'NOT_LOGGED_IN', 'Please sign in');
        }
        if (!roles.includes(req.user.role)) {
            throw new AppError(
                403,
                'FORBIDDEN',
                'You do not have permission to do this',
            );
        }
        next();
    };
}