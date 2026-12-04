'use strict';

let calendarDate = '';
let calendarMode = 'month';
const calendarDateLabel = date => new Date(date + 'T12:00:00').toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric', year:'numeric'});
const calendarMonthValid = month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && +month.slice(0,4) >= 1900 && +month.slice(0,4) <= 9999;
const calendarDateValid = date => typeof date === 'string' && calendarMonthValid(date.slice(0,7)) && planValidDate(date);

const validReminderCents = cents => Number.isSafeInteger(cents) && cents > 0 && cents <= 999999999999;
const reminderMonthNumber = month => Number(month.slice(0,4))*12 + Number(month.slice(5,7))-1;

function monthlyReminderDate(row, month, respectEnd=true) {
 if (!calendarMonthValid(month) || month < row.date.slice(0,7)) return '';
 const date = planDate(row.date,reminderMonthNumber(month)-reminderMonthNumber(row.date),'monthly');
 return calendarDateValid(date) && (!respectEnd || !row.endsOn || date <= row.endsOn) ? date : '';
}

function validCalendarReminder(row) {
 if (!row || typeof row.id !== 'string' || !row.id || typeof row.title !== 'string' ||
     !row.title.trim() || row.title.length > 80 || !calendarDateValid(row.date) ||
     !validReminderCents(row.cents) || typeof row.paid !== 'boolean') return false;
 if (row.repeat === undefined) return row.overrides === undefined && row.endsOn === undefined;
 if (row.repeat !== 'monthly' || row.paid || !row.overrides || typeof row.overrides !== 'object' || Array.isArray(row.overrides)) return false;
 if (row.endsOn !== undefined && (!calendarDateValid(row.endsOn) || monthlyReminderDate(row,row.endsOn.slice(0,7)) !== row.endsOn)) return false;
 return Object.entries(row.overrides).every(([date,entry]) =>
  calendarDateValid(date) && monthlyReminderDate(row,date.slice(0,7),false) === date &&
  entry && validReminderCents(entry.cents) && typeof entry.paid === 'boolean');
}

function reminderOccurrence(row,date) {
 const override = row.overrides[date];
 return {id:row.id,title:row.title,date,cents:override?.cents ?? row.cents,paid:override?.paid ?? false,repeat:'monthly',kind:'reminder'};
}

function monthlyReminderOccurrences(row,month,today) {
 if (month) {
  const date=monthlyReminderDate(row,month);
  return date ? [reminderOccurrence(row,date)] : [];
 }
 // Agenda shows all unpaid dates through today, plus the next unpaid date.
 // Month view can reveal any later occurrence without storing an endless series.
 const result=[];
 for (let m=row.date.slice(0,7); calendarMonthValid(m); m=shiftMonth(m,1)) {
  const date=monthlyReminderDate(row,m);
  if (!date) break;
  const occurrence=reminderOccurrence(row,date);
  if (occurrence.paid) continue;
  result.push(occurrence);
  if (date > today) break;
 }
 return result;
}

function calendarPayments({month=null,today=now()}={}) {
 const reminders = (data.calendarReminders || []).flatMap(row => row.repeat === 'monthly'
  ? monthlyReminderOccurrences(row,month,today) : [{...row,kind:'reminder'}]);
 const installments = [];
 for (const debt of active()) {
  if (debt.group !== 'Debts' || debt.debtKind !== 'installment' || !Array.isArray(debt.plans)) continue;
  for (const plan of debt.plans) {
   if (!Array.isArray(plan?.schedule)) continue;
   for (const row of plan.schedule) {
    if (!calendarDateValid(row?.date) || !Number.isSafeInteger(row.cents)) continue;
    const cents = row.cents - planPaid(plan, row, debt.id);
    if (cents > 0) installments.push({date:row.date, cents, title:plan.name || debt.name, account:debt.name, kind:'installment', paid:false});
   }
  }
 }
 return reminders.concat(installments).sort((a,b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

function calendarMonthDays(month) {
 const [year,number] = month.split('-').map(Number);
 const first = new Date(year,number-1,1,12);
 const count = new Date(year,number,0,12).getDate();
 return {offset:first.getDay(), dates:Array.from({length:count},(_,i) => month + '-' + String(i+1).padStart(2,'0'))};
}

function openCalendar() {
 if (page !== 'calendar') {
  calendarDate = now();
  calendarMode = 'month';
 }
 page = 'calendar';
 currentAccount = null;
 accountMenuOpen = false;
 render();
}

function calendarRow(row, today) {
 const status = row.paid ? 'Paid' : row.date < today ? 'Overdue' : row.date === today ? 'Due today' : 'Upcoming';
 const content = `<span class="calendar-item-text"><strong>${esc(row.title)}</strong><small>${row.kind === 'installment' ? 'Installment · ' + esc(row.account) : row.repeat==='monthly' ? 'Monthly bill' : 'Payment reminder'} · ${status}</small></span><strong class="calendar-item-amount">${visibleMoney(row.cents)}</strong>`;
 return row.kind === 'reminder'
  ? `<button class="calendar-item calendar-reminder" type="button" data-calendar-edit="${esc(row.id)}" data-calendar-occurrence="${row.date}" aria-label="Edit payment reminder: ${esc(row.title)}">${content}</button>`
  : `<div class="calendar-item">${content}</div>`;
}

function calendarAgendaGroup(title, rows, today) {
 if (!rows.length) return '';
 const byDate = new Map();
 for (const row of rows) {
  if (!byDate.has(row.date)) byDate.set(row.date, []);
  byDate.get(row.date).push(row);
 }
 return `<section class="calendar-agenda-group"><h2>${title}</h2>${[...byDate].map(([date,items]) => `<h3>${calendarDateLabel(date)}</h3>${items.map(row => calendarRow(row,today)).join('')}`).join('')}</section>`;
}

function calendarView() {
 const today = now();
 const selected = calendarDateValid(calendarDate) ? calendarDate : today;
 const month = selected.slice(0,7);
 const payments = calendarPayments({month:calendarMode==='month'?month:null,today});
 const dayCounts = new Map();
 for (const row of payments) if (!row.paid) dayCounts.set(row.date,(dayCounts.get(row.date)||0)+1);
 const {offset,dates} = calendarMonthDays(month);
 const day = payments.filter(row => row.date === selected);
 const waiting = payments.filter(row => !row.paid);
 return `<section class="calendar-page" aria-labelledby="calendar-heading">
  <header class="calendar-header"><p class="eyebrow">PESITO A PESITO</p><h1 id="calendar-heading">Mi Calendario <span aria-hidden="true">✧</span></h1><p>See what’s due, and when.</p></header>
  <div class="calendar-tools"><div class="calendar-modes" role="group" aria-label="Calendar view"><button type="button" data-calendar-action="month" aria-pressed="${calendarMode==='month'}">Month</button><button type="button" data-calendar-action="agenda" aria-pressed="${calendarMode==='agenda'}">Agenda</button></div><button type="button" data-calendar-action="add">＋ Payment</button></div>
  ${calendarMode === 'month' ? `<section class="calendar-card" aria-label="Month calendar">
   <div class="calendar-month-head"><button type="button" data-calendar-action="previous" aria-label="Previous month" ${month==='1900-01'?'disabled':''}>‹</button><h2 aria-live="polite">${monthLabel(month)}</h2><button type="button" data-calendar-action="next" aria-label="Next month" ${month==='9999-12'?'disabled':''}>›</button></div>
   <div class="calendar-grid">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>`<span class="calendar-weekday">${d}</span>`).join('')}
    ${'<span aria-hidden="true"></span>'.repeat(offset)}
    ${dates.map(date => {const count=dayCounts.get(date)||0;return `<button type="button" data-calendar-day="${date}" aria-pressed="${date===selected}" ${date===today?'aria-current="date"':''} aria-label="${calendarDateLabel(date)}${count?', '+count+' due':''}"><span>${Number(date.slice(-2))}</span>${count?`<span class="calendar-dot" aria-hidden="true"></span>`:''}</button>`;}).join('')}
   </div><button type="button" class="calendar-today" data-calendar-action="today">Today</button>
  </section>
  <section class="calendar-agenda-group" aria-label="Payments on selected day"><h2 aria-live="polite">${calendarDateLabel(selected)}</h2>${day.length ? day.map(row=>calendarRow(row,today)).join('') : '<p class="calendar-empty">No payments on this date.</p>'}</section>`
  : `<div aria-label="Unpaid payments">${waiting.length ? calendarAgendaGroup('Overdue',waiting.filter(row=>row.date<today),today)+calendarAgendaGroup('Upcoming',waiting.filter(row=>row.date>=today),today) : '<p class="calendar-empty">No upcoming or overdue payments yet.</p>'}</div>`}
  <p class="calendar-help">Installments come from your saved purchase plans. Other reminders don’t change your balances. ${calendarMode==='agenda'?'For monthly bills, Agenda shows what’s overdue and the next unpaid date.':''}</p>
 </section>`;
}

function saveCalendarReminders(reminders) {
 const next = {...data,calendarReminders:reminders};
 try { localStorage.setItem(DATA_KEY,JSON.stringify(next)); }
 catch { toast('Could not save this reminder. Check browser storage and try again.'); return false; }
 data = next;
 return true;
}

function closeCalendarDialog() {
 const dialog = document.querySelector('#calendar-dialog');
 if (!dialog) return false;
 dialog.close();
 dialog.remove();
 return true;
}

function openCalendarReminder(row, occurrenceDate) {
 closeCalendarDialog();
 const monthly = row?.repeat === 'monthly';
 const occurrence = monthly ? reminderOccurrence(row,occurrenceDate) : row;
 const dialog = document.createElement('dialog');
 dialog.id = 'calendar-dialog';
 dialog.setAttribute('aria-labelledby','calendar-dialog-title');
 dialog.innerHTML = `<form class="calendar-form">
  <div class="calendar-dialog-head"><h2 id="calendar-dialog-title">${monthly?'Edit this month’s bill':row?'Edit payment reminder':'Add payment reminder'}</h2><button type="button" data-calendar-close aria-label="Close payment reminder">×</button></div>
  ${monthly?`<p><strong>${esc(row.title)}</strong><br>${calendarDateLabel(occurrence.date)}</p>`:`
  <label class="field"><span>Payment name</span><input name="title" value="${esc(row?.title||'')}" maxlength="80" required></label>
  <label class="field"><span>Due date</span><input type="date" name="date" value="${esc(row?.date||calendarDate||now())}" min="1900-01-01" max="9999-12-31" required></label>`}
  <label class="field"><span>Amount (USD)</span><input name="amount" value="${occurrence?(occurrence.cents/100).toFixed(2):''}" inputmode="decimal" placeholder="0.00" required></label>
  ${row?`<label class="calendar-paid"><input type="checkbox" name="paid" ${occurrence.paid?'checked':''}> Mark paid in calendar</label>`:'<label class="calendar-paid"><input type="checkbox" name="repeat"> Repeat monthly</label>'}
  <p class="calendar-help">${monthly?'Changes apply only to this bill. Other months keep their own amounts and paid status.':row?'This is a one-time reminder. No money moves when you save or mark it paid.':'A monthly bill repeats on the same day, or the last day of a shorter month. No money moves.'}</p>
  <p class="calendar-form-error" role="alert"></p>
  <div class="calendar-form-footer">${monthly&&(!row.endsOn||occurrence.date<row.endsOn)?'<button type="button" class="line" data-calendar-end>Stop after this bill</button>':!monthly&&row?'<button type="button" class="line" data-calendar-delete>Delete</button>':''}<button type="submit">Save reminder</button></div>
 </form>`;
 const form = dialog.querySelector('form');
 const error = form.querySelector('.calendar-form-error');
 const finish = message => { closeCalendarDialog(); render(true); toast(message); };
 dialog.addEventListener('cancel', e => { e.preventDefault(); closeCalendarDialog(); });
 dialog.querySelector('[data-calendar-close]').onclick = closeCalendarDialog;
 const del=dialog.querySelector('[data-calendar-delete]');
 if (del) del.onclick = () => {
  if (!confirm('Delete this calendar reminder? Your transactions will not change.')) return;
  if (saveCalendarReminders((data.calendarReminders||[]).filter(r=>r.id!==row.id))) finish('Reminder deleted');
 };
 const end=dialog.querySelector('[data-calendar-end]');
 if (end) end.onclick = () => {
  if (!confirm(`Stop repeating after ${calendarDateLabel(occurrence.date)}? Earlier reminders and transactions will not change.`)) return;
  const entry={...row,endsOn:occurrence.date};
  if (saveCalendarReminders(data.calendarReminders.map(r=>r.id===row.id?entry:r))) finish('Future reminders stopped');
 };
 form.onsubmit = e => {
  e.preventDefault();
  const fields = new FormData(form);
  const cents=planCents(fields.get('amount'));
  const paid=fields.has('paid');
  let entry;
  if (monthly) {
   const overrides={...row.overrides};
   if (!paid && cents===row.cents) delete overrides[occurrence.date];
   else overrides[occurrence.date]={cents,paid};
   entry={...row,overrides};
  } else {
   entry={id:row?.id||id(),title:String(fields.get('title')||'').trim(),date:fields.get('date'),cents,paid};
   if (!row && fields.has('repeat')) Object.assign(entry,{repeat:'monthly',overrides:{}});
  }
  if (!validReminderCents(cents)||!validCalendarReminder(entry)) {
   error.textContent = monthly?'Enter an amount greater than $0.00.':'Enter a name, a valid due date, and an amount greater than $0.00.'; return;
  }
  const list = data.calendarReminders || [];
  const reminders = row ? list.map(r=>r.id===row.id ? entry : r) : [...list,entry];
  if (saveCalendarReminders(reminders)) {
   calendarDate = monthly?occurrence.date:entry.date;
   finish('Reminder saved');
  }
 };
 document.body.append(dialog);
 dialog.showModal();
}

function handleCalendarButton(button) {
 if (page !== 'calendar') return false;
 const {calendarDay,calendarAction,calendarEdit,calendarOccurrence} = button.dataset;
 if (calendarDay && calendarDateValid(calendarDay)) {
  calendarDate = calendarDay; render(true);
  el(`[data-calendar-day="${calendarDay}"]`)?.focus({preventScroll:true});
  return true;
 }
 if (calendarEdit !== undefined) {
  const row = (data.calendarReminders||[]).find(r=>r.id===calendarEdit);
  if (row && (row.repeat!=='monthly' || (calendarDateValid(calendarOccurrence) && monthlyReminderDate(row,calendarOccurrence.slice(0,7))===calendarOccurrence))) openCalendarReminder(row,calendarOccurrence);
  return true;
 }
 switch (calendarAction) {
  case 'add': openCalendarReminder(); return true;
  case 'month': case 'agenda': calendarMode=calendarAction; break;
  case 'today': calendarDate=now(); break;
  case 'previous': case 'next': {
   const month = shiftMonth(calendarDate.slice(0,7),calendarAction==='previous'?-1:1);
   if (!calendarMonthValid(month)) return true;
   calendarDate = month === thisMonth() ? now() : month+'-01';
   break;
  }
  default: return false;
 }
 render(true);
 el(`[data-calendar-action="${calendarAction}"]`)?.focus({preventScroll:true});
 return true;
}
