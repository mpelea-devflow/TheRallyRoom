import {describe,expect,it} from 'vitest';
import {defaultRule,finishGame,pausePlayer,sessionStandings,startAvailableGames,substitutePlayer,type Player,type Session} from './domain';

function setup(n=4):Session {
 return {id:'test',name:'Open play',venue:'Venue',live:true,clock:n,rule:defaultRule,
  courts:[{id:'court',name:'Court 1',override:null,rosterMode:'open',game:null}],
  players:Array.from({length:n},(_,i):Player=>({id:`p${i+1}`,name:`Player ${i+1}`,rating:null,beginner:false,status:'waiting',joined:i+1,queued:i+1,games:0,protected:false,roster:null,pair:null,past:[],partners:[]}))};
}
const stats=(s:Session,id:string)=>sessionStandings(s).find(r=>r.player.id===id);
const match=(s:Session)=>s.courts[0].game!;

describe('match history and win rates',()=>{
 it('records the final lineup, winning and losing sides, and court name',()=>{
  const s=startAvailableGames(setup());
  const game=match(s);
  const next=finishGame(s,'court',1,game);
  expect(next.matchHistory).toEqual([{courtName:'Court 1',teams:game.teams,winner:1}]);
  game.teams[1].forEach(id=>expect(stats(next,id)).toMatchObject({wins:1,losses:0,decided:1,winRate:100}));
  game.teams[0].forEach(id=>expect(stats(next,id)).toMatchObject({wins:0,losses:1,decided:1,winRate:0}));
  expect(s.matchHistory).toBeUndefined();
 });
 it('keeps skipped results in history and in game counts, but ignores them for win rates',()=>{
  const s=startAvailableGames(setup());
  const won=finishGame(s,'court',0);
  const skipped=finishGame(startAvailableGames(won),'court',null);
  expect(skipped.matchHistory?.map(m=>m.winner)).toEqual([0,null]);
  expect(skipped.players.map(p=>p.games)).toEqual([2,2,2,2]);
  expect(sessionStandings(skipped).map(r=>r.winRate)).toEqual(sessionStandings(won).map(r=>r.winRate));
  expect(sessionStandings(finishGame(s,'court')).every(r=>r.winRate===null)).toBe(true);
 });
 it('computes win rate from wins and losses only, without retroactively inferring results',()=>{
  const s=setup();
  s.players[0].games=9;
  expect(stats(s,'p1')).toMatchObject({decided:0,winRate:null});
  const teams:[ [string,string],[string,string] ]=[['p1','p2'],['p3','p4']];
  s.matchHistory=[0,1,null,0].map(winner=>({teams,courtName:'Court 1',winner:winner as 0|1|null}));
  expect(stats(s,'p1')).toMatchObject({wins:2,losses:1,decided:3,winRate:2/3*100});
 });
 it('credits only the players who finish after a substitution and rejects an outdated lineup',()=>{
  const start=startAvailableGames(setup(5)), initial=match(start), outgoing=initial.teams[0][0];
  const sub=substitutePlayer(start,{kind:'active',courtId:'court',started:initial.started,oldId:outgoing},'p5');
  expect(match(sub).teams[0][0]).toBe('p5');
  expect(finishGame(sub,'court',0,initial)).toBe(sub);
  const done=finishGame(sub,'court',0,match(sub));
  expect(stats(done,outgoing)).toMatchObject({wins:0,losses:0,winRate:null});
  expect(stats(done,'p5')).toMatchObject({wins:1,losses:0,winRate:100});
 });
 it('won’t complete a vacant or stale game, or double-count one',()=>{
  const s=startAvailableGames(setup());
  const current=match(s), vacant=pausePlayer(s,current.teams[0][0]);
  expect(finishGame(vacant,'court',0,current)).toBe(vacant);
  expect(finishGame(s,'court',0,{...current,started:current.started-1})).toBe(s);
  const done=finishGame(s,'court',0,current);
  expect(finishGame(done,'court',0,current)).toBe(done);
  const closed={...s,live:false};
  expect(finishGame(closed,'court',0,current)).toBe(closed);
 });
 it('keeps players who left in the standings without merging identities by name',()=>{
  const s=startAvailableGames(setup(5));
  const done=finishGame(s,'court',0);
  const departed=done.players[0];departed.status='left';
  done.players[4].name=departed.name;
  expect(stats(done,departed.id)?.decided).toBe(1);
  expect(stats(done,'p5')?.decided).toBe(0);
 });
});
