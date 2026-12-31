import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Match } from '../../src/models/Match.js';

async function test() {
    try {
        const userId = new mongoose.Types.ObjectId();

        const match = new Match({
            sport: 'Cricket',
            category: 'Sports',
            startsAt: new Date(),
            scorerId: userId,
            history: [
                {
                    by: userId,
                    scoreA: 10,
                    scoreB: 5,
                },
            ],
        });

        await match.validate();
        console.log('PASS: Existing scorer reference accepted');

        match.scorerSnapshot = {
            name: 'Test Scorer',
            role: 'scorer',
        };

        match.scorerId = undefined;

        match.history[0].bySnapshot = {
            name: 'Test Scorer',
            role: 'scorer',
        };

        match.history[0].by = undefined;

        await match.validate();
        console.log('PASS: Snapshot accepted without user reference');

        assert.equal(match.scorerSnapshot.name, 'Test Scorer');
        assert.equal(match.scorerSnapshot.role, 'scorer');

        console.log('PASS: Scorer identity preserved');

        assert.equal(match.history[0].bySnapshot.name, 'Test Scorer');
        assert.equal(match.history[0].bySnapshot.role, 'scorer');

        console.log('PASS: Historical identity preserved');

        assert.equal(match.scorerId, undefined);
        assert.equal(match.history[0].by, undefined);

        console.log('PASS: User references removed');

        assert.equal(match.history[0].scoreA, 10);
        assert.equal(match.history[0].scoreB, 5);

        console.log('PASS: Scores unchanged');

        const json = match.toJSON();

        assert.ok(!('scorerSnapshot' in json));
        assert.ok(!('bySnapshot' in json.history[0]));

        console.log('PASS: Snapshots hidden from JSON');

        match.history[0].bySnapshot = undefined;

        await assert.rejects(
            () => match.validate(),
            (error) => Boolean(error.errors?.['history.0.by'])
        );

        console.log('PASS: Missing historical identity rejected');

        console.log('ALL SNAPSHOT TESTS PASSED!');
    } catch (error) {
        console.error('Test failed:', error);
        process.exitCode = 1;
    }
}

test();