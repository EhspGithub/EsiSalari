import test from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultSnapshot, migrateDatabaseSnapshot } from '../src/utils/db.ts';
import { calculateMonthlyPayroll, inheritCopiedFlags, resetSalaryOverrides,
  resolveEffectiveEmployeeItemOverride as resolve } from '../src/utils/payrollEngine.ts';
import { payrollFooterNotes, syncAutoCalculationNotes } from '../src/utils/payslipHelpers.ts';

const db = migrateDatabaseSnapshot(getDefaultSnapshot());
const employee = { ...db.employees[1], previousYearsExperience: 3, maritalStatus: 'married',
  insuranceStatus: 'insured', taxExemptionStatus: 'normal' };
const attendance = { ...db.attendanceRecords[0], employeeId: employee.id, year: 1405, month: 9,
  actualWorkDays: 20, weeklyWorkHours: 33, calculationBaseDays: 30, paidLeaveDays: 0, sickLeaveDays: 0 };
const configs = db.salaryItemConfigs;
const pay = (salaryItemOverrides = [], itemConfigs = configs, person = employee) => calculateMonthlyPayroll({
  employee: person, attendance, salaryItemOverrides, itemConfigs, loans: [], law: db.annualLaws[1405],
  contract: db.contracts.find(c => c.id === employee.currentContractId),
  workshop: db.workshops.find(w => w.id === employee.workshopId),
});
const ov = { id: 'annual', employeeId: employee.id, itemCode: 'seniority_base',
  year: 1405, scopeType: 'year', isInsurable: false };
const line = result => result.earnings.find(e => e.code === ov.itemCode);
const note = (result, key) => result.structuredExplanations.find(n => n.key === key)?.text;

test('individual insurance choice inherits global tax and amount, with per-period explanations', () => {
  const global = configs.map(c => c.code === ov.itemCode ? {...c, isTaxable: false} : c);
  const result = pay([ov, { id:'marriage', employeeId:employee.id, scopeType:'year', year:1405,
    itemCode:'marriage', showInPayslip:true, applyMonthlyWorkCoefficient:false }], global);
  assert.doesNotMatch(note(pay(), 'monthly_exclusions'), /تأهل/);
  assert.equal(line(result).amount, line(pay()).amount);
  assert.equal(line(result).isInsurable, false);
  assert.equal(line(result).isTaxable, false);
  assert.equal(line(pay([{...ov, employeeId:'another'}], global)).isInsurable, true);
  assert.match(note(result, 'insurance_exclusions'), /سنوات/);
  assert.match(note(result, 'tax_exclusions'), /سنوات/);
  assert.match(note(result, 'monthly_exclusions'), /تأهل|تاهل/);
  assert.equal(note(pay([ov],global,{...employee,taxExemptionStatus:'employer_discretion'}),'tax_exclusions'), undefined);
  assert.equal(note(pay([ov],global.map(c => c.code === ov.itemCode ? {...c,showInPayslip:false} : c)), 'insurance_exclusions'), undefined);
});

test('reset spans employees, preserving other periods, archived people and permanent settings outside year', () => {
  const other = { ...ov, id:'two', employeeId:'second', scopeType:'month', month:9 };
  const permanent = { ...ov, id:'perm', scopeType:'permanent', year:1403, isTaxable:false };
  const archived = { ...ov, id:'archived', employeeId:'archived' };
  const before = [ov, other, permanent, archived];
  const get = (list, year, id=employee.id) => resolve(list,id,ov.itemCode,year,9);
  assert.equal(get([ov],1406), undefined);
  assert.equal(get(before,1405).isTaxable,false);
  const after = resetSalaryOverrides(before,1405,new Set([employee.id,'second']));
  assert.equal(get(after,1405),undefined);
  assert.equal(get(after,1405,'second'),undefined);
  assert.equal(get(after,1405,'archived').id,archived.id);
  assert.equal(get(after,1406).id,permanent.id);
  assert.equal(get([...after,ov],1405).isInsurable,false);
  assert.equal(line(pay(after)).isInsurable,true);
});

test('old copies inherit matching flags without losing distinct values', () => {
  const base = configs.find(c => c.code === ov.itemCode);
  const [next] = inheritCopiedFlags([{...base,...ov,showInPayslip:base.isActive,customAmount:123,ratePercent:null}],1405,configs);
  assert.equal(next.isInsurable,false);
  assert.equal(next.isTaxable,undefined);
  assert.equal(next.customAmount,123);
});

test('draft notes refresh, preserving manual text and frozen footers', () => {
  const before = pay([ov]);
  const stored = syncAutoCalculationNotes('یادداشت دستی', [], before.dynamicExplanations);
  const draft = { ...pay(), attendance: {...attendance, ...stored} };
  const footer = payrollFooterNotes(draft);
  assert.deepEqual(footer.manualExtraLines, ['یادداشت دستی']);
  assert.doesNotMatch(footer.autoAndSyncedLines.join(' '), /بیمه سهم کارگر:.*سنوات/);
  assert.match(payrollFooterNotes({...draft,isFinalized:true}).autoAndSyncedLines.join(' '), /بیمه سهم کارگر:.*سنوات/);
});
