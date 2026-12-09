(() => {
"use strict";
const KEY="targetProDataV1";
const PRE_KEY="targetProDataV1_preEMS";          // نسخة تلقائية من بياناتك كما كانت قبل التحويل لنظام EMS
const RESTORE_KEY="targetProDataV1_beforeRestore"; // نسخة تلقائية قبل أي استيراد نسخة احتياطية
const SCHEMA=3;
const defaults={baseSalary:5000,salaryDivisor:30,filesTarget:9375,suspendTarget:154,timeTarget:140,leaveEntitlement:0,unusedLeaveMultiplier:3,fridayPaid:true};
const INCENTIVE_SLABS=[
 [131,135,700],[136,140,800],[141,145,925],[146,150,1050],[151,155,1200],
 [156,160,1350],[161,165,1525],[166,170,1700],[171,175,1910],[176,180,2120],
 [181,185,2360],[186,190,2600],[191,195,2870],[196,200,3140],[201,205,3440],
 [206,210,3740],[211,215,4040],[216,220,4340],[221,225,4640],[226,230,4940]
];
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const fmt=n=>Number(n||0).toLocaleString("ar-EG",{maximumFractionDigits:2});
const fmtH=n=>Number(n||0).toLocaleString("ar-EG",{maximumFractionDigits:4});
const fmtP=n=>Number(n||0).toLocaleString("ar-EG",{minimumFractionDigits:2,maximumFractionDigits:2});
const dateISO=d=>{const x=new Date(d);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`};
const today=()=>dateISO(new Date());
const uid=()=>`${Date.now()}-${Math.random().toString(16).slice(2,8)}`;
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const num0=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:0};
const pos=(v,d)=>{const n=Number(v);return n>0?n:d};
const r6=v=>Math.round(v*1e6)/1e6;
const ELEMENTS=[["files","REASSIMBLE","ملف"],["suspend","SUSPEND","ساعة"],["time","TIME","ساعة"]];

/* ===== ترحيل البيانات القديمة إلى بنية EMS (دون حذف أي سجل) =====
   - السجلات اليومية تبقى كما هي (بما فيها حقل otHours القديم إن وُجد: يُحفظ في النسخ الاحتياطية لكنه لا يُعرض ولا يُحسب).
   - ساعات Overtime لا تتحول إلى Suspend أو Time أبدًا؛ غياب حقلي Suspend/Time = صفر.
   - الأهداف الجديدة: filesTarget=9375، suspendTarget (معامل Suspend القديم 145 كان القيمة الافتراضية فيُحدَّث إلى 154، وأي قيمة عدّلتها بنفسك تبقى)، timeTarget=معامل Time القديم. */
function migrateSettings(s){
 s={...(s||{})};
 if(s.filesTarget==null)s.filesTarget=defaults.filesTarget;
 if(s.suspendTarget==null){const o=Number(s.suspendDivisor);s.suspendTarget=o>0&&o!==145?o:defaults.suspendTarget}
 if(s.timeTarget==null){const o=Number(s.timeDivisor);s.timeTarget=o>0?o:defaults.timeTarget}
 return s;
}
function fixEntries(c){
 c.entries=Array.isArray(c.entries)?c.entries.filter(e=>e&&typeof e==="object"):[];
 c.entries.forEach(e=>{e.suspendHours=num0(e.suspendHours);e.timeHours=num0(e.timeHours)});
}
function normalize(d){
 if(!d||typeof d!=="object"||!d.settings||!d.current)return null;
 d.settings={...defaults,...migrateSettings(d.settings)};
 fixEntries(d.current);
 d.current.settingsSnapshot={...d.settings};
 d.archive=Array.isArray(d.archive)?d.archive.filter(c=>c&&typeof c==="object"):[];
 d.archive.forEach(c=>{fixEntries(c);c.settingsSnapshot={...defaults,...migrateSettings(c.settingsSnapshot||d.settings)}});
 d.theme=d.theme==="dark"?"dark":"light";
 d.schemaVersion=SCHEMA;
 return d;
}
let migrated=false;
let data=load();
function freshCycle(start=today(),settings=defaults){return{id:uid(),startDate:start,endDate:null,entries:[],closedAt:null,settingsSnapshot:{...settings}}}
function load(){
 try{
  const raw=localStorage.getItem(KEY);
  if(raw){
   const d=JSON.parse(raw),was=d&&d.schemaVersion;
   if(was!==SCHEMA){try{if(!localStorage.getItem(PRE_KEY))localStorage.setItem(PRE_KEY,raw)}catch(e){console.warn("تعذر حفظ نسخة ما قبل التحويل",e)}}
   const n=normalize(d);
   if(n){migrated=was!==SCHEMA;return n}
  }
 }catch(e){console.warn("تعذر تحميل بيانات Target Pro:",e)}
 const settings={...defaults};
 return{schemaVersion:SCHEMA,settings,theme:"light",current:freshCycle(today(),settings),archive:[]};
}
function save(){try{localStorage.setItem(KEY,JSON.stringify(data))}catch(e){notify("تعذر حفظ البيانات: مساحة التخزين ممتلئة أو غير متاحة")}}
function notify(msg,ms=2400){const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(notify.timer);notify.timer=setTimeout(()=>t.classList.remove("show"),ms)}
if(migrated)save();

/* ===== الحسابات (نظام EMS) ===== */
const targetsOf=s=>({files:pos(s&&s.filesTarget,defaults.filesTarget),suspend:pos(s&&s.suspendTarget,defaults.suspendTarget),time:pos(s&&s.timeTarget,defaults.timeTarget)});
const sumOf=(es,f)=>r6(es.reduce((a,e)=>a+f(e),0));
const entryVals=e=>({files:num0(e.baseProduction),suspend:num0(e.suspendHours),time:num0(e.timeHours)});
function dayPct(e,T){const v=entryVals(e),files=v.files/T.files*100,suspend=v.suspend/T.suspend*100,time=v.time/T.time*100;return{files,suspend,time,total:files+suspend+time}}
function cycleEnd(c){
 if(c.endDate)return c.endDate;
 const [y,m,d]=String(c.startDate||"").split("-").map(Number);
 if(!y||!m||!d)return c.startDate||"";
 let n=new Date(y,m,d);if(n.getDate()!==d)n=new Date(y,m+1,0);
 n.setDate(n.getDate()-1);return dateISO(n);
}
/* أيام العمل في الدورة (للتوقع فقط): كل يوم ما عدا الجمعة، ويُستثنى أي يوم سُجّل كغياب أو عارضة أو إجازة أو جمعة؛ وجمعة سُجّلت كحضور تُحتسب.
   المنقضي = الأيام قبل اليوم + اليوم نفسه إن كان له سجل. */
function cycleProgress(c){
 const start=c.startDate,end=cycleEnd(c),t=today();
 if(!ISO.test(start||"")||!ISO.test(end||"")||end<start)return{valid:false,total:0,elapsed:0,left:0,ended:false};
 const by={};(c.entries||[]).forEach(e=>{by[e.date]=e});
 let total=0,elapsed=0;const d=new Date(start+"T00:00:00");
 for(let i=0;i<800;i++){
  const iso=dateISO(d);if(iso>end)break;
  const e=by[iso],works=e?e.status==="present":d.getDay()!==5;
  if(works){total++;if(iso<t||(iso===t&&e))elapsed++}
  d.setDate(d.getDate()+1);
 }
 return{valid:true,total,elapsed,left:total-elapsed,ended:end<t,end};
}
/* المعادلة المركزية — المصدر الوحيد لكل الشاشات (لوحة التحكم، التقارير، الأرشيف، CSV/JSON، الحافز):
   نسبة REASSIMBLE = إجمالي الملفات ÷ هدف الملفات × 100
   نسبة SUSPEND    = إجمالي ساعات Suspend ÷ هدف Suspend × 100
   نسبة TIME       = إجمالي ساعات Time ÷ هدف Time × 100
   نسبة الإنجاز النهائية = مجموع النسب الثلاث (دون تقريب داخلي؛ التقريب للعرض فقط). */
function achievement(c,settings=c.settingsSnapshot||data.settings){
 const es=c.entries||[],T=targetsOf(settings);
 const files=sumOf(es,e=>entryVals(e).files),suspendHours=sumOf(es,e=>entryVals(e).suspend),timeHours=sumOf(es,e=>entryVals(e).time);
 const filesPct=files/T.files*100,suspendPct=suspendHours/T.suspend*100,timePct=timeHours/T.time*100;
 const P=cycleProgress(c),k=P.valid&&P.elapsed>0&&P.left>0?P.total/P.elapsed:1;
 const pf=files*k,ps=suspendHours*k,pt=timeHours*k;
 const projection={files:pf,suspend:ps,time:pt,filesPct:pf/T.files*100,suspendPct:ps/T.suspend*100,timePct:pt/T.time*100};
 projection.finalPct=projection.filesPct+projection.suspendPct+projection.timePct;
 return{files,suspendHours,timeHours,targets:T,filesPct,suspendPct,timePct,finalPct:filesPct+suspendPct+timePct,
  remaining:{files:Math.max(0,T.files-files),suspend:Math.max(0,T.suspend-suspendHours),time:Math.max(0,T.time-timeHours)},
  projection,progress:P,estimated:P.valid&&P.elapsed>0&&P.left>0};
}
function formulaText(A){return `${fmtP(A.filesPct)}% + ${fmtP(A.suspendPct)}% + ${fmtP(A.timePct)}% = ${fmtP(A.finalPct)}%`}
function cycleStats(c){
 const es=c.entries||[];let attendance=0,absence=0,leave=0,holidays=0,fridays=0;
 es.forEach(e=>{if(e.status==="present")attendance++;if(e.status==="absent")absence++;if(e.status==="leave")leave++;if(e.status==="holiday")holidays++;if(e.status==="friday")fridays++});
 return{attendance,absence,leave,holidays,fridays};
}
function salary(c,settings=c.settingsSnapshot||data.settings){
 const A=achievement(c,settings),s=cycleStats(c),day=(Number(settings.baseSalary)||0)/(Number(settings.salaryDivisor)||30);
 const absentDeduction=s.absence*day;
 const unused=Math.max(0,(Number(settings.leaveEntitlement)||0)-s.leave);
 const leaveBonus=unused*day*(Number(settings.unusedLeaveMultiplier)||0);
 const extra=Number(c.manualAdditions)||0,deductions=Number(c.manualDeductions)||0;
 const fridayDeduction=(!settings.fridayPaid)?s.fridays*day:0;
 const incentivePercent=A.finalPct;
 const slab=INCENTIVE_SLABS.find(x=>incentivePercent>=x[0]&&incentivePercent<=x[1]);
 const grossIncentive=slab?slab[2]:0;
 const qualityStatus=c.qualityStatus||"eligible";
 const incentiveDeduction=Math.min(grossIncentive,Math.max(0,Number(c.incentiveDeduction)||0));
 const incentive=qualityStatus==="cancelled"?0:Math.max(0,grossIncentive-(qualityStatus==="partial"?incentiveDeduction:0));
 const adminDeduction=Math.max(0,Number(c.adminDeduction)||0);
 const net=(Number(settings.baseSalary)||0)-absentDeduction-fridayDeduction+leaveBonus+extra-deductions+incentive-adminDeduction;
 return{base:Number(settings.baseSalary)||0,day,absentDeduction,fridayDeduction,unused,leaveBonus,extra,deductions,incentivePercent,slab,grossIncentive,qualityStatus,incentiveDeduction,incentive,adminDeduction,net,achievement:A,stats:s};
}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
const statusNames={present:"حضور",absent:"غياب",leave:"عارضة مستخدمة",holiday:"إجازة",friday:"جمعة"};

/* ===== العرض ===== */
function breakdown(rows){return rows.map(([n,v,total,unit])=>`<div class="break-row ${total?"total":""}"><span>${n}</span><b>${unit==="%"?fmtP(v):fmt(v)} ${unit??"ج.م"}</b></div>`).join("")}
function render(){
 const c=data.current,pay=salary(c),A=pay.achievement,s=pay.stats;
 $("#cycleDates").textContent=`من ${c.startDate} إلى ${cycleEnd(c)} · ${c.entries.length} سجل`;
 $("#achievementText").textContent=`${fmtP(A.finalPct)}%`;$("#achievementBar").style.width=`${Math.min(100,A.finalPct)}%`;
 $("#heroFiles").textContent=`${fmtP(A.filesPct)}%`;$("#heroSuspend").textContent=`${fmtP(A.suspendPct)}%`;$("#heroTime").textContent=`${fmtP(A.timePct)}%`;
 renderAchievement(A);
 $("#filesTotal").textContent=fmt(A.files);$("#suspendTotal").textContent=fmtH(A.suspendHours);$("#timeTotal").textContent=fmtH(A.timeHours);
 $("#daysLeft").textContent=A.progress.valid?fmt(A.progress.left):"—";
 $("#attendanceDays").textContent=fmt(s.attendance);$("#salaryNet").textContent=fmt(pay.net);
 $("#salaryPageNet").textContent=`${fmt(pay.net)} ج.م`;
 $("#salaryBreakdown").innerHTML=breakdown([
  ["المرتب الأساسي",pay.base],["قيمة اليوم",pay.day],["خصم الغياب",-pay.absentDeduction],["خصم أيام الجمعة",-pay.fridayDeduction],["مكافأة العارضة غير المستخدمة",pay.leaveBonus],["حافز التارجت الشهري",pay.incentive],["إضافات يدوية",pay.extra],["خصومات إضافية",-pay.deductions],["الخصم الإداري",-pay.adminDeduction],["صافي المرتب المتوقع",pay.net,true]
 ]);
 $("#incentiveAmount").textContent=`${fmt(pay.incentive)} جنيه`;
 $("#incentiveRange").textContent=`نسبة الإنجاز النهائية ${fmtP(pay.incentivePercent)}%`;
 $("#incentiveBadge").textContent=pay.qualityStatus==="cancelled"?"ملغي بسبب الجودة":pay.slab?"ضمن شريحة مستحقة":"لم يصل للشريحة الأولى";
 $("#incentiveBreakdown").innerHTML=breakdown([["الحافز قبل مراجعة الجودة",pay.grossIncentive],["خصم الجودة",pay.qualityStatus==="partial"?-pay.incentiveDeduction:0],["الحافز بعد الجودة",pay.incentive]]);
 $("#incentiveSlabsTable").innerHTML=`<table class="slabs-table"><thead><tr><th>نسبة الإنجاز</th><th>الحافز</th></tr></thead><tbody>${INCENTIVE_SLABS.map(x=>`<tr><td>${x[0]}% – ${x[1]}%</td><td>${fmt(x[2])} ج.م</td></tr>`).join("")}</tbody></table>`;
 $("#qualityStatus").value=pay.qualityStatus;
 $("#incentiveDeduction").value=Number(c.incentiveDeduction)||0;
 $("#adminDeduction").value=Number(c.adminDeduction)||0;
 $("#incentiveDeductionWrap").style.display=pay.qualityStatus==="partial"?"block":"none";
 renderEntries();renderArchive();renderCharts();renderReports();
}
/* بطاقة العناصر الثلاثة + بطاقة توقع نهاية الدورة */
function renderAchievement(A){
 const el=$("#achievementCard"),pe=$("#projectionCard");if(!el)return;
 const sc=A.finalPct>100?100/A.finalPct:1;
 const val={files:A.files,suspend:A.suspendHours,time:A.timeHours},pct={files:A.filesPct,suspend:A.suspendPct,time:A.timePct};
 const fm=(k,v)=>k==="files"?fmt(v):fmtH(v);
 el.innerHTML=`<div class="chart-head"><div><strong>العناصر الثلاثة</strong><p class="muted">مساهمة كل عنصر في نسبة الإنجاز الإجمالية</p></div><b class="ach-final">${fmtP(A.finalPct)}%</b></div>
 <div class="stack-bar" role="img" aria-label="${esc(formulaText(A))}">${ELEMENTS.map(([k])=>`<i class="seg ${k}" style="width:${pct[k]*sc}%"></i>`).join("")}</div>
 ${ELEMENTS.map(([k,name,unit])=>`<div class="ach-row"><div class="ach-top"><span><i class="dot ${k}"></i>${name}</span><b>${fmtP(pct[k])}%</b></div><div class="mini-progress"><i class="${k}" style="width:${Math.min(100,pct[k])}%"></i></div><small>المنجز ${fm(k,val[k])} من ${fm(k,A.targets[k])} ${unit} · المتبقي ${fm(k,A.remaining[k])} ${unit}</small><small class="proj">المتوقع عند نهاية الدورة ${fmtP(A.projection[k+"Pct"])}% (${fm(k,A.projection[k])} ${unit})</small></div>`).join("")}
 <p class="formula">${formulaText(A)}</p>`;
 const P=A.progress,pr=A.projection;
 const note=!P.valid?"تحقق من تاريخ بداية الدورة ونهايتها في الإعدادات.":P.ended?"الدورة منتهية: النسبة المعروضة هي الفعلية.":P.elapsed===0?"لا توجد أيام عمل منقضية بعد، التوقع = الوضع الحالي.":P.left===0?"لا توجد أيام عمل متبقية: النسبة المعروضة هي الفعلية.":`توقع بالمعدل الحالي: ${fmt(P.elapsed)} يوم عمل منقضٍ من ${fmt(P.total)} (المتبقي ${fmt(P.left)}). يستثني الجمع وأيام الغياب والعارضة والإجازة.`;
 pe.innerHTML=`<div class="chart-head"><div><strong>توقع النسبة عند نهاية الدورة</strong><p class="muted">${esc(note)}</p></div><b class="ach-final">${fmtP(pr.finalPct)}%</b></div><p class="formula">${fmtP(pr.filesPct)}% + ${fmtP(pr.suspendPct)}% + ${fmtP(pr.timePct)}% = ${fmtP(pr.finalPct)}%</p>`;
}
function renderEntries(){
 const el=$("#entriesList"),es=[...data.current.entries].sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 el.innerHTML=es.length?es.map(e=>{const v=entryVals(e);return `<article class="record-card"><div class="record-main"><strong>${esc(e.date)} · ${statusNames[e.status]||"حضور"}</strong><small>REASSIMBLE ${fmt(v.files)} ملف · SUSPEND ${fmtH(v.suspend)} ساعة · TIME ${fmtH(v.time)} ساعة</small><div class="record-actions"><button class="mini-btn" data-edit="${e.id}">تعديل</button><button class="mini-btn" data-delete="${e.id}">حذف</button>${v.suspend?`<button class="mini-btn" data-clear="suspendHours" data-id="${e.id}">حذف Suspend</button>`:""}${v.time?`<button class="mini-btn" data-clear="timeHours" data-id="${e.id}">حذف Time</button>`:""}</div></div><div class="record-value"><b>${fmt(v.files)}</b><small>ملف</small></div></article>`}).join(""):`<div class="empty-state">لا توجد سجلات بعد<br>ابدأ بتسجيل إنتاجك اليومي.</div>`;
}
function renderArchive(){
 const el=$("#archiveList");el.innerHTML=data.archive.length?[...data.archive].reverse().map(c=>{const p=salary(c),A=p.achievement;return `<article class="record-card"><div class="record-main"><strong>${esc(c.startDate)} ← ${esc(c.endDate||"—")}</strong><small>${fmt(A.files)} ملف · Suspend ${fmtH(A.suspendHours)} س · Time ${fmtH(A.timeHours)} س · ${fmtP(A.finalPct)}% إنجاز</small><div class="record-actions"><button class="mini-btn" data-detail="${c.id}">عرض التفاصيل</button></div></div><div class="record-value"><b>${fmt(p.net)}</b><small>جنيه متوقع</small></div></article>`}).join(""):`<div class="empty-state">الأرشيف فارغ حاليًا.<br>ستظهر الدورات هنا بعد إغلاقها.</div>`;
}
function bars(c,container){const es=[...c.entries].sort((a,b)=>String(a.date).localeCompare(String(b.date))).slice(-14);if(!es.length){container.innerHTML='<p class="muted">سجّل إنتاجك لعرض الرسم البياني</p>';return}const max=Math.max(1,...es.map(e=>entryVals(e).files));container.innerHTML=es.map(e=>{const f=entryVals(e).files;return `<div class="bar-group" title="${esc(e.date)}: ${fmt(f)}"><div class="bar" style="height:${Math.max(2,f/max*100)}%"></div><span class="bar-label">${esc(String(e.date).slice(5))}</span></div>`}).join("")}
function renderCharts(){bars(data.current,$("#productionChart"))}
function renderReports(){
 const c=data.current,A=achievement(c),T=A.targets;
 $("#rpFiles").textContent=`${fmtP(A.filesPct)}%`;$("#rpSuspend").textContent=`${fmtP(A.suspendPct)}%`;$("#rpTime").textContent=`${fmtP(A.timePct)}%`;$("#rpFinal").textContent=`${fmtP(A.finalPct)}%`;
 $("#printHeader").textContent=`Target Pro — تقرير الفترة من ${c.startDate} إلى ${cycleEnd(c)}`;
 $("#reportSummary").innerHTML=breakdown([
  ["REASSIMBLE — إجمالي الملفات",A.files,0,"ملف"],["REASSIMBLE — الهدف",T.files,0,"ملف"],["REASSIMBLE — النسبة",A.filesPct,0,"%"],
  ["SUSPEND — إجمالي الساعات",A.suspendHours,0,"ساعة"],["SUSPEND — الهدف",T.suspend,0,"ساعة"],["SUSPEND — النسبة",A.suspendPct,0,"%"],
  ["TIME — إجمالي الساعات",A.timeHours,0,"ساعة"],["TIME — الهدف",T.time,0,"ساعة"],["TIME — النسبة",A.timePct,0,"%"],
  ["نسبة الإنجاز النهائية (إجمالي الفترة)",A.finalPct,1,"%"]
 ])+`<p class="formula">${formulaText(A)}</p>`;
 const es=[...c.entries].sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 $("#reportDays").innerHTML=es.length?`<div class="table-wrap"><table class="report-table"><thead><tr><th>التاريخ</th><th>REASSIMBLE</th><th>SUSPEND</th><th>TIME</th><th>نسبة اليوم</th></tr></thead><tbody>${es.map(e=>{const v=entryVals(e),p=dayPct(e,T);return `<tr><td>${esc(e.date)}${e.status&&e.status!=="present"?`<small>${statusNames[e.status]||""}</small>`:""}</td><td>${fmt(v.files)}</td><td>${fmtH(v.suspend)}</td><td>${fmtH(v.time)}</td><td>${fmtP(p.total)}%</td></tr>`}).join("")}</tbody><tfoot><tr><td>إجمالي الفترة</td><td>${fmt(A.files)}</td><td>${fmtH(A.suspendHours)}</td><td>${fmtH(A.timeHours)}</td><td>${fmtP(A.finalPct)}%</td></tr></tfoot></table></div>`:`<div class="empty-state">لا توجد سجلات في هذه الدورة بعد.</div>`;
}
function navigate(id){$$(".page").forEach(p=>p.classList.toggle("active",p.id===id));$$(".nav-item").forEach(b=>b.classList.toggle("selected",b.dataset.page===id));if(id==="reportsPage")renderReports();window.scrollTo({top:0,behavior:"smooth"})}

/* ===== إدخال اليوم ===== */
function fillEntry(f,entry){f.elements.entryId.value=entry?.id||"";f.elements.status.value=entry?.status||"present";f.elements.baseProduction.value=entry?.baseProduction??0;f.elements.suspendHours.value=entry?.suspendHours??0;f.elements.timeHours.value=entry?.timeHours??0;f.elements.notes.value=entry?.notes||"";$("#entryModalTitle").textContent=entry?"تعديل سجل اليوم":"تسجيل يوم جديد";previewEntry()}
// إذا كان لليوم سجل فعلي يُفتح للتعديل بدل إنشاء سجل ثانٍ (يمنع تكرار اليوم واحتساب ساعاته مرتين)
function openEntry(entry){const f=$("#entryForm");f.reset();const ex=entry||data.current.entries.find(x=>x.date===today());f.elements.date.value=ex?.date||today();fillEntry(f,ex);$("#entryModal").showModal()}
const numField=v=>{const t=String(v??"").trim().replace(",",".");return t===""?0:Number(t)};
function previewEntry(){
 const f=$("#entryForm"),T=targetsOf(data.settings);
 const p=dayPct({baseProduction:numField(f.elements.baseProduction.value),suspendHours:numField(f.elements.suspendHours.value),timeHours:numField(f.elements.timeHours.value)},T);
 $("#entryPreview").textContent=`مساهمة هذا اليوم: REASSIMBLE ${fmtP(p.files)}% + SUSPEND ${fmtP(p.suspend)}% + TIME ${fmtP(p.time)}% = ${fmtP(p.total)}%`;
}
function closeDialogs(){ $$("dialog[open]").forEach(d=>d.close()) }
$$("[data-page]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
$$("[data-open]").forEach(b=>b.addEventListener("click",()=>openEntry()));
$$("[data-close]").forEach(b=>b.addEventListener("click",closeDialogs));
$("#entryForm").addEventListener("input",e=>{if(["baseProduction","suspendHours","timeHours"].includes(e.target.name))previewEntry()});
$("#entryForm").addEventListener("change",e=>{if(e.target.name!=="date")return;const f=e.currentTarget;if(f.elements.entryId.value)return;const ex=data.current.entries.find(x=>x.date===f.elements.date.value);if(ex){fillEntry(f,ex);notify("يوجد سجل لهذا اليوم: فُتح للتعديل بدل تكراره")}});
$("#entryForm").addEventListener("submit",e=>{
 e.preventDefault();const f=e.currentTarget,id=f.elements.entryId.value;
 const fl=numField(f.elements.baseProduction.value),sh=numField(f.elements.suspendHours.value),th=numField(f.elements.timeHours.value);
 if(!(Number.isFinite(fl)&&fl>=0)){notify("عدد الملفات يجب أن يكون رقمًا صفرًا أو أكبر");return}
 if(!(Number.isFinite(sh)&&sh>=0&&sh<=24)||!(Number.isFinite(th)&&th>=0&&th<=24)){notify("ساعات Suspend وTime يجب أن تكون رقمًا بين 0 و24");return}
 if(!f.elements.date.value){notify("اختر التاريخ");return}
 const old=data.current.entries.find(x=>x.id===id);
 // {...old} يحفظ أي حقول قديمة في السجل (مثل otHours) دون عرضها أو احتسابها
 const entry={...(old||{}),id:id||uid(),date:f.elements.date.value,status:f.elements.status.value,baseProduction:fl,suspendHours:Math.round(sh*1e4)/1e4,timeHours:Math.round(th*1e4)/1e4,notes:f.elements.notes.value};
 const duplicate=data.current.entries.find(x=>x.date===entry.date&&x.id!==id);
 if(duplicate&&!confirm("يوجد سجل لهذا التاريخ. هل تريد استبداله؟"))return;
 if(duplicate)data.current.entries=data.current.entries.filter(x=>x.id!==duplicate.id);
 if(id)data.current.entries=data.current.entries.map(x=>x.id===id?entry:x);else data.current.entries.push(entry);
 save();closeDialogs();render();notify("تم حفظ سجل اليوم");
});
$("#entriesList").addEventListener("click",e=>{
 const clr=e.target.closest("[data-clear]");
 if(clr){const x=data.current.entries.find(v=>v.id===clr.dataset.id),k=clr.dataset.clear;if(x&&(k==="suspendHours"||k==="timeHours")&&confirm(`حذف ساعات ${k==="suspendHours"?"Suspend":"Time"} المسجلة في ${x.date}؟ (عدد الملفات يبقى كما هو)`)){x[k]=0;save();render();notify("تم حذف الساعات")}return}
 const edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-delete]");
 if(edit){const x=data.current.entries.find(x=>x.id===edit.dataset.edit);openEntry(x)}
 if(del&&confirm("هل تريد حذف سجل هذا اليوم نهائيًا؟")){data.current.entries=data.current.entries.filter(x=>x.id!==del.dataset.delete);save();render();notify("تم حذف السجل")}
});

/* ===== الدورات ===== */
function startNewCycleDialog(){
 const p=salary(data.current),A=p.achievement,s=p.stats;
 $("#cycleSummary").innerHTML=`REASSIMBLE: <strong>${fmt(A.files)}</strong> ملف (${fmtP(A.filesPct)}%)<br>SUSPEND: <strong>${fmtH(A.suspendHours)}</strong> ساعة (${fmtP(A.suspendPct)}%)<br>TIME: <strong>${fmtH(A.timeHours)}</strong> ساعة (${fmtP(A.timePct)}%)<br>نسبة الإنجاز النهائية: <strong>${fmtP(A.finalPct)}%</strong><br>الحافز قبل الجودة: <strong>${fmt(p.grossIncentive)} جنيه</strong><br>الحضور: <strong>${s.attendance}</strong> · الغياب: <strong>${s.absence}</strong> · العارضة: <strong>${s.leave}</strong><br>المرتب المتوقع: <strong>${fmt(p.net)} جنيه</strong>`;
 $("#cycleForm").elements.startDate.value="";$("#cycleModal").showModal();
}
$("#newCycleBtn").addEventListener("click",startNewCycleDialog);
$("#archiveNewCycleBtn").addEventListener("click",startNewCycleDialog);
$("#cycleForm").addEventListener("submit",e=>{
 e.preventDefault();const start=e.currentTarget.elements.startDate.value;
 if(!start){notify("يجب اختيار تاريخ بداية الدورة");return}
 if(!confirm("سيتم حفظ الدورة الحالية في الأرشيف وإنشاء دورة جديدة. هل تؤكد؟"))return;
 if(start<data.current.startDate){if(!confirm("تاريخ البداية أقدم من بداية الدورة الحالية. هل تريد المتابعة؟"))return}
 const old=data.current,prev=new Date(start+"T00:00:00");prev.setDate(prev.getDate()-1);
 old.endDate=dateISO(prev);old.closedAt=new Date().toISOString();old.settingsSnapshot={...data.settings};
 data.archive.push(old);data.current=freshCycle(start,data.settings);
 save();closeDialogs();render();populateSettings();navigate("dashboardPage");notify("تم حفظ الدورة وبدء دورة جديدة");
});
$("#archiveList").addEventListener("click",e=>{
 const b=e.target.closest("[data-detail]");if(!b)return;
 const c=data.archive.find(x=>x.id===b.dataset.detail);if(!c)return;
 const p=salary(c),A=p.achievement,s=p.stats,T=A.targets;
 $("#detailTitle").textContent=`الدورة ${c.startDate} – ${c.endDate}`;
 $("#detailContent").innerHTML=`<div class="breakdown-card">${breakdown([["REASSIMBLE — الملفات",A.files,0,"ملف"],["REASSIMBLE — الهدف",T.files,0,"ملف"],["REASSIMBLE — النسبة",A.filesPct,0,"%"],["SUSPEND — الساعات",A.suspendHours,0,"ساعة"],["SUSPEND — النسبة",A.suspendPct,0,"%"],["TIME — الساعات",A.timeHours,0,"ساعة"],["TIME — النسبة",A.timePct,0,"%"],["نسبة الإنجاز النهائية",A.finalPct,1,"%"],["الحضور",s.attendance,0,"يوم"],["الغياب",s.absence,0,"يوم"],["العارضة",s.leave,0,"يوم"],["المرتب المتوقع",p.net]])}</div><h3>السجلات اليومية</h3>${[...c.entries].sort((a,b)=>String(a.date).localeCompare(String(b.date))).map(e=>{const v=entryVals(e);return `<div class="break-row"><span>${esc(e.date)} · ${statusNames[e.status]||"حضور"}</span><b>${fmt(v.files)} · ${fmtH(v.suspend)} س · ${fmtH(v.time)} س</b></div>`}).join("")||"لا توجد سجلات"}`;
 $("#detailModal").showModal();
});

/* ===== الإعدادات ===== */
function populateSettings(){
 const f=$("#settingsForm");
 Object.entries(data.settings).forEach(([k,v])=>{const x=f.elements[k];if(x){if(x.type==="checkbox")x.checked=!!v;else x.value=v}});
 f.elements.cycleStart.value=data.current.startDate||"";f.elements.cycleEnd.value=data.current.endDate||"";
 $("#preBackupWrap").hidden=!hasPreBackup();
}
function hasPreBackup(){try{return !!localStorage.getItem(PRE_KEY)}catch(e){return false}}
$("#settingsForm").addEventListener("submit",e=>{
 e.preventDefault();const f=e.currentTarget,next={...data.settings};
 Object.keys(next).forEach(k=>{const x=f.elements[k];if(x)next[k]=x.type==="checkbox"?x.checked:Number(x.value)});
 if(!(next.filesTarget>0)||!(next.suspendTarget>0)||!(next.timeTarget>0)){notify("أهداف REASSIMBLE وSuspend وTime يجب أن تكون أكبر من صفر");return}
 if(!(next.salaryDivisor>0)){notify("تحقق من قاسم المرتب");return}
 const start=f.elements.cycleStart.value,end=f.elements.cycleEnd.value;
 if(!ISO.test(start)){notify("اختر تاريخ بداية الدورة");return}
 if(end&&(!ISO.test(end)||end<start)){notify("تاريخ نهاية الدورة يجب أن يكون بعد تاريخ البداية أو يساويه");return}
 data.settings=next;data.current.startDate=start;data.current.endDate=end||null;data.current.settingsSnapshot={...next};
 save();render();notify("تم حفظ الإعدادات");
});
$("#themeBtn").addEventListener("click",()=>{data.theme=data.theme==="dark"?"light":"dark";applyTheme();save()});
function applyTheme(){document.body.classList.toggle("dark",data.theme==="dark");$("#themeBtn").textContent=data.theme==="dark"?"☀":"◐"}
$("#backupBtn").addEventListener("click",()=>{const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});download(blob,`target-pro-backup-${today()}.json`)});
$("#preBackupBtn").addEventListener("click",()=>{try{const raw=localStorage.getItem(PRE_KEY);if(!raw){notify("لا توجد نسخة محفوظة");return}download(new Blob([raw],{type:"application/json"}),`target-pro-before-EMS-${today()}.json`)}catch(e){notify("تعذر قراءة النسخة المحفوظة")}});
$("#restoreBtn").addEventListener("click",()=>$("#restoreFile").click());
$("#restoreFile").addEventListener("change",async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  const imported=normalize(JSON.parse(await file.text())); // يقبل النسخ القديمة والجديدة
  if(!imported)throw Error("invalid backup");
  if(!confirm("سيتم استبدال البيانات الحالية بالنسخة المختارة. هل تريد المتابعة؟"))return;
  try{localStorage.setItem(RESTORE_KEY,JSON.stringify(data))}catch(_){}
  data=imported;save();populateSettings();applyTheme();render();notify("تم استيراد النسخة الاحتياطية بنجاح");
 }catch(err){notify("ملف النسخة الاحتياطية غير صالح")}
 e.target.value="";
});
function download(blob,name){const a=document.createElement("a"),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$("#wipeBtn").addEventListener("click",()=>{
 if(!confirm("تحذير: سيتم حذف كل الدورات والسجلات والإعدادات. هل أنت متأكد؟"))return;
 if(!confirm("تأكيد أخير: لا يمكن التراجع عن مسح البيانات. هل تم تصدير نسخة احتياطية؟"))return;
 [KEY,PRE_KEY,RESTORE_KEY].forEach(k=>{try{localStorage.removeItem(k)}catch(_){}});
 data={schemaVersion:SCHEMA,settings:{...defaults},theme:"light",current:freshCycle(today(),{...defaults}),archive:[]};
 save();populateSettings();applyTheme();render();notify("تم مسح البيانات");
});

/* ===== التقارير: طباعة / CSV / JSON ===== */
$("#printBtn").addEventListener("click",()=>{navigate("reportsPage");window.print()});
const p2=v=>Math.round(v*100)/100,p4=v=>Math.round(v*1e4)/1e4;
$("#exportCsvBtn").addEventListener("click",()=>{
 const c=data.current,A=achievement(c),T=A.targets,es=[...c.entries].sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 const rows=[["التاريخ","الحالة","REASSIMBLE (ملف)","SUSPEND (ساعة)","TIME (ساعة)","نسبة REASSIMBLE %","نسبة SUSPEND %","نسبة TIME %","نسبة اليوم %"],
  ...es.map(e=>{const v=entryVals(e),d=dayPct(e,T);return[e.date,statusNames[e.status]||"حضور",v.files,v.suspend,v.time,p2(d.files),p2(d.suspend),p2(d.time),p2(d.total)]}),
  ["إجمالي الفترة","",A.files,A.suspendHours,A.timeHours,p2(A.filesPct),p2(A.suspendPct),p2(A.timePct),p2(A.finalPct)],
  [],["ملخص نسبة الإنجاز"],["الفترة",`${c.startDate} → ${cycleEnd(c)}`],
  ["هدف REASSIMBLE",T.files],["هدف SUSPEND",T.suspend],["هدف TIME",T.time],
  ["إجمالي الملفات",A.files],["نسبة REASSIMBLE %",p2(A.filesPct)],["إجمالي ساعات SUSPEND",A.suspendHours],["نسبة SUSPEND %",p2(A.suspendPct)],["إجمالي ساعات TIME",A.timeHours],["نسبة TIME %",p2(A.timePct)],["نسبة الإنجاز النهائية %",p2(A.finalPct)]];
 const csv="﻿"+rows.map(r=>r.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")).join("\n");
 download(new Blob([csv],{type:"text/csv;charset=utf-8"}),`target-pro-report-${today()}.csv`);
});
$("#exportJsonBtn").addEventListener("click",()=>{
 const c=data.current,A=achievement(c),T=A.targets;
 const report={app:"Target Pro",type:"cycle-report",generatedAt:new Date().toISOString(),cycle:{start:c.startDate,end:cycleEnd(c)},
  targets:{reassimble:T.files,suspendHours:T.suspend,timeHours:T.time},
  totals:{reassimble:A.files,suspendHours:A.suspendHours,timeHours:A.timeHours},
  percentages:{reassimble:p4(A.filesPct),suspend:p4(A.suspendPct),time:p4(A.timePct),final:p4(A.finalPct)},
  days:[...c.entries].sort((a,b)=>String(a.date).localeCompare(String(b.date))).map(e=>{const v=entryVals(e),d=dayPct(e,T);return{date:e.date,status:e.status||"present",reassimble:v.files,suspendHours:v.suspend,timeHours:v.time,reassimblePct:p4(d.files),suspendPct:p4(d.suspend),timePct:p4(d.time),totalPct:p4(d.total)}})};
 download(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}),`target-pro-report-${today()}.json`);
});
$("#qualityStatus").addEventListener("change",()=>{$("#incentiveDeductionWrap").style.display=$("#qualityStatus").value==="partial"?"block":"none"});
$("#saveQualityBtn").addEventListener("click",()=>{data.current.qualityStatus=$("#qualityStatus").value;data.current.incentiveDeduction=Number($("#incentiveDeduction").value)||0;data.current.adminDeduction=Number($("#adminDeduction").value)||0;save();render();notify("تم حفظ تقييم الجودة والحافز")});
populateSettings();applyTheme();render();
if(migrated)notify("تم تحويل بياناتك إلى نظام EMS دون فقدان أي سجل، وحُفظت نسخة من بياناتك القديمة (الإعدادات ← تنزيل النسخة)",6500);
if("serviceWorker"in navigator&&location.protocol!=="file:")window.addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(()=>{}));
})();
