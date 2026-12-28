// Budapest metropolitan area, TomTom Traffic Index 2025. Percent extra travel time by local weekday and hour.
const typicalCongestion = {"Mon": [9.7, 10.5, 10.1, 8.6, 9.5, 13.1, 34.5, 68.8, 69.4, 49.4, 37.7, 36, 35.5, 34.3, 36.9, 46.4, 59.7, 54.8, 35.8, 24.4, 19.6, 16.6, 14.1, 11.6],
  "Tue": [10.3, 10.7, 10.2, 9.6, 10.6, 13.4, 34.7, 68.6, 71.3, 53.8, 41.1, 38.2, 37.9, 36.8, 39.4, 50.3, 66.8, 63.2, 42, 26.7, 20.9, 17.6, 14.9, 13.3],
  "Wed": [11, 11, 10.5, 9.2, 10.6, 13.2, 34.2, 67.4, 70.4, 54.1, 42.5, 39.5, 39.4, 38.8, 41.7, 53.1, 70.6, 67.6, 45, 28.3, 22.6, 19.1, 18, 13.7],
  "Thu": [11, 11.9, 11.4, 10, 11.1, 13.4, 32.5, 62, 62.9, 49.2, 40.9, 39.6, 39.8, 39.4, 42.5, 53, 69.1, 64.6, 43, 27.9, 21.6, 18.4, 15.8, 12.7],
  "Fri": [11, 11.1, 10.4, 9.4, 10.9, 13.6, 28.4, 47.8, 43.5, 37.1, 36.8, 38.5, 41.2, 44.8, 53.1, 56.3, 55.9, 46.5, 37.4, 28.5, 22.9, 20.3, 19.1, 15],
  "Sat": [12, 11.5, 10.8, 9.8, 10.4, 11.1, 11.8, 14.7, 19.9, 26.2, 30.4, 31.4, 31.9, 30.7, 30.8, 29.8, 30.8, 31.1, 31.1, 25.9, 21.9, 19.6, 18.3, 15],
  "Sun": [11.7, 11, 10.2, 9, 9.4, 10.3, 10.1, 10.8, 13.5, 18.1, 22.1, 24, 25.2, 24.9, 25.4, 25.6, 27.4, 28.7, 28.2, 23.4, 19.3, 16.5, 14, 11.7]};
const localClock = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Europe/Budapest', weekday:'short', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
let observation;
function departureModel(choice, now = Date.now()){
  const clock = Object.fromEntries(localClock.formatToParts(now).map(p=>[p.type,p.value]));
  const current = choice === 'now';
  const fresh = current && observation && now >= observation.time && now-observation.time <= 3600000;
  const hour = current ? Number(clock.hour) : Number(choice);
  const weekdays = ['Mon','Tue','Wed','Thu','Fri'];
  const typical = current ? typicalCongestion[clock.weekday][hour]
    : weekdays.reduce((sum,day)=>sum+typicalCongestion[day][hour],0)/weekdays.length;
  const percent = fresh ? observation.congestion : typical;
  const roadTime = 1+percent/100;
  const label = fresh ? 'Budapesti forgalmi mérés · '+new Date(observation.time).toLocaleTimeString('hu-HU',{timeZone:'Europe/Budapest',hour:'2-digit',minute:'2-digit'})
    : current ? 'Szokásos forgalom most · '+clock.hour+':'+clock.minute+' (Budapest)'
    : 'Átlagos munkanap · '+String(hour).padStart(2,'0')+':00';
  // Eastern M0 signed mainline OSRM step: 14.8596 km in 608.2 seconds.
  return {roadTime, easternSpeed:(14.8596*3600/608.2)/roadTime, label};
}
async function refreshObservation(){
  try{
    const bucket = Math.floor(Date.now()/300000);
    const url = 'https://raw.githubusercontent.com/olahgabortamas/m0st/traffic-data/observation.json?t='+bucket;
    const response = await fetch(url,{signal:AbortSignal.timeout(3500)});
    if(!response.ok)return;
    const latest = await response.json();
    if(Number.isFinite(latest.time) && Number.isFinite(latest.congestion) && latest.congestion>=0)observation=latest;
  }catch{ /* The local hourly profile remains available. */ }
}
