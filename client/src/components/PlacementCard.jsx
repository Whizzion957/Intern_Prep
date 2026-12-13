import { basePackageLabel, compact, estimate, grantValue, groups, money, present, seasonLabel, summarizeBranches, terms, timings, validHiresUrl, validNotice, vestingSummary } from '../utils/placements';

const abbreviations = {
    'B.Tech. (Computer Science and Engineering)': 'CSE',
    'B.Tech. (Electronics & Communication Engineering)': 'ECE',
    'B.Tech. (Data Science and Artificial Intelligence)': 'DSAI',
    'B.Tech. (Electrical Engineering)': 'Electrical Engineering',
    'B.Arch.': 'Architecture',
};

function cutoff(value) {
    if (value === 'none') return 'No cutoff';
    return present(value) ? value + '+' : 'Unspecified';
}

function Eligibility({ role, branches }) {
    const eligible = Object.keys(groups).filter(key => role.hiringFor?.[key]?.length);
    return (
        <dl className="pr-eligibility">
            {eligible.map(key => {
                const { prefix, names } = summarizeBranches(role.hiringFor[key], branches[key], key);
                return (
                    <div key={key}>
                        <dt>{groups[key]}</dt>
                        <dd>{prefix} {names.map((name, i) => (
                            <span key={name} title={name}>
                                {i > 0 && ', '}{abbreviations[name] || name.replace(/^B\.Tech\. \((.*)\)$/, '$1')}
                            </span>
                        ))}</dd>
                    </div>
                );
            })}
            <div>
                <dt>CGPA</dt>
                <dd>{eligible.some(key => present(role.cgpa?.[key]))
                    ? eligible.map(key => groups[key] + ' ' + cutoff(role.cgpa[key] || role.cgpa.default)).join(' · ')
                    : cutoff(role.cgpa?.default)}</dd>
            </div>
            {role.eligibilityNotes && <div><dt>Criteria</dt><dd>{role.eligibilityNotes}</dd></div>}
        </dl>
    );
}

function OptionBreakdown({ item }) {
    const value = grantValue(item);
    const format = amount => present(amount) ? money(amount, item.currency) : '—';
    const count = present(item.optionCount) ? Number(item.optionCount) : null;
    const cost = count && present(item.exercisePrice) ? count * item.exercisePrice : null;
    const fraction = (amount, percent) => present(amount) && present(percent) ? amount * percent / 100 : null;
    return (
        <section className="pr-options">
            <div className="pr-row">
                <strong>{item.label}{item.conditional && ' · Conditional'}</strong>
                <strong>Year 1 · {item.inr == null ? 'Unknown' : money(item.inr)}</strong>
            </div>
            <p className="pr-caption">
                {present(item.amount) ? 'Employer-stated grant' : 'Estimated grant'} · {format(value)}
                {count && ' · ' + count.toLocaleString('en-IN') + ' options'}
            </p>
            {present(item.exercisePrice) && <p className="pr-caption">Exercise price · {format(item.exercisePrice)} per option{cost != null && ' · ' + format(cost) + ' to exercise all'}</p>}
            {present(item.sharePrice) && <p className="pr-caption">Reference share price · {format(item.sharePrice)}</p>}
            {item.vesting?.length ? (
                <div className="pr-vesting">
                    <table aria-label={item.label + ' vesting schedule'}>
                        <thead><tr><th>Year</th><th>Vesting</th>{count && <th>Options</th>}{cost != null && <th>Exercise cost</th>}<th>Grant value</th></tr></thead>
                        <tbody>
                            {item.vesting.map((percent, index) => (
                                <tr key={index}>
                                    <th scope="row">{index + 1}</th>
                                    <td>{present(percent) ? percent + '%' : '—'}</td>
                                    {count && <td>{fraction(count, percent)?.toLocaleString('en-IN') ?? '—'}</td>}
                                    {cost != null && <td>{format(fraction(cost, percent))}</td>}
                                    <td>{format(fraction(value, percent))}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : <p className="pr-caption">Vesting unspecified</p>}
            {!present(item.amount) && value != null && <p className="pr-caption">Estimate uses the positive difference between reference and exercise prices, multiplied by the option count.</p>}
            {item.notes && <p className="pr-caption">{item.notes}</p>}
        </section>
    );
}

export function Compensation({ role }) {
    if (!present(role.basePay)) {
        return (
            <div className="pr-metrics pr-ctc-only">
                <div>
                    <span>Official CTC</span>
                    <strong title={present(role.totalCTC) ? money(role.totalCTC) : undefined}>{compact(role.totalCTC)}</strong>
                </div>
                <p className="pr-caption">CTC breakdown is not officially available.</p>
            </div>
        );
    }
    const { rows, cash, total } = estimate(role);
    const hasUSD = rows.some(item => item.currency === 'USD');
    const conditional = rows.some(item => item.conditional && item.inr > 0);
    const unknownStock = rows.filter(item => item.kind === 'stock' && !present(item.vesting[0]));
    return (
        <div className="pr-comp">
            <div className="pr-metrics">
                {Object.entries({ 'Official CTC': role.totalCTC, 'Year 1 gross cash': cash, 'Year 1 total': total }).map(([label, value]) => (
                    <div key={label}>
                        <span>{label}</span>
                        <strong title={present(value) ? money(value) : undefined}>{compact(value)}</strong>
                    </div>
                ))}
            </div>
            <p className="pr-caption">Year 1 estimates are before tax. {conditional && 'Includes conditional payouts. '}</p>
            {rows.some(item => item.kind === 'esop') && <p className="pr-caption">ESOP values are estimates and are excluded from gross cash.</p>}
            {unknownStock.length > 0 ? (
                <p className="pr-caption">Year 1 total unavailable. First-year vesting is unknown for {unknownStock.map(item => item.label).join(', ')}.</p>
            ) : total == null && <p className="pr-warning">Incomplete estimate. Check grant values, payout timing and USD rate.</p>}
            <details className="pr-breakdown">
                <summary>CTC breakdown</summary>
                <div className="pr-amount"><strong>Base pay · annual</strong><strong>{money(role.basePay)}</strong></div>
                {rows.map((item, index) => item.kind === 'esop' ? <OptionBreakdown key={index} item={item} /> : (
                    <div key={index} className="pr-amount">
                        <div>
                            <strong>{item.label}{item.conditional && ' · Conditional'}</strong>
                            <p>{item.kind === 'benefit' ? 'Employer benefit' : item.kind === 'cash' ? 'Cash' : 'Stock'} · {timings[item.timing]}</p>
                            {item.kind === 'stock' && <p>{vestingSummary(item.vesting)}</p>}
                            {item.notes && <p>{item.notes}</p>}
                        </div>
                        <div>
                            <strong>{present(item.amount) ? money(item.amount, item.currency) : '—'}</strong>
                            <p>Year 1 · {item.inr == null ? 'Unknown' : money(item.inr)}</p>
                        </div>
                    </div>
                ))}
                {hasUSD && <p className="pr-caption">USD rate · {role.usdRate ? money(role.usdRate) + ' per $1' : 'Unspecified'}</p>}
                <p className="pr-caption">Cash includes base pay and first-year cash payouts. Total adds vested stock and employer benefits. Estimates use the listed components only.</p>
            </details>
        </div>
    );
}

export default function PlacementCard({ role, branches, notes = {}, children }) {
    const conditions = Object.keys(terms).filter(field => role[field] || notes?.[field]);
    const showList = validHiresUrl(role.hiresUrl);
    return (
        <article className="pr-card" id={role._id ? 'role-' + role._id : undefined}>
            <header className="pr-row">
                <div>
                    <h3>{role.roleName || 'Untitled role'}</h3>
                    <p className="pr-caption">{[role.season && seasonLabel(role.season), ...role.locations || []].filter(Boolean).join(' · ')}</p>
                    {(present(role.hireCount) || showList) && (
                        <div className="pr-actions pr-hires">
                            {present(role.hireCount) && <strong>{role.hireCount} {role.hireCount === 1 ? 'hire' : 'hires'}</strong>}
                            {showList && <a href={role.hiresUrl} target="_blank" rel="noopener noreferrer">View selection list ↗</a>}
                        </div>
                    )}
                </div>
                {children}
            </header>
            {role.mtechPay ? (
                <>
                    <section>
                        <h4>{basePackageLabel(role.hiringFor)}</h4>
                        <Compensation role={role} />
                    </section>
                    <section>
                        <h4>MTech</h4>
                        <Compensation role={role.mtechPay} />
                    </section>
                </>
            ) : <Compensation role={role} />}
            <Eligibility role={role} branches={branches} />
            {role.stages?.length > 0 && (
                <section>
                    <h4>Selection process</h4>
                    <ol className="pr-timeline">
                        {role.stages.map((stage, i) => (
                            <li key={i}><span>{stage.name}{stage.description && <small>{stage.description}</small>}</span></li>
                        ))}
                    </ol>
                </section>
            )}
            {conditions.length > 0 && (
                <dl className="pr-eligibility">
                    {conditions.map(key => <div key={key}><dt>{terms[key]}</dt><dd>{role[key] || notes[key]}</dd></div>)}
                </dl>
            )}
            {validNotice(role.noticeUrl) && (
                <footer className="pr-row">
                    <a href={role.noticeUrl} target="_blank" rel="noopener noreferrer">View Channel-i notice ↗</a>
                    <small>Campus network or IITR VPN may be required.</small>
                </footer>
            )}
        </article>
    );
}
