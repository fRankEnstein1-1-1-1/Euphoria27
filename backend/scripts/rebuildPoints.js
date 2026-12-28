import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { Match } from '../src/models/Match.js';
import { PointsEntry } from '../src/models/PointsEntry.js';
import { awardWin, recalculateTotals } from '../src/services/pointsService.js';
import { MATCH_STATUS, SCORING_STATUS } from '../src/config/constants.js';

if (process.env.NODE_ENV === 'production') throw new Error('Blocked in production');

await connectDb();

try {
    await PointsEntry.init();
    await PointsEntry.deleteMany({});
    await recalculateTotals();

    const matches = await Match.find({ status: MATCH_STATUS.COMPLETED });
    for (const match of matches) {
        await mongoose.connection.transaction((session) => awardWin(match, session));
    }
    await Match.updateMany(
        { status: MATCH_STATUS.COMPLETED },
        { $set: { scoringStatus: SCORING_STATUS.SCORED } },
    );
    console.log(`Points rebuilt from ${matches.length} finished matches`);
} catch (err) {
    console.error(err.message);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}