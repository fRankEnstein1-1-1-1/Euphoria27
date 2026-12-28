import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import health from './routes/health.js';
import routes from './routes/index.js';
import devGoogleTest from './routes/devGoogleTest.js';
import devLeaderboardTest from './routes/devLeaderboardTest.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();

app.set('trust proxy', 1);

if (process.env.NODE_ENV !== 'production') {
    app.use(devGoogleTest);
    app.use(devLeaderboardTest);
}

app.use(helmet());
app.use(
    cors({
        origin: process.env.CLIENT_ORIGIN,
        credentials: true,
    }),
);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.use(health);
app.use('/api/v1', routes);

app.use(notFound);
app.use(errorHandler);

export default app;