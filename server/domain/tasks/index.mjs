import {all,get} from '../../store.mjs';
import {installWorkTasks} from './execution/work-tasks.mjs';
import {installImportantEventRoutes} from './events/routes.mjs';
import {installEventRelations} from './events/event-relations.mjs';
import {migrateEventLifecycle} from './events/event-lifecycle.mjs';
import {eventReviewStale} from './events/event-review-context.mjs';
import {reconcileEventJobs,eventJobStatus} from '../../jobs/event-jobs.mjs';

// Tasks own execution, supervision and important-event lifecycles.
// Pet consumes their reminders; it does not own task state or route registration.
export function installTaskModule(app,validation) {
  installEventRelations(app);
  installImportantEventRoutes(app,validation);
  installWorkTasks(app);
}

export function startTaskModule() {
  migrateEventLifecycle();
  reconcileEventJobs();
}

export function taskEventsSnapshot() {
  return all('event').map(event=>({
    ...event,
    reviewJob:eventJobStatus(event),
    reviewStale:eventReviewStale(event,event.currentOccurrenceId?get(event.currentOccurrenceId,'eventOccurrence'):null),
  }));
}
