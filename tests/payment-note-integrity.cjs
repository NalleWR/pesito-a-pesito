const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appDir = path.join(__dirname, '..');
const saved = new Map();
const context = vm.createContext({
  assert,
  console,
  crypto: require('node:crypto').webcrypto,
  performance: {getEntriesByType: () => []},
  localStorage: {getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value)},
  document: {querySelector: () => null, addEventListener() {}},
  window: {addEventListener() {}},
  navigator: {}
});
for (const file of ['installments.js', 'app.js']) {
  const source = fs.readFileSync(path.join(appDir, file), 'utf8');
  vm.runInContext(source.split('\ninstallBackGuard();')[0], context, {filename: file});
}

vm.runInContext(`
render = () => {};
toast = () => {};
const fixtureDate = '2026-01-06';

function fixture({mode = 'installment', linked = true, adjustment = false} = {}) {
  const schedule = [
    {id: 'earlier', date: '2025-12-06', cents: 5000, importedPaid: 5000},
    ...planSchedule(fixtureDate, 'monthly', 6, 5000, 30000)
  ];
  const plan = {
    id: 'plan', name: 'Fictional purchase', schedule,
    payments: linked ? [{tx: 'credit', mode, parts: mode === 'balance' ? [] : [{installment: schedule[1].id, cents: 5000}]}] : [],
    adjustments: adjustment ? [{date: fixtureDate, delta: -300, reason: 'Test fixture'}] : []
  };
  data = {
    accounts: [
      {id: 'cash', name: 'Fictional Checking', group: 'Everyday Money', opening: 50000},
      {id: 'debt', name: 'Fictional Installments', group: 'Debts', debtKind: 'installment', opening: 30000, plans: [plan]},
      {id: 'other', name: 'Fictional Savings', group: 'Savings', opening: 20000}
    ],
    transactions: [
      {id: 'debit', link: 'pair', account: 'cash', direction: 'out', type: 'Transfer', cents: 5000, date: fixtureDate, entryOrder: 12, created: fixtureDate + 'T10:00:00Z', category: '', notes: 'Original note', description: 'Transfer to Fictional Installments'},
      {id: 'credit', link: 'pair', account: 'debt', direction: 'in', type: 'Transfer', cents: 5000, date: fixtureDate, entryOrder: 12, created: fixtureDate + 'T10:00:00Z', category: '', notes: 'Original note', description: 'Transfer from Fictional Checking'}
    ],
    categories: []
  };
  currentAccount = 'debt';
  return plan;
}

function edit(changes, from = 'ledger') {
  begin('Transfer', data.transactions.find(t => t.direction === 'out'), from);
  Object.assign(draft(), changes);
  commitEditor();
}

{
  const plan = fixture({adjustment: true});
  const oldAccounts = clone(data.accounts);
  const oldTransactions = clone(data.transactions);
  const oldTotals = walletMonthTotals('2026-01');
  assert.equal(planPaid(plan, plan.schedule[1]), 5000);
  assert.equal(planRemaining(plan), 25000);
  edit({notes: 'Updated note only'});
  // Only the text property changes on either transfer. Every other saved field is identical.
  assert.deepEqual(data.transactions, oldTransactions.map(t => ({...t, notes: 'Updated note only'})));
  assert.deepEqual(data.accounts, oldAccounts);
  assert.equal(expanded, 'debit');
  assert.deepEqual(walletMonthTotals('2026-01'), oldTotals);
  assert.equal(balance(account('cash')), 45000);
  assert.equal(balance(account('debt')), 25000);

  // Check the same serialized financial records survive the normal normalizer.
  data = normalize(JSON.parse(localStorage.getItem(DATA_KEY)));
  currentAccount = 'debt';
  const restoredPlan = account('debt').plans[0];
  assert.equal(planPaid(restoredPlan, restoredPlan.schedule[0]), 5000);
  assert.equal(planPaid(restoredPlan, restoredPlan.schedule[1]), 5000);
  assert.equal(planRemaining(restoredPlan), 25000);
  edit({notes: ''}, 'search');
  assert.equal(page, 'search');
  assert.equal(searchExpanded, 'debit');
  assert.deepEqual(data.transactions, oldTransactions.map(t => ({...t, notes: ''})));
  console.log('PASS notes can be edited or cleared without changing transfer IDs, allocations, history, totals, balances or saved records');
}

{
  const plan = fixture({mode: 'balance'});
  assert.equal(planUnapplied(plan), 5000);
  edit({notes: 'Extra payment note'});
  currentAccount = 'debt';
  assert.equal(planUnapplied(plan), 5000);
  assert.equal(planRemaining(plan), 30000);
  assert.equal(balance(account('debt')), 25000);
  console.log('PASS note edits preserve extra payments waiting for reconciliation');
}

for (const [label, changes] of [
  ['amount', {digits: '6000'}],
  ['source account', {from: 'other'}],
  ['destination account', {to: 'other'}],
  ['date', {date: '2026-01-07'}]
]) {
  const plan = fixture();
  const beforePlan = clone(plan);
  edit({...changes, notes: 'Edited with financial fields'});
  assert.deepEqual(plan, beforePlan);
  assert.equal(data.transactions.length, 2);
  assert.ok(data.transactions.every(t => t.link === 'pair'));
  assert.ok(data.transactions.every(t => t.id !== 'debit' && t.id !== 'credit'), label);
  const [out, incoming] = data.transactions;
  assert.equal(out.account, changes.from || 'cash');
  assert.equal(incoming.account, changes.to || 'debt');
  assert.ok(data.transactions.every(t => t.cents === Number(changes.digits || '5000')));
  assert.ok(data.transactions.every(t => t.date === (changes.date || fixtureDate)));
}
console.log('PASS existing amount, account and date edit paths are unchanged');

{
  fixture({linked: false});
  edit({notes: 'An unallocated transfer'});
  assert.ok(data.transactions.every(t => t.id !== 'debit' && t.id !== 'credit'));
  console.log('PASS unallocated transfers retain the existing edit path');
}
`, context, {filename: __filename + ':scenarios'});
