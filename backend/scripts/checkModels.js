import mongoose from 'mongoose';
import { Department } from '../src/models/Department.js';
import { Match } from '../src/models/Match.js';

const id = () => new mongoose.Types.ObjectId();
let failed = 0;

async function run(doc) {
    try {
        await doc.validate();
        return null;
    } catch (err) {
        return err;
    }
}

function check(name, ok) {
    if (!ok) failed += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
}

const base = () => ({
    category: 'FA',
    sport: 'Cricket',
    round: 'Quarter-final',
    matchNumber: 1,
    startsAt: new Date('2026-12-28T10:30:00+05:30'),
    endsAt: new Date('2026-12-28T11:30:00+05:30'),
    sideA: { teamName: 'Strikers', departmentCode: ' cse ' },
    sideB: { teamName: 'Titans', departmentCode: 'IT' },
});

const dept = new Department({ name: 'Computer Science', code: 'cse' });
check('department totalPoints defaults to 0', dept.totalPoints === 0);

const valid = new Match(base());
check('first-round match is valid', (await run(valid)) === null);
check('department code is trimmed and uppercased', valid.sideA.departmentCode === 'CSE');
check('status defaults to scheduled', valid.status === 'scheduled');
check('scoringStatus defaults to pending', valid.scoringStatus === 'pending');
check('scores default to 0', valid.sideA.score === 0 && valid.sideB.score === 0);
check('day is 2026-12-28', valid.day === '2026-12-28');

const late = new Match({ ...base(), startsAt: new Date('2026-12-28T20:00:00Z'), endsAt: undefined });
await run(late);
check('late evening UTC lands on the next day in India', late.day === '2026-12-29');

const placeholder = new Match({
    ...base(),
    round: 'Final',
    sideA: { label: 'Winner of Match 5' },
    sideB: { label: 'Winner of Match 6' },
});
check('later round with empty sides is valid', (await run(placeholder)) === null);

const noWinner = new Match({ ...base(), status: 'completed' });
check('completed match without a winner is rejected', (await run(noWinner))?.errors.winnerSide !== undefined);

const winnerEmptySide = new Match({
    ...base(),
    sideB: { label: 'Winner of Match 2' },
    winnerSide: 'A',
});
check('winner on a match with an empty side is rejected', (await run(winnerEmptySide)) !== null);

const liveEmptySide = new Match({ ...base(), sideB: { label: 'Winner of Match 2' }, status: 'live' });
check('live match with an empty side is rejected', (await run(liveEmptySide)) !== null);

const goodResult = new Match({ ...base(), status: 'completed', winnerSide: 'A', winnerDecidedBy: 'score' });
check('completed match with a winner is valid', (await run(goodResult)) === null);

const badTimes = new Match({ ...base(), endsAt: new Date('2026-12-28T09:00:00+05:30') });
check('end before start is rejected', (await run(badTimes))?.errors.endsAt !== undefined);

const halfLink = new Match({ ...base(), nextMatchId: id() });
check('nextMatchId without nextSlot is rejected', (await run(halfLink))?.errors.nextSlot !== undefined);

const fullLink = new Match({ ...base(), nextMatchId: id(), nextSlot: 'B' });
check('nextMatchId with nextSlot is valid', (await run(fullLink)) === null);

const negative = new Match({ ...base(), sideA: { teamName: 'X', departmentCode: 'CSE', score: -1 } });
check('negative score is rejected', (await run(negative)) !== null);

const noSport = new Match({ ...base(), sport: undefined });
check('missing sport is rejected', (await run(noSport))?.errors.sport !== undefined);

const noStart = new Match({ ...base(), startsAt: undefined });
check('missing start time is rejected', (await run(noStart))?.errors.startsAt !== undefined);

const badStatus = new Match({ ...base(), status: 'paused' });
check('unknown status is rejected', (await run(badStatus))?.errors.status !== undefined);

const json = valid.toJSON();
check('JSON output has id and no __v', typeof json.id === 'string' && json.__v === undefined && json._id === undefined);

console.log(failed === 0 ? '\nALL CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
process.exitCode = failed === 0 ? 0 : 1;