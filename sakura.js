/* Sakura Motion UI — membungkus render/shell/authView milik app.js */
(function(){
 const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
 const sk=document.createElement('div');sk.id='sk';sk.setAttribute('aria-hidden','true');
 if(!reduce){const n=innerWidth<760?7:12;for(let i=0;i<n;i++){const p=document.createElement('i');p.className='pt';
  p.style.cssText=`left:${Math.random()*100}%;--s:${8+Math.random()*10}px;--o:${.5+Math.random()*.5};--d:${14+Math.random()*14}s;--dl:${-Math.random()*20}s;--x:${(Math.random()*120-60)|0}px`;sk.append(p)}}
 document.body.append(sk);
 const flower='<svg width="64" height="64" viewBox="0 0 40 40"><g fill="#f8bbd0">'+[0,72,144,216,288].map(r=>`<ellipse cx="20" cy="9" rx="6" ry="8" transform="rotate(${r} 20 20)"/>`).join('')+'</g><circle cx="20" cy="20" r="4" fill="#e7a1b8"/></svg>';
 const _a=window.authView,_r=window.render;
 window.authView=function(){document.body.dataset.view='login';return _a.apply(this,arguments)};
 window.render=function(){document.body.dataset.view=S.view;_r.apply(this,arguments);const m=document.getElementById('main');if(!m)return;
  m.classList.remove('fx');void m.offsetWidth;m.classList.add('fx');
  if(S.view=='dash'&&S.user){const w=document.createElement('div');w.className='welcome';
   w.innerHTML=`<b>Halo, ${esc(S.user.name)} 🌸</b><br><span class="m">Selamat bekerja di ${esc(db.shop.name)}</span>${flower}`;m.firstElementChild.after(w)}};
if(S.user)render();else document.body.dataset.view="login";
})();
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
