import {LOCATION_FIELDS as fields,clean,escapeHtml as esc,locationKey,physicalLocation,parseDisplay,jsonRequest} from './location-fields.js';
import {Camera} from './camera.js?v=1.4.3';
const $=id=>document.getElementById(id),camera=new Camera();let rows=[],searchTerm='',generation=0,controller=null,pending=0;
function status(message,tone=''){ $('status').textContent=message;$('status').className=`status ${tone}`; }
const values=row=>fields.map(f=>physicalLocation(row[f.current])).filter(Boolean);
const results = $('results'), select = $('locationSelect');
const cards = new Map();
const collator = new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});

function refreshCounts() {
  const selected = select.value, needle = locationKey(searchTerm);
  const counts = new Map();
  let count=0, stock=0, lod1=0, lod2=0;
  for (const v of rows) {
    const codes = new Map();
    for (const code of values(v)) {
      const key = locationKey(code);
      if (key && key.includes(needle)) codes.set(key,code);
    }
    for (const [key,code] of codes) {
      if (!counts.has(key)) counts.set(key,{code,count:0});
      counts.get(key).count++;
    }
    if (selected && !codes.has(selected)) continue;
    count++;
    stock += Number(v.stock || 0);
    if (parseDisplay(v.currentDisplayLoc).lod) lod1++;
    if (parseDisplay(v.currentDisplayLoc2).lod) lod2++;
  }
  // Keep an emptied selection until the user chooses another location.
  if (selected && !counts.has(selected)) counts.set(selected,{code:selected,count:0});
  select.innerHTML = `<option value="">All matches (${rows.length} variants)</option>` +
    [...counts].sort((a,b)=>collator.compare(a[1].code,b[1].code))
      .map(([key,x])=>`<option value="${esc(key)}">${esc(x.code)} (${x.count})</option>`).join('');
  select.value = selected;
  $('locationPicker').hidden = !counts.size;
  $('summary').innerHTML = `<span class="pill">SEARCH: ${esc(searchTerm)}</span>
    <span class="pill">SHOWN: ${count}</span><span class="pill stock">TOTAL SHOPIFY STOCK: ${stock}</span>
    <span class="pill lod">LOD 1: ${lod1}</span><span class="pill lod">LOD 2: ${lod2}</span>`;
  $('noMatches').hidden = count > 0;
}

function matchesFilter(v) {
  return !select.value || values(v).some(code=>locationKey(code)===select.value);
}

function locationInfo(v) {
  return (v.matches||[]).map(x=>`<span class="pill">${esc(x)}</span>`).join('') +
    fields.map(f=>`<div class="hint">${f.label}: ${esc(v[f.current]||'BLANK')}</div>`).join('');
}

function expand(card,v) {
  const codes = [...new Set([...(v.barcodes||[]),v.barcode].map(clean).filter(Boolean))];
  card.insertAdjacentHTML('beforeend',`
    <div class="pills"><span class="pill stock">Stock: ${Number(v.stock||0)}</span>
    <span class="pill">SKU: ${esc(v.sku)}</span>
    ${codes.map((code,i)=>`<span class="pill">${i?'ALT '+(i+1):'PRIMARY'}: ${esc(code)}</span>`).join('')}</div>
    <div class="locations">Matched: <span>${locationInfo(v)}</span></div>
    <div class="edit-box" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));min-width:0">
    ${fields.map(f=>`<label>${f.label}<input style="font-size:16px;min-height:44px" data-field="${f.name}" value="${esc(v[f.current])}" autocomplete="off"></label>`).join('')}
    <button class="save-row-btn" style="align-self:end" type="button">Save row</button></div>
    <div class="hint">Only this variant. Blank boxes are skipped. Use Product Locations to clear a field.</div>
    <div role="status" hidden></div>`);
  card.querySelector('button').onclick = ()=>saveRow(card,v);
}

function render() {
  cards.clear();
  results.innerHTML = '<div id="noMatches" class="empty">No variants match this location selection.</div>';
  const fragment = document.createDocumentFragment();
  for (const v of rows) {
    const card = document.createElement('details');
    card.style.cssText = 'border-top:1px solid var(--line);overflow-wrap:anywhere';
    card.innerHTML = `<summary style="cursor:pointer;padding:12px 0;color:var(--green)">
      <strong>${esc(v.productTitle||v.title||v.sku)}</strong>${v.variantTitle?' · '+esc(v.variantTitle):''}</summary>`;
    card.ontoggle = ()=>{if (card.open && !card.querySelector('button')) expand(card,v);};
    cards.set(v.id,card);
    fragment.append(card);
  }
  results.append(fragment);
  refreshCounts();
}

function setPending(delta) {
  pending += delta;
  // Only prevent actions that would discard an in-flight editor.
  for (const id of ['lookupBtn','scanLocation','clearBtn']) $(id).disabled = pending>0;
}

async function saveRow(card,v) {
  const button = card.querySelector('button');
  if (button.disabled) return;
  const note = card.querySelector('[role=status]');
  function report(message,tone) {
    note.hidden = false;
    note.className = 'status '+tone;
    note.textContent = message;
    status(message,tone);
  }
  const jobs = fields.map(f=>({f,value:clean(card.querySelector(`[data-field="${f.name}"]`).value)}))
    .filter(({f,value})=>value && value!==clean(v[f.current]));
  if (!jobs.length) return report('No changed, non-blank locations.','warn');
  setPending(1);
  const controls = card.querySelectorAll('input,button');
  controls.forEach(el=>el.disabled=true);
  button.textContent='Saving…';
  report(`Saving ${v.sku}…`,'busy');
  const saved=[];
  let failure='';
  try {
    for (const {f,value} of jobs) {
      const request = new AbortController();
      const timer = setTimeout(()=>request.abort(),30000);
      try {
        const data = await jsonRequest(f.endpoint,{variantId:v.id,[f.valueKey]:value},{signal:request.signal});
        v[f.current] = data.value ?? value;
        saved.push(f.label);
      } finally { clearTimeout(timer); }
    }
  } catch (e) {
    failure = e.name==='AbortError' ? 'Save timed out. Check Shopify before retrying.' : e.message;
  } finally {
    controls.forEach(el=>el.disabled=false);
    button.textContent='Save row';
    setPending(-1);
  }
  if (saved.length) {
    const needle = locationKey(searchTerm);
    v.matches = fields.filter(f=>{
      const key = locationKey(v[f.current]);
      return key && key.includes(needle);
    }).map(f=>f.match);
    card.querySelector('.locations').innerHTML = 'Matched: '+locationInfo(v);
    // Keep a partially saved editor accessible for retries, even after moving away.
    if (!failure) {
      if (!v.matches.length) {
        rows = rows.filter(x=>x!==v);
        cards.delete(v.id);
        card.remove();
      } else card.hidden = !matchesFilter(v);
    }
    refreshCounts();
  }
  const message = saved.length ? `Saved ${saved.join(' + ')} for ${v.sku}. ` : '';
  report(message + (failure || (card.hidden || !card.isConnected ? 'Moved out of this view.' : '✓')),failure?'error':'ok');
}

select.onchange = ()=>{
  for (const v of rows) cards.get(v.id).hidden = !matchesFilter(v);
  refreshCounts();
};
async function search(){if(pending)return;const term=clean($('locationInput').value);if(!term)return status('Enter a location.','error');const token=++generation;controller?.abort();controller=new AbortController();cards.clear();select.innerHTML='';rows=[];searchTerm=term;$('locationPicker').hidden=true;$('results').innerHTML='<div class="empty">Loading…</div>';status('Searching all four variant location fields…','busy');try{const data=await jsonRequest('/lookup-location',{location:term},{signal:controller.signal});if(token!==generation)return;rows=Array.isArray(data.rows)?data.rows:[];searchTerm=data.location||term;render();status(`${rows.length} variants matching ${searchTerm}.`,'ok');}catch(e){if(token!==generation||e.name==='AbortError')return;status(e.message,'error');$('results').innerHTML='<div class="empty">Lookup failed.</div>';}}
$('locationSearchForm').onsubmit=e=>{e.preventDefault();search();};$('scanLocation').onclick=async()=>{if(pending)return;try{await camera.start($('locationScanner'),text=>{$('locationInput').value=clean(text);return search();});}catch(e){status(e.message,'error');}};$('clearBtn').onclick=()=>{if(pending)return;generation++;controller?.abort();camera.stop();cards.clear();select.innerHTML='';rows=[];searchTerm='';$('locationInput').value='';$('summary').innerHTML='';$('locationSelect').innerHTML='';$('locationPicker').hidden=true;$('results').innerHTML='<div class="empty">Search a location to see its variants.</div>';status('Ready.');};
