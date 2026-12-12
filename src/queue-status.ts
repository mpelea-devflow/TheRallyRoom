import {rotationGroupStatus,type Player,type Session,type UpcomingGroup} from './domain';

type QueueStatus={title:string;detail:string};
export function playerQueueStatus(session:Session,player:Player,upcoming:UpcomingGroup[],queuePosition:number):QueueStatus {
 if(player.status==='playing'){
  const court=session.courts.find(c=>c.game?.teams.flat().includes(player.id));
  return {title:'On court',detail:court?court.name:'Your game is in progress.'};
 }
 if(player.status==='paused')return {title:'Paused',detail:'You won’t be assigned to a new game until the host resumes you.'};
 if(player.status==='left')return {title:'Left the session',detail:'You are no longer in the queue.'};
 const preview=upcoming.findIndex(g=>g.teams.flat().includes(player.id));
 const reserved=session.customGroups?.some(g=>!g.teams&&g.players.includes(player.id));
 if(session.rotation&&preview>=0){
  const state=rotationGroupStatus(session,upcoming[preview]);
  return {title:reserved?'Reserved for a custom group':preview===0?'Up next':'Next group after that',detail:`Group ${preview+1} · ${state==='vacancy'?'Waiting for a player.':state==='court'?'No court currently fits this group.':'Waiting for a compatible court.'}`};
 }
 if(reserved)return {title:'Reserved for a custom group',detail:preview>=0?`Estimated group ${preview+1}. The lineup or court may still change.`:'Your group is waiting for a compatible court. This is not an exact start time.'};
 if(preview>=0)return {title:'Up next (estimated)',detail:`Group ${preview+1}. The lineup or court may still change.`};
 return {title:'Waiting',detail:queuePosition>0?`Waiting list #${queuePosition} · not a guaranteed play order.`:'Waiting for an eligible lineup.'};
}
