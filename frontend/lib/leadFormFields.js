export const DEFAULT_FORM_FIELDS = [
  { name: "name", label: "Full name", type: "text", required: true, max_length: 100, autocomplete: "name" },
  { name: "email", label: "Email address", type: "email", required: true, max_length: 254, autocomplete: "email" },
  { name: "company", label: "Company", type: "text", required: true, max_length: 150, autocomplete: "organization" },
  { name: "phone", label: "Phone number", type: "tel", required: false, max_length: 32, autocomplete: "tel" },
  { name: "interest", label: "Requirements", type: "textarea", required: true, max_length: 2000, placeholder: "What are you looking for? Include any goals or timelines." },
]

export const FORM_FIELD_TYPES = [
  ["text", "Short text"],
  ["textarea", "Long text"],
  ["email", "Email"],
  ["tel", "Phone"],
  ["number", "Number"],
  ["date", "Date"],
]

export function normalizeFormFields(fields) {
  return Array.isArray(fields) && fields.length ? fields : DEFAULT_FORM_FIELDS
}
