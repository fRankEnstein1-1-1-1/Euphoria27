import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { verifyGoogleToken } from '../utils/googleAuth.js';
import { AppError } from '../utils/AppError.js';
import { issueSession, clearSession } from '../utils/session.js';
import { requireLogin } from '../middleware/auth.js';
import { passwordLimiter } from '../middleware/rateLimiters.js';

const router = Router();

const googleSchema = z.object({
    idToken: z.string().min(20),
});

const passwordSchema = z.object({
    idToken: z.string().min(20),
    password: z.string().min(1).max(200),
});

async function findOrCreateUser(profile) {
    let user = await User.findOne({ googleId: profile.googleId }).select(
        '+passwordHash',
    );

    if (!user) {
        user = await User.findOne({ email: profile.email }).select('+passwordHash');

        if (user) {
            if (user.googleId && user.googleId !== profile.googleId) {
                throw new AppError(
                    403,
                    'ACCOUNT_MISMATCH',
                    'This email is linked to a different Google account',
                );
            }
            user.googleId = profile.googleId;
            if (!user.picture) user.picture = profile.picture;
            await user.save();
        }
    }

    if (!user) {
        user = await User.create({
            googleId: profile.googleId,
            email: profile.email,
            name: profile.name,
            picture: profile.picture,
        });
    }

    if (!user.isActive) {
        throw new AppError(403, 'ACCOUNT_DISABLED', 'This account is disabled');
    }

    return user;
}

router.post('/google', async (req, res) => {
    const { idToken } = googleSchema.parse(req.body);
    const profile = await verifyGoogleToken(idToken);
    const user = await findOrCreateUser(profile);

    if (user.requiresPassword()) {
        return res.json({ user: null, requiresPassword: true });
    }

    issueSession(res, user, false);
    res.json({ user, requiresPassword: false });
});

router.post('/password', passwordLimiter, async (req, res) => {
    const { idToken, password } = passwordSchema.parse(req.body);
    const profile = await verifyGoogleToken(idToken);
    const user = await findOrCreateUser(profile);

    if (!user.requiresPassword()) {
        throw new AppError(
            400,
            'PASSWORD_NOT_REQUIRED',
            'This account does not use a password',
        );
    }

    const ok = await user.verifyPassword(password);
    if (!ok) {
        throw new AppError(401, 'INVALID_PASSWORD', 'Incorrect password');
    }

    issueSession(res, user, true);
    res.json({ user });
});

router.get('/me', requireLogin, (req, res) => {
    res.json({ user: req.user });
});

router.post('/logout', (req, res) => {
    clearSession(res);
    res.status(204).end();
});

export default router;