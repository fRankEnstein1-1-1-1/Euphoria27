import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js'
import { ROLES } from '../config/constants.js'
import { deleteUser } from '../services/deleteUser.js'
import { AppError } from '../utils/AppError.js'

import {
    listUsers,
    getUserById,
    createScorer,
    changeUserRole,
    resetPassword,
} from '../services/adminService.js'

const router = Router()

router.use(requireLogin, requireRole(ROLES.ADMIN))
router.get('/users', async (req, res) => {
    const users = await listUsers();
    res.json(users);
});

router.get('/users/:id', async (req, res) => {
    const user = await getUserById(req.params.id);
    res.json(user);
});

router.post('/users/scorers', async (req, res) => {
    const user = await createScorer(req.body);
    res.status(201).json(user);
});

router.patch('/users/:id/role', async (req, res) => {
    const user = await changeUserRole(req.params.id, req.body);
    res.json(user);
});

router.patch('/users/:id/password', async (req, res) => {
    const user = await resetPassword(req.params.id, req.body);
    res.json(user);
});

router.delete('/users/:id', async (req, res) => {
    if (req.params.id === req.user.id) {
        throw new AppError(400, 'CANNOT_DELETE_SELF', 'You cannot delete your own account')
    }
    await deleteUser(req.params.id)
    res.status(204).send()
})

export default router;
