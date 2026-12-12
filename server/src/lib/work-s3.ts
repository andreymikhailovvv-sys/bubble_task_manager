import {createHash,createHmac} from 'node:crypto';
export const WORK_STORAGE_MAX_FILE=25*1024*1024;
export type WorkS3Config={endpoint:string;bucket:string;region:string;accessKey:string;secretKey:string};
export function workS3Config(env:NodeJS.ProcessEnv=process.env):WorkS3Config|null{
 const endpoint=env.WORK_S3_ENDPOINT?.trim(),bucket=env.WORK_S3_BUCKET?.trim(),region=env.WORK_S3_REGION?.trim(),accessKey=env.WORK_S3_ACCESS_KEY?.trim(),secretKey=env.WORK_S3_SECRET_KEY?.trim();
 if(!endpoint||!bucket||!region||!accessKey||!secretKey)return null;
 try{const u=new URL(endpoint);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||!/^[-a-z0-9.]{3,63}$/.test(bucket)||!/^[a-z0-9-]+$/.test(region))return null;return {endpoint:u.origin,bucket,region,accessKey,secretKey};}catch{return null;}
}
export const storageHash=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
const hmac=(key:Buffer|string,value:string)=>createHmac('sha256',key).update(value).digest();
const encode=(value:string)=>encodeURIComponent(value).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
export function signWorkS3(config:WorkS3Config,method:'PUT'|'GET'|'DELETE',key:string,hash:string,date:Date){
 const host=new URL(config.endpoint).host,path='/'+encode(config.bucket)+'/'+key.split('/').map(encode).join('/');
 const amzDate=date.toISOString().replace(/[:-]|\.\d{3}/g,''),day=amzDate.slice(0,8),scope=day+'/'+config.region+'/s3/aws4_request';
 const signedHeaders='host;x-amz-content-sha256;x-amz-date';
 const canonical=[method,path,'','host:'+host+'\nx-amz-content-sha256:'+hash+'\nx-amz-date:'+amzDate+'\n',signedHeaders,hash].join('\n');
 const signingKey=hmac(hmac(hmac(hmac('AWS4'+config.secretKey,day),config.region),'s3'),'aws4_request');
 const signature=hmac(signingKey,['AWS4-HMAC-SHA256',amzDate,scope,storageHash(canonical)].join('\n')).toString('hex');
 return {url:config.endpoint+path,headers:{'x-amz-date':amzDate,'x-amz-content-sha256':hash,Authorization:'AWS4-HMAC-SHA256 Credential='+config.accessKey+'/'+scope+', SignedHeaders='+signedHeaders+', Signature='+signature}};
}
export class WorkS3Error extends Error{constructor(public status:number){super('S3 operation failed');}}
export async function workS3Request(config:WorkS3Config,method:'PUT'|'GET'|'DELETE',key:string,body?:Buffer,timeoutMs=90000){
 const signed=signWorkS3(config,method,key,storageHash(body??''),new Date());
 let res:Response;
 try{res=await fetch(signed.url,{method,headers:{...signed.headers,...(body?{'Content-Type':'application/octet-stream'}:{})},...(body?{body:new Uint8Array(body)}:{}),redirect:'error',signal:AbortSignal.timeout(timeoutMs)});}catch{throw new WorkS3Error(0);}
 if(!res.ok&&!(method==='DELETE'&&res.status===404)){await res.body?.cancel().catch(()=>{});throw new WorkS3Error(res.status);}
 return res;
}
export async function readWorkS3File(config:WorkS3Config,key:string,expectedSize:number,expectedHash:string,timeoutMs=90000){
 const res=await workS3Request(config,'GET',key,undefined,timeoutMs);
 const reader=res.body?.getReader();if(!reader)throw new WorkS3Error(0);
 const parts:Buffer[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>expectedSize||size>WORK_STORAGE_MAX_FILE)throw new WorkS3Error(0);parts.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});}
 const bytes=Buffer.concat(parts,size);if(size!==expectedSize||storageHash(bytes)!==expectedHash)throw new WorkS3Error(0);return bytes;
}
export function fitsWorkStorage(used:number,size:number,quotaMiB:number){return Number.isSafeInteger(used)&&Number.isSafeInteger(size)&&Number.isInteger(quotaMiB)&&used>=0&&size>0&&size<=WORK_STORAGE_MAX_FILE&&used+size<=quotaMiB*1024*1024;}
