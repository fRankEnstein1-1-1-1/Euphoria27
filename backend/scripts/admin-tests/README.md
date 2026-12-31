# Admin Management Tests

Automated tests for the Euphoria admin-management APIs, account services, historical snapshots and match integration.

## Requirements

- Node.js and existing backend dependencies
- MongoDB Atlas or a replica set supporting transactions
- MONGO configured in the backend environment

## Configuration

Run all commands from the backend directory.

Set a dedicated testing database before running integration tests.

```bash
export ADMIN_TEST_DB=euphoria_test_yourname
```

The database name must follow the `euphoria_test_<name>` format.
Use a separate database for each developer.

Never use a production or shared application database.

## Test coverage

| Script | Coverage |
|---|---|
| testScorer.js | Scorer creation and input validation |
| testRole.js | Role transitions and restrictions |
| testRePass.js | Password reset and validation |
| testSnapshot.js | Historical identity preservation |
| testDelete.js | Account deletion unit tests |
| testIntegration.js | Database operations and password verification |
| testDeleteIntegration.js | Permanent deletion and transaction rollback |
| testMatchIntegration.js | Scorer assignment and live scoring |
| testFinishMatch.js | Match completion, points and progression |
| testConcurrency.js | Concurrent account deletion and scoring |

## Run all tests

```bash
(
for test in testScorer testRole testRePass testSnapshot testDelete testIntegration testDeleteIntegration testMatchIntegration testFinishMatch testConcurrency; do
    echo "Running $test"
    node "scripts/admin-tests/$test.js" || exit 1
done
echo 'ALL ADMIN MANAGEMENT TESTS PASSED!'
)
```

## Run an individual test

```bash
node scripts/admin-tests/testScorer.js
```

## Database safety

- Integration tests use the configured testing database.
- Temporary records are created for testing.
- Cleanup targets test-generated records.
- Transaction rollback behaviour is verified.
- No database credentials are included in the test scripts.