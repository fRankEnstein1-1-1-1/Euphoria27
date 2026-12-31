import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { User } from '../../src/models/User.js';
import { Match } from '../../src/models/Match.js';
import { Department } from '../../src/models/Department.js';
import { PointsEntry } from '../../src/models/PointsEntry.js';
import { Notification } from '../../src/models/Notification.js';
import { finishMatch } from '../../src/services/matchService.js';
import { deleteUser } from '../../src/services/deleteUser.js';
import { WIN_POINTS } from '../../src/config/points.js';
import { getTestDatabase } from './testConfig.js';

async function test() {
    const database = getTestDatabase();
    const runId = randomUUID();
    const suffix = runId.slice(0, 8).toUpperCase();

    const userIds = [];
    const matchIds = [];
    const departmentIds = [];

    let connected = false;

    try {
        await mongoose.connect(process.env.MONGO, {
            dbName: database,
        });

        assert.equal(mongoose.connection.name, database);
        connected = true;

        console.log('PASS: Correct testing database');

        const scorer = await User.create({
            name: 'Finish Match Scorer',
            email: `finish-${runId}@example.com`,
            role: 'scorer',
            passwordHash: await User.hashPassword(randomUUID()),
        });

        userIds.push(scorer._id);

        console.log('PASS: Temporary scorer created');

        const deptA = await Department.create({
            name: `Test Department A ${suffix}`,
            code: `A${suffix}`,
        });

        departmentIds.push(deptA._id);

        const deptB = await Department.create({
            name: `Test Department B ${suffix}`,
            code: `B${suffix}`,
        });

        departmentIds.push(deptB._id);

        console.log('PASS: Temporary departments created');

        const nextMatch = await Match.create({
            sport: `Cricket ${suffix}`,
            category: 'Testing',
            format: 'knockout',
            round: 'Semi Final',
            status: 'scheduled',
            startsAt: new Date(Date.now() + 3600000),
            sideA: {
                label: 'Winner of previous match',
            },
            sideB: {
                label: 'TBD',
            },
        });

        matchIds.push(nextMatch._id);

        console.log('PASS: Next round match created');

        const match = await Match.create({
            sport: `Cricket ${suffix}`,
            category: 'Testing',
            format: 'knockout',
            round: 'Quarter Final',
            startsAt: new Date(),
            status: 'live',
            scorerId: scorer._id,
            sideA: {
                teamName: 'Test Team A',
                departmentCode: deptA.code,
                departmentId: deptA._id,
                score: 10,
            },
            sideB: {
                teamName: 'Test Team B',
                departmentCode: deptB.code,
                departmentId: deptB._id,
                score: 5,
            },
            nextMatchId: nextMatch._id,
            nextSlot: 'A',
        });

        matchIds.push(match._id);

        console.log('PASS: Live knockout match created');

        await assert.rejects(
            () => finishMatch(match.id, scorer, {
                scoreA: 20,
                scoreB: 20,
            }),
            { status: 400, code: 'WINNER_REQUIRED' }
        );

        console.log('PASS: Tie without winner rejected');

        const result = await finishMatch(match.id, scorer, {
            scoreA: 40,
            scoreB: 30,
        });

        assert.equal(result.match.status, 'completed');
        assert.equal(result.match.winnerSide, 'A');

        console.log('PASS: Match finished successfully');

        const finishedMatch = await Match.findById(match.id);

        assert.equal(finishedMatch.status, 'completed');
        assert.equal(finishedMatch.scoringStatus, 'scored');

        console.log('PASS: Scoring status updated');

        assert.equal(finishedMatch.sideA.score, 40);
        assert.equal(finishedMatch.sideB.score, 30);
        assert.equal(finishedMatch.winnerSide, 'A');
        assert.equal(finishedMatch.winnerDecidedBy, 'score');

        console.log('PASS: Winner calculated correctly');

        assert.equal(finishedMatch.history.length, 1);

        assert.ok(
            finishedMatch.history[0].by.equals(scorer._id)
        );

        console.log('PASS: Final score history recorded');

        const winner = await Department.findById(deptA.id);
        const loser = await Department.findById(deptB.id);

        assert.equal(winner.totalPoints, WIN_POINTS.knockout);
        assert.equal(loser.totalPoints, 0);

        console.log('PASS: Department points awarded correctly');

        const entries = await PointsEntry.find({
            matchId: match._id,
        });

        assert.equal(entries.length, 1);
        assert.equal(entries[0].points, WIN_POINTS.knockout);
        assert.ok(entries[0].departmentId.equals(deptA._id));
        assert.equal(entries[0].reason, 'win');

        console.log('PASS: Points ledger entry verified');

        const notifications = await Notification.find({
            link: `/matches/${match.id}`,
        });

        assert.equal(notifications.length, 1);
        assert.equal(notifications[0].type, 'result');

        assert.equal(
            notifications[0].message,
            'Test Team A 40 - 30 Test Team B'
        );

        console.log('PASS: Result notification generated');

        const progressedMatch = await Match.findById(nextMatch.id);

        assert.equal(
            progressedMatch.sideA.teamName,
            'Test Team A'
        );

        assert.equal(
            progressedMatch.sideA.departmentCode,
            deptA.code
        );

        assert.ok(
            progressedMatch.sideA.departmentId.equals(deptA._id)
        );

        console.log('PASS: Winner progressed to next round');

        await assert.rejects(
            () => finishMatch(match.id, scorer, {
                scoreA: 50,
                scoreB: 30,
            }),
            { status: 409, code: 'MATCH_COMPLETED' }
        );

        console.log('PASS: Duplicate match completion blocked');

        const updatedWinner = await Department.findById(deptA.id);

        assert.equal(
            updatedWinner.totalPoints,
            WIN_POINTS.knockout
        );

        assert.equal(
            await PointsEntry.countDocuments({
                matchId: match._id,
            }),
            1
        );

        assert.equal(
            await Notification.countDocuments({
                link: `/matches/${match.id}`,
            }),
            1
        );

        console.log('PASS: No duplicate points or notifications');

        await deleteUser(scorer.id);

        assert.equal(await User.findById(scorer.id), null);

        console.log('PASS: Completed match scorer deleted');

        const preservedMatch = await Match.findById(match.id);

        assert.equal(preservedMatch.scorerId, undefined);

        assert.equal(
            preservedMatch.scorerSnapshot.name,
            scorer.name
        );

        assert.equal(
            preservedMatch.history[0].bySnapshot.name,
            scorer.name
        );

        console.log('PASS: Historical attribution preserved');

        const finalDepartment = await Department.findById(deptA.id);

        assert.equal(
            finalDepartment.totalPoints,
            WIN_POINTS.knockout
        );

        assert.equal(
            await PointsEntry.countDocuments({
                matchId: match._id,
            }),
            1
        );

        assert.equal(
            await Notification.countDocuments({
                link: `/matches/${match.id}`,
            }),
            1
        );

        assert.equal(preservedMatch.winnerSide, 'A');
        assert.equal(preservedMatch.status, 'completed');

        const finalNextMatch = await Match.findById(nextMatch.id);

        assert.ok(
            finalNextMatch.sideA.departmentId.equals(deptA._id)
        );

        console.log('PASS: Points preserved after scorer deletion');
        console.log('PASS: Notifications preserved after deletion');
        console.log('PASS: Bracket progression preserved');

        console.log('ALL FINISH MATCH INTEGRATION CHECKS PASSED!');
    } catch (error) {
        console.error('Test failed:', error);
        process.exitCode = 1;
    } finally {
        try {
            if (
                connected &&
                mongoose.connection.name === database
            ) {
                if (matchIds.length) {
                    await Notification.deleteMany({
                        link: {
                            $in: matchIds.map(
                                id => `/matches/${id.toString()}`
                            ),
                        },
                    });

                    await PointsEntry.deleteMany({
                        matchId: { $in: matchIds },
                    });

                    await Match.deleteMany({
                        _id: { $in: matchIds },
                    });
                }

                if (departmentIds.length) {
                    await Department.deleteMany({
                        _id: { $in: departmentIds },
                    });
                }

                if (userIds.length) {
                    await User.deleteMany({
                        _id: { $in: userIds },
                    });
                }

                console.log('Temporary test records cleaned up');
            }
        } finally {
            await mongoose.disconnect();
            console.log('Database disconnected');
        }
    }
}

test().catch((error) => {
    console.error('Cleanup failed:', error);
    process.exitCode = 1;
});