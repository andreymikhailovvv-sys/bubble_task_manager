import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import './AiHtmlVisualization.css';
type VizTheme = 'light' | 'dark';

/** The model is untrusted. Keep only a deliberately small display-only HTML/SVG subset. */
const HTML_TAGS=new Set('div span p h1 h2 h3 h4 strong b em i small ul ol li table thead tbody tr th td caption br hr section article figure figcaption pre code svg g path rect circle ellipse line polyline polygon text tspan title desc defs lineargradient radialgradient stop'.split(' '));
const ATTRS=new Set('style class role aria-label width height viewbox preserveaspectratio x y x1 y1 x2 y2 cx cy r rx ry d points fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray opacity fill-opacity stroke-opacity transform text-anchor dominant-baseline font-size font-weight offset stop-color stop-opacity colspan rowspan id'.split(' '));
export function buildAiVisualizationDocument(markup:string, theme:VizTheme='light'):string|null {
  if(!markup.trim()||markup.length>24000||typeof document==='undefined')return null;
  const source=document.createElement('template');
  source.innerHTML=markup;
  const output=document.createElement('div');
  let nodes=0;
  function copy(parent:Node,node:Node,depth:number){
    if(depth>32||++nodes>1500)return;
    if(node.nodeType===3){parent.appendChild(document.createTextNode(node.textContent??''));return;}
    if(node.nodeType!==1)return;
    const element=node as Element;
    if(!HTML_TAGS.has(element.localName.toLowerCase()))return;
    if(element.namespaceURI!=='http://www.w3.org/1999/xhtml'&&element.namespaceURI!=='http://www.w3.org/2000/svg')return;
    const clone=document.createElementNS(element.namespaceURI,element.localName);
    for(const attr of Array.from(element.attributes)){
      if(attr.namespaceURI||!ATTRS.has(attr.name.toLowerCase())||attr.value.length>3000)continue;
      if(/url\s*\(|@import|expression\s*\(|javascript:|https?:|data:/i.test(attr.value))continue;
      clone.setAttribute(attr.name,attr.value);
    }
    parent.appendChild(clone);
    for(const child of Array.from(element.childNodes))copy(clone,child,depth+1);
  }
  for(const node of Array.from(source.content.childNodes))copy(output,node,0);
  if(!output.childNodes.length)return null;
  const palette=theme==='dark'?'--viz-bg:#211f29;--viz-surface:#2e2c39;--viz-text:#f2effa;--viz-muted:#b8b4c8;--viz-border:#494557;--viz-accent:#c4b5fd;--viz-positive:#6ee7b7;--viz-negative:#fda4af;':'--viz-bg:#ffffff;--viz-surface:#f5f4f8;--viz-text:#242331;--viz-muted:#646477;--viz-border:#dedde6;--viz-accent:#6650a4;--viz-positive:#087b54;--viz-negative:#b83a48;';
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><style>html{color-scheme:'+theme+';'+palette+'}body{margin:0;padding:16px;font:16px/1.5 system-ui,sans-serif;color:var(--viz-text);background:var(--viz-bg);overflow-wrap:anywhere}*{box-sizing:border-box}svg{display:block;max-width:100%;height:auto}svg text:not([fill]):not([style*=\'fill\']){fill:currentColor}table{border-collapse:collapse;max-width:100%}td,th{padding:8px;border:1px solid var(--viz-border)}h1,h2,h3{line-height:1.25;margin:0 0 12px}p{margin:0 0 10px}</style></head><body>'+output.innerHTML+'</body></html>';
}
/** Resolve the actual workspace theme, including the independent finance module. */
function resolveVisualizationTheme(element:HTMLElement|null):VizTheme {
 for(let node=element;node;node=node.parentElement){
   if(node.dataset.theme==='dark'||node.dataset.theme==='light')return node.dataset.theme;
   if(node.classList.contains('econ-root'))return node.classList.contains('econ-light')?'light':'dark';
 }
 return typeof matchMedia!=='undefined'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
}
export function AiHtmlVisualization({markup}:{markup:string}){
 const host=useRef<HTMLDivElement>(null);
 const [theme,setTheme]=useState<VizTheme>('light');
 useLayoutEffect(()=>{
   const sync=()=>setTheme(resolveVisualizationTheme(host.current));
   sync();
   const observer=new MutationObserver(sync);
   for(let node=host.current?.parentElement;node;node=node.parentElement)observer.observe(node,{attributes:true,attributeFilter:['data-theme','class']});
   const media=typeof matchMedia!=='undefined'?matchMedia('(prefers-color-scheme: dark)'):null;
   media?.addEventListener('change',sync);
   return()=>{observer.disconnect();media?.removeEventListener('change',sync);};
 },[]);
 const doc=useMemo(()=>buildAiVisualizationDocument(markup,theme),[markup,theme]);
 return <div ref={host} className="ai-visualization-host">{doc?<iframe title="Визуализация ИИ" sandbox="" referrerPolicy="no-referrer" loading="lazy" srcDoc={doc} className="ai-visualization-frame"/>:<p className="text-xs text-muted">Визуализация недоступна.</p>}</div>;
}
export function AiVisualizationLoading(){
 return <div className="ai-visualization-host"><div className="ai-visualization-loading" role="status" aria-label="Создаётся визуализация" aria-busy="true"><div className="ai-visualization-skeleton" aria-hidden="true"><span/><div><i/><i/><i/><i/><i/></div><span/></div></div></div>;
}
