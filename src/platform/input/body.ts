/** A field of a parsed JSON value, or undefined when the value is not an object or lacks it. */
export function fieldOf(body: unknown, field: string): unknown {
  if (typeof body !== 'object' || body === null || !Object.hasOwn(body, field))
    return undefined;
  return Reflect.get(body, field);
}
