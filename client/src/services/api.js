import { invalidateWrite } from './cache';
import axios from 'axios';
import { getLoginPath } from '../utils/loginReturn';

const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api');

const api = axios.create({
    baseURL: API_URL,
    withCredentials: true,
});

// Add auth token to requests
api.interceptors.request.use((config) => {
    if (config.data && !(config.data instanceof FormData) && new Blob([JSON.stringify(config.data)]).size > 4 * 1024 * 1024) {
        const error = new Error('Submission exceeds 4 MB. Reduce image sizes and try again.');
        error.response = { status: 413, data: { message: error.message } };
        throw error;
    }
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// Handle auth errors
api.interceptors.response.use(
    (response) => {
        invalidateWrite(response.config);
        return response;
    },
    (error) => {
        const authRequest = ['/auth/google', '/auth/me', '/auth/logout'].includes(error.config?.url);

        if (error.response?.status === 401 && !authRequest) {
            localStorage.removeItem('token');
            const { pathname, search, hash } = window.location;
            if (pathname !== '/login') window.location.href = getLoginPath(`${pathname}${search}${hash}`);
        }

        // Account not allowed by the access rules (set in Admin Panel)
        if (error.response?.status === 403 && error.response.data?.code === 'ACCESS_DENIED') {
            localStorage.removeItem('token');
            const params = new URLSearchParams({ reason: error.response.data.reason || '' });
            if (error.response.data.department) {
                params.set('branch', error.response.data.department);
            }
            if (error.response.data.year) {
                params.set('year', error.response.data.year);
            }
            if (window.location.pathname !== '/beta-restricted') {
                window.location.href = `/beta-restricted?${params}`;
            }
        }

        return Promise.reject(error);
    }
);

// Public API (no auth)
export const publicAPI = {
    getStats: () => api.get('/public/stats'),
};

// Auth API
export const authAPI = {
    googleLogin: (credential) => api.post('/auth/google', { credential }),
    channeliLoginUrl: (next) => api.getUri({ url: '/auth/channeli/start', params: { next } }),
    getMe: (signal) => api.get('/auth/me', { signal }),
    logout: () => api.post('/auth/logout'),
};

// Company API
export const companyAPI = {
    getCatalogue: signal => api.get('/companies/catalogue', { signal }),
    getAll: (search = '', page = 1, signal) => api.get('/companies', { params: { search, page }, signal }),
    getById: (id, signal) => api.get(`/companies/${id}`, { signal }),
    create: (formData) => api.post('/companies', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    }),
    updateLogo: (id, formData) => api.put(`/companies/${id}/logo`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    }),
    updateDetails: (id, data) => api.put(`/companies/${id}/details`, data),
    createPlacement: (id, role) => api.post(`/companies/${id}/placement-roles`, role),
    updatePlacement: (id, roleId, role) => api.put(`/companies/${id}/placement-roles/${roleId}`, role),
    deletePlacement: (id, roleId) => api.delete(`/companies/${id}/placement-roles/${roleId}`),
    getBranches: () => api.get('/companies/branches'),
};

// Company Tips API
export const companyTipAPI = {
    getTips: (companyId) => api.get(`/companies/${companyId}/tips`),
    createTip: (companyId, data) => api.post(`/companies/${companyId}/tips`, data),
    updateTip: (tipId, data) => api.put(`/companies/tips/${tipId}`, data),
    deleteTip: (tipId) => api.delete(`/companies/tips/${tipId}`),
};

// Shared placement OAs
export const assessmentAPI = {
    empty: signal => api.get('/assessments/empty', { signal }),
    deleteEmpty: id => api.delete('/assessments/' + id),
    list: (company, season, year, signal) => api.get('/assessments', { params: { company, season, year }, signal }),
    get: (id, signal) => api.get('/assessments/' + id, { signal }),
    create: data => api.post('/assessments', data),
    confirm: (id, roleKeys) => api.put('/assessments/' + id + '/participation', { roleKeys }),
    withdraw: id => api.delete('/assessments/' + id + '/participation'),
    add: (id, data) => api.post('/assessments/' + id + '/items', data),
    remove: (id, item) => api.delete('/assessments/' + id + '/items/' + item),
    recipients: (search, exclude, signal) => api.get('/assessments/recipients', { params: { search, exclude }, signal }),
    edit: (id, item, body) => api.patch('/assessments/' + id + '/items/' + item, { body }),
    transfer: (id, item, userId) => api.put('/assessments/' + id + '/items/' + item + '/transfer', { userId }),
    reply: (id, item, body) => api.post('/assessments/' + id + '/items/' + item + '/solutions', { body }),
    editReply: (id, reply, body) => api.patch('/assessments/' + id + '/solutions/' + reply, { body }),
};

export const questionAPI = {
    placementFilters: (params, signal) => api.get('/questions/placement-filters', { params, signal }),
    getAll: (params, signal) => api.get('/questions', { params, signal }),
    getById: (id, signal) => api.get(`/questions/${id}`, { signal }),
    create: (data) => api.post('/questions', data),
    update: (id, data) => api.put(`/questions/${id}`, data),
    delete: (id) => api.delete(`/questions/${id}`),
    // Visit tracking
    markVisited: (id) => api.post(`/questions/${id}/visit`),
    getVisited: signal => api.get('/questions/user/visited', { signal }),
    // My submissions
    getMySubmissions: () => api.get('/questions/user/my-submissions'),
    getMySubmissionsCount: (params, signal) => api.get('/questions/user/my-submissions-count', { params, signal }),
    // Rate limits
    getRateLimits: () => api.get('/questions/user/rate-limits'),
    // Admin: transfer ownership
    transferOwnership: (questionId, newOwnerEnrollment) =>
        api.put(`/questions/${questionId}/transfer`, { newOwnerEnrollment }),
};

// Resource API
export const resourceAPI = {
    getAll: (params, signal) => api.get('/resources', { params, signal }),
    getCategories: () => api.get('/resources/categories'),
    getById: (id, signal) => api.get(`/resources/${id}`, { signal }),
    create: (data) => api.post('/resources', data),
    update: (id, data) => api.put(`/resources/${id}`, data),
    delete: (id) => api.delete(`/resources/${id}`),
};

// Admin API
export const adminAPI = {
    getUsers: (params, signal) => api.get('/admin/users', { params, signal }),
    updateUserRole: (id, role) => api.put(`/admin/users/${id}/role`, { role }),
    updateUserEnrollment: (id, enrollmentNumber) => api.put(`/admin/users/${id}/enrollment`, { enrollmentNumber }),
    addQuestionForUser: (data) => api.post('/admin/questions', data),
    getStats: () => api.get('/admin/stats'),
    getAccessRules: () => api.get('/admin/access'),
    updateAccessRules: (data) => api.put('/admin/access', data),
};

// Activity Logs API
export const logsAPI = {
    getLogs: (params, signal) => api.get('/logs', { params, signal }),
    getLogStats: () => api.get('/logs/stats'),
    getActions: () => api.get('/logs/actions'),
    getLog: (id) => api.get(`/logs/${id}`),
};

export const reportAPI = {
    create: body => api.post('/reports', body),
    list: (inbox, params, signal) => api.get(inbox ? '/reports' : '/reports/mine', { params, signal }),
    pending: () => api.get('/reports/pending'),
    update: (id, body) => api.patch('/reports/' + id, body),
};

export default api;

