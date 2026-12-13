export const roleNames = roles => roles.map(role => role.name).join(' · ');
export const roundRoles = (placement, round) => roleNames(placement.roles.filter(role => round.roleKeys.includes(role.key)));
export const hasType = (question, type) => question.placement
    ? question.placement.rounds.some(round => !round.assessmentId && round.type === type) : question.type === type;

export function roundSummary(rounds) {
    const labels = { oa: 'OA', interview: 'Interview', others: 'Other' };
    return [...new Set(rounds.map(round => round.type))].map(type => {
        const count = rounds.filter(round => round.type === type).length;
        return count === 1 ? labels[type] : count + ' ' + labels[type] + (type === 'others' ? '' : 's');
    }).join(' · ');
}

export function stageType(stage) {
    if (/interview/i.test(stage)) return 'interview';
    if (/online assessment|^oa\b/i.test(stage)) return 'oa';
    return 'others';
}

export function makeRound(id) {
    return { id, type: 'interview', stage: 'Interview', roleKeys: null, question: '' };
}

export function buildPlacement(season, roles, rounds) {
    const keys = roles.map(role => role.key);
    return {
        season, roles: roles.map(({ key, name }) => ({ key, name })),
        rounds: rounds.map(({ type, stage, roleKeys, month, year, question, assessmentId }) => ({
            type, stage: stage.trim(), roleKeys: roleKeys ?? keys, month, year, ...(assessmentId ? { assessmentId } : { question }),
        })),
    };
}
