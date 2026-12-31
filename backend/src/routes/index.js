import { Router } from 'express';
import departments from './departments.js';
import auth from './auth.js';
import teams from './teams.js';
import fixtures from './fixtures.js';
import matches from './matches.js';
import leaderboard from './leaderboard.js';
import notifications from './notifications.js';
import { snapshotCache } from '../services/snapshotService.js';
import admin from './admin.js'

const router = Router();

router.use((req, res, next) => {
    if (req.method !== 'GET' && req.path !== '/notifications/seen') {
        res.on('finish', () => {
            if (res.statusCode < 400) snapshotCache.invalidate();
        });
    }
    next();
});

router.use(leaderboard);
router.use('/departments', departments);
router.use('/events/:eventId/teams', teams);
router.use('/auth', auth);
router.use('/matches', matches);
router.use('/fixtures', fixtures);
router.use('/notifications', notifications);
router.use('/admin', admin)

export default router;
