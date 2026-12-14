import { queryClient } from '../services/cache';
import { useState, useEffect } from 'react';
import { authAPI } from '../services/api';

import { AuthContext } from './hooks';

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const controller = new AbortController();

        const restoreSession = async () => {
            try {
                const token = localStorage.getItem('token');
                const { data } = await authAPI.getMe(controller.signal).catch((error) => {
                    if (!token || error.response?.status !== 401) throw error;
                    localStorage.removeItem('token');
                    return authAPI.getMe(controller.signal);
                });
                if (!controller.signal.aborted) setUser(data);
            } catch (error) {
                if (!controller.signal.aborted && ![401, 403].includes(error.response?.status)) {
                    console.error('Auth check failed:', error.message);
                }
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        };

        restoreSession();
        return () => controller.abort();
    }, []);

    useEffect(() => {
        const onStorage = event => {
            if (event.storageArea === localStorage && (event.key === 'token' || event.key === null)) {
                queryClient.clear();
                window.location.reload();
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    // Called with the ID token from the "Sign in with Google" button
    const loginWithGoogle = async (credential) => {
        setError(null);
        try {
            const { data } = await authAPI.googleLogin(credential);
            queryClient.clear();
            localStorage.setItem('token', data.token);
            setUser(data.user);
        } catch (err) {
            // Access-denied responses are redirected by the api interceptor
            if (err.response?.data?.code !== 'ACCESS_DENIED') {
                setError(err.response?.data?.message || 'Login failed. Please try again.');
            }
            console.error('Login error:', err);
        }
    };

    const logout = async () => {
        setError(null);
        try {
            await authAPI.logout();
        } catch (err) {
            if (!localStorage.getItem('token') && ![401, 403].includes(err.response?.status)) {
                setError('Couldn’t sign out. Try again.');
                return false;
            }
        }
        localStorage.removeItem('token');
        queryClient.clear();
        setUser(null);
        return true;
    };

    const isAdmin = user?.role === 'admin' || user?.role === 'superadmin';
    const isSuperAdmin = user?.role === 'superadmin';

    return (
        <AuthContext.Provider
            value={{
                user,
                loading,
                error,
                loginWithGoogle,
                setError,
                logout,
                isAdmin,
                isSuperAdmin,
                isAuthenticated: !!user,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};
