import { Router } from 'express';
import departments from './departments.js';
import auth from './auth.js';

const router = Router();

router.use('/departments', departments);
router.use('/auth', auth);

export default router;