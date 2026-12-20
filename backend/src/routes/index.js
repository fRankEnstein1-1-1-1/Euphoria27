import { Router } from 'express';
import departments from './departments.js';
import auth from './auth.js';
import teams from './teams.js';
const router = Router();

router.use('/departments', departments);
router.use('/events/:eventId/teams', teams);
router.use('/auth', auth);

export default router;