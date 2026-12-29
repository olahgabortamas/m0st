const names = ['Szentendre','Biatorbágy térsége','Budakalász (11. sz. főút)','Solymár (10. sz. főút)','M1–M0 csomópont'];
const el = id => document.getElementById(id);
const fmt = value => value.toLocaleString('hu-HU',{maximumFractionDigits:1});
let data, geometry, map, layer, plannedRing;
let corridor, junctionLayer;
let currentTraffic = departureModel('now');
const plannedSpeed = () => Math.min(Number(el('speedCap').value),currentTraffic.easternSpeed);
function road(a,b) {
  return {a,b,km:data.distances[a][b]/1000,min:data.durations[a][b]/60*currentTraffic.roadTime};
}
function fastest(a,b) {
  const best = names.map(()=>Infinity), paths = names.map(()=>[]), done = new Set();
  best[a]=0;
  while (!done.has(b)) {
    const u = names.map((_,i)=>i).filter(i=>!done.has(i)).sort((i,j)=>best[i]-best[j])[0];
    done.add(u);
    const edges = [];
    // Entry carriageways can only feed the planned road; exits can only feed today's roads.
    if(corridor.junctions[u-2]?.direction!=='in'){
      for(let i=0;i<names.length;i++){
        if(corridor.junctions[i-2]?.direction!=='out') edges.push(road(u,i));
      }
    }
    if(u>=2) corridor.junctions.forEach((_,i)=>{
      if(i!==u-2) edges.push({a:u,b:i+2,...motorwayLeg(corridor,u-2,i,plannedSpeed()),planned:true});
    });
    for(const edge of edges) {
      const t=best[u]+edge.min;
      if(t<best[edge.b]) {best[edge.b]=t; paths[edge.b]=[...paths[u],edge];}
    }
  }
  return paths[b];
}
function totals(edges) {
  const km=edges.reduce((s,e)=>s+e.km,0), energy=km*Number(el('usage').value)/100;
  return [edges.reduce((s,e)=>s+e.min,0),km,energy,energy*Number(el('price').value),energy*[2.31,2.68,2.31,0][el('vehicle').selectedIndex]];
}
function point(i){return [...data.sources[i].location].reverse();}
function plannedLine(a,b){
  const first=corridor.junctions[a-2].index, last=corridor.junctions[b-2].index;
  const coords=corridor.trace.slice(Math.min(first,last),Math.max(first,last)+1).map(([lon,lat])=>[lat,lon]);
  if(first>last) coords.reverse();
  const entry=corridor.junctions[a-2], exit=corridor.junctions[b-2];
  if(entry.direction) coords.unshift([...entry.location].reverse());
  if(exit.direction) coords.push([...exit.location].reverse());
  return coords;
}
function line(edge){return edge.planned?plannedLine(edge.a,edge.b):geometry[edge.a+'-'+edge.b].map(p=>[p[1],p[0]]);}
function draw(a,b,path){
  if(!map)return;
  layer.clearLayers();
  plannedRing.setLatLngs(plannedLine(2,4));
  junctionLayer.clearLayers();
  for(const j of corridor.junctions.filter(j=>j.direction)){
    L.polyline([[...j.location].reverse(),[...corridor.junctions[j.terminal].location].reverse()],{pane:'ringNetwork',interactive:false,color:'#141414',weight:2,dashArray:'4 4'}).addTo(junctionLayer);
  }
  for(const j of corridor.junctions){
    if(j.direction) continue;
    const marker=L.marker([j.location[1],j.location[0]],{icon:L.divIcon({className:'junction-pin',iconSize:[18,18]}),title:j.name,alt:j.name,zIndexOffset:-1000}).addTo(junctionLayer);
    marker.bindTooltip(j.name);
    marker.bindPopup('<strong>'+j.name+'</strong><br>Modellezett csomópont · közelítő hely.'+(j.access?' Becsült bekötőút: 2 perc.':'')+(j.source?' <a href="'+j.source+'">Tervforrás ↗</a>':''));
  }
  const old=line(road(a,b));
  L.polyline(old,{color:'white',weight:12,opacity:1}).addTo(layer);
  L.polyline(old,{color:'#777',weight:9,opacity:1}).addTo(layer);
  const bounds=L.latLngBounds(old);
  for(const edge of path){
    const coords=line(edge);
    L.polyline(coords,{color:'#ff571d',weight:6,opacity:1}).addTo(layer);
    bounds.extend(L.latLngBounds(coords));
  }
  for(const [i,label] of [[a,'A'],[b,'B']]) L.marker(point(i),{title:names[i],icon:L.divIcon({className:'pin',html:label,iconSize:[30,30]})}).addTo(layer).bindTooltip(safeName(names[i]));
  map.fitBounds(bounds,{paddingTopLeft:[32,72],paddingBottomRight:[32,90],maxZoom:16});
}
function render(a=0,b=1){
  if(a===b){el('status').textContent='Válassz két különböző helyet.';return;}
  el('status').textContent='';
  const path=fastest(a,b),old=totals([road(a,b)]),next=totals(path);
  const back=totals([road(b,a)]),nextBack=totals(fastest(b,a));
  const trips=+el('days').value * +el('weeks').value;
  const annual=old.map((v,i)=>(v-next[i]+back[i]-nextBack[i])*trips);
  const units=['perc','km',el('vehicle').selectedIndex===3?'kWh':'l','Ft','kg'];
  const labels=['Menetidő','Távolság','Fogyasztás','Energiaköltség','Kipufogó-CO₂'];

  const workdays = annual[0]/480;
  const treeYears = Math.abs(annual[4])/60;
  const timeExample = workdays >= 0.1
    ? `Évente ${fmt(workdays)} nyolcórás munkanapnyi időt nyernél.`
    : `Évente ennyivel rövidülne az utazásod: ${formatDuration(annual[0])}.`;
  const carbonExample = treeYears >= 0.1
    ? `A CO₂-${annual[4]>0?'megtakarítás':'többlet'} körülbelül ${fmt(treeYears)} fiatal városi fa egyéves szén-dioxid-megkötésének felel meg.`
    : '';
  el('trafficSource').textContent=currentTraffic.label;
  el('today').textContent = formatDuration(old[0]);
  el('future').textContent = formatDuration(next[0]);
  const savedMinutes = Math.round(old[0]-next[0]);
  el('tripDetail').textContent = savedMinutes>0 ? formatDuration(savedMinutes)+' nyereség ↓' : 'Részletek ↓';
  const icons = ['clock-3','route','fuel','wallet','leaf'];
  const metrics = [0,3,1,2,4].map(i => {
    const value = annual[i];
    return `<article><i data-lucide="${icons[i]}"></i>${labels[i]}
      <strong>${i===0?formatDuration(value):fmt(value)+' <small>'+units[i]+'</small>'}</strong></article>`;
  });
  const rows = old.map((value,i) => `<tr>
    <th>${labels[i]}${i===0?'':' ('+units[i]+')'}</th><td>${i===0?formatDuration(value):fmt(value)}</td>
    <td>${i===0?formatDuration(next[i]):fmt(next[i])}</td><td>${i===0?formatDuration(value-next[i]):fmt(value-next[i])}</td></tr>`);
  el('results').innerHTML = `
    <div class="annual"><h2>Éves megtakarítás</h2><span>${trips} oda-vissza út alapján</span></div>
    <div class="numbers">${metrics.join('')}</div>
    <p class="equivalent">${annual[0] > 0.05 ? timeExample : 'A modell szerint az éves menetidő azonos.'} ${carbonExample}</p>
    <section class="comparison">
      <h2>Egy út összehasonlítása</h2>
      <p>${safeName(names[a])} → ${safeName(names[b])}</p>
      <p>${path.filter(e=>e.planned).map(e=>'M0: '+safeName(names[e.a])+' → '+safeName(names[e.b])).join(' · ')}</p>
      <p>${currentTraffic.label} · A tervezett M0 becsült átlagsebessége ${fmt(plannedSpeed())} km/h</p>
      <div class="scroll"><table><thead><tr><th>Mutató</th><th>Ma</th><th>M0-val</th><th>Megtakarítás</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>
    </section>`;
  window.lucide?.createIcons();
  draw(a,b,path);
  return annual[0];
}
async function json(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('Szolgáltatási hiba');
  return response.json();
}
function safeName(name){
  const span=document.createElement('span');
  span.textContent=name;
  return span.innerHTML;
}
async function init(){
  [data,geometry]=await Promise.all(['routes.json?v=4','geometry.json?v=4'].map(async url=>(await fetch(url)).json()));
  await refreshObservation();
  currentTraffic=departureModel(el('traffic').value);
  const endpoints=data.sources.slice(2,5);
  corridor=makeCorridor('A',endpoints);
  names.push(...corridor.junctions.slice(3).map(j=>j.name));
  const presets=new Map(names.flatMap((name,i)=>corridor.junctions[i-2]?.direction?[]:[[name.toLowerCase(),{name,location:data.sources[i].location}]]));
  for (const id of ['from','to']) attachAddressSuggestions(el(id),presets);
  if(window.L){
    map=L.map('map',{scrollWheelZoom:false,zoomSnap:0.25,maxZoom:19,minZoom:2});
    map.on('contextmenu', event => {
      if(el('form').hidden || el('form').querySelector('[type=submit]').disabled)return;
      const {lat,lng}=event.latlng;
      const name=lat.toFixed(5)+', '+lng.toFixed(5);
      const menu=document.createElement('div');
      menu.className='map-menu';
      for(const [id,label] of [['from','Indulás innen'],['to','Érkezés ide']]){
        const button=document.createElement('button');
        button.type='button';
        button.textContent=label;
        button.onclick=()=>{
          presets.set(name,{name,location:[lng,lat]});
          el(id).value=name;
          map.closePopup();
          el('form').requestSubmit(el('form').querySelector('[type=submit]'));
        };
        menu.append(button);
      }
      L.popup().setLatLng(event.latlng).setContent(menu).openOn(map);
    });
    map.whenReady(() => {
      const fallback = () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(map);
      if (!L.maplibreGL) return fallback();
      const background = L.maplibreGL({
        style:'https://tiles.openfreemap.org/styles/positron',
        interactive:false, pane:'tilePane',
        attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      });
      try {
        background.addTo(map);
      } catch {
        if (map.hasLayer(background)) {
          try { map.removeLayer(background); } catch { /* WebGL initialization was incomplete. */ }
        }
        fallback();
      }
    });
    const ringPane = map.createPane('ringNetwork');
    ringPane.style.zIndex = 440;
    ringPane.style.pointerEvents = 'none';
    const style = {pane:'ringNetwork',interactive:false,opacity:1,lineCap:'butt'};
    const existing = L.polyline(await json('m0-existing.json'),{...style,color:'#171717',weight:2.5}).addTo(map);
    plannedRing = L.polyline([],{...style,color:'#141414',weight:3,dashArray:'7 6'}).addTo(map);
    el('ringOverview').onclick = () => {
      map.fitBounds(existing.getBounds().extend(plannedRing.getBounds()),{padding:[35,40]});
    };
    layer=L.layerGroup().addTo(map);
    junctionLayer=L.layerGroup().addTo(map);
    setupReachMap();
    new ResizeObserver(() => map.invalidateSize()).observe(el('map'));
  } else el('map').textContent='A térkép betöltéséhez internetkapcsolat szükséges.';
  el('vehicle').onchange=()=>{
    const i=el('vehicle').selectedIndex,unit=i===3?'kWh':'l';
    el('usage').value=[7,5.5,4.7,18][i];el('price').value=[620,635,620,70][i];
    el('usageLabel').textContent='Fogyasztás ('+unit+'/100 km)';
    el('priceLabel').textContent='Egységár (Ft/'+unit+')';
  };
  for(const id of ['traffic','speedCap']){
    el(id).onchange=()=>{
      if(!el('form').reportValidity())return;
      currentTraffic=departureModel(el('traffic').value);
      if(fastest(0,1).every(edge=>edge.planned || geometry[edge.a+'-'+edge.b]))render();
      else el('form').requestSubmit();
    };
  }
  el('alignment').onchange=()=>el('form').requestSubmit();
  el('swap').onclick = () => {
    const start = el('from'), end = el('to');
    [start.value,end.value] = [end.value,start.value];
  };
  el('form').onsubmit=async e=>{
    e.preventDefault();
    const button=e.target.querySelector('[type=submit]');
    if(button.disabled)return;
    button.disabled=true;
    for(const id of ['traffic','speedCap','alignment','reachMode'])el(id).disabled=true;
    el('status').textContent='Címek és útvonalak keresése…';
    try{
      if(el('traffic').value==='now')await refreshObservation();
      currentTraffic=departureModel(el('traffic').value);
      const queries=['from','to'].map(id=>el(id).value.trim().toLowerCase());
      const places=[];
      for(const query of queries){
        if(!query)throw Error('Adj meg egy címet.');
        if(!presets.has(query)){
          await new Promise(resolve=>setTimeout(resolve,1100));
          const params=new URLSearchParams({q:query,countrycodes:'hu',format:'jsonv2',limit:'1'});
          const [hit]=await json('https://nominatim.openstreetmap.org/search?'+params);
          if(!hit)throw Error('A cím nem található: '+query);
          presets.set(query,{name:hit.display_name,location:[+hit.lon,+hit.lat]});
        }
        places.push(presets.get(query));
      }
      if(String(places[0].location)===String(places[1].location))throw Error('Válassz két különböző címet.');
      const nextCorridor=makeCorridor(el('alignment').value,endpoints);
      const coords=[...places,...nextCorridor.junctions].map(p=>p.location.join(','));
      const base='https://router.project-osrm.org/';
      const matrix=await json(base+'table/v1/driving/'+coords.join(';')+'?annotations=distance,duration');
      if(matrix.code!=='Ok'||matrix.durations.some(row=>row.includes(null)))throw Error('Nincs összefüggő autós útvonal.');
      const previous={data,geometry,corridor,names:[...names]};
      try{
        data=matrix;geometry={};corridor=nextCorridor;
        names.splice(0,names.length,...places.map(p=>p.name),...corridor.junctions.map(j=>j.name));
        for(const edge of [road(0,1),...fastest(0,1)]){
          const key=edge.a+'-'+edge.b;
          if(edge.planned||geometry[key])continue;
          const route=await json(base+'route/v1/driving/'+coords[edge.a]+';'+coords[edge.b]+'?overview=simplified&geometries=geojson');
          geometry[key]=route.routes[0].geometry.coordinates;
        }
        const annualMinutes=render(0,1);
        if(e.submitter?.type==='submit') recordImpact(annualMinutes);
      }catch(error){data=previous.data;geometry=previous.geometry;corridor=previous.corridor;names.splice(0,names.length,...previous.names);throw error;}
    }catch(error){el('alignment').value=corridor.key;el('status').textContent=error.message.startsWith('A cím')||error.message.startsWith('Válassz')?error.message:'A tervezés sikertelen. Ellenőrizd a címeket, majd próbáld újra.';}
    finally{button.disabled=false;for(const id of ['traffic','speedCap','alignment','reachMode'])el(id).disabled=false;}
  };
  document.querySelector('a[href="#method"]').onclick=()=>el('method').open=true;
  render();
}
init().catch(()=>{el('status').textContent='Az útvonaladatok betöltése sikertelen. Frissítsd az oldalt.';});
