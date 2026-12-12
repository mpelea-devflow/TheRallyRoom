export type RatingRange = { min: number | null; max: number | null };
export type Rule = { mode: 'any' | 'same' | 'mixed' | 'new' | 'custom'; min: number; max: number; split: number; ranges?: RatingRange[]; newOnly?: boolean };
export type Player = { id: string; name: string; rating: number | null; beginner: boolean; status: 'waiting' | 'playing' | 'paused' | 'left'; joined: number; queued: number; games: number; protected: boolean; roster: string | null; pair: string | null; past: string[]; partners: string[]; encounters?: string[]; partnerHistory?: string[] };
export type Game = { teams: [[string,string],[string,string]]; started: number };
export type WinningTeam = 0 | 1;
export type MatchResult = { courtName: string; teams: Game['teams']; winner: WinningTeam | null };
export type Court = { id: string; name: string; override: Rule | null; rosterMode: 'open' | 'only' | 'plus'; game: Game | null };
export type CustomGroup = { id:string; players:string[]; previewsAhead:number; teams?:Game['teams'] };
export type Session = { id: string; name: string; venue: string; live: boolean; clock: number; rule: Rule; players: Player[]; courts: Court[]; lockedGroups?: string[][]; customGroups?: CustomGroup[]; matchHistory?: MatchResult[] };
export const defaultRule: Rule = {mode:'any', min:2, max:5, split:3};
export const newId = () => crypto.randomUUID();
export function validCustomRule(rule: Rule) {
  return rule.mode !== 'custom' || (rule.ranges ?? []).every(r => typeof r.min === 'number' && Number.isFinite(r.min) && typeof r.max === 'number' && Number.isFinite(r.max) && r.min >= 1 && r.max <= 8 && r.min <= r.max);
}
function matchesRule(p: Player, rule: Rule) {
  if (rule.mode === 'new') return p.beginner;
  if (rule.mode === 'same' || rule.mode === 'mixed') return p.rating !== null && p.rating >= rule.min && p.rating <= rule.max;
  if (rule.mode === 'custom') {
    const ranges = rule.ranges ?? [];
    return validCustomRule(rule) && ((!ranges.length && !rule.newOnly) || (!!rule.newOnly && p.beginner) || (p.rating !== null && ranges.some(r => p.rating! >= r.min! && p.rating! <= r.max!)));
  }
  return true;
}
export function eligible(p: Player, c: Court, rule: Rule) {
  if (p.status !== 'waiting' || (p.roster && p.roster !== c.id)) return false;
  if (c.rosterMode === 'only' && p.roster !== c.id) return false;
  return matchesRule(p, rule);
}
function pairs<T>(a:T[]): T[][][] { return [[[a[0],a[1]],[a[2],a[3]]],[[a[0],a[2]],[a[1],a[3]]],[[a[0],a[3]],[a[1],a[2]]]]; }
export function validTeams(group: Player[], rule: Rule): Player[][][] {
  if (group.length !== 4 || new Set(group.map(p=>p.id)).size !== 4) return [];
  if (group.some(p=>!matchesRule(p,rule))) return [];
  return pairs(group).filter(ts => ts.every(team => team.every(p => !p.pair || team.some(q => q.id === p.pair))) && (rule.mode !== 'mixed' || ts.every(team=>team.filter(p=>p.rating! < rule.split).length===1)));
}
function combinations<T>(a:T[], n:number): T[][] { if(n===0)return [[]]; return a.flatMap((x,i)=>combinations(a.slice(i+1),n-1).map(rest=>[x,...rest])); }
function compare(a:number[],b:number[]) { for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]-b[i]; return 0; }
function customReservations(s:Session) { return new Set((s.customGroups??[]).flatMap(group=>group.players)); }
function unique(ids:string[]) { return [...new Set(ids)]; }
function encounters(p:Player) { return p.encounters ?? p.past; }
function partnerHistory(p:Player) { return p.partnerHistory ?? p.partners; }
export function lineup(s:Session,c:Court,excluded: ReadonlySet<string> = new Set()): [[string,string],[string,string]] | null {
 const rule=c.override ?? s.rule;
 const reserved=customReservations(s);
 const pool=s.players.filter(p=>!excluded.has(p.id)&&!reserved.has(p.id)&&eligible(p,c,rule)).sort((a,b)=>a.queued-b.queued).slice(0,8);
 const options = combinations(pool,4).filter(group=>{const ids=new Set(group.map(p=>p.id));return (s.lockedGroups??[]).every(locked=>!locked.some(id=>ids.has(id))||locked.every(id=>ids.has(id)))}).flatMap(group=>validTeams(group,rule).map(teams=>({group,teams})));
 if(!options.length)return null;
 const score=({group,teams}:{group:Player[],teams:Player[][]})=>{
  const chosen=new Set(group.map(p=>p.id));
  // A later arrival cannot pass an earlier eligible player with no more games, if a valid alternative exists.
  const guard=group.reduce((sum,p)=>sum+pool.filter(q=>!chosen.has(q.id)&&q.joined<p.joined&&q.games<=p.games).length,0);
  const protectedMiss=pool.filter(p=>p.protected&&!chosen.has(p.id)).length;
  const firstMiss=chosen.has(pool[0].id)?0:1;
  const repeats=group.reduce((sum,p)=>sum+group.filter(q=>q.id!==p.id&&encounters(p).includes(q.id)).length,0);
  const partners=teams.reduce((sum,t)=>sum+(partnerHistory(t[0]).includes(t[1].id)?1:0),0);
  const balance=Math.abs(teams[0].reduce((a,p)=>a+(p.rating??0),0)-teams[1].reduce((a,p)=>a+(p.rating??0),0));
  return [guard,protectedMiss,firstMiss,repeats,partners,group.reduce((sum,p)=>sum+pool.indexOf(p),0),balance];
 };
 options.sort((a,b)=>compare(score(a),score(b)));
 return options[0].teams.map(t=>t.map(p=>p.id)) as [[string,string],[string,string]];
}
function balancedTeams(group:Player[],rule:Rule):Game['teams']|null {
 const options=validTeams(group,rule); if(!options.length)return null;
 options.sort((a,b)=>{
  const score=(teams:Player[][])=>{
   const partnerRepeats=teams.reduce((sum,team)=>sum+(partnerHistory(team[0]).includes(team[1].id)?1:0),0);
   const opponentRepeats=teams[0].reduce((sum,p)=>sum+teams[1].filter(opponent=>encounters(p).includes(opponent.id)).length,0)+teams[1].reduce((sum,p)=>sum+teams[0].filter(opponent=>encounters(p).includes(opponent.id)).length,0);
   const balance=Math.abs(teams[0].reduce((sum,p)=>sum+(p.rating??0),0)-teams[1].reduce((sum,p)=>sum+(p.rating??0),0));
   return [partnerRepeats,opponentRepeats,balance];
  };
  return compare(score(a),score(b));
 });
 return options[0].map(t=>t.map(p=>p.id)) as Game['teams'];
}
function readyCustom(s:Session,c:Court,excluded:ReadonlySet<string>=new Set()):Game['teams']|null {
 const group=s.customGroups?.[0]; if(!group||group.previewsAhead>0||group.players.some(id=>excluded.has(id)))return null;
 const players=group.players.map(id=>s.players.find(p=>p.id===id)).filter((p):p is Player=>!!p);
 if(players.length!==4||players.some(p=>!eligible(p,c,c.override??s.rule)))return null;
 return group.teams?(exactTeamsAllowed(s,c,group.teams)?group.teams:null):balancedTeams(players,c.override??s.rule);
}
export function canQueueCustomGroup(s:Session,ids:string[]):boolean {
 if(ids.length!==4||new Set(ids).size!==4||ids.some(id=>(s.customGroups??[]).some(g=>g.players.includes(id))))return false;
 const protectedIds=new Set(upcomingGroups(s,2).flatMap(g=>g.teams.flat()));
 if(ids.some(id=>protectedIds.has(id)))return false;
 const players=ids.map(id=>s.players.find(p=>p.id===id));
 if(players.some(p=>!p||p.status!=='waiting'||(p.pair&&!ids.includes(p.pair))))return false;
 return s.courts.some(c=>balancedTeams(players as Player[],c.override??s.rule));
}
export function queueCustomGroup(s:Session,ids:string[]):Session {
 if(!canQueueCustomGroup(s,ids))return s;
 return {...s,customGroups:[...(s.customGroups??[]),{id:newId(),players:[...ids],previewsAhead:2}]};
}
export function cancelCustomGroup(s:Session,groupId:string):Session {
 const groups=s.customGroups??[];
 const remaining=groups.filter(group=>group.id!==groupId);
 return remaining.length===groups.length?s:{...s,customGroups:remaining};
}
export function courtPreviews(s:Session): Record<string, Game['teams'] | null> {
 const reserved = new Set<string>();
 const previews: Record<string, Game['teams'] | null> = {};
 for (const c of s.courts) {
  if (c.game) continue;
  const teams = readyCustom(s,c,reserved)??lineup(s,c,reserved);
  previews[c.id] = teams;
  teams?.flat().forEach(id=>reserved.add(id));
 }
 return previews;
}
export function startGame(s:Session,courtId:string,expected?:Game['teams']):Session {
 const next=structuredClone(s), c=next.courts.find(x=>x.id===courtId); if(!c||c.game||!next.live)return s;
 const previews=courtPreviews(next), teams=previews[courtId]; if(!teams || (expected && JSON.stringify(teams)!==JSON.stringify(expected)))return s;
 const reservedEarlier=new Set<string>();
 for (const court of next.courts) { if(court.id===courtId)break; previews[court.id]?.flat().forEach(id=>reservedEarlier.add(id)); }
 const isCustom=next.customGroups?.[0]?.previewsAhead===0&&next.customGroups[0].players.every(id=>teams.flat().includes(id));
 const ids=teams.flat(); const customReserved=customReservations(next); const pool=next.players.filter(p=>!reservedEarlier.has(p.id)&&!customReserved.has(p.id)&&eligible(p,c,c.override??next.rule)).sort((a,b)=>a.queued-b.queued).slice(0,8);
 const last=Math.max(...ids.map(id=>pool.findIndex(p=>p.id===id)));
 ids.forEach(id=>{const player=next.players.find(p=>p.id===id);if(player){player.status='playing';player.protected=false;}});
 pool.forEach((p,i)=>{if(!ids.includes(p.id)&&i<last)p.protected=true;});
 if(isCustom) next.customGroups=next.customGroups!.slice(1); else if(next.customGroups?.length) next.customGroups=next.customGroups.map(g=>({...g,previewsAhead:Math.max(0,g.previewsAhead-1)}));
 c.game={teams,started:Date.now()};return next;
}
// Yield in queue order so an earlier compatible replacement wins without building every lineup.
function* queuedChoices(players:Player[], count:number, start=0):Generator<Player[]> {
 if(count===0){yield [];return;}
 for(let i=start;i<=players.length-count;i++){
  for(const rest of queuedChoices(players,count-1,i+1))yield [players[i],...rest];
 }
}

function refillPausedCustomGroups(s:Session):Session {
 let next=s;
 for(const group of s.customGroups??[]){
  if(group.teams)continue;
  const members=group.players.map(id=>next.players.find(p=>p.id===id));
  if(members.some(p=>!p||(p.status!=='waiting'&&p.status!=='paused')))continue;
  const paused=members.filter(p=>p?.status==='paused');
  if(!paused.length)continue;
  // A pause is not a request to undo a locked pair or a locked group.
  if(paused.some(p=>p?.pair||(next.lockedGroups??[]).some(locked=>locked.includes(p!.id))))continue;
  const remaining=members.filter((p):p is Player=>p?.status==='waiting');
  const reserved=customReservations(next);
  const ahead=new Set(upcomingGroups(next,group.previewsAhead).flatMap(preview=>preview.teams.flat()));
  const courts=next.courts.filter(c=>remaining.every(p=>eligible(p,c,c.override??next.rule)));
  const candidates=next.players.filter(p=>!reserved.has(p.id)&&!ahead.has(p.id)&&
    courts.some(c=>eligible(p,c,c.override??next.rule))).sort((a,b)=>a.queued-b.queued);
  for(const replacements of queuedChoices(candidates,paused.length)){
   const lineup=[...remaining,...replacements];
   const ids=new Set(lineup.map(p=>p.id));
   if((next.lockedGroups??[]).some(locked=>locked.some(id=>ids.has(id))&&!locked.every(id=>ids.has(id))))continue;
   if(!courts.some(c=>lineup.every(p=>eligible(p,c,c.override??next.rule))&&validTeams(lineup,c.override??next.rule).length))continue;
   let index=0;
   const players=members.map(p=>p?.status==='paused'?replacements[index++].id:p!.id);
   next={...next,customGroups:next.customGroups!.map(g=>g.id===group.id?{...g,players}:g)};
   break;
  }
 }
 return next;
}

export function startAvailableGames(s:Session):Session {
 if(!s.live)return s;
 // Edited previews are reservations, not blockers if later changes invalidate them.
 const valid=s.customGroups?.filter(g=>!g.teams||s.courts.some(c=>exactTeamsAllowed(s,c,g.teams!)));
 let next=refillPausedCustomGroups(valid&&valid.length!==s.customGroups?.length?{...s,customGroups:valid}:s);
 for(const court of s.courts) next=startGame(next,court.id);
 return next;
}
export function canLockGroup(s:Session, ids:string[]):boolean {
 if(ids.length!==4||new Set(ids).size!==4)return false;
 const players=ids.map(id=>s.players.find(p=>p.id===id));
 return players.every(p=>p && p.status!=='left' && (!(s.lockedGroups??[]).some(group=>group.includes(p.id))) && (!p.pair||ids.includes(p.pair)));
}
export function lockGroup(s:Session,ids:string[]):Session {
 if(!canLockGroup(s,ids))return s;
 return {...s,lockedGroups:[...(s.lockedGroups??[]),[...ids]]};
}
export function unlockGroup(s:Session,ids:string[]):Session {
 const groups=s.lockedGroups??[];
 const remaining=groups.filter(group=>!(group.length===ids.length&&group.every(id=>ids.includes(id))));
 return remaining.length===groups.length?s:{...s,lockedGroups:remaining};
}
export type UpcomingGroup = {courtId:string;teams:Game['teams']};
export function upcomingGroups(s:Session, limit=2):UpcomingGroup[] {
 if(!s.live || limit<=0)return [];
 let simulation=s;
 const results:UpcomingGroup[]=[];
 while(results.length<limit){
  let found=false;
  for(const court of s.courts){
   if(results.length>=limit)break;
   // Only the target court is considered free; current players do not re-enter this projection.
   const projected={...simulation,courts:[{...court,game:null}]};
   const started=startGame(projected,court.id);
   const game=started.courts[0].game;
   if(!game)continue;
   results.push({courtId:court.id,teams:game.teams});
   const planned=simulation.customGroups?.[0];
   const consumed=planned?.teams&&planned.players.every(id=>game.teams.flat().includes(id));
   simulation={...simulation,players:started.players,customGroups:consumed?simulation.customGroups!.slice(1):simulation.customGroups};
   found=true;
  }
  if(!found)break;
 }
 return results;
}
export function nameTaken(players:Player[], name:string):boolean {
 const normalize=(value:string)=>value.trim().replace(/\s+/g,' ').toLowerCase();
 const normalized=normalize(name);
 return normalized.length>0 && players.some(p=>p.status!=='left'&&normalize(p.name)===normalized);
}
export function finishGame(s:Session,courtId:string,winner:WinningTeam|null=null,expected?:Game):Session {
 const game=s.courts.find(c=>c.id===courtId)?.game;
 if(!s.live||!game||game.teams.flat().some(id=>!s.players.some(p=>p.id===id&&p.status==='playing')))return s;
 if(expected&&(game.started!==expected.started||JSON.stringify(game.teams)!==JSON.stringify(expected.teams)))return s;
 const next=structuredClone(s), c=next.courts.find(x=>x.id===courtId)!;
 const teams=c.game!.teams, ids=teams.flat();
 (next.matchHistory??=[]).push({courtName:c.name,teams,winner});
 for(const id of ids){const p=next.players.find(x=>x.id===id);if(!p)continue; const partner=teams.find(t=>t.includes(id))!.find(x=>x!==id)!; const priorEncounters=encounters(p); const priorPartners=partnerHistory(p); p.games++;p.past=ids.filter(x=>x!==id);p.partners=[partner];p.encounters=unique([...priorEncounters,...p.past]);p.partnerHistory=unique([...priorPartners,partner]);p.status='waiting';p.queued=++next.clock;}
 c.game=null;return next;
}
export function sessionStandings(s: Session) {
 const totals = new Map(s.players.map(player=>[player.id,{player,wins:0,losses:0}]));
 for(const match of s.matchHistory??[]){
  if(match.winner===null)continue;
  match.teams.forEach((team,index)=>team.forEach(id=>{
   const record=totals.get(id);
   if(record)index===match.winner?record.wins++:record.losses++;
  }));
 }
 return [...totals.values()].filter(r=>r.player.status!=='left'||r.player.games>0||r.wins+r.losses>0).map(r=>{
  const decided=r.wins+r.losses;
  return {...r,decided,winRate:decided===0?null:r.wins/decided*100};
 });
}
export function pausePlayer(s:Session,id:string):Session {
 const next=structuredClone(s), p=next.players.find(x=>x.id===id); if(!p||p.status==='left')return s;
 p.status='paused';p.protected=false;
 // An interrupted game keeps the vacancy until a host selects a valid replacement.
 return next;
}
export function resumePlayer(s:Session,id:string):Session {
 const player=s.players.find(p=>p.id===id);
 if(!s.live||player?.status!=='paused')return s;
 const next=structuredClone(s), resumed=next.players.find(p=>p.id===id)!;
 // An on-court vacancy can be filled by its original player, without a second assignment.
 if(next.courts.some(c=>c.game?.teams.flat().includes(id))){resumed.status='playing';return next;}
 const waiting=next.players.filter(p=>p.status==='waiting').sort((a,b)=>a.queued-b.queued);
 let after=waiting.length-1;
 while(after>=0&&resumed.joined<waiting[after].joined&&resumed.games<=waiting[after].games)after--;
 resumed.status='waiting';
 waiting.splice(after+1,0,resumed);
 waiting.forEach(p=>{p.queued=++next.clock;});
 return next;
}

function exactTeamsAllowed(s:Session,c:Court,teams:Game['teams'],active=false):boolean {
 const rule=c.override??s.rule, ids=teams.flat(), group=ids.map(id=>s.players.find(p=>p.id===id));
 if(group.some(p=>!p||(!active&&!eligible(p,c,rule))))return false;
 if((s.lockedGroups??[]).some(lock=>lock.some(id=>ids.includes(id))&&!lock.every(id=>ids.includes(id))))return false;
 return validTeams(group as Player[],rule).some(option=>option.every((team,i)=>team.every(p=>teams[i].includes(p.id))));
}
const swapSlot=(teams:Game['teams'],oldId:string,newId:string)=>teams.map(team=>team.map(id=>id===oldId?newId:id)) as Game['teams'];
export type SubstituteTarget =
 | {kind:'active';courtId:string;started:number;oldId:string}
 | {kind:'upcoming';index:number;courtId:string;teams:Game['teams'];oldId:string};

function substitutionLineup(s:Session,target:SubstituteTarget){
 if(!s.live)return;
 const court=s.courts.find(c=>c.id===target.courtId);
 if(!court)return;
 const previews=target.kind==='upcoming'?upcomingGroups(s):[];
 const shown=target.kind==='upcoming'?previews[target.index]:undefined;
 const teams=target.kind==='active'?(court.game?.started===target.started?court.game.teams:null):
   (shown?.courtId===target.courtId&&JSON.stringify(shown.teams)===JSON.stringify(target.teams)?shown.teams:null);
 if(!teams?.flat().includes(target.oldId))return;
 return {court,teams,previews};
}
export function substituteCandidates(s:Session,target:SubstituteTarget):Player[] {
 const lineup=substitutionLineup(s,target);if(!lineup)return [];
 const {court,teams,previews}=lineup;
 const held=customReservations(s);
 const unavailable=new Set([...teams.flat(),...held]);
 if(target.kind==='upcoming')previews.slice(0,target.index).forEach(g=>g.teams.flat().forEach(id=>unavailable.add(id)));
 return s.players.filter(p=>!unavailable.has(p.id)&&eligible(p,court,court.override??s.rule)&&
   exactTeamsAllowed(s,court,swapSlot(teams,target.oldId,p.id),target.kind==='active')).sort((a,b)=>a.queued-b.queued);
}
export function substitutePlayer(s:Session,target:SubstituteTarget,replacementId?:string):Session {
 const lineup=substitutionLineup(s,target);
 const candidates=substituteCandidates(s,target);
 const replacement=replacementId===undefined?candidates[0]:candidates.find(p=>p.id===replacementId);
 if(!lineup||!replacement)return s;
 const {teams,previews}=lineup;
 if(target.kind==='active')return replacePlayer(pausePlayer(s,target.oldId),target.courtId,target.oldId,replacement.id);
 const next=structuredClone(s), outgoing=next.players.find(p=>p.id===target.oldId)!;
 outgoing.queued=++next.clock;outgoing.protected=false;
 const prefix=previews.slice(0,target.index+1);
 const groups=prefix.map((g,i)=>{
   const lineup=i===target.index?swapSlot(g.teams,target.oldId,replacement.id):g.teams;
   return {id:newId(),players:lineup.flat(),previewsAhead:0,teams:lineup};
 });
 const represented=new Set(prefix.flatMap(g=>g.teams.flat()));
 next.customGroups=[...groups,...(next.customGroups??[]).filter(g=>!g.players.every(id=>represented.has(id)))];
 return next;
}
export function replacePlayer(s:Session,courtId:string,oldId:string,newPlayerId:string):Session {
 const c=s.courts.find(x=>x.id===courtId),old=s.players.find(p=>p.id===oldId), replacement=s.players.find(p=>p.id===newPlayerId);
 if(!s.live||!c?.game||!c.game.teams.flat().includes(oldId)||!old||!replacement||old.status==='playing'||oldId===newPlayerId||
    customReservations(s).has(newPlayerId)||!eligible(replacement,c,c.override??s.rule))return s;
 const teams=swapSlot(c.game.teams,oldId,newPlayerId);
 if(!exactTeamsAllowed(s,c,teams,true))return s;
 const next=structuredClone(s);
 next.courts.find(x=>x.id===courtId)!.game!.teams=teams;
 const incoming=next.players.find(p=>p.id===newPlayerId)!;
 incoming.status='playing';incoming.protected=false;
 return next;
}
