const $=id=>document.getElementById(id);
const API_BASE=(window.CLIPCRAFT_API_BASE||"https://clipctaft-ai-backend.onrender.com").replace(/\/$/,"");
const S={file:null,url:null,style:"Cinematic",projects:[],user:"Guest",valid:false,expiry:0,timer:null,meta:null,plan:null,renderBlob:null};
const MAX_INPUT=180, MAX_BYTES=500*1024*1024;
function updateQuota(){
  ["quotaText","editorQuota"].forEach(id=>{const el=$(id);if(el)el.textContent="Available"});
  ["quotaBar","editorBar"].forEach(id=>{const el=$(id);if(el)el.style.width="100%"});
  if($("leftCount"))$("leftCount").textContent="Available";
}
function save(){}
async function loadProjects(){
  try{S.projects=typeof window.clipcraftLoadProjects==="function"?await window.clipcraftLoadProjects():[]}
  catch(e){S.projects=[];toast("Project history could not be loaded: "+(e.message||"Firestore error"))}
  renderProjects();
}
function toast(t){let e=$("toast");e.textContent=t;e.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove("show"),4000)}
function page(p){document.querySelectorAll(".page").forEach(x=>x.classList.remove("active"));$("page-"+p)?.classList.add("active");document.querySelectorAll(".nav").forEach(x=>x.classList.toggle("active",x.dataset.page===p));$("sidebar").classList.remove("open");scrollTo({top:0,behavior:"smooth"});if(p==="dashboard")renderProjects()}
document.addEventListener("click",e=>{let b=e.target.closest("[data-page]");if(b){page(b.dataset.page);return}let s=e.target.closest("[data-style]");if(s){choose(s.dataset.style);page("editor")}});
$("menuBtn").onclick=()=>$("sidebar").classList.toggle("open");
function choose(s){S.style=s;document.querySelectorAll(".choice").forEach(x=>x.classList.toggle("selected",x.dataset.style===s))}
document.querySelectorAll(".choice").forEach(x=>x.onclick=()=>choose(x.dataset.style));
$("fileInput").onchange=e=>checkFile(e.target.files[0]);
$("drop").ondragover=e=>{e.preventDefault();$("drop").style.borderColor="var(--purple)"};
$("drop").ondragleave=()=>$("drop").style.borderColor="";
$("drop").ondrop=e=>{e.preventDefault();checkFile(e.dataTransfer.files[0])};
function setValidation(text,type=""){let e=$("validation");e.textContent=text;e.className="validation "+type}
function checkFile(file){
 if(!file)return; clearFile();
 if(!file.type.startsWith("video/")){setValidation("Please select a video file.","error");toast("Video file required.");return}
 if(file.size>MAX_BYTES){setValidation("File is too large. Maximum upload size is 500 MB.","error");toast("Video must be under 500 MB.");return}
 S.file=file;S.url=URL.createObjectURL(file);
 const v=document.createElement("video");v.preload="auto";v.muted=true;v.playsInline=true;v.setAttribute("playsinline","");v.src=S.url;
 v.onloadedmetadata=()=>{
   const w=v.videoWidth,h=v.videoHeight,d=v.duration,ratio=w/h;S.meta={w,h,d,ratio};
   if(ratio<0.52||ratio>0.62){S.valid=false;setValidation(`Rejected: ${w}×${h} is not portrait 9:16. Please upload a vertical video.`,"error");toast("Only portrait 9:16 video is accepted.");}
   else if(d>MAX_INPUT){S.valid=false;setValidation(`Rejected: video is ${formatTime(d)}. Maximum input duration is 3 minutes.`,"error");toast("Input must be 3 minutes or shorter.");}
   else if(d<=0||!Number.isFinite(d)){S.valid=false;setValidation("Could not read video duration. Try another file.","error");}
   else{S.valid=true;setValidation(`Accepted: ${w}×${h} · ${formatTime(d)} · Portrait 9:16`,"ok");}
   showFile(file);
   // Keep one full video decoder active on mobile. The metadata probe is released below.
   const player=$("inputVideo");player.pause();player.preload="metadata";player.playsInline=true;player.setAttribute("playsinline","");player.src=S.url;player.load();player.classList.remove("hidden");
   $("sidePreview").removeAttribute("src");$("sidePreview").load();$("sidePreview").classList.add("hidden");$("previewPlaceholder").classList.remove("hidden");
   v.pause();v.removeAttribute("src");v.load();
 };
 v.onerror=()=>{S.valid=false;setValidation("Could not read this video. Try an MP4 encoded with H.264 video and AAC audio.","error")};
}
function showFile(f){$("fileBox").classList.remove("hidden");$("fileName").textContent=f.name;$("fileMeta").textContent=(f.size/1024/1024).toFixed(1)+" MB · "+(S.meta?formatTime(S.meta.d):"checking…")}
function clearFile(){["inputVideo","sidePreview","resultVideo"].forEach(id=>{const player=$(id);if(player){player.pause();player.removeAttribute("src");player.load()}});if(S.url)URL.revokeObjectURL(S.url);S.file=null;S.url=null;S.valid=false;S.meta=null;S.plan=null;S.renderBlob=null;$("fileInput").value="";$("fileBox").classList.add("hidden");$("inputVideo").classList.add("hidden");$("sidePreview").classList.add("hidden");$("previewPlaceholder").classList.remove("hidden");setValidation("Upload a portrait video to begin.")}
$("removeFile").onclick=clearFile;
function formatTime(s){s=Math.max(0,Math.floor(s));return `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`}
function options(){return {removeSilence:$("silence").checked,captions:$("captions").checked,motionGraphics:$("motion").checked,soundDesign:$("sound").checked}}
async function getToken(){
 // Firebase Auth is a module and restores the saved session asynchronously.
 // Wait briefly for the module and onAuthStateChanged before deciding the user is logged out.
 const started=Date.now();
 while(typeof window.clipcraftGetIdToken!=="function" && Date.now()-started<10000){
   await new Promise(resolve=>setTimeout(resolve,100));
 }
 if(typeof window.clipcraftGetIdToken!=="function"){
   throw new Error("Firebase login module did not load. Refresh the website and try again.");
 }
 if(window.clipcraftAuthReady){
   await Promise.race([window.clipcraftAuthReady,new Promise((_,reject)=>setTimeout(()=>reject(new Error("Firebase is taking too long to load. Check your internet and refresh.")),15000))]);
 }
 const token=await window.clipcraftGetIdToken();
 if(!token){page("login");throw new Error("Your session is not signed in. Please log in, then try Generate Shorts again.");}
 return token;
}
async function api(path,form,token){
 let response;
 try{response=await fetch(API_BASE+path,{method:"POST",headers:{Authorization:"Bearer "+token},body:form})}
 catch(e){throw new Error("Backend se connection nahi ho paaya. Render service URL, deployment status aur CORS_ORIGIN check karo. Details: "+(e.message||"Network error"))}
 if(!response.ok){let msg="Request failed ("+response.status+").";try{msg=(await response.json()).error||msg}catch{}throw new Error(msg)}
 return response;
}
$("generate").onclick=async()=>{
 if(!S.file||!S.valid){toast("Upload a valid portrait video, up to 3 minutes.");return}
 const btn=$("generate");btn.disabled=true;btn.textContent="✦ Analysing video…";
 try{
   const token=await getToken();
   page("progress");progressState("Uploading video for AI analysis…",8,"Uploading");
   const fd=new FormData();fd.append("video",S.file);fd.append("duration",String(S.meta.d));fd.append("style",S.style);fd.append("options",JSON.stringify(options()));
   const response=await api("/api/analyze",fd,token);const data=await response.json();
   if(!data.plan)throw new Error("AI did not return an edit plan.");
   S.plan=data.plan;await result();
 }catch(e){toast(e.message||"AI analysis failed.");page("editor")}
 finally{btn.disabled=false;btn.textContent="✦ Generate Shorts edit plan"}
};
function progressState(desc,pct,stage){$("progressDesc").textContent=desc;$("progressBar").style.width=pct+"%";$("progressPercent").textContent=pct+"%";$("progressStage").textContent=stage}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function result(){
 const p=S.plan;["inputVideo","sidePreview"].forEach(id=>{const v=$(id);v.pause();v.removeAttribute("src");v.load()});$("resultVideo").src=S.url;$("resultVideo").load();$("sourceDuration").textContent=`Source: ${formatTime(S.meta.d)} · Planned Short: ${formatTime(p.totalDuration||0)}`;
 const items=[["AI title",p.title||"Your Short"],["Opening hook",p.hook||"Selected highlight"],...(p.segments||[]).map((s,i)=>[`Highlight ${i+1}`,`${formatTime(s.start)}–${formatTime(s.end)} · ${s.reason}`]),["Captions",`${(p.captions||[]).length} caption lines prepared`]];
 $("plan").innerHTML=items.map((x,i)=>`<div class="plan-item"><span>${String(i+1).padStart(2,"0")}</span><div><b>${esc(x[0])}</b><small>${esc(x[1])}</small></div></div>`).join("");
 const project={name:S.file.name,style:S.style,date:new Date().toLocaleString(),duration:S.meta.d,title:p.title||"Your Short",totalDuration:p.totalDuration||0};
  try{if(typeof window.clipcraftSaveProject==="function"){await window.clipcraftSaveProject(project);await loadProjects()}}
  catch(e){toast("Edit created, but project history could not be saved: "+(e.message||"Firestore error"))}
  page("result");
}
$("back").onclick=()=>{if(S.url){const v=$("resultVideo");v.pause();v.removeAttribute("src");v.load();const input=$("inputVideo");input.src=S.url;input.load();input.classList.remove("hidden")}page("editor")};
$("export").onclick=async()=>{
 if($("quality").value!=="720p"){toast("Only 720p export is currently supported.");return}
 if(!S.plan||!S.file){toast("Generate an AI edit plan first.");return}
 const btn=$("export");btn.disabled=true;btn.textContent="Rendering MP4…";
 try{
   const token=await getToken();const fd=new FormData();fd.append("video",S.file);fd.append("duration",String(S.meta.d));fd.append("plan",JSON.stringify(S.plan));
   const response=await api("/api/render",fd,token);S.renderBlob=await response.blob();
   if(!S.renderBlob.size)throw new Error("The rendered video is empty.");
   S.expiry=Date.now()+15*60*1000;$("exportName").textContent="clipcraft-short-"+S.file.name.replace(/\.[^.]+$/,"")+".mp4";$("download").disabled=false;$("download").textContent="↓ Download video";page("export");countdown();
 }catch(e){toast(e.message||"MP4 rendering failed.");}
 finally{btn.disabled=false;btn.textContent="Export edited MP4"}
};
function countdown(){clearInterval(S.timer);function tick(){let left=Math.max(0,S.expiry-Date.now()),s=Math.ceil(left/1000);$("countdown").textContent=`${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;$("expireText").textContent=left?"Available for 15 minutes":"Download window expired";if(!left){clearInterval(S.timer);$("download").disabled=true;$("download").textContent="Download expired";S.renderBlob=null}}tick();S.timer=setInterval(tick,1000)}
$("download").onclick=()=>{if(!S.renderBlob||Date.now()>S.expiry){toast("Download expired. Create a new edit.");return}const url=URL.createObjectURL(S.renderBlob),a=document.createElement("a");a.href=url;a.download="clipcraft-short-"+(S.file?.name||"video").replace(/\.[^.]+$/,"")+".mp4";a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);toast("Your edited MP4 download has started.")};
if($("premiumButton"))$("premiumButton").onclick=()=>toast("Paid plans are not available yet.");
function renderProjects(){$("projectCount").textContent=S.projects.length;if(!S.projects.length){$("projects").innerHTML='<div class="empty"><b>No Shorts yet</b><p>Upload your first portrait clip.</p><button class="secondary" data-page="editor">Start editing</button></div>';return}$("projects").innerHTML=S.projects.map(p=>`<div class="project"><div class="picon">▶</div><section><b>${esc(p.name)}</b><small>${esc(p.style)} · ${esc(p.date)}</small></section><button class="secondary" data-page="editor">New edit</button></div>`).join("")}
window.addEventListener("clipcraft:authenticated",e=>{S.user=e.detail.displayName||e.detail.email||"Creator";$("userName").textContent=S.user;loadProjects()});
window.addEventListener("clipcraft:unauthenticated",()=>{$("userName").textContent="Guest";S.projects=[];renderProjects()});
updateQuota();renderProjects();
