import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const tests = [{
  name: 'Trail Clue survives Tab traversal and restores the original winning aim',
  async run(t) {
    const p = t.page;
    await t.game('newGame', { mode: 'trail', level: 'display-spring' });
    await t.game('act', 'hideToast');
    await p.focus('#cv');
    await p.keyboard.press('1');
    for (let i=0; i<9; i++) await p.keyboard.press('ArrowDown');
    const aim = await p.evaluate(() => UI.ghost);
    t.expect(aim.r === 8 && aim.c === 3 && aim.valid, JSON.stringify(aim));
    for (let i=0; i<5 && !(await p.evaluate(() => document.activeElement.id === 'b-clue')); i++) await p.keyboard.press('Tab');
    t.equal(await p.evaluate(() => document.activeElement.id), 'b-clue', 'Clue reachable through occupied slots');
    if (!await p.isVisible('#b-clue')) return;
    await p.keyboard.press('Enter');
    await p.keyboard.press('Escape');
    t.equal(await p.evaluate(() => document.activeElement.id), 'cv', 'returns board focus');
    t.equal(await p.evaluate(() => JSON.stringify(UI.ghost)), JSON.stringify(aim), 'restores slot zero');
    await p.keyboard.press('Enter');
    t.expect((await t.state()).won, 'one confirmation solves Display Spring');
  },
}];

tests.push({
  name: 'Clue touch, H, pad Y and level title read the exact caption and preserve the live preview',
  async run(t) {
    const p = t.page, mobile = t.viewport === 'mobile';
    const sizes = mobile ? [[320,480],[360,640],[375,667],[390,844],[412,823],[430,932],[568,320],[863,256]] : [[1280,800]];
    await t.game('act','setting','bigText',true);
    await t.game('act','setting','motion','reduced');
    await t.game('act','setting','sound',false);
    if (mobile) await p.evaluate(() => document.documentElement.classList.add('android'));
    const levels = await p.evaluate(() => LEVELS.map(({id,hint}) => ({id,hint})));
    const read = () => p.evaluate(() => JSON.stringify([S,UI.sel,UI.ghost,UI.cur,UI.hint,UI.hintRound]));
    const traces = [];
    for (const [width,height] of sizes) {
      await p.setViewportSize({width,height});
      await p.waitForFunction(w => VW === w, width);
      for (const lv of levels) {
        await t.game('newGame',{mode:'trail',level:lv.id,seed:321});
        if (lv.id==='valley-of-vapors' && (width===320 || !mobile)) {
          await p.waitForFunction(() => !$('toast').classList.contains('on'));
        } else await t.game('act','hideToast');
        await p.focus('#cv');
        await p.keyboard.press('1');
        const before = await read();
        const hud = await p.evaluate(() => {
          const rect = el => {
            const {left,right,width,height}=el.getBoundingClientRect();
            return {left,right,width,height};
          };
          const controls = [...document.querySelectorAll('#hud button')].filter(b=>b.offsetWidth).map(rect);
          const goal = $('h-goal').innerText;
          return {controls, goal, summary:boardSummary(), boardTop:LAY.board.y, hint:hintAvail(), help:cv.ariaLabel};
        });
        t.expect(!hud.hint && /written clue/i.test(hud.help) && hud.controls.length===4 &&
          hud.controls.every(b=>b.width>=44 && b.height>=44 && b.left >= (mobile ? 32 : 0) && b.right <= width - (mobile ? 32 : 0)),
          width+' '+lv.id+' four safe buttons '+JSON.stringify(hud.controls));
        const mixed = lv.id === 'valley-of-vapors';
        if (mixed) {
          t.expect(/Tufa 5/i.test(hud.goal) && /Vents 3/i.test(hud.goal) && /6 pieces/.test(hud.summary) &&
            /Worth 3 stars/.test(hud.summary) && /Up next/.test(hud.summary) && /occupied columns by row/.test(hud.summary), hud.summary);
          if (width === 320 || !mobile) await t.shot('b01-mixed');
        }
        const routes = mixed || /buckstaff|quapaw/.test(lv.id) ? ['press','H','pad',...(!mobile?['title']:[])] : ['press'];
        for (const route of routes) {
          if (route==='H') await p.keyboard.press('h');
          else if (route==='pad') await p.evaluate(()=>padButton('Y'));
          else if (route==='title') await p.click('#h-mode');
          else if (mobile) await p.tap('#b-clue');
          else await p.click('#b-clue');
          const result = await p.evaluate(() => ({
            text:$('toast').textContent, bottom:$('clue-sheet').getBoundingClientRect().bottom,
            focus:document.activeElement.id, description:$('clue-sheet').getAttribute('aria-describedby'),
            active:$('clue-sheet').open, solver:!!UI.hint,
          }));
          t.expect(result.active && result.focus==='clue-close' && result.text===lv.hint &&
            !result.solver && result.description==='toast' && result.bottom<=hud.boardTop,
            width+' '+lv.id+' '+route+' '+JSON.stringify(result)+' top '+hud.boardTop);
          if (mixed && route==='press' && [320,568,1280].includes(width)) await t.shot('b01-clue-'+width);
          if (route==='pad') await p.evaluate(()=>padButton('B'));
          else if (mobile && route==='press') await p.tap('#clue-close');
          else await p.keyboard.press('Escape');
          t.equal(await read(), before, route+' no cost or selection change');
          t.equal(await p.evaluate(()=>document.activeElement.id),'cv','return to board');
          traces.push({width,height,level:lv.id,route,result,hud});
        }
      }
    }
    await t.game('newGame',{mode:'classic',seed:321});
    t.expect(!await p.isVisible('#b-clue') && await p.isVisible('#b-hint'),'scored modes retain their Hint');
    await writeFile(join(t.shotDir, 'b01-clue.json'), JSON.stringify(traces));
  },
});
tests.push({
  name:'Deliberate retarget survives Clue and a mixed refill and Undo describe the current supply',
  viewports:['desktop'],
  async run(t) {
    const p=t.page;
    await t.game('newGame',{mode:'trail',level:'display-spring',seed:321});
    for (const key of ['1','Tab','ArrowDown']) await p.keyboard.press(key);
    const selected=await p.evaluate(()=>[UI.sel,UI.ghost]);
    t.equal(selected[0],1,'slot retargeted');
    for (const key of ['Tab','Tab','Tab','Enter','Escape']) await p.keyboard.press(key);
    t.equal(await p.evaluate(()=>[UI.sel,UI.ghost]),selected,'deliberate movement replaces the origin');
    await t.game('newGame',{mode:'trail',level:'valley-of-vapors',seed:321});
    await p.evaluate(()=>{ S.board.fill(0); S.board[0]=7; S.board[80]=8;
      S.tray = [{id:'o1'},null,null]; doPlace(0,4,4); });
    const check = async () => {
      await p.keyboard.press('1');
      await p.keyboard.press('r');
      await p.waitForFunction(()=>$('live').textContent===boardSummary());
      const inspected = await p.evaluate(() => {
        const report = $('live').textContent;
        const coords = S.board.every((code,i)=>!code||report.includes('row '+(1+Math.floor(i/9))+' column '+(1+i%9)));
        const visible = [...S.tray.filter(Boolean).map(t=>t.id),...S.queue];
        return {coords,shapes:visible.every(id=>report.includes(PIECES[id].name)),
          preview:report.includes(ghostDesc(UI.ghost)), length:S.queue.length, report};
      });
      t.expect(inspected.coords && inspected.shapes && inspected.preview, inspected.report);
      return inspected.length;
    };
    t.equal(await check(),0,'refill exposes the last tray only');
    await p.keyboard.press('Escape');
    await p.keyboard.press('u');
    t.equal(await check(),3,'Undo restores queue forecast');
  },
});
