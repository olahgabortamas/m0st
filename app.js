const names = ['Szentendre','Budaörs','Budakalász','Solymár térsége','Biatorbágy térsége','Budakeszi','Budapest belváros'];
const el = id => document.getElementById(id);
const fmt = value => value.toLocaleString('hu-HU',{maximumFractionDigits:1});
let data, geometry, map, layer;
function road(a,b) {
  return {a,b,km:data.distances[a][b]/1000,min:data.durations[a][b]/60};
}
function fastest(a,b) {
  const best = names.map(()=>Infinity), paths = names.map(()=>[]), done = new Set();
  best[a]=0;
  while (!done.has(b)) {
    const u = names.map((_,i)=>i).filter(i=>!done.has(i)).sort((i,j)=>best[i]-best[j])[0];
    done.add(u);
    const edges = names.map((_,i)=>road(u,i));
    for (const [i,j,km] of [[2,3,8.041],[3,4,18]]) {
      if(u===i || u===j) edges.push({a:u,b:u===i?j:i,km,min:km/90*60,planned:true});
    }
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
function line(edge){return edge.planned?[point(edge.a),point(edge.b)]:geometry[edge.a+'-'+edge.b].map(p=>[p[1],p[0]]);}
function draw(a,b,path){
  if(!map)return;
  layer.clearLayers();
  for(const [i,j] of [[2,3],[3,4]]) L.polyline([point(i),point(j)],{color:'#ac6627',weight:4,dashArray:'6 7'}).addTo(layer);
  const old=line(road(a,b));
  L.polyline(old,{color:'#476cb2',weight:7}).addTo(layer);
  const bounds=L.latLngBounds(old);
  for(const edge of path){
    const coords=line(edge);
    L.polyline(coords,{color:'#197654',weight:4,dashArray:edge.planned?'8 5':null}).addTo(layer);
    bounds.extend(L.latLngBounds(coords));
  }
  for(const [i,label] of [[a,'A'],[b,'B']]) L.marker(point(i),{title:names[i],icon:L.divIcon({className:'pin',html:label,iconSize:[25,25]})}).addTo(layer).bindTooltip(names[i]);
  map.fitBounds(bounds,{padding:[25,25]});
}
function render(){
  const a=+el('from').value,b=+el('to').value;
  if(a===b){el('status').textContent='Válassz két különböző helyet.';return;}
  el('status').textContent='';
  const path=fastest(a,b),old=totals([road(a,b)]),next=totals(path);
  const back=totals([road(b,a)]),nextBack=totals(fastest(b,a));
  const trips=+el('days').value * +el('weeks').value;
  const annual=old.map((v,i)=>(v-next[i]+back[i]-nextBack[i])*trips);
  const units=['perc','km',el('vehicle').selectedIndex===3?'kWh':'l','Ft','kg'];
  const labels=['Menetidő','Távolság','Fogyasztás','Energiaköltség','Kipufogó-CO₂'];
  el('results').innerHTML='<small>ÚTVONAL-ÖSSZEHASONLÍTÁS</small><h2>'+names[a]+' → '+names[b]+'</h2><table><thead><tr><th>Egy út</th><th>Ma</th><th>M0-val</th><th>Megtakarítás</th></tr></thead><tbody>'+old.map((v,i)=>'<tr><th>'+labels[i]+' ('+units[i]+')</th><td>'+fmt(v)+'</td><td>'+fmt(next[i])+'</td><td>'+fmt(v-next[i])+'</td></tr>').join('')+'</tbody></table><h3>Éves megtakarítás · '+trips+' oda-vissza út</h3><div class="numbers">'+annual.map((v,i)=>'<div>'+labels[i]+'<b>'+fmt(i===0?v/60:v)+' '+(i===0?'óra':units[i])+'</b></div>').join('')+'</div>';
  draw(a,b,path);
}
async function init(){
  [data,geometry]=await Promise.all(['routes.json','geometry.json'].map(async url=>(await fetch(url)).json()));
  for(const id of ['from','to'])names.forEach((name,i)=>el(id).add(new Option(name,i)));
  el('to').value=4;
  if(window.L){
    map=L.map('map',{scrollWheelZoom:false});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap">Térképhiba jelzése</a>'}).addTo(map);
    layer=L.layerGroup().addTo(map);
  } else el('map').textContent='A térkép betöltéséhez internetkapcsolat szükséges.';
  el('vehicle').onchange=()=>{
    const i=el('vehicle').selectedIndex,unit=i===3?'kWh':'l';
    el('usage').value=[7,5.5,4.7,18][i];el('price').value=[620,635,620,70][i];
    el('usageLabel').textContent='Fogyasztás ('+unit+'/100 km)';
    el('priceLabel').textContent='Egységár (Ft/'+unit+')';
  };
  el('form').onsubmit=e=>{e.preventDefault();render();};
  document.querySelector('a[href="#method"]').onclick=()=>el('method').open=true;
  render();
}
init().catch(()=>{el('status').textContent='Az útvonaladatok betöltése sikertelen. Frissítsd az oldalt.';});
