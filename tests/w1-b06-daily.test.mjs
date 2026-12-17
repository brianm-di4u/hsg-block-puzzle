import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const title='[data-mode="daily"]', records='#b-rec-daily';
const day=async(p,n)=>p.clock.setFixedTime(await p.evaluate(n=>+new Date(2026,11,n,n===14?23:0,n===14?59:1),n));
async function prepare(t,button) {
  const p=t.page;
  await day(p,14);
  await p.evaluate(()=>{showScene('title'); localStorage.clear();});
  await t.reload();
  const entry=await p.evaluate(()=>{
    setSetting('tipsSeen',true);
    newGame({mode:'daily'});
    doPlace(0,0,0);
    pauseGame(); saveAndLeave('title');
    return readRunStore().daily;
  });
  t.equal([entry.key,entry.state.score],['2026-12-14',4],'saved opening');
  if (button===records) await p.click('#b-records');
  await p.locator(button).scrollIntoViewIfNeeded();
  t.expect(/in progress|continue/i.test(await p.textContent(button)),'real Continue');
  return entry;
}
const foreground=()=>{for (const hidden of [true,false]) {
  Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
  document.dispatchEvent(new Event('visibilitychange'));
}};
const read=()=>({scene:S.scene,day:S.daily,board:S.board,tray:S.tray,rng:S.rng,score:S.score,id:S.ledger.id,
  active:document.activeElement.id,saved:readRunStore().daily});
async function log(t,name,rows) {
  await mkdir(t.shotDir,{recursive:true});
  await writeFile(join(t.shotDir,'b06-'+name+'.json'),JSON.stringify(rows));
}
export const tests=[{
  name:'Held Daily Continue spans local midnight on title and Records, including hide and return',
  async run(t) {
    const p=t.page,rows=[];
    const touch=t.viewport==='mobile', client=touch?await p.context().newCDPSession(p):null;
    try {
      for (const button of [records,title]) {
        const entry=await prepare(t,button);
        await t.shot(button===title?'b06-title-old':'b06-records-old');
        const box=await p.locator(button).boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
        if (touch) await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
        else { await p.mouse.move(x,y); await p.mouse.down(); }
        await day(p,15);
        if (button===records) await p.evaluate(foreground);
        if (touch) await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        else await p.mouse.up();
        const continued=await p.evaluate(read);
        t.equal([continued.scene,continued.day,continued.score,continued.board,continued.tray,continued.rng,continued.id],
          ['game',entry.key,4,entry.state.board,entry.state.tray,entry.state.rng,entry.state.ledger.id],'continued the held offer');
        t.equal(continued.saved,entry,'no write on open');
        t.expect((await t.game('act','place',1,0,1)).ok,'second placement');
        const second=await p.evaluate(read);
        t.equal(second.saved.key,entry.key,'still writing to the original date');
        await t.reload();
        await p.click(title);
        t.equal(await p.evaluate(()=>document.activeElement.id),'cf-no','keep is focused');
        t.expect(/Dec 14/.test(await p.textContent('#cf-body')) && /Dec 15/.test(await p.textContent('#cf-body')),'both dates shown');
        await t.shot(button===title?'b06-date-choice':'b06-date-after-records');
        await p.click('#cf-other');
        const resumed=await p.evaluate(read);
        t.equal([resumed.board,resumed.tray,resumed.rng,resumed.score,resumed.id],[second.board,second.tray,second.rng,second.score,second.id],'same saved board');
        await p.click('#b-undo');
        t.equal(await p.evaluate(()=>[S.daily,S.score,S.undoLeft]),[entry.key,4,0],'old date after Undo');
        await p.click('#b-pause');
        t.expect((await p.textContent('#pause-goal')).includes('Dec 14'),'pause names original date');
        await p.click('#b-resume');
        const finish=await p.evaluate(()=>{
          S.over=true; endGame(); showScene('over');
          return [S.daily,SAVE.best.daily[S.daily],SAVE.daily.played,$('ov-sub').textContent,$('sc-over').textContent.includes('Pure Soak')];
        });
        t.equal(finish.slice(0,3),[entry.key,4,[entry.key]],'best and reward kept on original day');
        t.expect(finish[3].includes('Dec 14')&&!finish[4],'date and aid on result');
        await p.click('#b-again');
        t.equal((await t.state()).daily,'2026-12-15','fresh replay uses today');
        rows.push({entry,continued,second,resumed,finish});
      }
    } finally { if (client) await client.detach(); }
    await log(t,'held',rows);
  }
},{
  name:'A stale keyboard choice cannot replace the second tab’s new Daily',
  async run(t) {
    const a=t.page,b=await a.context().newPage(), rows=[];
    try {
      await b.goto(a.url()); await b.waitForFunction(()=>window.__game);
      for (const button of [title,records]) {
        const old=await prepare(t,button);
        await a.focus(button); await a.keyboard.down('Space');
        await day(a,15); await day(b,15);
        await b.waitForFunction(rev=>readRunStore().daily?.rev===rev,old.rev);
        await b.evaluate(()=>showScene('title'));
        await b.click(title);
        t.expect(await b.isVisible('#cf-yes'),'new date requires explicit choice');
        await b.click('#cf-yes');
        const rival=await b.evaluate(()=>{
          for(let i=0;i<81;i++) if(canPlace(S.board,S.tray[0].id,Math.floor(i/9),i%9)){
            doPlace(0,Math.floor(i/9),i%9);break;
          }
          return readRunStore().daily;
        });
        t.equal(rival.key,'2026-12-15','accepted new challenge');
        await a.waitForFunction(rev=>readRunStore().daily?.rev===rev,rival.rev);
        await a.keyboard.up('Space');
        const blocked=await a.evaluate(()=>[S.scene,document.activeElement.id,$('cf-body').textContent]);
        t.equal(blocked.slice(0,2),[button===title?'title':'records','cf-no'],'stale press stayed safe');
        t.expect(/changed/i.test(blocked[2]),'changed save explained');
        await a.keyboard.press('Enter');
        t.equal(await a.evaluate(()=>readRunStore().daily),rival,'competing position survives cancel');
        await a.evaluate(()=>showScene('title')); await a.click(title);
        t.equal(await a.evaluate(()=>[S.ledger.id,S.board,S.daily]),[rival.state.ledger.id,rival.state.board,rival.key],'rival remains playable');
        rows.push({old,rival,blocked});
      }
    } finally { await b.close(); }
    await log(t,'stale',rows);
  }
},{
  name:'Date change refreshes markers and focused calendar day and rechecks a pending replacement',
  async run(t) {
    const p=t.page;
    await prepare(t,records);
    await p.focus('#rec-cal [data-day="2026-12-14"]');
    await day(p,15); await p.evaluate(foreground);
    t.equal(await p.evaluate(()=>[document.querySelector('#rec-cal .today').dataset.day,document.activeElement.dataset.day]),['2026-12-15','2026-12-14'],'calendar rolled without losing focus');
    await p.click(records);
    t.equal(await p.evaluate(()=>document.activeElement.id),'cf-no','keep focused');
    const rival=await p.evaluate(()=>{
      const runs=readRunStore(); runs.daily.rev='changed';
      localStorage.setItem(RUN_KEY,JSON.stringify(runs));
      return runs.daily;
    });
    await p.click('#cf-yes');
    t.equal(await p.evaluate(()=>[S.scene,readRunStore().daily]),['records',rival],'stale confirmation cannot erase saved run');
  }
}];
