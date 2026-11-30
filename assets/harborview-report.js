const SOURCE_REVISION = "c037550bebe0ed9268a248d2f6b15e6b0abb5841";
const CONTINGENCY_USD = 7500000; // Approved reserve documented in source README.
const BASE = "https://raw.githubusercontent.com/calebowen10/water-capital-program-controls/"+SOURCE_REVISION+"/02_data/processed/";
const FILES = {
  status: "evm_project_status.csv",
  programMonth: "evm_program_month.csv",
  projectMonth: "evm_project_month.csv",
  schedule: "schedule_reconciliation_final.csv",
  scenarios: "phase4b_scenario_assumptions.csv",
  wbs: "wbs.csv",
  commitments: "synthetic_commitment_register.csv"
};

if(typeof Chart==="undefined"||typeof Papa==="undefined"){document.getElementById("errorBox").style.display="block";document.getElementById("errorBox").textContent="Required chart or CSV library unavailable. Reload to retry.";document.getElementById("loading").style.display="none";throw new Error("Dashboard dependency unavailable");}
Chart.defaults.font.family = "Segoe UI, Arial, sans-serif";
Chart.defaults.font.size = 11;
Chart.defaults.color = "#404040";
Chart.defaults.animation = false;
Chart.defaults.elements.line.tension = 0;
Chart.defaults.elements.bar.borderRadius = 0;
Chart.defaults.plugins.legend.labels.boxWidth = 12;
Chart.defaults.plugins.legend.labels.boxHeight = 10;
const COLORS = {
  accent:"#008f76", gray:"#9a9a9a", dark:"#252525",
  good:"#008f76", watch:"#c58a42", bad:"#c54b50",
  blue:"#42677c", light:"#e8e4df"
};

let DATA = {};
let dataReady = false;
let charts = {};
let selectedMetric = "CPI";
let selectedProject = "ALL";
let selectedStatus = "ALL";

async function loadData(){
  const entries = await Promise.all(Object.entries(FILES).map(async ([key,file])=>{
    return [key, await fetchCsv(BASE+file,file)];
  }));
  DATA = Object.fromEntries(entries);

  DATA.status = normalizeStatus(DATA.status);

  validateData(DATA);
  DATA.names = {};
  DATA.wbs.forEach(r=>{ if(r.Project_ID && r.Project_Name && !DATA.names[r.Project_ID]) DATA.names[r.Project_ID]=r.Project_Name; });

  document.getElementById("loading").style.display="none";
  document.getElementById("statusDatePill").textContent =
    "Status date: " + (DATA.status.find(d=>d.Project_ID==="PROGRAM")?.Status_Date || "Unavailable");

  buildFilters();
  renderAll();
  dataReady=true;
  document.getElementById("dataHealth").textContent="Source reconciliation passed · "+SOURCE_REVISION.slice(0,8);
}

function projectsBase(){
  return DATA.status.filter(d=>d.Project_ID!=="PROGRAM");
}
function filteredProjects(){
  return selectProjects(DATA.status,selectedProject,selectedStatus);
}
function programRow(){return DATA.status.find(d=>d.Project_ID==="PROGRAM");}
function projectName(id){return DATA.names[id] || id;}
function statusClass(d){
  if(d.CPI==null || d.SPI==null) return "neutral";
  if(d.CPI<.90 || d.SPI<.90) return "bad";
  if(d.CPI<.95 || d.SPI<.95) return "watch";
  return "good";
}
function statusLabel(d){
  const s=statusClass(d);
  return s==="bad"?"Critical":s==="watch"?"Watch":s==="good"?"On / Near Plan":"Not Started";
}
function colorFor(d){
  const s=statusClass(d);
  return s==="bad"?COLORS.bad:s==="watch"?COLORS.watch:s==="good"?COLORS.good:COLORS.gray;
}
function destroyChart(id){ if(charts[id]){charts[id].destroy();delete charts[id];} }

function buildFilters(){
  const gp=document.getElementById("globalProject");
  Object.keys(DATA.names).sort().forEach(id=>{
    const o=document.createElement("option");o.value=id;o.textContent=`${id} — ${DATA.names[id]}`;gp.appendChild(o);
  });
  const statuses=[...new Set(projectsBase().map(d=>d.Scenario_Status))].sort();
  const gs=document.getElementById("globalStatus");
  statuses.forEach(s=>{const o=document.createElement("option");o.value=s;o.textContent=s;gs.appendChild(o)});

  const dp=document.getElementById("detailProject");
  Object.keys(DATA.names).sort().forEach(id=>{
    const o=document.createElement("option");o.value=id;o.textContent=`${id} — ${DATA.names[id]}`;dp.appendChild(o);
  });
  dp.value="P03";
}

function kpi(label,value,badgeText,badgeClass="neutral",foot=""){
 return `<div class="card kpi-card">
   <div class="kpi-title">${label}</div>
   <div class="kpi-value">${value}</div>
   <div class="kpi-foot"><span class="badge ${badgeClass}">${escapeHtml(badgeText)}</span>${foot?`<span>${foot}</span>`:""}</div>
 </div>`;
}

function renderPerformance(){
  const p=programRow();
  const selected = selectedProject==="ALL" ? p : projectsBase().find(d=>d.Project_ID===selectedProject);
  const totalEnvelope = selectedProject==="ALL" ? approvedEnvelope(programRow(),CONTINGENCY_USD) : selected.BAC_USD;
  const headroom = totalEnvelope - selected.EAC_USD;
  const gap = selected.AC_USD - selected.EV_USD;

  document.getElementById("performanceKpis").innerHTML = [
    kpi(selectedProject==="ALL"?"Approved Program":"Project BAC",fmtMoney(totalEnvelope),
        selectedProject==="ALL"?fmtMoney(p.BAC_USD)+" BAC + "+fmtMoney(CONTINGENCY_USD)+" reserve":selected.Scenario_Status,"neutral"),
    kpi("Earned Value",fmtMoney(selected.EV_USD),fmtPct(selected.EV_USD/selected.BAC_USD),"good","of BAC"),
    kpi("Actual Cost",fmtMoney(selected.AC_USD),(gap>=0?"+":"")+fmtMoney(gap)+" vs EV",gap>0?"bad":"good"),
    kpi("Cost Performance",fmtIdx(selected.CPI),selected.CPI==null?"Not started":selected.CPI>=1?"On / ahead":selected.CPI>=.95?"Near plan":selected.CPI>=.9?"Watch":"Critical",statusClass({...selected,SPI:1})),
    kpi("Schedule Performance",fmtIdx(selected.SPI),selected.SPI==null?"Not started":selected.SPI>=1?"On / ahead":selected.SPI>=.95?"Near plan":selected.SPI>=.9?"Watch":"Critical",statusClass({...selected,CPI:1})),
    kpi("Forecast at Completion",fmtMoney(selected.EAC_USD),
        headroom>=0?`${fmtMoney(headroom)} headroom`:`${fmtMoney(Math.abs(headroom))} over`,headroom>=0?"good":"bad")
  ].join("");

  const pts=filteredProjects().filter(d=>d.CPI!=null&&d.SPI!=null).map(d=>({
      x:d.SPI,y:d.CPI,r:Math.max(6,Math.sqrt(d.BAC_USD/1e6)*4),
      id:d.Project_ID,name:projectName(d.Project_ID),bac:d.BAC_USD,color:colorFor(d)
  }));
  destroyChart("performanceScatter");
  charts.performanceScatter=new Chart(document.getElementById("performanceScatter"),{
    type:"bubble",
    data:{datasets:[{data:pts,backgroundColor:pts.map(p=>p.color+"cc"),borderColor:pts.map(p=>p.color),borderWidth:1.5}]},
    options:{
      responsive:true,maintainAspectRatio:false,
      plugins:{
        legend:{display:false},
        tooltip:{callbacks:{label:c=>`${c.raw.id} ${c.raw.name}: CPI ${c.raw.y.toFixed(2)}, SPI ${c.raw.x.toFixed(2)}, BAC ${fmtMoney(c.raw.bac)}`}}
      },
      scales:{
        x:{title:{display:true,text:"Schedule Performance Index (SPI)"},suggestedMin:.76,suggestedMax:1.06,grid:{color:"#e0e0df"}},
        y:{title:{display:true,text:"Cost Performance Index (CPI)"},suggestedMin:.82,suggestedMax:1.07,grid:{color:"#e0e0df"}}
      }
    },
    plugins:[quadrantPlugin]
  });

  const pool=filteredProjects().filter(d=>d.CPI!=null&&d.SPI!=null);
  const best=[...pool].filter(d=>d.CPI!=null).sort((a,b)=>b.CPI-a.CPI)[0];
  const worstCost=[...pool].filter(d=>d.CPI!=null).sort((a,b)=>a.CPI-b.CPI)[0];
  const worstSchedule=[...pool].filter(d=>d.SPI!=null).sort((a,b)=>a.SPI-b.SPI)[0];
  const biggestRisk=[...pool].sort((a,b)=>a.VAC_USD-b.VAC_USD)[0];

  const ig=document.getElementById("insightGrid");
  if(!pool.length){ig.innerHTML="<div class='insight'>No projects match the current filters.</div>";}
  else ig.innerHTML=`
    ${insight("Best Cost Performer",best,"good",`CPI ${fmtIdx(best.CPI)} · ${fmtMoney(best.VAC_USD)} VAC`)}
    ${insight("Worst Cost Performer",worstCost,"bad",`CPI ${fmtIdx(worstCost.CPI)} · ${fmtMoney(worstCost.AC_USD-bestZero(worstCost.EV_USD))} cost gap`)}
    ${insight("Biggest Schedule Risk",worstSchedule,"info",`SPI ${fmtIdx(worstSchedule.SPI)} · ${fmtMoney(worstSchedule.SV_USD)} SV`)}
    ${insight("Biggest Forecast Exposure",biggestRisk,"watch",`EAC ${fmtMoney(biggestRisk.EAC_USD)} · VAC ${fmtMoney(biggestRisk.VAC_USD)}`)}
  `;

  const f=filteredProjects();
  destroyChart("forecastChart");
  charts.forecastChart=new Chart(document.getElementById("forecastChart"),{
    type:"bar",
    data:{
      labels:f.map(d=>d.Project_ID),
      datasets:[
        {label:"BAC",data:f.map(d=>d.BAC_USD),backgroundColor:"#98c9bf"},
        {label:"EAC",data:f.map(d=>d.EAC_USD),backgroundColor:COLORS.accent}
      ]
    },
    options:commonBarOptions("$")
  });

  destroyChart("evmTrendChart");
  const pm=DATA.programMonth;
  charts.evmTrendChart=new Chart(document.getElementById("evmTrendChart"),{
    type:"line",
    data:{
      labels:pm.map(d=>d.Reporting_Month),
      datasets:[
        {label:"Planned Value",data:pm.map(d=>n(d.Cumulative_PV_USD)),borderColor:"#999",backgroundColor:"#999",tension:0,borderWidth:2},
        {label:"Earned Value",data:pm.map(d=>n(d.Cumulative_EV_USD)),borderColor:COLORS.accent,backgroundColor:COLORS.accent,tension:0,borderWidth:2.4},
        {label:"Actual Cost",data:pm.map(d=>n(d.Cumulative_AC_USD)),borderColor:"#d0783d",backgroundColor:"#d0783d",tension:0,borderDash:[6,4],borderWidth:2}
      ]
    },
    options:commonLineOptions()
  });
}
function bestZero(x){return x||0}
function insight(label,d,cls,text){
 return `<div class="insight ${cls}">
   <div class="insight-label">${label}</div>
   <h3>${d.Project_ID} — ${escapeHtml(projectName(d.Project_ID))}</h3>
   <p>${text}</p>
 </div>`;
}

const quadrantPlugin = {
  id:"quadrants",
  beforeDraw(chart){
    if(!chart.chartArea || !chart.scales.x || !chart.scales.y) return;
    const {ctx,chartArea:{left,right,top,bottom},scales:{x,y}}=chart;
    const x0=x.getPixelForValue(1), y0=y.getPixelForValue(1);
    ctx.save();
    ctx.strokeStyle="#cfcfcf";ctx.setLineDash([5,5]);ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(x0,top);ctx.lineTo(x0,bottom);ctx.stroke();
    ctx.beginPath();ctx.moveTo(left,y0);ctx.lineTo(right,y0);ctx.stroke();
    ctx.restore();
  }
};

function commonBarOptions(prefix){
 return {
   responsive:true,maintainAspectRatio:false,
   plugins:{legend:{position:"top",align:"start"},tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${fmtMoney(c.raw)}`}}},
   scales:{
     x:{grid:{display:false}},
     y:{grid:{color:"#e0e0df"},ticks:{callback:v=>fmtMoney(v)}}
   }
 };
}
function commonLineOptions(){
 return {
   responsive:true,maintainAspectRatio:false,
   plugins:{legend:{position:"top",align:"start"},tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${fmtMoney(c.raw)}`}}},
   scales:{x:{grid:{display:false}},y:{grid:{color:"#e0e0df"},ticks:{callback:v=>fmtMoney(v)}}}
 };
}

function renderScorecard(){
  const p=programRow();
  document.getElementById("scoreKpis").innerHTML=[
    kpi("Project BAC",fmtMoney(p.BAC_USD),"Baselined work","neutral"),
    kpi("Earned Value",fmtMoney(p.EV_USD),fmtPct(p.EV_USD/p.BAC_USD),"good","earned"),
    kpi("Actual Cost",fmtMoney(p.AC_USD),fmtMoney(p.AC_USD-p.EV_USD)+" above EV","bad"),
    kpi("Cost Performance",fmtIdx(p.CPI),p.CPI<.95?"Below target":"Near target",p.CPI<.95?"bad":"watch"),
    kpi("Schedule Performance",fmtIdx(p.SPI),p.SPI<1?"Below target":"On target",p.SPI<.95?"bad":"watch"),
    kpi("Forecast",fmtMoney(p.EAC_USD),fmtMoney(approvedEnvelope(programRow(),CONTINGENCY_USD)-p.EAC_USD)+" program headroom","good")
  ].join("");

  renderScoreCharts();

  const f=filteredProjects();
  document.getElementById("scoreTableBody").innerHTML=f.map(d=>{
    const earned=d.BAC_USD?d.EV_USD/d.BAC_USD:null;
    const cls=statusClass(d);
    return `<tr>
      <td><strong>${d.Project_ID} — ${escapeHtml(projectName(d.Project_ID))}</strong><div class="project-sub">${escapeHtml(d.Scenario_Status)}</div></td>
      <td><div class="progress-track"><div class="progress-fill" style="width:${Math.max(0,Math.min(100,(earned??0)*100))}%;background:${colorFor(d)}"></div></div><div class="project-sub">${fmtPct(earned)}</div></td>
      <td>${fmtIdx(d.CPI)}</td><td>${fmtIdx(d.SPI)}</td><td>${fmtMoney(d.VAC_USD)}</td>
      <td><span class="status-dot ${cls}"></span>${statusLabel(d)}</td>
    </tr>`;
  }).join("");
}

function renderScoreCharts(){
  const f=filteredProjects();
  let labels=[], values=[], target=[], chartLabel="", yFmt=v=>v;
  if(selectedMetric==="CPI"){
    labels=f.map(d=>d.Project_ID);values=f.map(d=>d.CPI);target=f.map(()=>1);chartLabel="CPI";
    yFmt=v=>Number(v).toFixed(2);
  } else if(selectedMetric==="SPI"){
    labels=f.map(d=>d.Project_ID);values=f.map(d=>d.SPI);target=f.map(()=>1);chartLabel="SPI";
    yFmt=v=>Number(v).toFixed(2);
  } else if(selectedMetric==="EAC"){
    labels=f.map(d=>d.Project_ID);values=f.map(d=>d.EAC_USD);target=f.map(d=>d.BAC_USD);chartLabel="EAC";
    yFmt=v=>fmtMoney(v);
  } else {
    labels=f.map(d=>d.Project_ID);values=f.map(d=>d.VAC_USD);target=f.map(()=>0);chartLabel="VAC";
    yFmt=v=>fmtMoney(v);
  }

  destroyChart("scoreBarChart");
  charts.scoreBarChart=new Chart(document.getElementById("scoreBarChart"),{
    type:"bar",
    data:{labels,datasets:[
      {label:chartLabel,data:values,backgroundColor:COLORS.accent},
      {label:selectedMetric==="EAC"?"BAC":"Target",data:target,backgroundColor:"#98c9bf"}
    ]},
    options:{
      responsive:true,maintainAspectRatio:false,
      plugins:{legend:{position:"top",align:"start"}},
      scales:{x:{grid:{display:false}},y:{grid:{color:"#e0e0df"},ticks:{callback:yFmt}}}
    }
  });

  // Main chart shows same KPI across projects with an explicit target line.
  destroyChart("scoreMainChart");
  charts.scoreMainChart=new Chart(document.getElementById("scoreMainChart"),{
    type:"bar",
    data:{labels,datasets:[
      {type:"bar",label:chartLabel,data:values,backgroundColor:values.map((v,i)=>{
        if(selectedMetric==="CPI"||selectedMetric==="SPI") return v==null?COLORS.gray:v<.9?COLORS.bad:v<.95?COLORS.watch:COLORS.accent;
        if(selectedMetric==="VAC") return v<0?COLORS.bad:COLORS.good;
        return values[i]>target[i]?COLORS.bad:COLORS.accent;
      })},
      {type:"line",label:selectedMetric==="EAC"?"BAC":"Target",data:target,borderColor:"#d0783d",backgroundColor:"#d0783d",borderDash:[5,4],pointRadius:0,borderWidth:2}
    ]},
    options:{
      responsive:true,maintainAspectRatio:false,
      plugins:{legend:{position:"top",align:"start"}},
      scales:{x:{grid:{display:false}},y:{grid:{color:"#e0e0df"},ticks:{callback:yFmt}}}
    }
  });

  const prog=programRow();
  let rec="";
  if(selectedMetric==="CPI") rec=`Program CPI is ${fmtIdx(prog.CPI)}. Cost performance is below plan; lowest measured CPI projects: ${projectsBase().filter(d=>d.CPI!=null).sort((a,b)=>a.CPI-b.CPI).slice(0,3).map(d=>d.Project_ID).join(", ")}.`;
  if(selectedMetric==="SPI") rec=`Program SPI is ${fmtIdx(prog.SPI)}. Overall schedule performance is closer to plan than cost performance, lowest measured SPI: ${projectsBase().filter(d=>d.SPI!=null).sort((a,b)=>a.SPI-b.SPI)[0]?.Project_ID||"none"}.`;
  if(selectedMetric==="EAC") rec=`Current portfolio EAC is ${fmtMoney(prog.EAC_USD)} versus ${fmtMoney(prog.BAC_USD)} project BAC, leaving only ${fmtMoney(approvedEnvelope(programRow(),CONTINGENCY_USD)-prog.EAC_USD)} of the total ${fmtMoney(approvedEnvelope(prog,CONTINGENCY_USD))} approved envelope.`;
  if(selectedMetric==="VAC") rec=`Program VAC against project BAC is ${fmtMoney(prog.VAC_USD)}. The contingency reserve currently absorbs most of that forecast pressure.`;
  document.getElementById("scoreRecommendation").innerHTML="<strong>Recommendation:</strong> "+rec;
}

function renderRisk(){
  const p=programRow();
  const atRisk=projectsBase().filter(d=>d.CPI!=null&&d.SPI!=null&&(d.CPI<.95||d.SPI<.95)).length;
  const recovery=DATA.schedule.filter(d=>String(d.Status).includes("RECOVERY")).length;
  const commitments=DATA.commitments.reduce((a,d)=>a+n(d.Unincurred_Commitment_USD),0);

  document.getElementById("riskKpis").innerHTML=[
    kpi("Forecast Overrun vs BAC",fmtMoney(Math.max(0,p.EAC_USD-p.BAC_USD)),"Against "+fmtMoney(p.BAC_USD)+" BAC","bad"),
    kpi("Headroom vs approved funding",fmtMoney(approvedEnvelope(programRow(),CONTINGENCY_USD)-p.EAC_USD),"Remaining envelope","good"),
    kpi("Unincurred Commitments",fmtMoney(commitments),"Open commitments","watch"),
    kpi("Projects at Risk",atRisk.toString(),"CPI or SPI < 0.95",atRisk>4?"bad":"watch"),
    kpi("Recovery Schedules",recovery.toString(),"Approved recovery baselines","neutral"),
    kpi("Program Contingency",fmtMoney(CONTINGENCY_USD),"Reserve at approval","neutral")
  ].join("");

  const risk=filteredProjects().filter(d=>d.VAC_USD<0).sort((a,b)=>a.VAC_USD-b.VAC_USD);
  destroyChart("riskParetoChart");
  charts.riskParetoChart=new Chart(document.getElementById("riskParetoChart"),{
    type:"bar",
    data:{labels:risk.map(d=>d.Project_ID),datasets:[{label:"Forecast exposure",data:risk.map(d=>Math.abs(d.VAC_USD)),backgroundColor:risk.map((d,i)=>i<3?COLORS.bad:COLORS.accent)}]},
    options:{
      indexAxis:"y",responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>fmtMoney(c.raw)}}},
      scales:{x:{grid:{color:"#e0e0df"},ticks:{callback:v=>fmtMoney(v)}},y:{grid:{display:false}}}
    }
  });

  destroyChart("riskTrendChart");
  charts.riskTrendChart=new Chart(document.getElementById("riskTrendChart"),{
    type:"bar",
    data:{labels:DATA.programMonth.map(d=>d.Reporting_Month),datasets:[
      {label:"Actual Cost",data:DATA.programMonth.map(d=>n(d.Monthly_AC_USD)),backgroundColor:"#929292"},
      {type:"line",label:"Earned Value",data:DATA.programMonth.map(d=>n(d.Monthly_EV_USD)),borderColor:"#d0783d",backgroundColor:"#d0783d",borderDash:[4,3],pointRadius:0,borderWidth:2}
    ]},
    options:commonBarOptions("$")
  });

  const pts=filteredProjects().filter(d=>d.CPI!=null&&d.SPI!=null).map(d=>({x:d.SPI,y:d.CPI,r:7,id:d.Project_ID,name:projectName(d.Project_ID),color:colorFor(d)}));
  destroyChart("riskScatterChart");
  charts.riskScatterChart=new Chart(document.getElementById("riskScatterChart"),{
    type:"bubble",
    data:{datasets:[{data:pts,backgroundColor:pts.map(p=>p.color+"cc"),borderColor:pts.map(p=>p.color)}]},
    options:{
      responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>`${c.raw.id}: CPI ${c.raw.y.toFixed(2)} / SPI ${c.raw.x.toFixed(2)}`}}},
      scales:{x:{suggestedMin:.76,suggestedMax:1.06,grid:{color:"#e0e0df"},title:{display:true,text:"SPI"}},y:{suggestedMin:.82,suggestedMax:1.07,grid:{color:"#e0e0df"},title:{display:true,text:"CPI"}}}
    },
    plugins:[quadrantPlugin]
  });

  const biggest=[...filteredProjects()].filter(d=>d.VAC_USD<0).sort((a,b)=>a.VAC_USD-b.VAC_USD)[0];
  if(!biggest){document.getElementById("riskCallout").textContent="No forecast overruns in the selected projects.";return;}
  const sc=DATA.scenarios.find(d=>d.Project_ID===biggest.Project_ID);
  document.getElementById("riskCallout").innerHTML=
    `<strong>Biggest forecast risk — ${escapeHtml(biggest.Project_ID)}: ${escapeHtml(projectName(biggest.Project_ID))}</strong><br>
     BAC ${fmtMoney(biggest.BAC_USD)} · EAC ${fmtMoney(biggest.EAC_USD)} · CPI ${fmtIdx(biggest.CPI)} · SPI ${fmtIdx(biggest.SPI)} · VAC ${fmtMoney(biggest.VAC_USD)}.
     ${escapeHtml(sc?sc.Scope_Description:"")}`;
}

function renderDetail(){
  const id=document.getElementById("detailProject").value || "P03";
  const d=projectsBase().find(x=>x.Project_ID===id);
  if(!d) return;

  document.getElementById("detailKpis").innerHTML=[
    kpi("BAC",fmtMoney(d.BAC_USD),d.Scenario_Status,"neutral"),
    kpi("Earned Value",fmtMoney(d.EV_USD),fmtPct(d.EV_USD/d.BAC_USD),"good","of BAC"),
    kpi("Actual Cost",fmtMoney(d.AC_USD),fmtMoney(d.AC_USD-d.EV_USD)+" vs EV",d.AC_USD>d.EV_USD?"bad":"good"),
    kpi("CPI",fmtIdx(d.CPI),statusLabel({...d,SPI:1}),statusClass({...d,SPI:1})),
    kpi("SPI",fmtIdx(d.SPI),statusLabel({...d,CPI:1}),statusClass({...d,CPI:1})),
    kpi("EAC",fmtMoney(d.EAC_USD),fmtMoney(d.VAC_USD)+" VAC",d.VAC_USD<0?"bad":"good")
  ].join("");

  const pm=DATA.projectMonth.filter(r=>r.Project_ID===id);
  destroyChart("detailTrendChart");
  charts.detailTrendChart=new Chart(document.getElementById("detailTrendChart"),{
    type:"line",
    data:{labels:pm.map(r=>r.Reporting_Month),datasets:[
      {label:"PV",data:pm.map(r=>n(r.Baseline_Cumulative_PV_USD)),borderColor:"#999",backgroundColor:"#999",borderWidth:2,tension:0},
      {label:"EV",data:pm.map(r=>n(r.Scenario_Cumulative_EV_USD)),borderColor:COLORS.accent,backgroundColor:COLORS.accent,borderWidth:2.3,tension:0},
      {label:"AC",data:pm.map(r=>n(r.Scenario_Cumulative_AC_USD)),borderColor:"#d0783d",backgroundColor:"#d0783d",borderDash:[5,4],borderWidth:2,tension:0}
    ]},
    options:commonLineOptions()
  });

  const sch=DATA.schedule.find(r=>r.Project_ID===id) || {};
  const sc=DATA.scenarios.find(r=>r.Project_ID===id) || {};
  const comm=DATA.commitments.filter(r=>r.Project_ID===id);
  const authorized=comm.reduce((a,r)=>a+n(r.Authorized_Commitment_USD),0);
  const unincurred=comm.reduce((a,r)=>a+n(r.Unincurred_Commitment_USD),0);

  document.getElementById("detailFacts").innerHTML=[
    fact("Project",`${id} — ${projectName(id)}`),
    fact("Scenario",d.Scenario_Status),
    fact("Recovery Finish",sch.Approved_Recovery_Baseline_Finish || "—"),
    fact("Finish Variance",sch.Finish_Variance_Calendar_Days!=null?`${sch.Finish_Variance_Calendar_Days} days`:"—"),
    fact("Authorized Commitments",fmtMoney(authorized)),
    fact("Unincurred Commitments",fmtMoney(unincurred))
  ].join("");

  document.getElementById("detailScenario").innerHTML=
    `<strong>Scenario assumption:</strong> ${escapeHtml(sc.Scope_Description || "No scenario description available.")}
     ${sc.Synthetic_Workday_Shift!=null?` Synthetic workday shift: ${escapeHtml(sc.Synthetic_Workday_Shift)}.`:""}
     ${sc.Synthetic_Actual_Cost_Factor_Pct!=null?` Actual-cost factor: ${escapeHtml(sc.Synthetic_Actual_Cost_Factor_Pct)}%.`:""}`;

  let interpretation="";
  if(d.CPI==null && d.SPI==null){
    interpretation=`${id} has not entered measurable EVM performance at the ${d.Status_Date} cutoff. The current management focus is readiness, procurement, dependencies and maintaining the approved baseline.`;
  } else {
    const cost=d.CPI<1?`Cost efficiency is below plan (CPI ${fmtIdx(d.CPI)}), meaning the project is earning less value than each dollar spent.`:`Cost efficiency is favorable (CPI ${fmtIdx(d.CPI)}).`;
    const sched=d.SPI<1?`Schedule performance is behind plan (SPI ${fmtIdx(d.SPI)}).`:`Schedule performance is on or ahead of plan (SPI ${fmtIdx(d.SPI)}).`;
    const forecast=d.VAC_USD<0?`The current EAC of ${fmtMoney(d.EAC_USD)} implies a forecast overrun of ${fmtMoney(Math.abs(d.VAC_USD))} against BAC.`:`The current EAC remains within BAC by ${fmtMoney(d.VAC_USD)}.`;
    interpretation=`<strong>${escapeHtml(projectName(id))}</strong> is currently classified as <strong>${statusLabel(d)}</strong>. ${cost} ${sched} ${forecast}
    This view is intended to connect project-level execution to program controls: BAC establishes the approved project baseline, PV represents planned progress,
    EV represents budgeted value actually earned, AC captures incurred cost, and EAC translates current performance into a forward-looking cost expectation.`;
  }
  document.getElementById("detailNarrative").innerHTML=interpretation;
}
function fact(label,value){return `<div class="fact"><span>${label}</span><strong>${escapeHtml(value)}</strong></div>`;}

function renderAll(){
  renderPerformance();
  renderScorecard();
  renderRisk();
  renderDetail();
}

const reportTitles={home:"Water Capital Program Master Control Room",performance:"Executive Control Center",scorecard:"KPI & Target Scorecard",risk:"Risk & Change Analysis",detail:"Project Controls & Detail"};
function switchReport(page){
 if(!dataReady&&page!=="home")return;
 document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
 document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));
 document.getElementById("reportTitle").textContent=reportTitles[page];
 document.getElementById("reportFilters").hidden=page==="home"||page==="detail";
 document.getElementById("pageSubtitle").textContent=page==="home"?"Harborview Water & Sewer Department":"Harborview Water • Capital Program Controls";
 window.scrollTo(0,0);
 requestAnimationFrame(()=>Object.values(charts).forEach(c=>c.resize()));
}
document.querySelectorAll(".nav-btn,.nav-tile").forEach(btn=>btn.addEventListener("click",()=>switchReport(btn.dataset.page)));

document.getElementById("globalProject").addEventListener("change",e=>{
  if(!dataReady)return; selectedProject=e.target.value;renderAll();
});
document.getElementById("globalStatus").addEventListener("change",e=>{
  if(!dataReady)return; selectedStatus=e.target.value;renderAll();
});
document.getElementById("detailProject").addEventListener("change",()=>{if(dataReady)renderDetail();});

document.querySelectorAll(".metric-tab").forEach(btn=>{
  btn.addEventListener("click",()=>{
    document.querySelectorAll(".metric-tab").forEach(b=>b.classList.remove("active"));
    btn.classList.add("active");
    if(!dataReady)return;
    selectedMetric=btn.dataset.metric;
    renderScoreCharts();
  });
});

document.getElementById("resetBtn").addEventListener("click",()=>{
  if(!dataReady)return;
  selectedProject="ALL";selectedStatus="ALL";selectedMetric="CPI";
  document.getElementById("globalProject").value="ALL";
  document.getElementById("globalStatus").value="ALL";
  document.getElementById("detailProject").value="P03";
  document.querySelectorAll(".metric-tab").forEach(b=>b.classList.toggle("active",b.dataset.metric==="CPI"));
  renderAll();
});

loadData().catch(err=>{
  document.getElementById("loading").style.display="none";
  const box=document.getElementById("errorBox");
  box.style.display="block";
  box.textContent="Dashboard data could not be loaded from GitHub. " + err.message +
    " If you opened the file offline, connect to the internet or host this page on GitHub Pages.";
  document.getElementById("dataHealth").textContent="Source validation or rendering failed";
  document.querySelectorAll(".page:not(#page-home)").forEach(p=>p.replaceChildren());
  console.error(err);
});
