import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {FormEvent, KeyboardEvent} from 'react';
import {ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight, ListTodo, NotebookPen, Plus} from 'lucide-react';
import {contractPatch, contractPost} from './api';
import {calendarDateLabel, calendarDay, calendarKeyboardDay, calendarMonthLabel, calendarWeekdayLabel, calendarWeeks, isCalendarDay, shiftCalendarMonth} from './calendarDates';
import {openPetSource} from './PetReminderTable';
import {randomId} from './randomId';
import type {Bootstrap, Note, Todo} from './types';
import './CalendarPage.css';
import TodoTitle from './TodoTitle';

type CalendarPageProps = {
  data: Bootstrap;
  onRefresh: () => Promise<void>;
  onToast: (message: string) => void;
  onOpenNote: (note: Note) => void;
};

type DayEntries = {todos: Todo[]; reflections: Note[]};
const EMPTY_DAY: DayEntries = {todos: [], reflections: []};
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const REFLECTION_CATEGORY = 'category-reflection';
const REFLECTION_TAG = '每日复盘';
const REFLECTION_DATE_TAG = '复盘日期：';

function reflectionDay(note: Note) {
  if (note.type !== 'text') return;
  if (note.tags.includes(REFLECTION_TAG)) {
    const date = note.tags.find(tag => tag.startsWith(REFLECTION_DATE_TAG))?.slice(REFLECTION_DATE_TAG.length);
    if (date && isCalendarDay(date)) return date;
  }
  if (note.categoryId === REFLECTION_CATEGORY) return calendarDay(note.createdAt);
}

function groupEntries(todos: Todo[], notes: Note[]) {
  const entries = new Map<string, DayEntries>();
  function byDay(day: string) {
    const existing = entries.get(day);
    if (existing) return existing;
    const fresh: DayEntries = {todos: [], reflections: []};
    entries.set(day, fresh);
    return fresh;
  }
  todos.forEach(todo => byDay(todo.day || calendarDay(todo.createdAt)).todos.push(todo));
  notes.forEach(note => {
    const day = reflectionDay(note);
    if (day) byDay(day).reflections.push(note);
  });
  return entries;
}

export default function CalendarPage({data, onRefresh, onToast, onOpenNote}: CalendarPageProps) {
  const [today, setToday] = useState(calendarDay);
  const [selected, setSelected] = useState(today);
  const [active, setActive] = useState(today);
  const needGridFocus = useRef(false);
  const grid = useRef<HTMLTableElement>(null);
  const month = active.slice(0, 7);
  const monthLabel = calendarMonthLabel(month);
  const weeks = useMemo(() => calendarWeeks(month), [month]);
  const entries = useMemo(() => groupEntries(data.todos, data.notes), [data.todos, data.notes]);

  useEffect(() => {
    function tick() {
      const day = calendarDay();
      if (day === today) return;
      setToday(day);
      if (selected === today && active === today) {
        setSelected(day);
        setActive(day);
      }
      void onRefresh().catch(() => {});
    }
    const timer = window.setInterval(tick, 30_000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [active, selected, today, onRefresh]);

  useLayoutEffect(() => {
    if (!needGridFocus.current) return;
    needGridFocus.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${active}"]`)?.focus();
  }, [active]);

  function select(day: string) {
    setActive(day);
    setSelected(day);
  }

  function onGridKey(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const next = calendarKeyboardDay(day, event.key, event.shiftKey);
    if (!next) return;
    event.preventDefault();
    if (next === active) return;
    needGridFocus.current = true;
    setActive(next);
  }

  return <div className="calendar-page">
    <header className="calendar-page-header">
      <h1>日历</h1>
      <button type="button" className="calendar-control calendar-today" onClick={() => select(calendarDay())}>
        <CalendarDays size={17} aria-hidden="true"/>今天
      </button>
    </header>
    <div className="calendar-layout">
      <section className="calendar-board" aria-labelledby="calendar-month-heading">
        <header className="calendar-board-heading">
          <h2 id="calendar-month-heading" aria-live="polite">{monthLabel}</h2>
          <div className="calendar-month-controls">
            <button type="button" className="calendar-control" aria-label="上个月" onClick={() => select(shiftCalendarMonth(active, -1))}><ChevronLeft size={20} aria-hidden="true"/></button>
            <button type="button" className="calendar-control" aria-label="下个月" onClick={() => select(shiftCalendarMonth(active, 1))}><ChevronRight size={20} aria-hidden="true"/></button>
          </div>
        </header>
        <table ref={grid} className="calendar-month" role="grid" aria-labelledby="calendar-month-heading" data-month={month}>
          <thead><tr>{WEEKDAYS.map(day => <th key={day} scope="col" aria-label={`星期${day}`}>{day}</th>)}</tr></thead>
          <tbody>{weeks.map(week => <tr key={week[0]}>{week.map(day => {
            const {todos, reflections} = entries.get(day) ?? EMPTY_DAY;
            const detail = [todos.length ? `${todos.length} 项待办` : '', reflections.length ? `${reflections.length} 条复盘` : ''].filter(Boolean);
            return <td key={day} aria-selected={day === selected}>
              <button type="button" className="calendar-day" data-day={day} data-outside-month={!day.startsWith(month) || undefined}
                aria-label={[calendarDateLabel(day), ...detail].join('，')} aria-current={day === today ? 'date' : undefined}
                tabIndex={day === active ? 0 : -1} onClick={() => select(day)} onKeyDown={event => onGridKey(event, day)}>
                <span className="calendar-day-number">{Number(day.slice(-2))}</span>
                <span className="calendar-day-entries" aria-hidden="true">
                  {todos.length > 0 && <span className="calendar-day-entry calendar-day-todos"><span/>{todos.length} 项待办</span>}
                  {reflections.length > 0 && <span className="calendar-day-entry calendar-day-reflections"><span/>{reflections.length} 条复盘</span>}
                </span>
              </button>
            </td>;
          })}</tr>)}</tbody>
        </table>
        <footer className="calendar-legend" aria-label="日历标记">
          <span><i className="calendar-todo-dot"/>待办</span>
          <span><i className="calendar-reflection-dot"/>复盘</span>
        </footer>
      </section>
      <DayAgenda day={selected} today={today} entries={entries.get(selected) ?? EMPTY_DAY} onRefresh={onRefresh} onToast={onToast} onOpenNote={onOpenNote}/>
    </div>
  </div>;
}

type AgendaProps = Pick<CalendarPageProps, 'onRefresh' | 'onToast' | 'onOpenNote'> & {
  day: string;
  today: string;
  entries: DayEntries;
};

type AgendaDraft = {todo: string; reflection: string};
const EMPTY_DRAFT: AgendaDraft = {todo: '', reflection: ''};

function DayAgenda({day, today, entries: {todos, reflections}, onRefresh, onToast, onOpenNote}: AgendaProps) {
  const [drafts, setDrafts] = useState<Record<string, AgendaDraft>>({});
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [savingTitle, setSavingTitle] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const locks = useRef(new Set<string>());
  const operations = useRef(new Map<string, {content: string; id: string}>());
  function operationId(key: string, content: string) {
    const previous = operations.current.get(key);
    if (previous?.content === content) return previous.id;
    const id = randomId();
    operations.current.set(key, {content, id});
    return id;
  }
  const draft = drafts[day] ?? EMPTY_DRAFT;
  const past = day < today;
  const completed = todos.filter(todo => todo.done).length;
  const todoKey = `todo:${day}`;
  const reflectionKey = `reflection:${day}`;

  function updateDraft(field: keyof AgendaDraft, value: string, date = day) {
    setDrafts(current => {
      const next = {...current, [date]: {...(current[date] ?? EMPTY_DRAFT), [field]: value}};
      if (!next[date].todo && !next[date].reflection) delete next[date];
      return next;
    });
  }

  async function runAction(key: string, save: () => Promise<unknown>, afterSave?: () => void) {
    if (locks.current.has(key)) return;
    locks.current.add(key);
    setPending(new Set(locks.current));
    setErrors(current => ({...current, [key]: ''}));
    try {
      await save();
      afterSave?.();
      try { await onRefresh(); }
      catch { onToast('已保存，日历将在恢复连接后更新。'); }
    } catch (error) {
      setErrors(current => ({...current, [key]: (error as Error).message}));
    } finally {
      locks.current.delete(key);
      setPending(new Set(locks.current));
    }
  }

  function addTodo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = draft.todo.trim();
    if (!title || day < calendarDay()) return;
    void runAction(todoKey, () => contractPost('postTodos', '/todos', {title, day, opId: operationId(todoKey, title)}), () => {
      operations.current.delete(todoKey);
      updateDraft('todo', '');
    });
  }

  function addReflection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.reflection.trim();
    if (!content || locks.current.has(reflectionKey)) return;
    const opId = operationId(reflectionKey, content);
    void runAction(reflectionKey, () => contractPost('postNotes', '/notes', {
      title: `${calendarDateLabel(day)} · 每日复盘`, content, categoryId: REFLECTION_CATEGORY,
      tags: [REFLECTION_TAG, `${REFLECTION_DATE_TAG}${day}`], opId,
    }), () => {
      operations.current.delete(reflectionKey);
      updateDraft('reflection', '');
      onToast('复盘已保存');
    });
  }

  function toggleTodo(todo: Todo) {
    if (todo.supervisionTaskId || savingTitle) return;
    void runAction(todo.id, () => contractPatch('patchTodosById', `/todos/${encodeURIComponent(todo.id)}`, {
      day, done: !todo.done, revision: todo.revision,
    }));
  }

  return <aside className="calendar-agenda" aria-labelledby="calendar-agenda-heading">
    <header className="calendar-agenda-date">
      <CalendarDays size={21} strokeWidth={1.8} aria-hidden="true"/>
      <div>
        <p id="calendar-agenda-heading" aria-live="polite">{calendarDateLabel(day)}</p>
        <span>{calendarWeekdayLabel(day)}</span>
      </div>
      {day === today && <span className="calendar-agenda-today">今天</span>}
    </header>
    <section className="calendar-agenda-section" aria-labelledby="calendar-todos-heading">
      <div className="calendar-agenda-heading">
        <h2 id="calendar-todos-heading"><ListTodo size={18} strokeWidth={1.8} aria-hidden="true"/>待办</h2>
        {todos.length > 0 && <span>{completed} / {todos.length} 已完成</span>}
      </div>
      {todos.length > 0 ? <ul className="calendar-agenda-todos">
        {todos.map(todo => <li key={todo.id}>
          <div className="calendar-agenda-todo" data-done={todo.done || undefined}>
            {todo.supervisionTaskId
              ? <span className="calendar-todo-check" role="img" aria-label={todo.done ? '已完成' : '未完成'}>{todo.done && <Check size={14} aria-hidden="true"/>}</span>
              : <button type="button" className="calendar-todo-check" aria-pressed={todo.done} disabled={savingTitle || pending.has(todo.id)}
                  aria-label={todo.done ? `重新打开：${todo.title}` : `完成：${todo.title}`} onClick={() => toggleTodo(todo)}>{todo.done && <Check size={14} aria-hidden="true"/>}</button>}
            <TodoTitle todo={todo} disabled={savingTitle || pending.has(todo.id)} onBusy={setSavingTitle} onRefresh={onRefresh} onToast={onToast}/>
            {todo.supervisionTaskId && <button className="calendar-control calendar-supervision" type="button" aria-label={`查看监督记录：${todo.title}`} onClick={() => openPetSource({
              sourceKind: 'workRun', sourceId: todo.supervisionRunId || '',
              actionTarget: {page: 'workTasks', id: todo.supervisionTaskId!, runId: todo.supervisionRunId},
            })}><ArrowUpRight size={16} aria-hidden="true"/></button>}
          </div>
          {errors[todo.id] && <p className="calendar-error" role="alert">{errors[todo.id]}</p>}
        </li>)}
      </ul> : <p className="calendar-empty">这一天没有待办。</p>}
      {!past && <form className="calendar-todo-form" onSubmit={addTodo}>
        <input type="text" aria-label="新待办" placeholder="写下一件待办…" maxLength={160} value={draft.todo} readOnly={pending.has(todoKey)}
          onChange={event => updateDraft('todo', event.target.value)} onKeyDown={event => {if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault();}}/>
        <button type="submit" className="calendar-action" aria-label="添加待办" disabled={!draft.todo.trim() || pending.has(todoKey)}><Plus size={19} aria-hidden="true"/></button>
      </form>}
      {errors[todoKey] && <p className="calendar-error" role="alert">{errors[todoKey]}</p>}
    </section>
    <section className="calendar-agenda-section calendar-reflection-section" aria-labelledby="calendar-reflection-heading">
      <div className="calendar-agenda-heading"><h2 id="calendar-reflection-heading"><NotebookPen size={18} strokeWidth={1.8} aria-hidden="true"/>每日复盘</h2></div>
      {reflections.length > 0 && <ul className="calendar-reflections">
        {reflections.map(note => <li key={note.id}>
          <button type="button" className="calendar-reflection-note" onClick={() => onOpenNote(note)}>
            <span><strong>{note.title}</strong><span>{note.content}</span></span><ArrowUpRight size={17} aria-hidden="true"/>
          </button>
        </li>)}
      </ul>}
      <form className="calendar-reflection-form" onSubmit={addReflection}>
        <textarea aria-label="复盘内容" placeholder="今天有什么收获？" rows={3} maxLength={100_000} value={draft.reflection} readOnly={pending.has(reflectionKey)} onChange={event => updateDraft('reflection', event.target.value)}/>
        <button type="submit" className="calendar-action" disabled={!draft.reflection.trim() || pending.has(reflectionKey)}>{pending.has(reflectionKey) ? '正在保存…' : '保存复盘'}</button>
      </form>
      {errors[reflectionKey] && <p className="calendar-error" role="alert">{errors[reflectionKey]}</p>}
    </section>
  </aside>;
}
