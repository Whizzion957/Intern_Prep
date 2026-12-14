import { useEffect, useState } from 'react';

// The visible input and URL update immediately. Only defer the network query.
export function useSearchDelay(value) {
    const [settled, setSettled] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setSettled(value), value ? 300 : 0);
        return () => clearTimeout(timer);
    }, [value]);
    return value ? settled : '';
}
