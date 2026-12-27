/** Quatro etiquetas de preço apontando para o mesmo centro: cada canal é uma etiqueta, o hub é o encontro. */
const TAG = "M218 48h76a28 28 0 0 1 28 28v85a28 28 0 0 1-8.6 20.2l-38 36.5a28 28 0 0 1-38.8 0l-38-36.5a28 28 0 0 1-8.6-20.2v-85a28 28 0 0 1 28-28Zm38 107a17 17 0 1 0 0 34 17 17 0 0 0 0-34Z";

export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} className={className} aria-hidden="true">
      <rect width="512" height="512" rx="116" fill="#0e3b2e" />
      {[45, 135, 225, 315].map((a) => (
        <path key={a} d={TAG} fillRule="evenodd" fill={a === 45 ? "#ff8b4a" : "#cde7da"} transform={`rotate(${a} 256 256)`} />
      ))}
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={size} className="shrink-0" />
      <span className="font-semibold whitespace-nowrap">Hub de Vendas SSE</span>
    </span>
  );
}
