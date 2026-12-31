/** Ordenação de fontes priorizando fontes ativas e confiáveis (VIP, CDN saudável, HTTPS). */
export function httpsFirst<T extends { url: string }>(sources: readonly T[]): T[] {
  const score = (u: string): number => {
    if (/pub-bda823ef358c448ea310cdf9539f9628\.r2\.dev|frostview|nexustvplay|corruptx|vaiagora|vivlar|64\.31\.23\.207/i.test(u)) return 0;
    if (/vipcanais|\/api\/stream|127\.0\.0\.1|fidalgotv\.ngrok/i.test(u)) return 4;
    if (/s23-cloudfront-net\.lat|s25-cloudfront-net\.lat|dbonline\.tech-cdn\.top|amagi|pluto\.tv/i.test(u)) return 3;
    if (/^https:\/\//i.test(u.trim())) return 2;
    return 1;
  };

  return [...sources].sort((a, b) => score(b.url) - score(a.url));
}

/** Uma escolha explícita do usuário não muda a ordem exibida das fontes. */
export function initialSourceIndex(
  sources: readonly { url: string; originalUrl?: string }[],
  selected?: string,
): number {
  return Math.max(
    0,
    sources.findIndex(source => source.url === selected || (!!selected && source.originalUrl === selected)),
  );
}
