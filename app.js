/* ============================================================
   Aikigai Project Desk — v1 app logic
   Runs in two modes:
     • DEMO  — no Supabase config → local sample data (click it today)
     • LIVE  — config.local.js present → real Supabase + login + RLS
   ============================================================ */

const CFG = window.IKIGAI_CONFIG || null;
const MODE = (CFG && CFG.SUPABASE_URL && !CFG.SUPABASE_URL.includes("YOUR-PROJECT")) ? "live" : "demo";

let sb = null;
if (MODE === "live" && window.supabase) {
  sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
}

/* ---------- app state ---------- */
const S = {
  user: null,          // {name, role}  (role: 'management' | 'team' | 'supervisor')
  view: "home",
  demoRole: "management",   // demo-only role switch
};

/* ---------- demo data (FICTIONAL — real client data lives only in Supabase) ---------- */
const DEMO_PROJECTS = [
  {id:"p1",name:"Brightwell Retail",type:"transformation",owner_name:"Sam",stage:"Analysis",week:7,total_weeks:12,status:"late",ajay_hours:4},
  {id:"p2",name:"Cityline Traders",type:"discovery",owner_name:"Priya",stage:"Correction",week:8,total_weeks:6,status:"over",ajay_hours:5},
  {id:"p3",name:"Harbour Foods",type:"discovery",owner_name:"Sam",stage:"Evidence",week:3,total_weeks:6,status:"none",ajay_hours:3},
  {id:"p4",name:"Quantech CRM",type:"transformation",owner_name:"Dev",stage:"Implementation",week:10,total_weeks:12,status:"ok",ajay_hours:0},
  {id:"p5",name:"Skillburst Cohort",type:"cohort",owner_name:"Priya",stage:"Setting",week:2,total_weeks:8,status:"ok",ajay_hours:3},
  {id:"p6",name:"Greenfield Training",type:"field",owner_name:"Maya",stage:"Content",week:1,total_weeks:4,status:"ok",ajay_hours:0},
  {id:"p7",name:"Summit Corp",type:"corporate",owner_name:"Alex",stage:"Close",week:4,total_weeks:4,status:"wait",ajay_hours:0},
  {id:"p8",name:"Newground Infra",type:"discovery",owner_name:"—",stage:"Kick-off",week:0,total_weeks:6,status:"none",ajay_hours:0},
];
const DEMO_UPDATES = {
  p1:[{author_name:"Sam",body:"Order alert flow finished and tested with 5 orders",source:"slack",created_at:"Today 11:40"},
      {author_name:"Dev",body:"Fixed sync issue on dashboard",source:"slack",created_at:"Yesterday 6:15pm"}],
  p2:[{author_name:"Priya",body:"Shared mid-point findings with the owner",source:"slack",created_at:"Yesterday 4:10pm"}],
  p3:[{author_name:"Sam",body:"Client accountant on leave till 3rd, collecting after",source:"slack",created_at:"27 Nov 3:15pm"}],
};

const TYPE_LABEL = {discovery:"Discovery",transformation:"Transformation",corporate:"Corporate training",cohort:"Cohort training",field:"Field training"};
const STATUS = {ok:"On track",late:"Running late",over:"Over time",wait:"Quote due",none:"No update"};
const BARCLASS = {ok:"",late:"r",over:"a",wait:"",none:"r"};
const STAGELIST = {
  discovery:["Kick-off","Evidence","Mid-point","Correction","Analysis","Implementation","Proposal","Close"],
  transformation:["Kick-off","Evidence","Mid-point","Correction","Analysis","Implementation","Proposal","Close"],
  cohort:["Setting","Content","Delivery","Feedback","Close"],
  field:["Setting","Content","Delivery","Feedback","Close"],
  corporate:["Setting","Content","Delivery","Feedback","Close"],
};
const CAP_LIMIT = 30, CAP_ADMIN = 7;
const CAP_COLORS = ["#3fdd86","#2a9d63","#1f7a4d","#4bb98a","#5aa9e6","#9b7ede"];

/* ============================================================
   DATA LAYER — same calls, different source per mode
   ============================================================ */
const DB = {
  async listProjects() {
    if (MODE === "demo") return structuredClone(DEMO_PROJECTS);
    const {data, error} = await sb.from("projects").select("*").order("name");
    if (error) throw error;
    return data;
  },
  async listUpdates(projectId) {
    if (MODE === "demo") return (DEMO_UPDATES[projectId] || []);
    const {data, error} = await sb.from("updates").select("*").eq("project_id", projectId)
      .order("created_at", {ascending:false}).limit(50);   // pagination, not "load everything"
    if (error) throw error;
    return data;
  },
  async postUpdate(projectId, body) {
    if (MODE === "demo") {
      const row = {author_name:S.user.name, body, source:"manual", created_at:"Just now"};
      (DEMO_UPDATES[projectId] = DEMO_UPDATES[projectId] || []).unshift(row);
      return row;
    }
    const {data, error} = await sb.from("updates").insert({
      project_id:projectId, body, author_name:S.user.name, source:"manual"
    }).select().single();
    if (error) throw error;
    return data;
  },
};

/* ---------- helpers ---------- */
const $ = (id) => document.getElementById(id);
const esc = (s)=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const isOverseer = ()=> S.user && (S.user.role==="management"||S.user.role==="supervisor");
function pill(s){return `<span class="pill ${s}">${STATUS[s]||s}</span>`}
function timeline(p){const pct=Math.min(100,Math.round((p.week/(p.total_weeks||1))*100));
  return `<div class="bar ${BARCLASS[p.status]}"><i style="width:${pct}%"></i></div><div class="wk">Wk ${p.week} of ${p.total_weeks}</div>`}
function myProjects(list){return list.filter(p=>p.owner_name===S.user.name)}

/* ============================================================
   RENDER — shell + views, each with loading / empty / error
   ============================================================ */
function renderShell() {
  const over = isOverseer();
  const roleSwitch = MODE==="demo"
    ? `<div class="viewas">View as:
         <select onchange="demoSwitch(this.value)">
           <option value="management" ${S.demoRole==='management'?'selected':''}>Alex (management)</option>
           <option value="team" ${S.demoRole==='team'?'selected':''}>Sam (team)</option>
         </select></div>`
    : `<div class="viewas">${esc(S.user.name)} · ${esc(S.user.role)}</div>`;
  const initials = (S.user.name||"?").split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase();

  $("root").innerHTML = `
  <div class="app">
    <aside class="side">
      <div class="brand"><div class="logo">AK</div><b>Aikigai Project Desk</b></div>
      <div class="lbl">Workspace</div>
      ${over ? navItem("home","Home",'<path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>') : ""}
      ${over ? navItem("projects","Projects",'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v16"/>') : ""}
      ${navItem("mywork","My work",'<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>')}
      <div class="foot">
        <span class="dot ${MODE}"></span>
        <span class="txt">${MODE==="demo" ? "Demo data · not connected" : "Live · Supabase"} ${MODE==="live"?`· <a onclick="signOut()" style="cursor:pointer;text-decoration:underline">sign out</a>`:""}</span>
      </div>
    </aside>
    <div class="main">
      <div class="top">
        <div class="search">${svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/>',16)}<input placeholder="Search projects, MOMs, people (coming soon)" disabled></div>
        ${roleSwitch}
        <div class="avatar">${initials}</div>
      </div>
      <div class="wrap" id="view"></div>
    </div>
  </div>`;
  go(S.view);
}
function navItem(id,label,path){return `<div class="nav ${S.view===id?'active':''}" onclick="go('${id}')">${svg(path)}<span>${label}</span></div>`}
function svg(inner,sz){return `<svg viewBox="0 0 24 24" ${sz?`width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="2"`:''}>${inner}</svg>`}

function setActive(v){document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active', n.getAttribute('onclick')===`go('${v}')`))}

async function go(v){
  if(v!=='project') S.view=v;
  setActive(v);
  const el=$("view"); if(!el) return;
  // if a team member lands on home, send to my work
  if(v==="home" && !isOverseer()){S.view="mywork"; return go("mywork");}
  el.innerHTML = loadingState(v);
  try{
    if(v==="home") el.innerHTML = await homeView();
    else if(v==="projects") el.innerHTML = await projectsView();
    else if(v==="mywork") el.innerHTML = await myworkView();
    el.classList.add("fade");
  }catch(err){ el.innerHTML = errorState(err, v); }
  window.scrollTo(0,0);
}

/* ---- the 4 states ---- */
function loadingState(){return `<div style="max-width:720px">
  <div class="skel" style="height:30px;width:260px;margin:4px 0 22px"></div>
  ${'<div class="skel skelrow"></div>'.repeat(6)}</div>`}
function emptyState(ic,title,msg,btn){return `<div class="empty"><div class="ic">${ic}</div><h3>${title}</h3><p>${msg}</p>${btn||""}</div>`}
function errorState(err,v){console.error(err);
  return `<div class="errbox"><div class="ic">⚠️</div><h3>Couldn't load this</h3>
    <p>${esc(err.message||err)}</p>
    <button class="btn ghost" onclick="go('${v}')" style="margin-top:14px">Retry</button></div>`}

/* ---- HOME (overseer) ---- */
async function homeView(){
  const list = await DB.listProjects();
  if(!list.length) return emptyState("📋","No projects yet","Add your first project to see the board fill up.",
    `<button class="btn" style="margin-top:14px" onclick="alert('Add-project form comes next')">Add a project</button>`);
  const live=list.length, ok=list.filter(p=>p.status==='ok').length;
  const need=list.filter(p=>['late','over','none'].includes(p.status)).length;
  const capItems=list.filter(p=>Number(p.ajay_hours)>0).map((p,i)=>({n:p.name,h:Number(p.ajay_hours),c:CAP_COLORS[i%CAP_COLORS.length]}));
  capItems.push({n:"Sales & admin",h:CAP_ADMIN,c:"#3a6b52"});
  const booked=capItems.reduce((a,b)=>a+b.h,0);
  const free=Math.max(0,CAP_LIMIT-booked);
  const over = list.find(p=>p.status==='none' && p.ajay_hours===0 && /rdp/i.test(p.name));
  return `
  <h1 class="h1">Good ${daypart()}, ${esc(S.user.name)} <span class="tag ${MODE}">${MODE==='demo'?'Demo data':'Live'}</span></h1>
  <p class="sub">${longDate()} · ${live} projects across 5 types</p>
  <div class="grid4">
    <div class="card tile"><div class="k">Live projects</div><div class="v">${live}</div><div class="m">${typeBreakdown(list)}</div></div>
    <div class="card tile"><div class="k">On track</div><div class="v g">${ok}</div><div class="m">Updated recently</div></div>
    <div class="card tile"><div class="k">Need you</div><div class="v r">${need}</div><div class="m">Late, over time or silent</div></div>
    <div class="card tile"><div class="k">Free hours</div><div class="v ${free<4?'r':'g'}">${free}</div><div class="m">of ${CAP_LIMIT} this week</div></div>
  </div>
  <div class="cols">
    <div class="card">
      <div class="panelhead"><h3>All projects</h3><span class="mini">Click a project to open it</span></div>
      ${projTable(list)}
    </div>
    <div class="card cap">
      <div class="panelhead"><h3>Your capacity</h3><span class="mini">This week</span></div>
      <div class="big">${booked}<span>of ${CAP_LIMIT} hours booked</span></div>
      <div class="capbar">${capItems.map(i=>`<div style="flex:${i.h};background:${i.c}"></div>`).join('')}<div style="flex:${free};background:#242a27"></div></div>
      <div class="caplegend">${capItems.map(i=>`<div class="li"><span class="sw" style="background:${i.c}"></span>${esc(i.n)}<span class="hh">${i.h} h</span></div>`).join('')}</div>
      <div class="verdict"><b>Can you take one more?</b><p>${free<=3?`Only ${free} free hours left.${over?` ${esc(over.name)} needs about 6 h a week — defer it or hand it to Sagar.`:''}`:`You have ${free} free hours this week.`}</p></div>
      <div class="note">Hours come from each project's stage estimate — not a daily form.</div>
    </div>
  </div>`;
}

/* ---- PROJECTS ---- */
async function projectsView(){
  const list = await DB.listProjects();
  if(!list.length) return emptyState("📋","No projects yet","Add your first project to get started.");
  return `<h1 class="h1">Projects</h1><p class="sub">${list.length} projects · click any row to open</p>
    <div class="card" style="margin-top:20px">${projTable(list)}</div>`;
}
function projTable(rows){
  return `<table><thead><tr><th>Project</th><th>Type</th><th>Owner</th><th>Timeline</th><th>Status</th></tr></thead><tbody>${
    rows.map(p=>`<tr class="row" onclick="openProj('${p.id}')">
      <td><div class="pname">${esc(p.name)}</div><div class="pstage">${esc(p.stage)}</div></td>
      <td><span class="chip">${TYPE_LABEL[p.type]||p.type}</span></td>
      <td>${esc(p.owner_name||'—')}</td>
      <td>${timeline(p)}</td>
      <td>${pill(p.status)}</td></tr>`).join('')}</tbody></table>`;
}

/* ---- PROJECT PAGE ---- */
async function openProj(id){
  S.view="project"; setActive(null);
  const el=$("view"); el.innerHTML=loadingState();
  try{
    const list=await DB.listProjects();
    const p=list.find(x=>String(x.id)===String(id));
    if(!p){el.innerHTML=errorState({message:"Project not found"},"projects");return;}
    const updates=await DB.listUpdates(id);
    const stages=STAGELIST[p.type]||[]; const cur=stages.indexOf(p.stage);
    const backTo = isOverseer()?"projects":"mywork";
    el.innerHTML=`
      <div class="crumb"><a onclick="go('${backTo}')">← Back</a></div>
      <div class="phead"><h1 class="h1">${esc(p.name)}</h1>${pill(p.status)}<span class="chip">${TYPE_LABEL[p.type]||p.type}</span></div>
      <div class="meta">
        <div>Owner<b>${esc(p.owner_name||'—')}</b></div>
        <div>Timeline<b>Week ${p.week} of ${p.total_weeks}</b></div>
        <div>Ajay's time<b>${p.ajay_hours} h / week</b></div>
        <div>Current stage<b>${esc(p.stage)}</b></div>
      </div>
      <div class="card" style="margin-top:18px">
        <div class="seclbl">Stage · ${cur>=0?Math.round((cur+1)/stages.length*100):0}% through</div>
        <div class="stages">${stages.map((s,i)=>`<div class="st ${i<cur?'done':''} ${i===cur?'cur':''}"><div class="bead"></div><div class="nm">${s}</div></div>`).join('')}</div>
      </div>
      <div class="card" style="margin-top:18px">
        <div class="panelhead"><h3>Activity</h3><span class="mini">${updates.length} update${updates.length===1?'':'s'}</span></div>
        ${updates.length ? `<div class="feed">${updates.map(u=>`<div class="f"><span class="who">${esc(u.author_name)}</span><span>${esc(u.body)}</span><span class="fsrc">${esc(fmtTime(u.created_at))} · ${esc(u.source)}</span></div>`).join('')}</div>`
          : emptyState("💬","No updates yet","Post the first update from the My work screen, or in the project's Slack channel.")}
      </div>`;
    el.classList.add("fade");
  }catch(err){el.innerHTML=errorState(err,"projects");}
  window.scrollTo(0,0);
}

/* ---- MY WORK ---- */
async function myworkView(){
  const list = await DB.listProjects();
  const mine = isOverseer() ? list : myProjects(list);
  return `<h1 class="h1">Your work, ${esc(S.user.name.split(' ')[0])}</h1>
    <p class="sub">${isOverseer()?'All projects.':'You only see projects assigned to you.'}</p>
    <div class="cols" style="margin-top:20px">
      <div class="card">
        <div class="seclbl">Post an update</div>
        <div class="postbox">
          <select id="pp">${mine.length?mine.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join(''):'<option value="">No projects assigned to you</option>'}</select>
          <textarea id="pt" placeholder="What moved today?"></textarea>
          <div class="postrow"><button class="btn" id="pbtn" onclick="postUpd()" ${mine.length?'':'disabled'}>Post update</button><span class="msg" id="pmsg"></span></div>
        </div>
        <div class="hint">Later, you'll be able to post the same line in the project's <b>Slack</b> channel and it lands here automatically — no form needed.</div>
      </div>
      <div>
        <div class="seclbl">Your projects</div>
        <div class="mycards">
          ${mine.length?mine.map(p=>`<div class="mc" onclick="openProj('${p.id}')"><div class="pname">${esc(p.name)}</div><div class="pstage">${esc(p.stage)} · Week ${p.week} of ${p.total_weeks}</div><div style="margin-top:10px">${timeline(p)}</div><div style="margin-top:8px">${pill(p.status)}</div></div>`).join('')
            : emptyState("🗂️","No projects yet","When you're added to a project, it appears here.")}
        </div>
      </div>
    </div>`;
}
async function postUpd(){
  const sel=$("pp"), ta=$("pt"), msg=$("pmsg"), btn=$("pbtn");
  const pid=sel.value, body=ta.value.trim();
  if(!body){msg.className="msg err";msg.textContent="Write what moved today first.";return;}
  btn.disabled=true; msg.className="msg"; msg.textContent="Posting…";
  const name = DEMO_PROJECTS.concat([]).find(x=>String(x.id)===String(pid))?.name || "project";
  try{
    await DB.postUpdate(pid, body);                 // optimistic feel: clear + confirm fast
    ta.value=""; msg.className="msg ok"; msg.textContent=`Update posted${MODE==='demo'?' (demo)':''}.`;
  }catch(err){ msg.className="msg err"; msg.textContent="Couldn't post — "+(err.message||err); }
  btn.disabled=false;
}

/* ---------- small utils ---------- */
function daypart(){const h=new Date().getHours();return h<12?"morning":h<17?"afternoon":"evening";}
function longDate(){return new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});}
function typeBreakdown(list){const d=list.filter(p=>['discovery'].includes(p.type)).length,t=list.filter(p=>p.type==='transformation').length,
  tr=list.filter(p=>['corporate','cohort','field'].includes(p.type)).length;return `${d} discovery · ${t} transformation · ${tr} training`;}
function fmtTime(t){ if(!t) return ""; if(typeof t==='string' && !/^\d{4}-/.test(t)) return t;
  try{return new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});}catch{return t;} }

/* ---------- demo role switch ---------- */
function demoSwitch(r){
  S.demoRole=r;
  S.user = r==="management" ? {name:"Alex",role:"management"} : {name:"Sam",role:"team"};
  S.view = r==="management" ? "home" : "mywork";
  renderShell();
}

/* ============================================================
   AUTH + BOOT
   ============================================================ */
function renderLogin(){
  $("root").innerHTML = `
  <div class="login"><div class="loginbox">
    <div class="logo">AK</div>
    <h1>Aikigai Project Desk</h1>
    <p>Sign in with the email and password your admin gave you.</p>
    <label>Email</label>
    <input id="email" type="email" placeholder="you@company.com" autocomplete="username" onkeydown="if(event.key==='Enter')document.getElementById('pwd').focus()">
    <label>Password</label>
    <input id="pwd" type="password" placeholder="Your password" autocomplete="current-password" onkeydown="if(event.key==='Enter')doLogin()">
    <button class="btn" onclick="doLogin()">Sign in</button>
    <div class="msg err" id="loginmsg" style="margin-top:12px;text-align:center"></div>
    <div class="demohint">Internal tool · accounts are created by your admin. Access is controlled by row-level security.</div>
  </div></div>`;
}
async function doLogin(){
  const email=$("email").value.trim(), password=$("pwd").value;
  const msg=$("loginmsg"), btn=document.querySelector('.loginbox .btn');
  if(!email||!password){msg.textContent="Enter your email and password.";return;}
  msg.textContent=""; btn.disabled=true; btn.textContent="Signing in…";
  const {error}=await sb.auth.signInWithPassword({email, password});
  if(error){
    btn.disabled=false; btn.textContent="Sign in";
    msg.textContent = /invalid/i.test(error.message) ? "Wrong email or password." : error.message;
    return;
  }
  location.reload();
}
async function signOut(){ await sb.auth.signOut(); location.reload(); }

async function loadProfile(uid, fallbackEmail){
  const {data} = await sb.from("profiles").select("name,role").eq("id",uid).maybeSingle();
  if(data) return {name:data.name, role:data.role};
  return {name: fallbackEmail || "You", role:"team"};  // profile row created by admin later
}

async function boot(){
  if(MODE==="demo"){
    S.user = {name:"Alex", role:"management"};
    renderShell();
    return;
  }
  // LIVE
  const {data:{session}} = await sb.auth.getSession();
  if(!session){ renderLogin(); return; }
  S.user = await loadProfile(session.user.id, session.user.email);
  S.view = isOverseer() ? "home" : "mywork";
  renderShell();
  sb.auth.onAuthStateChange((_e,s)=>{ if(!s) location.reload(); });
}
boot();
