import assert from 'node:assert/strict'
import {User} from '../../src/models/User.js'
import {createScorer} from '../../src/services/adminService.js'


async function test(){
    const originalCreate = User.create;
    const originalFindById = User.findById;

    let savedUser;

    try{
        User.create = async (data) =>{
            savedUser = new User(data);
            await savedUser.validate();
            return savedUser;
        }
        User.findById = (id) =>({
            select: async () => savedUser?.id === id ? savedUser : null,
        })

        const testData = {
            name: 'Test Scorer',
            email: 'TestScorer@example.com',
            password: 'TestPassword123',
        }

        const scorer = await createScorer(testData)

        assert.equal(scorer.role, 'scorer');
        assert.equal(scorer.email, 'testscorer@example.com')

        console.log('PASS: scorer created successfully')

        // hashing
        assert.notEqual(savedUser.passwordHash, testData.password);

        assert.equal(
            await savedUser.verifyPassword(testData.password),
            true
        );
        console.log('PASS: Password hashed correctly')

        assert.ok(!('passwordHash' in scorer.toJSON()));
        console.log('PASS: Password hash hidden');

        // ÷invalid email
        await assert.rejects(
            ()=> createScorer({
                ...testData,
                email: 'invalid-email',
            }),
            {name: 'ZodError'}
        );

        console.log('PASS: Invalid email rejected');

        // small password
        await assert.rejects(
            ()=> createScorer({
                ...testData,
                password: 123,
            }),
            { name: 'ZodError' }
        );
        console.log('PASS: Short password rejected');

        // ÷no password
        await assert.rejects(
            ()=> createScorer({
                name: 'Test Scorer',
                email: 'test@example.com'
            }),
            { name: 'ZodError' }
        )
        console.log('PASS: Missing password rejected');

        // create admin
        await assert.rejects(
            ()=> createScorer({
                ...testData,
                role: 'admin',
            }),
            { name: 'ZodError' }
        );

        console.log('PASS: Admin creation denied')

        // no name
        await assert.rejects(
            () => createScorer({
                ...testData,
                name: '   '
            }),
            { name: 'ZodError' }
        );

        console.log('PASS:Empty name rejected');
        await assert.rejects(
            () => createScorer({
                name: 'Test Scorer',
                email: 'whitespace@example.com',
                password: ' '.repeat(12),
            }),
            { name: 'ZodError' }
        );

        console.log('PASS: Whitespace-only password rejected');

        await assert.rejects(
            () => createScorer({
                name: 'Test Scorer',
                email: 'longpassword@example.com',
                password: 'A'.repeat(201),
            }),
            { name: 'ZodError' }
        );

        console.log('PASS: Password exceeding 200 characters rejected');
        console.log('All scorer unit tests passed!');
    } catch (error) {
        console.error('Test failed:', error.message);
        process.exitCode = 1;
    } finally {
        User.create = originalCreate;
        User.findById = originalFindById;
    }
}

test()