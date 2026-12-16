'use strict';
/* Login glue for the main app: menu items + "session expired → back to the login page". */
(()=>{
  const meta=n=>(document.querySelector(`meta[name=${n}]`)||{}).content||'';
  /* If any call to our own API comes back 401 (session expired, or an admin disabled the account), go to the login page. */
  const realFetch=window.fetch.bind(window);
  window.fetch=async(...a)=>{
    const r=await realFetch(...a);
    try{const u=new URL(typeof a[0]==='string'?a[0]:a[0].url,location.href);if(r.status===401&&u.origin===location.origin&&u.pathname.startsWith('/api/'))location.href='/login'}catch{}
    return r;
  };
  document.addEventListener('DOMContentLoaded',()=>{
    const q=s=>document.querySelector(s),role=meta('mm-role');
    q('#whoami').textContent='Signed in as '+meta('mm-name')+(role==='admin'?' (admin)':'');
    if(role==='admin'){q('#bAdmin').style.display='';q('#bAdmin').onclick=()=>{location.href='/admin'}}
    q('#bAccount').onclick=()=>{location.href='/account'};
    q('#bSignOut').onclick=async()=>{try{await realFetch('/api/auth/logout',{method:'POST'})}catch{}location.href='/login'};
  });
})();
