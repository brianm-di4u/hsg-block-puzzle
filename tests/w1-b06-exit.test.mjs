import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function board() {
  return {position:snapshot(),history:S.undoStack,store:localStorage.getItem(STORE_KEY),runs:localStorage.getItem(RUN_KEY)};
}
const place=()=>{
  for(let k=0;k<3;k++) for(let n=0;n<81;n++){
    const r=Math.floor(n/9), c=n%9;
    if (S.tray[k] && canPlace(S.board,S.tray[k].id,r,c)) return doPlace(k,r,c).ok;
  }
  return false;
};
export const tests=[{
  name:'Blocked save offers visibly focused Stay and explicit discard in all four modes',
  async run(t) {
    const p=t.page,rows=[];
    for (const kind of ['zero','hint','classic','daily','springs','trail','futureMain','futureRun']) {
      await p.evaluate(()=>localStorage.clear());
      await t.reload();
      await p.evaluate(kind=>{
        setSetting('tipsSeen',true);
        newGame({mode:['zero','hint','futureMain','futureRun'].includes(kind)?'daily':kind,
          seed:321,date:'2026-12-12',level:'hale-bathhouse'});
      },kind);
      if (kind!=='hint') t.expect(await p.evaluate(place),'placed');
      await p.evaluate(kind=>{
        const raw=Storage.prototype.setItem;
        const future=kind.startsWith('future'), key=kind==='futureMain'?STORE_KEY:RUN_KEY;
        const backup=localStorage.getItem(key);
        if (future) raw.call(localStorage,key,kind==='futureMain'?'{"v":2}':'{"rv":2}');
        window.writes=0;
        if (future) {
          for (const op of ['setItem','removeItem']) {
            const old=Storage.prototype[op];
            Storage.prototype[op]=function(...args){window.writes++;return old.apply(this,args);};
          }
          saveResume();
          raw.call(localStorage,key,backup);
        } else Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError');};
      },kind);
      if (kind==='zero') await p.click('#b-undo');
      if (kind==='hint') await p.click('#b-hint');
      const before=await p.evaluate(board);
      await p.click('#b-pause');
      t.equal(await p.textContent('#b-quit'),'Save & Menu','meaningful state');
      await p.click('#b-quit');
      const dialog=await p.evaluate(()=>({focus:document.activeElement.id,ring:getComputedStyle($('cf-no')).outlineWidth,
        message:$('cf-body').textContent,no:$('cf-no').textContent,yes:$('cf-yes').textContent,role:$('sc-confirm').getAttribute('role')}));
      t.equal([dialog.focus,dialog.role],['cf-no','alertdialog'],'safe dialog');
      t.expect(parseFloat(dialog.ring)>=3 && /Stay/.test(dialog.no) && /without saving/.test(dialog.yes),'visible safe choice');
      t.expect(/lost/.test(dialog.message) && (kind.startsWith('future')?/newer/:/storage/).test(dialog.message),'cause and consequence');
      if (kind==='zero'||kind==='futureRun') await t.shot('b06-stay-'+kind);
      await p.keyboard.press('Enter');
      t.equal((await t.state()).scene,'pause','stayed');
      await p.click('#b-resume');
      t.equal(await p.evaluate(board),before,'board, aids, history and both stores intact');
      t.expect(await p.evaluate(place),'continued after failed exit');
      if (kind.startsWith('future')) await p.evaluate(()=>{S.over=true; endGame();});
      else {
        await p.click('#b-pause'); await p.click('#b-quit'); await p.click('#cf-yes');
        t.equal((await t.state()).scene,'title','explicit discard only');
      }
      const after=await p.evaluate(board);
      t.equal([after.store,after.runs],[before.store,before.runs],'stored data untouched');
      t.equal(await p.evaluate(()=>window.writes),0,'future latch remains read only');
      rows.push({kind,before,dialog,after});
    }
    await mkdir(t.shotDir,{recursive:true});
    await writeFile(join(t.shotDir,'b06-exit.json'),JSON.stringify(rows));
  }
},{
  name:'Competing save gives one conflict notice and remains protected through Stay, hide, finish, Undo and replay',
  async run(t) {
    const a=t.page,b=await a.context().newPage(),rows=[];
    try {
      await b.goto(a.url()); await b.waitForFunction(()=>window.__game);
      for (const mode of ['classic','daily','springs']) {
        await a.evaluate(()=>{showScene('title'); localStorage.clear();}); await t.reload();
        await a.evaluate(mode=>{setSetting('tipsSeen',true);newGame({mode,seed:321,date:'2026-12-12'});},mode);
        t.expect(await a.evaluate(place),'initial');
        const read=mode=>mode==='classic'?JSON.parse(localStorage.getItem(STORE_KEY) || '{}').resume:readRunStore()[mode]?.state;
        const original=await a.evaluate(read,mode);
        await b.waitForFunction(([m,id])=>(m==='classic'?JSON.parse(localStorage.getItem(STORE_KEY)||'{}').resume:readRunStore()[m]?.state)?.ledger.id===id,[mode,original.ledger.id]);
        await b.evaluate(mode=>mode==='classic'?resumeSaved(mode):newGame({mode,date:'2026-12-12',resume:true}),mode);
        t.expect(await b.evaluate(place),'rival');
        const rival=await b.evaluate(read,mode);
        await a.waitForFunction(m=>(m==='classic'?JSON.parse(localStorage.getItem(STORE_KEY)).resume:readRunStore()[m]?.state).placed===2,mode);
        await a.evaluate(()=>{
          const normal=toast;
          window.conflicts=0;
          toast=(...args)=>{if (/another tab/.test(args[0])) window.conflicts++; return normal(...args);};
        });
        await a.click('#b-pause'); await a.click('#b-quit');
        t.expect(/another tab/.test(await a.textContent('#cf-body')),'conflict explained even after earlier notice');
        t.equal(await a.evaluate(()=>document.activeElement.id),'cf-no','safe choice');
        await a.click('#cf-no'); await a.click('#b-resume');
        const stages=await a.evaluate(()=>{
          const status=saveResume();
          dispatchEvent(new Event('pagehide'));
          S.over=true; endGame();
          const undo=doUndo().ok;
          const conflicts=window.conflicts;
          restart();
          return {status,undo,conflicts};
        });
        t.equal(stages,{status:'conflict',undo:true,conflicts:1},'one warning for a conflicted run');
        t.expect(await a.evaluate(place),'replay works');
        t.equal(await a.evaluate(read,mode),rival,'rival survives every path');
        rows.push({mode,original,rival,stages});
      }
    } finally { await b.close(); }
    await mkdir(t.shotDir,{recursive:true});
    await writeFile(join(t.shotDir,'b06-conflict.json'),JSON.stringify(rows));
  }
}];
