const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname,'..');
const store = new Map();
const context = vm.createContext({
 assert,console,crypto:require('node:crypto').webcrypto,performance:{getEntriesByType:()=>[]},
 localStorage:{getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value)},
 document:{querySelector:()=>null,addEventListener(){}},window:{addEventListener(){}},navigator:{}
});
for (const file of ['installments.js','calendar.js','app.js']) {
 const source=fs.readFileSync(path.join(root,file),'utf8').split('\ninstallBackGuard();')[0];
 vm.runInContext(source,context,{filename:file});
}
vm.runInContext(`
const a={id:'a',group:'Debts',debtKind:'installment',name:'Fictional lender A',opening:25000,plans:[{
 name:'Fictional couch',schedule:[{id:'one',date:'2099-01-31',cents:5000},{id:'two',date:'2099-02-28',cents:5000},{id:'last',date:'2099-03-31',cents:2200}],
 payments:[{tx:'paid',parts:[{installment:'one',cents:5000},{installment:'two',cents:2000}]}]
}]};
const b={id:'b',group:'Debts',debtKind:'installment',name:'Fictional lender B',opening:10000,plans:[{
 name:'Fictional books',schedule:[{id:'original',date:'2025-01-01',cents:4400,importedPaid:4400},{id:'later',date:'2099-04-01',cents:3800}],payments:[]
}]};
data={accounts:[a,b],transactions:[{id:'paid',account:'a',type:'Transfer',direction:'in',cents:7000,date:'2026-01-01',description:'Fictional early payment'}],categories:[]};
currentAccount='b';
const before=JSON.stringify(data);
assert.deepEqual(calendarPayments().map(({title,cents})=>[title,cents]),[['Fictional couch',3000],['Fictional couch',2200],['Fictional books',3800]]);
assert.ok(calendarPayments({month:'2099-01'}).some(r=>r.kind==='installment'&&r.date==='2099-01-31'&&r.paid&&r.cents===5000));
assert.equal(currentAccount,'b');
assert.equal(JSON.stringify(data),before);
assert.equal(planRemaining(b.plans[0]),3800);
assert.equal(calendarMonthDays('2028-02').dates.length,29);
assert.equal(calendarMonthDays('2026-12').offset,2);
assert.equal(calendarDateValid('2026-02-30'),false);
assert.equal(calendarDateValid('2028-02-29'),true);
assert.ok(normalize(data));
const row={id:'manual',title:'Fictional bill',date:'2099-02-28',cents:3456,paid:false};
assert.ok(saveCalendarReminders([row]));
assert.equal(balance(account('a')),18000);
assert.equal(data.transactions.length,1);
assert.deepEqual(normalize(JSON.parse(localStorage.getItem(DATA_KEY))).calendarReminders,[row]);
assert.equal(normalize({...data,calendarReminders:[row,row]}),null);
assert.equal(normalize({...data,calendarReminders:[{...row,cents:0}]}),null);
assert.ok(saveCalendarReminders([{...row,paid:true}]));
calendarMode='agenda';
assert.ok(!calendarView().includes('Fictional bill'));
calendarMode='month';calendarDate=row.date;
assert.ok(calendarView().includes('Fictional bill'));
assert.ok(calendarView().includes('Paid'));
const series={id:'series',title:'Fictional electricity',date:'2026-12-31',cents:7950,paid:false,repeat:'monthly',overrides:{}};
assert.equal(validCalendarReminder(series),true);
assert.equal(monthlyReminderDate(series,'2027-02'),'2027-02-28');
assert.equal(monthlyReminderDate(series,'2027-03'),'2027-03-31');
assert.equal(monthlyReminderDate(series,'2026-11'),'');
const updated={...series,overrides:{'2026-12-31':{cents:8832,paid:true}}};
assert.ok(saveCalendarReminders([updated]));
assert.deepEqual(monthlyReminderOccurrences(updated,'2026-12','2026-12-03').map(({cents,paid})=>[cents,paid]),[[8832,true]]);
assert.deepEqual(monthlyReminderOccurrences(updated,null,'2026-12-03').map(({date,cents,paid})=>[date,cents,paid]),[['2027-01-31',7950,false]]);
assert.deepEqual(monthlyReminderOccurrences(series,null,'2027-01-31').map(({date})=>date),['2026-12-31','2027-01-31','2027-02-28']);
assert.equal(normalize({...data,calendarReminders:[{...updated,overrides:{'2027-02-27':{cents:100,paid:false}}}]}),null);
const ended={...updated,endsOn:'2026-12-31'};
assert.ok(validCalendarReminder(ended));
assert.deepEqual(monthlyReminderOccurrences(ended,'2027-01','2026-12-03'),[]);
assert.equal(normalize(JSON.parse(localStorage.getItem(DATA_KEY))).calendarReminders[0].overrides['2026-12-31'].paid,true);
assert.equal(balance(account('a')),18000);
assert.equal(data.transactions.length,1);
console.log('Passed: month-end clamping, independent occurrence amounts and paid flags, Agenda, ending recurrence and JSON round trip.');
const estimates={...series,estimated:true,overrides:{
 '2027-01-31':{cents:7930,paid:true,estimated:false},
 '2027-03-31':{cents:8020,paid:false,estimated:false}
}};
const changed=editMonthlyReminder(estimates,'2027-02-28',{cents:9450,estimated:true,paid:false,future:true});
assert.ok(validCalendarReminder(changed));
assert.equal(reminderOccurrence(changed,'2026-12-31').cents,7950);
assert.equal(reminderOccurrence(changed,'2027-01-31').cents,7930);
assert.equal(reminderOccurrence(changed,'2027-01-31').paid,true);
assert.equal(reminderOccurrence(changed,'2027-02-28').cents,9450);
assert.equal(reminderOccurrence(changed,'2027-03-31').cents,8020);
assert.equal(reminderOccurrence(changed,'2027-04-30').cents,9450);
const confirmed=editMonthlyReminder(changed,'2027-02-28',{cents:9300,estimated:false,paid:true,future:false});
assert.deepEqual([reminderOccurrence(confirmed,'2027-02-28').cents,reminderOccurrence(confirmed,'2027-02-28').estimated],[9300,false]);
assert.equal(reminderOccurrence(confirmed,'2027-04-30').estimated,true);
assert.ok(saveCalendarReminders([confirmed,
 {...row,id:'today',date:'2027-02-25',cents:1000},
 {...row,id:'last-day',date:'2027-03-03',cents:2000,estimated:true},
 {...row,id:'outside',date:'2027-03-04',cents:5000},
 {...row,id:'overdue',date:'2027-02-24',cents:6000}
]));
const week=calendarUpcomingWeek('2027-02-25');
assert.deepEqual(week.rows.map(r=>r.id),['today','last-day']);
assert.equal(week.cents,3000);
assert.equal(week.estimated,true);
assert.deepEqual(calendarUpcomingWeek('2026-12-27').rows.map(r=>r.date),['2026-12-31']);
assert.ok(normalize(JSON.parse(localStorage.getItem(DATA_KEY))).calendarReminders[0].changes['2027-02-28'].estimated);
calendarMode='month';calendarDate='2027-02-28';
assert.ok(calendarView().includes('1 paid'));
assert.ok(calendarView().includes('calendar-check'));
assert.equal(data.transactions.length,1);
assert.equal(balance(account('a')),18000);
console.log('Passed: estimated and confirmed amounts, one-bill and future edits, paid history, seven-day boundaries, no ledger changes.');
console.log('Passed: multi-account installments, early/partial payments, final amounts, valid dates, backup compatibility and calendar-only reminders.');
`,context);
