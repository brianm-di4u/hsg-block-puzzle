import { mkdir,writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const views=[[568,320],[640,360],[740,360],[844,390],[863,256],[915,412],[1280,720],[1280,800],[2560,1080]];
const resizePage=async(p,width,height)=>{
  await p.setViewportSize({width,height});
  await p.waitForFunction(([w,h])=>VW===w&&VH===h,[width,height]);
};
export const tests=[{
  name:'Painted gauge, forecast and notices reserve separate mirrored space',
  viewports:['mobile'],
  async run(t) {
    const p=t.page,rows=[],c=await p.context().newCDPSession(p);
    const touch=(type,pt)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:pt?[{x:pt[0],y:pt[1],id:5}]:[]});
    await p.evaluate(()=>{setSetting('sound',false);window.__game.backGuard({android:true});});
    for(const [w,h] of views)for(const left of [true,false])for(const big of [true,false]){
      await resizePage(p,320,568);
      await p.evaluate(({h,left,big})=>{
        $('inset').style.padding='0px 7px '+(h===256?21:0)+'px 15px';
        setSetting('traySide',left?'left':'right');setSetting('bigText',big);
        SAVE.settings.tipsSeen=true;newGame({mode:'springs',seed:321});
      },{h,left,big});
      await resizePage(p,w,h);
      const rotated=await p.evaluate(()=>[LAY.board,LAY.info,LAY.slots,LAY.cap]);
      for(const mode of ['springs','classic','trail']){
        const row=await p.evaluate(async mode=>{
          const level=LEVELS.find(l=>l.pieces?.length>3)||LEVELS[0];
          SAVE.settings.tipsSeen=true;newGame({mode,level:level.id,seed:321});
          if(mode!=='trail'){
            const board=Array(81).fill(0);
            if(mode==='springs')board.splice(9,9,0,8,1,2,0,3,4,5,0);
            window.__game.setState({score:99999,springs:46,heat:12,boilHold:1,
              board,tray:[{id:'o1'},{id:'o1'},{id:'o1'}]});
            SAVE.settings.tipsSeen=false;tipStart();tipShow('heat');
            if(mode==='classic')toast('Boiling','The next placement holds the heat.',5000);
          }else if(!S.queue.length)S.queue=['i4h','o1','i2v'];
          const layout=[LAY.board,LAY.info,LAY.slots,LAY.cap],issues=new Set(),frames=[];
          const box=({x,y,w,h,size})=>[x,y,x+(w??size),y+(h??size)];
          const rect=id=>{const b=$(id).getBoundingClientRect();return b.width?[b.left,b.top,b.right,b.bottom]:null};
          const cross=(a,b)=>a[0]<b[2]-.01&&a[2]>b[0]+.01&&a[1]<b[3]-.01&&a[3]>b[1]+.01;
          const collect=async()=>{
            const ink=[],old=capsule,round=rr;let pulse=null;
            capsule=(x,y,w,h,a)=>{ink.push([x,y,x+w,y+h]);old(x,y,w,h,a)};
            rr=(ctx,x,y,w,h,r)=>{if(Math.abs(ctx.lineWidth-2.6)<.001&&UI.tip?.cur==='heat')pulse=[x,y,x+w,y+h];round(ctx,x,y,w,h,r)};
            let text;
            try{text=window.__game.act('canvasText').texts;}finally{capsule=old;rr=round;}
            const fixed=[box(LAY.board),...LAY.slots.map(box),box(LAY.info),...ink];
            if(mode!=='trail'){
              // A side caption ends level with the tier. Identify it by its own
              // vertical extent, then require both other capsules inside the pulse.
              const caption=ink.filter(a=>a[1]===LAY.cap.y&&a[3]===LAY.cap.y+LAY.cap.h);
              const relevant=ink.filter(a=>!caption.includes(a));
              const bounds=UI.tip?.cur==='heat'?pulse:box(LAY.info);
              if(caption.length!==1||!bounds||relevant.length!==2||relevant.some(a=>bounds[0]>a[0]||bounds[1]>a[1]||bounds[2]<a[2]||bounds[3]<a[3]))issues.add('pulse');
              if(pulse)fixed.push(pulse);
              if(!text.some(x=>x.text==='Boil-Hold')||!text.some(x=>x.text==='143°'))issues.add('gauge');
            }
            if(mode==='springs'&&!text.some(e=>e.text.includes('1 left')))issues.add('remaining');
            if(mode==='trail'&&!text.some(e=>e.text==='UP NEXT'))issues.add('forecast');
            if(fixed.some(a=>a[0]<32-.01||a[2]>VW-32+.01||a[1]<$('hud').getBoundingClientRect().bottom-.01||a[3]>VH-INS.b+.01))issues.add('unsafe paint');
            for(const a of fixed.slice(4))if(fixed.slice(0,4).some(b=>cross(a,b)))issues.add('gauge or caption crosses play');
            if(LAY.slots.some(s=>s.w<44||s.h<44))issues.add('well');
            const sample=()=>{
              const nodes=['tip','toast','achtoast'].map(rect).filter(Boolean);
              const live=nodes.map(a=>a.map(v=>+v.toFixed(1)));
              for(const [i,a] of nodes.entries()){
                if(a[0]<32-.01||a[2]>VW-32+.01||a[1]<$('hud').getBoundingClientRect().bottom-.01||a[3]>VH-INS.b+.01)issues.add('unsafe rail');
                if(fixed.some(b=>cross(a,b))||nodes.slice(i+1).some(b=>cross(a,b)))issues.add('overlap');
              }
              frames.push(live);
            };
            sample();
            while(['tip','toast','achtoast'].some(id=>$(id).getAnimations().some(a=>a.playState==='running'))){
              await new Promise(requestAnimationFrame);sample();
            }
            return {ink,pulse,text,tip:rect('tip'),notice:rect('toast')||rect('achtoast')};
          };
          const lesson=await collect();
          if(mode!=='trail'){
            if(lesson.notice||!lesson.pulse)issues.add('heat covered');
            tipShow('verb');
          }
          const first=await collect();
          if(!first.notice)issues.add('missing opening');
          delete SAVE.ach['first-soak'];earn('first-soak');
          const award=await collect();
          if(!award.notice)issues.add('missing award');
          return {mode,layout,lesson,first,award,frames,issues:[...issues]};
        },mode);
        if(mode==='springs')t.equal(rotated,row.layout,'direct entry equals first rotation '+w);
        if([568,863,1280].includes(w)&&big&&h!==720&&mode!=='classic')
          await t.shot('wing-'+mode+'-'+w+'-'+(left?'left':'right'),{wait:false});
        if(mode==='springs'){
          row.drags=[];
          for(const k of [0,1,2]){
            const {from,to}=await p.evaluate(k=>{
              const b=LAY.board,s=LAY.slots[k],y=b.gy+1.5*b.cell;
              return {from:[s.x+s.w/2,s.y+s.h/2],to:[b.gx+(.5+k*4)*b.cell,y+dragLift({touch:true,y},PIECES.o1,b.cell)]};
            },k);
            await touch('touchStart',from);await touch('touchMove',to);
            const ghost=await p.evaluate(()=>UI.ghost);await touch('touchEnd');
            const placed=await p.evaluate(()=>S.placed);
            if(!ghost?.valid||ghost.c!==k*4||ghost.r!==1||placed!==k+1)row.issues.push('drag '+k);
            row.drags.push({from,to,ghost,placed});
          }
          row.result=await p.evaluate(()=>[S.springs,S.won,S.over]);
          t.equal(row.result,[47,true,true],'last vent opens with a third deliberate edge release');
        }
        rows.push({w,h,left,big,...row});
      }
      const read=()=>p.evaluate(()=>[S.mode,S.score,S.placed,S.rng,S.board,S.queue,S.tray,S.undoLeft]);
      const state=await read();
      await resizePage(p,320,568);t.equal(await read(),state,'forecast on return');
    }
    await c.detach();await mkdir(t.shotDir,{recursive:true});
    await writeFile(join(t.shotDir,'wing.json'),JSON.stringify(rows));
    const bad=rows.filter(r=>r.issues.length);
    t.expect(!bad.length,bad.length+' failed views '+JSON.stringify(bad.slice(0,8).map(({w,h,left,big,mode,issues})=>[w,h,left,big,mode,issues])));
  },
}];
