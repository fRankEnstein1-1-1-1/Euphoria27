import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { User } from '../../src/models/User.js';
import { Match } from '../../src/models/Match.js';
import {
    saveMatch,
    updateScore,
} from '../../src/services/matchService.js';
import { deleteUser } from '../../src/services/deleteUser.js';
import { getTestDatabase } from './testConfig.js';

async function test() {
    const database = getTestDatabase();
    const runId = randomUUID();

    const userIds = [];
    const matchIds = [];

    let connected = false;

    try {
        await mongoose.connect(process.env.MONGO, {
            dbName: database,
        });

        assert.equal(mongoose.connection.name, database);
        connected = true;

        console.log('PASS: Correct testing database');

        const passwordHash = await User.hashPassword(randomUUID());

        const scorer = await User.create({
            name: 'Concurrency Test Scorer',
            email: `concurrent-${runId}@example.com`,
            role: 'scorer',
            passwordHash,
        });

        userIds.push(scorer._id);

        const match = await Match.create({
            sport: 'Concurrency Test Cricket',
            category: 'Testing',
            startsAt: new Date(),
            status: 'scheduled',
            scorerId: scorer._id,
            sideA: {
                departmentCode: 'CSE',
                score: 0,
            },
            sideB: {
                departmentCode: 'IT',
                score: 0,
            },
        });

        matchIds.push(match._id);

        console.log('PASS: Temporary records created');

        const results = await Promise.allSettled([
            updateScore(match.id, scorer, {
                scoreA: 15,
                scoreB: 10,
            }),
            deleteUser(scorer.id),
        ]);

        const scoreResult = results[0];
        const deleteResult = results[1];

        assert.equal(scoreResult.status, 'fulfilled');
        assert.equal(deleteResult.status, 'rejected');
        assert.equal(deleteResult.reason.code, 'SCORER_ASSIGNED');

        console.log('PASS: Concurrent scoring successful');
        console.log('PASS: Concurrent deletion blocked');

        const savedMatch = await Match.findById(match.id);
        const savedUser = await User.findById(scorer.id);

        assert.ok(savedUser);
        assert.ok(savedMatch.scorerId.equals(scorer._id));

        console.log('PASS: Scorer reference remains valid');

        assert.equal(savedMatch.sideA.score, 15);
        assert.equal(savedMatch.sideB.score, 10);
        assert.equal(savedMatch.status, 'live');
        assert.equal(savedMatch.history.length, 1);

        assert.ok(
            savedMatch.history[0].by.equals(scorer._id)
        );

        console.log('PASS: Score and history preserved');

        const scorerB = await User.create({
            name: 'Assignment Race Scorer',
            email: `assignment-${runId}@example.com`,
            role: 'scorer',
            passwordHash,
        });

        userIds.push(scorerB._id);

        const secondMatch = await Match.create({
            sport: 'Assignment Race Test',
            category: 'Testing',
            startsAt: new Date(),
            status: 'scheduled',
            sideA: {
                departmentCode: 'CSE',
            },
            sideB: {
                departmentCode: 'IT',
            },
        });

        matchIds.push(secondMatch._id);

        const raceResults = await Promise.allSettled([
            saveMatch(secondMatch, {
                scorerId: scorerB.id,
            }),
            deleteUser(scorerB.id),
        ]);

        const assignment = raceResults[0];
        const deletion = raceResults[1];

        const finalMatch = await Match.findById(secondMatch.id);
        const finalUser = await User.findById(scorerB.id);

        assert.ok(finalMatch);

        if (assignment.status === 'fulfilled') {
            assert.equal(deletion.status, 'rejected');
            assert.equal(deletion.reason.code, 'SCORER_ASSIGNED');

            assert.ok(finalUser);
            assert.ok(finalMatch.scorerId.equals(scorerB._id));

            console.log('PASS: Assignment won, deletion blocked');
        } else {
            assert.equal(deletion.status, 'fulfilled');

            assert.ok(
                ['ACCOUNT_CHANGED', 'INVALID_SCORER']
                    .includes(assignment.reason.code)
            );

            assert.equal(finalUser, null);
            assert.equal(finalMatch.scorerId, undefined);

            console.log('PASS: Deletion won, assignment blocked');
        }

        console.log('PASS: No dangling scorer references');
        console.log('ALL CONCURRENCY CHECKS PASSED!');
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
                    await Match.deleteMany({
                        _id: { $in: matchIds },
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