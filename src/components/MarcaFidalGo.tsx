import './MarcaFidalGo.css';

export function EmblemaFidalGo({ tamanho = 28 }: { tamanho?: number }) {
  return (
    <span className="fidalgo-emblema" style={{ width: tamanho, height: tamanho }} aria-hidden="true">
      <img
        src="./favicon.png"
        alt=""
        width={tamanho}
        height={tamanho}
        style={{ width: '100%', height: '100%', borderRadius: '7px', objectFit: 'cover', display: 'block' }}
      />
    </span>
  );
}

export function MarcaFidalGo({ comEmblema = true, tamanho = 28 }: { comEmblema?: boolean; tamanho?: number }) {
  return (
    <span className="fidalgo-marca">
      {comEmblema && <EmblemaFidalGo tamanho={tamanho} />}
      <span className="fidalgo-texto">
        <span className="fidalgo-fidal">fidal</span><span className="fidalgo-go">GO</span>
      </span>
    </span>
  );
}
