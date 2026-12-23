
import { ZodError } from 'zod';
import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export function notFound(req, res) {
    res.status(404).json({
        error: {
            code: 'NOT_FOUND',
            message: `Route not found: ${req.method} ${req.originalUrl}`,
        },
    });
}

export function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);

    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'Something went wrong';
    let details;

    if (err instanceof AppError) {
        status = err.status;
        code = err.code;
        message = err.message;
        details = err.details;

    } else if (err instanceof ZodError) {
        status = 400;
        code = 'VALIDATION_ERROR';
        message = 'Invalid request data';
        details = err.issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
        }));

    } else if (err instanceof mongoose.Error.ValidationError) {
        status = 400;
        code = 'VALIDATION_ERROR';
        message = 'Invalid data';
        details = Object.values(err.errors).map((e) => ({
            path: e.path,
            message: e.message,
        }));

    } else if (err instanceof mongoose.Error.CastError) {
        status = 400;
        code = 'INVALID_ID';
        message = `Invalid value for ${err.path}`;

    } else if (err?.code === 11000) {
        status = 409;
        code = 'DUPLICATE_ENTRY';
        message = 'This record already exists';
        details = Object.keys(err.keyPattern ?? {}).map((field) => ({
            path: field,
            message: 'must be unique',
        }));

    } else if (err?.type === 'entity.parse.failed') {
        status = 400;
        code = 'INVALID_JSON';
        message = 'Request body is not valid JSON';

    } else if (err?.type === 'entity.too.large') {
        status = 413;
        code = 'PAYLOAD_TOO_LARGE';
        message = 'Request body is too large';

    } else if (err instanceof mongoose.Error.VersionError) {
        status = 409;
        code = 'MATCH_CHANGED';
        message = 'This match was just changed, reload and try again';
    }

    if (status >= 500) console.error(err);

    res.status(status).json({
        error: { code, message, ...(details && { details }) },
    });
}
