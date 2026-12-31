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

        const scorerA = await User.create({
            name: 'Test Scorer A',
            email: `scorer-a-${runId}@example.com`,
            role: 'scorer',
            passwordHash,
        });

        userIds.push(scorerA._id);

        const scorerB = await User.create({
            name: 'Test Scorer B',
            email: `scorer-b-${runId}@example.com`,
            role: 'scorer',
            passwordHash,
        });

        userIds.push(scorerB._id);

        console.log('PASS: Temporary scorers created');

        const match = new Match({
            sport: 'Test Cricket',
            category: 'Testing',
            startsAt: new Date(),
            status: 'scheduled',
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

        await saveMatch(match, {
            scorerId: scorerA.id,
        });

        let savedMatch = await Match.findById(match.id);

        assert.ok(savedMatch.scorerId.equals(scorerA._id));

        console.log('PASS: Scorer assignment successful');

        await updateScore(match.id, scorerA, {
            scoreA: 10,
            scoreB: 5,
        });

        savedMatch = await Match.findById(match.id);

        assert.equal(savedMatch.sideA.score, 10);
        assert.equal(savedMatch.sideB.score, 5);
        assert.equal(savedMatch.status, 'live');

        console.log('PASS: Live score updated');

        assert.equal(savedMatch.history.length, 1);
        assert.ok(savedMatch.history[0].by.equals(scorerA._id));

        console.log('PASS: Score history recorded');

        await assert.rejects(
            () => updateScore(match.id, scorerB, {
                scoreA: 20,
                scoreB: 10,
            }),
            { status: 403, code: 'FORBIDDEN' }
        );

        console.log('PASS: Unassigned scorer rejected');

        await assert.rejects(
            () => deleteUser(scorerA.id),
            { status: 409, code: 'SCORER_ASSIGNED' }
        );

        console.log('PASS: Active scorer deletion blocked');

        await saveMatch(savedMatch, {
            scorerId: scorerB.id,
        });

        savedMatch = await Match.findById(match.id);

        assert.ok(savedMatch.scorerId.equals(scorerB._id));

        console.log('PASS: Live scorer reassignment successful');

        await assert.rejects(
            () => updateScore(match.id, scorerA, {
                scoreA: 30,
                scoreB: 20,
            }),
            { status: 403, code: 'FORBIDDEN' }
        );

        console.log('PASS: Previous scorer access revoked');

        await updateScore(match.id, scorerB, {
            scoreA: 25,
            scoreB: 15,
        });

        savedMatch = await Match.findById(match.id);

        assert.equal(savedMatch.sideA.score, 25);
        assert.equal(savedMatch.sideB.score, 15);
        assert.equal(savedMatch.history.length, 2);

        console.log('PASS: Reassigned scorer can update scores');

        await deleteUser(scorerA.id);

        assert.equal(await User.findById(scorerA.id), null);

        console.log('PASS: Previous scorer deleted after reassignment');

        savedMatch = await Match.findById(match.id);

        assert.equal(savedMatch.history[0].by, undefined);

        assert.equal(
            savedMatch.history[0].bySnapshot.name,
            scorerA.name
        );

        assert.equal(
            savedMatch.history[0].bySnapshot.role,
            'scorer'
        );

        console.log('PASS: Previous scorer history preserved');

        assert.ok(savedMatch.scorerId.equals(scorerB._id));

        assert.ok(
            savedMatch.history[1].by.equals(scorerB._id)
        );

        console.log('PASS: Current scorer unaffected');

        await updateScore(match.id, scorerB, {
            scoreA: 35,
            scoreB: 20,
        });

        savedMatch = await Match.findById(match.id);

        assert.equal(savedMatch.sideA.score, 35);
        assert.equal(savedMatch.sideB.score, 20);
        assert.equal(savedMatch.history.length, 3);
        assert.equal(savedMatch.history[0].bySnapshot.name, scorerA.name);

        console.log('PASS: Scoring continues after account deletion');

        console.log('ALL MATCH INTEGRATION CHECKS PASSED!');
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