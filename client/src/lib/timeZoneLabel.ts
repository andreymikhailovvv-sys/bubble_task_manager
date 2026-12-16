/** Offsets at the current instant, not fixed labels that break on DST. */
export function timeZoneLabel(zone:string,now=new Date()):string{
  try{
    const offset=(timeZone:string)=>{
      const part=new Intl.DateTimeFormat('en-US',{timeZone,timeZoneName:'longOffset'}).formatToParts(now).find(p=>p.type==='timeZoneName')?.value??'GMT';
      if(part==='GMT')return 0;
      const match=/^GMT([+-])(\d{2}):(\d{2})$/.exec(part);
      if(!match)throw new Error('Unsupported offset');
      return (match[1]==='-'?-1:1)*(Number(match[2])*60+Number(match[3]));
    };
    const delta=offset(zone)-offset('Europe/Moscow'),abs=Math.abs(delta);
    return zone+' (МСК'+(delta<0?'−':'+')+Math.floor(abs/60)+(abs%60?':'+String(abs%60).padStart(2,'0'):'')+')';
  }catch{return zone;}
}
