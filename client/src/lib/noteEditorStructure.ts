// The rich editor stores flat lists and one checkbox per item. These DOM
// helpers are intentionally editor-only: the persisted HTML format is unchanged.
type RowKind='plain'|'h1'|'h2'|'unordered'|'ordered'|'checklist';
type Row={kind:RowKind;content:DocumentFragment;checked:boolean};
const INLINE=new Set(['A','B','STRONG','I','EM','U','S','DEL','STRIKE','SPAN']);
const BLOCK=new Set(['DIV','P','H1','H2','UL','OL','LI','LABEL']);

export function noteEditorRows(nodes:Iterable<Node>):Row[]{
 const rows:Row[]=[];
 let row:Row|null=null;
 const flush=()=>{if(row){rows.push(row);row=null;}};
 const empty=(kind:RowKind,checked=false):Row=>({kind,checked,content:document.createDocumentFragment()});
 const ensure=(kind:RowKind,checked:boolean)=>{if(row&&(row.kind!==kind||row.checked!==checked))flush();return row??(row=empty(kind,checked));};
 const append=(node:Node,kind:RowKind,checked:boolean,wrappers:Element[])=>{
  let copy=node.cloneNode(true);
  for(const wrapper of [...wrappers].reverse()){const element=wrapper.cloneNode(false);element.appendChild(copy);copy=element;}
  ensure(kind,checked).content.append(copy);
 };
 const walk=(node:Node,kind:RowKind='plain',checked=false,wrappers:Element[]=[]):void=>{
  if(node.nodeType===Node.TEXT_NODE){
   const parts=(node.textContent??'').split(/\r?\n/);
   parts.forEach((text,i)=>{if(i){ensure(kind,checked);flush();}if(text)append(document.createTextNode(text),kind,checked,wrappers);});
   return;
  }
  if(!(node instanceof Element)||node.tagName==='INPUT')return;
  if(node.tagName==='BR'){ensure(kind,checked);flush();return;}
  if(node.matches('.note-checklist,ul,ol')){
   flush();
   const next=node.matches('.note-checklist')?'checklist':node.tagName==='OL'?'ordered':'unordered';
   Array.from(node.childNodes).forEach(child=>walk(child,next,false));
   flush();return;
  }
  if(node.matches('.note-checkbox-item')||node.tagName==='LI'){
   flush();const start=rows.length;
   const checkbox=node.querySelector<HTMLInputElement>(':scope > input[type="checkbox"]');
   const next=node.matches('.note-checkbox-item')?'checklist':kind;
   const done=Boolean(checkbox?.checked||checkbox?.hasAttribute('checked'));
   Array.from(node.childNodes).forEach(child=>walk(child,next,done));
   flush();if(rows.length===start)rows.push(empty(next,done));return;
  }
  if(BLOCK.has(node.tagName)){
   flush();const start=rows.length;
   const next=node.tagName==='H1'?'h1':node.tagName==='H2'?'h2':kind;
   Array.from(node.childNodes).forEach(child=>walk(child,next,checked,wrappers));
   flush();if(rows.length===start)rows.push(empty(next,checked));return;
  }
  const next=INLINE.has(node.tagName)&&!(node.tagName==='SPAN'&&node.attributes.length===0)?[...wrappers,node]:wrappers;
  Array.from(node.childNodes).forEach(child=>walk(child,kind,checked,next));
 };
 Array.from(nodes).forEach(node=>walk(node));flush();return rows;
}

export function buildNoteEditorRows(rows:Row[],format?:RowKind,clear=false){
 const fragment=document.createDocumentFragment();
 let group:HTMLElement|null=null,previous:RowKind|null=null;
 for(const row of rows){
  const kind=format??row.kind;
  let line:HTMLElement;
  if(kind==='checklist'||kind==='ordered'||kind==='unordered'){
   if(!group||previous!==kind){
    group=document.createElement(kind==='checklist'?'div':kind==='ordered'?'ol':'ul');
    group.className=kind==='checklist'?'note-checklist':'note-list note-list-'+kind;
    fragment.append(group);
   }
   if(kind==='checklist'){
    const item=document.createElement('div');item.className='note-checkbox-item';
    const box=document.createElement('input');box.type='checkbox';box.contentEditable='false';
    box.checked=row.kind==='checklist'&&row.checked;box.toggleAttribute('checked',box.checked);
    item.classList.toggle('note-checkbox-item-checked',box.checked);
    line=document.createElement('span');item.append(box,line);group.append(item);
   }else{line=document.createElement('li');group.append(line);}
  }else{
   group=null;line=document.createElement(kind==='plain'?'div':kind);fragment.append(line);
  }
  if(clear)line.textContent=row.content.textContent??'';
  else line.append(row.content.cloneNode(true));
  if(!line.hasChildNodes())line.append(document.createElement('br'));
  previous=kind;
 }
 return fragment;
}

const rootChild=(editor:HTMLElement,node:Node):Node|null=>{
 if(node===editor)return null;
 while(node.parentNode&&node.parentNode!==editor)node=node.parentNode;
 return node.parentNode===editor?node:null;
};
const boundary=(node:Node)=>node instanceof Element&&(BLOCK.has(node.tagName)||node.tagName==='BR');

/** Expand block-level formatting to full touched rows, never insert a block
 * inside an inline tag, list item or checkbox. Unselected blocks stay intact. */
export function noteEditorBlockRange(editor:HTMLElement,range:Range){
 const children=Array.from(editor.childNodes) as Node[];
 const first=rootChild(editor,range.startContainer),last=rootChild(editor,range.endContainer);
 let start=first?children.indexOf(first):Math.min(range.startOffset,children.length);
 let end=last?children.indexOf(last)+1:Math.min(range.endOffset,children.length);
 if(range.collapsed&&start===end&&start<children.length&&!boundary(children[start]))end++;
 if(start<end){
  if(!boundary(children[start]))while(start>0&&!boundary(children[start-1]))start--;
  if(!boundary(children[end-1]))while(end<children.length&&!boundary(children[end]))end++;
 }
 const expanded=document.createRange();expanded.setStart(editor,Math.max(0,start));expanded.setEnd(editor,Math.max(start,end));
 return expanded;
}

export function normalizeLegacyNoteLists(editor:HTMLElement){
 // Old malformed notes may contain nested checklists/lists, even inside their
 // label spans. Flatten those once on load without throwing away their text.
 if(!editor.querySelector('.note-checkbox-item .note-checkbox-item,.note-checklist .note-checklist,.note-list .note-list,.note-checkbox-item .note-list,.note-list .note-checklist'))return;
 editor.replaceChildren(buildNoteEditorRows(noteEditorRows(editor.childNodes)));
}

/** Split only the list groups touched at the two selection edges. This keeps
 * the unchecked/checked state and markup of unrelated rows intact. */
export function isolateSelectedNoteItems(editor:HTMLElement,range:Range){
 const startContainer=range.startContainer,endContainer=range.endContainer;
 const startOffset=range.startOffset,endOffset=range.endOffset;
 const getGroup=(node:Node)=>{const child=rootChild(editor,node);return child instanceof HTMLElement&&child.matches('.note-checklist,ul,ol')?child:null;};
 const rowAt=(group:HTMLElement,node:Node,offset:number,end:boolean)=>{
  if(node===group){const index=Math.max(0,Math.min(group.childNodes.length-1,offset-(end?1:0)));return group.childNodes[index]??null;}
  let child=node;
  while(child.parentNode&&child.parentNode!==group)child=child.parentNode;
  return child.parentNode===group?child:null;
 };
 const startGroup=getGroup(startContainer),endGroup=getGroup(endContainer);
 const startRow=startGroup?rowAt(startGroup,startContainer,startOffset,false):null;
 const endRow=endGroup?rowAt(endGroup,endContainer,endOffset,!range.collapsed):null;
 if(startGroup&&startRow&&startContainer!==startGroup){
  const before=startGroup.cloneNode(false) as HTMLElement;
  while(startGroup.firstChild&&startGroup.firstChild!==startRow)before.append(startGroup.firstChild);
  if(before.hasChildNodes())startGroup.before(before);
 }
 if(endGroup&&endRow&&endContainer!==endGroup){
  const after=endGroup.cloneNode(false) as HTMLElement;
  while(endRow.nextSibling)after.append(endRow.nextSibling);
  if(after.hasChildNodes())endGroup.after(after);
 }
 // Range endpoints inside moved siblings have not been touched. Restore the
 // exact offsets for endpoints in retained rows, including a collapsed caret.
 if(startContainer!==editor&&editor.contains(startContainer)&&startContainer!==startGroup)range.setStart(startContainer,startOffset);
 if(endContainer!==editor&&editor.contains(endContainer)&&endContainer!==endGroup)range.setEnd(endContainer,endOffset);
}


/** Plain-text paste inside an existing checklist uses sibling items. Never
 * let the browser clone a row (including its checkbox) inside a label. */
export function pasteIntoNoteChecklist(editor:HTMLElement,text:string):boolean{
 const selection=window.getSelection();
 if(!selection?.rangeCount)return false;
 const range=selection.getRangeAt(0);
 if(!editor.contains(range.commonAncestorContainer))return false;
 const element=(node:Node)=>node instanceof Element?node:node.parentElement;
 const first=element(range.startContainer)?.closest<HTMLElement>('.note-checkbox-item');
 const last=element(range.endContainer)?.closest<HTMLElement>('.note-checkbox-item');
 if(!first||!last||first.parentElement!==last.parentElement)return false;
 const group=first.parentElement;
 if(!group?.classList.contains('note-checklist'))return false;
 const firstLabel=first.querySelector<HTMLElement>(':scope > span');
 const lastLabel=last.querySelector<HTMLElement>(':scope > span');
 if(!firstLabel||!lastLabel||!firstLabel.contains(range.startContainer)||!lastLabel.contains(range.endContainer))return false;
 const pieces=text.replace(/\r\n?/g,'\n').split('\n');
 const prefix=document.createRange();prefix.selectNodeContents(firstLabel);prefix.setEnd(range.startContainer,range.startOffset);
 const suffix=document.createRange();suffix.selectNodeContents(lastLabel);suffix.setStart(range.endContainer,range.endOffset);
 const before=prefix.cloneContents(),after=suffix.cloneContents();
 const meaningful=(fragment:DocumentFragment)=>{if(!fragment.textContent)fragment.replaceChildren();return fragment;};
 if(first!==last){
  let row=first.nextElementSibling;
  while(row){const next=row.nextElementSibling;row.remove();if(row===last)break;row=next;}
 }
 firstLabel.replaceChildren(meaningful(before));
 let label=firstLabel, item=first;
 let caretNode:Text|null=null;
 for(let index=0;index<pieces.length;index++){
  if(index){
   const next=document.createElement('div');next.className='note-checkbox-item';
   const box=document.createElement('input');box.type='checkbox';box.contentEditable='false';
   label=document.createElement('span');next.append(box,label);item.after(next);item=next;
  }
  caretNode=document.createTextNode(pieces[index]);label.append(caretNode);
 }
 label.append(meaningful(after));
 for(const row of Array.from(group.children)){
  const span=row.querySelector(':scope > span');if(span&&!span.textContent&&!span.querySelector('br'))span.append(document.createElement('br'));
 }
 if(caretNode){const caret=document.createRange();caret.setStart(caretNode,caretNode.length);caret.collapse(true);selection.removeAllRanges();selection.addRange(caret);}
 return true;
}

/** Clear just selected inline text inside ordinary paragraphs. Reconstruct the
 * prefix and suffix with their original wrappers, avoiding browser-dependent
 * removeFormat and preserving styles on the unselected parts of the line. */
export function clearNoteInlineSelection(editor:HTMLElement,range:Range):boolean{
 if(range.collapsed)return false;
 const expanded=noteEditorBlockRange(editor,range);
 const blocks=Array.from(editor.childNodes).slice(expanded.startOffset,expanded.endOffset);
 if(!blocks.length||blocks.some(node=>!(node instanceof HTMLElement)||!node.matches('div,p')||node.className||node.hasAttribute('style')||node.querySelector('div,p,h1,h2,ul,ol,li,.note-checkbox-item,.note-checklist')))return false;
 const plans=(blocks as HTMLElement[]).map(node=>{
  const selected=document.createRange();selected.selectNodeContents(node);
  const before=document.createRange();before.selectNodeContents(node);before.collapse(true);
  const after=document.createRange();after.selectNodeContents(node);after.collapse(false);
  if(node.contains(range.startContainer)){selected.setStart(range.startContainer,range.startOffset);before.setEnd(range.startContainer,range.startOffset);}
  if(node.contains(range.endContainer)){selected.setEnd(range.endContainer,range.endOffset);after.setStart(range.endContainer,range.endOffset);}
  const prefix=before.cloneContents(),suffix=after.cloneContents(),plain=document.createDocumentFragment();
  // cloneContents preserves partially selected ancestors even when their
  // intersection with the remaining text is empty. Remove these empty inline
  // wrappers bottom-up; leave spaces, line breaks and unselected text intact.
  for(const fragment of [prefix,suffix]){
   for(const element of Array.from(fragment.querySelectorAll('a,b,strong,i,em,u,s,del,strike,span,font')).reverse()){
    if(!element.textContent&&!element.querySelector('br'))element.remove();
   }
  }
  const unwrap=(part:Node)=>{if(part.nodeType===Node.TEXT_NODE)plain.append(document.createTextNode(part.textContent??''));else if(part instanceof Element&&part.tagName==='BR')plain.append(document.createElement('br'));else Array.from(part.childNodes).forEach(unwrap);};
  unwrap(selected.cloneContents());
  return {node,prefix,suffix,plain};
 });
 let first:Node|null=null,last:Node|null=null;
 for(const {node,prefix,suffix,plain} of plans){
  if(plain.firstChild){first??=plain.firstChild;last=plain.lastChild;}
  node.replaceChildren(prefix,plain,suffix);
  if(!node.hasChildNodes())node.append(document.createElement('br'));
 }
 if(first&&last){const next=document.createRange();next.setStartBefore(first);next.setEndAfter(last);const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(next);}
 return true;
}
