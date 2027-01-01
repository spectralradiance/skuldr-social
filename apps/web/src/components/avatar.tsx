/** Someone's photo, or their initial without one. Their name is always beside it. */
export function Avatar({
  src,
  name,
  size = 44,
}: {
  src: string | null
  name: string
  size?: number
}) {
  const style = { width: size, height: size, fontSize: size * 0.42 }
  return src ? (
    <img
      className="avatar"
      src={src}
      alt=""
      width={size}
      height={size}
      style={style}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  ) : (
    <span className="avatar" style={style} aria-hidden>
      {[...name.replace(/^@/, '')][0]?.toUpperCase()}
    </span>
  )
}
