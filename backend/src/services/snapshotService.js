import { Match } from '../models/Match.js';
import { getLeaderboard } from './pointsService.js';
import { latestNotifications } from './notificationService.js';
import { createCache } from '../utils/cache.js';
import { MATCH_STATUS } from '../config/constants.js';

const list = (status, sort, limit) =>
    Match.find({ status }).select('-history').sort(sort).limit(limit);

async function loadSnapshot() {
    const [leaderboard, live, recent, upcoming, notifications] = await Promise.all([
        getLeaderboard(),
        list(MATCH_STATUS.LIVE, { startsAt: 1 }, 50),
        list(MATCH_STATUS.COMPLETED, { updatedAt: -1 }, 10),
        list(MATCH_STATUS.SCHEDULED, { startsAt: 1 }, 10),
        latestNotifications(20),
    ]);

    return { leaderboard, live, recent, upcoming, notifications };
}

export const snapshotCache = createCache(loadSnapshot, 60_000);
