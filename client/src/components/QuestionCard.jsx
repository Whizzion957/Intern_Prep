import { memo } from 'react';
import { roleNames, roundSummary } from '../utils/experience';
import { seasonLabel } from '../utils/placements';
import Link from './TrackLink';
import { QuestionLogo, QuestionPreview } from './QuestionPreview';
import { isTrack, TRACKS } from '../utils/tracks';
import './QuestionCard.css';

const QuestionCard = ({ question, onDelete, showActions = true, isVisited = false }) => {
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
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];

    const { placement } = question;
    const company = question.company || {};

    return (
        <article className={`question-card card ${isVisited ? 'visited' : ''}`}>
            <div className="question-card-header">
                <div className="company-info">
                    <QuestionLogo company={company} />
                    <div className="company-details">
                        <h3 className="question-card-name">
                            {company.name}
                            {question.questionNumber && (
                                <span className="question-number">#{question.questionNumber}</span>
                            )}
                        </h3>
                        <span className="question-date">
                            {placement ? (question.assessment?.year ?? seasonLabel(placement.season)) : monthNames[question.month - 1] + ' ' + question.year}
                        </span>
                    </div>
                </div>
                {isVisited && (
                    <span className="visited-badge" title="You've viewed this question">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                        </svg>
                    </span>
                )}
            </div>
            <div className="question-badges">
                {isTrack(question.track) && <span className="badge badge-info">{TRACKS[question.track].label}</span>}
                {question.assessment ? <span className="badge badge-primary oa-badge">Shared OA</span>
                    : placement ? <span className="badge badge-primary">{roundSummary(placement.rounds)}</span>
                    : getTypeBadge(question.type, question.otherType)}
            </div>

            <Link to={`/questions/${question._id}${question.itemId ? "#item-" + question.itemId : ""}`} className="question-card-content">
                {placement && <span className="experience-summary" title={roleNames(placement.roles)}>{roleNames(placement.roles)}</span>}
                <QuestionPreview preview={question.previewText} html={question.question || placement?.rounds.find(round => round.question)?.question} />
            </Link>

            <div className="question-card-footer">
                <div className="question-meta">
                    <span className="meta-text">
                        Added {new Date(question.createdAt).toLocaleDateString()}
                    </span>
                    {question.assessment && question.itemCount > 0 && <span>{question.itemCount} {question.itemCount === 1 ? 'experience' : 'experiences'}</span>}
                    {!question.assessment && question.owner?.fullName && (
                        <span className="question-card-owner">
                            by {question.owner.fullName}
                        </span>
                    )}
                </div>

                {showActions && !question.assessment && (
                    <div className="question-actions">
                        <Link
                            to={`/questions/${question._id}/edit`}
                            className="btn btn-ghost btn-sm"
                            title="Edit"
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                        </Link>
                        <button
                            className="btn btn-ghost btn-sm text-error"
                            onClick={() => onDelete?.(question)}
                            title="Delete"
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            </svg>
                        </button>
                    </div>
                )}
            </div>
        </article>
    );
};

export default memo(QuestionCard);
