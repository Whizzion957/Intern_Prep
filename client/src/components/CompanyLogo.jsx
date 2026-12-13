import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { companyAPI } from '../services/api';

const types = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];

export default function CompanyLogo({ company, initials, canEdit, onSave }) {
    const input = useRef(null);
    const queryClient = useQueryClient();
    const [draft, setDraft] = useState(null);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const src = draft?.url || company.logo;

    useEffect(() => () => {
        if (draft) URL.revokeObjectURL(draft.url);
    }, [draft]);

    const choose = event => {
        const file = event.target.files[0];
        event.target.value = '';
        if (!file) return;
        if (!types.includes(file.type) || file.size > 4 * 1024 * 1024) {
            setError('Choose a JPEG, PNG, WebP or GIF up to 4 MB.');
            return;
        }
        setError('');
        setDraft({ file, url: URL.createObjectURL(file) });
    };

    const save = async () => {
        if (saving || !draft) return;
        setSaving(true);
        setError('');
        try {
            const body = new FormData();
            body.append('logo', draft.file);
            const { data } = await companyAPI.updateLogo(company._id, body);
            onSave(data.logo);
            setDraft(null);
            for (const key of ['company-catalogue', 'questions', 'dashboard-question-summary', 'question-filter-company']) {
                queryClient.invalidateQueries({ queryKey: [key] });
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save the logo. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="company-logo-area">
            <div className="company-header-logo">
                {src ? (
                    <img src={src} alt={company.name} onError={() => {
                        if (draft) {
                            setDraft(null);
                            setError('Could not preview this image. Choose another file.');
                        }
                    }} />
                ) : <span>{initials}</span>}
            </div>
            {canEdit && (
                <>
                    <input hidden ref={input} type="file" accept={types.join(',')} onChange={choose} />
                    {draft ? (
                        <div className="company-logo-actions">
                            <button type="button" className="btn btn-ghost btn-sm" disabled={saving}
                                onClick={() => { setDraft(null); setError(''); }}>Cancel</button>
                            <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={save}>
                                {saving ? 'Saving…' : 'Save logo'}
                            </button>
                        </div>
                    ) : (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current.click()}>
                            {company.logo ? 'Edit logo' : 'Add logo'}
                        </button>
                    )}
                    {error && <p role="alert">{error}</p>}
                </>
            )}
        </div>
    );
}
