import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context';
import { reportAPI } from '../services/api';
import { affectedPage, contextLabel, statuses, types } from '../utils/reports';
import { TRACKS } from '../utils/tracks';
import TrackLink from '../components/TrackLink';
import { ReportDialog } from '../components/ReportButton';

function Review({ report }) {
    const client = useQueryClient();
    const [status, setStatus] = useState(report.status);
    const [response, setResponse] = useState(report.response || '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);
    const required = ['Resolved', 'Closed'].includes(status);

    async function submit(event) {
        event.preventDefault();
        if (saving) return;
        setError('');
        if (required && !response.trim()) {
            setError('Write a response before resolving or closing this report.');
            return;
        }
        setSaving(true);
        try {
            await reportAPI.update(report._id, { status, response });
            await client.invalidateQueries({ queryKey: ['reports'] });
            setSaved(true);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save. Try again.');
        } finally {
            setSaving(false);
        }
    }
    return <form className="report-form report-review" onSubmit={submit} onChange={() => setSaved(false)}>
        <label>Status
            <select className="form-input" value={status} disabled={saving} onChange={e => setStatus(e.target.value)}>
                {statuses.map(value => <option key={value}>{value}</option>)}
            </select>
        </label>
        <label>Response visible to the reporter{required && ' *'}
            <textarea className="form-input" required={required} maxLength={3000} rows={3} value={response}
                disabled={saving} onChange={e => setResponse(e.target.value)} />
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
            {saved && <span role="status">Saved</span>}
            <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Saving…' : 'Save update'}</button>
        </footer>
    </form>;
}

function ReportRow({ report, inbox }) {
    const { title, reference, createdAt, type, status, reporter, correction, response, reviewedBy } = report;
    const label = contextLabel(report);
    return <details className="report-row">
        <summary>
            <span className="report-overview">
                <small>{reference} · {new Date(createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</small>
                <strong>{title}</strong>
                <span>{[type, label].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="report-status" data-status={status}>{status}</span>
        </summary>
        <section>
            {inbox && <p>Reported by <strong>{reporter?.fullName || 'Deleted account'}</strong> {reporter?.enrollmentNumber || reporter?.email}</p>}
            <Link to={affectedPage(report)}>Open affected page ↗</Link>
            <div><strong>Description</strong><p>{report.description}</p></div>
            {correction && <div><strong>Suggested correction</strong><p>{correction}</p></div>}
            {inbox ? <>
                {reviewedBy && <small>Last reviewed by {reviewedBy.fullName}</small>}
                <Review report={report} />
            </> : response && <div className="report-context"><strong>Admin response</strong><p>{response}</p></div>}
        </section>
    </details>;
}

export default function Reports({ inbox = false }) {
    const { user, isAdmin } = useAuth();
    const [filters, setFilters] = useState({});
    const [page, setPage] = useState(1);
    const [reporting, setReporting] = useState(false);
    const { data, isError, refetch } = useQuery({
        queryKey: ['reports', user._id, inbox, filters, page],
        queryFn: async ({ signal }) => (await reportAPI.list(inbox, { ...filters, page }, signal)).data,
        enabled: !inbox || isAdmin,
    });
    if (inbox && !isAdmin) return <Navigate replace to="/reports" />;
    function filter(name, value) {
        setPage(1);
        setFilters(current => ({ ...current, [name]: value }));
    }
    const select = (key, placeholder, choices) => (
        <select className="form-input" aria-label={placeholder} value={filters[key] || ''} onChange={e => filter(key, e.target.value)}>
            <option value="">{placeholder}</option>
            {choices.map(value => <option key={value} value={value}>{key === 'track' ? TRACKS[value].label : value}</option>)}
        </select>
    );
    return <div className="reports-page">
        <header>
            <h1>{inbox ? 'Reports inbox' : 'My reports'}</h1>
            {isAdmin && <TrackLink className="btn btn-ghost" to={inbox ? '/reports' : '/reports/inbox'}>
                {inbox ? 'My reports' : 'Reports inbox'}
            </TrackLink>}
            {!inbox && <button className="btn btn-primary" onClick={() => setReporting(true)}>Report an issue</button>}
        </header>
        {reporting && <ReportDialog close={() => { setReporting(false); setPage(1); }} />}
        {inbox && <div className="report-filters">
            <form onSubmit={event => {
                event.preventDefault();
                filter('search', event.currentTarget.elements.search.value.trim());
            }}>
                <input className="form-input" type="search" name="search" aria-label="Search reports"
                    placeholder="Title, company, reference or reporter" maxLength={120}
                    onChange={e => { if (!e.target.value) filter('search', ''); }} />
                <button className="btn btn-secondary btn-sm">Search</button>
            </form>
            {select('status', 'All statuses', statuses)}
            {select('type', 'All issue types', types)}
            {select('track', 'All tracks', Object.keys(TRACKS))}
        </div>}
        {isError ? <p role="alert">Could not load reports. <button className="btn btn-ghost" onClick={() => refetch()}>Retry</button></p>
            : !data ? <p role="status">Loading reports…</p>
                : <>
                    <p aria-live="polite">{data.total ? data.total + (data.total === 1 ? ' report' : ' reports')
                        : inbox ? 'No matching reports.' : 'You haven’t submitted any reports yet.'}</p>
                    {data.reports.map(report => <ReportRow key={report._id} report={report} inbox={inbox} />)}
                    {(page > 1 || data.pages > 1) && <footer>
                        <button className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                        <span>Page {page}</span>
                        <button className="btn btn-ghost" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
                    </footer>}
                </>}
    </div>;
}
