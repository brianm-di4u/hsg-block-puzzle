import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const day = '2026-12-12';
const inspect = () => {
  const {board,tray,score,placed,rng,round,heat,diff,daily,springs,groups} = S;
  return {position:{board,tray,score,placed,rng,round,heat,diff,daily,springs,groups,id:S.ledger.id},
    aid:[S.undoLeft,S.undosUsed,S.hintsUsed,S.hintRound,S.refilledRound],stack:S.undoStack.length,
    canUndo:canUndo(),canHint:hintAvail()};
};
async function resume(t,mode,change=false) {
  await t.reload();
  if (change) await t.page.evaluate(()=>{ setSetting('undo',0); setSetting('difficulty','relaxed'); });
  await t.page.click(mode==='daily'?'[data-mode="daily"]':'#b-continue');
  t.equal((await t.state()).mode,mode,'resumed '+mode);
}
async function trace(t,file,rows) {
  await mkdir(t.shotDir,{recursive:true});
  await writeFile(join(t.shotDir,'b06-'+file+'.json'),JSON.stringify(rows));
}
function firstLegal() {
  for (let i=0;i<3;i++) for (let n=0;n<81;n++) {
    const r=Math.floor(n/9), c=n%9;
    if (S.tray[i] && canPlace(S.board,S.tray[i].id,r,c)) {
      if (doPlace(i,r,c).ok) return [i,r,c];
    }
  }
  throw Error('No move on live board');
}
async function start(t,mode,undo=1) {
  await t.page.evaluate(()=>{showScene('title'); localStorage.clear();});
  await t.reload();
  await t.page.evaluate(([mode,undo,day])=>{
    setSetting('undo',undo); setSetting('tipsSeen',true); setSetting('difficulty',undo===3?'master':'standard');
    newGame({mode,date:day,seed:321});
  },[mode,undo,day]);
}
const fixed = async p=>p.clock.setFixedTime(await p.evaluate(()=>+new Date(2026,11,12,12)));
export const tests = [{
  name:'Undo move one, save and continue with the spent allowance and original tray',
  async run(t) {
    const p=t.page, rows=[];
    await fixed(p);
    for (const mode of ['daily','springs','classic']) {
      await start(t,mode);
      const before=await p.evaluate(inspect);
      if (mode==='classic') await p.evaluate(firstLegal);
      else {
        t.equal(before.position.tray[0].id,mode==='daily'?'s4v':'z4v','fixture');
        t.expect((await t.game('act','place',0,0,mode==='daily'?3:0)).ok,'first move');
        t.equal((await t.state()).score,4,'four points');
      }
      await resume(t,mode);
      t.expect(await p.evaluate(()=>canUndo()),'eligible first move still reversible after reload');
      await p.click('#b-undo');
      const zero=await p.evaluate(inspect);
      t.equal(zero.position,before.position,'exact initial state');
      t.equal(zero.aid,[0,1,0,-1,1],'spent once');
      await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
      await p.click('#b-pause'); await p.click('#b-quit');
      t.equal((await t.state()).scene,'title','save succeeded');
      await resume(t,mode);
      const after=await p.evaluate(inspect);
      t.equal(after,zero,'no restored move, refund or change to draw state');
      t.expect(!(await t.game('act','undo')).ok,'cannot reverse twice');
      rows.push({mode,before,zero,after});
    }
    await trace(t,'zero',rows);
  }
},{
  name:'The first Hint saves immediately and clean Daily results require no help',
  async run(t) {
    const p=t.page,rows=[];
    await fixed(p);
    for (const mode of ['daily','classic','springs']) {
      await start(t,mode);
      const before=await p.evaluate(inspect);
      await p.click('#b-hint');
      const used=await p.evaluate(inspect);
      t.equal(used.aid,[1,0,1,1,1],'hint spent');
      const stored=await p.evaluate(()=>S.mode==='classic'?JSON.parse(localStorage.getItem(STORE_KEY)).resume:readRunStore()[S.mode]?.state);
      t.equal(stored?.hintsUsed,1,'saved before hide or next move');
      await resume(t,mode);
      const after=await p.evaluate(inspect);
      t.equal(after,used,'first hint survived reload');
      t.expect(!(await t.game('act','hint')).ok,'second hint refused');
      t.equal(await p.evaluate(inspect),used,'refusal costs nothing');
      await p.evaluate(firstLegal);
      await p.keyboard.press('u');
      await p.click('#b-pause'); await p.click('#b-quit');
      await resume(t,mode);
      const both=await p.evaluate(inspect);
      t.equal(both.position,before.position,'both aids preserved the tray');
      t.equal(both.aid,[0,1,1,1,1],'both aids spent');
      rows.push({mode,before,used,after,both});
    }
    for (const aid of ['none','hint','both']) {
      await start(t,'daily');
      if (aid!=='none') { await p.click('#b-hint'); await resume(t,'daily'); }
      if (aid==='both') { await p.evaluate(firstLegal); await p.click('#b-undo'); await resume(t,'daily'); }
      for (let i=0;i<250 && !(await t.state()).over;i++) await p.evaluate(firstLegal);
      await p.waitForFunction(()=>S.scene==='over');
      const result=await p.evaluate(()=>({pure:$('sc-over').innerText.includes('Pure Soak'),score:S.score,placed:S.placed,daily:S.daily}));
      t.equal(result.pure,aid==='none','badge '+aid);
      rows.push({aid,result});
    }
    await trace(t,'hints',rows);
  }
},{
  name:'Replaying a restored refill preserves three predecessor states and never repays aid',
  async run(t) {
    const p=t.page,rows=[];
    await fixed(p);
    for (const mode of ['daily','classic','springs']) {
      await start(t,mode,3);
      const states=[],moves=[],limit=mode==='daily'?1:3;
      for (let i=0;i<3;i++) {
        states.push((await p.evaluate(inspect)).position);
        moves.push(await p.evaluate(firstLegal));
      }
      const refill=await p.evaluate(inspect);
      t.equal(refill.position.round,2,'reached second tray');
      await p.click('#b-pause'); await p.click('#b-quit');
      await resume(t,mode,true);
      t.equal(await p.evaluate(inspect),refill,'entire position including history and original difficulty');
      const reversed=[];
      for (let i=1;i<=limit;i++) {
        await p.keyboard.press('u');
        const state=await p.evaluate(inspect);
        t.equal(state.position,states[3-i],'real predecessor '+i);
        t.equal(state.aid,[limit-i,i,0,-1,2],'charged against original allowance');
        reversed.push(state);
      }
      t.expect(!await p.evaluate(()=>canUndo()),'allowance exhausted');
      for (const m of moves.slice(-limit)) t.expect((await t.game('act','place',...m)).ok,'replay');
      const replay=await p.evaluate(inspect);
      t.equal(replay.position,refill.position,'same second tray and draw stream');
      t.equal(replay.aid,[0,limit,0,-1,2],'no duplicate refill');
      rows.push({mode,states,moves,refill,reversed,replay});
    }
    await trace(t,'stack',rows);
  }
},{
  name:'Legacy and damaged histories never authorize fictitious predecessors',
  async run(t) {
    const p=t.page;
    for (const kind of ['legacy','recursive','wrongMove','badCount','brokenLink']) {
      await start(t,'classic',3);
      for (let i=0;i<3;i++) await p.evaluate(firstLegal);
      const before=await p.evaluate(inspect);
      await p.evaluate(kind=>{
        showScene('title'); // keep pagehide from rewriting the damaged fixture
        const v=JSON.parse(localStorage.getItem(STORE_KEY)), stack=v.resume.undoStack;
        if (kind==='legacy') delete v.resume.undoStack;
        else if (kind==='recursive') stack.at(-1).undoStack=[{}];
        else if (kind==='wrongMove') stack.at(-1).move=[0,99,-1];
        else if (kind==='badCount') stack.at(-1).score+=100;
        else stack[1]=null;
        localStorage.setItem(STORE_KEY,JSON.stringify(v));
      },kind);
      await resume(t,'classic');
      t.equal((await p.evaluate(inspect)).position,before.position,'valid board kept');
      if (kind==='brokenLink') {
        t.equal((await p.evaluate(inspect)).stack,1,'only verified suffix kept');
        await p.keyboard.press('u');
      }
      t.equal(await p.evaluate(()=>[canUndo(),$('b-undo').disabled,$('h-undo').textContent]),[false,true,'0'],'no fake allowance on resume');
      t.expect(/history/i.test(await p.getAttribute('#b-undo','aria-label')),'missing history identified');
      await p.evaluate(firstLegal);
      t.expect(await p.evaluate(()=>canUndo()),'legacy play continues with real history');
    }
  }
}];
