import {User} from '../models/User.js';
import {AppError} from '../utils/AppError.js'
import {z} from 'zod';
import {ROLES} from '../config/constants.js'

const createScorerSchema = z.object({
    name: z.string().trim().min(1).max(100),
    email: z.string()
        .trim()
        .email()
        .transform((v)=> v.toLowerCase()),
    password: z.string()
        .min(10, 'Password must be at least 10 characters')
        .max(200, 'Password must be at most 200 characters')
        .regex(/\S/, 'Password cannot contain only whitespace'),
}).strict()

const changeRoleSchema = z.discriminatedUnion('role', [
    z.object({
        role: z.literal(ROLES.SCORER),
        password: z.string()
            .min(10, 'Password must be at least 10 characters')
            .max(200, 'Password must be at most 200 characters')
            .regex(/\S/, 'Password cannot contain only whitespace'),
    }).strict(),

    z.object({
        role: z.literal(ROLES.VIEWER),
    }).strict(),
]);

const resetPasswordSchema = z.object({
    password: z.string()
        .min(10, 'Password must be atleast 10 characters')
        .max(200, 'Password must be at most 200 characters')
        .regex(/\S/, 'Password cannot contain only whitespace'),
}).strict()

export async function listUsers() {
    const users = await User.find()
        .select('name email role picture createdAt updatedAt')
        .sort({ name: 1 });

    return users;
}

export async function getUserById(id){
    const user = await User.findById(id)
        .select('name email role picture createdAt updatedAt')

    if (!user) {
        throw new AppError(
            404,
            'NOT_FOUND',
            'User not found'
        )
    }
    return user;
}

export async function createScorer(data){
    const { name, email, password} = createScorerSchema.parse(data);
    const passwordHash = await User.hashPassword(password);

    const user = await User.create({
        name,
        email,
        passwordHash,
        role: ROLES.SCORER,
    })
    return getUserById(user.id)
}

export async function changeUserRole(id, data){
    const { role, password } = changeRoleSchema.parse(data);
    const user = await getUserById(id);

    if(user.role === role){
        throw new AppError(
            400,
            'SAME_ROLE',
            'User already has this role'
        )
    }

    if (![ROLES.VIEWER, ROLES.SCORER].includes(user.role)){
        throw new AppError(
            403,
            'ROLE_CHANGE_FORBIDDEN',
            'Only viewer and scorer roles can be changed'
        )
    }

    let update;
    if(role === ROLES.SCORER){
        const passwordHash = await User.hashPassword(password);
        update = {
            $set: {
                role: ROLES.SCORER,
                passwordHash,
            },
        }
    } else{
        update = {
            $set: {
                role: ROLES.VIEWER,
            },
            $unset: {
                passwordHash: 1,
            },
        };
    }

    const updateUser = await User.findOneAndUpdate(
        { _id: id, role: user.role },
        update,
        { returnDocument: 'after', runValidators: true}
    ).select('name email role picture createdAt updatedAt');

    if(!updateUser){
        throw new AppError(
            409,
            'ROLE_CHANGE_CONFLICT',
            'Account changed during the update'
        );
    }

    return updateUser;
}

export async function resetPassword(id, data) {
    const { password } = resetPasswordSchema.parse(data)
    const user = await getUserById(id)

    if(![ROLES.ADMIN, ROLES.SCORER].includes(user.role)){
        throw new AppError(
            400,
            'PASSWORD_RESET_NOT_ALLOWED',
            'Only admin and scorer passwords can be reset'
        );
    }
    const passwordHash = await User.hashPassword(password)
    const updateUser = await User.findOneAndUpdate(
        {
            _id: id,
            role: user.role,
        },
        {
            $set: { passwordHash}
        },
        {
            returnDocument: 'after',
            runValidators: true,
        }
    ).select('name email role picture createdAt updatedAt')

    if(!updateUser){
        throw new AppError(
            409,
            'PASSWORD_RESET_CONFLICT',
            'Account changed during password reset'
        )
    }
    return updateUser;
}