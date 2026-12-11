import ts from 'typescript';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

// This is an interpreter, NOT a JS VM. Only the explicit AST cases below run.
// No source is evaluated by Node, no function values are exposed to scripts.
export const CODE_API = ['listTasks','groupTasks','bulkReschedule','searchTasks','getTask','readItems','listSectors','searchWorkspace','searchNotes','readNote','createNote','updateNote','action','editDescription','listHabits','createHabit','completeHabit','updateHabit','listGoals','goalAction','financeOverview','findFinance','financeActions','searchMail','prepareMail','prepareTelegram','telegramConsent','telegramSummary','listFiles','createWord','createExcel'] as const;
export type CodeApiName=typeof CODE_API[number];
const apiNames=new Set<string>(CODE_API);
export class CodeRuntimeError extends Error {readonly code:string;constructor(code:string){super(code);this.code=code;}}
const fail=(code='LAB_CODE_UNSUPPORTED_SYNTAX'):never=>{throw new CodeRuntimeError(code);};
const blocked=new Set(['__proto__','prototype','constructor','caller','callee','arguments']);
const key=(v:unknown):string=>{if(typeof v!=='string'&&typeof v!=='number')return fail();const k=String(v);if(blocked.has(k)||k.length>160)return fail('LAB_CODE_FORBIDDEN_PROPERTY');return k;};
const own=(v:unknown,k:string):unknown=>{
  if(Array.isArray(v)){if(k==='length')return v.length;if(/^(0|[1-9]\d*)$/.test(k))return v[Number(k)]??null;return fail();}
  if(typeof v==='string'){if(k==='length')return v.length;return fail();}
  if(!v||typeof v!=='object')return null;
  return Object.prototype.hasOwnProperty.call(v,k)?(v as Record<string,unknown>)[k]:null;
};
const primitive=(v:unknown):string|number|boolean|null=>{if(v===null||typeof v==='string'||typeof v==='number'||typeof v==='boolean')return v;return fail();};
const safeNumber=(v:number)=>Number.isFinite(v)?v:fail('LAB_CODE_NUMBER');
const text=(v:unknown)=>{const s=String(primitive(v));if(s.length>100000)return fail('LAB_CODE_VALUE_LIMIT');return s;};
const encoded=(v:unknown,max:number)=>{const s=JSON.stringify(v??null);if(Buffer.byteLength(s)>max)return fail('LAB_CODE_VALUE_LIMIT');return JSON.parse(s) as unknown;};
type Rpc=(name:CodeApiName,arg:unknown)=>Promise<unknown>;
type Env=Map<string,unknown>;
export async function interpretLabCode(source:string,rpc:Rpc):Promise<unknown>{
  if(typeof source!=='string'||!source.trim()||source.length>12000)return fail('LAB_CODE_LENGTH');
  const ast=ts.createSourceFile('scenario.ts',source,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TS);
  if((ast as ts.SourceFile & {parseDiagnostics:readonly ts.Diagnostic[]}).parseDiagnostics.length)return fail('LAB_CODE_PARSE');
  let steps=0,calls=0;
  const tick=()=>{if(++steps>25000)fail('LAB_CODE_STEP_LIMIT');};
  const bind=(env:Env,name:ts.BindingName,v:unknown)=>{
    if(!ts.isIdentifier(name)||name.text==='planner'||blocked.has(name.text)||env.has(name.text))return fail();
    env.set(name.text,v);
  };
  const expr=async(n:ts.Expression,env:Env,allowRpc=true):Promise<unknown>=>{
    tick();
    if(ts.isParenthesizedExpression(n)||ts.isAwaitExpression(n))return expr(n.expression,env,allowRpc);
    if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))return text(n.text);
    if(ts.isNumericLiteral(n))return safeNumber(Number(n.text));
    if(n.kind===ts.SyntaxKind.TrueKeyword)return true;
    if(n.kind===ts.SyntaxKind.FalseKeyword)return false;
    if(n.kind===ts.SyntaxKind.NullKeyword)return null;
    if(ts.isIdentifier(n)){if(!env.has(n.text))return fail('LAB_CODE_UNKNOWN_VARIABLE');return env.get(n.text);}
    if(ts.isArrayLiteralExpression(n)){if(n.elements.length>1000)return fail('LAB_CODE_VALUE_LIMIT');const a=[];for(const e of n.elements)a.push(await expr(e,env,allowRpc));return a;}
    if(ts.isObjectLiteralExpression(n)){
      const obj:Record<string,unknown>=Object.create(null);
      for(const p of n.properties){
        if(ts.isShorthandPropertyAssignment(p)){obj[key(p.name.text)]=await expr(p.name,env,allowRpc);continue;}
        if(!ts.isPropertyAssignment(p)||!(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name)||ts.isNumericLiteral(p.name)))return fail();
        obj[key(p.name.text)]=await expr(p.initializer,env,allowRpc);
      }
      return obj;
    }
    if(ts.isTemplateExpression(n)){let s=n.head.text;for(const p of n.templateSpans){s+=text(await expr(p.expression,env,allowRpc))+p.literal.text;if(s.length>100000)return fail('LAB_CODE_VALUE_LIMIT');}return s;}
    if(ts.isPropertyAccessExpression(n))return own(await expr(n.expression,env,allowRpc),key(n.name.text));
    if(ts.isElementAccessExpression(n))return own(await expr(n.expression,env,allowRpc),key(await expr(n.argumentExpression,env,allowRpc)));
    if(ts.isConditionalExpression(n))return expr(await expr(n.condition,env,allowRpc)?n.whenTrue:n.whenFalse,env,allowRpc);
    if(ts.isPrefixUnaryExpression(n)){const v=await expr(n.operand,env,allowRpc);if(n.operator===ts.SyntaxKind.ExclamationToken)return !v;if(n.operator===ts.SyntaxKind.MinusToken&&typeof v==='number')return safeNumber(-v);return fail();}
    if(ts.isBinaryExpression(n)){
      const a=await expr(n.left,env,allowRpc),op=n.operatorToken.kind;
      if(op===ts.SyntaxKind.AmpersandAmpersandToken)return a?expr(n.right,env,allowRpc):a;
      if(op===ts.SyntaxKind.BarBarToken)return a?a:expr(n.right,env,allowRpc);
      if(op===ts.SyntaxKind.QuestionQuestionToken)return a==null?expr(n.right,env,allowRpc):a;
      const b=await expr(n.right,env,allowRpc);
      if(op===ts.SyntaxKind.EqualsEqualsEqualsToken||op===ts.SyntaxKind.EqualsEqualsToken)return a===b;
      if(op===ts.SyntaxKind.ExclamationEqualsEqualsToken||op===ts.SyntaxKind.ExclamationEqualsToken)return a!==b;
      if(op===ts.SyntaxKind.PlusToken&&(typeof a==='string'||typeof b==='string'))return text(text(a)+text(b));
      if(typeof a==='number'&&typeof b==='number'){
        switch(op){case ts.SyntaxKind.PlusToken:return safeNumber(a+b);case ts.SyntaxKind.MinusToken:return safeNumber(a-b);case ts.SyntaxKind.AsteriskToken:return safeNumber(a*b);case ts.SyntaxKind.SlashToken:return safeNumber(a/b);case ts.SyntaxKind.PercentToken:return safeNumber(a%b);}
      }
      if((typeof a==='number'&&typeof b==='number')||(typeof a==='string'&&typeof b==='string')){
        switch(op){case ts.SyntaxKind.GreaterThanToken:return a>b;case ts.SyntaxKind.LessThanToken:return a<b;case ts.SyntaxKind.GreaterThanEqualsToken:return a>=b;case ts.SyntaxKind.LessThanEqualsToken:return a<=b;}
      }
      return fail();
    }
    if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)){
      const callee=n.expression,method=key(callee.name.text);
      if(ts.isIdentifier(callee.expression)&&callee.expression.text==='planner'){
        if(!allowRpc||!apiNames.has(method)||n.arguments.length>1)return fail('LAB_CODE_FORBIDDEN_CALL');
        if(++calls>16)return fail('LAB_CODE_CALL_LIMIT');
        const arg=n.arguments.length?await expr(n.arguments[0],env,allowRpc):{};
        return encoded(await rpc(method as CodeApiName,encoded(arg,200000)),240000);
      }
      const arr=await expr(callee.expression,env,allowRpc);
      if(!Array.isArray(arr)||arr.length>1000)return fail('LAB_CODE_FORBIDDEN_CALL');
      if(['map','filter','find','some','every'].includes(method)){
        if(n.arguments.length!==1||!ts.isArrowFunction(n.arguments[0]))return fail();
        const fn=n.arguments[0];
        if(fn.parameters.length!==1||!ts.isIdentifier(fn.parameters[0].name)||fn.parameters[0].initializer||ts.isBlock(fn.body))return fail();
        const out:unknown[]=[];
        for(const item of arr){tick();const scope=new Map(env);const name=fn.parameters[0].name.text;if(name==='planner'||blocked.has(name))return fail();scope.set(name,item);
          const v=await expr(fn.body,scope,false);
          if(method==='map')out.push(v);else if(method==='filter'&&v)out.push(item);else if(method==='find'&&v)return item;else if(method==='some'&&v)return true;else if(method==='every'&&!v)return false;
        }
        if(method==='find')return null;if(method==='some')return false;if(method==='every')return true;return out;
      }
      if(method==='slice'&&n.arguments.length<=2){const args=[];for(const a of n.arguments){const v=await expr(a,env,allowRpc);if(typeof v!=='number'||!Number.isSafeInteger(v))return fail();args.push(v);}return arr.slice(args[0],args[1]);}
      if(method==='includes'&&n.arguments.length===1)return arr.includes(await expr(n.arguments[0],env,allowRpc));
      if(method==='join'&&n.arguments.length<=1)return text(arr.map(text).join(n.arguments.length?text(await expr(n.arguments[0],env,allowRpc)):',')); 
      return fail('LAB_CODE_FORBIDDEN_CALL');
    }
    return fail();
  };
  type Completion={returned:true;value:unknown}|null;
  const statements=async(nodes:readonly ts.Statement[],env:Env):Promise<Completion>=>{
    for(const node of nodes){
      tick();
      if(ts.isVariableStatement(node)){
        if(!(node.declarationList.flags&ts.NodeFlags.Const))return fail();
        for(const d of node.declarationList.declarations){if(!d.initializer)return fail();bind(env,d.name,await expr(d.initializer,env));}
      }else if(ts.isReturnStatement(node)){return {returned:true,value:node.expression?await expr(node.expression,env):null};}
      else if(ts.isExpressionStatement(node)){await expr(node.expression,env);}
      else if(ts.isBlock(node)){const r=await statements(node.statements,new Map(env));if(r)return r;}
      else if(ts.isIfStatement(node)){const branch=await expr(node.expression,env)?node.thenStatement:node.elseStatement;if(branch){const r=await statements([branch],new Map(env));if(r)return r;}}
      else if(ts.isForOfStatement(node)){
        if(node.awaitModifier||!ts.isVariableDeclarationList(node.initializer)||!(node.initializer.flags&ts.NodeFlags.Const)||node.initializer.declarations.length!==1)return fail();
        const rows=await expr(node.expression,env);if(!Array.isArray(rows)||rows.length>300)return fail('LAB_CODE_LOOP_LIMIT');
        for(const row of rows){tick();const scope=new Map(env);bind(scope,node.initializer.declarations[0].name,row);const r=await statements([node.statement],scope);if(r)return r;}
      }else return fail();
    }
    return null;
  };
  const result=await statements(ast.statements,new Map());
  if(!result)return fail('LAB_CODE_RETURN_REQUIRED');
  return encoded(result.value,100000);
}

type WorkerMessage={type:'call';id:number;name:CodeApiName;arg:unknown}|{type:'done';value:unknown}|{type:'error';code:string};
if(!isMainThread&&parentPort&&workerData?.kind==='code-mode-lab'){
  const port=parentPort;
  let id=0;
  const rpc:Rpc=(name,arg)=>new Promise((resolve,reject)=>{
    const callId=++id;
    const listen=(msg:{id:number;value?:unknown;error?:string})=>{if(msg.id!==callId)return;port.off('message',listen);if(msg.error)reject(new CodeRuntimeError(msg.error));else resolve(msg.value);};
    port.on('message',listen);port.postMessage({type:'call',id:callId,name,arg});
  });
  void interpretLabCode(workerData.source,rpc).then(value=>port.postMessage({type:'done',value}),err=>port.postMessage({type:'error',code:err instanceof CodeRuntimeError?err.code:'LAB_CODE_RUNTIME'})).finally(()=>port.close());
}

/** Worker gets only source and an empty env. Host accepts only allowlisted RPC;
 * all DB/preview handling stays in the owner-scoped, read-only host adapter. */
export async function executeLabCode(source:string,rpc:Rpc,timeoutMs=15000):Promise<unknown>{
  if(typeof source!=='string'||source.length>12000||!source.trim())return fail('LAB_CODE_LENGTH');
  const worker=new Worker(new URL(import.meta.url),{workerData:{kind:'code-mode-lab',source},env:{},
    execArgv:import.meta.url.endsWith('.ts')?['--experimental-strip-types']:[],
    resourceLimits:{maxOldGenerationSizeMb:128,maxYoungGenerationSizeMb:16,stackSizeMb:4}});
  let pending:Promise<void>=Promise.resolve(),closed=false,callCount=0;
  try{
    return await new Promise<unknown>((resolve,reject)=>{
      const finish=(error?:string,value?:unknown)=>{if(closed)return;closed=true;clearTimeout(timer);if(error)reject(new CodeRuntimeError(error));else resolve(value);};
      const timer=setTimeout(()=>finish('LAB_CODE_TIMEOUT'),timeoutMs);
      worker.on('error',()=>finish('LAB_CODE_WORKER'));
      worker.on('exit',()=>finish('LAB_CODE_WORKER_EXIT'));
      worker.on('message',(msg:WorkerMessage)=>{
        if(closed)return;
        if(msg.type==='done'){finish(undefined,msg.value);return;}
        if(msg.type==='error'){finish(/^[A-Z0-9_]{1,80}$/.test(msg.code)?msg.code:'LAB_CODE_RUNTIME');return;}
        if(msg.type!=='call'||!apiNames.has(msg.name)||++callCount>16){finish('LAB_CODE_FORBIDDEN_CALL');return;}
        pending=pending.then(async()=>{
          if(closed)return;
          try{const value=encoded(await rpc(msg.name,encoded(msg.arg,200000)),240000);if(!closed)worker.postMessage({id:msg.id,value});}
          catch(e){if(!closed)worker.postMessage({id:msg.id,error:e instanceof CodeRuntimeError?e.code:'LAB_CODE_TOOL_FAILED'});}
        });
      });
    });
  }finally{closed=true;await worker.terminate();await pending;}
}
