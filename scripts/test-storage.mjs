// node --import tsx --test scripts/test-storage.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDefaultSnapshot, readPayrollSnapshot, loadDatabaseFromIndexedDB,
  saveDatabaseToIndexedDB, scheduleDatabaseSave, flushDatabaseSave,
} from '../src/utils/db.ts';

test('reject incomplete backups before migration, accept empty and legacy collections', () => {
  const db = getDefaultSnapshot();
  for (const bad of [null, {}, {employees:[],workshops:[]}, {...db,employees:[{}]},
    {...db,attendanceRecords:[{}]}, {...db,loans:[{}]}, {...db,finalizedPayslips:[{id:'invalid'}]},
    {...db,contracts:'bad'}, {...db,settlements:null}]) assert.throws(() => readPayrollSnapshot(bad));
  const empty = readPayrollSnapshot({ version:'1.10.0', employees:[], workshops:[], contracts:[], attendanceRecords:[] });
  for (const key of ['employees','workshops','loans','attendanceRecords','settlements','finalizedPayslips'])
    assert.equal(empty[key].length,0);
});

test('read failures never trigger a write, interrupted saves recover, and retries persist the newest snapshot', async t => {
  const memory = new Map();
  let stored, fault, writes = 0;
  const change = value => ({...getDefaultSnapshot(), employees:[], workshops:[], demoDataCleared:true,
    attendanceRecords:[], loans:[], contracts:[], settlements:[], salarySettingsAuditLogs:[{id:value}]});
  const id = snapshot => snapshot.salarySettingsAuditLogs[0]?.id;
  const handle = {
    transaction() {
      const tx = {objectStore:()=>({
        get() {
          const request = {result:stored};
          queueMicrotask(()=>fault==='read' ? tx.onabort() : tx.oncomplete());
          return request;
        },
        put(value) {
          writes++;
          queueMicrotask(()=>{
            if (fault==='write') return tx.onabort();
            stored = structuredClone(value);
            tx.oncomplete();
          });
        },
      })};
      return tx;
    },
  };
  globalThis.window = {
    localStorage:{
      setItem:(k,v)=>memory.set(k,v), getItem:k=>memory.get(k)??null, removeItem:k=>memory.delete(k),
    },
    indexedDB:{open(){
      const req = {result:handle};
      queueMicrotask(()=>req.onsuccess());
      return req;
    }},
  };
  t.after(()=>{delete globalThis.window});
  stored = {...change('old'),exportedAt:'2020-01-01T00:00:00.000Z'};
  fault='read';
  await assert.rejects(loadDatabaseFromIndexedDB());
  assert.equal(writes,0);
  assert.equal(memory.size,0);
  fault='write';
  const failed = await new Promise(resolve=>{
    scheduleDatabaseSave(change('new'),180,resolve);
    flushDatabaseSave();
  });
  assert.equal(failed,true);
  assert.equal(id(stored),'old');
  fault=undefined;
  assert.equal(id(await loadDatabaseFromIndexedDB()),'new');
  const pending=['A','B','C'].map(key=>saveDatabaseToIndexedDB(change(key)));
  await Promise.all(pending);
  assert.equal(id(stored),'C');
  assert.equal(id(await loadDatabaseFromIndexedDB()),'C');
  const before = writes;
  stored = {employees:'invalid'};
  await assert.rejects(loadDatabaseFromIndexedDB());
  assert.equal(writes,before);
  assert.deepEqual(stored,{employees:'invalid'});
});
