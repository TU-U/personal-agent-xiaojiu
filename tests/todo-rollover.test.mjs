import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('unfinished daily todos carry automatically without reviving completed or deleted lineages',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'shiguang-todo-rollover-'));
 process.env.DATA_DIR=dir;process.env.SEED_DEMO='false';process.env.WORKER_MODE='true';
 const {save,get,all,remove,db}=await import('../server/store.mjs');
 const {rolloverTodos,carryTodo}=await import('../server/domain/notes/todo-days.mjs');
 try{
  const source=save('todo',{title:'写一页日记',day:'2030-01-01',done:false});
  const sameTitle=save('todo',{title:source.title,day:'2030-01-01',done:false});
  const done=save('todo',{title:'昨天已完成',day:'2030-01-01',done:true,completedAt:'2030-01-01T10:00:00Z'});
  const future=save('todo',{title:'下个月的计划',day:'2030-02-01',done:false});
  const supervised=save('todo',{title:'监督任务来源',day:'2030-01-01',done:false,supervisionTaskId:'task-1'});
  const deleted=save('todo',{title:'已删除的原始待办',day:'2030-01-01',done:false});remove(deleted.id,'todo',deleted.revision);
  assert.deepEqual(rolloverTodos(new Date('2030-01-01T15:59:59Z')),[]);
  const first=rolloverTodos(new Date('2030-01-01T16:00:00Z'));
  assert.equal(first.length,2);assert.ok(first.every(todo=>todo.day==='2030-01-02'));
  assert.deepEqual(new Set(first.map(todo=>todo.carriedFromId)),new Set([source.id,sameTitle.id]));
  assert.equal(get(source.id,'todo').revision,source.revision);assert.equal(get(source.id,'todo').day,'2030-01-01');
  for(const item of [done,future,supervised])assert.equal(get(item.id,'todo').revision,item.revision);
  const cursor=()=>db.prepare('SELECT MAX(seq) n FROM changes').get().n,before=cursor();
  assert.deepEqual(rolloverTodos(new Date('2030-01-02T12:00:00Z')),[]);assert.equal(cursor(),before);
  const latest=first.find(todo=>todo.carriedFromId===source.id);
  const manual=carryTodo(source.id,{revision:source.revision,targetDay:'2030-01-02'},new Date('2030-01-02T02:00:00Z'));
  assert.equal(manual.id,latest.id);
  save('todo',{...latest,title:'日记的新标题'},latest.revision);
  const finished=first.find(todo=>todo.carriedFromId===sameTitle.id);
  save('todo',{...finished,done:true,completedAt:'2030-01-02T03:00:00Z'},finished.revision);
  // Reopening after several offline days goes directly to today, preserving edits.
  const caughtUp=rolloverTodos(new Date('2030-01-05T02:00:00Z'));
  assert.equal(caughtUp.length,1);assert.equal(caughtUp[0].title,'日记的新标题');
  assert.equal(caughtUp[0].carriedRootId,source.id);assert.equal(caughtUp[0].carriedFromId,latest.id);
  assert.equal(all('todo').filter(todo=>todo.day==='2030-01-03'||todo.day==='2030-01-04').length,0);
  assert.equal(get(finished.id,'todo').done,true);
  // Deleting today's continuation must never resurrect an unfinished ancestor.
  remove(caughtUp[0].id,'todo',caughtUp[0].revision);
  assert.deepEqual(rolloverTodos(new Date('2030-01-05T03:00:00Z')),[]);
  assert.deepEqual(rolloverTodos(new Date('2030-01-06T03:00:00Z')),[]);
  // Compatibility with old manually carried history, including a deleted copy.
  const legacy=save('todo',{title:'旧版手动转移',day:'2030-01-01',done:false});
  const copy=carryTodo(legacy.id,{revision:legacy.revision,targetDay:'2030-01-06'},new Date('2030-01-06T03:00:00Z'));
  remove(copy.id,'todo',copy.revision);
  assert.deepEqual(rolloverTodos(new Date('2030-01-07T03:00:00Z')),[]);
  // Legacy todos without an explicit day use their Shanghai creation date.
  const noDay=save('todo',{title:'旧数据无日期',createdAt:'2030-01-06T18:00:00Z',done:false});
  assert.deepEqual(rolloverTodos(new Date('2030-01-07T03:00:00Z')),[]);
  const migrated=rolloverTodos(new Date('2030-01-08T03:00:00Z'));
  assert.equal(migrated.length,1);assert.equal(migrated[0].carriedFromId,noDay.id);assert.equal(migrated[0].carriedFromDay,'2030-01-07');
 }finally{db.close();await rm(dir,{recursive:true,force:true});}
});
