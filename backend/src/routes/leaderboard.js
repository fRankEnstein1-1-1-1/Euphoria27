import { Router } from 'express';
import { snapshotCache } from '../services/snapshotService.js';
import { recalculateTotals, getLeaderboard } from '../services/pointsService.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.get('/snapshot', async (req, res) => {
    const { body, etag } = await snapshotCache.get();
    res.set({ ETag: etag, 'Cache-Control': 'no-cache' });
    res.type('json').send(body);
});

router.get('/leaderboard', async (req, res) => {
    const { body } = await snapshotCache.get();
    res.json(JSON.parse(body).leaderboard);
});

router.post(
    '/leaderboard/recalculate',
    requireLogin,
    requireRole(ROLES.ADMIN),
    async (req, res) => {
        await recalculateTotals();
        res.json(await getLeaderboard());
    },
);

export default router;