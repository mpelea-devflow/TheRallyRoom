import {describe, expect, it} from 'vitest';
import {defaultRule, finishGame, pausePlayer, resumePlayer, startAvailableGames, substituteCandidates, substitutePlayer, upcomingGroups, type Player, type Session, type SubstituteTarget} from './domain';

function setup(count=16):Session {
 return {id:'session',name:'Test',venue:'Court',rule:defaultRule,live:true,clock:count,
  courts:[{id:'court',name:'Main court',game:null,override:null,rosterMode:'open'}],
  players:Array.from({length:count},(_,i):Player=>({id:`p${i+1}`,name:`Player ${i+1}`,rating:null,beginner:false,status:'waiting',joined:i+1,queued:i+1,games:0,protected:false,roster:null,pair:null,past:[],partners:[]}))};
}
const get=(s:Session,id:string)=>s.players.find(p=>p.id===id)!;
const waiting=(s:Session)=>s.players.filter(p=>p.status==='waiting').sort((a,b)=>a.queued-b.queued).map(p=>p.id);
const active=(s:Session,oldId='p1'):SubstituteTarget=>({kind:'active',courtId:'court',oldId,started:s.courts[0].game!.started});
function preview(s:Session,index:number):SubstituteTarget{
 const {courtId,teams}=upcomingGroups(s)[index];
 return {kind:'upcoming',courtId,teams,index,oldId:teams[0][0]};
}
describe('host substitutions',()=>{
 it('picks the earliest eligible waiting player and only credits the finishers',()=>{
  const s=startAvailableGames(setup());get(s,'p5').roster='another';
  const replacement=substitutePlayer(s,active(s));
  expect(replacement.courts[0].game!.teams[0][0]).toBe('p6');
  expect(get(replacement,'p1').status).toBe('paused');
  expect(new Set(upcomingGroups(replacement).flatMap(p=>p.teams.flat())).has('p6')).toBe(false);
  const ended=finishGame(replacement,'court');
  expect(get(ended,'p1').games).toBe(0);
  expect(get(ended,'p6').games).toBe(1);
 });
 it('lets a host pick a different eligible player and rejects an old court state',()=>{
  const s=startAvailableGames(setup());
  const swap=substitutePlayer(s,active(s),'p11');
  expect(swap.courts[0].game?.teams.flat()).toContain('p11');
  expect(substitutePlayer(swap,active(s),'p8')).toBe(swap);
  const old=active(s);if(old.kind==='active')old.started--;
  expect(substitutePlayer(s,old)).toBe(s);
 });
 it('recomputes the later preview when its player is moved up',()=>{
  const s=startAvailableGames(setup());
  const old=preview(s,0);
  const swap=substitutePlayer(s,old,'p9');
  const groups=upcomingGroups(swap);
  expect(groups[0].teams.flat()).toContain('p9');
  expect(groups[1].teams.flat()).not.toContain('p9');
  expect(waiting(swap).at(-1)).toBe(old.oldId);
  expect(swap.players.map(p=>p.games)).toEqual(s.players.map(p=>p.games));
 });
 it('protects the earlier preview when editing the second and starts both shown lineups',()=>{
  const s=startAvailableGames(setup());
  const first=upcomingGroups(s)[0],target=preview(s,1);
  expect(substituteCandidates(s,target).map(p=>p.id)).not.toContain(first.teams[0][0]);
  const updated=substitutePlayer(s,target);
  const groups=upcomingGroups(updated);
  expect(groups[0]).toEqual(first);
  expect(groups[1].teams.flat()).toContain('p13');
  expect(groups[1].teams.flat()).not.toContain(target.oldId);
  const started=startAvailableGames(finishGame(updated,'court'));
  expect(started.courts[0].game?.teams).toEqual(groups[0].teams);
  expect(startAvailableGames(finishGame(started,'court')).courts[0].game?.teams).toEqual(groups[1].teams);
 });
 it('does not let a substitute break a locked pair or take a reserved player',()=>{
  const s=setup();get(s,'p1').pair='p2';get(s,'p2').pair='p1';
  const started=startAvailableGames(s);
  expect(substituteCandidates(started,active(started))).toEqual([]);
  expect(substitutePlayer(started,active(started))).toBe(started);
  s.customGroups=[{id:'held',players:['p13','p14','p15','p16'],previewsAhead:2}];
  expect(substituteCandidates(started,active(started,'p3')).some(p=>p.id==='p13')).toBe(true);
  const reserved=startAvailableGames(s);
  expect(substituteCandidates(reserved,active(reserved,'p3')).map(p=>p.id)).not.toContain('p13');
 });
});
describe('resuming paused players',()=>{
 it('gives earlier arrivals priority over equally played or more-played later arrivals',()=>{
  const s=pausePlayer(setup(5),'p1');
  get(s,'p3').games=1;
  expect(waiting(resumePlayer(s,'p1'))).toEqual(['p1','p2','p3','p4','p5']);
 });
 it('keeps waiting players who have fewer games ahead and preserves everyone else’s order',()=>{
  const s=pausePlayer(setup(5),'p1');
  get(s,'p1').games=2;get(s,'p2').games=1;get(s,'p3').games=2;get(s,'p4').games=3;get(s,'p5').games=4;
  expect(waiting(resumePlayer(s,'p1'))).toEqual(['p2','p1','p3','p4','p5']);
 });
 it('lets an unreplaced player return to their existing court without joining a second assignment',()=>{
  const s=pausePlayer(startAvailableGames(setup()),'p1');
  const resumed=resumePlayer(s,'p1');
  expect(get(resumed,'p1').status).toBe('playing');
  expect(resumed.courts[0].game).toEqual(s.courts[0].game);
  expect(waiting(resumed)).not.toContain('p1');
 });
});
