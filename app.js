(() => {
"use strict";
const KEY="targetProDataV1";
const defaults={baseSalary:5000,workDays:25,dailyTarget:405,salaryDivisor:30,filesPerOT:60,otPayPerHour:0,leaveEntitlement:0,unusedLeaveMultiplier:3,fridayPaid:true,fridayTarget:false,fridayCalcV2:true,suspendDivisor:145,timeDivisor:140};
const INCENTIVE_SLABS=[
 [131,135,700],[136,140,800],[141,145,925],[146,150,1050],[151,155,1200],
 [156,160,1350],[161,165,1525],[166,170,1700],[171,175,1910],[176,180,2120],
 [181,185,2360],[186,190,2600],[191,195,2870],[196,200,3140],[201,205,3440],
 [206,210,3740],[211,215,4040],[216,220,4340],[221,225,4640],[226,230,4940]
];
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const fmt=n=>Number(n||0).toLocaleString("ar-EG",{maximumFractionDigits:2});
const dateISO=d=>{const x=new Date(d);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`};
const today=()=>dateISO(new Date());
const uid=()=>`${Date.now()}-${Math.random().toString(16).slice(2,8)}`;
/* ساعات Suspend وTime: حقلان في سجل اليوم (suspendHours / timeHours). غيابهما في السجلات القديمة = صفر */
const hoursOf=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:0};
function ensureHourFields(d){const fix=es=>{if(Array.isArray(es))es.forEach(e=>{if(e&&typeof e==="object"){e.suspendHours=hoursOf(e.suspendHours);e.timeHours=hoursOf(e.timeHours)}})};fix(d.current&&d.current.entries);(Array.isArray(d.archive)?d.archive:[]).forEach(c=>fix(c&&c.entries))}
let data=load();
function freshCycle(start=today(),settings=defaults){return{id:uid(),startDate:start,endDate:null,entries:[],closedAt:null,settingsSnapshot:{...settings}}}
function load(){
 try{
  const d=JSON.parse(localStorage.getItem(KEY));
  if(d&&d.settings&&d.current){
   d.settings={...defaults,...d.settings};
   d.current.entries=Array.isArray(d.current.entries)?d.current.entries:[];
   d.current.settingsSnapshot={...d.settings,...(d.current.settingsSnapshot||{})};
   d.archive=Array.isArray(d.archive)?d.archive:[];
   ensureHourFields(d);
   return d;
  }
 }catch(e){console.warn("تعذر تحميل بيانات Target Pro:",e)}
 const settings={...defaults};
 return{settings,theme:"light",current:freshCycle(today(),settings),archive:[]};
}
function save(){localStorage.setItem(KEY,JSON.stringify(data))}
function notify(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(notify.timer);notify.timer=setTimeout(()=>t.classList.remove("show"),2400)}
function dayTarget(entry,settings=data.settings){if(entry.status==="absent"||entry.status==="leave"||entry.status==="holiday")return 0;if(entry.status==="friday"&&!settings.fridayTarget)return 0;return Number(settings.dailyTarget)||0}
function calcEntry(e,settings=data.settings){const ot=Number(e.otHours)||0;const extra=ot*(Number(settings.filesPerOT)||0);const target=dayTarget(e,settings);const base=Number(e.baseProduction)||0;return{target,base,extra,total:base+extra,variance:base-target,otHours:ot,suspend:hoursOf(e.suspendHours),time:hoursOf(e.timeHours)}}
/* احتساب الجمعة ضمن التارجت الشهري (fridayTarget):
   عند التفعيل تُضاف كل جمعة في الدورة إلى أيام التارجت (+تارجت يومي كامل) وتُحتسب بنسبة 100% دون اشتراط إنتاج.
   إن وُجد إنتاج فعلي يوم الجمعة يُكمَّل الفرق فقط، فيُحتسب اليوم مرة واحدة = الأكبر من (الفعلي، التارجت اليومي).
   fridayCalcV2 علامة إصدار: الدورات المؤرشفة قبل هذا التعديل لا تحملها فتبقى بحسابها القديم دون أي تغيير. */
const fridayOn=s=>!!(s&&s.fridayTarget&&s.fridayCalcV2);
function cycleEnd(c){
 if(c.endDate)return c.endDate;
 const [y,m,d]=String(c.startDate||"").split("-").map(Number);
 if(!y||!m||!d)return c.startDate||"";
 let n=new Date(y,m,d);if(n.getDate()!==d)n=new Date(y,m+1,0);
 n.setDate(n.getDate()-1);return dateISO(n);
}
function fridayDates(c,settings){
 if(!fridayOn(settings))return[];
 const set=new Set(),end=cycleEnd(c);
 if(/^\d{4}-\d{2}-\d{2}$/.test(c.startDate||"")&&end){
  const d=new Date(c.startDate+"T00:00:00");
  for(let i=0;i<400&&dateISO(d)<=end;i++){if(d.getDay()===5)set.add(dateISO(d));d.setDate(d.getDate()+1)}
 }
 (c.entries||[]).forEach(e=>{if(e.date&&new Date(e.date+"T00:00:00").getDay()===5)set.add(e.date)});
 return[...set].sort();
}
function fridayAdjust(c,settings){
 const daily=Number(settings.dailyTarget)||0,t=today(),byDate={};
 (c.entries||[]).forEach(e=>{byDate[e.date]=e});
 let credit=0,future=0;
 const rows=fridayDates(c,settings).map(date=>{const e=byDate[date],x=e?calcEntry(e,settings):{target:0,total:0},arrived=date<=t,cr=Math.max(0,daily-x.total);if(arrived)credit+=cr;else future+=cr;return{date,hasEntry:!!e,x,arrived,cr}});
 return{daily,rows,days:rows.length,credit,future};
}
function monthlyTargetInfo(c,settings){
 const daily=Number(settings.dailyTarget)||0,f=fridayAdjust(c,settings);
 return{target:daily*((Number(settings.workDays)||0)+f.days),fridayDays:f.days,credit:f.credit,futureCredit:f.future};
}
function cycleStats(c,settings=c.settingsSnapshot||data.settings){
 const es=c.entries||[];let target=0,base=0,extra=0,ot=0,attendance=0,absence=0,leave=0,holidays=0,fridays=0,surplus=0,deficit=0;
 es.forEach(e=>{const x=calcEntry(e,settings);target+=x.target;base+=x.base;extra+=x.extra;ot+=x.otHours;if(e.status==="present")attendance++;if(e.status==="absent")absence++;if(e.status==="leave")leave++;if(e.status==="holiday")holidays++;if(e.status==="friday")fridays++;surplus+=Math.max(0,x.total-x.target);deficit+=Math.max(0,x.target-x.total)});
 const days=es.filter(e=>e.status==="present"||e.status==="absent"||e.status==="leave").length;
 let fridayCredit=0,fridayDays=0;
 fridayAdjust(c,settings).rows.forEach(r=>{if(!r.arrived)return;const nt=Number(settings.dailyTarget)||0,nl=r.x.total+r.cr;target+=nt-r.x.target;surplus+=Math.max(0,nl-nt)-Math.max(0,r.x.total-r.x.target);deficit+=Math.max(0,nt-nl)-Math.max(0,r.x.target-r.x.total);fridayCredit+=r.cr;fridayDays++});
 const total=base+extra+fridayCredit;return{target,base,extra,total,ot,attendance,absence,leave,holidays,fridays,surplus,deficit,days,fridayCredit,fridayDays,achievement:target?total/target*100:0,avg:attendance?(base+extra)/attendance:0};
}
/* المعادلة المركزية لنسبة الإنجاز — المصدر الوحيد للوحة التحكم والتقارير والأرشيف وCSV والحافز:
   نسبة الإنجاز النهائية = نسبة الملفات + نسبة Suspend + نسبة Time
   نسبة الملفات = إجمالي الملفات ÷ التارجت الشهري × 100  (التارجت الشهري = التارجت اليومي × أيام العمل [+ الجمعات إن فُعّلت])
   نسبة Suspend = إجمالي ساعات Suspend ÷ معامل Suspend (145) × 100
   نسبة Time = إجمالي ساعات Time ÷ معامل Time (140) × 100
   لقطة إعدادات الدورات القديمة قد لا تحتوي المعاملين، فتُستخدم القيم الافتراضية (ولا ساعات فيها أصلًا = صفر). */
function achievement(c,settings=c.settingsSnapshot||data.settings){
 const s=cycleStats(c,settings),mt=monthlyTargetInfo(c,settings),es=c.entries||[];
 const sum=k=>Math.round(es.reduce((a,e)=>a+hoursOf(e[k]),0)*1e6)/1e6;
 const suspendHours=sum("suspendHours"),timeHours=sum("timeHours");
 const sd=Number(settings.suspendDivisor)>0?Number(settings.suspendDivisor):defaults.suspendDivisor;
 const td=Number(settings.timeDivisor)>0?Number(settings.timeDivisor):defaults.timeDivisor;
 const filesPct=mt.target>0?s.total/mt.target*100:0,suspendPct=suspendHours/sd*100,timePct=timeHours/td*100;
 return{files:s.total,actualFiles:s.base+s.extra,fridayCredit:s.fridayCredit,fridayDays:mt.fridayDays,monthlyTarget:mt.target,remaining:Math.max(0,mt.target-s.total-mt.futureCredit),suspendHours,timeHours,suspendDivisor:sd,timeDivisor:td,filesPct,suspendPct,timePct,finalPct:filesPct+suspendPct+timePct,stats:s,mt};
}
function formulaText(A){return `${fmt(A.filesPct)}% + ${fmt(A.suspendPct)}% + ${fmt(A.timePct)}% = ${fmt(A.finalPct)}%`}
function salary(c,settings=c.settingsSnapshot||data.settings){
 const A=achievement(c,settings),s=A.stats, day=(Number(settings.baseSalary)||0)/(Number(settings.salaryDivisor)||30);
 const absentDeduction=s.absence*day;
 const unused=Math.max(0,(Number(settings.leaveEntitlement)||0)-s.leave);
 const leaveBonus=unused*day*(Number(settings.unusedLeaveMultiplier)||0);
 const otPay=s.ot*(Number(settings.otPayPerHour)||0);
 const extra=Number(c.manualAdditions)||0, deductions=Number(c.manualDeductions)||0;
 const fridayDeduction=(!settings.fridayPaid)?s.fridays*day:0;
 const monthlyTarget=A.monthlyTarget,incentivePercent=A.finalPct;
 const slab=INCENTIVE_SLABS.find(x=>incentivePercent>=x[0] && incentivePercent<=x[1]);
 const grossIncentive=slab?slab[2]:0;
 const qualityStatus=c.qualityStatus||"eligible";
 const incentiveDeduction=Math.min(grossIncentive,Math.max(0,Number(c.incentiveDeduction)||0));
 const incentive=qualityStatus==="cancelled"?0:Math.max(0,grossIncentive-(qualityStatus==="partial"?incentiveDeduction:0));
 const adminDeduction=Math.max(0,Number(c.adminDeduction)||0);
 const net=(Number(settings.baseSalary)||0)-absentDeduction-fridayDeduction+leaveBonus+otPay+extra-deductions+incentive-adminDeduction;
 return{base:Number(settings.baseSalary)||0,day,absentDeduction,fridayDeduction,unused,leaveBonus,otPay,extra,deductions,monthlyTarget,incentivePercent,slab,grossIncentive,qualityStatus,incentiveDeduction,incentive,adminDeduction,net,achievement:A};
}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
const statusNames={present:"حضور",absent:"غياب",leave:"عارضة مستخدمة",holiday:"إجازة",friday:"جمعة"};
function render(){
 const c=data.current,s=cycleStats(c),pay=salary(c);$("#cycleDates").textContent=`من ${c.startDate} · ${c.entries.length} سجل`;
 const A=pay.achievement,mt=A.mt;
 // المتبقي لا يشمل رصيد الجمعات القادمة لأنها ستُحتسب تلقائيًا، فيبقى = الملفات المطلوب إنتاجها فعلًا
 $("#totalProduction").textContent=fmt(A.actualFiles);$("#totalTarget").textContent=fmt(A.monthlyTarget);$("#remainingTarget").textContent=fmt(A.remaining);
 const fn=$("#fridayNote");if(fn){fn.hidden=!mt.fridayDays;fn.textContent=mt.fridayDays?`يشمل التارجت ${fmt(mt.fridayDays)} جمعة · رصيد الجمعة المحتسب ${fmt(s.fridayCredit)} ملف داخل نسبة الإنجاز فقط`:""}
 $("#achievementText").textContent=`${fmt(A.finalPct)}%`;$("#achievementBar").style.width=`${Math.min(100,A.finalPct)}%`;renderAchievement(A);
 $("#totalSurplus").textContent=fmt(s.surplus);$("#totalOT").textContent=fmt(s.ot);$("#attendanceDays").textContent=fmt(s.attendance);$("#salaryNet").textContent=fmt(pay.net);
 $("#salaryPageNet").textContent=`${fmt(pay.net)} ج.م`;

 $("#salaryBreakdown").innerHTML=breakdown([
 ["المرتب الأساسي",pay.base],["قيمة اليوم",pay.day],["خصم الغياب", -pay.absentDeduction],["خصم أيام الجمعة", -pay.fridayDeduction],["مكافأة العارضة غير المستخدمة",pay.leaveBonus],["مقابل الساعات الإضافية",pay.otPay],["حافز التارجت الشهري",pay.incentive],["إضافات يدوية",pay.extra],["خصومات إضافية",-pay.deductions],["الخصم الإداري",-pay.adminDeduction],["صافي المرتب المتوقع",pay.net,true]
 ]);
 $("#incentiveAmount").textContent=`${fmt(pay.incentive)} جنيه`;
 $("#incentiveRange").textContent=`نسبة الإنجاز ${fmt(pay.incentivePercent)}% · التارجت الشهري ${fmt(pay.monthlyTarget)} ملف`;
 $("#incentiveBadge").textContent=pay.qualityStatus==="cancelled"?"ملغي بسبب الجودة":pay.slab?"ضمن شريحة مستحقة":"لم يصل للشريحة الأولى";
 $("#incentiveBreakdown").innerHTML=breakdown([["الحافز قبل مراجعة الجودة",pay.grossIncentive],["خصم الجودة",pay.qualityStatus==="partial"?-pay.incentiveDeduction:0],["الحافز بعد الجودة",pay.incentive]]);
 $("#incentiveSlabsTable").innerHTML=`<table class="slabs-table"><thead><tr><th>نسبة الإنجاز</th><th>الحافز</th></tr></thead><tbody>${INCENTIVE_SLABS.map(x=>`<tr><td>${x[0]}% – ${x[1]}%</td><td>${fmt(x[2])} ج.م</td></tr>`).join("")}</tbody></table>`;
 $("#qualityStatus").value=pay.qualityStatus;
 $("#incentiveDeduction").value=Number(c.incentiveDeduction)||0;
 $("#adminDeduction").value=Number(c.adminDeduction)||0;
 $("#incentiveDeductionWrap").style.display=pay.qualityStatus==="partial"?"block":"none";
 renderEntries();renderArchive();renderCharts();renderReports();
}
function breakdown(rows){return rows.map(([n,v,total,unit])=>`<div class="break-row ${total?"total":""}"><span>${n}</span><b>${fmt(v)} ${unit??"ج.م"}</b></div>`).join("")}
/* بطاقة "تفاصيل نسبة الإنجاز" في لوحة التحكم: مساهمة كل مكوّن + الإجماليات (كلها من achievement()) */
function renderAchievement(A){
 const el=$("#achievementCard");if(!el)return;
 const sc=A.finalPct>100?100/A.finalPct:1; // إذا تجاوزت النسبة 100% يُقاس الشريط المركّب على المجموع
 const rows=[["files","نسبة إنجاز الملفات",`${fmt(A.files)} من ${fmt(A.monthlyTarget)} ملف`,A.filesPct],["suspend","نسبة Suspend",`${fmt(A.suspendHours)} من ${fmt(A.suspendDivisor)} ساعة`,A.suspendPct],["time","نسبة Time",`${fmt(A.timeHours)} من ${fmt(A.timeDivisor)} ساعة`,A.timePct]];
 el.innerHTML=`<div class="chart-head"><div><strong>تفاصيل نسبة الإنجاز</strong><p class="muted">مساهمة كل عنصر في النسبة النهائية</p></div><b class="ach-final">${fmt(A.finalPct)}%</b></div>
 <div class="stack-bar" role="img" aria-label="${esc(formulaText(A))}">${rows.map(r=>`<i class="seg ${r[0]}" style="width:${r[3]*sc}%"></i>`).join("")}</div>
 ${rows.map(r=>`<div class="ach-row"><div class="ach-top"><span><i class="dot ${r[0]}"></i>${r[1]}</span><b>${fmt(r[3])}%</b></div><div class="mini-progress"><i class="${r[0]}" style="width:${Math.min(100,r[3])}%"></i></div><small>${r[2]}</small></div>`).join("")}
 <p class="formula">${formulaText(A)}</p>`;
 const set=(id,v)=>{const x=$(id);if(x)x.textContent=fmt(v)};
 set("#suspendTotal",A.suspendHours);set("#timeTotal",A.timeHours);set("#filesTotal",A.actualFiles);set("#remainingMonthly",A.remaining);
}
function renderEntries(){
 const el=$("#entriesList"),es=[...data.current.entries].sort((a,b)=>b.date.localeCompare(a.date));
 const fa=fridayAdjust(data.current,data.settings),fmap={};fa.rows.forEach(r=>{if(r.arrived)fmap[r.date]=r});
 const items=es.map(e=>{const x=calcEntry(e),fr=fmap[e.date],tot=x.total+(fr?fr.cr:0),tg=fr?fa.daily:x.target;return{date:e.date,html:`<article class="record-card"><div class="record-main"><strong>${esc(e.date)} · ${statusNames[e.status]||"حضور"}</strong><small>أساسي ${fmt(x.base)} · إضافي ${fmt(x.extra)} ملف · ${fmt(x.otHours)} ساعة${x.suspend?` · Suspend ${fmt(x.suspend)} ساعة`:""}${x.time?` · Time ${fmt(x.time)} ساعة`:""}${fr&&fr.cr?` · رصيد جمعة ${fmt(fr.cr)}`:""}</small><div class="record-actions"><button class="mini-btn" data-edit="${e.id}">تعديل</button><button class="mini-btn" data-delete="${e.id}">حذف</button>${x.suspend?`<button class="mini-btn" data-clear="suspendHours" data-id="${e.id}">حذف Suspend</button>`:""}${x.time?`<button class="mini-btn" data-clear="timeHours" data-id="${e.id}">حذف Time</button>`:""}</div></div><div class="record-value"><b>${fmt(tot)}</b><small>من ${fmt(tg)} ملف</small></div></article>`}});
 fa.rows.forEach(r=>{if(r.arrived&&!r.hasEntry)items.push({date:r.date,html:`<article class="record-card"><div class="record-main"><strong>${esc(r.date)} · جمعة محتسبة</strong><small>رصيد تلقائي 100% من التارجت اليومي دون تسجيل إنتاج</small></div><div class="record-value"><b>${fmt(r.cr)}</b><small>من ${fmt(fa.daily)} ملف</small></div></article>`})});
 items.sort((a,b)=>b.date.localeCompare(a.date));
 el.innerHTML=items.length?items.map(i=>i.html).join(""):`<div class="empty-state">لا توجد سجلات بعد<br>ابدأ بتسجيل إنتاجك اليومي.</div>`;
}
function renderArchive(){
 const el=$("#archiveList");el.innerHTML=data.archive.length?[...data.archive].reverse().map(c=>{const s=cycleStats(c,c.settingsSnapshot||data.settings),p=salary(c,c.settingsSnapshot||data.settings);return `<article class="record-card"><div class="record-main"><strong>${esc(c.startDate)} ← ${esc(c.endDate||"—")}</strong><small>${fmt(s.base+s.extra)} إنتاج · ${fmt(p.achievement.finalPct)}% إنجاز · ${fmt(s.ot)} ساعة إضافية</small><div class="record-actions"><button class="mini-btn" data-detail="${c.id}">عرض التفاصيل</button></div></div><div class="record-value"><b>${fmt(p.net)}</b><small>جنيه متوقع</small></div></article>`}).join(""):`<div class="empty-state">الأرشيف فارغ حاليًا.<br>ستظهر الدورات هنا بعد إغلاقها.</div>`;
}
function bars(c,container){const es=[...c.entries].sort((a,b)=>a.date.localeCompare(b.date)).slice(-14);if(!es.length){container.innerHTML='<p class="muted">سجّل إنتاجك لعرض الرسم البياني</p>';return}const max=Math.max(1,...es.map(e=>calcEntry(e).total),...es.map(e=>calcEntry(e).target));container.innerHTML=es.map(e=>{const x=calcEntry(e);return `<div class="bar-group" title="${e.date}: ${fmt(x.total)} / ${fmt(x.target)}"><div class="bar" style="height:${Math.max(2,x.total/max*100)}%"></div><span class="bar-label">${e.date.slice(5)}</span></div>`}).join("")}
function renderCharts(){bars(data.current,$("#productionChart"));bars(data.current,$("#reportChart"))}
function renderReports(){const s=cycleStats(data.current),es=data.current.entries;$("#avgProduction").textContent=fmt(s.avg);$("#totalDeficit").textContent=fmt(s.deficit);$("#reportOT").textContent=fmt(s.ot);const best=es.reduce((a,b)=>!a||calcEntry(b).total>calcEntry(a).total?b:a,null);$("#bestDay").textContent=best?best.date.slice(5):"—";$("#bestDayValue").textContent=best?`${fmt(calcEntry(best).total)} ملف`:"0 ملف";const pay=salary(data.current),A=pay.achievement;$("#reportSummary").innerHTML=breakdown([["إجمالي الإنتاج الأساسي",s.base,0,"ملف"],["إنتاج الساعات الإضافية",s.extra,0,"ملف"],...(s.fridayDays?[["رصيد الجمعة المحتسب",s.fridayCredit,0,"ملف"]]:[]),[s.fridayDays?"إجمالي الإنتاج مع رصيد الجمعة":"إجمالي الإنتاج",s.total,0,"ملف"],["إجمالي التارجت",s.target,0,"ملف"],["التارجت الشهري",A.monthlyTarget,0,"ملف"],["نسبة إنجاز الملفات",A.filesPct,0,"%"],["إجمالي ساعات Suspend",A.suspendHours,0,"ساعة"],["نسبة Suspend",A.suspendPct,0,"%"],["إجمالي ساعات Time",A.timeHours,0,"ساعة"],["نسبة Time",A.timePct,0,"%"],["نسبة الإنجاز النهائية",A.finalPct,1,"%"],["أيام الحضور",s.attendance,0,"يوم"],["أيام الغياب",s.absence,0,"يوم"],["أيام العارضة المستخدمة",s.leave,0,"يوم"],["إجمالي الساعات الإضافية",s.ot,0,"ساعة"],["حافز الشريحة",pay.incentive]])+`<p class="formula">تفاصيل المعادلة: ${formulaText(A)}</p>`}
function navigate(id){$$(".page").forEach(p=>p.classList.toggle("active",p.id===id));$$(".nav-item").forEach(b=>b.classList.toggle("selected",b.dataset.page===id));if(id==="reportsPage")renderReports();window.scrollTo({top:0,behavior:"smooth"})}
function fillEntry(f,entry){f.elements.entryId.value=entry?.id||"";f.elements.status.value=entry?.status||"present";f.elements.baseProduction.value=entry?.baseProduction??0;f.elements.otHours.value=entry?.otHours??0;f.elements.suspendHours.value=entry?.suspendHours??0;f.elements.timeHours.value=entry?.timeHours??0;f.elements.notes.value=entry?.notes||"";$("#entryModalTitle").textContent=entry?"تعديل سجل الإنتاج":"إضافة إنتاج يومي";previewEntry()}
// إذا كان لليوم سجل فعلي يُفتح للتعديل بدل إنشاء سجل ثانٍ (يمنع تكرار اليوم واحتساب ساعاته مرتين)
function openEntry(entry){const f=$("#entryForm");f.reset();const ex=entry||data.current.entries.find(x=>x.date===today());f.elements.date.value=ex?.date||today();fillEntry(f,ex);$("#entryModal").showModal()}
function previewEntry(){const f=$("#entryForm"),h=Number(f.elements.otHours.value)||0;$("#entryPreview").textContent=`التارجت الأساسي: ${fmt(data.settings.dailyTarget)} ملف · إنتاج إضافي: ${fmt(h*data.settings.filesPerOT)} ملف · التارجت لا يتغير بالساعات الإضافية`}
function closeDialogs(){ $$("dialog[open]").forEach(d=>d.close()) }
$$("[data-page]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
$$("[data-open]").forEach(b=>b.addEventListener("click",()=>openEntry()));
$$("[data-close]").forEach(b=>b.addEventListener("click",closeDialogs));
$("#entryForm").addEventListener("input",e=>{if(e.target.name==="otHours")previewEntry()});
$("#entryForm").addEventListener("change",e=>{if(e.target.name!=="date")return;const f=e.currentTarget;if(f.elements.entryId.value)return;const ex=data.current.entries.find(x=>x.date===f.elements.date.value);if(ex){fillEntry(f,ex);notify("يوجد سجل لهذا اليوم: فُتح للتعديل بدل تكراره")}});
$("#entryForm").addEventListener("submit",e=>{e.preventDefault();const f=e.currentTarget,id=f.elements.entryId.value;const hrs=v=>{const t=String(v??"").trim().replace(",",".");return t===""?0:Number(t)};const sh=hrs(f.elements.suspendHours.value),th=hrs(f.elements.timeHours.value);if(!(Number.isFinite(sh)&&sh>=0&&sh<=24)||!(Number.isFinite(th)&&th>=0&&th<=24)){notify("ساعات Suspend وTime يجب أن تكون رقمًا بين 0 و24");return}const entry={id:id||uid(),date:f.elements.date.value,status:f.elements.status.value,baseProduction:Number(f.elements.baseProduction.value)||0,otHours:Number(f.elements.otHours.value)||0,suspendHours:Math.round(sh*1e4)/1e4,timeHours:Math.round(th*1e4)/1e4,notes:f.elements.notes.value};if(!entry.date){notify("اختر التاريخ");return}const duplicate=data.current.entries.find(x=>x.date===entry.date&&x.id!==id);if(duplicate&&!confirm("يوجد سجل لهذا التاريخ. هل تريد استبداله؟"))return;if(duplicate)data.current.entries=data.current.entries.filter(x=>x.id!==duplicate.id);if(id)data.current.entries=data.current.entries.map(x=>x.id===id?entry:x);else data.current.entries.push(entry);save();closeDialogs();render();notify("تم حفظ سجل اليوم")});
$("#entriesList").addEventListener("click",e=>{const clr=e.target.closest("[data-clear]");if(clr){const x=data.current.entries.find(v=>v.id===clr.dataset.id),k=clr.dataset.clear;if(x&&(k==="suspendHours"||k==="timeHours")&&confirm(`حذف ساعات ${k==="suspendHours"?"Suspend":"Time"} المسجلة في ${x.date}؟ (سجل الإنتاج نفسه يبقى كما هو)`)){x[k]=0;save();render();notify("تم حذف الساعات")}return}const edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-delete]");if(edit){const x=data.current.entries.find(x=>x.id===edit.dataset.edit);openEntry(x)}if(del&&confirm("هل تريد حذف سجل هذا اليوم نهائيًا؟")){data.current.entries=data.current.entries.filter(x=>x.id!==del.dataset.delete);save();render();notify("تم حذف السجل")}});
function startNewCycleDialog(){const s=cycleStats(data.current),p=salary(data.current);$("#cycleSummary").innerHTML=`الإنتاج: <strong>${fmt(s.base+s.extra)}</strong> ملف<br>${s.fridayDays?`رصيد الجمعة المحتسب: <strong>${fmt(s.fridayCredit)}</strong> ملف<br>`:""}التارجت الشهري المرجعي: <strong>${fmt(p.monthlyTarget)}</strong> ملف<br>نسبة الإنجاز النهائية: <strong>${fmt(p.incentivePercent)}%</strong><br>ساعات Suspend: <strong>${fmt(p.achievement.suspendHours)}</strong> · ساعات Time: <strong>${fmt(p.achievement.timeHours)}</strong><br>الحافز قبل الجودة: <strong>${fmt(p.grossIncentive)} جنيه</strong><br>الساعات الإضافية: <strong>${fmt(s.ot)}</strong><br>الحضور: <strong>${s.attendance}</strong> · الغياب: <strong>${s.absence}</strong> · العارضة: <strong>${s.leave}</strong><br>المرتب المتوقع: <strong>${fmt(p.net)} جنيه</strong>`;$("#cycleForm").elements.startDate.value="";$("#cycleModal").showModal()}
$("#newCycleBtn").addEventListener("click",startNewCycleDialog);
$("#archiveNewCycleBtn").addEventListener("click",startNewCycleDialog);
$("#cycleForm").addEventListener("submit",e=>{e.preventDefault();const start=e.currentTarget.elements.startDate.value;if(!start){notify("يجب اختيار تاريخ بداية الدورة");return}if(!confirm("سيتم حفظ الدورة الحالية في الأرشيف وإنشاء دورة جديدة. هل تؤكد؟"))return;if(start<data.current.startDate){if(!confirm("تاريخ البداية أقدم من بداية الدورة الحالية. هل تريد المتابعة؟"))return}const old=data.current;old.endDate=new Date(new Date(start+"T00:00:00").getTime()-86400000).toISOString().slice(0,10);old.closedAt=new Date().toISOString();old.settingsSnapshot={...data.settings};data.archive.push(old);data.current=freshCycle(start,data.settings);save();closeDialogs();render();navigate("dashboardPage");notify("تم حفظ الدورة وبدء دورة جديدة")});
$("#archiveList").addEventListener("click",e=>{const b=e.target.closest("[data-detail]");if(!b)return;const c=data.archive.find(x=>x.id===b.dataset.detail);if(!c)return;const s=cycleStats(c,c.settingsSnapshot||data.settings),p=salary(c,c.settingsSnapshot||data.settings);$("#detailTitle").textContent=`الدورة ${c.startDate} – ${c.endDate}`;$("#detailContent").innerHTML=`<div class="breakdown-card">${breakdown([["الإنتاج",s.base+s.extra,0,"ملف"],...(s.fridayDays?[["رصيد الجمعة المحتسب",s.fridayCredit,0,"ملف"]]:[]),["التارجت",s.target,0,"ملف"],["الإنجاز %",p.achievement.finalPct,0,"%"],...(p.achievement.suspendHours||p.achievement.timeHours?[["ساعات Suspend",p.achievement.suspendHours,0,"ساعة"],["ساعات Time",p.achievement.timeHours,0,"ساعة"]]:[]),["الساعات الإضافية",s.ot,0,"ساعة"],["الحضور",s.attendance,0,"يوم"],["الغياب",s.absence,0,"يوم"],["العارضة",s.leave,0,"يوم"],["المرتب المتوقع",p.net]])}</div><h3>السجلات اليومية</h3>${c.entries.map(e=>{const x=calcEntry(e,c.settingsSnapshot||data.settings);return `<div class="break-row"><span>${esc(e.date)} · ${statusNames[e.status]}</span><b>${fmt(x.total)} / ${fmt(x.target)}</b></div>`}).join("")||"لا توجد سجلات"}`;$("#detailModal").showModal()});
function populateSettings(){const f=$("#settingsForm");Object.entries(data.settings).forEach(([k,v])=>{const x=f.elements[k];if(x){if(x.type==="checkbox")x.checked=!!v;else x.value=v}})}
$("#settingsForm").addEventListener("submit",e=>{e.preventDefault();const f=e.currentTarget,next={...data.settings};Object.keys(next).forEach(k=>{const x=f.elements[k];if(x)next[k]=x.type==="checkbox"?x.checked:Number(x.value)});if(next.salaryDivisor<=0||next.workDays<=0){notify("تحقق من قيم أيام العمل وقاسم المرتب");return}if(!(next.suspendDivisor>0)||!(next.timeDivisor>0)){notify("معامل Suspend ومعامل Time يجب أن يكونا أكبر من صفر");return}data.settings=next;data.current.settingsSnapshot={...next};save();render();notify("تم حفظ الإعدادات")});

$("#themeBtn").addEventListener("click",()=>{data.theme=data.theme==="dark"?"light":"dark";applyTheme();save()});
function applyTheme(){document.body.classList.toggle("dark",data.theme==="dark");$("#themeBtn").textContent=data.theme==="dark"?"☀":"◐"}
$("#backupBtn").addEventListener("click",()=>{const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});download(blob,`target-pro-backup-${today()}.json`)});
$("#restoreBtn").addEventListener("click",()=>$("#restoreFile").click());
$("#restoreFile").addEventListener("change",async e=>{
 const file=e.target.files[0]; if(!file)return;
 try{
  const imported=JSON.parse(await file.text());
  if(!imported.settings||!imported.current||!Array.isArray(imported.archive))throw Error("invalid backup");
  if(!confirm("سيتم استبدال البيانات الحالية بالنسخة المختارة. هل تريد المتابعة؟"))return;
  // النسخ القديمة قد لا تحتوي إعداد الجمعة: تُكمَّل بالقيم الافتراضية الآمنة (الجمعة غير محتسبة) كما يفعل التحميل العادي
  imported.settings={...defaults,...imported.settings};
  imported.current.entries=Array.isArray(imported.current.entries)?imported.current.entries:[];
  imported.current.settingsSnapshot={...imported.settings,...(imported.current.settingsSnapshot||{})};
  ensureHourFields(imported); // النسخ القديمة بلا ساعات: تُضاف الحقول بقيمة صفر دون المساس بأي بيانات
  data=imported; save(); populateSettings(); applyTheme(); render(); notify("تم استيراد النسخة الاحتياطية بنجاح");
 }catch(err){notify("ملف النسخة الاحتياطية غير صالح");}
 e.target.value="";
});
function download(blob,name){const a=document.createElement("a"),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$("#wipeBtn").addEventListener("click",()=>{
 if(!confirm("تحذير: سيتم حذف كل الدورات والسجلات والإعدادات. هل أنت متأكد؟"))return;
 if(!confirm("تأكيد أخير: لا يمكن التراجع عن مسح البيانات. هل تم تصدير نسخة احتياطية؟"))return;
 localStorage.removeItem(KEY); data={settings:{...defaults},theme:"light",current:freshCycle(today(),{...defaults}),archive:[]};
 save(); populateSettings(); applyTheme(); render(); notify("تم مسح البيانات");
});
$("#printBtn").addEventListener("click",()=>{navigate("reportsPage");window.print()});
$("#exportCsvBtn").addEventListener("click",()=>{const fa=fridayAdjust(data.current,data.settings),fmap={};fa.rows.forEach(r=>{if(r.arrived)fmap[r.date]=r});const rows=[["التاريخ","الحالة","التارجت","الإنتاج الأساسي","الساعات الإضافية","إنتاج إضافي","الإجمالي","الفرق","ساعات Suspend","ساعات Time"],...data.current.entries.map(e=>{const x=calcEntry(e),fr=fmap[e.date];return fr?[e.date,statusNames[e.status]+" (مع رصيد الجمعة)",fa.daily,x.base,x.otHours,x.extra,x.total+fr.cr,x.total+fr.cr-fa.daily,x.suspend,x.time]:[e.date,statusNames[e.status],x.target,x.base,x.otHours,x.extra,x.total,x.variance,x.suspend,x.time]}),...fa.rows.filter(r=>r.arrived&&!r.hasEntry).map(r=>[r.date,"جمعة محتسبة",fa.daily,0,0,0,r.cr,r.cr-fa.daily,0,0]),...(()=>{const A=achievement(data.current),p2=v=>Math.round(v*100)/100;return[[],["ملخص نسبة الإنجاز"],["إجمالي الملفات المنجزة",A.files],["التارجت الشهري",A.monthlyTarget],["نسبة إنجاز الملفات %",p2(A.filesPct)],["إجمالي ساعات Suspend",A.suspendHours],["نسبة Suspend %",p2(A.suspendPct)],["إجمالي ساعات Time",A.timeHours],["نسبة Time %",p2(A.timePct)],["نسبة الإنجاز النهائية %",p2(A.finalPct)]]})()];const csv="\uFEFF"+rows.map(r=>r.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")).join("\n");download(new Blob([csv],{type:"text/csv;charset=utf-8"}),`target-pro-report-${today()}.csv`)});
$("#qualityStatus").addEventListener("change",()=>{$("#incentiveDeductionWrap").style.display=$("#qualityStatus").value==="partial"?"block":"none"});
$("#saveQualityBtn").addEventListener("click",()=>{data.current.qualityStatus=$("#qualityStatus").value;data.current.incentiveDeduction=Number($("#incentiveDeduction").value)||0;data.current.adminDeduction=Number($("#adminDeduction").value)||0;save();render();notify("تم حفظ تقييم الجودة والحافز")});
populateSettings();applyTheme();render();
if("serviceWorker"in navigator&&location.protocol!=="file:")window.addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(()=>{}));
})();