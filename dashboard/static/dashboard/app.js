const $ = id => document.getElementById(id);
const number = n => n == null ? "—" : n.toLocaleString("en-US");
const money = n => n == null ? "—" : n.toLocaleString("en-US", {style:"currency", currency:"USD"});
const percent = n => n == null ? "—" : n.toFixed(2) + "%";
const day = d => new Date(d + "T00:00:00").toLocaleDateString("en-GB", {day:"numeric",month:"short"});
const fields = {service:"Service",region:"Region",requests:"Requests",errors:"Errors",rate:"Error rate",peak_p95:"Peak daily P95",cost:"Cost (USD)"};
const format = {rate:percent,cost:money,peak_p95:n=>n == null ? "—" : number(n)+" ms"};
let data, trend, cost, pending, sort = "requests", direction = -1;

function cell(parent, tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

function table() {
  $("columns").replaceChildren();
  $("rows").replaceChildren();
  for (const [key,label] of Object.entries(fields)) {
    const th = cell($("columns"), "th", "");
    if (key === sort) th.setAttribute("aria-sort",direction > 0 ? "ascending" : "descending");
    cell(th,"button",label + (key === sort ? (direction > 0 ? " ↑" : " ↓") : " ↕")).onclick = () => {
      direction = key === sort ? -direction : 1;
      sort = key;
      table();
    };
  }
  const query = $("search").value.trim().toLowerCase();
  const rows = data.breakdown.filter(r => (r.service+" "+r.region).includes(query));
  rows.sort((a,b) => {
    const x = a[sort], y = b[sort];
    if (x == null || y == null) return (x == null) - (y == null);
    return direction * (typeof x === "string" ? x.localeCompare(y) : x-y);
  });
  for (const row of rows) {
    const tr = cell($("rows"),"tr","");
    for (const key of Object.keys(fields)) cell(tr,"td",(format[key] || number)(row[key]));
  }
  if (!rows.length) cell(cell($("rows"),"tr",""),"td","No matching services").colSpan = 7;
}

function chart(id,labels,values,display,bar=false) {
  const ctx = $(id).getContext("2d");
  const fill = ctx.createLinearGradient(0,0,0,250);
  fill.addColorStop(0,"#0aa59940");
  fill.addColorStop(1,"#0aa59901");
  return new Chart(ctx,{
    type:bar?"bar":"line",
    data:{labels,datasets:[{data:values,borderColor:"#008b80",backgroundColor:bar?"#5271db":fill,
      borderRadius:5,maxBarThickness:16,borderWidth:bar?0:2.5,fill:!bar,tension:0.22,
      pointRadius:values.length>15?2:4,pointBackgroundColor:"#008b80"}]},
    options:{responsive:true,maintainAspectRatio:false,animation:false,indexAxis:bar?"y":"x",
      interaction:{intersect:false,mode:"index"},
      plugins:{legend:{display:false},tooltip:{callbacks:{label:item=>display(item.raw)}}},
      scales:{
        [bar?"y":"x"]:{grid:{display:false},ticks:{maxRotation:0,maxTicksLimit:8}},
        [bar?"x":"y"]:{beginAtZero:true,border:{display:false},grid:{color:"#edf1f6"},
          ticks:{maxTicksLimit:6,callback:v=>bar?"$"+number(v):display(v)}}
      }}
  });
}

function traffic() {
  trend?.destroy();
  const key = $("metric").value;
  trend = chart("trend",data.daily.map(r=>day(r.date)),data.daily.map(r=>r[key]??null),format[key]||number);
}

function render() {
  const total = data.total;
  $("cards").replaceChildren();
  for (const [label,value,color,path] of [
    ["Total requests",number(total.requests),"#315bd0","M3 12h5l3-9 4 18 3-9h3"],
    ["Total errors",number(total.errors),"#d65046","M12 3L2 21h20z M12 10v4m0 3v1"],
    ["Error rate",percent(total.rate),"#8950c8","M5 19L19 5M8 6a2 2 0 1 0 0 .1M20 18a2 2 0 1 0 0 .1"],
    ["Total cost",money(total.cost),"#008873","M12 2v20M18 7C18 2 6 3 6 8s12 3 12 8-12 6-12 1"]
  ]) {
    const card = cell($("cards"),"article","");
    card.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke-width="2" style="--ink:${color};--bg:${color}15"><path d="${path}"/></svg>`;
    cell(card,"p",label);
    cell(card,"b",value);
  }
  traffic();
  const ranked = [...data.breakdown].sort((a,b)=>b.cost-a.cost);
  cost?.destroy();
  cost = chart("cost",ranked.map(r=>r.service),ranked.map(r=>r.cost),money,true);
  $("insights").replaceChildren();
  cell($("insights"),"b","Highlights");
  const worst = [...ranked].sort((a,b)=>b.rate-a.rate)[0];
  const peak = [...data.daily].sort((a,b)=>(b.requests||0)-(a.requests||0))[0];
  cell($("insights"),"span",`Peak traffic on ${day(peak.date)} (${number(peak.requests)} requests).`);
  if (ranked.length > 1) {
    cell($("insights"),"span",`Highest error rate: ${worst.service} (${percent(worst.rate)}).`);
    cell($("insights"),"span",`Highest cost: ${ranked[0].service} (${money(ranked[0].cost)}).`);
  }
  table();
}

async function load() {
  pending?.abort();
  pending = new AbortController();
  const params = new URLSearchParams({service:$("service").value,start:$("start").value,end:$("end").value});
  $("status").textContent = "Loading usage data…";
  $("results").hidden = $("quality").hidden = true;
  try {
    const response = await fetch("/api/dashboard/?"+params,{signal:pending.signal});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (!data) {
      for (const name of result.services) $("service").add(new Option(name,name));
      for (const input of [$("start"),$("end")]) {
        input.min = result.min;
        input.max = result.max;
      }
    }
    data = result;
    $("start").value ||= data.min;
    $("end").value ||= data.max;
    $("period").textContent = day($("start").value)+" – "+day($("end").value)+" "+data.max.slice(0,4)+" · "+($("service").value || data.services.length+" services");
    $("quality").hidden = false;
    $("quality").querySelector("summary").textContent = "Data quality · "+data.issues.length+" notes";
    const list = $("quality").querySelector("ul");
    list.replaceChildren();
    data.issues.forEach(issue=>cell(list,"li",issue));
    $("status").textContent = data.breakdown.length ? "" : "No records for this selection.";
    if (data.breakdown.length) {
      $("results").hidden = false;
      render();
    }
  } catch (error) {
    if (error.name !== "AbortError") $("status").textContent = error.message || "Unable to load dashboard.";
  }
}
$("filters").onsubmit = e=>e.preventDefault();
$("filters").onchange = load;
$("metric").onchange = traffic;
$("search").oninput = table;
$("reset").onclick = () => {
  $("filters").reset();
  $("search").value = "";
  $("metric").value = "requests";
  load();
};
load();
