import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useTheme } from '../context';
import { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlagIcon, ReportDialog } from './ReportButton';
import { reportAPI } from '../services/api';
import TrackLink from './TrackLink';
import TrackSwitch from './TrackSwitch';
import './Navbar.css';

const Navbar = () => {
    const { user, logout, error, isSuperAdmin, isAdmin } = useAuth();
    const [reporting, setReporting] = useState(false);
    const { data: pending } = useQuery({
        queryKey: ['reports', 'pending', user?._id],
        queryFn: async () => (await reportAPI.pending()).data.count,
        enabled: isAdmin,
        refetchInterval: 60000,
    });
    const { theme, toggleTheme } = useTheme();
    const navigate = useNavigate();
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const dropdownRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleLogout = async () => {
        if (await logout()) navigate('/login');
    };

    const getInitials = (name) => {
        if (!name) return '?';
        return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    };

    const closeMobileMenu = () => {
        setMobileMenuOpen(false);
    };

    const reportLinks = (className, close) => <>
        <button type="button" className={className + ' report-launch'} aria-haspopup="dialog"
            onClick={() => { close(); setReporting(true); }}>
            <FlagIcon /> Report an issue
        </button>
        <TrackLink to="/reports" className={className} onClick={close}>My reports</TrackLink>
        {isAdmin && <TrackLink to="/reports/inbox" className={className} onClick={close}>
            Reports inbox {pending > 0 && <span className="report-count">{pending}</span>}
        </TrackLink>}
    </>;

    return (
        <nav className="navbar">
            {reporting && <ReportDialog close={() => setReporting(false)} />}
            <div className="navbar-container">
                <Link to="/" className="navbar-brand" onClick={closeMobileMenu}>
                    <img src="/cp.svg" className="navbar-logo" alt="" width="40" height="40" />
                    <div className="navbar-title">
                        <span className="title-main">cp.iitr</span>
                    </div>
                </Link>

                {user && <div className="navbar-tracks"><TrackSwitch onClick={closeMobileMenu} /></div>}

                <div className="navbar-actions">
                    {/* Desktop nav links */}
                    {user && (
                        <div className="nav-links-desktop">
                            <TrackLink to="/questions" className="nav-link">
                                Questions
                            </TrackLink>
                            <TrackLink to="/resources" className="nav-link">
                                Resources
                            </TrackLink>
                            <TrackLink to="/companies" className="nav-link">
                                Companies
                            </TrackLink>
                            <TrackLink to="/add" className="nav-link">
                                Add Question
                            </TrackLink>
                            <TrackLink to="/contributions" className="nav-link">
                                Credits
                            </TrackLink>
                            {isSuperAdmin && (
                                <TrackLink to="/admin" className="nav-link nav-link-admin">
                                    Admin
                                </TrackLink>
                            )}
                        </div>
                    )}

                    {/* Mobile hamburger button */}
                    {user && (
                        <button
                            className="mobile-menu-toggle"
                            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                            aria-label="Toggle menu"
                        >
                            {mobileMenuOpen ? (
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                            ) : (
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="3" y1="12" x2="21" y2="12" />
                                    <line x1="3" y1="6" x2="21" y2="6" />
                                    <line x1="3" y1="18" x2="21" y2="18" />
                                </svg>
                            )}
                        </button>
                    )}

                    <button
                        className="theme-toggle"
                        onClick={toggleTheme}
                        aria-label="Toggle theme"
                    >
                        {theme === 'dark' ? (
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="12" cy="12" r="5" />
                                <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                            </svg>
                        ) : (
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                            </svg>
                        )}
                    </button>

                    {user ? (
                        <div className={`dropdown ${dropdownOpen ? 'open' : ''}`} ref={dropdownRef}>
                            <button
                                className="user-menu-trigger"
                                onClick={() => setDropdownOpen(!dropdownOpen)}
                            >
                                <div className="avatar avatar-md">
                                    {user.displayPicture ? (
                                        <img src={user.displayPicture} alt={user.fullName} />
                                    ) : (
                                        getInitials(user.fullName)
                                    )}
                                </div>
                                <span className="user-name">{user.fullName?.split(' ')[0]}</span>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <polyline points="6 9 12 15 18 9" />
                                </svg>
                            </button>
                            <div className="dropdown-menu">
                                <div className="dropdown-header">
                                    <div className="user-info">
                                        <span className="user-full-name">{user.fullName}</span>
                                        <span className="user-enrollment">{user.enrollmentNumber || user.email}</span>
                                        <span className="user-branch">{user.branch}</span>
                                    </div>
                                </div>
                                <hr className="dropdown-divider" />
                                <TrackLink to="/my-submissions" className="dropdown-item" onClick={() => setDropdownOpen(false)}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                        <polyline points="14 2 14 8 20 8" />
                                        <line x1="16" y1="13" x2="8" y2="13" />
                                        <line x1="16" y1="17" x2="8" y2="17" />
                                    </svg>
                                    My Submissions
                                </TrackLink>
                                {reportLinks('dropdown-item', () => setDropdownOpen(false))}
                                <hr className="dropdown-divider" />
                                <button type="button" className="dropdown-item" onClick={handleLogout}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                                        <polyline points="16 17 21 12 16 7" />
                                        <line x1="21" y1="12" x2="9" y2="12" />
                                    </svg>
                                    Logout
                                </button>
                                {error && <p className="logout-error" role="alert">{error}</p>}
                            </div>
                        </div>
                    ) : (
                        <Link to="/login" className="btn btn-primary btn-sm">
                            Login
                        </Link>
                    )}
                </div>
            </div>

            {/* Mobile menu overlay */}
            {user && mobileMenuOpen && (
                <div className="mobile-menu">
                    <TrackLink to="/questions" className="mobile-menu-item" onClick={closeMobileMenu}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="12" r="10" />
                            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                            <line x1="12" y1="17" x2="12.01" y2="17" />
                        </svg>
                        Questions
                    </TrackLink>
                    <TrackLink to="/resources" className="mobile-menu-item" onClick={closeMobileMenu}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                        </svg>
                        Resources
                    </TrackLink>
                    <TrackLink to="/companies" className="mobile-menu-item" onClick={closeMobileMenu}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                        </svg>
                        Companies
                    </TrackLink>
                    <TrackLink to="/add" className="mobile-menu-item" onClick={closeMobileMenu}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="12" y1="8" x2="12" y2="16" />
                            <line x1="8" y1="12" x2="16" y2="12" />
                        </svg>
                        Add Question
                    </TrackLink>
                    <TrackLink to="/my-submissions" className="mobile-menu-item" onClick={closeMobileMenu}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                            <line x1="16" y1="13" x2="8" y2="13" />
                            <line x1="16" y1="17" x2="8" y2="17" />
                        </svg>
                        My Submissions
                    </TrackLink>
                    {reportLinks('mobile-menu-item', closeMobileMenu)}
                    <TrackLink to="/contributions" className="mobile-menu-item" onClick={closeMobileMenu}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                        </svg>
                        Credits
                    </TrackLink>
                    {isSuperAdmin && (
                        <TrackLink to="/admin" className="mobile-menu-item mobile-menu-admin" onClick={closeMobileMenu}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="12" cy="12" r="3" />
                                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                            </svg>
                            Admin Panel
                        </TrackLink>
                    )}
                </div>
            )}
        </nav>
    );
};

export default Navbar;
