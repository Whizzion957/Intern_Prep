import hljs from 'highlight.js/lib/core';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import python from 'highlight.js/lib/languages/python';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import sql from 'highlight.js/lib/languages/sql';

const grammars = { cpp, c, python, java, javascript, typescript, sql };
for (const [key, grammar] of Object.entries(grammars)) hljs.registerLanguage(key, grammar);

export const languages = [
    { key: 'plain', label: 'Plain text' },
    { key: 'cpp', label: 'C++' },
    { key: 'c', label: 'C' },
    { key: 'python', label: 'Python' },
    { key: 'java', label: 'Java' },
    { key: 'javascript', label: 'JavaScript' },
    { key: 'typescript', label: 'TypeScript' },
    { key: 'sql', label: 'SQL' },
];

export const syntax = { hljs, languages };
