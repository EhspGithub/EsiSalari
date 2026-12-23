// node --import tsx --test scripts/test-archive.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultSnapshot, migrateDatabaseSnapshot, cleanupDemoDataSnapshot } from '../src/utils/db.ts';
import { computePeriodReportRows } from '../src/utils/payslipHelpers.ts';
import { runAllTwentyTestScenarios } from '../src/utils/payrollEngine.ts';
import { setLoanDeleted, loanRemovalBlock, employeeDependencies, protectedPeriod, lockedPeriod, periodId, setArchived, setPayslipDeleted } from '../src/utils/archive.ts';

const db = migrateDatabaseSnapshot(getDefaultSnapshot());
const a = db.attendanceRecords[0];
const id = periodId(a);
const stamp = '2026-12-21T11:00:00Z';
const employee = db.employees.find(e => e.id === a.employeeId);
const report = dbSnapshot => computePeriodReportRows({
  dbSnapshot, reportYear:a.year, fromMonth:a.month, toMonth:a.month,
  employeeIdFilter:a.employeeId, workshopFilter:'all', fallbackLaw:db.annualLaws[a.year]
}).rows;
const snapshot = report(db)[0].monthlyDetails[0];
const fp = { id, employeeId:a.employeeId, year:a.year, month:a.month, workshopId:employee.workshopId,
  snapshot, payment:{status:'paid', revisionHistory:[{note:'kept'}]} };
const issued = {...db, finalizedPayslips:[fp]};
test('personnel deletion requires a clean file', () => {
  const clean = {...employee,id:'new',currentContractId:'',contractHistory:[],hasPayrollHistory:false};
  assert.equal(employeeDependencies(db,clean),'');
  assert.ok(employeeDependencies(db,employee));
  for (const field of ['loans','settlements','salaryItemOverrides','attendanceRecords','finalizedPayslips','attendanceDeletionAuditLogs','smsHistory']) {
    assert.ok(employeeDependencies({...db,[field]:[{employeeId:'new'}]},clean),field);
  }
});
test('draft deletion, final and ledger protections', () => {
  const draft = {...a,status:'draft',isSubmitted:false};
  const clean = {...db,attendanceRecords:[draft],loans:[]};
  assert.equal(protectedPeriod(clean,a),false);
  assert.ok(protectedPeriod({...clean, attendanceRecords:[{...draft,status:'final'}]},a));
  assert.ok(protectedPeriod({...clean, finalizedPayslips:[fp]},a));
  assert.ok(protectedPeriod({...clean,loans:[{employeeId:a.employeeId, installments:[{deductionHistory:[{payslipId:id}]}]}]},a));
  assert.ok(lockedPeriod({...issued,attendanceRecords:[]},a));
});
test('archived work excludes draft and frozen salary, restore preserves payment and salary', () => {
  for (const source of [db,issued]) {
    const archived = setArchived(source,'attendanceRecords',id,stamp);
    assert.ok(lockedPeriod(archived,a));
    assert.ok(protectedPeriod(archived,a));
    assert.deepEqual(report(archived),[]);
    assert.equal(archived.loans,source.loans);
    assert.equal(archived.finalizedPayslips,source.finalizedPayslips);
    const reloaded = migrateDatabaseSnapshot(JSON.parse(JSON.stringify(archived)));
    assert.deepEqual(report(reloaded),[]);
    const restored = setArchived(reloaded,'attendanceRecords',id);
    assert.equal(report(restored)[0].monthlyDetails[0].netPayable,snapshot.netPayable);
    assert.deepEqual(restored.finalizedPayslips[0]?.payment,source.finalizedPayslips[0]?.payment);
  }
});
test('contract, personnel and payslip archive preserve financial history', () => {
  for (const [collection,key] of [['contracts',employee.currentContractId],['employees',employee.id],['finalizedPayslips',id]]) {
    const next = setArchived(issued,collection,key,stamp);
    assert.equal(next[collection].find(r=>r.id===key).archivedAt,stamp);
    assert.deepEqual(report(next)[0].monthlyDetails,report(issued)[0].monthlyDetails);
    assert.equal(report(next)[0].netPayable,report(issued)[0].netPayable);
    assert.equal(JSON.stringify(setArchived(next,collection,key)),JSON.stringify(issued));
  }
});
test('demo cleanup retains real dependencies and empty lists stay empty', () => {
  const {nextSnapshot} = cleanupDemoDataSnapshot(issued,{clearEmployees:true,clearAttendance:true,clearContracts:true,clearPayslips:true});
  assert.ok(nextSnapshot.employees.some(e=>e.id===a.employeeId));
  assert.ok(nextSnapshot.attendanceRecords.some(r=>periodId(r)===id));
  assert.ok(nextSnapshot.finalizedPayslips.some(p=>p.id===id));
  const empty = migrateDatabaseSnapshot({...db,employees:[],contracts:[],attendanceRecords:[]});
  for (const k of ['employees','contracts','attendanceRecords']) assert.deepEqual(empty[k],[]);
});
test('workshop archive survives reload without changing staff or payslips', () => {
  const next = setArchived(issued, 'workshops', employee.workshopId, stamp);
  assert.equal(next.employees, issued.employees);
  assert.equal(next.finalizedPayslips, issued.finalizedPayslips);
  const loaded = migrateDatabaseSnapshot(JSON.parse(JSON.stringify(next)));
  assert.equal(loaded.workshops.find(w => w.id === employee.workshopId).archivedAt, stamp);
  assert.equal(report(loaded)[0].netPayable, report(issued)[0].netPayable);
  const restored = setArchived(loaded, 'workshops', employee.workshopId);
  assert.equal(restored.workshops.find(w => w.id === employee.workshopId).archivedAt, undefined);
});
test('existing payroll scenarios', () => {
  const results = runAllTwentyTestScenarios(db.annualLaws[1405],db.workshops[0],db.salaryItemConfigs,employee,db.contracts);
  console.log('Payroll scenarios:',results.length);
  assert.deepEqual(results.filter(r=>!r.passed).map(r=>r.id),[]);
});

test('soft deletion preserves the paid slip, report and work across backup and restore',()=>{
  const deleted = setPayslipDeleted(issued,id,stamp);
  assert.equal(deleted.finalizedPayslips[0].payslipDeletedAt,stamp);
  assert.equal(deleted.attendanceRecords,issued.attendanceRecords);
  assert.ok(lockedPeriod(deleted,a));
  assert.equal(report(deleted)[0].monthlyDetails[0].netPayable,snapshot.netPayable);
  const reloaded=migrateDatabaseSnapshot(JSON.parse(JSON.stringify(deleted)));
  assert.equal(reloaded.finalizedPayslips[0].payslipDeletedAt,stamp);
  const restored=setPayslipDeleted(reloaded,id);
  assert.equal(restored.finalizedPayslips[0].payslipDeletedAt,undefined);
  assert.deepEqual(restored.finalizedPayslips[0].payment,fp.payment);
  assert.equal(restored.finalizedPayslips[0].snapshot.netPayable, snapshot.netPayable);
});

test('a removed draft keeps its source and is protected until restored',()=>{
  const deleted=setPayslipDeleted(db,id,stamp);
  assert.ok(protectedPeriod(deleted,a));
  assert.ok(lockedPeriod(deleted,a));
  assert.equal(deleted.attendanceRecords[0].payslipDeletedAt,stamp);
  const restored=setPayslipDeleted(deleted,id);
  assert.deepEqual(JSON.parse(JSON.stringify(restored)),JSON.parse(JSON.stringify(db)));
});

test('unused loans and advances remain recoverable after storage migration', () => {
  for (const type of ['loan', 'advance']) {
    const loan = { ...db.loans[0], id: 'new-' + type, type, isSeedData: false,
      paidInstallments: 0, remainingAmount: db.loans[0].totalAmount, totalDeductedAmount: 0,
      status: 'active', installments: [], history: [] };
    const original = { ...db, loans: [loan] };
    assert.equal(loanRemovalBlock(original, loan.id), '');
    const removed = migrateDatabaseSnapshot(setLoanDeleted(original, loan.id, true));
    assert.equal(removed.loans.length, 0);
    assert.deepEqual(removed.deletedLoans, [loan]);
    const restored = setLoanDeleted(removed, loan.id, false);
    assert.deepEqual(restored.loans, [loan]);
    assert.equal(setLoanDeleted(restored, loan.id, false), restored);
    const ref = {loanId: loan.id, enabled: true};
    for (const changes of [
      {paidInstallments: 1}, {earlySettlement: {amount: 100}}, {forgivenessRecords: [{}]},
      {installments: [{deductionHistory: [{}]}]}, {history: [{action:'payroll_revised'}]}
    ]) {
      const linked = {...original, loans: [{...loan, ...changes}]};
      assert.equal(setLoanDeleted(linked, loan.id, true), linked);
    }
    for (const linked of [
      {...original, attendanceRecords:[{...a, loanInstallmentDeductions:[ref]}]},
      {...original, finalizedPayslips:[{archivedAt:stamp, snapshot:{facilityDeductions:[ref]}}]}
    ]) assert.equal(setLoanDeleted(linked, loan.id, true), linked);
  }
});
