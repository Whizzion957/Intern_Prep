import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context';
import { GoogleSignInButton } from '../components';
import { authAPI, publicAPI } from '../services/api';
import { getReturnPath } from '../utils/loginReturn';
import './LoginPage.css';

const CHANNELI_ERRORS = {
    unavailable: 'Channel-i sign-in is temporarily unavailable. You can still use Google.',
    expired: 'This Channel-i sign-in attempt expired. Start again below.',
    cancelled: 'Channel-i sign-in was cancelled. You can try again below.',
    conflict: 'Your Channel-i details match conflicting accounts. Contact the site admins so they can help you keep your submissions.',
    timeout: 'Channel-i took too long to respond. Start a new sign-in or continue with Google.',
    configuration: 'Channel-i rejected the app credentials. Please notify an admin and use Google for now.',
    exchange: 'The server could not complete authorization with Channel-i. Try signing in again or use Google.',
    profile: 'The server could not retrieve your Channel-i profile. Try again or use Google.',
    account: 'We could not save your account details. Please contact an admin.',
    state: 'We could not retrieve your sign-in request. Please start again.',
    session: 'We could not start your session. Please contact an admin.',
    failed: 'Channel-i sign-in failed. Try again or continue with Google.',
};

const LoginPage = () => {
    const { loginWithGoogle, error } = useAuth();
    const [stats, setStats] = useState(null);
    const [searchParams] = useSearchParams();
    const next = getReturnPath(searchParams.get('next'));
    const channeliErrorCode = searchParams.get('channeliError');
    const channeliError = Object.hasOwn(CHANNELI_ERRORS, channeliErrorCode) ? CHANNELI_ERRORS[channeliErrorCode] : null;

    // Real totals, so the page says what's actually inside (counts need no login)
    useEffect(() => {
        publicAPI.getStats().then(({ data }) => setStats(data)).catch(() => { });
    }, []);

    return (
        <div className="login-page">
            <div className="login-backdrop" aria-hidden="true" />

            <main className="login-layout">
                <section className="login-intro">
                    <div className="login-brand">
                        <img src="/cp.svg" className="brand-mark" width="30" height="30" alt="" />
                        <span className="brand-name">cp.iitr</span>
                    </div>

                    <h1>Career Preparation at IIT Roorkee</h1>

                    <p className="login-lede">
                        Prepare for internships and placements with interview questions, online assessments,
                        company notes, and resources shared by IIT Roorkee students.
                    </p>
                    <p className="login-aside">CP season. This time, HR is a test case.</p>

                    <dl className="login-stats">
                        <div>
                            <dd>{stats ? stats.questions : '-'}</dd>
                            <dt>Questions</dt>
                        </div>
                        <div>
                            <dd>{stats ? stats.companies : '-'}</dd>
                            <dt>Companies</dt>
                        </div>
                        <div>
                            <dd>{stats ? stats.students : '-'}</dd>
                            <dt>Students</dt>
                        </div>
                    </dl>
                </section>

                <section className="login-panel">
                    <div className="login-card">
                        <h2>Sign in to continue</h2>
                        <p className="card-sub">Use your IIT Roorkee Google or Channel-i account.</p>

                        {(error || channeliError) && <div className="alert alert-error" role="alert">{error || channeliError}</div>}

                        <GoogleSignInButton onCredential={loginWithGoogle} />

                        <div className="login-channeli">
                            <a className="btn btn-secondary" href={authAPI.channeliLoginUrl(next)}>Continue with Channel-i</a>
                            <p className="login-note">
                                For off-campus Channel-i sign-in, connect to the IITR VPN with Cisco AnyConnect first.
                                {' '}<a href="https://www.iitr.ac.in/support/faq/userguide/How_to_connect_VPN.pdf" target="_blank" rel="noreferrer">IITR VPN guide</a>
                            </p>
                        </div>
                    </div>
                </section>
            </main>
        </div>
    );
};

export default LoginPage;
