// Learning facts from the student's own words (shared/learn.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { factKey, factsFrom } from '../learn.ts';

test('teachers, grade, school, classes, tests and how they like answers', () => {
  assert.deepEqual(factsFrom('my bio teacher is ms ortiz'), ['Bio teacher: Ms. Ortiz']);
  assert.deepEqual(factsFrom('Mr. Chen is my history teacher.'), ['History teacher: Mr. Chen']);
  assert.deepEqual(factsFrom("I'm in 10th grade"), ['Grade: 10']);
  assert.deepEqual(factsFrom('I go to Lincoln High School'), ['School: Lincoln High School']);
  assert.deepEqual(factsFrom('my chem test is on Friday'), ['Chem test: Friday']);
  assert.deepEqual(factsFrom('I prefer short answers'), ['Likes: short answers']);
  assert.deepEqual(factsFrom("I'm taking AP Bio and Spanish 2 this year"), ['Taking: AP Bio and Spanish 2']);
  assert.deepEqual(factsFrom("I'm taking chemistry"), ['Taking: chemistry']);
});

test('questions, other people and plain chat teach nothing', () => {
  assert.deepEqual(factsFrom('is my bio teacher ms ortiz?'), []);
  assert.deepEqual(factsFrom("my friend's bio teacher is ms ortiz"), []);
  assert.deepEqual(factsFrom('what is photosynthesis'), []);
  assert.deepEqual(factsFrom(''), []);
  assert.deepEqual(factsFrom("I'm taking a break"), []);
  assert.deepEqual(factsFrom("I'm taking notes on chapter 4"), []);
  assert.deepEqual(factsFrom('I go to the school by my house'), []);
  assert.deepEqual(factsFrom('I have ADHD'), []);
  assert.deepEqual(factsFrom("I'm taking notes on history"), []);
  assert.deepEqual(factsFrom("I'm taking the history test tomorrow"), []);
});

test('facts with the same subject share a key, so a newer one replaces the older', () => {
  assert.equal(factKey('Bio teacher: Ms. Ortiz'), 'bio teacher');
  assert.equal(factKey('bio  teacher: Mr. Lee'), 'bio teacher');
  assert.equal(factKey('Loves dogs'), null);
});

test('Memory tab groups', async () => {
  const { memoryGroup } = await import('../learn.ts');
  assert.equal(memoryGroup('Bio teacher: Ms. Ortiz'), 'teachers');
  assert.equal(memoryGroup('Teacher who emails: Mr. Lee'), 'teachers');
  assert.equal(memoryGroup('Chem test: Friday'), 'coming');
  assert.equal(memoryGroup('Grade: 10'), 'school');
  assert.equal(memoryGroup('Takes AP Bio'), 'school');
  assert.equal(memoryGroup('Likes: short answers'), 'you');
});
