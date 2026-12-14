import { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { compact, seasonLabel } from '../utils/placements';
import { catalogueSections, programmePatterns, placementSorts, internSorts } from '../utils/catalogue';
import { companyAPI } from '../services/api';
import { getTrack, getRememberedTrack, withTrack } from '../utils/tracks';
import './Companies.css';

const logoTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];

function AddCompanyDialog({ initialName, onClose, categories, track }) {
    const dialog = useRef(null);
    const navigate = useNavigate();
    const [name, setName] = useState(initialName);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [existing, setExisting] = useState(null);

    useEffect(() => {
        const node = dialog.current;
        node.showModal();
        return () => node.close();
    }, []);

    const submit = async (event) => {
        event.preventDefault();
        if (saving || existing || !name.trim()) return;
        const logo = event.currentTarget.elements.logo.files[0];
        if (logo && (!logoTypes.includes(logo.type) || logo.size > 4 * 1024 * 1024)) {
            setError('Choose a JPEG, PNG, WebP or GIF up to 4 MB.');
            return;
        }
        const body = new FormData();
        body.append('name', name.trim());
        const category = event.currentTarget.elements.category.value;
        if (category) body.append('category', category);
        if (logo) body.append('logo', logo);
        setSaving(true);
        setError('');
        try {
            const { data } = await companyAPI.create(body);
            navigate(withTrack(`/companies/${data._id}`, track));
        } catch (err) {
            setExisting(err.response?.data?.company || null);
            setError(err.response?.data?.message || 'Could not add the company. Please try again.');
            setSaving(false);
        }
    };

    return (
        <dialog ref={dialog} className="add-company-dialog" aria-labelledby="add-company-title"
            onCancel={event => {
                event.preventDefault();
                if (!saving) onClose();
            }}>
            <form onSubmit={submit}>
                <h2 id="add-company-title">Add company</h2>
                <p>Companies appear in both Internships and Placements.</p>
                <label className="form-label" htmlFor="company-name">Company name</label>
                <input id="company-name" className="form-input" value={name} required disabled={saving}
                    onChange={event => {
                        setName(event.target.value);
                        setExisting(null);
                        setError('');
                    }} />
                <label className="form-label" htmlFor="add-category">Category</label>
                <select id="add-category" className="form-input" name="category" disabled={saving}>
                    <option value="">Choose a category (optional)</option>
                    {categories.map(name => <option key={name}>{name}</option>)}
                </select>
                <label className="form-label" htmlFor="company-logo">Logo (optional)</label>
                <input id="company-logo" name="logo" type="file" accept={logoTypes.join(',')}
                    disabled={saving} aria-describedby="company-logo-hint" />
                <p id="company-logo-hint">JPEG, PNG, WebP or GIF up to 4 MB</p>
                {error && <div role="alert" className="alert alert-error">{error}</div>}
                <footer>
                    <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
                    {existing ? (
                        <Link className="btn btn-primary" to={withTrack(`/companies/${existing._id}`, track)}>View company</Link>
                    ) : (
                        <button type="submit" className="btn btn-primary" disabled={saving || !name.trim()}>
                            {saving ? 'Adding…' : 'Add company'}
                        </button>
                    )}
                </footer>
            </form>
        </dialog>
    );
}

const icons = {
    'HFT & Market Making': 'M13 2L4 14h7l-1 8 10-13h-8z',
    'Quant & Trading': 'M3 19h18M4 15l6-6 4 4 7-9m-6 0h6v6',
    'Software & Platforms': 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
    'AI, Data & Analytics': 'M4 20V10h4v10zm6 0V4h4v16zm6 0v-7h4v7z',
    'Banking & Finance': 'M2 9l10-6 10 6H2zm4 3v6m6-6v6m6-6v6M3 21h18',
    'Fintech & Payments': 'M2 5h20v14H2zM2 10h20M6 15h4',
    'Consulting & Advisory': 'M3 7h18v13H3zM9 7V4h6v3M3 12h18m-9 0v3',
    'Semiconductors, Hardware & Networks': 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
    'Consumer Tech & Commerce': 'M5 8h14l2 13H3zM9 10V6a3 3 0 016 0v4',
    'IT & Business Services': 'M3 4h18v13H3zM8 21h8m-4 0v-4',
    'Core Engineering & Industry': 'M3 21V4h4v8l7-5v5l7-5v14zM7 17h2m5 0h2',
    Education: 'M2 9l10-5 10 5-10 5zM6 11v6l6 3 6-3v-6m4-2v8',
};

function CompanyCard({ item, track, season, sort, rank }) {
    const [failed, setFailed] = useState(false);
    const { name, logo, role, amount, label, count, hires } = item;
    const placement = track === 'placement';
    const unlisted = placement && !count;
    const suffix = placement && season && count ? '?season=' + season : '';
    const missingPay = sort === 'basePay' ? 'Base pay unavailable'
        : sort === 'estimate' ? 'Estimate unavailable' : 'Pay unavailable';
    return (
        <Link className="catalogue-card" to={withTrack('/companies/' + item._id + suffix, track)}>
            <span className="catalogue-logo">
                {logo && !failed ? <img src={logo} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : name.slice(0, 2).toUpperCase()}
            </span>
            <span className="catalogue-info">
                <strong>{rank && <small>#{rank} </small>}{name}</strong>
                <span>{unlisted ? item.category : role || 'No roles listed'}{count > 1 && ' · +' + (count - 1) + ' more'}</span>
                {!unlisted && <span className="catalogue-pay">
                    {sort === 'hires' && <b>{hires == null ? 'Hires unknown' : hires + (hires === 1 ? ' hire' : ' hires')}</b>}
                    {amount != null ? <b>{compact(amount)}{!placement && '/mo'}</b> : missingPay}
                    {amount != null && label && <small>{label}</small>}
                </span>}
            </span>
        </Link>
    );
}

function Catalogue({ data, track, params, change, reset }) {
    const { companies, companyCategories, roleCategories, branches } = data;
    const placement = track === 'placement';
    const seasons = useMemo(() => [...new Set(companies.flatMap(c => (c.placementRoles || []).map(r => r.season)))]
        .sort((a, b) => b - a), [companies]);
    const sorts = placement ? placementSorts : internSorts;
    const pick = (key, options) => options.includes(params.get(key)) ? params.get(key) : '';
    const sort = pick('sort', Object.keys(sorts)) || Object.keys(sorts)[0];
    const season = placement ? Number(pick('season', seasons.map(String))) || seasons[0] : undefined;
    const programme = pick('programme', Object.keys(programmePatterns));
    const names = [...new Set(Object.values(branches).flat())].filter(name => !programme || programmePatterns[programme].test(name));
    const branch = pick('branch', names);
    const category = pick('category', companyCategories);
    const roleCategory = pick('role', roleCategories);
    const paid = params.get('paid') === '1';
    const search = params.get('search') || '';
    const overall = params.get('view') === 'overall';
    const { results, unlisted } = useMemo(() => catalogueSections(companies, {
        placement, season, sort, programme, branch, category, roleCategory, paid, search,
    }), [companies, placement, season, sort, programme, branch, category, roleCategory, paid, search]);
    const grouped = useMemo(() => {
        const byCategory = new Map();
        for (const item of results) {
            if (!byCategory.has(item.category)) byCategory.set(item.category, []);
            byCategory.get(item.category).push(item);
        }
        return byCategory;
    }, [results]);
    const groups = overall ? ['Overall ranking'] : companyCategories;
    const metric = ['name', 'hires'].includes(sort) ? Object.values(sorts)[0] : sorts[sort];
    const select = (key, title, value, options, placeholder) => (
        <label>{title}
            <select value={value ?? ''} onChange={e => change(key, e.target.value)}>
                {placeholder && <option value="">{placeholder}</option>}
                {options.map(option => <option key={option} value={option}>
                    {key === 'season' ? seasonLabel(option) : key === 'sort' ? sorts[option] : option}
                </option>)}
            </select>
        </label>
    );

    return <>
        <section className="catalogue-tools" aria-label="Catalogue filters">
            <div className="catalogue-fields">
                <label>Search
                    <input type="search" value={search} placeholder="Company name" onChange={e => change('search', e.target.value)} />
                </label>
                {select('category', 'Category', category, companyCategories, 'All categories')}
                {placement && select('season', 'Season', season, seasons, !seasons.length && 'No seasons')}
                {select('sort', 'Sort by', sort, Object.keys(sorts))}
            </div>
            <details open={Boolean(programme || branch || roleCategory)}>
                <summary>Eligibility &amp; role {programme || branch || roleCategory ? '· Filtered' : ''}</summary>
                <div className="catalogue-fields">
                    {select('programme', 'Programme', programme, Object.keys(programmePatterns), 'All programmes')}
                    {select('branch', 'Branch', branch, names, 'All branches')}
                    {select('role', 'Role', roleCategory, roleCategories, 'All roles')}
                </div>
            </details>
            <label><input type="checkbox" checked={paid} onChange={() => change('paid', paid ? '' : '1')} /> Pay available only</label>
            <button className="btn btn-ghost btn-sm" onClick={reset}>Reset</button>
        </section>
        <div className="catalogue-controls">
            <span aria-live="polite">{results.length} {results.length === 1 ? 'company' : 'companies'} · Highest matching {metric === placementSorts.totalCTC ? 'CTC' : metric.toLowerCase()}
                {sort === 'hires' && ' · Hires summed by role'}</span>
            <div>
                <button aria-pressed={!overall} onClick={() => change('view', '')}>Grouped</button>
                <button aria-pressed={overall} onClick={() => change('view', 'overall')}>Overall ranking</button>
            </div>
        </div>
        {!results.length && !unlisted.length && <p>No matching companies. Try clearing a filter.</p>}
        {groups.map((group, index) => {
            const items = overall ? results : (grouped.get(group) || []);
            if (!items.length) return null;
            return (
                <details key={group} open className="catalogue-group" style={{ '--accent': ['#8878ee', '#12a68a', '#448ee8', '#da8242'][index % 4] }}>
                    <summary>
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
                            <path d={icons[group] || 'M4 5h16M4 12h16M4 19h16'} />
                        </svg>
                        {group}<small>{items.length}</small>
                    </summary>
                    <div className="catalogue-grid">
                        {items.map((item, i) => <CompanyCard key={item._id} {...{ item, track, season, sort }}
                            rank={overall && sort !== 'name' && item.score != null ? i + 1 : null} />)}
                    </div>
                </details>
            );
        })}
        {unlisted.length > 0 && (
            <details className="catalogue-group" open={Boolean(search.trim()) || !results.length}
                style={{ '--accent': 'var(--text-secondary)' }}>
                <summary>
                    No placement roles recorded{season && (season === seasons[0] ? ' since ' : ' in ') + seasonLabel(season)}
                    <small>{unlisted.length}</small>
                </summary>
                <div className="catalogue-grid">
                    {unlisted.map(item => <CompanyCard key={item._id} item={item} track={track} />)}
                </div>
            </details>
        )}
    </>;
}

export default function Companies() {
    const [adding, setAdding] = useState(false);
    const [params, setParams] = useSearchParams();
    const track = getTrack(useLocation()) || getRememberedTrack() || 'internship';
    const { data, isError, refetch } = useQuery({
        queryKey: ['company-catalogue'],
        queryFn: async ({ signal }) => (await companyAPI.getCatalogue(signal)).data,
    });
    const change = (key, value) => {
        const next = new URLSearchParams(params);
        if (key === 'programme') next.delete('branch');
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    };
    const reset = () => setParams({ track }, { replace: true });
    return (
        <div className="companies-page">
            <header className="page-header">
                <h1>Companies</h1>
                <button className="btn btn-primary" aria-haspopup="dialog" onClick={() => setAdding(true)}>+ Add company</button>
            </header>
            {adding && <AddCompanyDialog initialName={params.get('search')?.trim() || ''} track={track}
                categories={data?.companyCategories || []} onClose={() => setAdding(false)} />}
            {data ? <Catalogue {...{ data, track, params, change, reset }} />
                : isError ? <p role="alert">Could not load companies. <button className="btn btn-ghost" onClick={() => refetch()}>Retry</button></p>
                    : <p role="status">Loading companies…</p>}
        </div>
    );
}
