import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {inspectGoogleAccount} from '../src/lib/work-google-sheets.js';
test('Google setup diagnostics distinguish all invalid configurations without returning credentials',()=>{
 const org='org-1',email='reader@project.iam.gserviceaccount.com';
 const key=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}).privateKey;
 const raw=(account:unknown)=>JSON.stringify({[org]:account});
 const invalid=(input:string,issue:string)=>assert.deepEqual(inspectGoogleAccount(org,input),{account:null,issue});
 invalid('','ENV_MISSING');invalid('{','INVALID_JSON');invalid('[]','INVALID_ROOT');invalid('{}','ORGANIZATION_MISSING');invalid(raw('string'),'INVALID_ACCOUNT');
 invalid(raw({client_email:'wrong',private_key:key}),'INVALID_EMAIL');
 invalid(raw({client_email:email,private_key:'-----BEGIN PRIVATE KEY-----\\ninvalid\\n-----END PRIVATE KEY-----'}),'INVALID_KEY');
 invalid(JSON.stringify({[org]:{client_email:email,private_key:key},other:{client_email:email,private_key:key}}),'DUPLICATE_EMAIL');
 const valid=inspectGoogleAccount(org,raw({client_email:email,private_key:key}));assert.equal(valid.issue,null);assert.equal(valid.account?.client_email,email);
});
