import { useTestPageWindowExiting } from '../TestPageWindowPresence';
import { Bold, Check, CheckSquare, Heading1, Heading2, Italic, ListChecks, ListOrdered, List as ListIcon, Strikethrough, Underline, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode, type ClipboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { linkifyNoteHtml, noteValueToEditorHtml } from '../lib/notes';
import { noteEditorRows, buildNoteEditorRows, noteEditorBlockRange, normalizeLegacyNoteLists, isolateSelectedNoteItems, pasteIntoNoteChecklist, clearNoteInlineSelection } from '../lib/noteEditorStructure';
import { useScrollFade } from '../hooks/useScrollFade';

type NoteFormat = 'plain' | 'h1' | 'h2' | 'bold' | 'underline' | 'italic' | 'strike';
type NoteListFormat = 'ordered' | 'unordered';

type Props = {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  miniAppSheet?: boolean;
  inlineTarget?: HTMLElement | null;
  /** Telegram system controls clearance; undefined outside Telegram. */
  telegramSafeTop?: number;
  heading?: string;
  titleEditor?: ReactNode;
  showSaveAction?: boolean;
};

type FormatButton = {
  format: NoteFormat;
  title: string;
  menuLabel: string;
  icon: typeof Bold;
  tagName?: 'h1' | 'h2' | 'strong' | 'u' | 'em' | 's';
};

type SelectionMenuPosition = {
  top: number;
  left: number;
};

const NOTE_FORMAT_BUTTONS: FormatButton[] = [
  { format: 'plain', title: 'Обычный текст', menuLabel: 'Обычный', icon: X },
  { format: 'h1', title: 'Заголовок первого порядка', menuLabel: 'Заголовок 1', icon: Heading1, tagName: 'h1' },
  { format: 'h2', title: 'Заголовок второго порядка', menuLabel: 'Заголовок 2', icon: Heading2, tagName: 'h2' },
  { format: 'bold', title: 'Жирный', menuLabel: 'Жирный', icon: Bold, tagName: 'strong' },
  { format: 'underline', title: 'Подчёркнутый', menuLabel: 'Подчёркнутый', icon: Underline, tagName: 'u' },
  { format: 'italic', title: 'Курсив', menuLabel: 'Курсив', icon: Italic, tagName: 'em' },
  { format: 'strike', title: 'Зачёркнутый', menuLabel: 'Зачёркнутый', icon: Strikethrough, tagName: 's' }
];

const NOTE_LIST_BUTTONS: Array<{ format: NoteListFormat; title: string; icon: typeof ListIcon }> = [
  { format: 'unordered', title: 'Список точками', icon: ListIcon },
  { format: 'ordered', title: 'Список цифрами', icon: ListOrdered }
];

const STRUCTURED_NOTE_SELECTOR = '.note-list, .note-checklist';
function selectionBelongsToEditor(editor: HTMLDivElement, selection: Selection) {
  if (!selection.rangeCount) return false;
  return editor.contains(selection.getRangeAt(0).commonAncestorContainer);
}

function getRangeElement(range: Range) {
  return range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer as Element
    : range.commonAncestorContainer.parentElement;
}

function createChecklistItem(line: string) {
  const item = document.createElement('div');
  item.className = 'note-checkbox-item';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.contentEditable = 'false';
  const text = document.createElement('span');
  if (line) {
    text.textContent = line;
  } else {
    text.append(document.createElement('br'));
  }
  item.append(checkbox, text);
  return item;
}

export function NotesEditor({ value, onChange, onClose, miniAppSheet = false, telegramSafeTop, heading = 'Заметки', titleEditor, inlineTarget, showSaveAction = false }: Props) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const backdropPressRef = useRef(false);
  // Fade scrolling text above/below the viewport without adding a scrollbar gutter.
  useScrollFade(editorRef, !showSaveAction);
  const savedRangeRef = useRef<Range | null>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [selectionMenuPosition, setSelectionMenuPosition] = useState<SelectionMenuPosition | null>(null);
  const [isListMenuOpen, setIsListMenuOpen] = useState(false);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const nextHtml = noteValueToEditorHtml(value);
    if (editor.contains(document.activeElement) || value===lastEmittedRef.current) return;
    if (editor.innerHTML !== nextHtml) {
      editor.innerHTML = nextHtml;
      normalizeLegacyNoteLists(editor);
      editor.querySelectorAll<HTMLInputElement>('.note-checkbox-item input').forEach(box=>{box.contentEditable='false';});
    }
  }, [value]);

  useEffect(() => {
    const updateSelection = () => {
      const editor = editorRef.current;
      const selection = window.getSelection();
      const nextSelectionBelongsToEditor = Boolean(editor && selection && selectionBelongsToEditor(editor, selection));
      const nextHasSelection = Boolean(nextSelectionBelongsToEditor && selection && !selection.isCollapsed);
      setHasSelection(nextHasSelection);

      if (!nextSelectionBelongsToEditor || !selection?.rangeCount) {
        setSelectionMenuPosition(null);
        return;
      }

      savedRangeRef.current = selection.getRangeAt(0).cloneRange();
      if (!nextHasSelection) {
        setSelectionMenuPosition(null);
        setIsListMenuOpen(false);
        return;
      }

      savedRangeRef.current = selection.getRangeAt(0).cloneRange();
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      const top = Math.max(12, rect.top - 52);
      const left = Math.min(window.innerWidth - 12, Math.max(12, rect.left + rect.width / 2));
      setSelectionMenuPosition({ top, left });
    };
    document.addEventListener('selectionchange', updateSelection);
    return () => document.removeEventListener('selectionchange', updateSelection);
  }, []);

  const getSerializedEditorHtml = () => {
    const editor = editorRef.current;
    if (!editor) return '';
    editor.querySelectorAll<HTMLInputElement>('.note-checklist input[type="checkbox"]').forEach((checkbox) => {
      checkbox.toggleAttribute('checked', checkbox.checked);
      checkbox.closest('.note-checkbox-item')?.classList.toggle('note-checkbox-item-checked', checkbox.checked);
    });
    if(!editor.querySelector('.note-checkbox-item .note-checkbox-item,.note-checklist .note-checklist,.note-list .note-list,.note-checkbox-item .note-list,.note-list .note-checklist'))return editor.innerHTML;
    const copy=editor.cloneNode(true) as HTMLElement;
    normalizeLegacyNoteLists(copy);
    return copy.innerHTML;
  };

  const syncValue = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const html=linkifyNoteHtml(getSerializedEditorHtml());
    if(html!==lastEmittedRef.current){lastEmittedRef.current=html;onChange(html);}
  };

  const createFallbackRange = (editor: HTMLDivElement) => {
    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    savedRangeRef.current = range.cloneRange();
    return range;
  };

  const restoreSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    const range = selection?.rangeCount&&editorRef.current&&selectionBelongsToEditor(editorRef.current,selection)&&!selection.isCollapsed?selection.getRangeAt(0).cloneRange():savedRangeRef.current;
    if (!editor || !selection) return null;

    const nextRange = range && editor.contains(range.commonAncestorContainer) ? range : createFallbackRange(editor);
    editor.focus();
    selection.removeAllRanges();
    selection.addRange(nextRange);
    return nextRange;
  };

  const setCaretInside = (element: HTMLElement) => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || !editor.contains(element)) return;

    editor.focus();
    const caretRange = document.createRange();
    caretRange.selectNodeContents(element);
    caretRange.collapse(false);
    selection.removeAllRanges();
    selection.addRange(caretRange);
    savedRangeRef.current = caretRange.cloneRange();
  };

  const finishFormatting = (keepSelection = false) => {
    syncValue();
    setHasSelection(keepSelection);
    setSelectionMenuPosition(null);
    setIsListMenuOpen(false);
  };

  const replaceBlockFormat = (range: Range, format: 'plain'|'h1'|'h2'|NoteListFormat|'checklist', clear=false) => {
    const editor=editorRef.current;
    if(!editor)return;
    const wasCollapsed=range.collapsed;
    const initial=noteEditorRows(noteEditorBlockRange(editor,range).cloneContents().childNodes);
    if(wasCollapsed&&initial.length&&initial.every(row=>row.kind===format)&&format!=='plain')return;
    isolateSelectedNoteItems(editor,range);
    const expanded=noteEditorBlockRange(editor,range);
    const rows=noteEditorRows(expanded.cloneContents().childNodes);
    if(!rows.length)rows.push({kind:'plain',checked:false,content:document.createDocumentFragment()});
    const replacement=buildNoteEditorRows(rows,format,clear);
    const first=replacement.firstChild,last=replacement.lastChild;
    expanded.deleteContents();
    expanded.insertNode(replacement);
    if(first&&last){
      const selection=window.getSelection();
      if(wasCollapsed){
        const target=last instanceof HTMLElement?(last.querySelector<HTMLElement>('.note-checkbox-item:last-child > span, li:last-child')??last):null;
        if(target)setCaretInside(target);
      }else if(selection){
        const next=document.createRange();next.setStartBefore(first);next.setEndAfter(last);
        selection.removeAllRanges();selection.addRange(next);savedRangeRef.current=next.cloneRange();
      }
    }
    finishFormatting(!wasCollapsed);
  };

  const applyFormat = (button: FormatButton) => {
    const editor = editorRef.current;
    const range = restoreSelection();
    if (!editor || !range) return;
    if (button.format === 'plain') {
      // Explicitly rebuild touched lines, including styled spans, headings,
      // lists and checkboxes. removeFormat is browser-dependent for nested markup.
      if(clearNoteInlineSelection(editor,range)){const selection=window.getSelection();if(selection?.rangeCount)savedRangeRef.current=selection.getRangeAt(0).cloneRange();finishFormatting(true);}
      else replaceBlockFormat(range,'plain',true);
      return;
    }
    if (!hasSelection || range.collapsed) return;
    if(button.format==='h1'||button.format==='h2'){replaceBlockFormat(range,button.format);return;}
    // Browser inline commands split semantic runs instead of wrapping a range
    // of paragraphs in one invalid inline element.
    const commands={bold:'bold',underline:'underline',italic:'italic',strike:'strikeThrough'} as const;
    document.execCommand('styleWithCSS',false,'false');
    document.execCommand(commands[button.format]);
    const selection=window.getSelection();
    if(selection?.rangeCount)savedRangeRef.current=selection.getRangeAt(0).cloneRange();
    finishFormatting(true);
  };

  const applyListFormat = (format: NoteListFormat) => {
    const range = restoreSelection();
    if (range) replaceBlockFormat(range,format);
  };

  const applyChecklistFormat = () => {
    const range = restoreSelection();
    if (range) replaceBlockFormat(range,'checklist');
  };

  const handleEditorClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const checkbox = target instanceof HTMLInputElement && target.matches('.note-checklist input[type="checkbox"]') ? target : null;
    if (checkbox) {
      const item = checkbox.closest('.note-checkbox-item');
      item?.classList.toggle('note-checkbox-item-checked', checkbox.checked);
      window.setTimeout(syncValue, 0);
      return;
    }

    const link = target.closest('a');
    if (!link?.href) return;
    event.preventDefault();
    window.open(link.href, '_blank', 'noopener,noreferrer');
  };

  const handleEditorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!editor || event.nativeEvent.isComposing || !selection?.rangeCount || !selection.isCollapsed || !selectionBelongsToEditor(editor, selection)) return;

    const range = selection.getRangeAt(0);
    const rangeElement = getRangeElement(range);

    if (event.key === 'Enter' && !event.shiftKey) {
      const currentChecklistItem = rangeElement?.closest<HTMLElement>('.note-checklist .note-checkbox-item');
      if (!currentChecklistItem) return;

      event.preventDefault();
      const label=currentChecklistItem.querySelector<HTMLElement>(':scope > span');
      const list=currentChecklistItem.parentElement;
      if(!label||!list)return;
      if(!label.textContent?.trim()){
        // Enter on an empty item exits the checklist, preserving later items.
        const after=list.cloneNode(false) as HTMLElement;
        while(currentChecklistItem.nextSibling)after.append(currentChecklistItem.nextSibling);
        const paragraph=document.createElement('div');paragraph.append(document.createElement('br'));
        list.after(paragraph);if(after.hasChildNodes())paragraph.after(after);
        currentChecklistItem.remove();if(!list.hasChildNodes())list.remove();
        setCaretInside(paragraph);
      }else{
        const tail=document.createRange();tail.selectNodeContents(label);
        if(label.contains(range.startContainer))tail.setStart(range.startContainer,range.startOffset);else tail.collapse(false);
        const remaining=tail.extractContents();
        const nextChecklistItem = createChecklistItem('');
        const nextLabel=nextChecklistItem.querySelector<HTMLElement>('span')!;
        if(remaining.textContent||remaining.querySelector('br'))nextLabel.replaceChildren(remaining);
        if(!label.hasChildNodes())label.append(document.createElement('br'));
        currentChecklistItem.after(nextChecklistItem);
        const caret=document.createRange();caret.selectNodeContents(nextLabel);caret.collapse(true);
        selection.removeAllRanges();selection.addRange(caret);savedRangeRef.current=caret.cloneRange();
      }
      finishFormatting();
      return;
    }

    if (event.key !== 'Backspace') return;

    const structuredBlock = rangeElement?.closest(STRUCTURED_NOTE_SELECTOR);
    if (!structuredBlock || structuredBlock.textContent?.trim()) return;

    event.preventDefault();
    replaceBlockFormat(range,'plain',true);
  };

  const handleEditorBlur = () => {
    // Do not replace innerHTML on blur: a toolbar action or a checkbox click
    // may still be using the saved native selection. Only emit sanitized HTML.
    syncValue();
  };
  const handlePaste=(event:ClipboardEvent<HTMLDivElement>)=>{
    event.preventDefault();
    const text=event.clipboardData.getData('text/plain');
    const editor=editorRef.current;
    if(!editor||!pasteIntoNoteChecklist(editor,text))document.execCommand('insertText',false,text.replace(/\r\n?/g,'\n'));
    syncValue();
  };
  const exiting=useTestPageWindowExiting();
  return createPortal((
    <div className={`notes-editor-backdrop fixed inset-0 z-[2147483646] flex items-center justify-center p-4 ${inlineTarget ? 'notes-editor-inline' : ''} ${miniAppSheet ? 'miniapp-notes-editor-backdrop' : ''} ${telegramSafeTop !== undefined ? 'miniapp-telegram-safe-editor-backdrop' : ''}`}
      data-tp-exiting={exiting?'true':undefined} ref={element=>{if(element)element.toggleAttribute('inert',exiting);}}
      style={telegramSafeTop !== undefined ? ({ '--telegram-editor-top': `${Math.max(96, telegramSafeTop + 12)}px` } as CSSProperties) : undefined}
      onPointerDown={(event) => { backdropPressRef.current = event.target === event.currentTarget && event.button === 0; }}
      onPointerCancel={() => { backdropPressRef.current = false; }}
      onClick={(event) => {
        const dismiss = backdropPressRef.current && event.target === event.currentTarget;
        backdropPressRef.current = false;
        if (dismiss) onClose();
      }}>
      <section className={`notes-editor-panel relative flex h-[min(82vh,680px)] w-full max-w-4xl flex-col rounded-3xl border shadow-2xl ${miniAppSheet ? 'miniapp-notes-editor-panel' : ''}`} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="notes-editor-close absolute right-3 top-3 rounded-full p-2" onClick={onClose} title="Закрыть заметки" aria-label="Закрыть заметки">
          <X size={18} />
        </button>
        {showSaveAction && <button type="button" className="notes-editor-close notes-editor-save absolute right-14 top-3 rounded-full p-2" onClick={onClose} title="Сохранить и закрыть" aria-label="Сохранить и закрыть"><Check size={18}/></button>}
        <div className={`notes-editor-header flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3 ${showSaveAction ? 'pr-24' : 'pr-14'}`}>
          <div className="min-w-0 flex-1">
            <h4 className="text-base font-semibold text-primary">{heading}</h4>
            {titleEditor ? <div className="mt-2">{titleEditor}</div> : null}
            <p className="mt-1 text-xs text-muted">Выделите текст для форматирования или добавьте список/чекбоксы в текущую позицию курсора.</p>
          </div>
        </div>
        <div className="notes-editor-toolbar flex flex-nowrap justify-between gap-1 border-b px-2 py-3 sm:justify-start sm:gap-2 sm:px-4">
          {NOTE_FORMAT_BUTTONS.map((button) => {
            const Icon = button.icon;
            const isPlainButton = button.format === 'plain';
            const isDisabled = !isPlainButton && !hasSelection;
            return (
              <button
                key={button.format}
                type="button"
                className="notes-editor-tool inline-flex items-center justify-center rounded-full p-2 disabled:cursor-not-allowed disabled:opacity-45"
                title={isDisabled ? `${button.title} — сначала выделите текст` : button.title}
                aria-label={button.title}
                disabled={isDisabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applyFormat(button)}
              >
                <Icon size={15} />
              </button>
            );
          })}
          <div className="notes-editor-list-menu relative">
            <button
              type="button"
              className="notes-editor-tool inline-flex items-center justify-center rounded-full p-2"
              title="Список"
              aria-label="Список"
              aria-expanded={isListMenuOpen}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setIsListMenuOpen((prev) => !prev)}
            >
              <ListChecks size={15} />
            </button>
            {isListMenuOpen ? (
              <div className="notes-editor-list-dropdown absolute left-0 top-[calc(100%+0.35rem)] z-10 min-w-44 rounded-xl border p-1.5 shadow-2xl">
                {NOTE_LIST_BUTTONS.map((button) => {
                  const Icon = button.icon;
                  return (
                    <button
                      key={button.format}
                      type="button"
                      className="notes-editor-list-option flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => applyListFormat(button.format)}
                    >
                      <Icon size={14} /> {button.title}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className="notes-editor-tool inline-flex items-center justify-center rounded-full p-2"
            title="Чекбоксы"
            aria-label="Чекбоксы"
            onMouseDown={(event) => event.preventDefault()}
            onClick={applyChecklistFormat}
          >
            <CheckSquare size={15} />
          </button>
        </div>
        <div
          ref={editorRef}
          className="notes-editor-content min-h-0 flex-1 overflow-y-auto p-5 text-sm leading-6 outline-none"
          contentEditable
          role="textbox"
          aria-multiline="true"
          data-placeholder="Пишите заметки, детали задачи, ссылки и план действий…"
          suppressContentEditableWarning
          onClick={handleEditorClick}
          onBlur={handleEditorBlur}
          onInput={syncValue}
          onPaste={handlePaste}
          onKeyDown={handleEditorKeyDown}
        />
      </section>
    </div>
  ), inlineTarget ?? document.body);
}
