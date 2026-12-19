import { OAuth2Client } from 'google-auth-library';
import { AppError } from './AppError.js';

const client = new OAuth2Client();

export async function verifyGoogleToken(idToken) {
    let payload;

    try {
        const ticket = await client.verifyIdToken({
            idToken,
            audience: process.env.GOOGLE_CLIENT_ID,
        });
        payload = ticket.getPayload();
    } catch {
        throw new AppError(
            401,
            'INVALID_GOOGLE_TOKEN',
            'Google sign-in could not be verified',
        );
    }

    if (!payload?.sub || !payload.email) {
        throw new AppError(
            401,
            'INVALID_GOOGLE_TOKEN',
            'Google sign-in could not be verified',
        );
    }

    if (!payload.email_verified) {
        throw new AppError(
            403,
            'EMAIL_NOT_VERIFIED',
            'Your Google email address is not verified',
        );
    }

    const email = payload.email.toLowerCase();

    return {
        googleId: payload.sub,
        email,
        name: payload.name || email.split('@')[0],
        picture: payload.picture,
    };
}