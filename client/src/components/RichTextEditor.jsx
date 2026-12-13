import { syntax } from '../utils/questionCode';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import './RichTextEditor.css';

const RichTextEditor = ({ value, onChange, placeholder, minHeight = '150px', questionCode = false }) => {
    const modules = {
        ...(questionCode && { syntax }),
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
        ...(questionCode ? ['code-token'] : []),
        'header',
        'bold', 'italic', 'underline', 'strike',
        'list',
        'blockquote', 'code-block',
        'link', 'image'
    ];

    return (
        <div className={questionCode ? 'rich-text-editor question-editor' : 'rich-text-editor'} style={{ '--min-height': minHeight }}>
            <ReactQuill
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
