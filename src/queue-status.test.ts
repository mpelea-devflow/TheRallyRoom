import {describe,expect,it} from 'vitest';
import {defaultRule,type Player,type Session,type UpcomingGroup} from './domain';
import {playerQueueStatus} from './queue-status';

const player:Player={id:'p',name:'Alex',rating:null,beginner:false,status:'waiting',joined:9,queued:9,games:0,protected:false,roster:null,pair:null,past:[],partners:[]};
const groups:UpcomingGroup[]=[{courtId:'court',teams:[['a','b'],['c','d']]},{courtId:'court',teams:[['e','p'],['f','g']]}];
const session:Session={id:'session',name:'QA',venue:'Venue',live:true,clock:9,rule:defaultRule,players:[player],
 courts:[{id:'court',name:'Court 1',game:{teams:[['p','x'],['y','z']],started:1},override:null,rosterMode:'open'}]};
describe('personal queue status',()=>{
 it('shows recorded court assignment and never labels paused or departed players as upcoming',()=>{
  expect(playerQueueStatus(session,{...player,status:'playing'},groups,0)).toEqual({title:'On court',detail:'Court 1'});
  expect(playerQueueStatus(session,{...player,status:'paused'},groups,0).title).toBe('Paused');
  expect(playerQueueStatus(session,{...player,status:'left'},groups,0).title).toBe('Left the session');
 });
 it('labels the lineup as estimated and allows it to change',()=>{
  expect(playerQueueStatus(session,player,groups,8)).toEqual({title:'Up next (estimated)',detail:'Group 2. The lineup or court may still change.'});
 });
 it('makes the custom reservation more prominent than the waiting-list number',()=>{
  const reserved={...session,customGroups:[{id:'held',players:['p','i','j','k'],previewsAhead:2}]};
  expect(playerQueueStatus(reserved,player,[],9).title).toBe('Reserved for a custom group');
  expect(playerQueueStatus(reserved,player,groups,9).detail).toMatch(/Estimated group 2/);
 });
 it('does not call an edited preview a custom group and labels waiting number as descriptive',()=>{
  const pinned={...session,customGroups:[{id:'edited',players:['p','e','f','g'],previewsAhead:0,teams:groups[1].teams}]};
  expect(playerQueueStatus(pinned,player,groups,8).title).toBe('Up next (estimated)');
  expect(playerQueueStatus(session,player,[],9)).toEqual({title:'Waiting',detail:'Waiting list #9 · not a guaranteed play order.'});
 });
});
