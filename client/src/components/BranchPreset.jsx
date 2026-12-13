import { programmes, programmeLabel } from '../utils/placements';

const combinations = {
    ug: [
        ['BTech', 'BS-MS'], ['BTech', 'B.Arch'], ['BTech', 'B.Des'],
        ['BTech', 'BS-MS', 'B.Des'], ['BTech', 'B.Arch', 'B.Des'],
    ],
    pg: [
        ['MTech', 'M.Sc'], ['MTech', 'M.Arch'], ['MTech', 'M.Des'],
        ['MTech', 'MBA'], ['MTech', 'MCA'], ['MTech', 'M.Sc', 'MCA'],
    ],
};

export default function BranchPreset({ group, options, selected, onChange }) {
    const all = [...new Set(options)];
    const level = group.toUpperCase();
    const types = programmes[group];
    const design = group === 'ug' ? 'B.Des' : 'M.Des';
    const presets = [
        [level + ' All', all],
        [level + ' All except ' + design, all.filter(name => !types[design].test(name))],
        ...Object.entries(types).map(([label, pattern]) => [
            programmeLabel(label), all.filter(name => pattern.test(name)),
        ]),
        ...combinations[group].map(labels => [
            labels.map(programmeLabel).join(' + '), all.filter(name => labels.some(label => types[label].test(name))),
        ]),
    ];
    const current = presets.find(([, names]) =>
        names.length && names.length === selected.length && names.every(name => selected.includes(name)));

    return (
        <select aria-label={level + ' branch preset'} value={current?.[0] || ''}
            onChange={event => onChange(presets.find(([label]) => label === event.target.value)[1])}>
            <option value="" disabled>{selected.length ? 'Custom selection' : 'Choose ' + level + ' preset'}</option>
            {presets.map(([label]) => <option key={label}>{label}</option>)}
        </select>
    );
}
