import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

const minute = 60000;
for (const [key, minutes] of Object.entries({
    'company-branches': 1440, 'company-catalogue': 5, company: 3,
    questions: 1, 'placement-filters': 1, question: 2, submissions: 1,
    'dashboard-question-summary': 1, 'dashboard-submissions': 1,
    'visited-questions': 5, resources: 3, assessments: 0.25, 'public-stats': 5,
})) {
    const staleTime = minutes * minute;
    queryClient.setQueryDefaults([key], { staleTime, gcTime: Math.max(5 * minute, staleTime) });
}

const questions = ['questions', 'question', 'submissions', 'dashboard-question-summary',
    'dashboard-submissions', 'placement-filters', 'assessments'];

// Keep writes from every entry point (including admin tools) consistent.
export function invalidateWrite({ url, method }) {
    if (!['post', 'patch', 'put', 'delete'].includes(method)) return;
    let keys;
    if (/^\/questions\/[^/]+\/visit$/.test(url)) return;
    if (/^\/(questions|assessments|admin\/questions)(\/|$)/.test(url)) {
        keys = [...questions, 'public-stats', 'reports'];
        if (method === 'delete' && /^\/assessments\/[^/]+$/.test(url)) keys.push('visited-questions');
    } else if (url.startsWith('/companies') && !url.includes('/tips')) {
        keys = ['company-catalogue', 'company', 'public-stats'];
        if (url.endsWith('/logo')) keys.push(...questions);
    } else if (url.startsWith('/resources')) {
        keys = ['resources'];
    } else if (url.startsWith('/admin/users/')) {
        keys = [...questions, 'resources', 'reports'];
    }
    if (keys) queryClient.invalidateQueries({ predicate: query => keys.includes(query.queryKey[0]) });
}
