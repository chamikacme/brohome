// Browser bundle entry. Dependencies and licenses are bundled locally for Manifest V3.
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TableKit } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { Marked, Tokenizer } from 'marked';

class PlainHtmlTokenizer extends Tokenizer {
    html(source) {
        const token = super.html(source);
        return token && { type: 'paragraph', raw: token.raw, tokens: [this.asText(token)] };
    }

    tag(source) {
        return this.asText(super.tag(source));
    }

    asText(token) {
        return token && { type: 'text', raw: token.raw, text: token.raw.trimEnd() };
    }
}

const ImageCaption = Image.extend({
    addNodeView() {
        return ({ node }) => {
            const dom = document.createElement('span');
            dom.className = 'note-image-caption';
            dom.textContent = node.attrs.alt || 'Image';
            return { dom };
        };
    }
}).configure({ inline: true });

export function createEditor(element, onUpdate, onSelectionChange) {
    const marked = new Marked().setOptions({ gfm: true, tokenizer: new PlainHtmlTokenizer() });
    const Lexer = marked.Lexer;
    // The Markdown bridge constructs its lexer directly, without passing Marked defaults.
    marked.Lexer = class extends Lexer {
        constructor() {
            super({ ...marked.defaults, tokenizer: new PlainHtmlTokenizer() });
        }
    };
    return new Editor({
        element,
        editable: false,
        injectCSS: false,
        extensions: [
            StarterKit.configure({
                underline: false,
                link: {
                    autolink: false,
                    openOnClick: false,
                    linkOnPaste: false,
                    isAllowedUri: value => /^https?:\/\//i.test(value)
                }
            }),
            Markdown.configure({ marked }),
            TableKit,
            TaskList,
            TaskItem.configure({ nested: true }),
            ImageCaption
        ],
        editorProps: {
            attributes: {
                class: 'note-rich-content',
                role: 'textbox',
                'aria-multiline': 'true',
                'aria-label': 'Formatted note content',
                'data-placeholder': 'Start writing…'
            }
        },
        onUpdate,
        onSelectionUpdate: onSelectionChange,
        onTransaction: onSelectionChange
    });
}
