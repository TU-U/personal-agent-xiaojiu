import type { Note } from '../../../src/types';

export function noteReadableText(note: Note): string;
export function sourceReading(entity: Note, kind: 'note'): {field: 'content'|'summary'|'transcriptContent'; text: string};
