import { useRef, useState } from 'react';
import QuestionBody from './QuestionBody';
import './QuestionPosting.css';

export default function QuestionComposer({ draft, children }) {
    const [preview, setPreview] = useState(false);
    const controls = useRef(null);
    function switchView(next) {
        setPreview(next);
        controls.current.scrollIntoView({ block: 'start' });
        controls.current.querySelectorAll('button')[Number(next)].focus({ preventScroll: true });
    }

    return (
        <>
            <div ref={controls} className="composer-modes" role="group" aria-label="Question view">
                <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Edit</button>
                <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button>
            </div>
            {/* Keep the Quill editors mounted to retain undo history and the draft. */}
            <div className="composer-fields" hidden={preview}>
                {children}
            </div>
            {preview && (
                <article className={draft.placement?.rounds?.length ? 'question-detail round-cards' : 'question-detail'}>
                    <QuestionBody question={draft} />
                </article>
            )}
            <button type="button" className="btn btn-ghost composer-toggle" onClick={() => switchView(!preview)}>
                {preview ? 'Back to editing' : 'Preview question'}
            </button>
        </>
    );
}
