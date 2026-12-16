import { useSearchDelay } from '../utils/useSearchDelay';
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context';
import EmptyOAs from '../components/EmptyOAs';
import QuestionCard from '../components/QuestionCard';
import { questionAPI, companyAPI } from '../services/api';
import { seasonLabel } from '../utils/placements';
import { getTrack } from '../utils/tracks';
import './ViewQuestions.css';

const ViewQuestions = () => {
    const { user, isAdmin } = useAuth();
    const track = getTrack(useLocation());
    const heading = track === 'internship' ? 'Internship questions' : track === 'placement' ? 'Placement questions' : 'All questions';
    const [searchParams, setSearchParams] = useSearchParams();
    const [filtersOpen, setFiltersOpen] = useState(false);
    const page = Math.max(1, Number.parseInt(searchParams.get('page'), 10) || 1);
    const filters = {
        search: searchParams.get('search') || '',
        company: searchParams.get('company') || '',
        type: searchParams.get('type') || '',
        year: track === 'placement' ? '' : searchParams.get('year') || '',
        season: track === 'placement' ? searchParams.get('season') || '' : '',
        role: track === 'placement' ? searchParams.get('role') || '' : '',
        sortBy: searchParams.get('sortBy') || 'createdAt',
        sortOrder: searchParams.get('sortOrder') || 'desc',
    };

    const { data: options, isError: filterError, refetch: reloadFilters } = useQuery({
        queryKey: ['placement-filters', filters.company, filters.season],
        queryFn: async ({ signal }) => (await questionAPI.placementFilters({
            company: filters.company, season: filters.season,
        }, signal)).data,
        enabled: track === 'placement',
    });
    const companyDropdownRef = useRef(null);
    const [companySearch, setCompanySearch] = useState('');
    const [companyResults, setCompanyResults] = useState([]);
    const [companySearchLoading, setCompanySearchLoading] = useState(false);
    const [showCompanyDropdown, setShowCompanyDropdown] = useState(false);
    const [companySelection, setCompanySelection] = useState(null);

    const search = useSearchDelay(filters.search);
    const { data, isPending: loading, isError } = useQuery({
        queryKey: ['questions', user._id, track, filters, page],
        enabled: search === filters.search,
        queryFn: async ({ signal }) => {
            const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
            if (track) params.track = track;
            return (await questionAPI.getAll({ ...params, page, limit: 12, view: 'preview' }, signal)).data;
        },
    });
    const { data: visitedQuestions = [] } = useQuery({
        queryKey: ['visited-questions', user._id],
        queryFn: async ({ signal }) => (await questionAPI.getVisited(signal)).data,
    });
    const visited = useMemo(() => new Set(visitedQuestions), [visitedQuestions]);
    const cachedCompany = companySelection?._id === filters.company ? companySelection : null;
    const { data: linkedCompany } = useQuery({
        queryKey: ['company', filters.company],
        queryFn: async ({ signal }) => (await companyAPI.getById(filters.company, signal)).data,
        enabled: Boolean(filters.company && !cachedCompany),
    });
    const selectedCompany = cachedCompany || linkedCompany;
    const questions = data?.questions ?? [];
    const pagination = data?.pagination ?? { page, pages: 1, total: 0 };

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (companyDropdownRef.current && !companyDropdownRef.current.contains(event.target)) {
                setShowCompanyDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!companySearch.trim()) return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            setCompanySearchLoading(true);
            try {
                const { data } = await companyAPI.getAll(companySearch, 1, controller.signal);
                setCompanyResults(data.companies || data || []);
            } catch {
                if (!controller.signal.aborted) setCompanyResults([]);
            } finally {
                if (!controller.signal.aborted) setCompanySearchLoading(false);
            }
        }, 300);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [companySearch]);

    const handleFilterChange = (key, value) => {
        const params = new URLSearchParams(searchParams);
        params.delete('page');
        if (key === 'company' || key === 'season') params.delete('role');
        if (key === 'company') params.delete('season');
        if (value) params.set(key, value);
        else params.delete(key);
        setSearchParams(params, { replace: key === 'search' });
    };

    const handleCompanySelect = (company) => {
        setCompanySelection(company);
        handleFilterChange('company', company._id);
        setCompanySearch('');
        setCompanyResults([]);
        setCompanySearchLoading(false);
        setShowCompanyDropdown(false);
    };

    const clearCompanyFilter = () => handleFilterChange('company', '');

    const clearFilters = () => setSearchParams(track ? { track } : {});

    const changePage = (nextPage) => {
        const params = new URLSearchParams(searchParams);
        if (nextPage > 1) params.set('page', String(nextPage));
        else params.delete('page');
        setSearchParams(params);
    };

    const handleDelete = useCallback(async (question) => {
        if (!window.confirm('Are you sure you want to delete this question?')) return;

        try {
            await questionAPI.delete(question._id);
        } catch (error) {
            console.error('Failed to delete:', error);
            alert('Failed to delete question');
        }
    }, []);

    const getInitials = (name) => {
        if (!name) return '?';
        return name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
    };

    const currentYear = new Date().getFullYear();
    const years = Array.from({ length: 10 }, (_, i) => currentYear - i);
    const filterCount = [filters.role, filters.season, filters.type, filters.year, filters.company,
        filters.sortBy !== 'createdAt', filters.sortOrder !== 'desc'].filter(Boolean).length;
    const hasActiveFilters = filterCount > 0 || filters.search;
    const allParams = new URLSearchParams(searchParams);
    allParams.delete('track');
    allParams.delete('season');
    allParams.delete('role');
    allParams.delete('page');
    const allQuestions = { pathname: '/questions', search: allParams.toString() };

    return (
        <div className="view-questions-page">
            <header className="page-header">
                <h1>{heading}</h1>
                {track && <Link to={allQuestions} className="btn btn-secondary btn-sm">All questions</Link>}
            </header>

            {/* Search Bar */}
            <div className="search-section">
                <div className="search-bar">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                        type="text"
                        placeholder="Search questions, companies, or claimed users..."
                        value={filters.search}
                        onChange={(event) => handleFilterChange('search', event.target.value)}
                    />
                    {filters.search && (
                        <button className="clear-search" onClick={() => handleFilterChange('search', '')}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <line x1="18" y1="6" x2="6" y2="18" />
                                <line x1="6" y1="6" x2="18" y2="18" />
                            </svg>
                        </button>
                    )}
                </div>
            </div>

            {/* Selected Company Display */}
            {selectedCompany && (
                <div className="selected-company-display">
                    <div className="selected-company-logo">
                        {selectedCompany.logo ? (
                            <img src={selectedCompany.logo} alt={selectedCompany.name} />
                        ) : (
                            <span>{getInitials(selectedCompany.name)}</span>
                        )}
                    </div>
                    <span className="selected-company-name">{selectedCompany.name}</span>
                    <button className="clear-company-btn" onClick={clearCompanyFilter}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                </div>
            )}

            {/* Filters - Always Visible */}
            <button type="button" className="btn btn-outline question-filter-toggle"
                aria-controls="question-filters" aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(open => !open)}>
                <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden="true">
                    <path d="M3 6h18M6 12h12M9 18h6" />
                </svg>
                Filters &amp; sort{filterCount > 0 && ' (' + filterCount + ')'}
                <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true">
                    <path d={filtersOpen ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} />
                </svg>
            </button>
            <div className="filters-panel" id="question-filters" data-open={filtersOpen}>
                {track === 'placement' && filterError && <p role="alert">
                    Could not load role and season filters. <button className="btn btn-ghost" onClick={() => reloadFilters()}>Retry</button>
                </p>}
                <div className="filters-row">
                    {/* Company Search Filter */}
                    <div className="filter-group company-filter-group" ref={companyDropdownRef}>
                        <label>Company</label>
                        <div className="company-search-wrapper">
                            <input
                                type="text"
                                className="company-search-input"
                                placeholder={selectedCompany ? selectedCompany.name : "Search company..."}
                                value={companySearch}
                                onChange={(e) => {
                                    setCompanySearch(e.target.value);
                                    setCompanyResults([]);
                                    setCompanySearchLoading(false);
                                    setShowCompanyDropdown(true);
                                }}
                                onFocus={() => setShowCompanyDropdown(true)}
                            />
                            {showCompanyDropdown && companyResults.length > 0 && (
                                <div className="company-dropdown">
                                    {companyResults.map((company) => (
                                        <div
                                            key={company._id}
                                            className="company-dropdown-item"
                                            onClick={() => handleCompanySelect(company)}
                                        >
                                            <div className="company-dropdown-logo">
                                                {company.logo ? (
                                                    <img src={company.logo} alt={company.name} />
                                                ) : (
                                                    <span>{getInitials(company.name)}</span>
                                                )}
                                            </div>
                                            <span>{company.name}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {showCompanyDropdown && companySearchLoading && (
                                <div className="company-dropdown">
                                    <div className="company-dropdown-loading">Searching...</div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="filter-group">
                        <label>Type</label>
                        <select
                            value={filters.type}
                            onChange={(e) => handleFilterChange('type', e.target.value)}
                        >
                            <option value="">All Types</option>
                            <option value="interview">Interview</option>
                            <option value="oa">Online Assessment</option>
                            <option value="others">Others</option>
                        </select>
                    </div>

                    {track === 'placement' ? <>
                        <div className="filter-group">
                            <label htmlFor="experience-season">Season</label>
                            <select id="experience-season" value={filters.season} onChange={e => handleFilterChange('season', e.target.value)}>
                                <option value="">All seasons</option>
                                {options?.seasons.map(year => <option key={year} value={year}>{seasonLabel(year)}</option>)}
                            </select>
                        </div>
                        <div className="filter-group">
                            <label htmlFor="experience-role">Role</label>
                            <select id="experience-role" value={filters.role} onChange={e => handleFilterChange('role', e.target.value)}>
                                <option value="">All roles</option>
                                {options?.roles.map(role => <option key={role}>{role}</option>)}
                            </select>
                        </div>
                    </> : <div className="filter-group">
                        <label>Year</label>
                        <select
                            value={filters.year}
                            onChange={(e) => handleFilterChange('year', e.target.value)}
                        >
                            <option value="">All Years</option>
                            {years.map((year) => (
                                <option key={year} value={year}>{year}</option>
                            ))}
                        </select>
                    </div>}

                    <div className="filter-group">
                        <label>Sort By</label>
                        <select
                            value={filters.sortBy}
                            onChange={(e) => handleFilterChange('sortBy', e.target.value)}
                        >
                            <option value="createdAt">Date Added</option>
                            <option value="year">{track === 'placement' ? 'Placement season' : 'Interview Year'}</option>
                            <option value="company">Company</option>
                        </select>
                    </div>

                    <div className="filter-group">
                        <label>Order</label>
                        <select
                            value={filters.sortOrder}
                            onChange={(e) => handleFilterChange('sortOrder', e.target.value)}
                        >
                            <option value="desc">Descending</option>
                            <option value="asc">Ascending</option>
                        </select>
                    </div>
                </div>

                {hasActiveFilters && (
                    <button className="clear-filters btn btn-ghost btn-sm" onClick={clearFilters}>
                        Clear All Filters
                    </button>
                )}
            </div>

            {isAdmin && track === 'placement' && <EmptyOAs />}
            <div className="results-info">
                <span>{pagination.total} question{pagination.total !== 1 ? 's' : ''} found</span>
            </div>

            {loading ? (
                <div className="questions-loading">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                        <div key={i} className="skeleton-card">
                            <div className="skeleton" style={{ height: '3rem', width: '3rem', borderRadius: '8px' }}></div>
                            <div style={{ flex: 1 }}>
                                <div className="skeleton" style={{ height: '1rem', width: '40%', marginBottom: '0.5rem' }}></div>
                                <div className="skeleton" style={{ height: '3rem', width: '100%' }}></div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : isError ? (
                <div className="no-results" role="alert">Questions couldn’t load. Check your connection or try a different filter.</div>
            ) : questions.length === 0 ? (
                <div className="no-results">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <h3>No questions found</h3>
                    <p>Try adjusting your search or filters</p>
                </div>
            ) : (
                <>
                    <div className="questions-grid">
                        {questions.map((question) => (
                            <QuestionCard
                                key={question._id}
                                question={question}
                                showActions={!!user}
                                onDelete={handleDelete}
                                isVisited={visited.has(question._id)}
                            />
                        ))}
                    </div>

                    {pagination.pages > 1 && (
                        <div className="pagination">
                            <button
                                className="btn btn-outline btn-sm"
                                disabled={pagination.page === 1}
                                onClick={() => changePage(page - 1)}
                            >
                                Previous
                            </button>
                            <span className="pagination-info">
                                Page {pagination.page} of {pagination.pages}
                            </span>
                            <button
                                className="btn btn-outline btn-sm"
                                disabled={pagination.page === pagination.pages}
                                onClick={() => changePage(page + 1)}
                            >
                                Next
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default ViewQuestions;
