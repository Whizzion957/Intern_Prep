import { useEffect, useRef, useState } from 'react';
import { basePackageLabel, canSplitPay, groups, normalizeVesting, present, seasonLabel, terms, validHiresUrl, validNotice } from '../utils/placements';
import PlacementCard from './PlacementCard';
import PlacementPayEditor from './PlacementPayEditor';
import BranchPreset from './BranchPreset';

const rounds = [
    'Resume Shortlisting', 'Online Assessment', 'Coding Round', 'Group Discussion',
    'Interviews', 'AI Interview', 'Technical Interview', 'Managerial Interview', 'Hiring Manager Interview', 'HR Interview', 'Case Study',
];

function EligibilityEditor({ draft, branches, update }) {
    const selected = draft.hiringFor;
    const cgpa = draft.cgpa || {};
    const cutoff = key => {
        const set = value => update({ cgpa: { ...cgpa, [key]: value } });
        return (
            <div key={key}>
                <label>{groups[key] || 'Default'} CGPA
                    <input type="number" step="any" min="0" max="10" value={cgpa[key] === 'none' ? '' : cgpa[key] ?? ''}
                        disabled={cgpa[key] === 'none'} placeholder={key === 'default' ? 'Unspecified' : 'Use default'}
                        onChange={e => set(e.target.value)} />
                </label>
                <label className="pr-check">
                    <input type="checkbox" checked={cgpa[key] === 'none'} onChange={e => set(e.target.checked ? 'none' : '')} />
                    No cutoff
                </label>
            </div>
        );
    };
    return (
        <>
            <p className="pr-caption">Select at least one eligible branch. Choose all and uncheck exceptions.</p>
            {Object.entries(groups).map(([key, label]) => {
                const values = selected[key] || [];
                const options = [...new Set(branches[key])];
                const set = list => update({ hiringFor: { ...selected, [key]: list } });
                return (
                    <details className="pr-branches" key={key}>
                        <summary>{label} branches · {values.length} of {options.length}</summary>
                        <div className="pr-actions">
                            {key === 'ug' || key === 'pg' ? (
                                <BranchPreset group={key} options={options} selected={values} onChange={set} />
                            ) : (
                                <button type="button" onClick={() => set(options)}>Select all</button>
                            )}
                            <button type="button" onClick={() => set([])}>Clear</button>
                        </div>
                        {key === 'ug' && <p className="pr-caption">BTech includes Integrated M.Tech.</p>}
                        {options.map(name => (
                            <label key={name} className="pr-check">
                                <input type="checkbox" checked={values.includes(name)}
                                    onChange={e => set(e.target.checked ? [...values, name] : values.filter(v => v !== name))} />
                                {name}
                            </label>
                        ))}
                    </details>
                );
            })}
            <div className="pr-grid">
                {cutoff('default')}
                {Object.keys(groups).filter(key => selected[key]?.length).map(cutoff)}
            </div>
            <label>Other eligibility criteria
                <textarea value={draft.eligibilityNotes || ''} maxLength={2000} onChange={e => update({ eligibilityNotes: e.target.value })} />
            </label>
        </>
    );
}

function Recruitment({ draft, update }) {
    const stages = draft.stages;
    const move = (index, offset) => {
        const next = [...stages];
        next.splice(index + offset, 0, ...next.splice(index, 1));
        update({ stages: next });
    };
    return (
        <>
            <datalist id="placement-rounds">{rounds.map(name => <option key={name} value={name} />)}</datalist>
            {stages.map((stage, index) => {
                const change = patch => update({ stages: stages.map((s, i) => i === index ? { ...s, ...patch } : s) });
                return (
                    <div className="pr-subform" key={index}>
                        <div className="pr-row">
                            <strong>Stage {index + 1}</strong>
                            <div className="pr-actions">
                                <button type="button" disabled={!index} onClick={() => move(index, -1)}>Move up</button>
                                <button type="button" disabled={index === stages.length - 1} onClick={() => move(index, 1)}>Move down</button>
                                <button type="button" onClick={() => update({ stages: stages.filter((_, i) => i !== index) })}>Remove</button>
                            </div>
                        </div>
                        <div className="pr-grid">
                            <label>Stage name *
                                <input list="placement-rounds" required maxLength={160} value={stage.name} placeholder="Choose or type a stage"
                                    onChange={e => change({ name: e.target.value })} />
                            </label>
                            <label>Description
                                <input maxLength={2000} value={stage.description || ''} onChange={e => change({ description: e.target.value })} />
                            </label>
                        </div>
                    </div>
                );
            })}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => update({ stages: [...stages, { name: '' }] })}>+ Add selection stage</button>
            <details>
                <summary>Winter internship, PPO and bond</summary>
                <p className="pr-caption">Leave blank to use company-wide terms.</p>
                {Object.entries(terms).map(([field, label]) => (
                    <label key={field}>{label}
                        <textarea maxLength={2000} value={draft[field] || ''} onChange={e => update({ [field]: e.target.value })} />
                    </label>
                ))}
            </details>
        </>
    );
}

function initialDraft(role, duplicate, season) {
    const now = new Date();
    const current = now.getFullYear() - (now.getMonth() < 6 ? 1 : 0);
    const source = role || { roleName: '', season: season || current, hiringFor: {}, components: [], stages: [] };
    return {
        ...source,
        splitPay: Boolean(source.mtechPay),
        locationText: source.locations?.join(', ') || '',
        ...(duplicate && { season: source.season + 1, noticeUrl: '', hireCount: '', hiresUrl: '' }),
    };
}

function payload(draft) {
    const { locationText, splitPay, mtechPay, ...role } = draft;
    delete role._id;
    return {
        ...role,
        season: Number(role.season),
        roleName: role.roleName.trim(),
        noticeUrl: role.noticeUrl?.trim() || undefined,
        hireCount: present(role.hireCount) ? Number(role.hireCount) : undefined,
        hiresUrl: role.hiresUrl?.trim() || undefined,
        locations: locationText.split(',').map(name => name.trim()).filter(Boolean),
        ...payPayload(role),
        mtechPay: splitPay ? payPayload(mtechPay) : undefined,
    };
}

function payPayload(role) {
    return {
        totalCTC: Number(role.totalCTC),
        basePay: present(role.basePay) ? Number(role.basePay) : undefined,
        usdRate: role.components.some(c => c.currency === 'USD') && role.usdRate ? Number(role.usdRate) : undefined,
        components: role.components.map(item => ({
            ...normalizeVesting(item), amount: present(item.amount) ? Number(item.amount) : undefined,
            optionCount: item.kind === 'esop' && present(item.optionCount) ? Number(item.optionCount) : undefined,
            exercisePrice: item.kind === 'esop' && present(item.exercisePrice) ? Number(item.exercisePrice) : undefined,
            sharePrice: item.kind === 'esop' && present(item.sharePrice) ? Number(item.sharePrice) : undefined,
            firstYear: item.timing === 'split' && present(item.firstYear) ? Number(item.firstYear) : undefined,
        })),
    };
}

function validate(role) {
    if (!role.roleName) return 'Enter a role name.';
    if (role.hiresUrl && !validHiresUrl(role.hiresUrl)) return 'Enter a valid HTTPS link to the selection list.';
    if (!Object.values(role.hiringFor).some(list => list.length)) return 'Select at least one eligible branch.';
    if (role.noticeUrl && !validNotice(role.noticeUrl)) return 'Use https://channeli.in/noticeboard/notice/ followed by the notice number.';
    if (role.stages.some(stage => !stage.name.trim())) return 'Name or remove each selection stage.';
    if (role.mtechPay && !canSplitPay(role.hiringFor)) return 'Select both BTech and MTech branches or turn off separate MTech compensation.';
    const mainError = validatePay(role);
    if (mainError) return mainError;
    if (role.mtechPay) {
        const error = validatePay(role.mtechPay);
        if (error) return 'MTech: ' + error;
    }
}

function validatePay(role) {
    for (const item of role.components) {
        if (!item.label.trim()) return 'Name or remove each compensation component.';
        if (item.kind === 'esop' && !item.amount && !item.optionCount) return 'Enter the ESOP grant value or number of options.';
        const schedule = item.vesting || [];
        const total = schedule.reduce((sum, percent) => sum + (percent ?? 0), 0);
        if (total > 100.000001 || (schedule.length && schedule.every(present) && total < 99.999999)) {
            return item.label + ' vesting must total 100%. Leave unknown years blank.';
        }
    }
}

export default function PlacementEditor({ role, company, branches, season, duplicate, onSave, onClose }) {
    const dialog = useRef(null);
    const [draft, setDraft] = useState(() => initialDraft(role, duplicate, season));
    const [preview, setPreview] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const update = patch => { setDraft(current => ({ ...current, ...patch })); setError(''); };
    const repeated = company.placementRoles?.some(entry => entry.season === Number(draft.season)
        && entry.roleName.toLowerCase() === draft.roleName.trim().toLowerCase() && (duplicate || entry._id !== role?._id));

    useEffect(() => {
        const node = dialog.current;
        node.showModal();
        return () => node.close();
    }, []);

    const submit = async event => {
        event.preventDefault();
        if (saving) return;
        const data = payload(draft);
        const message = validate(data);
        if (message) return setError(message);
        if (!preview) {
            setPreview(true);
            dialog.current.scrollTop = 0;
            return;
        }
        setSaving(true);
        try {
            await onSave(data);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save this role. Try again.');
            setSaving(false);
        }
    };

    return (
        <dialog className="pr-editor" aria-labelledby="pr-title" ref={dialog}
            onCancel={e => { e.preventDefault(); if (!saving) onClose(); }}>
            <form onSubmit={submit}>
                <header>
                    <h2 id="pr-title">{preview ? 'Preview' : duplicate ? 'Duplicate' : role ? 'Edit' : 'Add'} placement role</h2>
                    <p className="pr-caption">{company.name}</p>
                </header>
                {preview ? (
                    <PlacementCard role={payload(draft)} notes={company.placementNotes} branches={branches} />
                ) : (
                    <>
                        <fieldset>
                            <legend>Role details</legend>
                            <div className="pr-grid">
                                <label>Role name *
                                    <input required maxLength={160} value={draft.roleName} onChange={e => update({ roleName: e.target.value })} />
                                </label>
                                <label>Role category
                                    <select value={draft.roleCategory || ''} onChange={e => update({ roleCategory: e.target.value || undefined })}>
                                        <option value="">Automatic</option>
                                        {branches.roleCategories?.map(name => <option key={name}>{name}</option>)}
                                    </select>
                                </label>
                                <label>Season start year {draft.season && '(' + seasonLabel(draft.season) + ')'} *
                                    <input required type="number" min="1900" max="9998" value={draft.season} onChange={e => update({ season: e.target.value })} />
                                </label>
                                <label>Locations (comma separated)
                                    <input value={draft.locationText} onChange={e => update({ locationText: e.target.value })} />
                                </label>
                                <label>Channel-i notice URL
                                    <input type="url" placeholder="https://channeli.in/noticeboard/…" value={draft.noticeUrl || ''} onChange={e => update({ noticeUrl: e.target.value })} />
                                </label>
                                <label>Number of hires this season
                                    <input type="number" min="0" step="1" max={Number.MAX_SAFE_INTEGER} placeholder="Leave blank if unknown"
                                        value={draft.hireCount ?? ''} onChange={e => update({ hireCount: e.target.value })} />
                                </label>
                                <label>Selection list URL
                                    <input type="url" placeholder="https://…" value={draft.hiresUrl || ''} onChange={e => update({ hiresUrl: e.target.value })} />
                                </label>
                            </div>
                        </fieldset>
                        <fieldset><legend>Eligibility *</legend><EligibilityEditor {...{ draft, branches, update }} /></fieldset>
                        <fieldset>
                            <legend>Compensation</legend>
                            {(canSplitPay(draft.hiringFor) || draft.splitPay) && (
                                <label className="pr-check">
                                    <input type="checkbox" checked={draft.splitPay}
                                        onChange={e => update({ splitPay: e.target.checked, mtechPay: draft.mtechPay || { components: [] } })} />
                                    Separate MTech compensation
                                </label>
                            )}
                            {draft.splitPay && <h3>{basePackageLabel(draft.hiringFor)}</h3>}
                            <PlacementPayEditor draft={draft} update={update} />
                        </fieldset>
                        {draft.splitPay && (
                            <fieldset>
                                <legend>MTech compensation</legend>
                                <PlacementPayEditor draft={draft.mtechPay}
                                    update={patch => update({ mtechPay: { ...draft.mtechPay, ...patch } })} />
                            </fieldset>
                        )}
                        <fieldset><legend>Recruitment</legend><Recruitment {...{ draft, update }} /></fieldset>
                    </>
                )}
                <footer>
                    {repeated && <p className="pr-warning">This season already has a role with this name. Check the details before saving.</p>}
                    {error && <p role="alert" className="pr-warning">{error}</p>}
                    <div className="pr-actions">
                        <button className="btn btn-ghost" type="button" disabled={saving} onClick={onClose}>Cancel</button>
                        {preview && <button type="button" className="btn btn-outline" disabled={saving} onClick={() => setPreview(false)}>Edit</button>}
                        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : preview ? 'Save role' : 'Preview role'}</button>
                    </div>
                </footer>
            </form>
        </dialog>
    );
}
