/** Dates from the server. */

/** The server stores UTC but leaves the zone off, which the browser would read as local time. */
export function serverDate(value) {
  if (!value) return null
  const text = String(value)
  const date = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text}Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

/** "Today", "Yesterday" or the date, in the reader's own timezone. */
export function dayLabel(date) {
  if (!date) return "Unknown date"
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000)
  if (days === 0) return "Today"
  if (days === 1) return "Yesterday"
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })
}

export const timeOfDay = (date) => (date ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "—")

export const shortDate = (date) => (date ? date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—")
