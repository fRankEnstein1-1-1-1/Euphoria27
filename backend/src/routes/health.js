import { Router } from 'express';
import { dbState } from '../config/db.js';

const router = Router();

router.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        db: dbState(),
        uptimeSeconds: Math.round(process.uptime()),
    });
});

export default router;