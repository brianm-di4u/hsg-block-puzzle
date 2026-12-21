import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const tests = [{
  name: 'Undo withdraws provisional Daily best even when finishing earns a streak',
  async run(t) {
    const trace = await t.page.evaluate(() => {
      SAVE.daily.played = ['2026-12-10','2026-12-11']; persist();
      newGame({mode:'daily',date:'2026-12-12'});
      S.undoStack.push(snapshot()); S.score=481; S.over=true; endGame();
      // W6-P-N01: reversible Daily Game Over defers best, played day, and streak award until irreversible commit.
      const rev = [SAVE.best.daily[S.daily] || 0, SAVE.daily.played.length, !!SAVE.ach['three-days']];
      const undo = doUndo().ok;
      const afterUndo = [SAVE.best.daily[S.daily] || 0, SAVE.daily.played.length, !!SAVE.ach['three-days']];
      // Irreversible refinish (undoLeft === 0) commits best, played day, and three-days goal once.
      S.score=481; S.over=true; endGame();
      const settled = [SAVE.best.daily[S.daily] || 0, SAVE.daily.played.length, !!SAVE.ach['three-days']];
      return { rev, undo, afterUndo, settled };
    });
    t.equal(trace, {
      rev: [0, 2, false],
      undo: true,
      afterUndo: [0, 2, false],
      settled: [481, 3, true],
    }, 'reversible Daily loss deferred and discarded on Undo; irreversible finish commits best, played day, and streak once');
  },
}];

tests.push({
  name:'Two real clients retain weaker, tied and higher contenders across midnight, Undo, resume and history eviction',
  viewports:['desktop'],
  async run(t) {
    const a=t.page,b=await a.context().newPage(),rows=[];
    const day='2026-12-12';
    const setup=async(p,mode,diff)=>{
      await p.evaluate(([mode,diff,day])=>{
        SAVE.settings.difficulty=diff;
        newGame({mode,date:day,seed:321});
        S.placed=6;
      },[mode,diff,day]);
    };
    const end=(p,score,reversible=true)=>p.evaluate(([score,reversible])=>{
      const start=UI.earned.length;
      if (reversible) S.undoStack.push(snapshot());
      else { S.undoStack=[]; S.undoLeft=0; }
      S.score=score; S.over=true; endGame();
      return {run:S.ledger.id, finish:S.provBest?.finish || S.pendingEnd?.op?.finish || null, award:UI.earned.slice(start), date:S.daily};
    },[score,reversible]);
    const inspect=(p)=>p.evaluate(()=>{
      const sv=JSON.parse(localStorage.getItem(STORE_KEY));
      return {best:readBestFromObj(sv.best,S.mode,S.diff,S.daily), games:sv.stats.games,
        recent:(S.diff==='standard'?sv.stats.recent:sv.stats.recentDiff[S.diff])[S.mode],
        keys:sv.recentOwners?.[S.mode+':'+S.diff], daily:sv.daily, awards:sv.ach,
        control:sv.best.diff.relaxed.springs,otherDay:sv.best.daily['2026-12-09']};
    });
    try {
      await b.goto(a.url()); await b.waitForFunction(()=>window.__game);
      for (const page of [a,b]) await page.clock.setFixedTime(new Date(2026,11,12,23,59));
      for (const mode of ['daily','classic','springs']) {
        const diff=mode==='daily'?'standard':'master';
        for (const [rival,late,prior,score,aged] of [
          [0,false,100,900,false],[800,false,100,900,false],[900,false,100,900,false],[1000,false,100,900,false],
          [800,true,100,900,false],[900,true,100,900,false],[481,false,0,481,false],[900,true,300,800,false],
          [800,false,300,800,false],[481,true,0,481,true],[900,true,900,900,true]
        ]) {
          await a.evaluate(([mode,prior,day])=>{
            const initial=defaultSave();
            initial.settings.tipsSeen=true;
            initial.best.diff.relaxed.springs=72; initial.best.daily['2026-12-09']=22;
            if (mode==='daily') {
              initial.daily.played=['2026-12-10','2026-12-11'];
              if (prior) initial.best.daily[day]=prior;
            } else initial.best.diff.master[mode]=prior;
            localStorage.setItem(STORE_KEY,JSON.stringify(initial));
            localStorage.removeItem(RUN_KEY);
          },[mode,prior,day]);
          // A browser delivers storage changes asynchronously between renderers.
          // Wait for each writer's receipt without refreshing the rival's live SAVE.
          await b.waitForFunction(()=>JSON.parse(localStorage.getItem(STORE_KEY))?.stats?.games===0);
          for (const page of [a,b]) {
            await page.clock.setFixedTime(new Date(2026,11,12,23,59));
            await page.evaluate(()=>loadSave());
          }
          await setup(a,mode,diff); if (!late) await setup(b,mode,diff);
          for (const page of [a,b]) await page.clock.setFixedTime(new Date(2026,11,13,0,1));
          const aEnd=await end(a,score,true);
          // W6-P-N01: reversible loss in Tab A defers writing SAVE until irreversible finish or exit.
          t.equal((await inspect(a)).games, 0, 'reversible loss in Tab A defers stats.games');
          if (late) { await b.evaluate(()=>loadSave()); await setup(b,mode,diff); }
          const bEnd=rival?await end(b,rival,false):null;
          if (bEnd) t.expect(aEnd.run!==bEnd.run,'separate private runs');
          if (aged) for (let i=101;i<=110;i++) { await setup(b,mode,diff); await end(b,i,false); }
          if (rival) await a.waitForFunction(n=>JSON.parse(localStorage.getItem(STORE_KEY))?.stats?.games===n,aged?11:1);
          const before=await inspect(a);
          t.expect((await a.evaluate(()=>doUndo())).ok,'can reverse');
          const undone=await inspect(a);
          t.equal(undone.best,Math.max(prior,rival),'reversible loss never poisoned persisted best');
          const resume=await a.evaluate(()=>({date:S.daily,run:S.ledger.id, tray:S.tray, rng:S.rng}));
          if (mode==='daily') t.equal(resume.date,day,'actual challenge date persists');
          if (!rival) {
            await a.reload(); await a.waitForFunction(()=>window.__game);
            await a.evaluate(([mode,day])=>mode==='classic'?resumeSaved('classic'):newGame({mode,date:day,resume:true}),[mode,day]);
            t.equal(await a.evaluate(()=>({date:S.daily,run:S.ledger.id,tray:S.tray,rng:S.rng})),resume,'continued run retains private identity and sequence');
          }
          const lower=score===481?(aged?482:400):600;
          const again=await end(a,lower,false), after=await inspect(a);
          t.equal(again.run,aEnd.run,'re-finish same private run');
          t.expect(again.finish!==aEnd.finish,'new contribution finish id');
          t.equal(after.best,Math.max(prior,rival,lower),'re-finish best');
          t.equal(after.games,1+Number(!!rival)+(aged?10:0),'one game per actual run');
          t.equal(after.recent,aged?[102,103,104,105,106,107,108,109,110,lower]:rival?[rival,lower]:[lower],'irreversible finish records exact recent order');
          t.equal(after.keys.slice(-1)[0], aEnd.run, 'final committed run owns newest recent slot');
          t.equal([after.control,after.otherDay],[72,22],'other difficulty and date retained');
          if (mode==='daily') {
            t.equal(after.daily.played.filter(d=>d===day).length,1,'date unique');
            t.expect(!!after.awards['three-days'] && (!bEnd || !again.award.length),'single daily unlock');
            await a.evaluate(()=>restart());
            t.equal((await t.state()).daily,'2026-12-13','fresh restart advances date');
          }
          if (!aged) await a.evaluate(()=>loadSave());
          else { await a.reload(); await a.waitForFunction(()=>window.__game); }
          t.equal(await a.evaluate(([mode,diff,day])=>readBestFromObj(SAVE.best,mode,diff,day),[mode,diff,day]),after.best,'best survives reload');
          rows.push({mode,diff,rival,late,prior,score,aged,aEnd,bEnd,before,undone,again,after});
        }
      }
      await t.game('scene','records');
      await t.shot('b01-records');
    } finally { await b.close(); }
    await mkdir(t.shotDir,{recursive:true});
    await writeFile(join(t.shotDir,'b01-records.json'), JSON.stringify(rows));
  },
},{
  name:'Daily day one, three and seven withdraw independently of awards, including storage denial',
  async run(t) {
    for (const denied of [false,true]) for (const count of [1,3,7]) {
      await t.page.evaluate(()=>localStorage.clear());
      await t.reload();
      const results=await t.page.evaluate(([denied,count])=>{
        const raw=Storage.prototype.setItem;
        if (denied) Storage.prototype.setItem=()=>{throw Error('quota');};
        try {
          const day='2026-12-12';
          SAVE.daily.played=Array.from({length:count-1},(_,i)=>addDays(day,i+1-count)); persist();
          newGame({mode:'daily',date:day,seed:321});
          const read=()=>[SAVE.best.daily[day]||0,SAVE.stats.games,SAVE.daily.played.length,Object.keys(SAVE.ach).length];
          S.placed=7; S.undoStack.push(snapshot()); S.score=900; S.over=true; endGame();
          const loss=read(); doUndo();
          const undo=read();
          S.score=600; S.over=true; endGame();
          return [loss,undo,read(),SAVE.stats.recent.daily];
        } finally { Storage.prototype.setItem=raw; }
      },[denied,count]);
      const deferred=[0,0,count-1,0];
      const marks=[1,count,count===7?2:count===3?1:0];
      // W6-P-N01: reversible Daily loss and Post-Loss Undo leave best, games, played, and streak goals deferred;
      // irreversible refinish (undoLeft=0) commits all of them cleanly once (including under storage denial).
      t.equal(results,[deferred,deferred,[600,...marks],[600]],'day '+count+' denied='+denied);
      if (!denied) {
        await t.reload();
        t.equal((await t.game('act','save')).best.daily['2026-12-12'],600,'only the settled score remains');
      }
    }
  },
});
tests.push({
  name:'Phone loss after immediate drag and lift reverses with one touch on Undo',
  viewports:['mobile'],
  async run(t) {
    const p=t.page, session=await p.context().newCDPSession(p);
    const log=[];
    for (const width of [320,390]) {
      await p.setViewportSize({width,height:width===320?568:844});
      await p.waitForFunction(w=>VW===w,width);
      const target=await p.evaluate(()=>{
        SAVE.settings.tipsSeen=false;
        newGame({mode:'classic',seed:321});
        window.__game.setState({board:[...'103050'.repeat(14).slice(0,81)].map(Number),
          score:480,heat:3,groups:12,placed:40,undoLeft:1,
          tray:[{id:'o1'},{id:'o4'},{id:'i2h'}]});
        const s=LAY.slots[0],b=LAY.board;
        return [{x:s.x+s.w/2,y:s.y+s.h/2},{x:b.gx+1.5*b.cell,y:b.gy+1.75*b.cell}];
      });
      const send=(type,pt)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:pt?[pt]:[]});
      await send('touchStart',target[0]); await send('touchMove',target[1]); await send('touchEnd');
      await p.waitForFunction(()=>S.scene==='over' && S.score===481);
      const undo=await p.evaluate(()=>{
        const r=$('b-ovundo').getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
        return {x,y,hit:document.elementFromPoint(x,y)?.closest('button')?.id};
      });
      t.equal(undo.hit,'b-ovundo','live target');
      await p.touchscreen.tap(undo.x,undo.y);
      const restored=await p.evaluate(()=>[S.scene,S.placed,S.score,S.undoLeft,S.board[1]]);
      t.equal(restored,['game',40,480,0,0],'single-tap reversal');
      log.push({width,target,undo,restored});
    }
    await session.detach();
    await mkdir(t.shotDir,{recursive:true});
    await writeFile(join(t.shotDir,'b01-fast-undo.json'),JSON.stringify(log));
  },
});
