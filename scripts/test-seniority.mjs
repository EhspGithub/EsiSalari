import test from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultSnapshot, migrateDatabaseSnapshot } from '../src/utils/db.ts';
import { parseSeniorityTable } from '../src/utils/seniorityOnline.ts';
import { resolveSeniorityBase, seniorityRates } from '../src/utils/seniorityBase.ts';
import { calculateMonthlyPayroll, recalculateFinalizedPayslipWithFrozenContext } from '../src/utils/payrollEngine.ts';

const db = migrateDatabaseSnapshot(getDefaultSnapshot());
const law = db.annualLaws[1405];
const contract = db.contracts.find(c => c.method === 'labor_law' && c.referenceYear === 1405);
const employee = { ...db.employees[3], currentContractId:contract.id, contractHistory:[], previousYearsExperience:2 };
const attendance = { ...db.attendanceRecords[0], year:1405, month:9, employeeId:employee.id,
  calculationBaseDays:30, actualWorkDays:30, weeklyWorkHours:44, paidLeaveDays:0, sickLeaveDays:0 };
const params = { employee, attendance, contract, law, workshop:db.workshops.find(w => w.id===employee.workshopId),
  itemConfigs:db.salaryItemConfigsByYear[1405], loans:[] };
const line = result => result.earnings.find(item => item.code === 'seniority_base');
const pay = (patch={}) => calculateMonthlyPayroll({...params,...patch});

test('1405 daily rials convert only after multiplication, using completed years', () => {
  for (const [years, monthly] of [[0,0],[0.99,0],[1,500001],[2,908901],[2.9,908901],[3,1310847],
    [12,5019021],[29,5789715]]) {
    const result=pay({employee:{...employee,previousYearsExperience:years}});
    assert.equal(line(result)?.amount ?? 0, monthly, String(years));
  }
  assert.equal(pay().seniorityBaseSnapshot.dailyRial,302967);
  assert.match(line(pay()).formulaSummary,/۳۰۲,۹۶۷ ریال/);
  assert.ok(resolveSeniorityBase({previousYearsExperience:30},law).warning);
});

test('work coefficient applies once and item-specific amount cannot mask table', () => {
  const partial=pay({attendance:{...attendance,actualWorkDays:15}});
  assert.equal(line(partial).amount,Math.round(908901/2));
  const custom=pay({salaryItemOverrides:[{id:'sen',employeeId:employee.id,scopeType:'year',
    year:1405,itemCode:'seniority_base',customAmount:887766}]});
  assert.equal(line(custom).amount,908901);
  assert.match(line(custom).formulaSummary,/ریال/);
});

test('year table takes precedence over fixed contracts and manual reference', () => {
  for(const fixed of [0,678900]) {
    const result=pay({contract:{...contract,method:'custom_employer',seniorityMonthlySalary:fixed}});
    assert.equal(line(result)?.amount ?? 0,908901);
  }
  const manual={...law,itemMeta:{monthlySeveranceBase:{status:'manual_entry'}}};
  assert.equal(line(pay({law:manual})).amount,908901);
  assert.equal(resolveSeniorityBase(employee,db.annualLaws[1404]).monthlyToman,559203);
});

test('old flat-rate and new cumulative payslips retain their respective basis when edited', () => {
  const latest=pay();
  const old=pay({frozenSeniorityBase:{years:2,monthlyToman:500000}});
  delete old.seniorityBaseSnapshot;
  old.law=law;
  for(const [snapshot,amount] of [[old,500000],[latest,908901]]) {
    const finalizedRecord={snapshot};
    assert.equal(line(pay({finalizedRecord})).amount,amount);
    const edited=recalculateFinalizedPayslipWithFrozenContext({finalizedRecord,
      revisedAttendance:{...attendance,overtimeHours:1},loans:[],fallbackContracts:[contract],fallbackItemConfigs:params.itemConfigs});
    assert.equal(line(edited).amount,amount);
  }
});

test('validate Persian rial rows, reject incomplete or wrong units, store by year and revert', () => {
  const rates = [...seniorityRates(1405), 1950000];
  rates[3] = 436947;
  const html = '<table><tr><th>سابقه</th><th>تجمیعی ۱۴۰۵ ریال</th></tr>' +
    rates.map((value,i) => '<tr><td>'+i+'</td><td>'+value.toLocaleString('fa-IR')+'</td></tr>').join('')+'</table>';
  for (const bad of [html.replace('ریال','تومان'),html.replace('>2<','>1<'),
    html.replace('۱۶۶٬۶۶۷','۱۶٬۶۶۷'),html.replace(/<tr><td>30.*?tr>/,'')])
    assert.throws(()=>parseSeniorityTable(bad,1405));
  assert.throws(()=>parseSeniorityTable(html,1404));
  const seniorityTable=parseSeniorityTable(html,1405);
  const restored=migrateDatabaseSnapshot(JSON.parse(JSON.stringify({...db, annualLaws:{
    ...db.annualLaws,1405:{...law,seniorityTable}
  }})));
  const person={...employee,previousYearsExperience:3};
  assert.equal(line(pay({employee:person,law:restored.annualLaws[1405]})).amount,1310841);
  assert.equal(line(pay({employee:person,law:{...law,seniorityTable:undefined}})).amount,1310847);
  assert.equal(line(pay({law:restored.annualLaws[1405],attendance:{...attendance,year:1404}})).amount,559203);
  assert.equal(line(pay({employee:person,law:{...law,seniorityTable:{...seniorityTable,dailyRials:[0]}}})).amount,1310847);
});

test('general salary setting cannot replace a table rate or revive a zero-year benefit', () => {
  const itemConfigs=params.itemConfigs.map(item=>item.code==='seniority_base'
    ? {...item,defaultAmount:888888,useCustomAmountOverride:true} : item);
  for (const [years,amount] of [[0,0],[1,500001],[2,908901],[3,1310847]]) {
    const result=pay({itemConfigs,employee:{...employee,previousYearsExperience:years,agreedSeniorityMonthly:777777},
      contract:{...contract,method:'custom_employer',seniorityMonthlySalary:999999}});
    assert.equal(line(result)?.amount??0,amount);
  }
});
