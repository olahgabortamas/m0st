function setupReachMap(junctions) {
  const panel = el('reachPanel');
  const limits = el('reachBudget');
  const zones = L.featureGroup();
  const marker = L.layerGroup();
  const exits = junctions.map(({location:[lon,lat]}) => ({lat,lon}));
  let origin, request, approaches;
  let previousView;

  async function load(endpoint, params, signal) {
    const url = new URL(endpoint, 'https://valhalla1.openstreetmap.de/');
    url.searchParams.set('json', JSON.stringify({...params,costing:'auto'}));
    const response = await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
    if (!response.ok) throw Error('Route service unavailable');
    return response.json();
  }

  async function contour(location, budget, factor, signal) {
    const time = Math.max(0.1, Math.floor(10*budget/factor)/10);
    const result = await load('isochrone',{locations:[location],contours:[{time}],polygons:true,denoise:0.25},signal);
    const polygons = result.features.filter(f=>['Polygon','MultiPolygon'].includes(f.geometry.type));
    if (!polygons.length) throw Error('No reachable roads');
    return polygonClipping.union(...polygons.map(f=>f.geometry.coordinates));
  }

  function paint(coords,color,caption) {
    if (!coords.length) return;
    L.geoJSON({type:'MultiPolygon',coordinates:coords},{
      style:{color,weight:2,fillOpacity:0.30},bubblingMouseEvents:true
    }).bindTooltip(caption,{sticky:true}).addTo(zones);
  }

  async function calculate() {
    request?.abort();
    request = new AbortController();
    const {signal} = request;
    zones.clearLayers();
    el('retryReach').hidden = true;
    const traffic = departureModel(el('traffic').value);
    el('reachConditions').textContent = traffic.label+' · Nyomvonal: '+el('alignment').value;
    if (!origin) return;
    const budget = Number(limits.querySelector(':checked').value);
    el('reachStatus').textContent = 'Az elérhető terület számítása…';
    try {
      const current = await contour(origin,budget,traffic.roadTime,signal);
      if (!approaches) {
        const matrix = await load('sources_to_targets',{sources:[origin],targets:exits},signal);
        signal.throwIfAborted();
        approaches = matrix.sources_to_targets[0].map(cell=>Number.isFinite(cell.time)?cell.time/60:Infinity);
      }
      const speed = Math.min(Number(el('speedCap').value),traffic.easternSpeed);
      const west = westernKm[el('alignment').value];
      const chainKm = [0,8.041,8.041+west];
      const extensions = [];
      for (let exit=0;exit<exits.length;exit++) {
        const direct = approaches[exit]*traffic.roadTime;
        const arrival = Math.min(...approaches.map((minutes,entry)=>
          minutes*traffic.roadTime+Math.abs(chainKm[entry]-chainKm[exit])/speed*60));
        if (arrival < direct && budget-arrival >= 0.2) {
          extensions.push(await contour(exits[exit],budget-arrival,traffic.roadTime,signal));
        }
      }
      signal.throwIfAborted();
      const extra = extensions.length ? polygonClipping.difference(polygonClipping.union(...extensions),current) : [];
      paint(current,'#555555','Ma is elérhető');
      paint(extra,'#ff571d','A tervezett M0-val elérhető');
      map.fitBounds(zones.getBounds().extend([origin.lat,origin.lon]),{padding:[30,35],maxZoom:13});
      el('reachStatus').textContent = extra.length
        ? 'A narancssárga területekre a tervezett M0-val érnél oda '+budget+' percen belül.'
        : 'Ennél az indulási pontnál a modell nem mutat további területet '+budget+' percen belül.';
    } catch (error) {
      if (signal.aborted) return;
      el('reachStatus').textContent = 'A számítás sikertelen. Próbáld újra, vagy válassz egy közeli utat.';
      el('retryReach').hidden = false;
    }
  }

  function changeView(reach) {
    if (reach === !panel.hidden) return;
    request?.abort();
    panel.hidden = !reach;
    for (const id of ['form','results']) el(id).hidden = reach;
    document.querySelector('.mapcard').classList.toggle('reach-active',reach);
    document.querySelector('.reach-key').hidden = !reach;
    el('reachMode').setAttribute('aria-pressed',String(reach));
    el('tripMode').setAttribute('aria-pressed',String(!reach));
    map.closePopup();
    if (reach) {
      previousView = [map.getCenter(),map.getZoom()];
      layer.remove();
      zones.addTo(map);
      marker.addTo(map);
      calculate();
    } else {
      zones.remove(); marker.remove(); layer.addTo(map);
      map.setView(...previousView);
    }
    map.invalidateSize();
  }
  el('reachMode').onclick = () => changeView(true);
  el('tripMode').onclick = () => changeView(false);
  document.querySelector('a[href="#results"]').addEventListener('click',()=>changeView(false));
  limits.onchange = calculate;
  el('retryReach').onclick = calculate;
  map.on('click',event=>{
    if (panel.hidden) return;
    const {lat,lng} = event.latlng;
    origin = {lat,lon:lng};
    approaches = null;
    marker.clearLayers();
    L.marker([lat,lng],{icon:L.divIcon({className:'pin',html:'A',iconSize:[30,30]}),title:'Indulási pont'}).addTo(marker);
    calculate();
  });
}
