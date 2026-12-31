import assert from 'node:assert/strict';
import { User } from '../../src/models/User.js';
import { resetPassword } from '../../src/services/adminService.js';

async function test() {
    const originalFindById = User.findById;
    const originalUpdate = User.findOneAndUpdate;

    const oldPassword = 'OldPassword123';
    const newPassword = 'NewPassword456';

    try {
        let savedUser = new User({
            name: 'Test Scorer',
            email: 'testscorer@example.com',
            role: 'scorer',
            passwordHash: await User.hashPassword(oldPassword),
        });

        const id = savedUser.id;

        User.findById = (id) => ({
            select: async () =>
                savedUser.id === id ? savedUser : null,
        });

        User.findOneAndUpdate = (filter, update) => ({
            select: async () => {
                if (
                    savedUser.id !== filter._id ||
                    savedUser.role !== filter.role
                ) {
                    return null;
                }

                if (update.$set) {
                    Object.assign(savedUser, update.$set);
                }

                return savedUser;
            },
        });

        // check og pass working
        assert.equal(
            await savedUser.verifyPassword(oldPassword),
            true
        );

        console.log('PASS: Original password works');

        // scorer pass reset
        const scorer = await resetPassword(id, {
            password: newPassword,
        });

        assert.equal(scorer.role, 'scorer');

        console.log('PASS: Scorer password reset');

        // old rejected
        assert.equal(
            await savedUser.verifyPassword(oldPassword),
            false
        );

        console.log('PASS: Old password rejected');

        // check if new pass working
        assert.equal(
            await savedUser.verifyPassword(newPassword),
            true
        );

        console.log('PASS: New password works');

        // pass hash hidden
        assert.ok(!('passwordHash' in scorer.toJSON()));

        console.log('PASS: Password hash hidden');

        // admin pass reset
        savedUser.role = 'admin';

        await resetPassword(id, {
            password: 'AdminPassword789',
        });

        assert.equal(
            await savedUser.verifyPassword('AdminPassword789'),
            true
        );

        assert.equal(savedUser.role, 'admin');

        console.log('PASS: Admin password reset');

        // viewer pass reset
        savedUser.role = 'viewer';
        savedUser.passwordHash = undefined;

        await assert.rejects(
            () => resetPassword(id, {
                password: newPassword,
            }),
            {
                status: 400,
                code: 'PASSWORD_RESET_NOT_ALLOWED',
            }
        );

        console.log('PASS: Viewer password reset rejected');

        // short pass
        await assert.rejects(
            () => resetPassword(id, {
                password: '123',
            }),
            { name: 'ZodError' }
        );

        console.log('PASS: Short password rejected');

        // missing pass
        await assert.rejects(
            () => resetPassword(id, {}),
            { name: 'ZodError' }
        );

        console.log('PASS: Missing password rejected');

        // reject unknown
        await assert.rejects(
            () => resetPassword(id, {
                password: newPassword,
                role: 'admin',
            }),
            { name: 'ZodError' }
        );

        console.log('PASS: Unknown fields rejected');

        // account not in db
        await assert.rejects(
            () => resetPassword('000000000000000000000000', {
                password: newPassword,
            }),
            {
                status: 404,
                code: 'NOT_FOUND',
            }
        );

        console.log('PASS: Nonexistent account handled');

        console.log('All password reset unit tests passed!');

    } catch (error) {
        console.error('Test failed:', error);
        process.exitCode = 1;
    } finally {
        User.findById = originalFindById;
        User.findOneAndUpdate = originalUpdate;
    }
}

test();