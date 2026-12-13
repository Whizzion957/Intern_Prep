import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { reportAPI } from '../services/api';
import { getTrack, getRememberedTrack, isTrack } from '../utils/tracks';
import { types, contextLabel } from '../utils/reports';
import TrackLink from './TrackLink';
import './Reports.css';

export function FlagIcon() {
    return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 21V4c5-5 9 5 16 0v11c-7 5-11-5-16 0" />
    </svg>;
}

export function ReportDialog({ subject, role, track, close }) {
    const location = useLocation();
    const client = useQueryClient();
    const dialog = useRef(null);
    const [requestId] = useState(() => Array.from(crypto.getRandomValues(new Uint8Array(16)),
        n => n.toString(16).padStart(2, '0')).join(''));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [reference, setReference] = useState('');
    const path = location.pathname.replace(/\/$/, '') || '/';
    const context = {
        path, requestId, roleId: role?._id,
        season: role?.season || (path.startsWith('/companies') && Number(new URLSearchParams(location.search).get('season'))) || undefined,
        track: isTrack(track) ? track : getTrack(location) || getRememberedTrack() || undefined,
    };
    const label = contextLabel({ ...context, company: subject, roleName: role?.roleName });

    useEffect(() => {
        const node = dialog.current;
        node.showModal();
        return () => node.close();
    }, []);

    async function submit(event) {
        event.preventDefault();
        if (saving) return;
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        if (!fields.title.trim() || !fields.description.trim()) {
            setError('Enter a title and description.');
            return;
        }
        setSaving(true);
        setError('');
        try {
            const { data } = await reportAPI.create({ ...context, ...fields });
            setReference(data.reference);
            client.invalidateQueries({ queryKey: ['reports'] });
        } catch (err) {
            setError(err.response?.data?.message || 'Could not send your report. Please try again.');
        } finally {
            setSaving(false);
        }
    }

    return createPortal(
        <dialog ref={dialog} className="report-dialog" aria-labelledby="report-heading"
            onCancel={e => { e.preventDefault(); if (!saving) close(); }}>
            {reference ? <section className="report-form" role="status">
                <h2 id="report-heading">Report submitted</h2>
                <p>Your reference is <strong>{reference}</strong>. Follow updates in My reports.</p>
                <footer>
                    <button className="btn btn-ghost" onClick={close}>Done</button>
                    <TrackLink className="btn btn-primary" to="/reports" onClick={close}>My reports</TrackLink>
                </footer>
            </section> : <form className="report-form" onSubmit={submit}>
                <h2 id="report-heading">Report an issue</h2>
                <div className="report-context">{label && <strong>{label}</strong>}<div>{path}</div></div>
                <label>Issue type
                    <select className="form-input" name="type" required defaultValue="">
                        <option disabled value="">Choose an issue</option>
                        {types.map(type => <option key={type}>{type}</option>)}
                    </select>
                </label>
                <label>Title
                    <input name="title" required maxLength={120} className="form-input" placeholder="Summarise the issue" />
                </label>
                <label>Description
                    <textarea name="description" required rows={4} maxLength={3000} className="form-input"
                        placeholder="What happened, or which details are incorrect?" />
                </label>
                <label>Suggested correction (optional)
                    <textarea name="correction" rows={2} maxLength={3000} className="form-input"
                        placeholder="Include the correct details or a source if available" />
                </label>
                <p>Only you and the admin team can see this report. Admins can see your account details.</p>
                {error && <div className="alert alert-error" role="alert">{error}</div>}
                <footer>
                    <button type="button" className="btn btn-ghost" disabled={saving} onClick={close}>Cancel</button>
                    <button className="btn btn-primary" disabled={saving}>{saving ? 'Sending…' : 'Submit report'}</button>
                </footer>
            </form>}
        </dialog>, document.body);
}

export default function ReportButton(props) {
    const [open, setOpen] = useState(false);
    return <>
        <button type="button" className="report-flag" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <FlagIcon /> Report
        </button>
        {open && <ReportDialog {...props} close={() => setOpen(false)} />}
    </>;
}
