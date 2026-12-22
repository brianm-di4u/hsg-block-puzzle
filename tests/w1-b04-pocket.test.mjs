import { mkdir,writeFile } from 'node:fs/promises';
import { join } from 'node:path';

async function log(t,key,data) {
  await mkdir(t.shotDir,{recursive:true});
  await writeFile(join(t.shotDir,'pocket-'+key+'.json'),JSON.stringify(data));
}
async function size(p,width,height) {
  await p.setViewportSize({width,height});
  await p.waitForFunction(([w,h])=>VW===w&&VH===h,[width,height]);
}
const touch=(c,type,pt)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:pt?[{x:pt[0],y:pt[1],id:9}]:[]});
const start=async(p,mode='classic')=>p.evaluate(mode=>{
  SAVE.settings.tipsSeen=false;
  newGame({mode,seed:321});resize(true);
},mode);
const phones=[[320,480],[320,568],[339,568],[340,568],[359,640],[360,640],[375,667],[390,844],[412,915],[430,932]];
export const tests=[{
  name:'Pocket HUD and painted reservations fit at every width with safe edges',
  viewports:['mobile'],
  async run(t) {
    const p=t.page, rows=[];
    await size(p,320,480);
    await p.evaluate(()=>{setSetting('motion','reduced');setSetting('sound',false);});
    await start(p,'springs');
    const read=async height=>p.evaluate(height=>{
      const results=[];
      const rect=e=>{const b=e.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]};
      const box=({x,y,w,h,size})=>[x,y,x+(w??size),y+(h??size)];
      const crosses=(a,b)=>a[0]<b[2]-.01&&a[2]>b[0]+.01&&a[1]<b[3]-.01&&a[3]>b[1]+.01;
      for (const android of [true,false]) for (const inset of [true,false]) for (const big of [true,false]) {
        const top=inset?24:0,bottom=inset?20:0,l=inset?17:0,r=inset?5:0;
        $('inset').style.padding=[top,r,bottom,l].map(x=>x+'px').join(' ');
        SAVE.settings.bigText=big;
        document.documentElement.classList.toggle('big',big);
        BG.android=android;document.documentElement.classList.toggle('android',android);
        S.springs=46;S.score=10000001;syncGauges(true);updateHud();
        tipShow('goal');resize(true);
        const issues=[], b=LAY.board, slots=LAY.slots.map(box), strip=box(LAY.info), tip=rect($('tip'));
        const hud=rect($('hud')), safeY=height-bottom,guard=android?32:0, edge=android?24:0;
        const glyphs=[...document.querySelectorAll('#hud .stat:not([hidden]) .lbl,#hud .stat:not([hidden]) .num')].filter(el=>el.getClientRects().length).map(el=>{
          const range=document.createRange();range.selectNodeContents(el);return [el.textContent,...rect(range)];
        });
        const hits=[...document.querySelectorAll('#hud button,#tip button')].filter(el=>el.offsetWidth).map(el=>{
          const a=rect(el),[x,y,X,Y]=a;
          if(X-x<44||Y-y<44||x<Math.max(l,guard)||X>VW-Math.max(r,guard)||y<top||Y>safeY+.01)issues.push('bounds '+el.id);
          for(const u of [x+6,(x+X)/2,X-6]) if(!el.contains(document.elementFromPoint(u,(y+Y)/2)))issues.push('hit '+el.id);
          return a;
        });
        const boxes=[...hits,...glyphs.map(g=>g.slice(1)),...slots,box(b),strip];
        boxes.forEach((a,i)=>{
          if(a[0]<l||a[2]>VW-r+.01||a[1]<top||a[3]>safeY+.01)issues.push('outside '+i);
          if(boxes.slice(i+1).some(d=>crosses(a,d)))issues.push('cross '+i);
        });
        if(hits.length!==5||!glyphs.some(g=>g[0]==='10,000,001')||!glyphs.some(g=>g[0]==='46/47'))issues.push('missing');
        if(tip[3]>safeY+.01||strip[1]<hud[3]||box(b)[0]<edge||box(b)[2]>VW-edge||$('tip-text').scrollHeight>$('tip-text').clientHeight+1)issues.push('inset or lesson');
        const pieces=slots.map(([x,y,X,Y],i)=>{
          if(x<edge||X>VW-edge+.01||Y-y<44||X-x<44||Y>tip[1]+.01)issues.push('well '+i);
          for(const u of [x+1,(x+X)/2,X-1])if(slotAt({x:u,y:(y+Y)/2})!==i||document.elementFromPoint(u,(y+Y)/2)!==cv)issues.push('covered '+i);
          const g=slotPieceGeom(i);
          if(g.x<guard||g.x+g.s*PIECES[S.tray[i].id].wd>VW-guard+.01)issues.push('piece '+i);
          return g;
        });
        results.push({width:VW,height,android,inset,big,hud,hits,glyphs,slots,pieces,strip,tip,b,issues});
      }
      return results;
    },height);
    for(let width=320;width<=430;width++) {
      const height=phones.find(x=>x[0]===width)?.[1]??568;
      await size(p,width,height);rows.push(...await read(height));
    }
    await size(p,320,568);rows.push(...await read(568));
    await log(t,'bounds',rows);
    const bad=rows.filter(r=>r.issues.length);
    t.expect(!bad.length,bad.length+' unsafe reservations '+JSON.stringify(bad.slice(0,1)));
  },
},{
  name:'Fifty-four real four-cell contacts hold through expiry and one pitch survives a spend',
  viewports:['mobile'],
  async run(t) {
    const p=t.page,c=await p.context().newCDPSession(p),trace=[];
    await size(p,320,568);
    await p.evaluate(()=>{setSetting('motion','reduced');setSetting('sound',false);window.__game.backGuard({android:false})});
    for(let r=0;r<9;r++)for(let col=0;col<6;col++){
      await start(p);
      const a=await p.evaluate(()=>({b:LAY.board,s:LAY.slots,unit:S.tray.map((_,i)=>slotPieceGeom(i).s)}));
      const from=[a.s[0].x+a.s[0].w/2,a.s[0].y+a.s[0].h/2];
      const to=[a.b.gx+(col+2)*a.b.cell,a.b.gy+(r+1.75)*a.b.cell];
      await touch(c,'touchStart',from);await touch(c,'touchMove',to);
      const held=await p.evaluate(()=>{
        const before=UI.ghost;
        if(UI.tip?.cur){clearTimeout(UI.tip.timer);tipExpire(UI.tip.cur)}
        return {before,after:UI.ghost,owner:UI.drag?.id,b:LAY.board};
      });
      await touch(c,'touchEnd');
      const result=await p.evaluate(()=>({score:S.score,cells:S.board.flatMap((v,i)=>v?[i]:[]),placed:S.placed}));
      trace.push({r,col,a,to,held,result});
    }
    await start(p);
    const spent=await p.evaluate(()=>{
      const pitches=()=>S.tray.map((t,i)=>t?slotPieceGeom(i).s:null);
      tipEnd(); S.tray=[{id:'i5h'},{id:'o1'},{id:'i2v'}];
      const before=pitches();doPlace(0,0,0);const after=pitches();doUndo();return {before,after,restored:pitches()};
    });
    await log(t,'contacts',{trace,spent});
    const bad=trace.filter(({a,r,col,held,result})=>a.b.size<240||a.b.cell<24||
      a.s.some((s,i)=>Math.abs(s.x+s.w/2-(72+i*88))>.01)||Math.min(...a.unit)<14||held.owner==null||
      [held.before,held.after].some(g=>!g?.valid||g.r!==r||g.c!==col)||held.b.gy!==a.b.gy||
      result.score!==4||result.placed!==1||result.cells.some((x,i)=>x!==r*9+col+i)||result.cells.length!==4);
    t.expect(!bad.length,bad.length+' failed contacts '+JSON.stringify(bad[0]));
    t.equal(spent.before,spent.restored,'Undo restores pitch');
    t.equal(spent.before[1],spent.after[1],'spending widest mask keeps siblings at one deal pitch');
    await c.detach();
  },
},{
  name:'Guarded edge pickup, pressure warnings, Back and live HUD actions',
  viewports:['mobile'],
  async run(t) {
    const p=t.page,c=await p.context().newCDPSession(p),rows=[];
    await p.evaluate(()=>{setSetting('motion','reduced');setSetting('sound',false);window.__game.backGuard({android:true});});
    for(const [w,h] of phones)for(const big of [false,true]){
      await size(p,w,h);
      await p.evaluate(big=>{$('inset').style.padding='24px 5px 20px 17px';setSetting('bigText',big);},big);
      for(const mode of ['classic','springs']) {
        await start(p,mode);
        const data=await p.evaluate(mode=>{
          const score=mode==='classic'?99999:10000001;
          window.__game.setState({score,springs:46,board:Array(81).fill(0),tray:[{id:'i5v'},{id:'i4h'},{id:'o1'}]});
          const state=()=>[S.score,S.placed,S.undoLeft,S.tray,S.rng, S.board];
          return {mode,w:VW,h:VH,big:SAVE.settings.bigText,b:LAY.board,slots:LAY.slots,before:state(),input:[]};
        },mode);
        if(w===320&&h===568)await t.shot('pocket-'+mode+'-'+big);
        for (const i of [0,1,2])for(const k of [-1,1]) {
          const s=data.slots[i],pt=[Math.max(33,Math.min(w-33,s.x+s.w/2+k*(s.w/2-2))),s.y+s.h/2];
          await touch(c,'touchStart',pt);
          const hit=await p.evaluate(()=>[UI.drag?.slot,UI.drag?.id]);
          t.equal(hit[0],i,'pickup at '+pt);
          data.input.push({pt,hit});
          if(w===320&&h===480&&i===0&&k===-1&&mode==='classic'){
            await touch(c,'touchMove',[150,230]);
            const bg=await t.game('backGuard',{arm:true});
            await p.evaluate(()=>history.back());
            await p.waitForFunction(n=>BG.caught>n&&!UI.drag,bg.caught);
            await touch(c,'touchEnd');data.back=await t.game('backGuard');
          } else await touch(c,'touchCancel');
        }
        data.presses=[];
        const press=async id=>{
          const el=p.locator('#'+id),b=await el.boundingBox();
          await touch(c,'touchStart',[b.x+b.width/2,b.y+b.height/2]);
          const held=await el.boundingBox();
          await touch(c,'touchEnd');
          data.presses.push({id,b,held});
          t.expect(held.width>=44&&held.height>=44&&held.x>=32&&held.x+held.width<=w-32&&
            held.y>=24&&held.y+held.height<=h-20,'held '+id+' at '+w);
        };
        await press('tip-skip');
        await press('b-sound');await press('b-sound');
        await press('b-pause');await p.tap('#b-resume');
        data.after=await p.evaluate(()=>[S.score,S.placed,S.undoLeft,S.tray,S.rng,S.board]);
        t.equal(data.before,data.after,'cancellation and pause preserve actual turn');
        if(mode==='classic'){
          await p.evaluate(()=>{setSetting('tapPlace',true);hideToast()});
          const k=big?0:2;
          const points=await p.evaluate(k=>{
            const s=LAY.slots[k],b=LAY.board,shape=PIECES[S.tray[k].id];
            return [[s.x+s.w/2,s.y+s.h/2],[b.gx+(k?8.5:.5)*b.cell,b.gy+(9-shape.h/2)*b.cell]];
          },k);
          await p.touchscreen.tap(...points[0]);await p.touchscreen.tap(...points[1]);
          const preview=await p.evaluate(()=>UI.ghost);
          await p.touchscreen.tap(...points[1]);
          const landed=await p.evaluate(()=>[S.placed,S.board[72],S.board[80]]);
          t.expect(preview?.valid&&landed[0]===1&&landed[k?2:1]>0,'one tap confirmation at the rim');
          await press('b-undo');
          t.equal(await p.evaluate(()=>S.placed),0,'actual reversal');
          await press('b-hint');
          t.expect(await p.evaluate(()=>!!UI.hint),'Hint reachable');
          data.tap={points,preview,landed};
        }
        const edges=await p.evaluate(()=>{
          const board=Array.from({length:81},(_,i)=>i%2?1:0);
          window.__game.setState({board});
          const labels=window.__game.act('canvasText').texts.filter(e=>e.text.includes('no room'));
          return {labels,slots:LAY.slots};
        });
        t.expect(edges.labels.length===2&&edges.labels.every((e,i)=>Math.abs(e.x-edges.slots[i].x-edges.slots[i].w/2)<1&&
          e.width<=edges.slots[i].w-8&&e.size>=12),'two readable pills '+JSON.stringify(edges));
        data.warnings=edges;
        if(w===320&&h===480&&mode==='classic')await t.shot('pocket-warning-'+big);
        rows.push(data);
      }
    }
    await log(t,'edges',rows);await c.detach();
  },
},{
  name:'All masks retain edge intent through Skip, source return and contact',
  viewports:['mobile'],
  async run(t){
    const p=t.page,c=await p.context().newCDPSession(p),traces=[];
    await size(p,320,480);
    await p.evaluate(()=>{
      $('inset').style.padding='24px 5px 20px 17px';window.__game.backGuard({android:true});
      setSetting('sound',false);setSetting('bigText',true);setSetting('motion','reduced');
    });
    const masks=Object.keys(await t.game('pieces'));
    for(const [n,id] of masks.entries()){
      await start(p);
      const init=await p.evaluate(({id,n})=>{
        const k=n%3;
        S.tray[k]={id};const s=LAY.slots[k],b=LAY.board,a=PIECES[id],r=9-a.h,col=n%2?9-a.wd:0;
        const expected=a.cells.map(([dr,dc])=>(r+dr)*9+col+dc).sort((i,j)=>i-j);
        return {k,from:[s.x+s.w/2,s.y+s.h/2],to:[b.gx+(col+a.wd/2)*b.cell,b.gy+9.75*b.cell],
          back:[s.x+s.w/2,s.y+1],expected,b,slots:LAY.slots,r,col};
      },{id,n});
      const snapshot=()=>p.evaluate(()=>({owner:UI.drag?.id,ghost:UI.ghost,placed:S.placed,score:S.score,
        cells:S.board.flatMap((v,i)=>v?[i]:[]),tray:S.tray,remaining:S.undoLeft,b:LAY.board}));
      await touch(c,'touchStart',init.from);await touch(c,'touchMove',init.to);
      const first=await snapshot();
      await touch(c,'touchMove',init.back);await touch(c,'touchEnd');
      const returned=await snapshot();
      t.expect(first.ghost?.valid&&!returned.placed&&!returned.cells.length,'source cancel '+id);
      await touch(c,'touchStart',init.from);await touch(c,'touchMove',init.to);
      const aimed=await snapshot();
      await p.evaluate(()=>$('tip-skip').click());
      const held=await snapshot();
      t.equal(held,aimed,'same footprint '+id);
      await touch(c,'touchEnd');
      const result=await snapshot();
      t.expect(held.ghost?.r===init.r&&held.ghost?.c===init.col&&result.placed===1,'one edge contact '+id);
      if(init.expected.length<9)t.equal(result.cells,init.expected,'mask '+id);
      traces.push({id,init,first,returned,held,result});
    }
    await log(t,'masks',traces);
    await c.detach();
  },
}];
