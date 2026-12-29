function formatDuration(minutes){
  const total=Math.round(Math.abs(minutes));
  const hours=Math.floor(total/60);
  const sign=minutes<0?'−':'';
  if(minutes!==0 && total===0) return sign+'< 1 perc';
  return sign+(hours?hours.toLocaleString('hu-HU')+' óra ':'')+(total%60)+' perc';
}
const impactUrl = 'https://m0st-calculator-impact.pimops.workers.dev/total';
const pendingPrefix = 'm0st-impact-v1:';
const huNumber = new Intl.NumberFormat('hu-HU',{maximumFractionDigits:1});
let lastCount = -1;
const unsent = new Map();

function displayImpact({calculations,seconds}) {
  if(!Number.isSafeInteger(calculations) || !Number.isSafeInteger(seconds) || calculations<lastCount) return;
  lastCount=calculations;
  document.getElementById('impactValue').textContent=formatDuration(seconds/60);
  document.getElementById('impactUnit').textContent='évente';
  document.getElementById('impactCount').textContent=huNumber.format(calculations)+' útvonalszámítás alapján';
}
async function refreshImpact(){
  try{
    const response=await fetch(impactUrl,{signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw Error();
    displayImpact(await response.json());
  }catch{
    if(lastCount<0) document.getElementById('impactCount').textContent='Az összesítés átmenetileg nem érhető el.';
  }
}
async function sendImpact(event){
  try{
    const response=await fetch(impactUrl,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(event),signal:AbortSignal.timeout(8000)});
    if(!response.ok) return;
    displayImpact(await response.json());
    unsent.delete(event.id);
    try{localStorage.removeItem(pendingPrefix+event.id);}catch{}
  }catch{}
}
function recordImpact(annualMinutes){
  if(!Number.isFinite(annualMinutes)) return;
  const event={id:crypto.randomUUID(),seconds:Math.max(0,Math.round(annualMinutes*60))};
  unsent.set(event.id,event);
  try{localStorage.setItem(pendingPrefix+event.id,JSON.stringify(event));}catch{}
  void sendImpact(event);
}
function syncImpact(){
  if(document.hidden) return;
  void refreshImpact();
  try{
    for(const key of Object.keys(localStorage)){
      if(!key.startsWith(pendingPrefix)) continue;
      const event=JSON.parse(localStorage.getItem(key));
      if(event?.id && key===pendingPrefix+event.id) unsent.set(event.id,event);
    }
  }catch{}
  for(const event of unsent.values()) void sendImpact(event);
}
syncImpact();
window.addEventListener('online',syncImpact);
document.addEventListener('visibilitychange',syncImpact);
setInterval(syncImpact,60000);
