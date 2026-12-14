import pdfMake from 'pdfmake/build/pdfmake';
import vfs from 'pdfmake/build/vfs_fonts';
import regular from '@fontsource/inter/files/inter-latin-400-normal.woff?url';
import bold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import italic from '@fontsource/inter/files/inter-latin-400-italic.woff?url';
import boldItalic from '@fontsource/inter/files/inter-latin-700-italic.woff?url';
import math from '@fontsource/noto-sans-math/files/noto-sans-math-latin-400-normal.woff?url';
import mono from '@fontsource/roboto-mono/files/roboto-mono-latin-400-normal.woff?url';
import { documentFor } from './document';

const fonts = {
    Inter: { normal: 'regular', bold: 'bold', italics: 'italic', bolditalics: 'boldItalic' },
    Math: { normal: 'math', bold: 'math', italics: 'math', bolditalics: 'math' },
    Mono: { normal: 'mono', bold: 'mono', italics: 'mono', bolditalics: 'mono' },
    Symbols: { normal: 'Roboto-Regular.ttf', bold: 'Roboto-Medium.ttf', italics: 'Roboto-Italic.ttf', bolditalics: 'Roboto-MediumItalic.ttf' },
};

function fail(error) {
    self.postMessage({ error: error?.message || String(error) });
}
self.addEventListener('unhandledrejection', event => fail(event.reason));
self.onmessage = async ({ data }) => {
    try {
        await Promise.all(Object.entries({ regular, bold, italic, boldItalic, mono, math }).map(async ([key, url]) => {
            const response = await fetch(url);
            if (!response.ok) throw new Error('Unable to load PDF fonts.');
            const bytes = new Uint8Array(await response.arrayBuffer());
            let binary = '';
            for (let i = 0; i < bytes.length; i += 8192) {
                binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
            }
            vfs[key] = btoa(binary);
        }));
        const pdf = pdfMake.createPdf(documentFor(data), undefined, fonts, vfs);
        pdf.getBuffer(buffer => {
            const bytes = new Uint8Array(buffer);
            self.postMessage({ bytes }, [bytes.buffer]);
        });
    } catch (error) {
        fail(error);
    }
};
