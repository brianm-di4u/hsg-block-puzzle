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
    state:[S.score,S.heat,S.placed,S.groups,S.board.join(''),S.tray,UI.ghost],ach:JSON.parse(localStorage.getItem(STORE_KEY)).ach,
    pendingAch:[hasPendingAch('first-soak'),hasPendingAch('clear-spring')]};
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
      // W6-S1-01: while undoLeft=1, placement goals stage immediately in pendingAch and defer localStorage write until past undo reach.
      t.expect(!release.ach['first-soak']&&!release.ach['clear-spring']&&release.pendingAch[0]&&release.pendingAch[1],'both goals staged cleanly while undoable');
      await p.waitForFunction(()=>!UI.scoreAnim&&!UI.heatAnim);
      const settled=await snap('settled');
      t.equal(settled.score,'1,117','settled points');
      await p.keyboard.press('2');
      const aimed=await snap('aim',false);
      t.expect(aimed.state[6]?.valid,'next preview');
      // Wait for the 35 ms debounced committed-turn speech delivery before Pause retires pending speech.
      await p.waitForFunction(()=>notices.some(([,id,s])=>id==='live'&&s.includes('+637')));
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
        await p.evaluate(()=>doPlace(1,4,4)); // advance past 1-undo horizon so era 3 postcard and goals commit monotonically
        t.expect(await p.evaluate(()=>{const a=JSON.parse(localStorage.getItem(STORE_KEY)).ach;return !!(a['first-soak']&&a['clear-spring']);}),'both goals saved once past undo reach');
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
},{
  name:'Spacious desktop rails show full ordinary toasts and Springs Act III uses accurate surge copy',
  async run(t){
    const p=t.page,mobile=t.viewport==='mobile',rows=[];
    if(!mobile){
      for(const [w,h] of [[1280,800],[1440,900]])for(const big of [false,true])for(const left of [false,true]){
        await view(p,w,h,big,true,left);
        await p.evaluate(()=>{SAVE.settings.tipsSeen=true;tipEnd();});
        // 1. Trail opening clues (Display Spring and Valley of Vapors)
        for(const id of ['display-spring','valley-of-vapors']){
          const expected=await p.evaluate(id=>{
            newGame({mode:'trail',level:id,seed:321});
            const lv=LEVELS.find(l=>l.id===id);
            return {name:lv.name,hint:lv.hint};
          },id);
          const row=await p.evaluate(sample,'desk-trail-'+id);
          rows.push({w,h,big,left,...row});
          const m=row.messages[0];
          t.expect(!row.issues.length&&m&&m.text.includes(expected.name)&&m.text.includes(expected.hint)&&!/Open Clue to read/.test(m.text),
            `desktop ${w}x${h} big=${big} left=${left} trail ${id}: ${JSON.stringify(m)} issues=${JSON.stringify(row.issues)}`);
          if(w===1280&&!big&&!left&&id==='display-spring')await t.shot('b11-desktop-1280-trail-open',{wait:false});
        }
        // 2. Classic Era arrival captions (Frontier Springs & Roaring Spa Town) + Goal toasts (First Soak & Clear Spring)
        await p.evaluate(()=>{
          newGame({mode:'classic',seed:321});hideToast();clearGoalToasts();
        });
        for(const idx of [1,3]){
          const e=await p.evaluate(i=>{
            const era=ERAS[i];
            toast(era.name+' · '+era.years,'Your score moved the town forward; higher scores also bring trickier pieces. '+era.cap+' Postcard added to Fact cards.');
            return {name:era.name,years:era.years,cap:era.cap};
          },idx);
          const row=await p.evaluate(sample,'desk-era-'+idx);
          rows.push({w,h,big,left,...row});
          const m=row.messages[0];
          t.expect(!row.issues.length&&m&&m.text.includes(e.name)&&m.text.includes(e.years)&&m.text.includes(e.cap)&&m.text.includes('Postcard added to Fact cards.'),
            `desktop ${w}x${h} big=${big} left=${left} era ${e.name}: ${JSON.stringify(m)} issues=${JSON.stringify(row.issues)}`);
          if(w===1280&&!big&&!left&&idx===3)await t.shot('b11-desktop-1280-era-toast',{wait:false});
        }
        for(const gid of ['first-soak','clear-spring']){
          const g=await p.evaluate(id=>{
            hideToast();clearGoalToasts();delete SAVE.ach[id];earn(id);
            const row=GOALS.find(x=>x[0]===id);
            return {title:'Goal: '+row[1],desc:row[2]};
          },gid);
          const row=await p.evaluate(sample,'desk-goal-'+gid);
          rows.push({w,h,big,left,...row});
          const m=row.messages[0];
          t.expect(!row.issues.length&&m&&m.text.includes(g.title)&&m.text.includes(g.desc)&&!/Goal reached/.test(m.text),
            `desktop ${w}x${h} big=${big} left=${left} goal ${gid}: ${JSON.stringify(m)} issues=${JSON.stringify(row.issues)}`);
          if(w===1280&&!big&&!left&&gid==='clear-spring')await t.shot('b11-desktop-1280-goal-toast',{wait:false});
        }
        // 3. Daily Soak, Springs start, water cooled, Undo used, Springs Act II & Act III
        const cases=[
          ['daily',()=>newGame({mode:'daily',date:'2026-11-12',seed:321}),'Today’s board on this device, Nov 12. A new one comes at midnight here. One best score per day.'],
          ['springs',()=>newGame({mode:'springs',seed:321}),'Open all 47 vents: complete a vent’s row, column or pool.'],
          ['cool',()=>{newGame({mode:'classic',seed:321});hideToast();toast('The water cooled','A piece that clears nothing cools the water, and cooler water scores less. Clear a group to heat it up.');},'cooler water scores less'],
          ['undo',()=>{newGame({mode:'classic',seed:321});hideToast();toast('Undo used','Undo refills with each new tray.');},'Undo refills with each new tray.'],
          ['act2',()=>{newGame({mode:'springs',seed:321});hideToast();toast('Rising Vapors · Act II','Valley pressure rises (27 left): up to two vents surface each round.');},'Valley pressure rises (27 left): up to two vents surface each round.'],
          ['act3',()=>{newGame({mode:'springs',seed:321});hideToast();toast('Full Surge · Act III','Act III surge (11 left): harder shapes arrive across the valley.');},'Act III surge (11 left): harder shapes arrive across the valley.'],
        ];
        for(const [tag,fn,need] of cases){
          await p.evaluate(()=>{clearGoalToasts();hideToast();});
          await p.evaluate(fn);
          const r=await p.evaluate(sample,'desk-'+tag);
          rows.push({w,h,big,left,...r});
          const m=r.messages[0];
          t.expect(!r.issues.length&&m&&m.text.includes(need),
            `desktop ${w}x${h} big=${big} left=${left} ${tag}: ${JSON.stringify(m)} issues=${JSON.stringify(r.issues)}`);
        }
        if(w===1280&&!big&&!left)await t.shot('b11-desktop-1280-act3-toast',{wait:false});
      }
      // 4. Shrinking a live desktop toast into compact landscape with active #tip refits cleanly using --notice-room
      await view(p,1280,800,true,true,false);
      await p.evaluate(()=>{
        SAVE.settings.tipsSeen=false;newGame({mode:'classic',seed:321});tipShow('verb');
        const e=ERAS[3];
        toast(e.name+' · '+e.years,'Your score moved the town forward; higher scores also bring trickier pieces. '+e.cap+' Postcard added to Fact cards.');
      });
      const wideRow=await p.evaluate(sample,'shrink-wide');
      t.expect(!wideRow.issues.length&&wideRow.messages[0]?.text.includes(await p.evaluate(()=>ERAS[3].cap)),'wide 1280x800 shows full era text alongside tip');
      await p.setViewportSize({width:568,height:320});
      await p.waitForFunction(()=>VW===568&&VH===320);
      const tightRow=await p.evaluate(sample,'shrink-568x320');
      rows.push(wideRow,tightRow);
      t.expect(!tightRow.issues.length&&tightRow.messages.length===1,'shrinking into 568x320 with active tip refits without scroll or overlap: '+JSON.stringify(tightRow.issues)+' '+JSON.stringify(tightRow.messages));
    }else{
      // Mobile: verify Springs Act II & Act III compact fallback copy at 320x568 Android bigText, 390x844, 568x320, and 863x256
      for(const [w,h,big] of [[320,568,false],[320,568,true],[390,844,true],[568,320,true],[863,256,true]]){
        await view(p,w,h,big,true,false);
        await p.evaluate(()=>{
          SAVE.settings.tipsSeen=false;newGame({mode:'springs',seed:321});
          if(LAY.land)tipShow('verb'); else tipEnd();
        });
        await p.evaluate(()=>toast('Rising Vapors · Act II','Valley pressure rises (27 left): up to two vents surface each round.'));
        const act2=await p.evaluate(sample,'act2');
        await p.evaluate(()=>toast('Full Surge · Act III','Act III surge (11 left): harder shapes arrive across the valley.'));
        const act3=await p.evaluate(sample,'act3');
        rows.push({w,h,big,act2,act3});
        const m2=act2.messages[0],m3=act3.messages[0];
        t.expect(!act2.issues.length&&m2&&/two vents/i.test(m2.text)&&m2.full.includes('Valley pressure rises (27 left): up to two vents surface each round.'),
          `mobile ${w}x${h} big=${big} act2: ${JSON.stringify(m2)} issues=${JSON.stringify(act2.issues)}`);
        t.expect(!act3.issues.length&&m3&&/11 left/.test(m3.text)&&/harder shapes/i.test(m3.text)&&!/two vents|faster|Final 10/i.test(m3.text)&&m3.full.includes('Act III surge (11 left): harder shapes arrive across the valley.'),
          `mobile ${w}x${h} big=${big} act3: ${JSON.stringify(m3)} issues=${JSON.stringify(act3.issues)}`);
        if(w===320&&big)await t.shot('b11-mobile-320-act3-big',{wait:false});
        if(w===863&&big)await t.shot('b11-mobile-863x256-act3-big',{wait:false});
      }
    }
    await trace(t,'b11-notices',rows);
  }
}];
