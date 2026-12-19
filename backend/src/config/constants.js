export const ROLES = Object.freeze({
    ADMIN: 'admin',
    SCORER: 'scorer',
    CAPTAIN: 'captain',
    VIEWER: 'viewer',
});

export const ROLE_LIST = Object.values(ROLES);

export const PRIVILEGED_ROLES = [ROLES.ADMIN, ROLES.SCORER, ROLES.CAPTAIN];