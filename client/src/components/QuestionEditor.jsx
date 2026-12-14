import { lazy, Suspense } from 'react';

const Editor = lazy(async () => {
    const [{ default: RichTextEditor }, { syntax }] = await Promise.all([
        import('./RichTextEditor'), import('../utils/questionCode'),
    ]);
    return { default: props => <RichTextEditor {...props} syntax={syntax} /> };
});

export default function QuestionEditor(props) {
    return <Suspense fallback={<div className="skeleton" style={{ height: 192 }} />}>
        <Editor {...props} />
    </Suspense>;
}
