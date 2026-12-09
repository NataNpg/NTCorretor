import { createEditor } from 'lexical';
import { registerRichText } from '@lexical/rich-text';
const el = document.getElementById('ed');
const editor = createEditor({ namespace: 't', onError: (e) => { console.error('LEXICAL', e); } });
editor.setRootElement(el);
registerRichText(editor);
window.__editor = editor;
