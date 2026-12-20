import rateLimit from 'express-rate-limit';

export const passwordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
        res.status(429).json({
            error: {
                code: 'TOO_MANY_ATTEMPTS',
                message: 'Too many password attempts, try again in 15 minutes',
            },
        });
    },
});