import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export default function Preview({ result }) {
    const [pdf, setPdf] = useState(null);
    const [page, setPage] = useState(1);
    const [zoom, setZoom] = useState(() => window.innerWidth < 700 ? .5 : 1);
    const [url, setUrl] = useState('');
    const [error, setError] = useState('');
    const canvas = useRef(null);
    useEffect(() => {
        const href = URL.createObjectURL(result.blob);
        const task = getDocument({ url: href, isEvalSupported: false });
        let active = true;
        task.promise.then(doc => {
            if (!active) return;
            setPdf(doc);
            setUrl(href);
        })
            .catch(() => { if (active) setError('Unable to open preview.'); });
        return () => { active = false; task.destroy(); URL.revokeObjectURL(href); };
    }, [result]);
    useEffect(() => {
        if (!pdf) return;
        let active = true;
        let render;
        pdf.getPage(page).then(sheet => {
            if (!active) return;
            const view = canvas.current;
            const viewport = sheet.getViewport({ scale: 2 * zoom });
            view.width = viewport.width;
            view.height = viewport.height;
            view.style.width = viewport.width / 2 + 'px';
            render = sheet.render({ canvasContext: view.getContext('2d'), viewport });
            return render.promise;
        }).catch(() => { if (active) setError('This page could not be displayed.'); });
        return () => { active = false; render?.cancel(); };
    }, [pdf, page, zoom]);
    return <div>
        {result.warnings.length > 0 && <details className="book-warning" open>
            <summary>{result.warnings.length} {result.warnings.length === 1 ? 'image' : 'images'} could not be embedded</summary>
            {[...new Set(result.warnings)].join(', ')}
        </details>}
        {error && <p role="alert">{error}</p>}
        <div className="book-actions">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <label>Page <select aria-label="Preview page" value={page} onChange={event => setPage(Number(event.target.value))}>
                {Array.from({ length: pdf?.numPages || 1 }, (_, i) => <option key={i}>{i + 1}</option>)}
            </select> of {pdf?.numPages || '…'}</label>
            <button disabled={!pdf || page === pdf.numPages} onClick={() => setPage(page + 1)}>Next</button>
            <select aria-label="Zoom" value={zoom} onChange={e => setZoom(Number(e.target.value))}>
                {[.5,.75,1,1.25,1.5,2].map(n => <option key={n} value={n}>{n*100}%</option>)}
            </select>
            {url && <a className="btn btn-primary" href={url} download={result.filename}>
                Download PDF · {(result.blob.size / 1048576).toFixed(2)} MB
            </a>}
        </div>
        <div className="book-page"><canvas ref={canvas} aria-label={'Preview page ' + page} /></div>
    </div>;
}
