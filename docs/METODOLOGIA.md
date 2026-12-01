# Metodologia

## Fluxo

1. **Coleta:** rastreia por links e sitemap, guarda o HTML bruto e cabeçalhos, sonda o domínio, testa robôs e abre as páginas no navegador.
2. **Snapshot:** tudo vai para `snapshot.json.gz`.
3. **Avaliação:** função pura que lê o snapshot, aplica a régua e calcula nota e assinatura.
4. **Relatório:** Markdown, PDF e JSON a partir do resultado.

## Estados de cada verificação

| Estado | Significado | Efeito na nota |
|---|---|---|
| `pass` | Cumpre | Soma o peso |
| `fail` | Não cumpre | Perde o peso |
| `na` | Não se aplica à página | Fica fora da conta |
| `error` | Não foi possível medir | Conta como reprovação e marca a medição como incompleta |

Uma regra que depende de outra vira `na` quando a primeira falha (sem título, não se cobra o tamanho do título), para não punir duas vezes. Por isso a nota projetada pode diferir um pouco da medida depois.

## Cálculo

- Nota de uma área no site ou na página = pesos aprovados ÷ pesos aplicáveis × 100.
- Nota da área = regras do site (uma vez cada) somadas à média das páginas, com peso igual ao das regras aplicáveis. Assim, poucas regras de site não dominam a área.
- Geral = 45% SEO técnico + 40% GEO + 15% conteúdo.

Páginas com noindex, duplicadas ou que são cópia declarada de outra ficam fora e aparecem no relatório. Canonical errada **não** tira a página da nota: ela continua e reprova.

## Prioridade

- **P0:** peso 4 ou 5, ou regra que afeta indexação e confiança.
- **P1:** peso 3, ou ganho de ao menos 1 ponto na nota geral.
- **P2:** o restante.

## Régua

`seo-geo rules` lista todas, com peso. llms.txt é informativo, com peso 0, porque o Google declara que não ajuda nem atrapalha.

## Fontes

- [Google: otimização para recursos de IA](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- [Google: bloquear indexação](https://developers.google.com/search/docs/crawling-indexing/block-indexing)
- [RFC 9309: robots.txt](https://www.rfc-editor.org/rfc/rfc9309)
- [schema.org](https://schema.org)
- [OpenAI: robôs](https://developers.openai.com/api/docs/bots)
