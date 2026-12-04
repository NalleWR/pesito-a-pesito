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
console.log('Passed: multi-account installments, early/partial payments, final amounts, valid dates, backup compatibility and calendar-only reminders.');
`,context);
