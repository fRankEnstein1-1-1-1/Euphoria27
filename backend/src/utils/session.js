import jwt from 'jsonwebtoken';

export const COOKIE_NAME = 'euphoria_token';

function cookieOptions() {
    const sameSite = process.env.COOKIE_SAME_SITE || 'lax';
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production' || sameSite === 'none',
        sameSite,
        path: '/',
    };
}

export function issueSession(res, user, passwordVerified) {
    const token = jwt.sign(
        { sub: user.id, pw: passwordVerified },
        process.env.JWT_SECRET,
        { expiresIn: '8h' },
    );
    res.cookie(COOKIE_NAME, token, {
        ...cookieOptions(),
        maxAge: 8 * 60 * 60 * 1000,
    });
}

export function clearSession(res) {
    res.clearCookie(COOKIE_NAME, cookieOptions());
}