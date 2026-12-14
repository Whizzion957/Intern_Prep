import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { assessmentAPI } from '../services/api';
import { seasonLabel } from '../utils/placements';

export function DeleteEmptyOA({ id, title, onDeleted }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    async function remove() {
        if (!window.confirm('Permanently delete ' + title + ' and any remaining confirmations?')) return;
        setBusy(true);
        setError('');
        try {
            await assessmentAPI.deleteEmpty(id);
            onDeleted?.();
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to delete this OA. Refresh and try again.');
            setBusy(false);
        }
    }
    return <div>
        <button type="button" className="btn btn-ghost btn-sm text-error" disabled={busy} onClick={remove}>
            {busy ? 'Deleting…' : 'Delete empty OA'}
        </button>
        {error && <p role="alert">{error}</p>}
    </div>;
}

export default function EmptyOAs() {
    const { data, isError, refetch } = useQuery({
        queryKey: ['assessments', 'empty'],
        queryFn: async ({ signal }) => (await assessmentAPI.empty(signal)).data,
    });
    if (isError) return <button className="btn btn-ghost btn-sm" onClick={() => refetch()}>Retry loading empty OAs</button>;
    if (!data?.length) return null;
    return <details className="empty-oa-list">
        <summary>Empty shared OAs ({data.length})</summary>
        {data.map(card => {
            const title = card.company + ' #' + card.number + ' · OA ' + card.year + ' · ' + seasonLabel(card.season);
            return <div key={card.id}>
                <Link to={'/questions/' + card.id + '?track=placement'}>{title}</Link>
                {card.links.length ? <span>Unlink first from {card.links.map(post =>
                    <Link key={post.id} to={'/questions/' + post.id + '?track=placement'}> Interview #{post.number} </Link>)}</span>
                    : <DeleteEmptyOA id={card.id} title={title} />}
            </div>;
        })}
    </details>;
}
