import { Notification } from '../models/Notification.js';
import { LEAGUE_STAGE } from '../config/constants.js';

export async function notifyResult(match, session) {
    const winner = match[`side${match.winnerSide}`];
    const { sideA, sideB, sport } = match;
    const isFinal = match.stage === LEAGUE_STAGE.FINAL || match.round === 'Final';

    await Notification.create(
        [
            {
                type: isFinal ? 'final' : 'result',
                title: isFinal
                    ? `${winner.teamName} won the ${sport} final`
                    : `${sport}: ${winner.teamName} won`,
                message: `${sideA.teamName} ${sideA.score} - ${sideB.score} ${sideB.teamName}`,
                link: `/matches/${match.id}`,
            },
        ],
        { session },
    );
}

export const latestNotifications = (limit) =>
    Notification.find().sort({ createdAt: -1 }).limit(limit);