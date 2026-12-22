import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateMonthlyPayroll } from '../src/utils/payrollEngine.ts';
import { DatabaseSync } from 'node:sqlite';
import { openPayroll } from '../electron/payroll.cjs';
import { SQLiteSession } from '../src/utils/payrollStorage.ts';
import { mobileSQLite } from '../src/utils/mobileSQLite.ts';
import { getDefaultSnapshot, readPayrollSnapshot, loadPayrollDatabase, savePayrollDatabase } from '../src/utils/db.ts';

function storage() {
  const values = new Map();
  return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
const legacy = () => ({...getDefaultSnapshot(), version:'1.38.0', exportedAt:'2026-01-01T00:00:00Z'});
const load = (session,local,source) => session.load(local,source,getDefaultSnapshot,readPayrollSnapshot);

test('upgrade reads the latest interrupted browser save, keeps both old stores, reopens SQLite and refuses stale writes',async t=>{
  const original=legacy();
  const before=structuredClone(original);
  const newer=structuredClone(original);
  newer.exportedAt='2026-02-01T00:00:00Z';
  newer.employees[0].fullName='آزمایش انتقال';
  newer.employees[1].archivedAt=newer.exportedAt;
  newer.finalizedPayslips=[{id:'p1',snapshot:{employee:newer.employees[0],attendance:newer.attendanceRecords[0],netPayable:123456}}];
  const localStorage=storage(), key='parsian_payroll_snapshot_fallback_v1';
  localStorage.setItem(key,JSON.stringify(newer));
  localStorage.setItem(key+'_pending',newer.exportedAt);
  let reads=0;
  const indexedDB={open(){
    const req={result:{transaction(){
      const tx={objectStore:()=>({get(){reads++;queueMicrotask(()=>tx.oncomplete());return {result:original}}})};
      return tx;
    }}};
    queueMicrotask(()=>req.onsuccess());return req;
  }};
  const payroll=openPayroll(':memory:');
  globalThis.window={indexedDB,localStorage,electronAPI:{payroll}};
  t.after(()=>{delete globalThis.window;payroll.close()});
  const first=await loadPayrollDatabase();
  assert.equal(first.employees[0].fullName,'آزمایش انتقال');
  assert.equal(first.employees[1].archivedAt,newer.exportedAt);
  assert.equal(JSON.stringify(first.finalizedPayslips[0].snapshot),JSON.stringify(newer.finalizedPayslips[0].snapshot));
  const stale=new SQLiteSession(payroll);
  await load(stale,localStorage,()=>assert.fail('stale legacy read'));
  const latest=structuredClone(first);
  latest.employees[0].fullName='ویرایش جدید';
  await savePayrollDatabase(latest);
  await assert.rejects(stale.save(first));
  assert.equal((await loadPayrollDatabase()).employees[0].fullName,'ویرایش جدید');
  assert.equal(reads,1);
  assert.equal(localStorage.getItem(key),JSON.stringify(newer));
  assert.deepEqual(original,before);
});

test('missing database, corrupt data and read errors never seed samples over existing payroll', async t=>{
  const store=openPayroll(':memory:');t.after(()=>store.close());
  const local=storage();
  for (const raw of [{}, {...legacy(),employees:null}, {...legacy(),finalizedPayslips:[{}]}])
    await assert.rejects(load(new SQLiteSession(store),local,async()=>raw));
  await assert.rejects(load(new SQLiteSession(store),local,async()=>{throw Error('locked')}));
  assert.equal(store.read(),null);
  const noData=async()=>null;
  local.setItem('nasim_app_upgrade_history_v1','[{}]');
  await assert.rejects(load(new SQLiteSession(store),local,noData));
  assert.equal(store.read(),null);
  const fresh=storage();
  await load(new SQLiteSession(store),fresh,noData);
  const replacement=openPayroll(':memory:');t.after(()=>replacement.close());
  await assert.rejects(load(new SQLiteSession(replacement),fresh,async()=>legacy()));
  assert.equal(replacement.read(),null);
  const broken={read:async()=>({revision:2,payload:'{'})};
  await assert.rejects(load(new SQLiteSession(broken),fresh,async()=>assert.fail('stale fallback')));
});

// Exercise the mobile adapter against real SQLite, simulating only the Capacitor message format.
for(const platform of ['android','ios'])test(platform+' transactions, large Unicode rows and interrupted migration',async t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  let fail=true;
  const adapter=await mobileSQLite(async(method,{statement,statements,values})=>{
    if(method==='execute')db.exec(statements);
    if(method==='beginTransaction')db.exec('BEGIN IMMEDIATE');
    if(method==='rollbackTransaction')db.exec('ROLLBACK');
    if(method==='commitTransaction')db.exec('COMMIT');
    if(method==='query'){
      const rows=db.prepare(statement).all(...values);
      return {values:platform==='ios'?[{ios_columns:Object.keys(rows[0]??{})},...rows]:rows};
    }
    if(method==='run'){
      db.prepare(statement).run(...values);
      if(fail&&statement.includes("VALUES ('current'"))throw Error('interrupted');
    }
    return {};
  });
  const raw=legacy(),local=storage();
  raw.workshops[0].logoDataUrl='آزمون📄'.repeat(175000);
  await assert.rejects(load(new SQLiteSession(adapter),local,async()=>raw),/interrupted/);
  assert.equal(db.prepare('SELECT count(*) n FROM payroll_state').get().n,0);
  fail=false;
  const session=new SQLiteSession(adapter);
  const result=await load(session,local,async()=>raw);
  const slot=name=>db.prepare('SELECT payload FROM payroll_state WHERE slot=?').get(name).payload;
  assert.equal(slot('legacy'),JSON.stringify(raw));
  assert.equal(result.workshops[0].logoDataUrl,raw.workshops[0].logoDataUrl);
  const before=slot('current');
  await session.save({...result,employees:[]});
  assert.equal(slot('previous'),before);
  fail=true;
  await assert.rejects(session.save(result),/interrupted/);
  assert.equal(slot('previous'),before);
  assert.equal((await load(new SQLiteSession(adapter),local,async()=>assert.fail())).employees.length,0);
});

test('native migration keeps calculated earnings, deductions and net pay identical',async t=>{
  const raw=legacy();
  const model=readPayrollSnapshot(structuredClone(raw));
  const calculate=db=>{
    const attendance=db.attendanceRecords[0];
    const employee=db.employees.find(e=>e.id===attendance.employeeId);
    return calculateMonthlyPayroll({
      employee, attendance, workshop:db.workshops.find(w=>w.id===employee.workshopId),
      contract:db.contracts.find(c=>c.id===employee.currentContractId),
      law:db.annualLaws[attendance.year], itemConfigs:db.salaryItemConfigsByYear[attendance.year],
      salaryItemOverrides:db.salaryItemOverrides,loans:db.loans,
    });
  };
  const expected=calculate(model);
  const local=storage();
  const store=openPayroll(':memory:');t.after(()=>store.close());
  const first=new SQLiteSession(store);
  const migrated=await load(first,local,async()=>raw);
  await first.save(migrated);
  const reopened=await load(new SQLiteSession(store),local,async()=>assert.fail());
  for(const copy of [migrated,reopened]){
    const actual=calculate(copy);
    assert.deepEqual(actual.earnings,expected.earnings);
    assert.deepEqual(actual.deductions,expected.deductions);
    assert.ok(expected.netPayable>0);
    assert.equal(actual.netPayable,expected.netPayable);
  }
});

test('migration refuses to activate a mismatched copy and does not mark the source migrated',async()=>{
  let row=null;
  const local=storage();
  const session=new SQLiteSession({read:async()=>row,write:async()=>{row={revision:1,payload:'{}'}}});
  await assert.rejects(load(session,local,async()=>legacy()),/verification failed/);
  assert.equal(local.getItem('nasim_sqlite_initialized_v1'),null);
  await assert.rejects(session.save(legacy()),/not initialized/);
});

test('SQLite rollback preserves both the last saved revision and the permanent migration copy',async()=>{
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const folder=mkdtempSync(join(tmpdir(),'nasim-sqlite-test-'));
  const file=join(folder,'payroll.sqlite');
  const local=storage(),raw=legacy();
  let db,store;
  try {
    store=openPayroll(file);
    const session=new SQLiteSession(store);
    const first=await load(session,local,async()=>raw);
    await session.save({...first,employees:[]});
    db=new DatabaseSync(file);
    db.exec("CREATE TRIGGER interrupted BEFORE INSERT ON payroll_state WHEN NEW.slot='current' BEGIN SELECT RAISE(ABORT,'interrupted'); END");
    await assert.rejects(session.save(first),/interrupted/);
    const rows=db.prepare('SELECT slot, revision, payload FROM payroll_state ORDER BY slot').all();
    assert.deepEqual(rows.map(r=>[r.slot,r.revision]),[['current',2],['legacy',1],['previous',1]]);
    assert.equal(rows[1].payload,JSON.stringify(raw));
    assert.equal(rows[2].payload,JSON.stringify(first));
    store.close();
    store=openPayroll(file);
    const result=await load(new SQLiteSession(store),local,async()=>assert.fail());
    assert.equal(result.employees.length,0);
  } finally {
    db?.close();store?.close();rmSync(folder,{recursive:true,force:true});
  }
});
