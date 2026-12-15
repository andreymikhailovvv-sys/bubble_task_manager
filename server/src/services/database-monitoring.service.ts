import { prisma } from '../db/prisma.js';
type TableSize={name:string;dataBytes:bigint;indexBytes:bigint;rows:bigint};
type Category={name:string;dataBytes:number;indexBytes:number;totalBytes:number};
const groups:Record<string,string[]> = {
  tasks:['Task','TaskBubbleLink','CollaborativeTask','CollaborativeTaskMember','TaskActivityEvent','TaskMonitoringStatus','TaskMonitoringTrigger','TaskMonitoringRun','PlannerGoal','Sphere','Habit','HabitCompletion'],
  chats:['TaskAiMessage','GeneralAiMessage','TaskAiConversationMemory','AiChatConversationMemory','AiPinnedChatMemory','EconomicAssistantMessage','OrganizationAiMessage'],
  notes:['StandaloneNote','StandaloneNoteGroup','TaskComment','TaskCommentReadState'],
  files:['TaskAttachment','AiConversationAttachment','AiGeneratedDocument','OrganizationStorageFile','PersonalTaskObjectReservation'],
  finance:['EconomicAccount','EconomicOperation','EconomicCategory','EconomicDebt','EconomicLoan','EconomicAiProposal']
};
function categoryFor(name:string) {
  for(const [category,names] of Object.entries(groups))if(names.includes(name))return category;
  return name==='User'?'accounts':name.startsWith('Organization')?'work':'other';
}
function configuredCapacity() {
  const bytes=Number(process.env.DATABASE_CAPACITY_GB)*1_000_000_000;
  return Number.isSafeInteger(bytes)&&bytes>0?bytes:null;
}
async function collect() {
  // Catalog and relation metadata only, never load user text or scan table contents.
  const [database,tables,owners]=await Promise.all([
    prisma.$queryRaw<{bytes:bigint;connections:bigint;maxConnections:number}[]>`
      SELECT pg_database_size(current_database())::bigint AS bytes,
      (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database())::bigint AS connections,
      current_setting('max_connections')::integer AS "maxConnections"`,
    prisma.$queryRaw<TableSize[]>`
      SELECT relname AS name,pg_table_size(relid)::bigint AS "dataBytes",
        pg_indexes_size(relid)::bigint AS "indexBytes",n_live_tup::bigint AS rows
      FROM pg_stat_user_tables WHERE schemaname=current_schema()`,
    prisma.plannerTaskCounter.findMany({where:{scope:'owner'},orderBy:{count:'desc'},take:10,select:{key:true,count:true}})
  ]);
  const checkedAt=new Date(),bytes=database[0].bytes,day=checkedAt.toISOString().slice(0,10);
  // One sample per UTC day when the administrator requests monitoring.
  await prisma.databaseSizeSample.upsert({where:{day},create:{day,bytes,sampledAt:checkedAt},update:{}});
  const history=await prisma.databaseSizeSample.findMany({orderBy:{day:'desc'},take:30});
  const categories=new Map<string,Category>();
  const tableSizes=tables.map(row=>{
    const dataBytes=Number(row.dataBytes),indexBytes=Number(row.indexBytes),name=categoryFor(row.name);
    const category=categories.get(name)??{name,dataBytes:0,indexBytes:0,totalBytes:0};
    category.dataBytes+=dataBytes;category.indexBytes+=indexBytes;category.totalBytes+=dataBytes+indexBytes;
    categories.set(name,category);
    return {name:row.name,dataBytes,indexBytes,totalBytes:dataBytes+indexBytes,estimatedRows:Number(row.rows)};
  }).sort((a,b)=>b.totalBytes-a.totalBytes);
  return {checkedAt:checkedAt.toISOString(),bytes:Number(bytes),capacityBytes:configuredCapacity(),
    connections:Number(database[0].connections),maxConnections:database[0].maxConnections,
    categories:[...categories.values()].sort((a,b)=>b.totalBytes-a.totalBytes),tables:tableSizes.slice(0,15),
    topOwners:owners.map(owner=>({userId:owner.key,taskCount:owner.count})),
    history:history.reverse().map(sample=>({day:sample.day,bytes:Number(sample.bytes)}))
  };
}
let cached:Awaited<ReturnType<typeof collect>>|undefined;
let inFlight:ReturnType<typeof collect>|undefined;
export async function getDatabaseMonitoring() {
  if(cached&&Date.now()-Date.parse(cached.checkedAt)<60_000)return cached;
  if(inFlight)return inFlight;
  inFlight=collect().then(result=>(cached=result)).finally(()=>{inFlight=undefined;});
  return inFlight;
}
