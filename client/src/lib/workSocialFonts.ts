import type {WorkSocialFont,WorkSocialFonts} from './api';

const MAX_FONT_BYTES=2*1024*1024;
let serial=0;
function bytesFromBase64(data:string){
 const binary=atob(data),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return bytes;
}
export async function readVisualFont(file:File):Promise<WorkSocialFont>{
 if(!/\.(ttf|otf|woff2?)$/i.test(file.name)||file.name.length>120||file.size<12||file.size>MAX_FONT_BYTES)throw Error('Выберите TTF, OTF, WOFF или WOFF2 до 2 МБ');
 const bytes=new Uint8Array(await file.arrayBuffer());
 // The browser's font sanitizer must accept the file before it is saved.
 await new FontFace('WorkSocialValidation',bytes.buffer).load();
 let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return {name:file.name,data:btoa(binary)};
}
export async function installVisualFonts(fonts:WorkSocialFonts){
 if(!fonts.regular&&!fonts.bold)return {family:undefined,dispose:()=>{}};
 const family='WorkSocialCustom'+(++serial);
 const faces=await Promise.all((['regular','bold'] as const).map(async role=>{
  const font=fonts[role];if(!font)return null;
  const bytes=bytesFromBase64(font.data);
  return new FontFace(family,bytes.buffer,{weight:role==='regular'?'400':'700'}).load();
 }));
 for(const face of faces)if(face)document.fonts.add(face);
 return {family,dispose:()=>{for(const face of faces)if(face)document.fonts.delete(face);}};
}
export function sameVisualFonts(a:WorkSocialFonts|null,b:WorkSocialFonts){return !!a&&(['regular','bold'] as const).every(role=>a[role]?.name===b[role]?.name&&a[role]?.data===b[role]?.data);}
