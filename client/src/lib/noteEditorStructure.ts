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
