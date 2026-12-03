// Encabezado de cada pantalla del panel: título, bajada y, a la derecha, la
// acción principal. Va sobre el fondo, antes de las tarjetas.
export default function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex-1 min-w-[240px]">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-[#343233]/70 mt-1">{subtitle}</p>}
      </div>
      {actions}
    </header>
  );
}
