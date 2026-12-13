import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../context';
import { assessmentAPI } from '../services/api';
import { roleNames } from '../utils/experience';
import { seasonLabel } from '../utils/placements';
import QuestionText from './QuestionText';
import RichTextEditor from './RichTextEditor';
import './SharedOA.css';

function useAction() {
    const client = useQueryClient();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    async function run(action, done) {
        if (busy) return;
        setError('');
        setBusy(true);
        try {
            const result = await action();
            for (const key of ['assessments', 'questions', 'placement-filters', 'dashboard-question-summary', 'reports']) {
                client.invalidateQueries({ queryKey: [key] });
            }
            done?.(result);
        } catch (err) {
            setError(err.response?.data?.message || 'The change could not be saved. Please try again.');
        } finally {
            setBusy(false);
        }
    }
    return { busy, run, error: error && <p role="alert">{error}</p> };
}

function Author({ person }) {
    return <span className="oa-author">
        <strong>{person?.fullName || 'Former student'}</strong>
        {[person?.enrollmentNumber, person?.branch].filter(Boolean).join(' · ')}
    </span>;
}

function Participation({ id, roles, participants, onLink, student }) {
    const { user } = useAuth();
    const mine = participants.find(entry => entry.student?._id === user._id);
    const { busy, run, error } = useAction();
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState({});
    const save = () => {
        const results = Object.entries(draft).filter(([, outcome]) => outcome).map(([key, outcome]) => ({ key, outcome }));
        run(() => assessmentAPI.confirm(id, results), () => {
            setEditing(false);
            onLink?.();
        });
    };
    return <div className="oa-participation">
        <details>
            <summary>{participants.length} {participants.length === 1 ? 'student' : 'students'} confirmed this OA</summary>
            {participants.map(({ student: person, results, _id }) => <div className="oa-person" key={_id}>
                <Author person={person} />
                {results.map(({ key, outcome }) => <small key={key}>{roles.find(role => role.key === key)?.name} · {outcome}</small>)}
            </div>)}
        </details>
        {student ? <button type="button" className="btn btn-secondary btn-sm" onClick={onLink}>Link for {student.fullName}</button>
            : editing ? <div className="oa-editor">
                <p>Your name will appear in the participant list. Only results you choose to disclose will be shown.</p>
                {roles.map(role => <label key={role.key}>{role.name}
                    <select className="form-select" value={draft[role.key] || ''}
                        onChange={e => setDraft({ ...draft, [role.key]: e.target.value })}>
                        <option value="">Not disclosed</option>
                        <option>Selected</option><option>Not selected</option>
                    </select>
                </label>)}
                <div className="oa-actions">
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>
                        {onLink ? 'Confirm & link' : 'Save participation'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
                </div>
            </div> : <div className="oa-actions">
                {mine && onLink && <button type="button" className="btn btn-primary btn-sm" onClick={onLink}>Link this OA</button>}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                    setDraft(Object.fromEntries((mine?.results || []).map(r => [r.key, r.outcome])));
                    setEditing(true);
                }}>{mine ? 'Edit my results' : 'I had the same OA'}</button>
                {mine && <button type="button" disabled={busy} className="btn btn-ghost btn-sm"
                    onClick={() => run(() => assessmentAPI.withdraw(id))}>Remove confirmation</button>}
            </div>}
        {error}
    </div>;
}

function Contribution({ label, initial = '', onSave, transfer = false }) {
    const [open, setOpen] = useState(false);
    const [body, setBody] = useState('');
    const { user } = useAuth();
    const { busy, run, error } = useAction();
    if (!open) return <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
        setBody(initial);
        setOpen(true);
    }}>{label}</button>;
    return <div className="oa-editor">
        <strong>{label}</strong>
        {transfer ? <input className="form-input" placeholder="Enrollment number or email" value={body} onChange={e => setBody(e.target.value)} />
            : <RichTextEditor questionCode value={body} onChange={setBody} placeholder="Enter your contribution" />}
        {!initial && !transfer && <small>Published immediately under {user.fullName}.</small>}
        {error}
        <div className="oa-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !body.trim()}
                onClick={() => run(() => onSave(body), () => setOpen(false))}>
                {transfer ? 'Transfer ownership' : initial ? 'Save changes' : 'Publish'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
        </div>
    </div>;
}

export function SharedOA({ id, onLink, student, readOnly = false }) {
    const { user, isAdmin } = useAuth();
    const { data, isError, refetch } = useQuery({
        queryKey: ['assessments', 'detail', id, user._id],
        queryFn: async ({ signal }) => (await assessmentAPI.get(id, signal)).data,
    });
    useEffect(() => {
        if (data && window.location.hash.startsWith('#item-')) {
            document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
        }
    }, [data]);
    if (isError) return <p>Could not load this OA. <button type="button" className="btn btn-ghost" onClick={() => refetch()}>Retry</button></p>;
    if (!data) return <p role="status">Loading assessment…</p>;
    const { assessment, placement, participants, solutions } = data;
    const canEdit = person => isAdmin || user._id === person?._id;
    const first = placement.rounds[0];
    return <section className="shared-oa">
        <header>
            <h3>{assessment.label}</h3>
            <p>{[seasonLabel(placement.season), roleNames(placement.roles), first.month && first.month + '/' + first.year,
                assessment.duration && assessment.duration + ' min'].filter(Boolean).join(' · ')}</p>
        </header>
        {!readOnly && <Participation id={id} roles={placement.roles} {...{ participants, onLink, student }} />}
        {assessment.items.map((item, index) => <section key={item._id} className="oa-item" id={'item-' + item._id}>
            <h4>Question {index + 1}</h4>
            <Author person={item.author} />
            <QuestionText className="question-text" html={item.body} />
            {!readOnly && !student && <div className="oa-actions">
                {canEdit(item.author) && <Contribution label="Edit question" initial={item.body}
                    onSave={body => assessmentAPI.edit(id, item._id, body)} />}
                {isAdmin && <Contribution label="Transfer" transfer onSave={identifier => assessmentAPI.transfer(id, item._id, identifier)} />}
                <Contribution label="+ Solution or note" onSave={body => assessmentAPI.reply(id, item._id, body)} />
            </div>}
            {solutions.filter(entry => entry.item === item._id).map(entry => <div className="oa-note" key={entry._id}>
                <Author person={entry.author} />
                <QuestionText className="question-text" html={entry.body} />
                {!readOnly && !student && canEdit(entry.author) && <Contribution label="Edit solution or note" initial={entry.body}
                    onSave={body => assessmentAPI.editReply(id, entry._id, body)} />}
            </div>)}
        </section>)}
        {!readOnly && !student && <Contribution label="+ Add a missing question" onSave={body => assessmentAPI.add(id, body)} />}
    </section>;
}

export function LinkedOA({ id }) {
    const [expanded, setExpanded] = useState(false);
    return <div>
        <div className="oa-actions">
            <button type="button" className="btn btn-secondary btn-sm" aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide questions' : 'View shared questions'}</button>
            <Link to={'/questions/' + id + '?track=placement'} target="_blank" rel="noopener noreferrer">Open OA ↗</Link>
        </div>
        {expanded && <SharedOA id={id} readOnly />}
    </div>;
}

export function AssessmentPicker({ company, season, student, roles, round, update }) {
    const { user } = useAuth();
    const [view, setView] = useState(null);
    const { busy, run, error } = useAction();
    const { data, isError, refetch } = useQuery({
        queryKey: ['assessments', 'list', company?._id, season],
        queryFn: async ({ signal }) => (await assessmentAPI.list(company._id, season, signal)).data,
        enabled: Boolean(company && !round.assessmentId),
    });
    const link = set => {
        update({ assessmentId: set._id, stage: set.label, question: '', label: '', duration: '' });
        setView(null);
    };
    if (round.assessmentId) return <div className="oa-picker">
        <strong>Shared OA · {round.stage}</strong>
        <LinkedOA id={round.assessmentId} />
        {!student && <Contribution label="+ Add a missing question" onSave={body => assessmentAPI.add(round.assessmentId, body)} />}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
            update({ assessmentId: undefined, stage: 'Online Assessment' });
        }}>Unlink from draft</button>
    </div>;
    if (!company || !roles.length) return <p>Choose a company and at least one role to find shared OAs.</p>;
    if (isError) return <p>Could not check existing sets. <button type="button" className="btn btn-ghost" onClick={() => refetch()}>Retry</button></p>;
    if (!data) return <p>Checking existing OAs…</p>;
    const matches = set => set.roles.some(r => roles.some(role => role.key === r.key || role.name === r.name));
    const sets = [...data].sort((a, b) => Number(matches(b)) - Number(matches(a)));
    const create = () => {
        if (!window.confirm('Publish this shared OA and its first question now? It will remain in the catalogue even if you leave this draft.')) return;
        run(() => assessmentAPI.create({
            company: company._id, season, roles: roles.map(({ key, name }) => ({ key, name })),
            month: round.month, year: round.year, label: round.label, duration: Number(round.duration) || undefined,
            body: round.question, userId: student?._id,
        }), ({ data: created }) => link(created));
    };
    return <div className="oa-picker">
        <strong>{sets.length ? 'Existing assessments' : 'First assessment for this season'}</strong>
        {sets.map(set => <div className="oa-option" key={set._id}>
            <button type="button" aria-expanded={view === set._id} onClick={() => setView(view === set._id ? null : set._id)}>
                <strong>{set.label} · {set.questions} {set.questions === 1 ? 'question' : 'questions'}</strong>
                <span>{[roleNames(set.roles), set.month && set.month + '/' + set.year, set.duration && set.duration + ' min',
                    set.confirmations + ' confirmed'].filter(Boolean).join(' · ')}</span>
                <b>{view === set._id ? 'Hide' : 'View OA'}</b>
            </button>
            {view === set._id && <SharedOA id={set._id} student={student} onLink={() => {
                if (!round.question || window.confirm('Replace your draft question with this shared OA?')) link(set);
            }} />}
        </div>)}
        {sets.length > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setView('new')}>+ I had a different OA</button>}
        {(!sets.length || view === 'new') && <div className="oa-editor">
            <div className="oa-actions">
                <label>Set name<input className="form-input" maxLength={80} placeholder="e.g. Set A or Morning slot"
                    value={round.label || ''} onChange={e => update({ label: e.target.value })} /></label>
                <label>Duration (optional)<input className="form-input" type="number" min="1" max="1440" placeholder="Minutes"
                    value={round.duration || ''} onChange={e => update({ duration: e.target.value })} /></label>
            </div>
            <strong>First question</strong>
            <RichTextEditor questionCode value={round.question || ''} onChange={question => update({ question })} placeholder="Enter one question here" />
            <small>Published under {(student || user).fullName}. You can add more questions after publishing.</small>
            {error}
            <button type="button" disabled={busy || !round.label?.trim() || !round.question} className="btn btn-primary" onClick={create}>
                {busy ? 'Publishing…' : 'Publish set & link'}
            </button>
        </div>}
    </div>;
}
