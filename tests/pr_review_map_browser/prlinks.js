'use strict';
module.exports = {
  name: 'prlinks', weight: 1, needs: ['chrome'],
  async run(t) {
    const B = t.B;
    await B.open(t.url(t.fixtures, 'guided', 'pr-links.html'));
    const frame = "document.querySelector('#journey-frame')?.contentDocument";
    for (let i = 0; i < 80; i++) {
      if (await B.ev(`!!${frame}?.querySelector('#content h1')`)) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    t.check('overview links the source PR separately from local navigation', await B.ev(`
      (()=>{const d=${frame}, a=d?.querySelector('#content a.pr-reference');
      return !!a && a.href==='https://github.com/acme/widget/pull/101' &&
        a.target==='_blank' && a.rel.includes('noopener') &&
        !!d.querySelector('#side a[href="#pr/A"]') && !d.querySelector('a a');})()
    `));
    await B.ev("location.hash='#classic'");
    for (let i = 0; i < 40; i++) {
      if (await B.ev("!document.querySelector('#classic-report')?.hidden")) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    t.check('classic report exposes the original PR link', await B.ev(`
      !!document.querySelector('#g-tabs a.pr-source[href="https://github.com/acme/widget/pull/101"]')
    `));
    t.check('merge order links the PR number and retains report navigation', await B.ev(`
      (()=>{const row=document.querySelector('#stack .merge-order li');
      return !!row?.querySelector('a.pr-source[href="https://github.com/acme/widget/pull/101"]') &&
        !!row.querySelector('a.mo-link[href="#pr-A"],a.mo-link[href="#graph"]');})()
    `));
    for (const [fixture, number] of [['peer-conflict.html', 43], ['peer-verified.html', 42]]) {
      await B.open(t.url(t.fixtures, 'guided', fixture));
      for (let i=0;i<80;i++) {
        if (await B.ev(`!!${frame}?.querySelector('#content h1')`)) break;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      for (const route of ['pr/P','discussion','findings']) {
        await B.ev(`document.querySelector('#journey-frame').contentWindow.location.hash='#${route}'`);
        await new Promise(resolve=>setTimeout(resolve,120));
        const links=await B.ev(`Array.from(${frame}.querySelectorAll('a[href]')).map(a=>a.href).filter(u=>u.includes('github.com/acme/shop/pull/'))`);
        t.check(fixture+' '+route+' uses only resolved PR URLs', links.every(u=>u.endsWith('/'+(number===43?0:42))));
        if(number===42) t.check(fixture+' '+route+' retains source link', links.length>0);
      }
    }
    t.noErrors('PR links have no uncaught browser errors');
  }
};
