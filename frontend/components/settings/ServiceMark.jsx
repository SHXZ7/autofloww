/** A service's icon, or else its initial, on its own colour. */
export default function ServiceMark({ service, size = "h-11 w-11 text-base" }) {
  const Icon = service.icon
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-xl font-display font-bold text-white ${size}`}
      style={{ backgroundColor: service.colour }}
    >
      {Icon ? <Icon className="h-1/2 w-1/2" /> : service.name[0]}
    </span>
  )
}
