function attachAddressSuggestions(input, places) {
  const box = document.createElement('div');
  box.className = 'address-box';
  input.parentElement.after(box);
  const list = document.createElement('div');
  list.className = 'suggestions';
  list.id = input.id + '-options';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  box.append(list);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.autocomplete = 'off';
  let timer, active, controller;
  function close() {
    clearTimeout(timer);
    controller?.abort();
    active = -1;
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  close();
  function select(option) {
    input.value = option.textContent;
    close();
  }
  input.addEventListener('blur', close);
  input.addEventListener('input', () => {
    close();
    const query = input.value.trim();
    if (query.length < 3) return;
    timer = setTimeout(async () => {
      controller = new AbortController();
      const params = new URLSearchParams({q:query,limit:8,lat:47.54,lon:19.0});
      try {
        const response = await fetch('https://photon.komoot.io/api/?'+params,{signal:controller.signal});
        if (!response.ok) return;
        const {features} = await response.json();
        if (input.value.trim() !== query || document.activeElement !== input) return;
        list.replaceChildren();
        const seen = new Set();
        for (const feature of features) {
          const p = feature.properties;
          if (p.countrycode?.toUpperCase() !== 'HU') continue;
          const street = [p.street || p.name,p.housenumber].filter(Boolean).join(' ');
          const label = [...new Set([p.city,street].filter(Boolean))].join(', ');
          if (!label || seen.has(label)) continue;
          seen.add(label);
          places.set(label.toLowerCase(),{name:label,location:feature.geometry.coordinates});
          const option = document.createElement('div');
          option.id = list.id+'-'+seen.size;
          option.setAttribute('role','option');
          option.textContent = label;
          option.onmousedown = e => e.preventDefault();
          option.onclick = () => select(option);
          list.append(option);
        }
        list.hidden = !list.childElementCount;
        input.setAttribute('aria-expanded',String(!list.hidden));
      } catch { /* The full address can still be submitted. */ }
    },450);
  });
  input.addEventListener('keydown', e => {
    if (list.hidden) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Enter' && active >= 0) {
      e.preventDefault(); select(list.children[active]); return;
    }
    if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const n = list.childElementCount;
    active = active < 0 ? (e.key === 'ArrowDown' ? 0 : n-1) : (active+n+(e.key === 'ArrowDown'?1:-1))%n;
    for (const option of list.children) option.setAttribute('aria-selected',String(option === list.children[active]));
    input.setAttribute('aria-activedescendant',list.children[active].id);
    list.children[active].scrollIntoView({block:'nearest'});
  });
}
