import 'dotenv/config';

export function getTestDatabase() {
    const database = process.env.ADMIN_TEST_DB;

    if (!database) {
        throw new Error(
            'ADMIN_TEST_DB must be configured before running integration tests'
        );
    }

    if (!/^euphoria_test_[a-z0-9_]{1,24}$/.test(database)) {
        throw new Error(
            'Testing database must follow the format euphoria_test_<name>'
        );
    }

    return database;
}