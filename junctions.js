// Segment index and approximate road crossing [index, longitude, latitude].
const crossings = {
  "A": {
    "1103": [
      21,
      18.901321,
      47.523134
    ],
    "1102": [
      26,
      18.906007,
      47.504762
    ],
    "11104": [
      14,
      18.930165,
      47.5526
    ]
  },
  "B": {
    "1103": [
      21,
      18.905151,
      47.521665
    ],
    "1102": [
      25,
      18.90849,
      47.505169
    ],
    "11104": [
      11,
      18.915126,
      47.562934
    ]
  },
  "C": {
    "1103": [
      26,
      18.901321,
      47.523134
    ],
    "1102": [
      31,
      18.906007,
      47.504762
    ],
    "11104": [
      14,
      18.930165,
      47.5526
    ]
  },
  "D": {
    "1103": [
      21,
      18.900989,
      47.523253
    ],
    "1102": [
      27,
      18.898798,
      47.503274
    ]
  }
};

const budakesziPlan = 'https://varoshaza.budakeszi.hu/wp-content/uploads/2015/01/414-hatmellekletHESz.pdf#page=51';
const remeteszolosPlan = 'https://remeteszolos.hu/wp-content/uploads/file/2016_telep%C3%BCl%C3%A9srendezesi_eszkozok/1413_remetetszolos_tszt_leiro-2016-11ho.pdf#page=16';
const roadNames = {'1103':'Telki út','1102':'Pátyi út','11104':'Nagykovácsi út'};

function makeCorridor(key, endpoints) {
  const north = alignments.north.slice();
  north[0] = endpoints[0].location;
  north[north.length-1] = endpoints[1].location;
  const trace = [...north];
  const junctions = endpoints.map((p,i)=>({
    location:p.location, name:['Budakalász · 11. sz. főút','Solymár · 10. sz. főút','M1–M0'][i],
    index:[0,north.length-1,0][i], access:0
  }));
  const west = alignments[key];
  for(let i=0;i<west.length-1;i++){
    for(const [ref,[segment,lon,lat]] of Object.entries(crossings[key])){
      if(segment!==i) continue;
      const location=[lon,lat];
      const indirect=ref==='11104' && key!=='A';
      junctions.push({location,name:roadNames[ref]+' · '+ref,index:trace.length,
        access:indirect?2:0,source:ref==='11104'?remeteszolosPlan:budakesziPlan});
      trace.push(location);
    }
    trace.push(i===west.length-2?endpoints[2].location:west[i+1]);
  }
  junctions[2].index=trace.length-1;
  const distances=[0];
  for(let i=1;i<trace.length;i++){
    const [lon,lat]=trace[i], [prevLon,prevLat]=trace[i-1];
    distances.push(distances[i-1]+Math.hypot((lon-prevLon)*Math.cos((lat+prevLat)*Math.PI/360),lat-prevLat));
  }
  const split=distances[north.length-1];
  for(const j of junctions) j.km=j.index===0?0:8.041+(distances[j.index]-split)*westernKm[key]/(distances.at(-1)-split);
  // Local junctions stay accessible. Through traffic joins the correct one-way carriageway.
  const connections = [
    {terminal:0, direction:'in', location:[19.069209,47.611969]},
    {terminal:0, direction:'out', location:[19.069132,47.611763]},
    {terminal:2, direction:'in', location:[18.878499,47.460371]},
    {terminal:2, direction:'out', location:[18.878778,47.458897]}
  ];
  for(const connection of connections){
    const terminal=junctions[connection.terminal];
    const [lon,lat]=connection.location;
    const linkKm=111.2*Math.hypot((lon-terminal.location[0])*Math.cos(lat*Math.PI/180),lat-terminal.location[1]);
    junctions.push({...terminal,...connection,linkKm,name:terminal.name+' � M0'});
  }
  return {key,junctions,trace};
}

// Include the estimated connector time only when entering or leaving the motorway.
function motorwayLeg(corridor,entry,exit,speed){
  const a=corridor.junctions[entry], b=corridor.junctions[exit];
  if(a.direction==='out' || b.direction==='in' || a.index===b.index) return {km:Infinity,min:Infinity};
  const mainKm=Math.abs(a.km-b.km)+(a.linkKm||0)+(b.linkKm||0);
  const accessMinutes=a.access+b.access;
  return {km:mainKm+accessMinutes*40/60,min:mainKm*60/speed+accessMinutes};
}
