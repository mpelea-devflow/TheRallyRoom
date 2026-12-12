import {useId,useState} from 'react';
import {Flag,X} from 'lucide-react';
import {Button} from './components/ui/button';
import {Card} from './components/ui/card';
import * as Dialog from './components/ui/dialog';
import {finishGame,sessionStandings,type Court,type Game,type MatchResult,type Session,type WinningTeam} from './domain';

export function FinishGameControl({court,session,disabled,mutate}:{
 court:Court;session:Session;disabled:boolean;mutate:(change:(s:Session)=>Session)=>void;
}){
 const [open,setOpen]=useState(false);
 const [expected,setExpected]=useState<Game|null>(null);
 const name=(id:string)=>session.players.find(p=>p.id===id)?.name??'Unknown player';
 const confirm=(winner:WinningTeam|null)=>{
  if(!expected)return;
  setOpen(false);
  mutate(current=>{
   const next=finishGame(current,court.id,winner,expected);
   if(next===current)throw new Error('The court lineup changed. Open Finish game again to record the correct result.');
   return next;
  });
 };
 return <Dialog.Dialog open={open} onOpenChange={next=>{
  if(next)setExpected(court.game);
  setOpen(next);
 }}>
  <Dialog.DialogTrigger asChild><Button variant="outline" disabled={disabled}><Flag size={15}/> Finish game</Button></Dialog.DialogTrigger>
  <Dialog.DialogContent className="modal">
   <Dialog.DialogTitle>Who won on {court.name}?</Dialog.DialogTitle>
   <Dialog.DialogDescription>Pick the winning team, or skip the result to keep the queue moving.</Dialog.DialogDescription>
   <div className="fields">
    {expected?.teams.map((team,i)=><Button className="result-choice" key={i} variant="outline" disabled={disabled} onClick={()=>confirm(i===0?0:1)}>
     {team.map(name).join(' & ')} won
    </Button>)}
    <Button variant="ghost" disabled={disabled} onClick={()=>confirm(null)}>Skip result</Button>
   </div>
  </Dialog.DialogContent>
 </Dialog.Dialog>;
}

export type CorrectResult=(index:number,expected:WinningTeam|null,winner:WinningTeam|null)=>Promise<void>;

function EditResultControl({match,number,name,save}:{
 match:MatchResult;number:number;name:(id:string)=>string;save:CorrectResult;
}){
 const group=useId();
 const [open,setOpen]=useState(false);
 const [expected,setExpected]=useState<WinningTeam|null>(null);
 const [winner,setWinner]=useState<WinningTeam|null>(null);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [updated,setUpdated]=useState(false);
 const confirm=async()=>{
  setError('');setSaving(true);
  try{await save(number-1,expected,winner);setUpdated(true);setOpen(false)}
  catch(e){setError(e instanceof Error?e.message:'Could not update the result. Please try again.')}
  finally{setSaving(false)}
 };
 return <><Dialog.Dialog open={open} onOpenChange={next=>{
  if(saving)return;
  if(next){setExpected(match.winner);setWinner(match.winner);setError('');setUpdated(false);}
  setOpen(next);
 }}>
  <Dialog.DialogTrigger asChild><Button variant="ghost" size="sm" aria-label={`Edit result for Game ${number}`}>Edit result</Button></Dialog.DialogTrigger>
  <Dialog.DialogContent showCloseButton={false} className="modal result-edit" onEscapeKeyDown={e=>{if(saving)e.preventDefault()}} onPointerDownOutside={e=>{if(saving)e.preventDefault()}}>
   <div className="modal-header">
    <Dialog.DialogTitle>Edit result · Game {number}</Dialog.DialogTitle>
    <Dialog.DialogClose asChild><Button variant="ghost" size="icon" aria-label="Close" disabled={saving}><X size={18}/></Button></Dialog.DialogClose>
   </div>
   <Dialog.DialogDescription>This changes win rates, not the lineup, games played, or the queue.</Dialog.DialogDescription>
   <fieldset className="fields" disabled={saving}>
    <legend className="sr-only">Correct winner</legend>
    {match.teams.map((team,i)=><label className="result-edit-option" key={i}>
     <input type="radio" name={group} checked={winner===i} onChange={()=>setWinner(i===0?0:1)}/>
     <span>{team.map(name).join(' & ')} won</span>
    </label>)}
    <label className="result-edit-option"><input type="radio" name={group} checked={winner===null} onChange={()=>setWinner(null)}/> No result recorded</label>
   </fieldset>
   {error&&<p role="alert" className="field-error">{error}</p>}
   <Button disabled={saving||winner===expected} onClick={confirm}>{saving?'Saving…':'Save correction'}</Button>
  </Dialog.DialogContent>
 </Dialog.Dialog>{updated&&<span className="sr-only" role="status">Game {number} result updated.</span>}</>;
}

const rate=(value:number|null)=>value===null?'—':new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1}).format(value/100);

export function SessionResults({session,correctResult}:{session:Session;correctResult?:CorrectResult}){
 const nameById=new Map(session.players.map(p=>[p.id,p.name]));
 const history=session.matchHistory??[];
 const standings=sessionStandings(session);
 return <div className="results-layout">
  <section aria-labelledby="standings-title">
   <div className="section-head"><div><h2 id="standings-title">Player win rates</h2><p>Wins ÷ games with a recorded winner. Skipped results don’t count.</p></div></div>
   {standings.length===0?<Card className="results-empty">Player stats will appear when players join.</Card>:
    <Card className="results-table-wrap"><table className="results-table" aria-labelledby="standings-title">
     <thead><tr><th scope="col">Player</th><th scope="col">Wins</th><th scope="col">Losses</th><th scope="col">Win rate</th></tr></thead>
     <tbody>{standings.map(({player,wins,losses,winRate})=><tr key={player.id}><th scope="row">{player.name}</th><td>{wins}</td><td>{losses}</td><td>{rate(winRate)}</td></tr>)}</tbody>
    </table></Card>}
  </section>
  <section aria-labelledby="match-history-title">
   <div className="section-head"><div><h2 id="match-history-title">Match history</h2><p>Completed games, newest first.</p></div></div>
   {history.length===0?<Card className="results-empty">No games have been logged yet.</Card>:
    <ul className="match-results">{history.map((match,index)=>({match,number:index+1})).reverse().map(({match,number})=>
     <li key={number}><Card className="match-result">
      <div className="match-result-meta"><b>Game {number}</b><span>{match.courtName}</span>{correctResult&&<EditResultControl match={match} number={number} name={id=>nameById.get(id)??'Unknown player'} save={correctResult}/>}</div>
      {match.teams.map((team,i)=><div className="match-result-team" key={i}>
       <span>{team.map(id=>nameById.get(id)??'Unknown player').join(' & ')}</span>
       {match.winner!==null&&<b data-winner={i===match.winner}>{i===match.winner?'Won':'Lost'}</b>}
      </div>)}
      {match.winner===null&&<small className="muted">No result recorded</small>}
     </Card></li>)}</ul>}
  </section>
 </div>;
}
