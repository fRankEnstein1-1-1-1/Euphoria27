import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { User } from '../../src/models/User.js';
import { Match } from '../../src/models/Match.js';
import { Event } from '../../src/models/Event.js';
import { Team } from '../../src/models/Team.js';
import { deleteUser } from '../../src/services/deleteUser.js';

async function test() {
    const originalTransaction = mongoose.connection.transaction;
    const originalFind = User.findOneAndUpdate;
    const originalDelete = User.deleteOne;
    const originalEventExists = Event.exists;
    const originalTeamExists = Team.exists;
    const originalMatchExists = Match.exists;
    const originalMatchFind = Match.find;

    const user = new User({
        name: 'Test Scorer',
        email: 'deletiontest@example.com',
        role: 'scorer',
    });

    let deleted = false;
    let eventLinked = false;
    let teamLinked = false;
    let assigned = false;
    let matches = [];

    try {
        mongoose.connection.transaction = async (callback) => {
            return callback({});
        };

        User.findOneAndUpdate = (filter) => ({
            select: async () => {
                if (deleted || !user._id.equals(filter._id)) {
                    return null;
                }

                return user;
            },
        });

        User.deleteOne = async (filter) => {
            if (user._id.equals(filter._id) && !deleted) {
                deleted = true;
                return { deletedCount: 1 };
            }

            return { deletedCount: 0 };
        };

        Event.exists = () => ({
            session: async () => eventLinked,
        });

        Team.exists = () => ({
            session: async () => teamLinked,
        });

        Match.exists = () => ({
            session: async () => assigned,
        });

        Match.find = () => ({
            session: async () => matches,
        });

        const id = user.id;

        await assert.rejects(
            () => deleteUser('invalid-id'),
            { status: 400, code: 'INVALID_ID' }
        );

        console.log('PASS: Invalid ID rejected');

        await assert.rejects(
            () => deleteUser('000000000000000000000000'),
            { status: 404, code: 'NOT_FOUND' }
        );

        console.log('PASS: Nonexistent account handled');

        eventLinked = true;

        await assert.rejects(
            () => deleteUser(id),
            { status: 409, code: 'ACCOUNT_LINKED' }
        );

        assert.equal(deleted, false);
        eventLinked = false;

        console.log('PASS: Event-linked account protected');

        teamLinked = true;

        await assert.rejects(
            () => deleteUser(id),
            { status: 409, code: 'ACCOUNT_LINKED' }
        );

        assert.equal(deleted, false);
        teamLinked = false;

        console.log('PASS: Team-linked account protected');

        assigned = true;

        await assert.rejects(
            () => deleteUser(id),
            { status: 409, code: 'SCORER_ASSIGNED' }
        );

        assert.equal(deleted, false);
        assigned = false;

        console.log('PASS: Assigned scorer deletion blocked');

        const otherUserId = new mongoose.Types.ObjectId();

        const match = new Match({
            sport: 'Cricket',
            category: 'Sports',
            startsAt: new Date(),
            status: 'completed',
            scorerId: user._id,
            sideA: {
                departmentCode: 'CSE',
                score: 40,
            },
            sideB: {
                departmentCode: 'IT',
                score: 30,
            },
            winnerSide: 'A',
            history: [
                {
                    by: user._id,
                    scoreA: 20,
                    scoreB: 10,
                },
                {
                    by: otherUserId,
                    scoreA: 30,
                    scoreB: 20,
                },
                {
                    by: user._id,
                    scoreA: 40,
                    scoreB: 30,
                },
            ],
        });

        match.save = async function () {
            await this.validate();
            return this;
        };

        matches = [match];

        await deleteUser(id);

        assert.equal(deleted, true);

        console.log('PASS: Account deleted successfully');

        assert.equal(match.scorerId, undefined);

        console.log('PASS: Scorer reference removed');

        assert.equal(match.scorerSnapshot.name, user.name);
        assert.equal(match.scorerSnapshot.role, user.role);

        console.log('PASS: Scorer snapshot preserved');

        for (const index of [0, 2]) {
            assert.equal(match.history[index].by, undefined);

            assert.equal(
                match.history[index].bySnapshot.name,
                user.name
            );

            assert.equal(
                match.history[index].bySnapshot.role,
                user.role
            );
        }

        console.log('PASS: Historical snapshots preserved');

        assert.ok(match.history[1].by.equals(otherUserId));
        assert.equal(match.history[1].bySnapshot, undefined);

        console.log('PASS: Other scorer history untouched');

        assert.equal(match.sideA.score, 40);
        assert.equal(match.sideB.score, 30);
        assert.equal(match.winnerSide, 'A');
        assert.equal(match.status, 'completed');

        console.log('PASS: Match results unchanged');

        assert.equal(match.history.length, 3);

        console.log('PASS: No history entries deleted');

        await assert.rejects(
            () => deleteUser(id),
            { status: 404, code: 'NOT_FOUND' }
        );

        console.log('PASS: Repeated deletion rejected');

        console.log('ALL DELETION UNIT TESTS PASSED!');
    } catch (error) {
        console.error('Test failed:', error);
        process.exitCode = 1;
    } finally {
        mongoose.connection.transaction = originalTransaction;
        User.findOneAndUpdate = originalFind;
        User.deleteOne = originalDelete;
        Event.exists = originalEventExists;
        Team.exists = originalTeamExists;
        Match.exists = originalMatchExists;
        Match.find = originalMatchFind;
    }
}

test();