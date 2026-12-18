export default function Card({ title, icon: Icon, dark = false, children }) {
  return (
    <section className={`card ${dark ? 'dark' : ''}`}>
      {title && (
        <div className="card-head">
          {Icon && <Icon size={18} />}
          {title}
        </div>
      )}
      {children}
    </section>
  )
}