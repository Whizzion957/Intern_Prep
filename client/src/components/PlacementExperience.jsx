import { AssessmentPicker } from './SharedOA';
import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminAPI, companyAPI, questionAPI } from '../services/api';
import { withTrack } from '../utils/tracks';
import { compact, seasonLabel } from '../utils/placements';
import { buildPlacement, makeRound, stageType } from '../utils/experience';
import { questionPreviewText } from '../utils/sanitize';
import QuestionComposer from './QuestionComposer';
import QuestionReview from './QuestionReview';
import CompanySearch from './CompanySearch';
import RichTextEditor from './RichTextEditor';
import './PlacementExperience.css';

const unknown = { key: 'unknown', name: 'Role unknown' };
const hasContent = html => Boolean(questionPreviewText(html) || /<img\b/i.test(html));
const allStages = ['Online Assessment', 'Interview', 'Technical Interview', 'HR Interview', 'Group Discussion', 'Case Study'];
const isManual = role => role.key.startsWith('custom:');
const toggle = (values, key) => values.includes(key) ? values.filter(value => value !== key) : [...values, key];

function RoundEditor({ company, season, student, legacy, round, index, count, roles, stages, update, move, remove }) {
    const keys = round.roleKeys ?? roles.map(role => role.key);
    const chooseStage = stage => update({ stage, type: stageType(stage), assessmentId: undefined });
    const shared = round.type === 'oa' && (!legacy || round.assessmentId);
    return <section className="form-section experience-round">
        <div className="experience-line">
            <h3>Round {index + 1}</h3>
            <div>
                <button type="button" disabled={!index} aria-label="Move round up" onClick={() => move(-1)}>↑</button>
                <button type="button" disabled={index === count - 1} aria-label="Move round down" onClick={() => move(1)}>↓</button>
                {count > 1 && <button type="button" onClick={remove}>Remove</button>}
            </div>
        </div>
        {!round.assessmentId && stages.length > 0 && <div className="experience-chips">
            {stages.map(name => <button type="button" key={name} aria-pressed={name === round.stage}
                onClick={() => chooseStage(name)}>{name}</button>)}
        </div>}
        <div className="experience-fields">
            <label>Stage
                <input className="form-input" value={round.stage} disabled={Boolean(round.assessmentId)} maxLength={160} list="experience-stages"
                    onChange={e => chooseStage(e.target.value)} placeholder="e.g. Technical interview" />
            </label>
            <label>Type
                <select className="form-select" value={round.type} disabled={Boolean(round.assessmentId)} onChange={e => update({ type: e.target.value })}>
                    <option value="interview">Interview</option><option value="oa">Online assessment</option>
                    <option value="others">Other</option>
                </select>
            </label>
            <label>Month &amp; year (optional)
                <input type="month" className="form-input" min="1900-01" max="9999-12"
                    value={round.year ? round.year + '-' + String(round.month).padStart(2, '0') : ''}
                    onChange={e => {
                        const [year, month] = e.target.value.split('-').map(Number);
                        update({ month: month || undefined, year: year || undefined });
                    }} />
            </label>
        </div>
        {roles.length > 0 && <div>
            <div className="experience-line">
                <strong>Applies to</strong>
                {roles.length > 1 && <button type="button" onClick={() => update({ roleKeys: null })}>All selected roles</button>}
            </div>
            <div className="experience-chips">
                {roles.map(role => <button key={role.key} type="button" aria-pressed={keys.includes(role.key)}
                    onClick={() => update({ roleKeys: toggle(keys, role.key) })}>
                    {keys.includes(role.key) && '✓ '}{role.name}
                </button>)}
            </div>
        </div>}
        {shared ? <AssessmentPicker {...{ company, season, student, round, update }}
            roles={roles.filter(role => keys.includes(role.key))} /> : <>
        <span className="form-label">Questions &amp; experience</span>
        <RichTextEditor questionCode minHeight="165px" value={round.question}
            onChange={question => update({ question })} placeholder="What were you asked in this round?" />
        </>}
    </section>;
}

export default function PlacementExperience({ existing, student, onPosted, active = true }) {
    const navigate = useNavigate();
    const client = useQueryClient();
    const original = existing?.placement;
    const [company, setCompany] = useState(existing?.company || null);
    const [selectedSeason, setSeason] = useState(original?.season);
    const [selection, setSelection] = useState(original?.roles || null);
    const [custom, setCustom] = useState('');
    const [rounds, setRounds] = useState(() => original
        ? original.rounds.map((round, id) => ({ ...round, id, legacy: round.type === 'oa' && !round.assessmentId })) : [existing ? {
            ...makeRound(0), question: existing.question, type: existing.type, month: existing.month, year: existing.year,
            stage: existing.type === 'oa' ? 'Online Assessment' : existing.otherType || 'Interview',
        } : makeRound(0)]);
    const nextId = useRef(rounds.length);
    const [suggestions, setSuggestions] = useState(existing?.suggestions || '');
    const [error, setError] = useState('');
    const [review, setReview] = useState(false);
    const [saving, setSaving] = useState(false);
    const catalogue = useQuery({
        queryKey: ['experience-company', company?._id],
        queryFn: async ({ signal }) => (await companyAPI.getById(company._id, signal)).data,
        enabled: Boolean(company && active),
        staleTime: 0,
    });
    if (!active) return null;

    const now = new Date();
    const current = now.getFullYear() - Number(now.getMonth() < 6);
    const entries = catalogue.data?.placementRoles || [];
    const season = selectedSeason ?? (entries.length ? Math.max(...entries.map(r => r.season)) : current);
    const years = [...new Set([season, ...entries.map(r => r.season), ...Array.from({ length: 10 }, (_, i) => current - i)])]
        .sort((a, b) => b - a);
    const options = entries.filter(r => r.season === season).map(r => ({
        key: r._id, name: r.roleName, pay: r.totalCTC, mtech: r.mtechPay?.totalCTC, stages: r.stages,
    }));
    const roles = selection ?? (options.length === 1 ? options : []);
    const extra = roles.filter(role => !options.some(option => option.key === role.key));
    const stages = [...new Set(options.filter(option => roles.some(role => role.key === option.key))
        .flatMap(role => (role.stages || []).map(stage => stage.name)))];
    const placement = buildPlacement(season, roles, rounds);
    const linksOnly = rounds.every(r => r.assessmentId);
    const draft = { company, track: 'placement', placement, suggestions, questionNumber: existing?.questionNumber };

    function changeContext(next, year) {
        if (company && (roles.length || custom.trim() || rounds.some(r => hasContent(r.question))) &&
            !window.confirm('Change company or season? Your round text stays, but you’ll need to check the role selections again.')) return;
        setCompany(next);
        setSeason(year);
        setSelection(null);
        setCustom('');
        setRounds(prev => prev.map(round => ({ ...round, roleKeys: null, assessmentId: undefined, stage: round.assessmentId ? 'Online Assessment' : round.stage })));
        setError('');
    }

    function selectRoles(next) {
        setSelection(next);
        setError('');
        setRounds(prev => prev.map(round => ({ ...round,
            roleKeys: round.roleKeys?.filter(key => next.some(role => role.key === key)) ?? null,
        })));
    }

    function toggleRole(role) {
        if (roles.some(r => r.key === role.key)) {
            if (isManual(role) && !window.confirm('Remove this typed role?')) return;
            selectRoles(roles.filter(r => r.key !== role.key));
        }
        else if (role.key === unknown.key) {
            if (roles.some(isManual) && !window.confirm('Replace your typed roles with Role unknown?')) return;
            selectRoles([unknown]);
        }
        else selectRoles([...roles.filter(r => r.key !== unknown.key), role]);
    }

    function addCustom() {
        const name = custom.trim();
        if (!name) return;
        if ([...options, ...roles, unknown].some(r => r.name.toLowerCase() === name.toLowerCase())) {
            setError('That role is already listed. Select it above.');
            return;
        }
        toggleRole({ name, key: 'custom:' + Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-') });
        setCustom('');
    }

    function updateRound(id, patch) {
        setRounds(prev => prev.map(round => round.id === id ? { ...round, ...patch } : round));
    }

    function submit(event) {
        event.preventDefault();
        if (linksOnly) return setError('The shared OA is already listed. Add a personal round before saving an experience.');
        if (!company) return setError('Select a company.');
        const linkedIds = rounds.map(r => r.assessmentId).filter(Boolean);
        if (new Set(linkedIds).size !== linkedIds.length) return setError('Link each OA once and select all applicable roles.');
        if (custom.trim()) return setError('Add the typed role or clear the role field.');
        if (!roles.length) return setError('Select at least one role or choose Role unknown.');
        if (rounds.some(r => r.type === 'oa' && !r.assessmentId && !r.legacy)) {
            return setError('Publish or link the shared OA before submitting your experience.');
        }
        const incomplete = placement.rounds.findIndex(r => !r.stage || !r.roleKeys.length || (!r.assessmentId && !hasContent(r.question)));
        if (incomplete >= 0) return setError('Check the stage, roles and question for round ' + (incomplete + 1) + '.');
        const unused = roles.find(role => !placement.rounds.some(r => r.roleKeys.includes(role.key)));
        if (unused) return setError('Assign ' + unused.name + ' to a round or remove it from your selection.');
        setError('');
        setReview(true);
    }

    async function post() {
        setSaving(true);
        try {
            const body = { company: company._id, track: 'placement', placement, suggestions: suggestions.trim() };
            if (student) await adminAPI.addQuestionForUser({ ...body, userId: student._id });
            else if (existing) await questionAPI.update(existing._id, body);
            else await questionAPI.create(body);
            for (const key of ['questions', 'placement-filters', 'dashboard-question-summary', 'reports']) {
                client.invalidateQueries({ queryKey: [key] });
            }
            if (student) onPosted();
            else navigate(withTrack(existing ? '/questions/' + existing._id : '/questions?submitted=true', 'placement'));
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save your experience. Try again.');
        } finally {
            setSaving(false);
            setReview(false);
        }
    }

    return <form className="add-question-form experience" onSubmit={submit}>
        <QuestionComposer draft={draft}>
            <section className="form-section">
                <h3>Company &amp; season</h3>
                <div className="experience-company">
                    <div><span className="form-label">Company</span>
                        <CompanySearch value={company} onChange={value => value?._id === company?._id
                            ? setCompany(value) : changeContext(value, undefined)} />
                    </div>
                    <label>Placement season
                        <select className="form-select" disabled={!company || catalogue.isLoading} value={season}
                            onChange={e => changeContext(company, Number(e.target.value))}>
                            {years.map(year => <option key={year} value={year}>{seasonLabel(year)}</option>)}
                        </select>
                    </label>
                </div>
                {company && <>
                    <div className="experience-line">
                        <strong>Roles covered</strong>
                        {options.length > 1 && <button type="button" onClick={() => selectRoles([...options, ...extra.filter(isManual)])}>Select all</button>}
                    </div>
                    {catalogue.isLoading ? <p>Loading roles…</p> : catalogue.isError ?
                        <p>Could not load the catalogue. <button type="button" className="btn btn-ghost" onClick={() => catalogue.refetch()}>Retry</button></p>
                        : !options.length && <p>No roles listed for this season.</p>}
                    <div className="experience-roles">
                        {[...options, ...extra.filter(role => role.key !== 'unknown')].map(option => {
                            const selected = roles.find(role => role.key === option.key);
                            return <button type="button" key={option.key} aria-pressed={Boolean(selected)} onClick={() => toggleRole(option)}>
                                <span>{selected && '✓ '}{selected?.name || option.name}</span>
                                <small>{option.pay ? (option.mtech ? 'Non-MTech ' + compact(option.pay) + ' · MTech ' + compact(option.mtech) : compact(option.pay) + ' CTC')
                                    : isManual(option) ? 'Unlisted role' : 'Saved role'}</small>
                            </button>;
                        })}
                    </div>
                    <div className="experience-manual">
                        <input className="form-input" aria-label="Unlisted role" placeholder="Role missing? Enter its name" maxLength={160}
                            value={custom} onChange={e => setCustom(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
                        <button type="button" className="btn btn-secondary btn-sm" disabled={!custom.trim()} onClick={addCustom}>Add role</button>
                        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={roles[0]?.key === 'unknown'}
                            onClick={() => toggleRole(unknown)}>{roles[0]?.key === 'unknown' && '✓ '}Role unknown</button>
                    </div>
                    {roles.some(role => isManual(role) || role.key === 'unknown') &&
                        <small>We’ll flag the missing role for admin review when you post.</small>}
                </>}
            </section>
            <datalist id="experience-stages">{allStages.map(stage => <option key={stage}>{stage}</option>)}</datalist>
            {rounds.map((round, index) => <RoundEditor key={round.id} {...{ company, season, student, round, index, roles, stages }} legacy={round.legacy} count={rounds.length}
                update={patch => updateRound(round.id, patch)}
                move={step => {
                    const next = [...rounds];
                    next.splice(index + step, 0, ...next.splice(index, 1));
                    setRounds(next);
                }}
                remove={() => {
                    if ((!round.assessmentId && !hasContent(round.question)) || window.confirm('Remove round ' + (index + 1) + ' and its contents?')) {
                        setRounds(rounds.filter(item => item.id !== round.id));
                    }
                }} />)}
            <button type="button" className="btn btn-secondary" onClick={() => setRounds([...rounds, makeRound(nextId.current++)])}>
                + Add another round
            </button>
            {linksOnly && !existing ? <p>The OA is already in the catalogue. Add another round to share a personal experience.</p> :
            <section className="form-section">
                <h3>Suggestions &amp; tips (optional)</h3>
                <RichTextEditor questionCode value={suggestions} onChange={setSuggestions} minHeight="110px"
                    placeholder="Share tips for the overall process" />
            </section>}
        </QuestionComposer>
        {error && <div role="alert" className="alert alert-error">{error}</div>}
        <div className="form-actions">
            {!student && <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)}>Cancel</button>}
            {linksOnly && !existing ?
                <button type="button" className="btn btn-primary" onClick={() => student ? onPosted() :
                    navigate(withTrack('/questions/' + rounds[0].assessmentId, 'placement'))}>Done</button> :
            <button className="btn btn-primary" disabled={saving || catalogue.isLoading}>{existing ? 'Review changes' : 'Submit to Placements'}</button>}
        </div>
        {review && <QuestionReview draft={draft} track="placement" student={student} busy={saving}
            onCancel={() => setReview(false)} onConfirm={post} editing={Boolean(existing)} />}
    </form>;
}
