import { hasType } from '../utils/experience';
import { useState, useEffect } from 'react';
import Link from '../components/TrackLink';
import { QuestionCard } from '../components';
import { questionAPI } from '../services/api';
import './MySubmissions.css';

const MySubmissions = () => {
    const [questions, setQuestions] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadMySubmissions();
    }, []);

    const loadMySubmissions = async () => {
        try {
            const { data } = await questionAPI.getMySubmissions();
            setQuestions(data);
        } catch (error) {
            console.error('Failed to load submissions:', error);
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="my-submissions-page">
                <div className="page-header">
                    <h1>My Submissions</h1>
                </div>
                <div className="loading-grid">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="skeleton-card">
                            <div className="skeleton" style={{ height: '1.5rem', width: '60%', marginBottom: '0.5rem' }}></div>
                            <div className="skeleton" style={{ height: '4rem', width: '100%' }}></div>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="my-submissions-page">
            <div className="page-header">
                <div>
                    <h1>My Submissions</h1>
                    <p>Questions you've submitted or own</p>
                </div>
                <Link to="/add" className="btn btn-primary">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="16" />
                        <line x1="8" y1="12" x2="16" y2="12" />
                    </svg>
                    Add Question
                </Link>
            </div>

            {questions.length === 0 ? (
                <div className="empty-state">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                    </svg>
                    <h2>No submissions yet</h2>
                    <p>You haven't submitted any questions yet. Share your interview experience to help others!</p>
                    <Link to="/add" className="btn btn-primary btn-lg">
                        Add Question
                    </Link>
                </div>
            ) : (
                <>
                    <div className="submissions-stats">
                        <div className="stat-item">
                            <span className="stat-number">{questions.length}</span>
                            <span className="stat-text">Total Submissions</span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-number">
                                {questions.filter(q => hasType(q, 'interview')).length}
                            </span>
                            <span className="stat-text">Interviews</span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-number">
                                {questions.filter(q => hasType(q, 'oa')).length}
                            </span>
                            <span className="stat-text">OA Questions</span>
                        </div>
                    </div>

                    <div className="questions-list">
                        {questions.map((question) => (
                            <QuestionCard
                                key={question.itemId || question._id}
                                question={question}
                                showActions={true}
                            />
                        ))}
                    </div>
                </>
            )}
        </div>
    );
};

export default MySubmissions;
