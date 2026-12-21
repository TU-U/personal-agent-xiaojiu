import {z} from 'zod';
import {all,db,get,save,transaction} from '../../store.mjs';
import {validate} from '../../core/validation.mjs';
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
export const calendarDay=(value=new Date())=>formatter.format(new Date(value));
export const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
const fail=(message,status=422)=>Object.assign(new Error(message),{status});
const dayOf=todo=>todo.day||calendarDay(todo.createdAt);
const rootOf=todo=>todo.carriedRootId||todo.carriedFromId||todo.id;
function saveCarriedTodo(source,today){
 const root=rootOf(source);
 const target=save('todo',{title:source.title,day:today,timeZone:'Asia/Shanghai',done:false,completedAt:null,carriedFromId:source.id,carriedRootId:root,carriedFromDay:dayOf(source),carriedSourceRevision:source.revision});
 db.prepare('INSERT INTO operations(id,result) VALUES(?,?)').run('todo-carry:'+root+':'+today,JSON.stringify({id:target.id}));
 return target;
}

// Carry only the most recent occurrence of each task. Earlier copies are daily
// history, not separate unfinished tasks. Receipts also keep deleted copies final.
export function rolloverTodos(now=new Date()){
 const today=calendarDay(now);
 return transaction(()=>{
  const todos=all('todo'),byId=new Map(todos.map(todo=>[todo.id,todo])),heads=new Map();
  for(const todo of todos){
   const root=rootOf(todo),day=dayOf(todo),head=heads.get(root);
   if(!head||day>head.day||(day===head.day&&todo.createdAt>head.todo.createdAt))heads.set(root,{day,todo});
  }
  for(const receipt of db.prepare("SELECT id,result FROM operations WHERE id GLOB 'todo-carry:*'").all()){
   const match=/^todo-carry:(.+):(\d{4}-\d{2}-\d{2})$/.exec(receipt.id);
   if(!match)continue;
   const [,root,day]=match,head=heads.get(root);
   if(!head||day>=head.day)heads.set(root,{day,todo:byId.get(JSON.parse(receipt.result).id)});
  }
  const carried=[];
  for(const {day,todo} of heads.values()){
   // Upgraded tasks have their own daily runs and completion checks.
   if(day>=today||!todo||todo.done||todo.supervisionTaskId)continue;
   carried.push(saveCarriedTodo(todo,today));
  }
  return carried;
 });
}
export function carryTodo(id,input,now=new Date()){
 const body=validate(z.strictObject({revision:z.number().int().positive(),targetDay:z.string().refine(validDay)}),input);
 const today=calendarDay(now);if(body.targetDay!==today)throw fail('日期已变化，请刷新后加入今天的待办。',409);
 return transaction(()=>{
  const source=get(id,'todo');if(!source)throw fail('来源待办已删除，无法继续转移。',404);
  if((source.day||calendarDay(source.createdAt))>=today)throw fail('只能将之前日期的未完成待办加入今天。');
  const root=source.carriedRootId||source.carriedFromId||source.id,key='todo-carry:'+root+':'+today;
  const cached=db.prepare('SELECT result FROM operations WHERE id=?').get(key);
  if(cached){const target=get(JSON.parse(cached.result).id,'todo');if(!target)throw fail('今天的转移项已被删除；如需重新安排，请新建待办。',410);return target;}
  if(source.supervisionTaskId)throw fail('这条待办已升级，请从监督记录处理，不再复制为普通待办。',409);
  if(source.revision!==body.revision)throw fail('来源待办已更新，请刷新后重新选择。',409);
  if(source.done)throw fail('已完成的待办无需转移。');
  const existing=all('todo').find(item=>(item.day||calendarDay(item.createdAt))===today&&(item.carriedRootId||item.carriedFromId)===root);
  if(!existing)return saveCarriedTodo(source,today);
  db.prepare('INSERT INTO operations(id,result) VALUES(?,?)').run(key,JSON.stringify({id:existing.id}));return existing;
 });
}
export function installTodoCarry(app){app.post('/api/todos/:id/carry',(req,res)=>res.json(carryTodo(req.params.id,req.body)));}
