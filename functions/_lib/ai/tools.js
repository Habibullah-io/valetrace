const NOTE_TYPES = ['feature_request', 'bug', 'question', 'objection', 'praise', 'action_item', 'decision_needed', 'client_correction'];
const DESCRIPTIONS = {
  search_kb: 'Search the knowledge base before stating any fact about features, scope, status, dates or prices.',
  get_pricing: 'Return published USD package ranges. The team confirms the final price in writing.',
  get_project_status: 'Read status for the meeting project only.',
  add_note: 'Record a note for the engineering team. Use type question when a fact is not in the knowledge base.',
  demo_step: 'Run one playbook step. Only say it worked after the client reports applied true.',
  read_screen_result: 'Store what the demo screen returned.',
  propose_followup: 'Queue an email for a person to approve. Never send it yourself.',
  end_meeting: 'End the meeting after the visitor agrees.',
  capture_contact: 'Save a name and email the visitor offered, after they agree.',
  agenda_done: 'Mark an agenda item covered.',
  demo_action: 'One demo action that the playbook allows.',
  read_screen: 'Ask the demo panel what is on screen.',
};

export const TOOL_SCHEMAS = {
  search_kb: { query: { type: 'string', max: 200, required: true } },
  get_pricing: {},
  get_project_status: { project_id: { type: 'number' } },
  add_note: {
    type: { type: 'string', enum: NOTE_TYPES, required: true },
    text: { type: 'string', max: 1000, required: true },
    kb_ref: { type: 'string', max: 80 },
    severity: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
  demo_step: { step_id: { type: 'string', max: 80 }, title: { type: 'string', max: 160 } },
  read_screen_result: { route: { type: 'string', max: 200 }, headings: { type: 'array', max: 20 } },
  propose_followup: { subject: { type: 'string', max: 140, required: true }, body: { type: 'string', max: 4000, required: true } },
  end_meeting: { reason: { type: 'string', max: 200 } },
  capture_contact: { name: { type: 'string', max: 80 }, email: { type: 'string', max: 200 }, company: { type: 'string', max: 120 }, intent: { type: 'string', max: 400 } },
  agenda_done: { index: { type: 'number', required: true } },
  demo_action: { type: { type: 'string', enum: ['navigate', 'highlight', 'scroll', 'click', 'fill'], required: true }, demoId: { type: 'string', max: 80 }, path: { type: 'string', max: 200 }, value: { type: 'string', max: 200 } },
  read_screen: {},
};

function property(rule) {
  const out = { type: rule.type === 'array' ? 'array' : rule.type };
  if (rule.enum) out.enum = rule.enum;
  if (rule.max && rule.type === 'string') out.maxLength = rule.max;
  if (rule.type === 'array') out.items = { type: 'string', maxLength: 120 };
  return out;
}

export function toolDefinitions() {
  return Object.entries(TOOL_SCHEMAS).map(([name, schema]) => ({
    type: 'function',
    name,
    description: DESCRIPTIONS[name] || name,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: Object.entries(schema).filter(([, rule]) => rule.required).map(([key]) => key),
      properties: Object.fromEntries(Object.entries(schema).map(([key, rule]) => [key, property(rule)])),
    },
  }));
}

export function validateToolCall(name, args) {
  const schema = TOOL_SCHEMAS[name];
  if (!schema) return { ok: false, error: 'Unknown tool' };
  if (args == null) args = {};
  if (typeof args !== 'object' || Array.isArray(args)) return { ok: false, error: 'Arguments must be an object' };
  for (const key of Object.keys(args)) {
    if (!Object.prototype.hasOwnProperty.call(schema, key)) return { ok: false, error: `Unknown argument: ${key}` };
  }
  const clean = {};
  for (const [key, rule] of Object.entries(schema)) {
    const value = args[key];
    if (value == null || value === '') {
      if (rule.required) return { ok: false, error: `Missing ${key}` };
      continue;
    }
    if (rule.type === 'string') {
      if (typeof value !== 'string') return { ok: false, error: `${key} must be a string` };
      if (rule.enum && !rule.enum.includes(value)) return { ok: false, error: `${key} is not allowed` };
      clean[key] = value.slice(0, rule.max || 500);
    } else if (rule.type === 'number') {
      const n = Number(value);
      if (!Number.isFinite(n)) return { ok: false, error: `${key} must be a number` };
      clean[key] = n;
    } else if (rule.type === 'array') {
      if (!Array.isArray(value)) return { ok: false, error: `${key} must be an array` };
      clean[key] = value.slice(0, rule.max || 8);
    }
  }
  return { ok: true, args: clean };
}
