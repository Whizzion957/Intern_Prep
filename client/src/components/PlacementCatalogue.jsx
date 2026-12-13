import ReportButton from './ReportButton';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { companyAPI } from '../services/api';
import { seasonLabel } from '../utils/placements';
import PlacementCard from './PlacementCard';
import PlacementEditor from './PlacementEditor';
import './Placements.css';

export default function PlacementCatalogue({ company, isAdmin, onChange, branches, retryBranches }) {
    const roles = company.placementRoles || [];
    const notes = company.placementNotes;
    const seasons = [...new Set(roles.map(role => role.season))].sort((a, b) => b - a);
    const [params] = useSearchParams();
    const [selected, setSelected] = useState(() => Number(params.get('season')));
    const season = seasons.includes(selected) ? selected : seasons[0];
    const { hash } = useLocation();
    useEffect(() => {
        if (hash.startsWith('#role-')) document.getElementById(hash.slice(1))?.scrollIntoView();
    }, [hash, season]);
    const [editing, setEditing] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState('');

    const open = (role, duplicate = false) => {
        setError('');
        setEditing({ role, duplicate });
    };

    const remove = async role => {
        if (!window.confirm('Delete ' + role.roleName + ' for ' + seasonLabel(role.season) + '?')) return;
        setDeleting(true);
        setError('');
        try {
            const { data } = await companyAPI.deletePlacement(company._id, role._id);
            onChange(data);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not delete this role.');
        } finally {
            setDeleting(false);
        }
    };

    const save = async draft => {
        const roleId = !editing.duplicate && editing.role?._id;
        const { data } = roleId
            ? await companyAPI.updatePlacement(company._id, roleId, draft)
            : await companyAPI.createPlacement(company._id, draft);
        onChange(data);
        setSelected(draft.season);
        setEditing(null);
    };

    return (
        <section className="roles-section pr-catalogue">
            <header className="pr-row">
                <h2>Placement roles</h2>
                <div className="pr-actions">
                    {seasons.length > 0 && (
                        <select aria-label="Placement season" value={season} onChange={e => setSelected(Number(e.target.value))}>
                            {seasons.map(year => <option value={year} key={year}>{seasonLabel(year)}</option>)}
                        </select>
                    )}
                    {isAdmin && <button className="btn btn-primary btn-sm" disabled={!branches || deleting} onClick={() => open(null)}>+ Add placement role</button>}
                </div>
            </header>
            {branches === false && <p role="alert">Branch list unavailable. <button className="btn btn-ghost" onClick={() => retryBranches()}>Retry</button></p>}
            {error && <p role="alert" className="alert alert-error">{error}</p>}
            {notes?.recruitment && <p className="pr-caption">{notes.recruitment}</p>}
            {!roles.length && <p className="company-empty-note">No placement roles yet.</p>}
            {roles.filter(role => role.season === season).map(role => (
                <PlacementCard role={role} key={role._id} branches={branches || {}} notes={notes}>
                    <ReportButton subject={company.name} track="placement" role={role} />
                    {isAdmin && (
                        <div className="pr-actions">
                            <button disabled={!branches || deleting} onClick={() => open(role)}>Edit</button>
                            <button disabled={!branches || deleting} onClick={() => open(role, true)}>Duplicate</button>
                            <button disabled={deleting} className="text-error" onClick={() => remove(role)}>Delete</button>
                        </div>
                    )}
                </PlacementCard>
            ))}
            {editing && (
                <PlacementEditor {...editing} company={company} branches={branches} season={season}
                    onSave={save} onClose={() => setEditing(null)} />
            )}
        </section>
    );
}
