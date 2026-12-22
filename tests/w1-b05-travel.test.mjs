// The picker, street and win card must address the same saved puzzle.
// A browser context owns its storage. Only intentional rival tabs share it.
const display = '#levels button:nth-of-type(1)';
const hale = '#levels button:nth-of-type(2)';
const facade = '#row-strip button:nth-of-type(2)';
const picker = '[data-go=trail]';
const focus = p => p.evaluate(() => document.activeElement.id);
const slot = p => p.evaluate(() => readRunStore()?.trail);
const both = p => p.evaluate(() => [localStorage.getItem(STORE_KEY), localStorage.getItem(RUN_KEY)]);
const position = p => p.evaluate(() => ({
  level:S.level, board:S.board, tray:S.tray, queue:S.queue, placed:S.placed, groups:S.groups,
  undos:S.undosUsed, stars:$('h-undo').textContent, stack:S.undoStack.map(compactTrailSnap),
}));
async function prepare(t, extra = false) {
  await t.page.evaluate(extra => {
    // Unlock the routes and retain a separate scored position for comparison.
    newGame({mode:'classic', seed:73});
    S.placed=1;
    saveResume();
    SAVE.trail.done = LEVELS.slice(0,extra ? 3 : 1).map(l => l.id);
    SAVE.trail.stars = Object.fromEntries(SAVE.trail.done.map(k => [k,3]));
    persist();
    showScene('trail');
  },extra);
  await t.page.click(hale);
}
async function choose(t, selector, method) {
  const p=t.page;
  if (method==='touch') await p.tap(selector);
  else if (method==='key') { await p.focus(selector); await p.keyboard.press('Enter'); }
  else await p.click(selector);
  t.log(method,selector,await p.evaluate(()=>[S.scene,S.level,S.placed]));
}
async function place(t, method, k, r, c, h=1, w=1) {
  const p=t.page;
  if (method==='key') {
    await p.keyboard.press(String(k+1));
    const {ghost:g}=await t.state();
    for (let i=0;i<Math.abs(g.r-r);i++) await p.keyboard.press(g.r>r?'ArrowUp':'ArrowDown');
    for (let i=0;i<Math.abs(g.c-c);i++) await p.keyboard.press(g.c>c?'ArrowLeft':'ArrowRight');
    const {ghost}=await t.state();
    t.equal([ghost.r,ghost.c,ghost.valid],[r,c,true],'keyboard forecast');
    await p.keyboard.press('Enter');
  } else {
    const {slots,board:b}=await t.game('layout'), s=slots[k];
    const point=(x,y)=>method==='touch'?p.touchscreen.tap(x,y):p.mouse.click(x,y);
    await point(s.x+s.w/2,s.y+s.h/2);
    const target=()=>point(b.gx+(c+w/2)*b.cell,b.gy+(r+h/2)*b.cell);
    await target();
    if (method==='touch') {
      const {ghost}=await t.state();
      t.equal([ghost?.r,ghost?.c,ghost?.valid],[r,c,true],'touch forecast');
      await target();
    }
  }
  t.log(method,'place',k,r,c,JSON.stringify(await position(p)));
}
async function viaDisplay(t, method, saved) {
  const p=t.page;
  await choose(t,display,method);
  await place(t,method,0,8,3,1,3);
  t.expect((await t.state()).won,'Display Spring solved with i3h');
  await p.waitForSelector('#sc-win.on');
  const before=await both(p);
  t.equal(await slot(p),saved,'one-turn solve retains other revision');
  await choose(t,'#b-next',method);
  t.equal(await both(p),before,'Next leaves both stores intact');
  t.log('before Next',before.join(' '),'after Next',JSON.stringify(await position(p)));
}
export const tests=[{
  name:'Next resumes the single at Hale and reverses it once by touch or keyboard',
  async run(t) {
    const p=t.page, method=t.viewport==='mobile'?'touch':'key';
    await prepare(t);
    await t.game('act','setting','tapPlace',true);
    const fresh=await position(p);
    await place(t,method,0,0,0);
    const active=await position(p);
    t.expect(active.placed===1 && active.board[0] && active.stack.length===1,'o1 saved in first cell');
    await choose(t,'#b-pause',method);
    await choose(t,'#b-pause-trail',method);
    const saved=await slot(p);
    t.equal(await p.textContent('#b-trail-resume'),'Resume Hale Bathhouse','named saved stop');
    await t.shot('hale-selector');
    await viaDisplay(t,method,saved);
    t.equal(await position(p),active,'restored original placement and history');
    t.expect(!await p.isVisible('#toast.on.above'),'unrelated solve leaves the resumed HUD clear');
    await t.shot('hale-next');
    if (method==='touch') await p.tap('#b-undo'); else await p.keyboard.press('u');
    const undone=await position(p);
    t.log('after Undo',JSON.stringify(undone),...(await both(p)));
    t.equal(undone,{...fresh,undos:1,stars:'2★'},'one reversal with its star cost');
    t.expect(await p.isDisabled('#b-undo'),'no second reversal');
    const [main,runs]=(await both(p)).map(x=>JSON.parse(x));
    t.expect(main.resume?.mode==='classic' && main.trail.done.includes('display-spring') &&
      main.trail.stars['display-spring']===3,'Classic and earned Display credit retained');
    t.equal(runs?.trail?.state?.undosUsed,1,'star cost survives at zero moves');
    await t.shot('hale-undo');
    await p.click('#b-pause');
    await p.click('#b-restart');
    t.equal(await focus(p),'cf-no','restart protects spent reversal even at zero placements');
    if (await p.isVisible('#cf-no')) {
      await t.shot('hale-restart');
      await p.keyboard.press('Escape');
      t.equal(await focus(p),'b-restart','cancel returns to restart');
      await p.click('#b-restart'); await p.click('#cf-yes');
      t.equal(await slot(p),null,'confirmed restart clears only this attempt');
    }
  },
},{
  name:'A spent second slot, compact stack and reversal cost survive Next, reload and every Hale route',
  viewports:['desktop'],
  async run(t) {
    const p=t.page;
    await prepare(t);
    for (const cost of [0,1]) {
      if (cost) {
        await p.click('#b-pause'); await p.click('#b-restart'); await p.click('#cf-yes');
        await place(t,'mouse',0,0,0);
        await p.click('#b-undo');
      }
      await place(t,'mouse',1,7,2,2);
      const active=await position(p);
      t.expect(active.placed===1 && active.tray[1]===null && active.board[65] && active.board[74] &&
        active.stack.length===1 && active.undos===cost && active.stars===(cost?'2★':'3★'),'vertical two in rows 8 and 9');
      await p.click('#b-pause'); await p.click('#b-pause-trail');
      const saved=await slot(p);
      await viaDisplay(t,'mouse',saved);
      t.equal(await position(p),active,'matching saved slot after Next');
      if ((await t.state()).placed!==1) return;
      for (const route of [hale,facade,'#b-trail-resume']) {
        await t.reload();
        const entry=await slot(p);
        t.log('reloaded',route,JSON.stringify(entry));
        // pagehide may save again while the game owns this revision.
        t.equal([entry.key,entry.state],[saved.key,saved.state],'key and exact counters survive reload');
        t.equal(entry.state.undoStack,active.stack,'compact history persisted');
        await p.click(picker);
        await choose(t,route,'mouse');
        t.equal(await position(p),active,route+' restores legal cells, supply, history and star cost');
        t.equal(await slot(p),entry,'opening does not rewrite revision');
      }
    }
  },
},{
  name:'Trail preview, cancel, stale consent and deliberate replacement from list and street',
  viewports:['desktop'],
  async run(t) {
    const a=t.page;
    for (const route of [display,'#row-strip button:nth-of-type(3)']) {
      await a.evaluate(()=>localStorage.removeItem(RUN_KEY));
      await prepare(t,true);
      await t.game('act','place',0,0,0);
      await a.click('#b-pause'); await a.click('#b-pause-trail');
      const saved=await slot(a);
      await a.click(route);
      t.equal(await slot(a),saved,'preview leaves Hale intact');
      t.expect((await t.game('act','place',0,0,3)).ok,'legal nonterminal move');
      t.equal(await slot(a),saved,'a different first move cannot displace Hale');
      await a.click('#b-pause'); await a.click('#b-pause-trail');
      t.equal(await focus(a),'cf-no','keep is focused');
      t.expect(/Hale Bathhouse/.test(await a.textContent('#cf-body')),'identify the saved stop');
      await a.click('#cf-no');
      t.equal(await focus(a),'b-pause-trail','cancel restores caller');
      t.equal(await slot(a),saved,'cancel preserves Hale');
      await a.click('#b-pause-trail');
      const b=await a.context().newPage();
      let newer;
      try {
        await b.goto(a.url());
        await b.waitForFunction(()=>window.__game);
        await b.click(picker); await b.click(hale);
        newer=await b.evaluate(()=>{doPlace(1,7,2); pauseGame(); return readRunStore().trail;});
        t.expect(newer.rev!==saved.rev && newer.state.placed===2,'other tab advanced Hale');
        await a.waitForFunction(rev=>readRunStore()?.trail?.rev===rev,newer.rev);
        await a.click('#cf-other');
        t.log(route,'stale action',JSON.stringify([saved,newer]),await focus(a));
        t.equal(await slot(a),newer,'refused stale replacement');
        t.equal(await a.evaluate(()=>RUN_ACK.trail),null,'no adoption');
        t.expect(await a.isVisible('#sc-confirm.on') && /Resume Hale/.test(await a.textContent('#cf-yes')),
          'changed slot offers its own resume');
        if (await a.isVisible('#sc-confirm.on')) await a.keyboard.press('Escape');
        t.equal(await focus(a),'b-pause-trail','back to caller');
      } finally { await b.close(); }
      await a.click('#b-pause-trail'); await a.click('#cf-yes');
      await t.reload();
      t.equal(await slot(a),newer,'changed revision and stack after reload');
      await a.click(picker); await a.click(route);
      await t.game('act','place',0,0,3);
      const replacing=await position(a);
      await a.click('#b-pause'); await a.click('#b-pause-trail'); await a.click('#cf-other');
      await t.reload();
      const current=await slot(a);
      t.equal([current.key,current.state.board,current.state.undoStack],
        [replacing.level,replacing.board,replacing.stack],'fresh explicit choice replaces Hale');
    }
  },
},{
  name:'A newer main or run store arriving during Trail consent locks both through the visit',
  viewports:['desktop'],
  async run(t) {
    const a=t.page;
    for (const main of [true,false]) {
      await a.evaluate(()=>localStorage.clear()); await t.reload();
      await prepare(t);
      await t.game('act','place',0,0,0);
      await a.click('#b-pause'); await a.click('#b-pause-trail'); await a.click(display);
      await t.game('act','place',2,0,0);
      await a.click('#b-pause'); await a.click('#b-quit');
      const b=await a.context().newPage();
      try {
        await b.goto(a.url()); await b.waitForFunction(()=>window.__game);
        const original=await both(b);
        await b.evaluate(main=>localStorage.setItem(main?STORE_KEY:RUN_KEY,JSON.stringify(main?{v:2}:{rv:2})),main);
        const future=await both(b);
        await a.waitForFunction(([main,bytes])=>localStorage.getItem(main?STORE_KEY:RUN_KEY)===bytes,[main,future[main?0:1]]);
        await a.click('#cf-other');
        t.equal(await both(a),future,'future bytes untouched');
        t.equal(await a.evaluate(()=>[savesLocked(),NOTICED.newer,S.scene]),[true,true,'pause'],'visit locked, notice pending');
        await a.waitForFunction(()=>/This visit is not being saved/.test($('toast').textContent));
        await b.evaluate(([main,bytes])=>localStorage.setItem(main?STORE_KEY:RUN_KEY,bytes),[main,original[main?0:1]]);
        await a.waitForFunction(([main,bytes])=>localStorage.getItem(main?STORE_KEY:RUN_KEY)===bytes,[main,original[main?0:1]]);
        await a.click('#b-resume');
        await t.game('act','place',0,8,3);
        t.expect((await t.state()).won,'local finish still possible');
        t.equal(await both(a),original,'neither store changes after downgrade and finish');
        t.log(main?'main':'run',JSON.stringify(future),await focus(a),JSON.stringify(await both(a)));
      } finally { await b.close(); }
    }
  },
},{
  name:'Replay and Restart bind the saved Hale revision before any clear',
  viewports:['desktop'],
  async run(t) {
    const p=t.page;
    await prepare(t);
    await t.game('act','place',0,0,0);
    const saved=await slot(p);
    // A second attempt has just won while another tab owns the saved board.
    await p.evaluate(()=>{
      S.over=S.won=true;
      UI.trailWin={stars:2,prev:2,undos:1,first:false};
      showWinTrail();
    });
    await p.click('#b-replay3');
    t.equal(await focus(p),'cf-no','replay cannot silently take a competing slot');
    if (!await p.isVisible('#cf-no')) return;
    await p.click('#cf-other');
    t.equal((await position(p)).board,saved.state.board,'resumed instead of replaying');
    await p.click('#b-pause'); await p.click('#b-restart');
    const newer=await p.evaluate(()=>{
      const store=readRunStore();
      store.trail.rev='next-revision';
      localStorage.setItem(RUN_KEY,JSON.stringify(store));
      return store.trail;
    });
    await p.click('#cf-yes');
    t.equal(await slot(p),newer,'no stale restart clear');
    t.equal(await focus(p),'cf-no','safe return after a rival write');
    await p.keyboard.press('Escape');
    t.equal(await focus(p),'b-restart','restore original restart button');
    await p.click('#b-restart');
    await p.click('#cf-yes');
    t.equal(await slot(p),null,'fresh explicit restart');
  },
}];
