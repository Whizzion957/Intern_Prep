import { useId } from 'react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import './RichTextEditor.css';
import './QuestionCode.css';

function revealLinkEditor(event) {
    const tooltip = event.target.closest('.ql-tooltip');
    if (!tooltip) return;
    // Quill focuses the input before it positions the tooltip.
    requestAnimationFrame(() => {
        if (tooltip.contains(document.activeElement)) tooltip.scrollIntoView({ block: 'nearest' });
    });
}

const RichTextEditor = ({ value, onChange, placeholder, minHeight = '150px', syntax }) => {
    const editorId = useId();
    const modules = {
        ...(syntax && { syntax }),
        toolbar: [
            [{ 'header': [1, 2, 3, false] }],
            ['bold', 'italic', 'underline', 'strike'],
            [{ 'list': 'ordered' }, { 'list': 'bullet' }],
            ['blockquote', 'code-block'],
            ['link', 'image'],
            ['clean']
        ],
        clipboard: {
            matchVisual: false,
        }
    };

    const formats = [
        ...(syntax ? ['code-token'] : []),
        'header',
        'bold', 'italic', 'underline', 'strike',
        'list',
        'blockquote', 'code-block',
        'link', 'image'
    ];

    return (
        <div id={editorId} onFocusCapture={revealLinkEditor}
            className={syntax ? 'rich-text-editor question-editor' : 'rich-text-editor'} style={{ '--min-height': minHeight }}>
            <ReactQuill
                bounds={'#' + CSS.escape(editorId)}
                theme="snow"
                value={value}
                onChange={onChange}
                modules={modules}
                formats={formats}
                placeholder={placeholder}
            />
        </div>
    );
};

export default RichTextEditor;
