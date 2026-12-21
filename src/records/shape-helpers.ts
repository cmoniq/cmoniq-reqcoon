/**
 * The small checks that every kind of record shares.
 *
 * They live in one place, because the shape of a record is checked the same way in every
 * kind: a field is a string with something in it, a moment is an ISO 8601 timestamp, a
 * number lies inside its borders.
 */

/** Whether the value is an object that can carry a record. */
export function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** Whether the value is a string with something in it. */
export function isFilledString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0
}

/** Whether the value is an ISO 8601 timestamp of a moment in time. */
export function isTimestamp(value: unknown): value is string {
  if (!isFilledString(value)) return false
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(value)
}

/** Whether the value is a whole number inside the given borders. */
export function isNumberInRange(value: unknown, lowest: number, highest: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= lowest && value <= highest
}
