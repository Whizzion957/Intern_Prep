import { roleNames, roundRoles, roundSummary } from '../utils/experience';
import { seasonLabel } from '../utils/placements';
import QuestionText from './QuestionText';
import { SharedOA, LinkedOA } from './SharedOA';
import { RoundHeading } from './RoundNavigation';
import { TRACKS, isTrack } from '../utils/tracks';
import { questionPreviewText } from '../utils/sanitize';

const getInitials = (name) => {
    if (!name) return '?';
    return name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
};

const getTypeBadge = (type, otherType) => {
    switch (type) {
        case 'interview':
            return <span className="badge badge-primary">Interview</span>;
        case 'oa':
            return <span className="badge badge-info">Online Assessment</span>;
        case 'others':
            return <span className="badge badge-warning">{otherType || 'Others'}</span>;
        default:
            return null;
    }
};

const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

export default function QuestionBody({ question, published = false }) {
    const { placement } = question;
    const hasSuggestions = Boolean(questionPreviewText(question.suggestions) || /<img\b/i.test(question.suggestions));
    return (
        <>
            <header className="question-header">
                <div className="question-detail-company">
                    <div className="question-detail-logo">
                        {question.company?.logo ? (
                            <img src={question.company.logo} alt={question.company.name} />
                        ) : (
                            <span>{getInitials(question.company?.name)}</span>
                        )}
                    </div>
                    <div className="question-detail-company-info">
                        <h1 className="question-detail-title">
                            <span className="question-detail-company-name">{question.company?.name || 'Choose a company'}</span>{' '}
                            {question.questionNumber && (
                                <span className="question-detail-number">#{question.questionNumber}</span>
                            )}
                        </h1>
                        <div className="question-detail-meta">
                            {placement ? <span className="badge badge-primary">{question.assessment ? 'Shared OA' : roundSummary(placement.rounds)}</span>
                                : getTypeBadge(question.type, question.otherType)}{' '}
                            {isTrack(question.track) && <span className="badge badge-info">{TRACKS[question.track].label}</span>}{' '}
                            <span className="question-detail-date">
                                {placement ? (question.assessment?.year ?? seasonLabel(placement.season)) : monthNames[question.month - 1] + ' ' + question.year}
                            </span>
                        </div>
                    </div>
                </div>
            </header>

            {question.assessment ? <SharedOA id={question._id} /> : placement ? <>
                <div className="experience-role-list">{roleNames(placement.roles)}</div>
                {placement.rounds.map((round, index) => (
                    <section className="question-content experience-section" key={index}
                        id={published ? 'round-' + (index + 1) : undefined} tabIndex={published ? -1 : undefined}>
                        <RoundHeading round={round} number={index + 1} published={published} />
                        <p>{roundRoles(placement, round)}{round.year && ' · ' + monthNames[round.month - 1] + ' ' + round.year}</p>
                        {round.assessmentId ? <LinkedOA id={round.assessmentId} />
                            : <QuestionText className="question-text" html={round.question} />}
                    </section>
                ))}
            </> : <section className="question-content">
                <h2>Question</h2>
                <QuestionText className="question-text" html={question.question} />
            </section>}

            {hasSuggestions && (
                <section className="suggestions-content" id={published && placement ? 'suggestions' : undefined} tabIndex={-1}>
                    <h2>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                        </svg>
                        Suggestions & Tips
                    </h2>
                    <QuestionText className="suggestions-text" html={question.suggestions} />
                </section>
            )}
        </>
    );
}
