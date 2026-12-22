import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function spy() {
  window.mutations = [];
  for (const op of ['setItem','removeItem']) {
    const raw = Storage.prototype[op];
    Storage.prototype[op] = function(key,...rest) {
      if (key.startsWith('hs-thermal-blocks-v1')) window.mutations.push([op,key]);
      return raw.call(this,key,...rest);
    };
  }
}

function play() {
  newGame({mode:'daily',date:'2026-12-12',seed:321});
  let placed = false;
  for (let i=0;i<81 && !placed;i++) if (canPlace(S.board,S.tray[0].id,Math.floor(i/9),i%9))
    placed = doPlace(0,Math.floor(i/9),i%9).ok;
  pauseGame();
  const sound = SAVE.settings.sound;
  setSetting('sound',!sound);
  resumeGame();
  S.over = true;
  endGame();
  const undo = doUndo().ok;
  window.dispatchEvent(new Event('pagehide'));
  return {placed,changed:SAVE.settings.sound!==sound,undo,scene:S.scene};
}

export const tests = [{
  name:'Future positions and second-tab upgrades protect both keys until a fresh visit',
  viewports:['desktop'],
  async run(t) {
    const p=t.page, b=await p.context().newPage(), log=[];
    try {
      await b.goto(p.url());
      await b.waitForFunction(()=>window.__game);
      const [main,runs]=await p.evaluate(()=>{
        for (const mode of ['classic','daily','springs','trail']) {
          newGame({mode,level:'hale-bathhouse',date:'2026-12-12',seed:321});
          for (let i=0;i<81;i++) if (canPlace(S.board,S.tray[0].id,Math.floor(i/9),i%9)) {
            doPlace(0,Math.floor(i/9),i%9);
            break;
          }
          if (!S.placed || S.over || !saveResume()) throw Error('fixture '+mode);
        }
        showScene('title');
        return [JSON.parse(localStorage.getItem(STORE_KEY)),readRunStore()];
      });
      const legacy={v:1,best:{classic:632},settings:{sound:true}};
      const install=async (one,two)=>{
        const bytes=[JSON.stringify(one),JSON.stringify(two)];
        await b.evaluate(([a,b])=>{
          localStorage.setItem(STORE_KEY,a);
          localStorage.setItem(RUN_KEY,b);
        },bytes);
        await p.waitForFunction(([a,b])=>localStorage.getItem(STORE_KEY)===a && localStorage.getItem(RUN_KEY)===b,bytes);
        return bytes;
      };
      await p.addInitScript(spy);
      for (const kind of ['classic','springs','daily','trail','both','lateMain','lateRun']) {
        const late=kind.startsWith('late');
        const a=structuredClone(legacy), d={rv:1};
        if (kind==='classic') a.resume={...main.resume,v:2};
        if (['daily','trail','springs'].includes(kind)) d[kind]={...runs[kind],state:{...runs[kind].state,v:2}};
        if (kind==='both'||kind==='lateMain') a.v=2;
        if (kind==='both'||kind==='lateRun') d.rv=2;
        let bytes=late?await install(legacy,{rv:1}):await install(a,d);
        await t.reload();
        if (late) {
          await p.evaluate(()=>{window.mutations=[];});
          await install(a,d);
          await p.evaluate(kind=>{
            if (kind==='lateMain') clearRun('daily','2026-12-12');
            else persist('clear');
          },kind);
          await install(legacy,{rv:1});
        }
        await p.waitForFunction(()=>$('toast').textContent.includes('This visit is not being saved'));
        const notice=await p.textContent('#toast');
        t.expect(!await p.isVisible('#b-continue'),'unsupported Continue hidden');
        if (kind==='classic') await t.shot('b02-title',{wait:false});
        const result=await p.evaluate(play);
        t.equal(result,{placed:true,changed:true,undo:true,scene:'game'},kind+' local play');
        if (kind==='daily') await t.shot('b02-play',{wait:false});
        const state=await p.evaluate(()=>{
          showScene('title');
          return {bytes:[localStorage.getItem(STORE_KEY),localStorage.getItem(RUN_KEY)],writes:window.mutations,locked:savesLocked()};
        });
        t.equal(state,{bytes,writes:[],locked:true},kind+' protected');
        log.push({kind,writer:'B',reader:'A',notice,result,state});
      }
      await install(legacy,{rv:1});
      await t.reload();
      const supported=await p.evaluate(()=>{
        newGame({mode:'classic',seed:321});
        doPlace(0,0,0); setSetting('sound',false);
        const data=JSON.parse(localStorage.getItem(STORE_KEY));
        return [data.best.classic,data.settings.sound,data.resume.placed];
      });
      t.equal(supported,[632,false,1],'supported legacy save restored');
      await mkdir(t.shotDir,{recursive:true});
      await writeFile(join(t.shotDir,'b02-version.json'),JSON.stringify({log,supported}));
    } finally { await b.close(); }
  }
},{
  name:'Denied storage still permits a placement, sound change and loss Undo',
  initScript:()=>{ for (const op of ['getItem','setItem','removeItem']) Storage.prototype[op]=()=>{throw Error('denied');}; },
  async run(t) {
    t.equal(await t.page.evaluate(play),{placed:true,changed:true,undo:true,scene:'game'},'memory-only');
  }
}];
