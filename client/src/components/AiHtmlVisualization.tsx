import { useMemo } from 'react';

/** The model is untrusted. Keep only a deliberately small display-only HTML/SVG subset. */
const HTML_TAGS=new Set('div span p h1 h2 h3 h4 strong b em i small ul ol li table thead tbody tr th td caption br hr section article figure figcaption pre code svg g path rect circle ellipse line polyline polygon text tspan title desc defs lineargradient radialgradient stop'.split(' '));
const ATTRS=new Set('style class role aria-label width height viewbox preserveaspectratio x y x1 y1 x2 y2 cx cy r rx ry d points fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray opacity fill-opacity stroke-opacity transform text-anchor dominant-baseline font-size font-weight offset stop-color stop-opacity colspan rowspan id'.split(' '));
export function buildAiVisualizationDocument(markup:string):string|null {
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
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><style>html{color-scheme:light dark}body{margin:0;padding:12px;font:14px/1.45 system-ui,sans-serif;color:CanvasText;background:Canvas;overflow-wrap:anywhere}*{box-sizing:border-box}svg{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{padding:5px;border:1px solid #8886}</style></head><body>'+output.innerHTML+'</body></html>';
}
export function AiHtmlVisualization({markup}:{markup:string}){
 const doc=useMemo(()=>buildAiVisualizationDocument(markup),[markup]);
 if(!doc)return <p className="text-xs text-muted">Визуализация недоступна.</p>;
 return <iframe title="Визуализация ИИ" sandbox="" referrerPolicy="no-referrer" loading="lazy" srcDoc={doc} className="my-2 w-full min-w-[min(280px,100%)] rounded-xl border border-slate-500/25" style={{height:350,maxWidth:'100%'}}/>;
}
