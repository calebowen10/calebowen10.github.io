const fmtMoney = v => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e9) return (v<0?"−":"")+"$"+(a/1e9).toFixed(2)+"bn";
  if (a >= 1e6) return (v<0?"−":"")+"$"+(a/1e6).toFixed(2)+"M";
  if (a >= 1e3) return (v<0?"−":"")+"$"+(a/1e3).toFixed(1)+"K";
  return (v<0?"−":"")+"$"+Math.round(a).toLocaleString();
};
const fmtPct = v => v!=null && Number.isFinite(v) ? (v*100).toFixed(1)+"%" : "—";
const fmtIdx = v => v!=null && Number.isFinite(v) ? Number(v).toFixed(2) : "—";
const n = v => (v == null || (typeof v==="string" && !v.trim())) ? null : (typeof v==="number" || typeof v==="string") ? Number(v) : NaN;

function parseCsv(text){
  const parser=typeof Papa!=="undefined"?Papa:require("papaparse");
  const header=parser.parse(text,{preview:1,skipEmptyLines:"greedy"}).data[0]||[]; if(new Set(header).size!==header.length)throw Error("CSV parsing failed: duplicate headers");
  const result=parser.parse(text,{header:true,skipEmptyLines:"greedy",dynamicTyping:true}); if(result.errors.length || Object.keys(result.meta.renamedHeaders||{}).length) throw new Error("CSV parsing failed: "+(result.errors[0]?.message||"duplicate headers")); return result.data;
}

function validateData(data){
 const required={status:["Project_ID","Status_Date","Scenario_Status","BAC_USD","PV_USD","EV_USD","AC_USD","CV_USD","SV_USD","CPI","SPI","EAC_USD","ETC_USD","VAC_USD"],programMonth:["Reporting_Month","Monthly_PV_USD","Monthly_EV_USD","Monthly_AC_USD","Cumulative_PV_USD","Cumulative_EV_USD","Cumulative_AC_USD"],projectMonth:["Project_ID","Reporting_Month","Baseline_Cumulative_PV_USD","Scenario_Cumulative_EV_USD","Scenario_Cumulative_AC_USD"],schedule:["Project_ID","Status"],scenarios:["Project_ID","Scope_Description"],wbs:["Project_ID","Project_Name"],commitments:["Commitment_ID","Project_ID","Authorized_Commitment_USD","Cumulative_AC_At_Cutoff_USD","Unincurred_Commitment_USD"]};
 const fail=m=>{throw new Error("Data validation: "+m)}, finite=v=>typeof v==="number"&&Number.isFinite(v), near=(a,b,t=.15)=>Math.abs(a-b)<=t, check=(ok,m)=>{if(!ok)fail(m)};
 for(const [key,fields] of Object.entries(required)){check(Array.isArray(data[key])&&data[key].length,key+" empty");for(const row of data[key])for(const f of fields)check(Object.hasOwn(row,f),key+" missing "+f);}
 const projects=data.status.filter(d=>d.Project_ID!=="PROGRAM"), programs=data.status.filter(d=>d.Project_ID==="PROGRAM");
 check(programs.length===1,"expected one PROGRAM row");check(projects.every(d=>/^P\d{2}$/.test(d.Project_ID)),"invalid project ID");check(projects.length>0&&new Set(projects.map(d=>d.Project_ID)).size===projects.length,"duplicate or missing projects");
 const p=programs[0], ids=new Set(projects.map(d=>d.Project_ID));
 const money=["BAC_USD","PV_USD","EV_USD","AC_USD","CV_USD","SV_USD","EAC_USD","ETC_USD","VAC_USD"];
 for(const d of data.status){for(const k of money)check(finite(d[k]),d.Project_ID+" invalid "+k);check(d.Status_Date===p.Status_Date,"mixed status dates");for(const [k,v] of [["CV_USD",d.EV_USD-d.AC_USD],["SV_USD",d.EV_USD-d.PV_USD],["VAC_USD",d.BAC_USD-d.EAC_USD],["ETC_USD",d.EAC_USD-d.AC_USD]])check(near(d[k],v),d.Project_ID+" "+k);for(const [k,den] of [["CPI","AC_USD"],["SPI","PV_USD"]])check(d[den]===0?d[k]==null:finite(d[k])&&near(d[k],d.EV_USD/d[den],.000051),d.Project_ID+" "+k);}
 for(const k of money)check(near(projects.reduce((a,d)=>a+d[k],0),p[k]),"program rollup "+k);
 check(typeof p.Status_Date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(p.Status_Date)&&!Number.isNaN(Date.parse(p.Status_Date))&&new Date(p.Status_Date).toISOString().slice(0,10)===p.Status_Date,"invalid status date");
 const cutoff=p.Status_Date.slice(0,7);
 const months=data.programMonth.map(d=>d.Reporting_Month);check(months.every((m,i)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m)&&(i===0||m>months[i-1]))&&months.at(-1)===cutoff,"invalid program reporting months");
 check(new Set(data.projectMonth.map(d=>d.Project_ID+"|"+d.Reporting_Month)).size===data.projectMonth.length,"duplicate project month");
 for(const row of data.projectMonth){check(/^\d{4}-(0[1-9]|1[0-2])$/.test(row.Reporting_Month),"invalid project month");check(finite(row.Baseline_Cumulative_PV_USD),"invalid baseline trend");for(const k of ["Scenario_Cumulative_EV_USD","Scenario_Cumulative_AC_USD"])check(row.Reporting_Month<=cutoff?finite(row[k]):row[k]==null,"invalid actual trend "+k);}
 for(const key of ["schedule","scenarios"])check(new Set(data[key].map(d=>d.Project_ID)).size===data[key].length,"duplicate "+key+" project");
 for(const k of ["PV","EV","AC"]){const m="Monthly_"+k+"_USD",c="Cumulative_"+k+"_USD";let total=0;for(const row of data.programMonth){check(finite(row[m])&&finite(row[c]),"invalid program trend "+k);total+=Number(row[m]);check(near(total,Number(row[c])),"monthly cumulative "+k);}check(near(total,p[k+"_USD"]),"monthly rollup "+k);}
 for(const d of projects){const rows=data.projectMonth.filter(x=>x.Project_ID===d.Project_ID&&x.Reporting_Month===cutoff);check(rows.length===1,d.Project_ID+" cutoff missing or duplicate");for(const [k,prefix] of [["PV","Baseline"],["EV","Scenario"],["AC","Scenario"]]){const v=rows[0][prefix+"_Cumulative_"+k+"_USD"];check(finite(v)&&near(Number(v),d[k+"_USD"]),d.Project_ID+" trend "+k);}for(const key of ["schedule","scenarios","wbs"])check(data[key].some(x=>x.Project_ID===d.Project_ID),d.Project_ID+" missing "+key);}
 for(const key of ["schedule","scenarios","wbs","commitments","projectMonth"])for(const row of data[key])check(ids.has(row.Project_ID),key+" unknown project");
 check(new Set(data.commitments.map(d=>d.Commitment_ID)).size===data.commitments.length,"duplicate commitments");
 for(const d of data.commitments){for(const k of ["Authorized_Commitment_USD","Cumulative_AC_At_Cutoff_USD","Unincurred_Commitment_USD"])check(finite(d[k]),"invalid commitment "+k);check(near(d.Unincurred_Commitment_USD,Math.max(0,d.Authorized_Commitment_USD-d.Cumulative_AC_At_Cutoff_USD)),d.Commitment_ID+" commitment reconciliation");}
}


function selectProjects(rows,project,status){return rows.filter(d=>d.Project_ID!=="PROGRAM"&&(project==="ALL"||d.Project_ID===project)&&(status==="ALL"||d.Scenario_Status===status));}
function approvedEnvelope(p,reserve){return p.BAC_USD+reserve;}
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function normalizeStatus(rows){return rows.map(d=>{const fields=["BAC_USD","PV_USD","EV_USD","AC_USD","CV_USD","SV_USD","CPI","SPI","EAC_USD","ETC_USD","VAC_USD"];for(const k of fields)if(!Object.hasOwn(d,k))throw Error("Data validation: missing "+k);return {...d,...Object.fromEntries(fields.map(k=>[k,n(d[k])]))};});}
async function fetchCsv(url,file){const response=await fetch(url,{signal:AbortSignal.timeout(20000),credentials:"omit",redirect:"error"});if(!response.ok)throw Error("Could not load "+file+" ("+response.status+")");const reader=response.body.getReader();let size=0;const decoder=new TextDecoder("utf-8",{fatal:true});let text="";try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>10000000)throw Error("CSV exceeds size limit: "+file);text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}return parseCsv(text);}
if(typeof module!=="undefined")module.exports={fmtMoney,fmtPct,fmtIdx,n,parseCsv,validateData,selectProjects,normalizeStatus,escapeHtml,fetchCsv,approvedEnvelope};
