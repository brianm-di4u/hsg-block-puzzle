import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

async function trace(t,name,rows){
  await mkdir(t.shotDir,{recursive:true});
  await writeFile(join(t.shotDir,'b07-'+name+'.json'),JSON.stringify(rows));
}

async function view(p,width,height,big,red,left=false){
  await p.setViewportSize({width,height});
  await p.waitForFunction(([w,h])=>VW===w&&VH===h,[width,height]);
  await p.evaluate(({big,red,left})=>{
    localStorage.clear();loadSave();window.__game.backGuard({android:big});
    $('inset').style.padding=big?'6px 7px 20px 12px':'0';
    setSetting('sound',!red&&!big);setSetting('motion',red?'reduced':'full');
    setSetting('bigText',big);setSetting('traySide',left?'left':'right');
    SAVE.settings.tipsSeen=false;newGame({mode:'classic',seed:321});resize(true);
    window.notices=[];UI.dragHinted=false;
    window.reader?.disconnect();
    window.reader=new MutationObserver(rs=>{for(const r of rs)if(r.addedNodes[0]?.textContent)
      notices.push([performance.now(),r.target.id,r.addedNodes[0].textContent]);});
    reader.observe($('live'),{childList:true});
    if($('award-live'))reader.observe($('award-live'),{childList:true});
  },{big,red,left});
}
function ready(row){
  const board=Array(81).fill(0);
  for(let i=0;i<8;i++)board[row*9+i]=1;
  window.__game.setState({board,score:480,era:2,heat:3,groups:12,placed:40,undoLeft:1,
    tray:[{id:'o1'},{id:'i2h'},{id:'o4'}]});
  const b=LAY.board,s=LAY.slots[0],y=b.gy+(row+.5)*b.cell;
  return [[s.x+s.w/2,s.y+s.h/2],[b.gx+8.5*b.cell,y+dragLift({touch:true,y},PIECES.o1,b.cell)], [b.gx+8.5*b.cell,y]];
}
function sample(label){
  const rect=e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.right,b.bottom]};
  const cross=(a,b)=>a[0]<b[2]&&a[1]<b[3]&&a[2]>b[0]&&a[3]>b[1];
  const box=({x,y,w,h,size})=>[x,y,x+(w??size),y+(h??size)];
  const I=box(LAY.info),B=box(LAY.board),slots=LAY.slots.map(box);
  const tip=rect($('tip')),issues=[];
  let pulse;
  const orig=rr;
  rr=(c,x,y,w,h,r)=>{if(Math.abs(c.lineWidth-2.6)<.001)pulse=[x,y,x+w,y+h];orig(c,x,y,w,h,r)};
  let ink;
  try{ink=window.__game.act('canvasText').texts.map(x=>x.text)}finally{rr=orig}
  const messages=[...document.querySelectorAll('#toast.on,#achtoast.on')].map(el=>{
    const b=rect(el),cs=getComputedStyle(el);
    const lines=[...el.children].filter(x=>x.offsetHeight).map(x=>[x.innerText,rect(x),getComputedStyle(x).lineHeight]);
    if(cross(b,B)||slots.some(s=>cross(b,s))||cross(b,tip)||b[3]-b[1]<44||
      (LAY.land?cross(b,I):b[1]<I[1]-.1||b[3]>I[3]+.1||b[0]<I[0]-.1||b[2]>I[2]+.1)||
      el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1||
      cs.backgroundColor!=='rgb(8, 24, 28)'||cs.borderRadius!=='14px'||
      (!LAY.land&&lines.reduce((n,[,b,l])=>n+Math.round((b[3]-b[1])/parseFloat(l)),0)>2))issues.push('bounds '+el.id);
    return {id:el.id,b,lines,full:el.getAttribute('aria-label'),text:el.innerText};
  });
  if(messages.length>1)issues.push('overlap');
  if(UI.tip?.cur==='heat'&&S.scene==='game'){
    if(messages.length||!pulse||!ink.some(x=>x.includes('88°'))||!ink.includes('×2.0')||
      (!LAY.land&&tip[1]<slots[0][3])||!tip[2]||slots.some(s=>cross(s,tip)))issues.push('lesson');
  }
  return {label,time:performance.now(),scene:S.scene,I,B,slots,tip,pulse,ink,messages,issues,
    focus:document.activeElement.id,tipMs:UI.tip?.pausedRem||UI.tip?.endsAt-performance.now(),
    goalMs:pausedGoal?.rem||goalEndsAt-performance.now(),score:$('h-score').textContent,
    state:[S.score,S.heat,S.placed,S.groups,S.board.join(''),S.tray,UI.ghost],ach:JSON.parse(localStorage.getItem(STORE_KEY)).ach};
}

export const tests=[{
  name:'The first heat reading owns the strip across drag, pause, award and next aim',
  async run(t){
    const p=t.page,mobile=t.viewport==='mobile',rows=[];
    const session=mobile&&await p.context().newCDPSession(p);
    const send=(type,pt)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:pt?[{x:pt[0],y:pt[1],id:2}]:[]});
    const press=sel=>mobile?p.tap(sel):p.click(sel);
    const views=mobile?[[320,568],[390,844],[430,932],[568,320],[568,320,true]]:[[1280,800]];
    for(const [w,h,left] of views)for(const big of [false,true])for(const red of [false,true]){
      await view(p,w,h,big,red,left);
      const tag=[w,left?'L':'R',big?'big':'std',red?'still':'full'].join('-');
      const shots=big===red&&(!left||big);
      const snap=async(label,keep=shots)=>{
        const row=await p.evaluate(sample,label);
        rows.push({tag,...row});
        if(keep){
          await p.evaluate(()=>Promise.all([...document.querySelectorAll('#tip.on,#toast.on,#achtoast.on')]
            .flatMap(el=>el.getAnimations()).map(a=>a.finished.catch(()=>{}))));
          await t.shot('first-'+tag+'-'+label,{wait:false});
        }
        t.expect(!row.issues.length,tag+' '+JSON.stringify(row.issues)+' '+JSON.stringify(row.messages));
        return row;
      };
      const [from,to,mouse]=await p.evaluate(ready,0);
      if(mobile){await send('touchStart',from);await send('touchMove',to);await send('touchEnd')}
      else{await p.mouse.move(...from);await p.mouse.down();await p.mouse.move(...mouse);await p.mouse.up()}
      const release=await snap('release');
      t.equal(release.state.slice(0,4),[1117,4,41,13],'real turn');
      t.expect(release.ach['first-soak']&&release.ach['clear-spring'],'both goals immediately saved');
      await p.waitForFunction(()=>!UI.scoreAnim&&!UI.heatAnim);
      const settled=await snap('settled');
      t.equal(settled.score,'1,117','settled points');
      await p.keyboard.press('2');
      const aimed=await snap('aim',false);
      t.expect(aimed.state[6]?.valid,'next preview');
      await press('#b-pause');const paused=await snap('pause',shots&&big);
      t.expect(paused.scene==='pause'&&paused.tipMs>0,'lesson timer held');
      await press('#b-resume');await p.waitForSelector('#tip.on');
      const resumed=await snap('resume');t.expect(resumed.tipMs>0,'lesson restored');
      await p.keyboard.press('2');
      const preview=await snap('preview',false);
      await press(red?'#tip-skip':'#tip-text');
      const award=await snap('award');
      t.equal(award.state,preview.state,'aim stays put');
      t.expect(/First Soak/.test(award.messages[0]?.text),'first award');
      if(big&&red){
        await press('#b-pause');const held=await snap('held',false);
        await press('#b-resume');const back=await snap('back',false);
        t.expect(held.goalMs>0&&back.goalMs>0&&/First Soak/.test(back.messages[0]?.text),'award restored');
        await p.keyboard.press('2');
      }
      const before=await snap('before',false);
      const names=[];
      for(let i=0;i<5;i++){
        const item=await p.$('#achtoast.on,#toast.on');if(!item)break;
        if(!mobile){await item.focus();await p.keyboard.press('Enter')}else await item.tap();
        const after=await snap('dismiss'+i,shots&&i===0);
        t.equal(after.state,before.state,'dismiss only');t.equal(after.B,before.B,'no board jump');
        const prev=rows.at(-2).messages[0];names.push(prev.text);
      }
      t.expect(names.length===4&&/Clear Spring/.test(names[1])&&/Gilded Spa/.test(names[2]),'3 goals and era once '+names);
      const log=await p.evaluate(()=>notices);
      rows.push({tag,names,log});
      t.equal(log.filter(([,id,s])=>id==='live'&&s.includes('+637')).length,1,'one committed gain');
      t.equal(log.filter(([,id,s])=>id==='award-live'&&s.includes('First Soak')).length,1,'award read once through pause');
      if(big&&red){
        await press('#b-pause');
        await p.evaluate(()=>showScene('cards'));
        t.expect(await p.evaluate(()=>$('cards-era').textContent.includes(ERAS[3].cap)),'exact new postcard in Fact cards');
        await p.evaluate(()=>showScene('title'));
      }
    }
    if(session)await session.detach();
    await trace(t,'strip',rows);
  }
},{
  name:'Era, clue and Back copy fit the strip and keep all nine top cells available',
  viewports:['mobile'],
  async run(t){
    const p=t.page,rows=[];
    for(const [w,h] of [[320,568],[390,844],[430,932]])for(const big of [false,true]){
      await view(p,w,h,big,big);
      await p.evaluate(()=>{
        tipEnd();const e=ERAS[3];
        toast(e.name+' · '+e.years,e.cap+' Postcard added to Fact cards.');
      });
      for(const kind of ['era','back','clue']){
        if(kind==='back')await p.evaluate(()=>toast('Go back again to leave the game.',''));
        if(kind==='clue')await p.evaluate(()=>newGame({mode:'trail',level:[...LEVELS].sort((a,b)=>b.hint.length-a.hint.length)[0].id,seed:321}));
        for(const phase of ['entry','settled']){
          if(phase==='settled')await p.evaluate(()=>Promise.all($('toast').getAnimations().map(a=>a.finished)));
          const row=await p.evaluate(sample,kind+'-'+phase);rows.push(row);
          t.expect(!row.issues.length&&row.messages.length===1,kind+' '+JSON.stringify(row.messages));
          if(phase==='settled'&&w===320)await t.shot('compact-'+kind+'-'+big,{wait:false});
        }
        t.expect(await p.evaluate(()=>{
          const b=LAY.board;
          return Array.from({length:9},(_,c)=>document.elementFromPoint(b.gx+(c+.5)*b.cell,b.gy+.5*b.cell)===cv).every(Boolean);
        }),'every top cell reachable');
        await p.tap('#toast');t.expect(!await p.isVisible('#toast'),'dismiss only');
        if(kind==='clue'){
          await p.tap('#b-clue');t.expect(await p.evaluate(()=>$('toast').textContent===LEVELS.find(l=>l.id===S.level).hint),'full clue');await p.tap('#clue-close');
        }
      }
    }
    await trace(t,'copy',rows);
  }
},{
  name:'Mirrored heat, two taps, urgent notice, dismissal, repeated clear and exit',
  async run(t){
    const p=t.page,rows=[];
    for(const big of [false,true])for(const red of [false,true]){
      await view(p,t.viewport==='mobile'?320:1280,t.viewport==='mobile'?568:800,big,red);
      await p.evaluate(ready,8);
      await p.evaluate(()=>{setSetting('sound',false);doPlace(0,8,8)});
      if(t.viewport==='mobile'){
        const pt=await p.evaluate(()=>{const s=LAY.slots[1];return [s.x+s.w/2,s.y+s.h/2]});
        await p.touchscreen.tap(...pt);await p.touchscreen.tap(...pt);
      }else await p.evaluate(()=>{dragHint(1);dragHint(1)});
      const row=await p.evaluate(sample,'mirror');rows.push(row);
      t.expect(!row.issues.length&&row.state[0]===1117,'mirrored clear and held tap lesson');
      await p.evaluate(()=>toast('Check save','Keep this game.',5000,{above:true}));
      t.expect(await p.isVisible('#toast.above'),'critical still visible');
      await p.evaluate(()=>hideToast(true));
      if(red){
        await p.evaluate(()=>{pauseGame();showScene('title');newGame({mode:'classic',seed:123})});
        t.expect(!await p.isVisible('#toast.on,#achtoast.on')&&await p.evaluate(()=>!!SAVE.ach['first-soak']),'no stale award');
      }else{
        await p.evaluate(()=>tipExpire('heat'));
        for(let i=0;i<5;i++){
          const next=await p.evaluate(sample,'item'+i);rows.push(next);
          t.expect(!next.issues.length&&next.messages.length===1,'five messages');
          if(i===4)t.expect(/Drag/.test(next.messages[0]?.text),'tap lesson retained');
          if(!next.messages.length)break;
          await p.click('#toast.on,#achtoast.on');
        }
        await p.evaluate(ready,8);await p.evaluate(()=>doPlace(0,8,8));
        t.expect(await p.evaluate(()=>UI.tip?.cur!=='heat'&&!goalQueue.length&&!goalBusy),'no repeated heat or award');
      }
    }
    await trace(t,'exit',rows);
  }
},{
  name:'A committed crossing survives rapid preview and retires on Undo, including silent play',
  async run(t){
    const p=t.page,rows=[],issues=[];
    const ax=await p.context().newCDPSession(p);
    await view(p,t.viewport==='mobile'?320:1280,t.viewport==='mobile'?568:800,false,false);
    await p.clock.install({time:new Date('2026-12-11T12:00:00Z')});
    await p.clock.pauseAt(new Date('2026-12-11T12:00:01Z'));
    for(const big of [false,true])for(const at of [25,45,65,'undo','loss','trail']){
      await p.evaluate(({at,big})=>{
        setSetting('bigText',big);setSetting('motion',big?'reduced':'full');setSetting('sound',!big);
        const trail=at==='trail';
        SAVE.settings.tipsSeen=false;newGame({mode:trail?'trail':'classic',level:LEVELS[0].id,seed:123});
        const board=Array(81).fill(0);
        for(let i=1;i<=8;i++)board[i]=board[i*9]=1;
        if(trail){board[8]=8;board[80]=8}
        window.__game.setState({board,score:480,heat:3,era:2,groups:12,placed:40,undoLeft:1,
          tray:[{id:'o1'},{id:'i2h'},{id:'o4'}]});
        window.notices=[];
        doPlace(0,0,0);
      },{at,big});
      await p.clock.runFor(typeof at==='number'?at:25);
      if(at===45){
        await p.evaluate(()=>window.__game.act('canvasText'));
        await t.shot('cross-before-'+big,{wait:false});
      }
      await p.evaluate(at=>{
        if(at==='undo')doUndo();
        else if(at==='loss'){
          window.__game.setState({board:[...'103050'.repeat(14).slice(0,81)].map(Number),
            tray:[{id:'o1'},{id:'o4'},{id:'o9'}]});
          doPlace(0,0,1);
        }else if(at!=='trail'){selectSlot(1);moveCursor(-1,0);moveCursor(-1,0)}
      },at);
      await p.clock.runFor(180);
      const paint=await p.evaluate(()=>window.__game.act('canvasText').texts);
      const tree=await ax.send('Accessibility.getFullAXTree');
      const voice=tree.nodes.filter(n=>n.role.value==='StaticText'&&n.name.value.includes('Placed.')).map(n=>n.name.value);
      if(at===45)await t.shot('cross-aim-'+big,{wait:false});
      await p.clock.runFor(950);
      const row=await p.evaluate(()=>({log:notices,score:S.score,scene:S.scene,placed:S.placed,
        objective:goalText(),ghost:UI.ghost,on:!!document.querySelector('#toast.on,#achtoast.on,#tip.on')}));
      rows.push({at,big,paint,voice,...row});
      const lines=row.log.map(m=>m[2]),msg=lines.join(' ');
      if(at==='undo'){
        if(row.score!==480||/\+838|Placed\./.test(msg)||!msg.includes('Undone'))issues.push([at,msg]);
      }else if(at==='loss'){
        if(row.scene!=='over'||row.on||!msg.includes('No room'))issues.push([at,msg,row.scene]);
      }else if(at==='trail'){
        if(row.placed!==41||/Heat|Score|\+838/.test(msg)||!msg.includes(row.objective)||!msg.includes('Placed.'))issues.push([at,msg]);
      }else{
        const ink=paint.filter(x=>x.text==='+838');
        if(voice.filter(s=>s.includes('+838')).length!==1)issues.push([at,'accessibility tree',voice]);
        if(row.score!==1318||row.placed!==41||!row.ghost||ink.length!==1||
          !paint.some(x=>x.text.includes('162')&&x.size>=(big?14:12))||
          !paint.some(x=>x.text.includes('675')&&x.size>=(big?14:12))||
          lines.filter(x=>x.includes('+838')).length!==1||!(/\+838.*1 placement.*162.*675.*95.*2\.25.*Row/.test(msg)))
          issues.push([at,big,msg,paint.map(x=>x.text)]);
      }
    }
    await ax.detach();await p.clock.resume();await trace(t,'voice',rows);
    t.expect(!issues.length,JSON.stringify(issues.slice(0,4)));
  }
}];
