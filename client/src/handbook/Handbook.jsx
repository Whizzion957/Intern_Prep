import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { seasonLabel } from '../utils/placements';
import { catalogue, chapters, content, included, defaults, appearance, presets } from './catalogue';
import { generate } from './generate';
import Preview from './Preview';
import './handbook.css';

function Check({ rows, chosen, toggle, children, name }) {
    const count = rows.filter(row => chosen.has(row.key)).length;
    const input = <input type="checkbox" aria-label={name} checked={count > 0 && count === rows.length}
        ref={node => { if (node) node.indeterminate = count > 0 && count < rows.length; }}
        onChange={event => toggle(rows, event.target.checked)} />;
    return name ? input : <label>{input}{children}</label>;
}

function Selection({ rows, chosen, toggle, categories }) {
    const [filters, setFilters] = useState({});
    const search = filters.search?.trim().toLowerCase();
    const matches = rows.filter(row => (!filters.category || row.category === filters.category)
        && (!filters.group || row.group === filters.group)
        && (!filters.role || row.roles.includes(filters.role))
        && (!filters.type || row.type === filters.type)
        && (!search || [row.label, row.group, row.section, ...row.roles].join(' ').toLowerCase().includes(search)));
    const groups = chapters(matches, categories);
    const byKey = new Map(rows.map(row => [row.key, row]));
    const props = { chosen, toggle };
    function filter(key, label, values) {
        return <select className="form-select" aria-label={label} value={filters[key] || ''}
            onChange={event => setFilters({ ...filters, [key]: event.target.value })}>
            <option value="">{label}</option>
            {[...new Set(values)].sort().map(value => <option key={value} value={value}>{key === 'type' ? content[value] : value}</option>)}
        </select>;
    }
    return <>
        <div className="book-filters">
            <input className="form-input" type="search" aria-label="Search content" placeholder="Search content"
                value={filters.search || ''} onChange={event => setFilters({ ...filters, search: event.target.value })} />
            {filter('group', 'All companies', rows.map(r => r.group))}
            {filter('category', 'All categories', rows.map(r => r.category))}
            {filter('role', 'All roles', rows.flatMap(r => r.roles))}
            {filter('type', 'All content', rows.map(r => r.type))}
        </div>
        <div className="book-actions">
            <button className="btn btn-secondary btn-sm" onClick={() => toggle(matches, true)}>Select all shown</button>
            {matches.length < rows.length && <button className="btn btn-secondary btn-sm" onClick={() => toggle(matches, true, true)}>Select only shown</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => toggle(matches, false)}>Clear shown</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setFilters({})}>Reset filters</button>
        </div>
        {!matches.length && <p>No matching entries.</p>}
        <div className="book-tree">
            {groups.map(group => <details key={group.id || group.name}>
                <summary><Check name={'Select ' + group.name} rows={group.rows} {...props} />
                    <strong>{group.name}</strong>
                    <small>{group.rows.filter(r => chosen.has(r.key)).length} / {group.rows.length}</small></summary>
                {Object.entries(Object.groupBy(group.rows, r => r.section)).map(([section, list]) =>
                    <div className="book-section" key={section}>
                        <Check rows={list} {...props}><strong>{section}</strong></Check>
                        {list.map(row => <div key={row.key} className={row.parent ? 'book-child' : ''}>
                            <Check rows={[row]} {...props}>{row.label}
                                {row.item && <small>{row.oaYear} · {row.roles.join(', ')}</small>}
                                {row.parent && <small>↳ {byKey.get(row.parent)?.label}</small>}
                            </Check>
                        </div>)}
                    </div>)}
            </details>)}
        </div>
    </>;
}

export default function Handbook() {
    const [options, setOptions] = useState(() => defaults());
    const [excluded, setExcluded] = useState(new Set());
    const [step, setStep] = useState(0);
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [progress, setProgress] = useState('');
    const controller = useRef(null);
    useEffect(() => () => controller.current?.abort(), []);
    const { data, isError, refetch } = useQuery({
        queryKey: ['export-catalogue'], gcTime: 0, retry: false,
        queryFn: async ({ signal }) => (await api.get('/admin/exports/catalogue', { signal })).data,
    });
    const all = useMemo(() => data ? catalogue(data) : [], [data]);
    if (isError) return <button className="btn btn-secondary" onClick={() => refetch()}>Retry loading catalogue</button>;
    if (!data) return <p role="status">Loading export catalogue…</p>;
    const rows = included(all, options);
    const available = new Set(rows.filter(row => !excluded.has(row.key)).map(row => row.key));
    const selected = rows.filter(row => available.has(row.key) && (!row.parent || available.has(row.parent)));
    const chosen = new Set(selected.map(r => r.key));
    const groups = chapters(selected, data.companyCategories);
    const counts = [
        [groups.filter(g => g.id).length, 'companies'], [selected.filter(r => r.role).length, 'roles'],
        [selected.filter(r => r.kind === 'question').length, 'experiences'],
        [selected.filter(r => r.kind === 'solution').length, 'solutions'],
        [selected.filter(r => r.kind === 'resource').length, 'resources'],
    ];
    function toggle(list, checked, only = false) {
        const keys = new Set(list.map(r => r.key));
        if (checked) {
            const parents = new Map(rows.map(row => [row.key, row.parent]));
            for (const key of keys) if (parents.get(key)) keys.add(parents.get(key));
        } else {
            const children = Object.groupBy(rows.filter(row => row.parent), row => row.parent);
            for (const key of keys) for (const child of children[key] || []) keys.add(child.key);
        }
        const next = new Set(only ? all.map(row => row.key) : excluded);
        for (const key of keys) {
            if (checked) next.delete(key);
            else next.add(key);
        }
        setExcluded(next);
    }
    function update(key, value) {
        const next = { ...options, [key]: value };
        if (key === 'role' && !value) next.pay = false;
        if (key === 'pay' && value) next.role = true;
        setOptions(next);
    }
    function checks(fields) {
        return <div className="book-checks">{Object.entries(fields).map(([key, label]) =>
            <label key={key}><input type="checkbox" checked={options[key]}
                onChange={event => update(key, event.target.checked)} />{label}</label>)}</div>;
    }
    function years(track, field, title) {
        const choices = [...new Set(all.filter(r => r.track === track && r.year).map(r => r.year))].sort((a,b) => b-a);
        const values = options[field];
        return options[track] && choices.length > 0 && <fieldset><legend>{title}</legend>
            <div className="book-actions">
                <button aria-pressed={!values.length} onClick={() => update(field, [])}>All</button>
                {choices.map(year => <button key={year} aria-pressed={values.includes(year)}
                    onClick={() => update(field, values.includes(year) ? values.filter(v => v !== year) : [...values, year])}>
                    {track === 'placement' ? seasonLabel(year) : year}
                </button>)}
            </div>
        </fieldset>;
    }
    async function build() {
        const task = new AbortController();
        controller.current = task;
        setError('');
        setProgress('Preparing handbook…');
        try {
            const pdf = await generate(data, groups, options, task.signal, setProgress);
            if (!task.signal.aborted) { setResult(pdf); setStep(2); }
        } catch (err) {
            if (!task.signal.aborted) setError(err.response?.data?.message || err.message || 'Could not generate the PDF.');
        } finally {
            if (controller.current === task) setProgress('');
        }
    }
    return <section className="book-panel">
        <div className="book-head"><h2>PDF handbook</h2><span>{['Configure', 'Select content', 'Preview'][step]} · {step + 1} / 3</span></div>
        {step === 0 && <>
            <div className="book-fields">
                <label>Preset<select className="form-select" value={options.preset}
                    onChange={e => { setOptions(defaults(e.target.value)); setExcluded(new Set()); }}>
                    {presets.map(p => <option key={p}>{p}</option>)}</select></label>
                <label>Document title<input className="form-input" maxLength={90} value={options.title}
                    onChange={event => update('title', event.target.value)} /></label>
            </div>
            <fieldset><legend>Tracks</legend>{checks({ placement: 'Placements', internship: 'Internships' })}</fieldset>
            {years('placement', 'seasons', 'Placement seasons')}
            {years('internship', 'years', 'Internship years')}
            <fieldset><legend>Include</legend>{checks(content)}</fieldset>
            <fieldset><legend>Presentation</legend>{checks(appearance)}</fieldset>
            <small>Hiding credits removes generated names and enrollment numbers. Details written inside submissions may still appear.</small>
        </>}
        {step === 1 && !progress && <Selection rows={rows} chosen={chosen} toggle={toggle} categories={data.companyCategories} />}
        {step === 2 && <Preview result={result} />}
        {error && <p role="alert">{error} <button className="btn btn-secondary" onClick={() => { setError(''); refetch(); }}>Refresh catalogue</button></p>}
        <div className="book-foot">
            {progress ? <><span role="status">{progress}</span><button className="btn btn-secondary" onClick={() => controller.current.abort()}>Cancel</button></>
                : <><small>{counts.map(([n,label]) => n + ' ' + (n === 1 ? (label === 'companies' ? 'company' : label.slice(0, -1)) : label)).join(' · ')}</small>
                    <div className="book-actions">
                        {step > 0 && <button className="btn btn-secondary" onClick={() => { setStep(step-1); setResult(null); setError(''); }}>Back</button>}
                        {step === 0 && <button className="btn btn-primary" disabled={!options.title.trim() || !rows.length}
                            onClick={() => setStep(1)}>Select content</button>}
                        {step === 1 && <button className="btn btn-primary" disabled={!selected.length} onClick={build}>Generate preview</button>}
                    </div></>}
        </div>
    </section>;
}
