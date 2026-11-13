export const sampleRoom = {
  name: 'Northline booking',
  code: 'VT-0142',
  stage: 'Build',
  log: [
    { summary: 'The booking form now saves a name and a time.', ci: 'pass', reviewed: true },
    { summary: 'Reminder emails go out the day before.', ci: 'pass', reviewed: false },
    { summary: 'The latest tests failed on the deposit step.', ci: 'fail', reviewed: false },
  ],
  checks: [
    ['tests', 'fail'],
    ['security', 'pass'],
    ['lighthouse', 'pass'],
  ],
  qa: ['Acceptance tests from the Blueprint', 'Content proof-read', 'Forms and emails delivered'],
  answers: [
    ['What happened this week?', 'We shipped the booking form and the reminder email. The deposit test is still failing, so approval stays locked.'],
    ['What do you need from me?', 'Nothing until the tests pass. Then you will approve the staging build in this room.'],
    ['Can you change the price?', 'The price is the one on the Blueprint. A change is a written request, not a new number from this chat.'],
  ],
};
