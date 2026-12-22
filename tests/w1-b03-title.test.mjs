import fs from 'node:fs';
import path from 'node:path';

// Read the composited capture. Only count solid face and solid backing pixels,
// skipping the antialiased transition on each normal.
async function measure(t, name, keep = true) {
  const buf = keep
    ? fs.readFileSync(path.join(t.shotDir, (await t.shot(name, {wait:false})).file.split('/').pop()))
    : await t.page.screenshot();
  const result = await t.page.evaluate(async png => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const scale = img.width / innerWidth, w = img.width;
    const data = ctx.getImageData(0, 0, w, img.height).data;
    const pixel = i => data[4*i]*65536 + data[4*i+1]*256 + data[4*i+2];
    const rgb = v => [v>>16, v>>8&255, v&255];
    const lum = c => c.map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
      .reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i], .05);
    const ratio = (a,b) => Math.max(lum(a)/lum(b),lum(b)/lum(a));
    const el = sel => document.querySelector(sel);
    const rect = sel => el(sel).getBoundingClientRect();
    const logo = rect('.logo'), sub = rect('.logo small');
    // Each quarter includes its clockwise diagonal. At 320px, curved
    // boundaries often have no solid pair along a cardinal axis alone.
    const rays = [-w,1,w,-1].map((step,i)=>({step,diagonal:[1-w,w+1,w-1,-w-1][i],count:0,axial:0}));
    for (let y=Math.floor(logo.y*scale);y<sub.y*scale;y++) {
      for (let x=Math.floor(logo.x*scale);x<logo.right*scale;x++) {
        const i = y*w+x;
        if (pixel(i)!==0xfff3d6) continue;
        for (const ray of rays) for (const step of [ray.step,ray.diagonal]) {
          if (pixel(i+step)===pixel(i)) continue;
          for (let k=1;k<=Math.ceil(2*scale)+1;k++) {
            if (step!==ray.step && k*Math.SQRT2>Math.ceil(2*scale)+1) break;
            const j=i+k*step;
            if (pixel(j)===0xfff3d6) break;
            // Stroke and lower relief share the glyph boundary. Chromium
            // composites the stroke with the shadow (e.g. 9,23,26 at x98 y39).
            // Require a core ink sample, never the far brighter edge blend.
            const back = rgb(pixel(j));
            const ink = back.every((v,c)=>Math.abs(v-[8,24,28][c])<=6);
            if (!ink && !(ray.step===w && [0x8e3622,0x5c2416].includes(pixel(j)))) continue;
            const contrast = ratio(rgb(pixel(i)),back);
            ray.count++;
            if (step===ray.step) ray.axial++;
            if (!ray.pair || contrast<ray.pair[4]) ray.pair=[x,y,j%w,Math.floor(j/w),contrast,back];
            break;
          }
        }
      }
    }
    const css = str => str.match(/[\d.]+/g).map(Number);
    const plaque = getComputedStyle(el('.logo small'));
    const [r,g,b,a] = css(plaque.backgroundColor);
    const subtitle = ratio(css(plaque.color),[r,g,b].map(n=>n*a+255*(1-a)));
    const btn = rect(el('#cta-row').classList.contains('returning')?'#b-continue':'#b-classic');
    const panel = rect('#sc-title .panel');
    return {rays,subtitle,right:logo.right/innerWidth,paintOrder:getComputedStyle(el('.logo')).paintOrder,
      clear:logo.left>=0 && logo.right<=innerWidth && sub.bottom<=panel.y+1 &&
        btn.top>=panel.y && btn.bottom<=Math.min(innerHeight,panel.bottom)+1 && btn.width>0 &&
        btn.left>=0 && btn.right<=innerWidth};
  }, buf.toString('base64'));
  t.log(name, JSON.stringify(result));
  return result;
}

async function marks(page) {
  return page.evaluate(()=>{
    const color = str => str.match(/\d+/g).map(Number);
    const lum = str => color(str).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
      .reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],.05);
    const pair = (fg,bg) => ({fg,bg,ratio:Math.max(lum(fg)/lum(bg),lum(bg)/lum(fg))});
    const row = document.querySelector('.rowstrip .done');
    const pairs = [pair(getComputedStyle(row.querySelector('svg')).color,getComputedStyle(row).backgroundColor)];
    for (const sel of ['.modes .unplayed','.links .unread']) {
      const e=document.querySelector(sel);
      pairs.push(pair(getComputedStyle(e,'::after').backgroundColor,getComputedStyle(e).backgroundColor));
    }
    for (const btn of document.querySelectorAll('#sc-title .links button,#sc-title .modes button,.returning #b-classic')) {
      const bg = getComputedStyle(btn).backgroundColor;
      for (const e of [btn,...btn.querySelectorAll('span,b,svg')]) {
        if (e.getBoundingClientRect().width) pairs.push(pair(getComputedStyle(e).color,bg));
      }
    }
    return {marks:pairs.slice(0,3),text:pairs.slice(3).sort((a,b)=>a.ratio-b.ratio)[0]};
  });
}

export const tests = [{
  name:'Title face, subtitle, brass signals and spire across painted and fallback skies',
  viewports:['desktop'],
  async run(t) {
    const page=t.page;
    await t.seed(9);
    await t.game('act','setting','motion','reduced');
    await page.evaluate(async()=>{
      await document.fonts.ready;
      SAVE.trail.done = ROW_ORDER.slice();
      fillRowStrip();
      UI.seenCards = 0;
    });
    await page.waitForFunction(()=>artReady('title-hero'));
    await page.evaluate(()=>{ window.hero = ART.img['title-hero']; });
    const good = r => r.rays.every(ray=>ray.axial>0 && ray.count>10 && ray.pair[4]>=4.5);
    for (const [width,height] of [[1280,800],[844,390],[320,568],[360,640],[375,667],[390,844],[412,915],[430,932]]) {
      await page.setViewportSize({width,height});
      for (const theme of ['light','dark']) {
        await t.game('act','setting','theme',theme);
        for (const big of [false,true]) {
          const name = [width,theme,big?'large':'normal'].join('-');
          await t.game('act','setting','bigText',big);
          await page.evaluate(returning=>{
            ART.on=true; ART.img['title-hero']=window.hero;
            SAVE.resume=returning?Object.assign(snapshot(),{mode:'classic',score:320,placed:5,over:false,tray:[{id:'o1'},{id:'o4'},null],undoStack:[]}):null;
            fillTitle(); resize(); ensureBg('title');
            if ($('cta-row').classList.contains('returning')!==returning) throw Error('wrong CTA fixture');
          },big);
          const keep = [320,1280,844,430].includes(width);
          const check = async (scene,archive)=>{
            const result=await measure(t,name+'-'+scene,archive);
            t.expect(good(result) && result.paintOrder.startsWith('stroke'),name+' '+scene+' ink on all four sides under face');
            t.expect(result.subtitle>=4.5 && result.clear && (width<844 || result.right<.57),name+' '+scene+' subtitle, CTA and skyline clearance');
          };
          await check('winter',keep);
          if (big) {
            const pairs=await marks(page);
            t.log(name,JSON.stringify(pairs));
            t.expect(pairs.marks.every(p=>p.ratio>=3) && pairs.text.ratio>=4.5,name+' inset and completed controls');
            if (width===1280 || width===320) {
              const inset = page.locator('#b-classic');
              await inset.focus();
              await inset.hover();
              await page.mouse.down();
              const pressed = await marks(page);
              t.log(name+' active',JSON.stringify(pressed));
              t.expect(pressed.text.ratio>=4.5,name+' active New text');
              await page.mouse.move(0,0);
              await page.mouse.up();
            }
          }
          if (width===1280 && big && theme==='light') {
            const old=await page.addStyleTag({content:'.logo{-webkit-text-stroke:0!important}:root{--brass-ink:#C9A23F!important}'});
            const red=await measure(t,'old-light');
            const before=await marks(page);
            t.log('old-light',JSON.stringify(before));
            t.expect(!good(red) && before.marks.every(p=>p.ratio<3),'old sky edges and trim as ink must fail');
            await old.evaluate(e=>e.remove());
          }
          await page.evaluate(()=>{
            ART.on=false; delete ART.img['title-hero']; ensureBg('title');
          });
          await check('fallback',keep && big);
          if (big && [1280,320].includes(width)) {
            // Hold the outgoing artwork during title decode. The normal title
            // never rotates paintings. Only the incoming hero is held here.
            for (const id of await page.evaluate(()=>ERAS.map(e=>e.id))) {
              await page.evaluate(async id=>{
                // Decode before staging the held pair. Asking the title's
                // two-entry LRU to preload a third painting evicts it.
                const name='era-'+id, im=new Image();
                im.src='assets/'+name+'.webp';
                await im.decode();
                ART.on=true;
                ART.img['title-hero']={ok:false,done:true};
                ART.img[name]=Object.assign(im,{ok:true,done:true});
                touchBackdrop(name);
                evictBackdrops('title-hero',name);
                ART.lastEraPainted=name; ensureBg('title');
                if (holdBackdrop()!==ART.lastEraPainted) throw Error('wrong held painting');
              },id);
              await check(id,true);
            }
          }
        }
      }
    }
  }
}];
