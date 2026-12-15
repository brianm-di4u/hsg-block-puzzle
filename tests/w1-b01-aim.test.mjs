import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const tests = [{
  name: 'Lesson dismissal does not change the active target transform',
  async run(t) {
    await t.page.setViewportSize({width:320,height:568});
    const trace=await t.page.evaluate(() => {
      SAVE.settings.tipsSeen = false;
      newGame({mode:'classic',seed:321}); resize(true);
      selectSlot(0);
      UI.ghost=ghostAt(0,2,2); UI.cur={r:2,c:2};
      const read=()=>JSON.stringify([LAY.board,LAY.slots,UI.ghost]);
      const before=read();
      tipEnd();
      return [before, read()];
    });
    t.equal(trace[1],trace[0],'no resize during preview');
  },
}];

const phones = [[320,568],[320,480],[360,640],[375,667],[390,844],[412,915],[430,932]];
const size = async (p,width,height) => {
  await p.setViewportSize({width,height});
  await p.waitForFunction(([w,h])=>VW===w && VH===h,[width,height]);
};
const touch = (session,type,point) => session.send('Input.dispatchTouchEvent',{type,
  touchPoints:point?[{x:point.x,y:point.y,id:7}]:[]});
async function points(p,slot,r,c) {
  return p.evaluate(([slot,r,c])=>{
    const b=LAY.board, s=LAY.slots[slot], piece=PIECES[S.tray[slot].id];
    const from={x:s.x+s.w/2,y:s.y+s.h/2};
    const target={x:b.gx+(c+piece.wd/2)*b.cell,y:b.gy+(r+piece.h/2)*b.cell};
    const lifted={x:target.x,y:target.y+piece.h*b.cell/2+b.cell*.75};
    return {from,target,lifted};
  },[slot,r,c]);
}
async function sample(p) {
  return p.evaluate(()=>{
    const rect=el=>{const {x,y,width,height}=el.getBoundingClientRect();return {x,y,width,height};};
    return {time:performance.now(),board:LAY.board,slots:LAY.slots,tip:rect($('tip')),
      controls:[...document.querySelectorAll('#hud button,#tip button')].filter(el=>el.offsetWidth).map(rect),
      pitch:slotPieceGeom(0)?.s,ghost:UI.ghost,drag:UI.drag?.id, cells:S.board,tray:S.tray,
      score:S.score,heat:S.heat,placed:S.placed,undo:S.undoLeft,hints:S.hintsUsed,goal:S.goal,rng:S.rng};
  });
}
const state=s=>[s.cells,s.tray,s.score,s.heat,s.placed,s.undo,s.hints,s.goal,s.rng];
const layout=s=>[s.board,s.slots];
tests.push({
  name:'Touch origin stays fixed through goal and verb expiry, Skip, cancellation and landing',
  viewports:['mobile'],
  async run(t) {
    const p=t.page, session=await p.context().newCDPSession(p), traces=[];
    for (const [width,height] of phones) for (const big of [false,true]) {
      await size(p,width,height);
      await p.evaluate(({big,height})=>{
        $('inset').style.paddingBottom=height===480?'20px':'0px';
        if (height===480) $('tip').style.bottom='20px';
        else $('tip').style.removeProperty('bottom');
        window.__game.backGuard({android:big});
        setSetting('bigText',big); setSetting('motion',big?'reduced':'full');
        setSetting('sound',false); setSetting('traySide',big?'left':'right');
        setSetting('tapPlace',true);
      },{big,height});
      const start=async()=>{
        await p.evaluate(()=>{SAVE.settings.tipsSeen=false;newGame({mode:'classic',seed:321});resize(true);});
        await t.waitFrames(2);
      };
      for (const kind of ['drag','bottom','tap','cancel']) {
        await start();
        const r=kind==='bottom'?8:2,c=kind==='bottom'?5:2;
        const pts=await points(p,0,r,c);
        const opening=await sample(p);
        t.expect(opening.controls.every(b=>b.width>=44 && b.height>=44 && b.x>=0 && b.x+b.width<=width+.1) &&
          opening.slots.every(b=>b.w>=44 && b.h>=44 && b.y+b.h<=opening.tip.y+.1), 'safe wells and tip '+width+'x'+height+' '+big);
        if (height===568) t.expect(opening.pitch>=14,'four has 14px cells, got '+opening.pitch);
        if (kind==='tap') {
          await p.touchscreen.tap(pts.from.x,pts.from.y);
          await p.touchscreen.tap(pts.target.x,pts.target.y);
        } else {
          if (kind==='bottom') await p.evaluate(()=>tipShow('verb'));
          await touch(session,'touchStart',pts.from);
          await touch(session,'touchMove',pts.lifted);
        }
        await p.waitForFunction(()=>UI.ghost?.valid,null,{timeout:1600});
        const held=await sample(p);
        t.equal([held.ghost.r,held.ghost.c],[r,c],'legal preview at intended origin');
        if (kind==='drag' && height===568 && !big) {
          await t.shot('b01-hold');
          await p.waitForFunction(()=>!UI.tip?.cur,null,{timeout:22000});
        } else await p.evaluate(skip=>{
          if (skip) $('tip-skip').click();
          else {clearTimeout(UI.tip.timer);tipExpire(UI.tip.cur);}
        },kind==='cancel'||big && kind==='bottom');
        await t.waitFrames(2);
        const expired=await sample(p);
        t.equal(layout(expired),layout(held),'same hit transform after dismissal');
        t.equal(expired.ghost,held.ghost,'same ghost');
        t.equal(state(expired),state(held),'waiting for a deliberate release');
        if (kind==='tap') await p.touchscreen.tap(pts.target.x,pts.target.y);
        else await touch(session,kind==='cancel'?'touchCancel':'touchEnd');
        const contact=await sample(p);
        t.equal(layout(contact),layout(held),'stable contact');
        if (kind==='cancel') t.equal(state(contact),state(opening),'cancel costs nothing');
        else {
          t.equal([contact.score,contact.placed],[4,1],'one four');
          t.equal(contact.cells.flatMap((v,i)=>v?[i]:[]),[0,1,2,3].map(i=>r*9+c+i),'exact four cells');
        }
        if (kind==='drag' && height===568 && !big) {
          const next=await points(p,2,0,0);
          await touch(session,'touchStart',next.from);
          const pickup=await sample(p);
          t.expect(pickup.drag!=null,'next pickup allowed during landing');
          t.equal(layout(pickup),layout(held),'second pickup inherits fixed transform');
          await touch(session,'touchCancel');
          t.equal(state(await sample(p)),state(contact),'second cancel preserves first turn');
          contact.nextPickup={time:pickup.time,drag:pickup.drag,from:next.from,board:pickup.board};
        }
        const frames=await p.evaluate(async()=>{
          const frames=[];
          while (FX.some(f=>['land','return'].includes(f.type)) && frames.length<90) {
            frames.push([performance.now(),LAY.board.gx,LAY.board.gy,LAY.board.cell]);
            await new Promise(requestAnimationFrame);
          }
          return frames;
        });
        t.expect(frames.every(([,x,y,pitch])=>x===held.board.gx && y===held.board.gy && pitch===held.board.cell),'stable through settle');
        await p.waitForFunction(()=>!UI.tipPending);
        const settled=await sample(p);
        traces.push({width,height,big,kind,pts,opening,held,expired,contact,frames,settled});
        if (height===568 && kind==='drag' && !big) await t.shot('b01-landed');
      }
    }
    await session.detach();
    await mkdir(t.shotDir,{recursive:true});
    await writeFile(join(t.shotDir,'b01-aim.json'),JSON.stringify(traces));
  },
},{
  name:'Title to play across phone sizes, rotation, Android Back and deliberate re-aim',
  viewports:['mobile'],
  async run(t) {
    const p=t.page, session=await p.context().newCDPSession(p);
    const traces=[];
    for (const [width,height] of phones) {
      await size(p,width,height);
      for (const mode of ['classic','springs','daily','trail']) {
        await p.evaluate(()=>{
          localStorage.clear(); loadSave(); applySettings(); window.__game.backGuard({android:true});
          showScene('title'); window.__game.seed(321);
        });
        if (mode==='trail') {await p.tap('[data-go=trail]');await p.tap('#levels button:enabled');}
        else await p.tap('[data-mode='+mode+']');
        const start=await sample(p);
        t.equal((await t.state()).mode,mode,'visible title route');
        for (const k of [0,2]) {
          const pts=await points(p,k,0,0);
          await touch(session,'touchStart',pts.from);
          await touch(session,'touchMove',pts.lifted);
          await touch(session,'touchCancel');
          t.equal(state(await sample(p)),state(start),'outer cancel');
        }
        await size(p,568,320);
        const rotated=await sample(p);
        await size(p,width,height);
        t.equal(state(await sample(p)),state(start),'round trip retains turn');
        await p.tap('#b-pause');
        await p.tap('#b-resume');
        t.equal(state(await sample(p)),state(start),'pause and resume');
        traces.push({mode,width,height,start,rotated});
      }
    }
    for (const side of ['left','right']) for (const [wide,short] of [[568,320],[863,256],[915,412]]) {
      await size(p,320,568);
      await p.evaluate(side=>{
        setSetting('traySide',side);setSetting('motion','full');SAVE.settings.tipsSeen=true;
        newGame({mode:'classic',seed:321});
        window.__game.setState({board:[...('12345612'+'0'.repeat(73))].map(Number),score:480,heat:3,groups:12,placed:40,
          tray:[{id:'o1'},{id:'o4'},{id:'i2h'}],undoLeft:1});
      },side);
      const pts=await points(p,0,0,8),start=await sample(p);
      await touch(session,'touchStart',pts.from);await touch(session,'touchMove',pts.lifted);
      await p.waitForFunction(()=>UI.drag?.moved && UI.ghost?.valid);
      await p.evaluate(short=>{$('inset').style.paddingBottom=short===256?'21px':'0px';},short);
      await size(p,wide,short);
      await touch(session,'touchEnd');
      const rotated=await sample(p);
      t.expect(rotated.drag==null && !rotated.ghost && rotated.slots.every(sl=>sl.h>=44 && sl.y+sl.h<=short-(short===256?21:0)),'capture retired and wells fit '+wide);
      t.equal(state(rotated),state(start),'old release costs nothing');
      await p.evaluate(()=>{$('inset').style.paddingBottom='0px';});
      await size(p,320,568);
      await touch(session,'touchStart',pts.from);await touch(session,'touchMove',pts.lifted);await touch(session,'touchEnd');
      const placed=await sample(p);
      t.equal(placed.score,1117,'one fresh +637');
      const pop=()=>p.evaluate(()=>FX.filter(f=>f.type==='popup').map(f=>({time:f.t0,x:f.x,y:f.y,text:f.text})));
      const before=await pop();
      await size(p,wide,short);
      const after=await pop(),board=(await sample(p)).board;
      t.expect(after.length>0 && after.every(f=>before.some(old=>old.time===f.time) && f.x>=board.x && f.x<=board.x+board.size && f.y>=board.y && f.y<=board.y+board.size),'same effect age at safe board coordinates');
      await size(p,320,568);
      await p.tap('#b-pause');await p.tap('#b-quit');
      await t.reload();await p.tap('#b-continue');
      t.equal(state(await sample(p)),state(placed),'committed turn restored');
      traces.push({side,wide,short,start,rotated,placed,before,after});
    }
    await session.detach();
    await mkdir(t.shotDir,{recursive:true});
    await writeFile(join(t.shotDir,'b01-rotation.json'),JSON.stringify(traces));
    const sweep=[];
    await p.evaluate(()=>{setSetting('bigText',true);window.__game.backGuard({android:true});});
    for (let width=320;width<=430;width++) {
      await size(p,width,568);
      const {board,slots,controls}=await sample(p);
      t.expect(board.x>=0 && board.x+board.size<=width+.1 &&
        slots.every(s=>s.w>=44 && s.h>=44 && s.x>=0 && s.x+s.w<=width+.1) &&
        controls.every(c=>c.width>=44 && c.height>=44 && c.x>=0 && c.x+c.width<=width+.1),'portrait bounds '+width);
      sweep.push({width,board,slots,controls});
    }
    await writeFile(join(t.shotDir,'b01-sweep.json'),JSON.stringify(sweep));
  },
},{
  name:'Mouse and keyboard keep target across Skip and real orientation changes cost no turn',
  viewports:['desktop'],
  async run(t) {
    const p=t.page;
    await size(p,320,568);
    for (const keyboard of [false,true]) {
      await p.evaluate(()=>{SAVE.settings.tipsSeen=false;newGame({mode:'classic',seed:321});});
      const start=await sample(p),pts=await points(p,0,2,2);
      if (keyboard) {
        await p.keyboard.press('1');
        await p.keyboard.press('ArrowUp');await p.keyboard.press('ArrowUp');
        t.equal(await p.evaluate(()=>[UI.ghost.r,UI.ghost.c]),[2,2],'keyboard targets intended origin');
      } else {
        await p.mouse.move(pts.from.x,pts.from.y);await p.mouse.down();
        await p.mouse.move(pts.target.x,pts.target.y);
      }
      const aimed=await sample(p);
      await p.evaluate(()=>$('tip-skip').click());
      t.equal(layout(await sample(p)),layout(aimed),'Skip keeps transform');
      if (keyboard) await p.keyboard.press('Enter'); else await p.mouse.up();
      const contact=await sample(p);
      t.equal(contact.score,4,'score');
      t.equal(contact.cells.flatMap((x,i)=>x?[i]:[]),[20,21,22,23],'exact footprint');
      await size(p,568,320);await size(p,320,568);
      t.equal(state(await sample(p)),state(contact),'rotation preserves completed turn');
    }
  },
});
