// node --import tsx --test scripts/test-insurance-completion.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultSnapshot, migrateDatabaseSnapshot } from '../src/utils/db.ts';
import { calculateMonthlyPayroll } from '../src/utils/payrollEngine.ts';
import { calculateInsuranceCompletion } from '../src/utils/insuranceCompletion.ts';
import { buildStandalonePayslipBodyHtml } from '../src/utils/payslipExport.ts';

const db = migrateDatabaseSnapshot(getDefaultSnapshot());
const staff = db.employees[1];
const assignment = { ...staff.contractHistory[0], completeInsuranceMonth: true };
const employee = { ...staff, contractHistory: [assignment] };
const law = db.annualLaws[1405];
const attendance = { ...db.attendanceRecords[0], employeeId: staff.id, year: 1405, month: 9,
  actualWorkDays: 30, weeklyWorkHours: 33.75, calculationBaseDays: 30,
  paidLeaveDays: 0, sickLeaveDays: 0 };
const defaults = { employee, law, attendance, workshop: db.workshops.find(w => w.id === employee.workshopId),
  contract: db.contracts.find(c => c.id === employee.currentContractId), itemConfigs: db.salaryItemConfigs, loans: [] };
const pay = (att = {}, props = {}) => calculateMonthlyPayroll({ ...defaults, attendance: { ...attendance, ...att }, ...props });
const authority = 'مرجع آزمایشی';
const estimate = pay({ insuranceCompletion: { authority } });
const confirmation = { authority, approval: { basis: estimate.insuranceCompletion.approvalBasis, confirmedAt: new Date().toISOString() } };
const approved = pay({insuranceCompletion: confirmation});

test('calendar length, leap Esfand and full precision coefficients', () => {
  for (const [year,month,days] of [[1404,12,29],[1403,12,30],[1405,9,30],[1405,1,31]]) {
    for (const weeklyWorkHours of [44,20,33.75]) {
      const result = pay({year,month,weeklyWorkHours});
      assert.equal(result.equivalentInsuranceDays,weeklyWorkHours/44*days);
      assert.equal(result.insuranceCompletion.ordinaryDays+result.insuranceCompletion.extraDays,days);
    }
  }
  assert.equal(pay({weeklyWorkHours:20}).equivalentInsuranceDays.toFixed(2),'13.64');
  assert.equal(estimate.equivalentInsuranceDays.toFixed(2),'23.01');
  assert.equal(pay({actualWorkDays:15}).equivalentInsuranceDays,estimate.equivalentInsuranceDays/2);
});
test('editable days, bounds and zero base', () => {
  const calc = insuranceCompletion => pay({insuranceCompletion}).insuranceCompletion;
  assert.equal(calc({}).ordinaryDays,23);
  assert.equal(calc({}).extraDays,7);
  assert.equal(calc({ordinaryDays:22}).extraDays,8);
  assert.equal(calc({ordinaryDays:22,extraDays:3}).extraDays,3);
  assert.equal(calc({extraDays:80}).extraDays,7);
  for(const input of [{extraDays:0},{extraDays:-1},{ordinaryDays:0},{ordinaryDays:32}]) {
    assert.equal(calc(input).cost,0);
    assert.equal(calc(input).deduction,0);
  }
});
test('example uses direct insurable base and all applicable rates', () => {
  const regular = { ...law, workerInsuranceRate:7, employerInsuranceRate:20, unemploymentInsuranceRate:3 };
  const full = calculateInsuranceCompletion(attendance,assignment.id,23.01,17124714,regular);
  assert.equal(full.cost,1563561);
  assert.equal(full.cost+Math.round(17124714*.07),2762291);
  const exempt = calculateInsuranceCompletion(attendance,assignment.id,23.01,17124714,{...regular,unemploymentInsuranceRate:0});
  assert.equal(exempt.cost,Math.round(17124714/23*7*.27));
});
test('approval is explicit, period-specific and cannot survive changed inputs', () => {
  assert.ok(estimate.insuranceCompletion.cost>0);
  assert.equal(estimate.insuranceCompletion.deduction,0);
  for(const input of [{...confirmation,authority:''},{...confirmation,extraDays:6},{...confirmation,authority:'changed'}]) {
    assert.equal(pay({insuranceCompletion:input}).insuranceCompletion.deduction,0);
  }
  assert.equal(pay({month:10,insuranceCompletion:confirmation}).insuranceCompletion.deduction,0);
  assert.equal(pay({insuranceCompletion:confirmation},{law:{...law,workerInsuranceRate:6}}).insuranceCompletion.deduction,0);
  assert.equal(pay({insuranceCompletion:confirmation},{contractAssignment:{...assignment,id:'other'}}).insuranceCompletion.deduction,0);
  assert.equal(pay({insuranceCompletion:confirmation},{contractAssignment:{...assignment,insuranceApplied:false}}).insuranceCompletion,undefined);
});
test('monthly confirmation without a reference requires explicit permission and matching calculation', () => {
  const estimate = pay().insuranceCompletion;
  const approval = { basis: estimate.approvalBasis, confirmedAt: new Date().toISOString() };
  const result = (permissionVerified, extraDays) => pay({ insuranceCompletion: {
    extraDays, approval: { ...approval, permissionVerified }
  }}).insuranceCompletion.deduction;
  assert.equal(estimate.deduction, 0);
  assert.equal(result(false), 0);
  assert.equal(result(true), estimate.cost);
  assert.equal(result(true, 4), 0);
});
test('one additional approved deduction, no change to ordinary payroll or shared template', () => {
  const baseline = pay({insuranceCompletion:confirmation},{employee:staff});
  assert.equal(baseline.insuranceCompletion,undefined);
  assert.equal(baseline.netPayable,estimate.netPayable);
  const cost = Math.round(baseline.insurableSalary / 23 * 7 * 30 / 100);
  assert.equal(approved.insuranceCompletion.deduction,cost);
  assert.equal(approved.totalDeductions,baseline.totalDeductions+cost);
  assert.equal(approved.netPayable,baseline.netPayable-cost);
  for(const key of ['earnings','grossSalary','workerInsurance','employerInsurance','unemploymentInsurance','incomeTax','finalCoefficient','weeklyWorkHours']) {
    assert.deepEqual(approved[key],baseline[key],key);
  }
  assert.equal(approved.deductions.filter(d=>d.code==='insurance_completion').length,1);
  const html = buildStandalonePayslipBodyHtml(approved,true);
  assert.match(html,/حق بیمه کارکرد عادی/);
  assert.match(html,/حق بیمه تکمیل سابقه/);
  assert.doesNotMatch(buildStandalonePayslipBodyHtml(estimate,true),/حق بیمه تکمیل سابقه/);
});
test('snapshot and backup round-trip, historical payment and frozen calculation', () => {
  const fp = {id:staff.id+'-1405-9',employeeId:staff.id,year:1405,month:9,snapshot:approved,
    payment:{status:'paid',revisionHistory:[]}};
  const restored = migrateDatabaseSnapshot(JSON.parse(JSON.stringify({...db,employees:[employee],
    attendanceRecords:[approved.attendance],finalizedPayslips:[fp]})));
  assert.equal(restored.employees[0].contractHistory[0].completeInsuranceMonth,true);
  assert.equal(restored.attendanceRecords[0].insuranceCompletionSnapshot.cost,approved.insuranceCompletion.cost);
  assert.equal(restored.finalizedPayslips[0].payment.status,'paid');
  assert.equal(pay({actualWorkDays:1},{employee:staff,finalizedRecord:restored.finalizedPayslips[0]}).netPayable,approved.netPayable);
  const old = pay({},{employee:staff});
  assert.equal(pay({},{finalizedRecord:{...fp,snapshot:old}}).insuranceCompletion,undefined);
});

test('payslip shows frozen dates, equivalent days and rounded monthly percent without duplicate leave', () => {
  const slip = structuredClone(approved);
  slip.contractAssignmentSnapshot = { ...assignment, startDate:'1405/01/12', endDate:'1405/12/29' };
  slip.monthlyWorkCoefficient = 0.9667;
  slip.earnings[0].coefficientLabel = 'ضریب پاره‌وقت ۷۶.۷۰٪ × ضریب کارکرد ماهانه ۹۶.۶۷٪ = ضریب نهایی ۷۴.۱۵٪';
  slip.isFinalized = true;
  const leave = 'مرخصی استحقاقی با حقوق: ۲ ساعت در کارکرد قابل قبول لحاظ شده و کسری از حقوق ایجاد نکرده است.';
  slip.attendance.syncedAutoNotes = [leave];
  slip.attendance.description = [leave, leave.replace('ساعت در', 'ساعت مرخصی استحقاقی در'), 'یادداشت دستی'].join('\n');
  const html = buildStandalonePayslipBodyHtml(slip,true);
  assert.match(html,/۱۴۰۵\/۰۱\/۱۲/);
  assert.match(html,/۱۴۰۵\/۱۲\/۲۹/);
  assert.ok(html.includes('تعداد روز کارکرد کامل معادل کارکرد بیمه‌ای'));
  assert.ok(html.includes('۲۳٫۰۱ روز'));
  assert.ok(html.includes('ماهانه ۹۷٪'));
  assert.ok(html.includes('۷۶.۷۰٪'));
  assert.equal(html.match(/مرخصی استحقاقی/g)?.length,1);
  assert.ok(html.includes('یادداشت دستی'));
  assert.equal(slip.monthlyWorkCoefficient,0.9667);
});
