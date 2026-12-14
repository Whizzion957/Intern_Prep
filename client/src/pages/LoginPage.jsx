import { useEffect, useState } from 'react';
import { useAuth } from '../context';
import { GoogleSignInButton } from '../components';
import { publicAPI } from '../services/api';
import './LoginPage.css';

const LoginPage = () => {
    const { loginWithGoogle, error } = useAuth();
    const [stats, setStats] = useState(null);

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
                        <p className="card-sub">Use your IIT Roorkee Google account.</p>

                        {error && <div className="alert alert-error" role="alert">{error}</div>}

                        <GoogleSignInButton onCredential={loginWithGoogle} />
                    </div>
                </section>
            </main>
        </div>
    );
};

export default LoginPage;
