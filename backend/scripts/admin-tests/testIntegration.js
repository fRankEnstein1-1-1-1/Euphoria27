import 'dotenv/config';
import mongoose from 'mongoose';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getTestDatabase } from './testConfig.js';
import { User } from '../../src/models/User.js';

import {
    listUsers,
    getUserById,
    createScorer,
    changeUserRole,
    resetPassword,
} from '../../src/services/adminService.js';

mongoose.set('transactionAsyncLocalStorage', true);

async function test() {
    const database = getTestDatabase();
    const email = `test-${randomUUID()}@example.com`;
    const oldPassword = 'TestPassword123';
    const newPassword = 'UpdatedPassword456';

    try {
        await mongoose.connect(process.env.MONGO, {
            dbName: database,
            autoCreate: false,
            autoIndex: false,
        });

        console.log('MongoDB connected');

        assert.equal(
            mongoose.connection.name,
            database,
            'Wrong database! Testing stopped.'
        );

        console.log('PASS: Correct testing database');

        await User.createCollection();
        await User.createIndexes();

        console.log('PASS: User collection and indexes initialised');

        const indexes = await User.collection.indexes();

        assert.ok(
            indexes.some(index =>
                index.key.email === 1 &&
                index.unique === true &&
                Object.keys(index.key).length === 1
            ),
            'Unique email index missing'
        );

        console.log('PASS: Unique email index exists');

        const rollback = new Error('TEST_ROLLBACK');

        try {
            await mongoose.connection.transaction(async () => {
                const scorer = await createScorer({
                    name: 'Integration Test Scorer',
                    email,
                    password: oldPassword,
                });

                assert.equal(scorer.role, 'scorer');

                const id = scorer.id;

                console.log('PASS: Scorer created in MongoDB');

                const users = await listUsers();

                assert.ok(users.some(user => user.id === id));

                console.log('PASS: Scorer found in users list');

                const found = await getUserById(id);

                assert.equal(found.email, email);
                assert.equal(found.role, 'scorer');

                console.log('PASS: Individual account retrieved');

                assert.ok(!('passwordHash' in found.toJSON()));
                assert.ok(!('googleId' in found.toJSON()));

                console.log('PASS: Sensitive fields hidden');

                let dbUser = await User.findById(id)
                    .select('+passwordHash');

                assert.ok(dbUser.passwordHash);
                assert.notEqual(dbUser.passwordHash, oldPassword);

                assert.equal(
                    await dbUser.verifyPassword(oldPassword),
                    true
                );

                console.log('PASS: Stored password hash verified');

                await resetPassword(id, {
                    password: newPassword,
                });

                dbUser = await User.findById(id)
                    .select('+passwordHash');

                assert.equal(
                    await dbUser.verifyPassword(oldPassword),
                    false
                );

                console.log('PASS: Old password rejected');

                assert.equal(
                    await dbUser.verifyPassword(newPassword),
                    true
                );

                console.log('PASS: New password accepted');

                await changeUserRole(id, {
                    role: 'viewer',
                });

                dbUser = await User.findById(id)
                    .select('+passwordHash');

                assert.equal(dbUser.role, 'viewer');
                assert.equal(dbUser.passwordHash, undefined);
                assert.equal(dbUser.requiresPassword(), false);

                console.log('PASS: Scorer demoted to viewer');
                console.log('PASS: Password removed from MongoDB');

                await assert.rejects(
                    () => resetPassword(id, {
                        password: newPassword,
                    }),
                    { code: 'PASSWORD_RESET_NOT_ALLOWED' }
                );

                console.log('PASS: Viewer password reset rejected');

                await changeUserRole(id, {
                    role: 'scorer',
                    password: oldPassword,
                });

                dbUser = await User.findById(id)
                    .select('+passwordHash');

                assert.equal(dbUser.role, 'scorer');
                assert.equal(dbUser.requiresPassword(), true);

                assert.equal(
                    await dbUser.verifyPassword(oldPassword),
                    true
                );

                console.log('PASS: Viewer promoted to scorer');
                console.log('PASS: Promotion password verified');

                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }

        assert.equal(await User.exists({ email }), null);

        console.log('PASS: Transaction rolled back');

        await assert.rejects(
            () => mongoose.connection.transaction(async () => {
                await createScorer({
                    name: 'Duplicate Test',
                    email,
                    password: oldPassword,
                });

                await createScorer({
                    name: 'Duplicate Test Again',
                    email,
                    password: oldPassword,
                });

                throw new Error('Duplicate email was accepted');
            }),
            { code: 11000 }
        );

        console.log('PASS: Duplicate email rejected');

        assert.equal(await User.exists({ email }), null);

        console.log('PASS: Temporary account removed');
        console.log('ALL DATABASE INTEGRATION TESTS PASSED!');

    } catch (error) {
        console.error('TEST FAILED:', error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
        console.log('Database disconnected');
    }
}

test();