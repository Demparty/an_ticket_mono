import MESSAGES from './messages.mn.json' with { type: 'json' };

/** Every problem code the API answers with; the catalogue holds its Mongolian title. */
export type ProblemCode = keyof typeof MESSAGES.problems;
/** Every field error code; the catalogue holds its Mongolian message template. */
export type FieldCode = keyof typeof MESSAGES.fields;
/** Situations explained in a problem's `detail`. */
type DetailKey = keyof typeof MESSAGES.details;

type Params = Record<string, unknown>;

/** Fills `{name}` placeholders; a placeholder without a value stays as written. */
function fill(template: string, params: Params = {}) {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in params ? String(params[name]) : placeholder,
  );
}

export const problemTitle = (code: ProblemCode) => MESSAGES.problems[code];

export const fieldMessage = (code: FieldCode, params?: Params) =>
  fill(MESSAGES.fields[code], params);

export const detailText = (key: DetailKey, params?: Params) =>
  fill(MESSAGES.details[key], params);

export const checkInTitles = MESSAGES.checkIn;
