import { Router } from 'express';
import departments from './departments.js';
import auth from './auth.js';
import teams from './teams.js';
import matches from './matches.js';

const router = Router();

router.use('/departments', departments);
router.use('/events/:eventId/teams', teams);
router.use('/auth', auth);

router.use('/matches', matches);

export default router;