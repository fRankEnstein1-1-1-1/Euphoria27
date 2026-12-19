import { Router } from 'express';
import departments from './departments.js';

const router = Router();

router.use('/departments', departments);

export default router;