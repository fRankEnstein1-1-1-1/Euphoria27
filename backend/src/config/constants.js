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

export const MATCH_STATUS = Object.freeze({
    SCHEDULED: 'scheduled',
    LIVE: 'live',
    COMPLETED: 'completed',
});

export const MATCH_STATUS_LIST = Object.values(MATCH_STATUS);

export const SIDES = Object.freeze({
    A: 'A',
    B: 'B',
});

export const SIDE_LIST = Object.values(SIDES);

export const SCORING_STATUS = Object.freeze({
    PENDING: 'pending',
    SCORED: 'scored',
});

export const SCORING_STATUS_LIST = Object.values(SCORING_STATUS);

export const RESULT_METHOD = Object.freeze({
    SCORE: 'score',
    MANUAL: 'manual',
});

export const RESULT_METHOD_LIST = Object.values(RESULT_METHOD);

export const MATCH_FORMAT = Object.freeze({
    KNOCKOUT: 'knockout',
    LEAGUE: 'league',
});

export const MATCH_FORMAT_LIST = Object.values(MATCH_FORMAT);

export const LEAGUE_STAGE = Object.freeze({
    LEAGUE: 'league',
    SUPER_FOUR: 'super4',
    FINAL: 'final',
});

export const LEAGUE_STAGE_LIST = Object.values(LEAGUE_STAGE);