// PNG data is already compressed. Store each file verbatim in a ZIP32 archive.
const crcTable=Uint32Array.from({length:256},(_,value)=>{
 for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);
 return value;
});
export async function socialPngZip(pages:number,render:(index:number)=>Promise<Blob>){
 const files:BlobPart[]=[],directory:BlobPart[]=[];
 let offset=0,size=0;
 for(let i=0;i<pages;i++){
  const png=await render(i);
  const name=new TextEncoder().encode(String(i+1).padStart(2,'0')+'.png');
  let crc=-1;
  for(const byte of new Uint8Array(await png.arrayBuffer()))crc=(crc>>>8)^crcTable[(crc^byte)&255];
  const local=new DataView(new ArrayBuffer(30));
  local.setUint32(0,0x04034b50,true);
  local.setUint16(4,20,true);
  local.setUint16(12,33,true); // 1980-01-01
  local.setUint32(14,~crc,true);
  local.setUint32(18,png.size,true);
  local.setUint32(22,png.size,true);
  local.setUint16(26,name.length,true);
  const entry=new DataView(new ArrayBuffer(46));
  entry.setUint32(0,0x02014b50,true);
  entry.setUint16(4,20,true);
  new Uint8Array(entry.buffer,6,26).set(new Uint8Array(local.buffer,4));
  entry.setUint32(42,offset,true);
  files.push(local.buffer,name,png);
  directory.push(entry.buffer,name);
  offset+=30+name.length+png.size;
  size+=46+name.length;
 }
 const end=new DataView(new ArrayBuffer(22));
 end.setUint32(0,0x06054b50,true);
 end.setUint16(8,pages,true);
 end.setUint16(10,pages,true);
 end.setUint32(12,size,true);
 end.setUint32(16,offset,true);
 return new Blob([...files,...directory,end.buffer],{type:'application/zip'});
}
