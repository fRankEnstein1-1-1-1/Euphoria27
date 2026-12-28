import { Match } from '../models/Match.js';
import { getLeaderboard } from './pointsService.js';
import { createCache } from '../utils/cache.js';
import { MATCH_STATUS } from '../config/constants.js';

const list = (status, sort, limit) =>
    Match.find({ status }).select('-history').sort(sort).limit(limit);

async function loadSnapshot() {
    console.log('Snapshot read from database');
    const [leaderboard, live, recent, upcoming] = await Promise.all([
        getLeaderboard(),
        list(MATCH_STATUS.LIVE, { startsAt: 1 }, 50),
        list(MATCH_STATUS.COMPLETED, { updatedAt: -1 }, 10),
        list(MATCH_STATUS.SCHEDULED, { startsAt: 1 }, 10),
    ]);

    return { leaderboard, live, recent, upcoming };
}

export const snapshotCache = createCache(loadSnapshot, 60_000);
