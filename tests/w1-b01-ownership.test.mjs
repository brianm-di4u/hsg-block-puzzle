import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const tests = [{
  name: 'Automatic finish and Undo leave a newer saved revision alone',
  async run(t) {
    for (const mode of ['springs','daily','trail']) {
      const trace = await t.page.evaluate(mode => {
        newGame({mode, level:'hale-bathhouse', date:'2026-12-12', seed:321});
        S.placed = 2;
        saveRun();
        const store = readRunStore();
        store[mode].rev = 'rival';
        store[mode].state.score = 305;
        localStorage.setItem(RUN_KEY, JSON.stringify(store));
        const read = () => JSON.stringify(readRunStore()[mode]);
        const before = read();
        S.undoStack.push(snapshot()); S.over = true; endGame();
        const after = read();
        const undo = doUndo().ok;
        saveResume();
        return [undo, before === after, before === read(), RUN_WARNED[mode]];
      },mode);
      t.expect(trace.every(Boolean), mode + ' Undo, finish, save, conflict: ' + trace);
    }
  },
}];

tests.push({
  name:'Same-key resumes and changed levels survive stale loss, Undo, hiding and replay across tabs',
  viewports:['desktop'],
  async run(t) {
    const a=t.page, b=await a.context().newPage();
    const cases = [['daily','2026-12-12'],['daily','2026-12-13'],['springs','springs'],
      ['trail','hale-bathhouse'],['trail','display-spring']];
    const traces=[];
    try {
      await b.goto(a.url());
      await b.waitForFunction(()=>window.__game);
      for (const [mode,key] of cases) {
        const first = mode==='daily'?'2026-12-12':mode==='trail'?'hale-bathhouse':'springs';
        const advance = (page,slot,seed) => page.evaluate(([mode,slot,seed])=>{
          newGame({mode, level:slot, date:slot, resume:true, seed});
          S.placed++; S.score+=seed;
          const ok=saveRun();
          return {ok,entry:readRunStore()[mode]};
        },[mode,slot,seed]);
        await a.evaluate(()=>localStorage.removeItem(RUN_KEY));
        const original=await advance(a,first,321);
        t.expect(original.ok,'original saved');
        // The other renderer must see the starting revision before acting.
        await b.waitForFunction(([m,rev])=>readRunStore()[m]?.rev===rev,[mode,original.entry.rev]);
        const rival=key===first ? await advance(b,key,723) : await b.evaluate(([mode,key])=>{
          newGame({mode,level:key,date:key,resume:true,seed:723});
          S.placed=2; S.score=723;
          pauseGame(); saveAndLeave('title');
          $('cf-other').click();
          return {ok:S.scene==='title',entry:readRunStore()[mode]};
        },[mode,key]);
        t.expect(rival.ok && original.entry.rev!==rival.entry.rev && rival.entry.key===key,'second tab advanced');
        // Simulate a stale live board after storage has delivered the competing write.
        await a.waitForFunction(([m,rev])=>readRunStore()[m]?.rev===rev,[mode,rival.entry.rev]);
        const results=await a.evaluate(mode=>{
          const read=()=>readRunStore()[mode];
          S.undoStack.push(snapshot()); S.over=true; endGame();
          const loss=read(), undo=doUndo().ok;
          window.dispatchEvent(new Event('pagehide'));
          const hidden=read();
          restart();
          S.placed=1; saveResume();
          return {loss,undo,hidden,replayed:read(),warning:RUN_WARNED[mode]};
        },mode);
        for (const stage of ['loss','hidden','replayed']) t.equal(results[stage],rival.entry,stage+' retained rival');
        t.expect(results.undo && results.warning,'Undo stays playable with conflict notice');
        await b.reload();
        await b.waitForFunction(()=>window.__game);
        const loaded=await b.evaluate(([mode,key])=>{
          newGame({mode,level:key,date:key,resume:true});
          const initial=snapshot();
          S.over=true; endGame();
          return {initial,cleared:!readRunStore()[mode]};
        },[mode,key]);
        t.equal(loaded.initial.score,rival.entry.state.score,'resumed exact score');
        t.equal(loaded.initial.board,rival.entry.state.board,'resumed exact board');
        t.expect(loaded.cleared,'owned finish clears its own slot');
        traces.push({mode,key,original,rival,results,loaded});
      }
    } finally { await b.close(); }
    await mkdir(t.shotDir,{recursive:true});
    await writeFile(join(t.shotDir,'b01-ownership.json'),JSON.stringify(traces));
  },
},{
  name:'Pending New is revision bound and either future store locks both for this visit',
  viewports:['desktop'],
  async run(t) {
    const p=t.page;
    for (const mode of ['classic','springs']) {
      await p.evaluate(mode=>{
        newGame({mode,seed:321}); S.placed=4; S.score=19;
        saveResume(); showScene('title'); startMode(mode);
      },mode);
      await p.waitForSelector('#cf-yes');
      const result=await p.evaluate(mode=>{
        const k=mode==='classic'?STORE_KEY:RUN_KEY;
        const sv=JSON.parse(localStorage.getItem(k));
        if (mode==='classic') sv.resumeRevision='changed'; else sv.springs.rev='changed';
        const changed=JSON.stringify(sv);
        localStorage.setItem(k,changed);
        closeConfirm(true);
        return [S.scene,localStorage.getItem(k)===changed];
      },mode);
      t.equal(result,['title',true],'stale '+mode+' confirmation denied');
    }
    for (const main of [true,false]) {
      await p.reload(); await p.waitForFunction(()=>window.__game);
      const result=await p.evaluate(main=>{
        const k=main?STORE_KEY:RUN_KEY;
        newGame({mode:'daily',date:'2026-12-13'});
        const original=localStorage.getItem(k), rawSet=Storage.prototype.setItem, rawRemove=Storage.prototype.removeItem;
        rawSet.call(localStorage,k,JSON.stringify(main?{v:2}:{rv:2}));
        let writes=0;
        Storage.prototype.setItem=function(...a){writes++;return rawSet.apply(this,a);};
        Storage.prototype.removeItem=function(...a){writes++;return rawRemove.apply(this,a);};
        try {
          S.placed=1; saveResume();
          original===null?rawRemove.call(localStorage,k):rawSet.call(localStorage,k,original);
          resumeSaved('classic'); newGame({mode:'springs',seed:321});
          S.placed=2; saveResume(); S.over=true; endGame();
          newGame({mode:'classic',seed:321}); S.placed=2; saveResume();
          window.dispatchEvent(new Event('pagehide'));
          return [writes,NOTICED.newer,savesLocked(),S.scene];
        } finally { Storage.prototype.setItem=rawSet; Storage.prototype.removeItem=rawRemove; }
      },main);
      t.equal(result,[0,true,true,'game'],'future '+(main?'main':'run')+' locks through visit, local play available');
    }
  },
},{
  name:'Different Trail stops never silently replace Hale and failed saves offer Stay',
  async run(t) {
    const p=t.page;
    const original=await p.evaluate(()=>{
      newGame({mode:'classic',seed:123}); S.placed=2; saveResume();
      newGame({mode:'springs',seed:124}); S.placed=3; saveResume();
      newGame({mode:'trail',level:'hale-bathhouse'});
      doPlace(S.tray.findIndex(t=>t?.id==='o1'),0,0);
      return [localStorage.getItem(RUN_KEY),JSON.stringify(SAVE.resume)];
    });
    await t.game('newGame',{mode:'trail',level:'display-spring',resume:true});
    await t.game('act','place',0,8,3);
    t.expect((await t.state()).won,'one-move solve');
    await t.game('newGame',{mode:'trail',level:'buckstaff-bathhouse',resume:true});
    await p.evaluate(()=>{S.placed=2; saveResume(); pauseGame();});
    await p.click('#b-quit');
    t.expect(await p.isVisible('#cf-other'),'replacement requires deliberate choice');
    await t.shot('b01-stay');
    await p.click('#cf-no');
    t.equal((await t.state()).scene,'pause','can stay');
    t.equal(await p.evaluate(()=>[localStorage.getItem(RUN_KEY),JSON.stringify(SAVE.resume)]),original,'all saved modes intact');
    await p.evaluate(()=>{newGame({mode:'trail',level:'hale-bathhouse',resume:true});});
    t.expect((await t.game('act','undo')).ok,'Hale compact history retained');
    await p.evaluate(()=>{
      Storage.prototype.setItem=()=>{throw Error('blocked');};
      newGame({mode:'classic',seed:321}); S.placed=3; pauseGame();
    });
    await p.click('#b-quit'); await p.click('#cf-no');
    t.equal((await t.state()).placed,3,'blocked Save & Menu can stay');
    t.equal((await t.state()).scene,'pause','local board preserved');
  },
});
