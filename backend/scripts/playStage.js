import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { Match } from '../src/models/Match.js';
import { User } from '../src/models/User.js';
import { finishMatch } from '../src/services/matchService.js';

if (process.env.NODE_ENV === 'production') throw new Error('Blocked in production');

await connectDb();

try {
    const admin = await User.findOne({ role: 'admin' });
    const matches = await Match.find({
        sport: 'Cricket',
        category: 'Sports',
        format: 'league',
        stage: process.argv[2],
        status: { $ne: 'completed' },
    }).sort({ matchNumber: 1 });

    for (const m of matches) {
        const aWins = m.sideA.departmentCode < m.sideB.departmentCode;
        const { qualified } = await finishMatch(m.id, admin, {
            scoreA: aWins ? 100 : 80,
            scoreB: aWins ? 80 : 100,
        });
        if (qualified.length) console.log('Qualified:', qualified.join(', '));
    }
} catch (err) {
    console.error(err.message);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}