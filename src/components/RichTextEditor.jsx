/**
 * ============================================================================
 *  RICH TEXT / MARKDOWN EDITOR  ·  src/components/RichTextEditor.jsx
 * ============================================================================
 *  A markdown-based WYSIWYG-style editor with:
 *    • Toolbar: Bold, Italic, Heading 1/2, Bullet list, Numbered list, HR
 *    • Live split-pane preview (markdown → rendered HTML)
 *    • Drag-and-drop image files → inserts ![alt](local-path) reference
 *    • Keyboard shortcuts: Ctrl+B (bold), Ctrl+I (italic)
 *
 *  No external dependencies — pure React + vanilla JS regex renderer.
 *  For production use you may swap renderMarkdown() for `marked` or
 *  `micromark` to get full CommonMark compliance.
 * ============================================================================
 */

import React, { useCallback, useRef, useState } from 'react';
import {
  Bold, Italic, Heading1, Heading2, List, ListOrdered,
  Minus, Eye, EyeOff, Image as ImageIcon,
} from 'lucide-react';

// --------------------------------------------------------------------------- //
//  Lightweight markdown → HTML renderer (covers the toolbar's output)
// --------------------------------------------------------------------------- //
function renderMarkdown(md) {
  if (!md) return '';
  let html = md
    // Escape raw HTML
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    // Images before links
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" style="max-width:100%;border-radius:8px;margin:8px 0;" />')
    // Headings
    .replace(/^# (.+)$/gm, '<h1 style="font-size:1.4em;font-weight:700;color:#e4e4e7;margin:0.5em 0;">$1</h1>')
    .replace(/^## (.+)$/gm, '<h2 style="font-size:1.15em;font-weight:600;color:#d4d4d8;margin:0.4em 0;">$1</h2>')
    .replace(/^### (.+)$/gm, '<h3 style="font-size:1em;font-weight:600;color:#a1a1aa;margin:0.3em 0;">$1</h3>')
    // Bold + italic
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong style="color:#fbbf24;">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em style="color:#d4d4d8;">$1</em>')
    // HR
    .replace(/^---$/gm, '<hr style="border:none;border-top:1px solid #27272a;margin:12px 0;" />')
    // Unordered lists
    .replace(/^[-*] (.+)$/gm, '<li style="margin-left:1em;list-style:disc;color:#a1a1aa;">$1</li>')
    // Ordered lists
    .replace(/^\d+\. (.+)$/gm, '<li style="margin-left:1.5em;list-style:decimal;color:#a1a1aa;">$1</li>')
    // Paragraphs (double newline)
    .replace(/\n\n/g, '</p><p style="color:#a1a1aa;margin:0.3em 0;">')
    .replace(/\n/g, '<br />');

  return `<p style="color:#a1a1aa;margin:0;font-size:0.85em;line-height:1.6;">${html}</p>`;
}

// --------------------------------------------------------------------------- //
//  Toolbar button
// --------------------------------------------------------------------------- //
function TB({ icon: Icon, title, onClick }) {
  return (
    <button
      type="button"
      title={title}
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      className="flex items-center justify-center rounded-md p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
    >
      <Icon size={14} />
    </button>
  );
}

// --------------------------------------------------------------------------- //
//  Main editor
// --------------------------------------------------------------------------- //
export default function RichTextEditor({ value, onChange, placeholder = 'Write with **Markdown** or use the toolbar…', minHeight = 200 }) {
  const [preview, setPreview] = useState(false);
  const [dragging, setDragging] = useState(false);
  const textRef = useRef(null);

  // Inserts text at cursor position or wraps selection
  const insert = useCallback((before, after = '') => {
    const ta = textRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const sel = ta.value.slice(start, end);
    const replacement = sel ? `${before}${sel}${after}` : `${before}${after}`;
    const next = ta.value.slice(0, start) + replacement + ta.value.slice(end);
    onChange(next);
    // Restore cursor after React re-render
    requestAnimationFrame(() => {
      ta.focus();
      const pos = sel ? start + replacement.length : start + before.length;
      ta.setSelectionRange(pos, pos);
    });
  }, [onChange]);

  const insertLine = useCallback((prefix) => {
    const ta = textRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
    const next = ta.value.slice(0, lineStart) + prefix + ta.value.slice(lineStart);
    onChange(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(lineStart + prefix.length, lineStart + prefix.length);
    });
  }, [onChange]);

  const handleKeyDown = useCallback((e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'b') { e.preventDefault(); insert('**', '**'); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'i') { e.preventDefault(); insert('*', '*'); }
  }, [insert]);

  // Drag-and-drop image files → insert markdown image reference
  const handleDragOver = (e) => { e.preventDefault(); setDragging(true); };
  const handleDragLeave = () => setDragging(false);
  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    const ta = textRef.current;
    const insertions = files.map((f) => {
      const src = f.path || f.name;
      return `![${f.name}](${src})`;
    }).join('\n');
    const pos = ta ? ta.selectionStart : (value || '').length;
    const next = (value || '').slice(0, pos) + '\n' + insertions + '\n' + (value || '').slice(pos);
    onChange(next);
  }, [value, onChange]);

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-black/30">
      {/* Toolbar */}
      <div className="flex items-center gap-0.5 border-b border-white/5 bg-white/[0.02] px-2 py-1.5">
        <TB icon={Bold}         title="Bold (Ctrl+B)"        onClick={() => insert('**', '**')} />
        <TB icon={Italic}       title="Italic (Ctrl+I)"      onClick={() => insert('*', '*')} />
        <div className="mx-1 h-4 w-px bg-white/10" />
        <TB icon={Heading1}     title="Heading 1"            onClick={() => insertLine('# ')} />
        <TB icon={Heading2}     title="Heading 2"            onClick={() => insertLine('## ')} />
        <div className="mx-1 h-4 w-px bg-white/10" />
        <TB icon={List}         title="Bullet list"          onClick={() => insertLine('- ')} />
        <TB icon={ListOrdered}  title="Numbered list"        onClick={() => insertLine('1. ')} />
        <TB icon={Minus}        title="Horizontal rule"      onClick={() => insert('\n---\n')} />
        <TB icon={ImageIcon}    title="Insert image path"    onClick={() => insert('![alt](', ')')} />
        <div className="ms-auto" />
        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition ${preview ? 'bg-amber-400/15 text-amber-300' : 'text-zinc-500 hover:text-zinc-300'}`}
        >
          {preview ? <EyeOff size={13} /> : <Eye size={13} />}
          {preview ? 'Edit' : 'Preview'}
        </button>
      </div>

      {/* Editor / Preview pane */}
      {preview ? (
        <div
          className="overflow-y-auto p-4"
          style={{ minHeight }}
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: renderMarkdown(value) || '<p style="color:#52525b;font-size:0.85em;">Nothing to preview yet…</p>' }}
        />
      ) : (
        <div
          className={`relative ${dragging ? 'ring-2 ring-amber-400/50 ring-inset' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {dragging && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-b-xl bg-amber-400/5">
              <span className="text-sm font-medium text-amber-300">Drop image here</span>
            </div>
          )}
          <textarea
            ref={textRef}
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            spellCheck={false}
            className="w-full resize-none bg-transparent px-4 py-3 font-mono text-xs leading-relaxed text-zinc-200 outline-none placeholder:text-zinc-700"
            style={{ minHeight }}
          />
        </div>
      )}
    </div>
  );
}
