import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { verifyGoogleToken } from '../utils/googleAuth.js';
import { AppError } from '../utils/AppError.js';

const router = Router();

const googleSchema = z.object({
    idToken: z.string().min(20),
});

router.post('/google', async (req, res) => {
    const { idToken } = googleSchema.parse(req.body);
    const profile = await verifyGoogleToken(idToken);

    let user = await User.findOne({ googleId: profile.googleId });

    if (!user) {
        user = await User.findOne({ email: profile.email });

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

    res.json({ user, requiresPassword: user.requiresPassword() });
});

export default router;