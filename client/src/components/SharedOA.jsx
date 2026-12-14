import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context';
import { useSearchDelay } from '../utils/useSearchDelay';
import { assessmentAPI, companyAPI } from '../services/api';
import { roleNames } from '../utils/experience';
import { seasonLabel } from '../utils/placements';
import QuestionText from './QuestionText';
import { DeleteEmptyOA } from './EmptyOAs';
import QuestionEditor from './QuestionEditor';
import './SharedOA.css';



function useAction() {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    async function run(action, done) {
        if (busy) return;
        setError('');
        setBusy(true);
        try {
            const result = await action();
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
    const [draft, setDraft] = useState([]);
    const save = () => {
        run(() => assessmentAPI.confirm(id, draft), () => {
            setEditing(false);
            onLink?.();
        });
    };
    return <div className="oa-participation">
        <details>
            <summary>{participants.length} {participants.length === 1 ? 'student' : 'students'} appeared for this OA</summary>
            {participants.map(({ student: person, roleKeys, _id }) => <div className="oa-person" key={_id}>
                <Author person={person} />
                <small>{roleNames(roles.filter(role => roleKeys?.includes(role.key)))}</small>
            </div>)}
        </details>
        {student ? <button type="button" className="btn btn-secondary btn-sm" onClick={onLink}>Link for {student.fullName}</button>
            : editing ? <div className="oa-editor">
                <fieldset className="oa-confirm-roles">
                    <legend>Which roles did you take this OA for?</legend>
                    {roles.map(role => <label key={role.key}>
                        <input type="checkbox" disabled={mine?.contributedKeys?.includes(role.key)} checked={draft.includes(role.key)} onChange={event =>
                            setDraft(event.target.checked ? [...draft, role.key] : draft.filter(key => key !== role.key))} />
                        {role.name}
                    </label>)}
                </fieldset>
                {mine?.contributor && <small>Roles from your published experiences are included automatically.</small>}
                <small>Your name and roles will be visible to other students.</small>
                <div className="oa-actions">
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy || !draft.length} onClick={save}>
                        {onLink ? 'Confirm & link' : 'Confirm roles'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
                </div>
            </div> : <div className="oa-actions">
                {mine?.roleKeys?.length > 0 && onLink && <button type="button" className="btn btn-primary btn-sm" onClick={onLink}>Link this OA</button>}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                    setDraft(mine?.roleKeys ?? []);
                    setEditing(true);
                }}>{mine ? 'Edit my roles' : 'I had the same OA'}</button>
                {mine?.confirmed && <button type="button" disabled={busy} className="btn btn-ghost btn-sm"
                    onClick={() => run(() => assessmentAPI.withdraw(id))}>Remove confirmation</button>}
            </div>}
        {error}
    </div>;
}

function Contribution({ label, initial = '', onSave }) {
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
        <QuestionEditor value={body} onChange={setBody} placeholder="Enter your contribution" />
        {!initial && <small>Published immediately under {user.fullName}.</small>}
        {error}
        <div className="oa-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !body.trim()}
                onClick={() => run(() => onSave(body), () => setOpen(false))}>
                {initial ? 'Save changes' : 'Publish'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
        </div>
    </div>;
}

function Transfer({ id, item }) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState('');
    const search = useSearchDelay(text.trim());
    const exclude = item.author?._id;
    const { busy, run, error } = useAction();
    const ready = open && search.length >= 2 && search === text.trim();
    const { data, isError, isFetching } = useQuery({
        queryKey: ['assessments', 'recipients', search, exclude],
        queryFn: async ({ signal }) => (await assessmentAPI.recipients(search, exclude, signal)).data,
        enabled: ready,
    });
    const close = () => { setText(''); setOpen(false); };
    if (!open) return <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>Transfer</button>;
    return <div className="oa-editor">
        <label>Find a student by name, enrollment number or email
            <input className="form-input" maxLength={80} value={text} onChange={e => setText(e.target.value)} />
        </label>
        {ready && (isFetching ? <small>Searching...</small> : isError ? <small>Student search failed.</small>
            : !data?.length ? <small>No matching students.</small> : data.map(person =>
                <button type="button" className="oa-recipient" key={person._id} disabled={busy} onClick={() => {
                    if (window.confirm('Transfer only this experience to ' + person.fullName +
                        (person.enrollmentNumber ? ' (' + person.enrollmentNumber + ')' : '') + '?')) {
                        run(() => assessmentAPI.transfer(id, item._id, person._id), close);
                    }
                }}><Author person={person} /></button>))}
        {error}
        <button type="button" disabled={busy} className="btn btn-ghost btn-sm" onClick={close}>Cancel</button>
    </div>;
}

function DeleteExperience({ id, item, notes }) {
    const { busy, run, error } = useAction();
    const remove = () => {
        const warning = notes ? ' This also deletes ' + notes + ' attached solution(s) or note(s).' : '';
        if (window.confirm('Delete this OA experience by ' + (item.author?.fullName || 'a former student') + '?' + warning + ' This cannot be undone.')) {
            run(() => assessmentAPI.remove(id, item._id));
        }
    };
    return <>
        <button type="button" disabled={busy} onClick={remove} className="btn btn-ghost btn-sm oa-delete">Delete experience</button>
        {error}
    </>;
}

export function SharedOA({ id, onLink, student, readOnly = false }) {
    const navigate = useNavigate();
    const [selected, select] = useState('');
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
    const roles = placement.roles.filter(role => assessment.items.some(item => item.roleKeys.includes(role.key)));
    const active = roles.some(role => role.key === selected) ? selected : '';
    const visible = active ? assessment.items.filter(item => item.roleKeys.includes(active)) : assessment.items;
    const info = visible.map(item => [
        roleNames(placement.roles.filter(role => item.roleKeys.includes(role.key))),
        item.month && new Date(item.year, item.month - 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
        item.duration && item.duration + ' min',
    ].filter(Boolean).join(' · '));
    const same = info.every(value => value === info[0]);
    return <section className="shared-oa">
        {roles.length > 0 && <label className="oa-filter">Filter experiences by role
            <select className="form-select" value={active} onChange={e => select(e.target.value)}>
                <option value="">All roles ({assessment.items.length})</option>
                {roles.map(role => <option key={role.key} value={role.key}>
                    {role.name} ({assessment.items.filter(item => item.roleKeys.includes(role.key)).length})
                </option>)}
            </select>
        </label>}
        {!visible.length && <p>No experiences shared yet.</p>}
        {isAdmin && !readOnly && !assessment.items.length && <DeleteEmptyOA id={id}
            title={'this empty ' + assessment.year + ' OA'}
            onDeleted={onLink ? undefined : () => navigate('/questions?track=placement', { replace: true })} />}
        {same && visible.length > 0 && <header><p>{info[0]}</p></header>}
        {!readOnly && roles.length > 0 && <Participation key={id} id={id} roles={roles} {...{ participants, onLink, student }} />}
        {visible.map((item, index) => <section key={item._id} className="oa-item" id={'item-' + item._id}>
            <Author person={item.author} />
            {!same && <small>{info[index]}</small>}
            <QuestionText className="question-text" html={item.body} />
            {!readOnly && !student && <div className="oa-actions">
                {canEdit(item.author) && <Contribution label="Edit experience" initial={item.body}
                    onSave={body => assessmentAPI.edit(id, item._id, body)} />}
                {canEdit(item.author) && <DeleteExperience id={id} item={item} notes={solutions.filter(entry => entry.item === item._id).length} />}
                {isAdmin && <Transfer id={id} item={item} />}
                <Contribution label="+ Solution or note" onSave={body => assessmentAPI.reply(id, item._id, body)} />
            </div>}
            {solutions.filter(entry => entry.item === item._id).map(entry => <div className="oa-note" key={entry._id}>
                <Author person={entry.author} />
                <QuestionText className="question-text" html={entry.body} />
                {!readOnly && !student && canEdit(entry.author) && <Contribution label="Edit solution or note" initial={entry.body}
                    onSave={body => assessmentAPI.editReply(id, entry._id, body)} />}
            </div>)}
        </section>)}
        {!readOnly && !onLink && <AddExperience year={assessment.year} id={id} company={data.company} placement={placement} />}
    </section>;
}

export function LinkedOA({ id }) {
    const [expanded, setExpanded] = useState(false);
    return <div>
        <div className="oa-actions">
            <button type="button" className="btn btn-secondary btn-sm" aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide OA' : 'View OA'}</button>
            <Link to={'/questions/' + id + '?track=placement'} target="_blank" rel="noopener noreferrer">Open OA ↗</Link>
        </div>
        {expanded && <SharedOA id={id} readOnly />}
    </div>;
}

function ExperienceEditor({ id, company, season, year = season, student, roles, round, update, onPublished, onConflict }) {
    const { user } = useAuth();
    const { busy, run, error } = useAction();
    const [preview, setPreview] = useState(false);
    const publish = () => {
        const summary = [company.name, seasonLabel(season), 'OA ' + (round.year ?? year), roleNames(roles), (student || user).fullName].filter(Boolean).join(' · ');
        if (!window.confirm('Publish this OA experience now? It will remain public to students even if you leave this draft.\n\n' + summary)) return;
        const payload = {
            company: company._id, season, roles: roles.map(({ key, name }) => ({ key, name })),
            month: round.month, year: round.year, duration: round.duration ? Number(round.duration) : undefined,
            body: round.question, userId: student?._id,
        };
        run(async () => {
            if (id) {
                await assessmentAPI.add(id, payload);
                return id;
            }
            try {
                return (await assessmentAPI.create(payload)).data._id;
            } catch (err) {
                if (err.response?.data?.assessmentId) onConflict();
                throw err;
            }
        }, onPublished);
    };
    return <div className="oa-editor">
        <label>Duration in minutes (optional)
            <input className="form-input" type="number" min="1" max="1440" value={round.duration || ''}
                onChange={e => update({ duration: e.target.value })} />
        </label>
        <strong>Your OA experience</strong>
        {preview ? <QuestionText className="question-text" html={round.question} /> :
            <QuestionEditor value={round.question || ''} onChange={question => update({ question })}
                placeholder="Describe the sections, questions, timing and anything else you remember." />}
        <small>Published under {(student || user).fullName}</small>
        {error}
        <div className="oa-actions">
            <button type="button" className="btn btn-secondary btn-sm" disabled={!round.question}
                onClick={() => setPreview(!preview)}>{preview ? 'Edit' : 'Preview'}</button>
            <button type="button" disabled={busy || !roles.length || !round.question?.trim()} className="btn btn-primary" onClick={publish}>
                {busy ? 'Publishing...' : 'Publish experience'}
            </button>
        </div>
    </div>;
}

function AddExperience({ id, company, placement, year }) {
    const [open, setOpen] = useState(false);
    const [round, setRound] = useState({});
    const navigate = useNavigate();
    const targetYear = round.year ?? year;
    const different = targetYear !== year;
    const target = useQuery({
        queryKey: ['assessments', 'list', company, placement.season, targetYear],
        queryFn: async ({ signal }) => (await assessmentAPI.list(company, placement.season, targetYear, signal)).data,
        enabled: open && different,
    });
    const [keys, setKeys] = useState(placement.roles.length === 1 ? [placement.roles[0].key] : []);
    const { data } = useQuery({
        queryKey: ['company', company],
        queryFn: async ({ signal }) => (await companyAPI.getById(company, signal)).data,
        enabled: open,
    });
    if (!open) return <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>+ Add experience</button>;
    const roles = [...placement.roles];
    for (const role of data?.placementRoles || []) {
        if (role.season === placement.season && !roles.some(r => r.key === role._id)) roles.push({ key: role._id, name: role.roleName });
    }
    const update = patch => setRound(prev => ({ ...prev, ...patch }));
    return <div className="oa-note">
        <strong>Applicable roles</strong>
        {roles.map(role => <label key={role.key}>
            <input type="checkbox" checked={keys.includes(role.key)} onChange={e => setKeys(e.target.checked
                ? [...keys.filter(key => key !== 'unknown' && role.key !== 'unknown'), role.key]
                : keys.filter(key => key !== role.key))} /> {role.name}
        </label>)}
        <label>Assessment month (optional)
            <input type="month" min="1900-01" max="9999-12" className="form-input" onChange={e => {
                const [year, month] = e.target.value.split('-').map(Number);
                update({ year: year || undefined, month: month || undefined });
            }} value={round.year ? round.year + '-' + String(round.month).padStart(2, '0') : ''} />
        </label>
        <small>Posting to the {targetYear} OA{different ? ' on a separate card' : ''} for {seasonLabel(placement.season)}.</small>
        {different && !target.data ? (target.isError
            ? <button type="button" onClick={() => target.refetch()}>Retry OA lookup</button>
            : <small>Checking for an OA...</small>) :
        <ExperienceEditor id={different ? target.data[0]?._id : id} {...{ round, update, year }} onConflict={() => target.refetch()} company={{ _id: company, name: data?.name }} season={placement.season}
            roles={roles.filter(role => keys.includes(role.key))} onPublished={published => {
                setOpen(false);
                setRound({});
                if (published !== id) navigate('/questions/' + published + '?track=placement');
            }} />}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
    </div>;
}

export function AssessmentPicker({ company, season, student, roles, round, update }) {
    const [adding, setAdding] = useState(false);
    const { data, isError, refetch } = useQuery({
        queryKey: ['assessments', 'list', company?._id, season, round.year ?? season],
        queryFn: async ({ signal }) => (await assessmentAPI.list(company._id, season, round.year ?? season, signal)).data,
        enabled: Boolean(company && !round.assessmentId),
    });
    const link = id => {
        update({ assessmentId: id, stage: 'Shared OA', question: '', duration: '' });
        setAdding(false);
    };
    if (round.assessmentId) return <div className="oa-picker">
        <LinkedOA id={round.assessmentId} />
        <button type="button" className="btn btn-ghost btn-sm"
            onClick={() => update({ assessmentId: undefined, stage: 'Online Assessment' })}>Unlink from draft</button>
    </div>;
    if (!company || !roles.length) return <p>Choose a company and at least one role to find the shared OA.</p>;
    if (isError) return <p>Could not check for an OA. <button type="button" className="btn btn-ghost" onClick={() => refetch()}>Retry</button></p>;
    if (!data) return <p>Checking for a shared OA...</p>;
    const id = data[0]?._id;
    return <div className="oa-picker">
        <strong>Shared OA · {round.year ?? season}</strong>
        {id && <SharedOA key={id} id={id} student={student} onLink={() => {
            if (!round.question || window.confirm('Discard your unpublished experience and link this OA?')) link(id);
        }} />}
        {id && !adding && !round.question ?
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)}>+ Add experience</button>
            : <ExperienceEditor {...{ id, company, season, student, roles, round, update }} onPublished={link}
                onConflict={() => { setAdding(true); refetch(); }} />}
    </div>;
}
