import { useState } from 'react';
import { Compensation } from './PlacementCard';
import { present, timings, usesVesting } from '../utils/placements';

const presets = {
    'Sign-on bonus': ['cash', 'first'],
    'Retention bonus': ['cash', 'unknown'],
    'Relocation bonus': ['cash', 'first'],
    'Performance bonus': ['cash', 'annual'],
    'Employer PF': ['benefit', 'annual'],
    'Gratuity': ['benefit', 'annual'],
    'Insurance premium': ['benefit', 'annual'],
    'RSUs': ['stock', 'vesting'],
    'ESOPs': ['esop', 'vesting'],
    'Custom component': ['cash', 'unknown'],
};

function Amount({ label, value, onChange, required = false, max, min = 0.01, step = 'any' }) {
    return (
        <label>{label}
            <input type="number" min={min} max={max} step={step} required={required}
                value={value ?? ''} onChange={event => onChange(event.target.value)} />
        </label>
    );
}

function Vesting({ item, update }) {
    const schedule = item.vesting || [];
    const unknown = item.kind === 'stock' && (item.vestingUnknown ?? (schedule.length > 0 && schedule.every(v => v === null)));
    const total = schedule.reduce((sum, v) => sum + Number(v || 0), 0);
    return (
        <>
            <label>Vesting years
                <select value={schedule.length} onChange={event => update({
                    vesting: Array.from({ length: Number(event.target.value) }, (_, i) => schedule[i] ?? ''),
                })}>
                    <option value={0}>Unspecified</option>
                    {Array.from({ length: Math.max(10, schedule.length) }, (_, i) => <option key={i}>{i + 1}</option>)}
                </select>
            </label>
            {item.kind === 'stock' && schedule.length > 0 && (
                <label className="pr-check">
                    <input type="checkbox" checked={unknown} onChange={e => update({ vestingUnknown: e.target.checked })} />
                    Vesting percentages unknown
                </label>
            )}
            {!unknown && schedule.map((value, index) => (
                <Amount key={index} label={'Year ' + (index + 1) + ' (%)'} min={0} max={100} value={value}
                    onChange={next => update({ vesting: schedule.map((v, i) => i === index ? next : v) })} />
            ))}
            {!!schedule.length && !unknown && (
                <p className="pr-caption pr-wide">
                    {schedule.some(present) && 'Allocated ' + total + '%. '}Leave unknown years blank. Enter 0 for a year with no vesting.
                </p>
            )}
        </>
    );
}

export default function PlacementPayEditor({ draft, update }) {
    const [preset, setPreset] = useState('Sign-on bonus');
    const items = draft.components;
    const add = () => {
        const [kind, timing] = presets[preset];
        const item = {
            label: preset === 'Custom component' ? '' : preset,
            kind, timing, currency: kind === 'stock' ? 'USD' : 'INR',
            conditional: ['Performance bonus', 'Retention bonus'].includes(preset),
        };
        update({ components: [...items, item] });
    };
    return (
        <>
            <p className="pr-caption">Enter full amounts, not lakhs. Use employer PF and insurance costs only. Include each payout once.</p>
            <div className="pr-grid">
                <Amount label="Official annual CTC (₹) *" value={draft.totalCTC} required onChange={totalCTC => update({ totalCTC })} />
                <Amount label="Annual base pay (₹, optional)" value={draft.basePay} onChange={basePay => update({ basePay })} />
                {items.some(item => item.currency === 'USD') && (
                    <Amount label="INR per USD" value={draft.usdRate} min={0.000001} onChange={usdRate => update({ usdRate })} />
                )}
            </div>
            {items.map((item, index) => {
                const change = patch => update({ components: items.map((old, i) => i === index ? { ...old, ...patch } : old) });
                return (
                    <div key={index} className="pr-grid pr-subform">
                        <div className="pr-row pr-wide">
                            <strong>{item.label || 'Custom component'}</strong>
                            <button type="button" onClick={() => update({ components: items.filter((_, i) => i !== index) })}>Remove</button>
                        </div>
                        <label>Component *
                            <input required maxLength={160} value={item.label} onChange={e => change({ label: e.target.value })} />
                        </label>
                        <label>Category
                            <select value={item.kind} onChange={e => change({
                                kind: e.target.value, timing: usesVesting(e.target.value) ? 'vesting' : 'unknown',
                            })}>
                                <option value="cash">Cash</option>
                                <option value="benefit">Employer benefit</option>
                                <option value="stock">Stock</option>
                                <option value="esop">ESOPs</option>
                            </select>
                        </label>
                        <Amount label={item.kind === 'esop' ? 'Employer-stated grant value' : item.kind === 'stock' ? 'Total grant value *' : 'Amount *'}
                            value={item.amount} required={item.kind !== 'esop'} onChange={amount => change({ amount })} />
                        <label>Currency
                            <select value={item.currency} onChange={e => change({ currency: e.target.value })}>
                                <option>INR</option><option>USD</option>
                            </select>
                        </label>
                        {item.kind === 'esop' && (
                            <>
                                <p className="pr-caption pr-wide">Enter the grant value or option count. Use the same currency for both prices. Leave undisclosed prices blank.</p>
                                <Amount label="Number of options" min={1} step={1} value={item.optionCount} onChange={optionCount => change({ optionCount })} />
                                <Amount label="Exercise price per option" min={0} value={item.exercisePrice} onChange={exercisePrice => change({ exercisePrice })} />
                                <Amount label="Reference share price" min={0} value={item.sharePrice} onChange={sharePrice => change({ sharePrice })} />
                            </>
                        )}
                        {usesVesting(item.kind) ? <Vesting item={item} update={change} /> : (
                            <label>Payout
                                <select value={item.timing} onChange={e => change({ timing: e.target.value })}>
                                    {Object.entries(timings).filter(([key]) => key !== 'vesting').map(([key, label]) => (
                                        <option key={key} value={key}>{label}</option>
                                    ))}
                                </select>
                            </label>
                        )}
                        {item.timing === 'split' && <Amount label="First-year amount" min={0} max={item.amount}
                            value={item.firstYear} onChange={firstYear => change({ firstYear })} />}
                        <label className="pr-check">
                            <input type="checkbox" checked={!!item.conditional} onChange={e => change({ conditional: e.target.checked })} />
                            Conditional payout
                        </label>
                        <label className="pr-wide">Payout details or conditions
                            <input maxLength={2000} value={item.notes || ''} onChange={e => change({ notes: e.target.value })} />
                        </label>
                    </div>
                );
            })}
            <div className="pr-actions">
                <select aria-label="Component to add" value={preset} onChange={e => setPreset(e.target.value)}>
                    {Object.keys(presets).map(name => <option key={name}>{name}</option>)}
                </select>
                <button type="button" className="btn btn-outline btn-sm" onClick={add}>+ Add component</button>
            </div>
            <Compensation role={draft} />
        </>
    );
}
