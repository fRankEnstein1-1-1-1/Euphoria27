import mongoose from 'mongoose';
import { Department } from '../models/Department.js';
import { PointsEntry } from '../models/PointsEntry.js';
import { WIN_POINTS } from '../config/points.js';

export async function awardWin(match, session) {
    const winner = match[`side${match.winnerSide}`];
    const points = WIN_POINTS[match.stage ?? match.format];

    await PointsEntry.create([{ matchId: match._id, departmentId: winner.departmentId, points }], {
        session,
    });
    await Department.updateOne(
        { _id: winner.departmentId },
        { $inc: { totalPoints: points } },
        { session },
    );
}

export async function recalculateTotals() {
    return mongoose.connection.transaction(async (session) => {
        const sums = await PointsEntry.aggregate([
            { $group: { _id: '$departmentId', total: { $sum: '$points' } } },
        ]).session(session);

        await Department.updateMany({}, { $set: { totalPoints: 0 } }, { session });

        for (const { _id, total } of sums) {
            await Department.updateOne({ _id }, { $set: { totalPoints: total } }, { session });
        }
    });
}

export async function getLeaderboard() {
    const departments = await Department.find().sort({ totalPoints: -1, name: 1 });
    let rank = 0;
    let previous = null;

    return departments.map((d, i) => {
        if (d.totalPoints !== previous) rank = i + 1;
        previous = d.totalPoints;
        return { rank, id: d.id, name: d.name, code: d.code, totalPoints: d.totalPoints };
    });
}