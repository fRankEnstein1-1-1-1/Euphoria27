import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_ENV === 'production') throw new Error('Tests are blocked in production');

const tests = [
    'e2eTest',
    'admin-tests/testScorer',
    'admin-tests/testRole',
    'admin-tests/testRePass',
    'admin-tests/testSnapshot',
    'admin-tests/testDelete',
    'admin-tests/testIntegration',
    'admin-tests/testDeleteIntegration',
    'admin-tests/testMatchIntegration',
    'admin-tests/testFinishMatch',
    'admin-tests/testConcurrency',
];

const env = {
    ...process.env,
    ADMIN_TEST_DB: process.env.ADMIN_TEST_DB || 'euphoria_test_final',
};

const failed = tests.filter((name) => {
    console.log(`\n========== ${name} ==========`);
    const result = spawnSync(process.execPath, [`scripts/${name}.js`], {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        env,
        stdio: 'inherit',
        timeout: 180_000,
    });
    return result.status !== 0;
});

console.log(`\n${tests.length - failed.length} of ${tests.length} test files passed`);
for (const name of failed) console.log(' -', name);
process.exitCode = failed.length ? 1 : 0;