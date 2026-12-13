import { seasonLabel } from '../utils/placements';
import { roleNames, roundRoles } from '../utils/experience';
import { useEffect, useRef } from 'react';
import { questionPreviewText } from '../utils/sanitize';
import { TRACKS } from '../utils/tracks';
import './QuestionPosting.css';

export default function QuestionReview({ draft, track, student, busy, editing, onCancel, onConfirm }) {
    const dialog = useRef(null);
    const pending = useRef(false);
    useEffect(() => {
        const node = dialog.current;
        node.showModal();
        return () => node.close();
    }, []);

    const confirm = async () => {
        if (pending.current) return;
        pending.current = true;
        try {
            await onConfirm();
        } finally {
            pending.current = false;
        }
    };

    const type = { interview: 'Interview', oa: 'Online Assessment', others: draft.otherType }[draft.type];
    const month = new Date(draft.year, draft.month - 1).toLocaleString('en', { month: 'long' });
    const { placement } = draft;
    const excerpt = questionPreviewText(placement?.rounds.find(round => round.question)?.question || draft.question);
    return (
        <dialog ref={dialog} className="posting-review" aria-labelledby="review-heading"
            onCancel={event => {
                event.preventDefault();
                if (!busy) onCancel();
            }}>
            <h2 id="review-heading">Review your submission</h2>
            <div className="posting-destination" data-track={track}>
                <span>Posting to <strong>{TRACKS[track].label}</strong></span>
            </div>
            <dl>
                {student && <><dt>For</dt><dd>{student.fullName} ({student.enrollmentNumber || student.email || student._id})</dd></>}
                <dt>Company</dt><dd>{draft.company.name}</dd>
                {placement ? <>
                    <dt>Season</dt><dd>{seasonLabel(placement.season)}</dd>
                    <dt>Roles</dt><dd>{roleNames(placement.roles)}</dd>
                    <dt>Rounds ({placement.rounds.length})</dt>
                    <dd>{placement.rounds.map((round, index) =>
                        <div key={index}>{index + 1}. {round.stage} — {roundRoles(placement, round)}</div>)}</dd>
                </> : <>
                    <dt>Type</dt><dd>{type}</dd>
                    <dt>Date</dt><dd>{month} {draft.year}</dd>
                </>}
                {student && draft.result && <><dt>Result</dt><dd>{draft.result.replaceAll('_', ' ')}</dd></>}
                <dt>Question</dt><dd>{excerpt.length > 180 ? excerpt.slice(0, 180) + '…' : excerpt}</dd>
                <dt>Suggestions</dt><dd>{questionPreviewText(draft.suggestions) || /<img\b/i.test(draft.suggestions) ? 'Included' : 'None'}</dd>
            </dl>
            <footer>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>Go back &amp; edit</button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={confirm}>
                    {busy ? 'Saving…' : editing ? 'Save changes' : 'Confirm & post'}
                </button>
            </footer>
        </dialog>
    );
}
