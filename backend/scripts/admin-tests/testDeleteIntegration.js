import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { User } from '../../src/models/User.js';
import { Match } from '../../src/models/Match.js';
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
            name: 'Deletion Test Scorer',
            email: `delete-${runId}@example.com`,
            role: 'scorer',
            passwordHash,
        });

        userIds.push(scorer._id);

        const otherScorer = await User.create({
            name: 'Other Test Scorer',
            email: `other-${runId}@example.com`,
            role: 'scorer',
            passwordHash,
        });

        userIds.push(otherScorer._id);

        console.log('PASS: Temporary scorers created');

        const match = await Match.create({
            sport: 'Deletion Test Cricket',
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

        console.log('PASS: Temporary match created');

        await assert.rejects(
            () => deleteUser(scorer.id),
            { status: 409, code: 'SCORER_ASSIGNED' }
        );

        assert.ok(await User.exists({ _id: scorer._id }));

        console.log('PASS: Scheduled match deletion blocked');

        match.status = 'live';
        await match.save();

        await assert.rejects(
            () => deleteUser(scorer.id),
            { status: 409, code: 'SCORER_ASSIGNED' }
        );

        assert.ok(await User.exists({ _id: scorer._id }));

        console.log('PASS: Live match deletion blocked');

        match.status = 'completed';
        match.winnerSide = 'A';
        match.winnerDecidedBy = 'score';

        match.sideA.score = 40;
        match.sideB.score = 30;

        match.history.push(
            {
                by: scorer._id,
                scoreA: 20,
                scoreB: 10,
            },
            {
                by: otherScorer._id,
                scoreA: 30,
                scoreB: 20,
            },
            {
                by: scorer._id,
                scoreA: 40,
                scoreB: 30,
            }
        );

        await match.save();

        console.log('PASS: Completed match with history saved');

        const originalDelete = User.deleteOne;

        try {
            User.deleteOne = async () => {
                return { deletedCount: 0 };
            };

            await assert.rejects(
                () => deleteUser(scorer.id),
                { status: 409, code: 'ACCOUNT_CHANGED' }
            );
        } finally {
            User.deleteOne = originalDelete;
        }

        const rolledBackMatch = await Match.findById(match.id);

        assert.ok(rolledBackMatch.scorerId.equals(scorer._id));
        assert.equal(rolledBackMatch.scorerSnapshot, undefined);
        assert.ok(rolledBackMatch.history[0].by.equals(scorer._id));
        assert.equal(rolledBackMatch.history[0].bySnapshot, undefined);
        assert.ok(await User.exists({ _id: scorer._id }));

        console.log('PASS: Transaction rollback verified');

        await deleteUser(scorer.id);

        const deletedUser = await User.findById(scorer.id);

        assert.equal(deletedUser, null);

        console.log('PASS: Account permanently deleted from MongoDB');

        const updatedMatch = await Match.findById(match.id);

        assert.ok(updatedMatch);

        console.log('PASS: Match preserved');

        assert.equal(updatedMatch.scorerId, undefined);

        console.log('PASS: Scorer reference removed');

        assert.equal(
            updatedMatch.scorerSnapshot.name,
            scorer.name
        );

        assert.equal(
            updatedMatch.scorerSnapshot.role,
            scorer.role
        );

        console.log('PASS: Scorer snapshot stored in MongoDB');

        for (const index of [0, 2]) {
            assert.equal(
                updatedMatch.history[index].by,
                undefined
            );

            assert.equal(
                updatedMatch.history[index].bySnapshot.name,
                scorer.name
            );

            assert.equal(
                updatedMatch.history[index].bySnapshot.role,
                scorer.role
            );
        }

        console.log('PASS: Historical snapshots stored in MongoDB');

        assert.ok(
            updatedMatch.history[1].by.equals(otherScorer._id)
        );

        assert.equal(
            updatedMatch.history[1].bySnapshot,
            undefined
        );

        assert.ok(
            await User.exists({ _id: otherScorer._id })
        );

        console.log('PASS: Other scorer unaffected');

        assert.equal(updatedMatch.sideA.score, 40);
        assert.equal(updatedMatch.sideB.score, 30);
        assert.equal(updatedMatch.winnerSide, 'A');
        assert.equal(updatedMatch.status, 'completed');
        assert.equal(updatedMatch.history.length, 3);

        console.log('PASS: Match results and history unchanged');

        const json = updatedMatch.toJSON();

        assert.ok(!('scorerSnapshot' in json));

        for (const entry of json.history) {
            assert.ok(!('bySnapshot' in entry));
        }

        console.log('PASS: Snapshots hidden from JSON');

        await assert.rejects(
            () => deleteUser(scorer.id),
            { status: 404, code: 'NOT_FOUND' }
        );

        console.log('PASS: Repeated deletion rejected');

        console.log('ALL DELETION INTEGRATION CHECKS PASSED!');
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