function setupReachMap() {
  const panel = el('reachPanel');
  const limits = el('reachBudget');
  const zones = L.featureGroup();
  const marker = L.layerGroup();
  let previousCorridor;
  let clickedPoint, origin, request, approaches;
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
    if (!clickedPoint) return;
    if(previousCorridor!==corridor){approaches=null;previousCorridor=corridor;}
    const exits=corridor.junctions.map(({location:[lon,lat]})=>({lat,lon}));
    const budget = Number(limits.querySelector(':checked').value);
    try {
      if (!origin) {
        el('reachStatus').textContent = 'A legközelebbi autóval járható út keresése…';
        const url = 'https://router.project-osrm.org/nearest/v1/driving/'+clickedPoint.lng+','+clickedPoint.lat;
        const response = await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
        if (!response.ok) throw Error('Road lookup failed');
        const result = await response.json();
        const [lon,lat] = result.waypoints?.[0]?.location || [];
        signal.throwIfAborted();
        if (result.code !== 'Ok' || !Number.isFinite(lat) || !Number.isFinite(lon)) throw Error('No road found');
        origin = {lat,lon};
        L.marker([lat,lon],{icon:L.divIcon({className:'pin',html:'A',iconSize:[30,30]}),title:'Indulási pont'}).addTo(marker);
      }
      el('reachStatus').textContent = 'Az elérhető terület számítása…';
      const current = await contour(origin,budget,traffic.roadTime,signal);
      if (!approaches) {
        const matrix = await load('sources_to_targets',{sources:[origin],targets:exits},signal);
        signal.throwIfAborted();
        approaches = matrix.sources_to_targets[0].map(cell=>Number.isFinite(cell.time)?cell.time/60:Infinity);
      }
      const speed = Math.min(Number(el('speedCap').value),traffic.easternSpeed);
      const extensions = [];
      for (let exit=0;exit<exits.length;exit++) {
        if(corridor.junctions[exit].direction==='in') continue;
        const direct = approaches[exit]*traffic.roadTime;
        const arrival = Math.min(...approaches.map((minutes,entry)=>
          minutes*traffic.roadTime+motorwayLeg(corridor,entry,exit,speed).min));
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
      el('reachStatus').textContent = origin ? 'A számítás sikertelen. Próbáld újra, vagy válassz egy közeli utat.' : 'Nem sikerült autóval járható utat keresni. Próbáld újra, vagy kattints egy útra.';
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
    clickedPoint = event.latlng;
    origin = null;
    approaches = null;
    marker.clearLayers();
    calculate();
  });
}
