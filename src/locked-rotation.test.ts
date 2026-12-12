import {describe,expect,it} from 'vitest';
import {cancelCustomGroup,defaultRule,finishGame,pausePlayer,resumePlayer,startAvailableGames,substitutePlayer,upcomingGroups,type Court,type Game,type RotationGroup,type Session} from './domain';
const ids=(n:number)=>Array.from({length:4},(_,i)=>'p'+(n+i));
const teams=(n:number):Game['teams']=>[[ids(n)[0],ids(n)[1]],[ids(n)[2],ids(n)[3]]];
function ready(id:string):Court{return {id,name:id,game:null,override:null,rosterMode:'open'};}
function fixture():Session{
 return {id:'s',name:'Demo',venue:'Test',live:true,clock:20,rule:defaultRule,courts:[{...ready('c1'),game:{teams:teams(1),started:1}}],rotation:[],
 players:Array.from({length:20},(_,i)=>({id:'p'+(i+1),name:'Player '+(i+1),rating:null,beginner:false,status:i<4?'playing':'waiting',joined:i+1,queued:i+1,games:0,protected:false,roster:null,pair:null,past:[],partners:[]}))};
}
const group=(n:number,courtId='c1',customId?:string):RotationGroup=>({courtId,teams:teams(n),...(customId?{customId}:{})});
const get=(s:Session,id:string)=>s.players.find(p=>p.id===id)!;
const flat=(s:Session)=>s.rotation!.map(g=>g.teams.flat());
function distinct(s:Session){
 const all=[...s.courts.flatMap(c=>c.game?.teams.flat()??[]),...flat(s).flat()].filter(id=>id&&get(s,id).status!=='paused'&&get(s,id).status!=='left');
 expect(new Set(all).size).toBe(all.length);
}
describe('persisted upcoming group rotation',()=>{
 it('locks displayed lineups across a late join and starts A, then B ahead of returning finishers',()=>{
  const s=startAvailableGames(fixture()), [a,b]=upcomingGroups(s);
  expect(a.teams).toEqual(teams(5));expect(b.teams).toEqual(teams(9));
  const joined={...s,players:[...s.players,{...get(s,'p20'),id:'p21',joined:21,queued:21}]};
  expect(startAvailableGames(joined)).toBe(joined);
  const afterA=startAvailableGames(finishGame(joined,'c1',0));
  expect(afterA.courts[0].game?.teams).toEqual(a.teams);
  expect(upcomingGroups(afterA)[0].teams).toEqual(b.teams);
  const afterB=startAvailableGames(finishGame(afterA,'c1',null));
  expect(afterB.courts[0].game?.teams).toEqual(b.teams);
  expect(afterB.matchHistory).toHaveLength(2);distinct(afterB);
 });
 it('borrows B’s first compatible player, then backfills B and keeps the repaired A on resume',()=>{
  const s={...fixture(),rotation:[group(5),group(9)]};
  const repaired=startAvailableGames(pausePlayer(s,'p6'));
  expect(flat(repaired)).toEqual([['p5','p9','p7','p8'],['p13','p10','p11','p12']]);
  expect(flat(startAvailableGames(resumePlayer(repaired,'p6')))).toEqual(flat(repaired));
  expect(get(repaired,'p6').status).toBe('paused');
  expect(flat(s)).toEqual([ids(5),ids(9)]);distinct(repaired);
 });
 it('skips a locked custom B, including moved-back candidates and cancellations',()=>{
  const s={...fixture(),rotation:[group(5),group(9,'c1','custom')],customGroups:[{id:'custom',players:ids(9),previewsAhead:1}]};
  const next=startAvailableGames(pausePlayer(s,'p5'));
  expect(flat(next)).toEqual([['p13','p6','p7','p8'],ids(9)]);
  const canceled=startAvailableGames(cancelCustomGroup(next,'custom'));
  expect(canceled.rotation!.some(p=>p.customId==='custom')).toBe(false);
  expect(canceled.rotation![0]).toEqual(next.rotation![0]);distinct(canceled);
 });
 it('handles two vacancies and holds a partly empty B when the waiting list is used up',()=>{
  const s={...fixture(),rotation:[group(5),group(9)]};
  s.players=s.players.slice(0,12);
  const next=startAvailableGames(pausePlayer(pausePlayer(s,'p5'),'p7'));
  expect(flat(next)).toEqual([['p9','p6','p10','p8'],['','','p11','p12']]);
  const begun=startAvailableGames(finishGame(next,'c1'));
  expect(begun.courts[0].game?.teams).toEqual(next.rotation![0].teams);
  expect(begun.rotation![0].teams.flat()).toContain('p11');distinct(begun);
 });
 it('does not break a fixed partner pair when borrowing from B',()=>{
  const s={...fixture(),rotation:[group(5),group(9)]};
  get(s,'p9').pair='p10';get(s,'p10').pair='p9';
  const next=startAvailableGames(pausePlayer(s,'p7'));
  expect(flat(next)).toEqual([['p5','p6','p11','p8'],['p9','p10','p13','p12']]);distinct(next);
 });
 it('lets B take an incompatible court and holds A for the next compatible one',()=>{
  const s={...fixture(),courts:[{...ready('c1'),rosterMode:'only' as const},{...ready('c2'),game:{teams:teams(1),started:1}}],
   rotation:[group(5,'c2'),group(9,'c1')]};
  for(const id of ids(9))get(s,id).roster='c1';
  const next=startAvailableGames(s);
  expect(next.courts[0].game?.teams).toEqual(teams(9));
  expect(next.rotation![0].teams).toEqual(teams(5));
  const later=startAvailableGames(finishGame(next,'c2',1));
  expect(later.courts[1].game?.teams).toEqual(teams(5));distinct(later);
 });
 it('uses both free courts without blocking B when A fits either but B fits only one',()=>{
  const s={...fixture(),courts:[ready('c1'),ready('c2')],rotation:[group(5,'c1'),group(9,'c1')]};
  for(const id of ids(1))get(s,id).status='left';
  for(const id of ids(9))get(s,id).roster='c1';
  const next=startAvailableGames(s);
  expect(next.courts[0].game?.teams).toEqual(teams(9));expect(next.courts[1].game?.teams).toEqual(teams(5));distinct(next);
 });
 it('keeps a manual A replacement and refills B without moving an earlier lineup',()=>{
  const s={...fixture(),rotation:[group(5),group(9)]};
  const target={kind:'upcoming' as const,index:0,oldId:'p6',courtId:'c1',teams:teams(5)};
  const edit=startAvailableGames(substitutePlayer(s,target,'p10'));
  expect(flat(edit)).toEqual([['p5','p10','p7','p8'],['p9','p13','p11','p12']]);
  expect(get(edit,'p6').queued).toBeGreaterThan(get(edit,'p20').queued);distinct(edit);
 });
 it('respects court rules when deciding which B player can fill an A vacancy',()=>{
  const s={...fixture(),courts:[{...ready('c1'),game:{teams:teams(1),started:1}},ready('c2')],rotation:[group(5),group(9)]};
  get(s,'p8').roster='c1';get(s,'p9').roster='c2';
  const next=startAvailableGames(pausePlayer(s,'p5'));
  expect(next.rotation![0].teams.flat()).toEqual(['p10','p6','p7','p8']);
  expect(next.courts[1].game?.teams.flat()).toEqual(['p9','p13','p11','p12']);distinct(next);
 });
});
