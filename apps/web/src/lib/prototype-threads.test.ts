import assert from 'node:assert/strict';
import test from 'node:test';
import { orbThread } from '../features/prototype/orb-threads';
import type { AgentMessage } from '../features/prototype/model';
const messages: AgentMessage[] = [
 {id:'request',author:'you',text:'Plan this'},
 {id:'answer',author:'orb',text:'The plan'},
 {id:'other',author:'you',text:'Unrelated'},
 {id:'other-answer',author:'orb',text:'Another answer'},
 {id:'reply',author:'you',text:'Refine it',parent:'answer'},
 {id:'reply-answer',author:'orb',text:'Refined',parent:'answer'},
];
test('Orb threads keep the request, answer and legacy reply parents together without unrelated exchanges', () => {
 for (const selected of ['request','answer','reply']) {
  const result = orbThread(messages,selected);
  assert.equal(result.root,'request');
  assert.deepEqual(result.messages.map(message => message.id), ['request','answer','reply','reply-answer']);
 }
 assert.deepEqual(orbThread(messages,'other-answer').messages.map(message=>message.id),['other','other-answer']);
});
