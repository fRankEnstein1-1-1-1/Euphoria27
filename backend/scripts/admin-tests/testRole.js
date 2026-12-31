import assert from 'node:assert/strict'
import { User } from "../../src/models/User.js"
import { changeUserRole } from '../../src/services/adminService.js'

async function test(){
    const originalFindById = User.findById;
    const originalUpdate = User.findOneAndUpdate;

    let savedUser = new User({
        name: 'Test User',
        email: 'testuser@example.com',
        role: 'viewer',
    });

    try {
        User.findById = (id) =>({
            select: async () => savedUser.id === id ? savedUser : null,
        })

        // mock update
        User.findOneAndUpdate = (filter, update) => ({
            select: async () => {
                if (
                    savedUser.id !== filter._id || savedUser.role !== filter.role
                ) {
                    return null;
                }

                if (update.$set){
                    Object.assign(savedUser, update.$set)
                }

                if (update.$unset?.passwordHash){
                    savedUser.passwordHash = undefined;
                }
                return savedUser;
            }
        })
        const id = savedUser.id
        // promote viewer to scorer
        const scorer = await changeUserRole(id, {
            role: 'scorer',
            password: 'TestPassword123',
        });
        assert.equal(scorer.role, 'scorer');
        console.log('PASS: Viewer promoted to scorer')

        // pass hash verificn
        assert.ok(savedUser.passwordHash);
        assert.equal(
            await savedUser.verifyPassword('TestPassword123'),
            true
        );
        console.log('PASS: Password hashed correctly');

        await assert.rejects(
            () => changeUserRole(id, {
                role: 'scorer',
                password: '123',
            }),
            { name: 'ZodError' }
        );

        console.log('PASS: Short password rejected');

        // correct hashing passowrd
        assert.ok(!('passwordHash' in scorer.toJSON()))
        console.log('PASS: Password hash hidden');

        // same role rejected
        await assert.rejects(
            () => changeUserRole(id, {
                role: 'scorer',
                password: 'TestPassword123',
            }),
            { code: 'SAME_ROLE' }
        );
        console.log("PASS: Same role rejected");

        // demotion
        const viewer = await changeUserRole(id, {
            role: 'viewer'
        });
        assert.equal(viewer.role, 'viewer');
        console.log("PASS: Scorer demoted to viewer");

        // password removed
        assert.equal(savedUser.passwordHash, undefined);
        console.log('PASS: Password removed');

        // promotion w/o pass
        await assert.rejects(
            ()=> changeUserRole(id, {
                role: 'scorer'
            }),
            { name: 'ZodError' }
        )

        console.log('PASS: Missing password rejected');

        // admin promotion attempt
        await assert.rejects(
            () => changeUserRole(id, {
                role: 'admin'
            }),
            { name: 'ZodError' }
        );
        console.log('PASS: Admin promotion rejected');

        // attempting to demote admin as viewer
        savedUser.role = 'admin';
        await assert.rejects(
            () => changeUserRole(id, {
                role: 'viewer',
            }),
            { code: 'ROLE_CHANGE_FORBIDDEN' }
        );

        console.log('PASS: Existing admin protected');

        // non existent acc
        await assert.rejects(
            ()=> changeUserRole('00000000000000000000000000000', {
                role: 'viewer',
            },
            { status: 404, code: 'NOT_FOUND'}
        ))

        console.log('PASS: nonexistent account handled')
        console.log("All role change unit tests passed");

    } catch (error) {
        console.error('Test failed: ', error);
        process.exitCode = 1;
    } finally {
        User.findById = originalFindById;
        User.findOneAndUpdate = originalUpdate;
    }
}

test()