export const ROLES = Object.freeze({
    ADMIN: 'admin',
    SCORER: 'scorer',
    CAPTAIN: 'captain',
    VIEWER: 'viewer',
});

export const ROLE_LIST = Object.values(ROLES);

export const PRIVILEGED_ROLES = [ROLES.ADMIN, ROLES.SCORER, ROLES.CAPTAIN];
export const EVENT_STATUS = Object.freeze({
    DRAFT: 'draft',
    OPEN: 'open',
    CLOSED: 'closed',
    COMPLETED: 'completed',
});

export const EVENT_STATUS_LIST = Object.values(EVENT_STATUS);

export const SCORE_MODES = Object.freeze({
    GOALS: 'goals',
    RUNS: 'runs',
    SETS: 'sets',
    POINTS: 'points',
});

export const SCORE_MODE_LIST = Object.values(SCORE_MODES);