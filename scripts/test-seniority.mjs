import test from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultSnapshot, migrateDatabaseSnapshot } from '../src/utils/db.ts';
import { resolveSeniorityBase } from '../src/utils/seniorityBase.ts';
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

test('work coefficient and item-specific amount each apply once', () => {
  const partial=pay({attendance:{...attendance,actualWorkDays:15}});
  assert.equal(line(partial).amount,Math.round(908901/2));
  const custom=pay({salaryItemOverrides:[{id:'sen',employeeId:employee.id,scopeType:'year',
    year:1405,itemCode:'seniority_base',customAmount:887766}]});
  assert.equal(line(custom).amount,887766);
  assert.doesNotMatch(line(custom).formulaSummary,/ریال/);
});

test('preserve fixed contracts, manually set reference and other fiscal years', () => {
  for(const fixed of [0,678900]) {
    const result=pay({contract:{...contract,method:'custom_employer',seniorityMonthlySalary:fixed}});
    assert.equal(line(result)?.amount ?? 0,fixed);
  }
  const manual={...law,itemMeta:{monthlySeveranceBase:{status:'manual_entry'}}};
  assert.equal(line(pay({law:manual})).amount,500000);
  assert.equal(resolveSeniorityBase(employee,db.annualLaws[1404]).monthlyToman,db.annualLaws[1404].monthlySeveranceBase);
});

test('old flat-rate and new cumulative payslips retain their respective basis when edited', () => {
  const latest=pay();
  const old=pay({law:{...law,itemMeta:{monthlySeveranceBase:{status:'manual_entry'}}}});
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
