// Range coordinates use logical rows and columns, not just mounted virtual cells.
export function sheetRangeKeys(a:string,b:string,rows:string[],columns:string[],orientation:'grid'|'records'):string[]|null{
 const locate=(key:string)=>{
  const [kind,day,minute,column,field]=key.split('/');
  const row=orientation==='grid'?'row/all/'+minute+'/all/'+field:'cell/'+day+'/'+minute+'/'+column+'/__row';
  const whole=orientation==='grid'?kind==='row':field==='__row';
  return {r:rows.indexOf(row),c:whole?-1:columns.indexOf(orientation==='grid'?day+'/'+column:field),whole};
 };
 const x=locate(a),y=locate(b);if(x.r<0||y.r<0||x.whole!==y.whole||(!x.whole&&(x.c<0||y.c<0)))return null;
 const result:string[]=[];
 for(let r=Math.min(x.r,y.r);r<=Math.max(x.r,y.r);r++){
  if(x.whole)result.push(rows[r]);
  else for(let c=Math.min(x.c,y.c);c<=Math.max(x.c,y.c);c++){
   const [,day,minute,column,field]=rows[r].split('/');
   if(orientation==='grid'){const [d,i]=columns[c].split('/');result.push('cell/'+d+'/'+minute+'/'+i+'/'+field);}
   else result.push('cell/'+day+'/'+minute+'/'+column+'/'+columns[c]);
   if(result.length>500)return result;
  }
  if(result.length>500)return result;
 }
 return result;
}
