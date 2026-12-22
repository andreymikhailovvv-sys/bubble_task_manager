import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { EconomicAiProposal } from './EconomicAiProposalCard';
import './ProposalObjectTitle.css';

export type ProposalTarget = {kind:string;id:string};
export const proposalTargetEvent = 'btm:proposal-object';
export function economicTarget(p:EconomicAiProposal):ProposalTarget|undefined {
  const id=p.status==='APPLIED'?(p.action==='delete'?null:p.appliedEntityId):p.status==='PENDING'&&p.action!=='create'?p.targetId:null;
  return id?{kind:'economic:'+p.entity,id}:undefined;
}
export function ProposalObjectTitle({target,children}:{target?:ProposalTarget;children:ReactNode}){
  if(!target)return <strong>{children}</strong>;
  return <button type="button" className="proposal-object-title" onClick={event=>{
    event.stopPropagation();
    const handled=!window.dispatchEvent(new CustomEvent(proposalTargetEvent,{detail:target,cancelable:true}));
    if(!handled&&target.kind.startsWith('economic:')){
      window.location.assign('/economic?objectKind='+encodeURIComponent(target.kind.slice(9))+'&objectId='+encodeURIComponent(target.id));
    }
  }}><span>{children}</span><ChevronRight size={14} aria-hidden="true"/></button>;
}
