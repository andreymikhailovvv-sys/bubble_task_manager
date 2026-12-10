/** Module availability and navigation visibility are separate tenant policies. */
export const WORK_MODULES=['projects','ai','schedule','storage','social'] as const;
export type WorkModule=typeof WORK_MODULES[number];
export const WORK_OPTIONAL_TABS=['projects','team','ai','schedule','storage','social','data'] as const;
export type WorkOptionalTab=typeof WORK_OPTIONAL_TABS[number];
export type WorkModulePolicy={enabledModules:readonly string[];hiddenTabs:readonly string[]};
export function parseWorkKeys<T extends string>(input:unknown,keys:readonly T[]):T[]|null{
 if(!Array.isArray(input)||input.length>keys.length||input.some(key=>typeof key!=='string'||!keys.includes(key as T))||new Set(input).size!==input.length)return null;
 return keys.filter(key=>input.includes(key));
}
export function workModuleEnabled(enabled:readonly string[],module:WorkModule):boolean{
 return enabled.includes(module);
}
export function canConfigureWorkTabs(role:string):boolean{
 return role==='OWNER'||role==='ADMIN'||role==='MANAGER';
}
export const workPolicyFields={enabledModules:true,hiddenTabs:true} as const;

export function workChatEnabled(policy:WorkModulePolicy){return workModuleEnabled(policy.enabledModules,'ai')&&!policy.hiddenTabs.includes('ai');}
