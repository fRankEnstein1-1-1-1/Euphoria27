import 'dotenv/config';
import app from './app.js';
import { connectDb } from './config/db.js';

const port = process.env.PORT || 4000;

async function main() {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
        throw new Error('JWT_SECRET must be set and at least 32 characters long');
    }

    await connectDb();
    app.listen(port, () => {
        console.log(`Euphoria API running on http://localhost:${port}`);
    });
}

main().catch((err) => {
    console.error('Failed to start:', err.message);
    process.exit(1);
});