import test from 'node:test';
import assert from 'node:assert/strict';
import {MASCOT_ACCESSORIES,accessorySelection} from '../src/config/mascot-accessories.js';
import {wardrobeState} from '../src/services/mascot-wardrobe.service.js';
test('ten permanent achievement rewards and independent categories',()=>{
 assert.equal(MASCOT_ACCESSORIES.length,10);
 for(const variant of ['planner','economic'] as const)assert.deepEqual(MASCOT_ACCESSORIES.filter(a=>a.variant===variant).map(a=>a.level),[1,2,3,4,7]);
 assert.deepEqual(accessorySelection('planner',['p-vest','p-cap','p-glasses','p-gold'],new Set([1,2,3,7]),true),['p-cap','p-glasses','p-gold','p-vest']);
 assert.throws(()=>accessorySelection('planner',['p-gold'],new Set([1,2,3,4]),true),TypeError);
 assert.throws(()=>accessorySelection('planner',['e-cap'],new Set([1]),true),TypeError);
 assert.throws(()=>accessorySelection('planner',['p-silver','p-gold'],new Set([4,7]),true),TypeError);
 assert.throws(()=>accessorySelection('planner',['p-cap','p-cap'],new Set([1]),true),TypeError);
 assert.deepEqual(accessorySelection('planner',[],new Set(),true),[]);
});
test('completed level rewards persist after subscription expiry and native skin contract is unchanged',()=>{
 const state=wardrobeState({id:'u',subscriptionPlan:'max',subscriptionExpiresAt:new Date('2025-01-01'),plannerMascotSkin:'classic',economicMascotSkin:'classic',plannerMascotAccessories:['p-cap','p-vest'],economicMascotAccessories:['e-gold']},new Date('2026-12-11'),new Set([1,3,7]));
 assert.equal(state.rank,0);assert.deepEqual(state.selected,{planner:'classic',economic:'classic',nutrition:'classic'});
 assert.deepEqual(state.selectedAccessories,{planner:['p-cap','p-vest'],economic:['e-gold']});
 assert.equal(state.accessories.find(a=>a.id==='p-glasses')?.unlocked,false);
});

test('polo replaces vest without losing the saved reward identifier',()=>{
 const polo=MASCOT_ACCESSORIES.find(a=>a.id==='p-vest');assert.equal(polo?.name,'Лавандовое поло');assert.equal(polo?.level,3);assert.deepEqual(accessorySelection('planner',['p-vest'],new Set([3]),true),['p-vest']);
});
