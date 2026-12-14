import { roundSummary } from '../utils/experience';
import { seasonLabel } from '../utils/placements';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context';
import TrackLink from '../components/TrackLink';
import { questionAPI } from '../services/api';
import { QuestionLogo, QuestionPreview } from '../components/QuestionPreview';
import { getRememberedTrack, getTrack, TRACKS } from '../utils/tracks';
import './Dashboard.css';

const ACTIONS = {
    internship: [
        { to: '/questions', title: 'Internship questions' },
        { to: '/companies', title: 'Internship companies' },
        { to: '/resources', title: 'Prep resources' },
    ],
    placement: [
        { to: '/companies', title: 'Placement companies' },
        { to: '/questions', title: 'Placement questions' },
        { to: '/resources', title: 'Prep resources' },
    ],
};

const shortcutIcons = {
    '/questions': 'M4 4h16v13H9l-5 4z M9 9a3 3 0 1 1 4 2.83L12 12.5 M12 15h.01',
    '/companies': 'M3 21h18 M5 21V3h10v18 M15 9h4v12 M9 7h2 M9 11h2 M9 15h2',
    '/resources': 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
};

function PrepCard({ to, title, scoped = false }) {
    const CardLink = scoped ? TrackLink : Link;

    return (
        <CardLink to={to} className={`dashboard-action dashboard-action-${to.slice(1)}`}>
            {shortcutIcons[to] && (
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={shortcutIcons[to]} />
                </svg>
            )}
            <span>{title}</span>
            <span className="dashboard-action-arrow" aria-hidden="true">→</span>
        </CardLink>
    );
}

function TrackDashboard({ track }) {
    const { user } = useAuth();
    const recent = useQuery({
        queryKey: ['dashboard-question-summary', user._id, track],
        queryFn: async ({ signal }) => (await questionAPI.getAll({ track, limit: 3, view: 'preview' }, signal)).data,
    });
    const submissions = useQuery({
        queryKey: ['dashboard-submissions', user._id, track],
        queryFn: async ({ signal }) => (await questionAPI.getMySubmissionsCount({ track }, signal)).data.count,
    });

    const questionCount = recent.data?.pagination.total;

    return (
        <div className="dashboard">
            <header className="dashboard-header">
                <h1>{TRACKS[track].label}</h1>
                <TrackLink to="/add" className="btn btn-primary">Add a question</TrackLink>
            </header>

            <nav className="dashboard-actions" aria-label="Preparation shortcuts">
                {ACTIONS[track].map((action) => <PrepCard key={action.to} {...action} scoped />)}
            </nav>

            <section key={track} className="dashboard-recent" aria-labelledby="dashboard-recent-heading">
                <div className="dashboard-recent-header">
                    <h2 id="dashboard-recent-heading">Recent questions</h2>
                    <TrackLink to="/questions" className="btn btn-ghost btn-sm">View questions</TrackLink>
                </div>

                <p className="dashboard-activity" aria-live="polite" aria-busy={recent.isPending || submissions.isPending}>
                    <span><strong>{questionCount ?? '—'}</strong> {questionCount === 1 ? 'question' : 'questions'}</span>{' '}
                    <span aria-hidden="true">·</span>{' '}
                    <span><strong>{submissions.data ?? '—'}</strong> submitted by you</span>
                </p>

                {recent.isPending && <div className="skeleton dashboard-recent-loading" aria-hidden="true" />}
                {recent.isError && !recent.data && <p className="dashboard-recent-message">Recent questions couldn’t load.</p>}
                {recent.data?.questions.length === 0 && <p className="dashboard-recent-message">No questions yet.</p>}

                {recent.data?.questions.length > 0 && (
                    <ul className="dashboard-recent-list">
                        {recent.data.questions.map((question) => (
                            <li key={question._id}>
                                <TrackLink to={'/questions/' + question._id} className="dashboard-recent-item">
                                    <QuestionLogo company={question.company} />
                                    <span className="dashboard-recent-company">{question.company?.name || 'Unknown company'}</span>
                                    <span className="dashboard-recent-meta">
                                        <span className="dashboard-recent-type">
                                            {question.assessment ? 'Shared OA' : question.placement ? roundSummary(question.placement.rounds) : question.type === 'oa' ? 'OA' : question.type === 'interview' ? 'Interview' : question.otherType || 'Other'}
                                        </span>{' '}
                                        {question.year != null && <span className="dashboard-recent-year">{question.placement ? (question.assessment?.year ?? seasonLabel(question.placement.season)) : question.year}</span>}
                                    </span>
                                    <QuestionPreview preview={question.previewText} html={question.question} />
                                </TrackLink>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}

export default function Dashboard() {
    const track = getTrack(useLocation());
    if (track) return <TrackDashboard track={track} />;

    const rememberedTrack = getRememberedTrack();
    if (rememberedTrack) return <Navigate to={TRACKS[rememberedTrack].home} replace />;

    return (
        <div className="dashboard">
            <header className="dashboard-header">
                <h1>What are you preparing for?</h1>
            </header>
            <nav className="dashboard-actions" aria-label="Preparation tracks">
                <PrepCard to="/internships" title="Internships" />
                <PrepCard to="/placements" title="Placements" />
            </nav>
        </div>
    );
}

