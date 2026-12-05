# MTA POS — notas técnicas

Sistema de vendas da loja (Glória Mall) em **mz.mtanation.com/pos**.

## Arquitetura
- `pos/index.html` — app (uma página). Funciona em tablet, telemóvel e computador.
- `pos/products.json` — lista de artigos (gerada a partir do catálogo `index.html`; preço de tabela sem desconto).
- `functions/api/[[path]].js` — API (Cloudflare Pages Functions). Base de dados D1 com binding **`DB`** (base `mta-pos`). As tabelas criam-se sozinhas.
- O site do catálogo lê o stock em `/api/stock` (CSV no mesmo formato da Google Sheet antiga).

## Regras
- Login por PIN (4–8 dígitos, único por pessoa). Funções: Vendedor; Gerente (caixa/recolhas, anular vendas, apagar despesas); Admin (tudo: stock, relatórios, equipa).
- Clientes: criados automaticamente em cada venda com telefone (normalizado +258). Telefone validado no POS e no servidor: Moçambique = 9 dígitos 82–87 (ou 258 + 9); estrangeiro = + ou 00 e 8–15 dígitos. Ficha com aniversário, tamanhos, Instagram, notas e histórico. Exportação CSV.
- Marketing → Anúncios Meta: /api/ads lê Marketing API v26 (segredos Cloudflare META_TOKEN e META_ACT), por mês: investido, conversas iniciadas (messaging_conversation_started_7d), contactos novos, custo por conversa, alcance, cliques, por campanha; cache 30 min em settings; cruza com vendas de origem "Anúncio" no POS (taxa USD em settings.usd_rate).
- Marketing → Mensagens WhatsApp: registo (tipo, datas, custo, mensagem). Na venda, "Veio de onde?" é obrigatório (campanhas ativas + origens fixas). Resultados: vendas, receita, clientes novos, custo por venda, retorno. Envio WhatsApp semi-manual por segmentos (todos, VIP 5000+, inativos 60d, aniversário, compraram categoria), com registo de quem recebeu e compras nos 14 dias seguintes.
- Givings (mensal; código interno "gastos"): tabela giving (+ recibo em foto na tabela receipts, comprimido no telemóvel). Inclui automaticamente as despesas da caixa. Resultado do mês = vendas (produtos) − gastos. "Copiar fixos" duplica os gastos recorrentes do mês anterior. Inclui automaticamente da Logística: pagamento da encomenda no mês da encomenda (mzn) e levantamento no mês da chegada (pickup). Estado Pago/Por pagar (por pagar não conta no total; "Copiar fixos" cria-os como Por pagar com o último valor como previsto). Meta Ads entra automaticamente (gasto do mês via Marketing API, convertido a settings.usd_rate). Novembro 2026 importado do Notion (functions/_lib/seed-giving.js, flag giving_seeded_nov26).
- Logística: encomendas da China (tabela logistics; pay_method = pagamento da encomenda, pickup_method = pagamento do levantamento + anexo em logistics_files). Importação única do Notion via functions/_lib/seed-logistics.js (flag settings.logistics_seeded). Estados: Por receber, Em trânsito, Chegou (por levantar), Recebido. KPIs: em curso, investido no ano, levantamento médio %, tempo médio de entrega por via.
- Ponto: clock in/out com PIN só em dispositivos autorizados (tabela devices; token em localStorage posDevice; admin autoriza em Equipa). Horários por pessoa/dia (schedules), tolerância settings.late_tolerance (10), valor hora extra users.ot_rate. Relatório /api/attendance: atrasos, faltas (só desde attendance_start e criação do utilizador), saídas antecipadas, extra (dia de folga trabalhado = tudo extra), sem saída. Correções pela gerência ficam marcadas (edited_by).
- Avaliações com foto opcional (review_photos, comprimida no telemóvel, servida em /api/reviews/:id/photo). Design estilo Gasper: estrelas verdes #2E7D4F, grelha 2 colunas (4 no desktop na página inicial), selo ✓ Verificado. (também formulário aberto no site: /api/reviews/open, máx. 3/dia por IP, por aprovar; selo “Compra verificada” se veio de venda, senão “Verificada pela MTA” após aprovação): tabela reviews (status pending/approved/rejected, featured). Clientes avaliam via link no recibo WhatsApp (/avaliar/?s=ID&k=review_token; “compra verificada”), ficam por aprovar. Gerência regista elogios do WhatsApp em Marketing → Avaliações (publicados logo). Site: secção “O que dizem os clientes” (destaques primeiro) e avaliações na página de cada produto.
- Caixa: saldo = vendas cash (+transporte) − despesas pagas com cash − recolhas ± ajustes. Na recolha, a diferença contado−esperado vira ajuste automático. A recolha gera mensagem para o grupo de WhatsApp.
- Cada venda baixa o stock da variante (produto · cor · tamanho) se essa linha tiver número. Anular devolve o stock.
- Preço por defeito = tabela − desconto da promoção do site (público; VIP com a caixa "Cliente VIP"). Conjuntos sem desconto. O preço pode ser alterado em cada linha.
- Desconto extra por venda (sales.discount; botões −50/−100/−150/−200/Outro no carrinho). subtotal já vem com o desconto descontado. Fecho mostra "Descontos dados"; recibo mostra a linha.
- Fecho: produtos, transporte, despesas, comissão (% por pessoa, sobre produtos sem transporte), totais por pagamento e por local.
- Dia = data de Maputo (UTC+2).

## Endpoints
`GET /api/status` · `POST /api/setup` · `POST /api/login` · `POST /api/logout` · `GET /api/boot` · `GET|POST /api/sales` · `POST /api/sales/:id/void` · `POST /api/expenses` · `DELETE /api/expenses/:id` · `GET|PUT /api/stock` · `POST /api/stock/import` · `GET /api/stock/log` · `POST /api/users` · `PUT /api/users/:id` · `PUT /api/settings` · `GET /api/report?from&to`

## Teste local
`wrangler pages dev . --d1 DB=pos-local --port 8788`

## Entregas (motoboy)
- Separador **Entregas** (todos os papéis). O resumo semanal/mensal e o custo só aparecem a gerente/admin; as ⚙️ Regras só ao admin.
- **📍 Calcular taxa:**
  - Pesquisa de endereço (Nominatim), coordenadas coladas ou um toque no mapa (Leaflet + OSM).
  - Rota pela estrada a partir da loja (OSRM). Sem serviço de rotas, usa linha reta × 1,35.
  - Taxa = base até X km + valor/km extra, arredondada. Settings: `dlv_base`, `dlv_base_km`, `dlv_km`, `dlv_round`.
  - Origem da loja em `dlv_origin`; o admin pode corrigi-la com "★ A loja é aqui".
- Tabela `deliveries`:
  - Tipo: Entrega / Levantamento / Outro.
  - Guarda km de ida e `km_total` (ida e volta) e a taxa.
  - Estado: Pendente / Entregue / Cancelada; `delivered_at` regista a hora.
- **Vendas com local "Delivery":** criam automaticamente uma entrega Pendente. No checkout, o botão 📍 calcula a taxa e guarda o endereço e os km. Anular a venda cancela a entrega pendente.
- **Motoboy:** `courier_name` (Azevedo) e `courier_weekly` (2.500 MT).
  - As semanas vão de segunda a domingo e cada semana conta no mês em que termina.
  - O resumo alerta para semanas sem voltas.
  - As semanas antes de `dlv_start`, a data do primeiro uso, ficam fora das contas.

## Avaliações: uma só por compra (24/11)
- `/avaliar/?s&k`: o cliente dá 1 classificação, 1 comentário e 1 foto para a compra toda, com as peças compradas mostradas como contexto.
- `/reviews/submit` cria 1 avaliação pendente com `products` (JSON com os ids da venda). Se a venda tem só 1 peça, o `product_id` já fica preenchido.
- No POS (Marketing → Avaliações), cada avaliação pendente mostra chips "Juntar a:", todos ligados por defeito. Ao aprovar, `POST /reviews/:id/approve {products}` faz o seguinte:
  - a avaliação original fica com o 1.º produto;
  - para cada produto seguinte cria uma cópia aprovada, com `photo_of` a apontar para a foto original (a foto não é duplicada).
- Se se apagar a avaliação original, a foto mantém-se enquanto houver cópias que a usam.
- O botão "📩 Pedir avaliação" lista as vendas dos últimos 60 dias (`/reviews/requests`) e abre o WhatsApp do cliente com o link.
- Link geral `/avaliar/` (sem código): avaliação só do serviço (estrelas, comentário, foto opcional, nome, cidade). Sem escolha de peças; a gerência junta às peças na aprovação.
- Em qualquer avaliação pendente, a gerência pode juntar peças com o seletor "+ Juntar a uma peça…" (útil para avaliações gerais de clientes antigos).

## Fechar o dia (01/12)
- Tabela `day_close` (uma linha por dia). Em Fecho, o botão "🔒 Fechar o dia" abre a contagem por notas e moedas (1000…1).
- Esperado = saldo da caixa (o mesmo cálculo de `/cash`). Se houver diferença, cria um `cash_moves` do tipo 'ajuste' ("diferença no fecho de …"), para o saldo ficar igual ao contado.
- Quem pode fechar:
  - qualquer vendedora pode fechar o dia de hoje;
  - dias anteriores, voltar a fechar ou reabrir (`DELETE /close/:day`) é só para a gerência;
  - a vendedora pode voltar a fechar se houver vendas depois do fecho.
- Num dia fechado, a vendedora não pode lançar despesas. Anular vendas e apagar despesas já era só para a gerência.
- O fecho envia por WhatsApp um resumo com a contagem e a diferença.

## Nº de recibo contínuo
- `settings.receipt_offset` é definido na 1.ª venda depois da mudança, para essa venda ter o nº 224. A partir daí, recibo = `sale.id + offset`.
- Aparece no recibo de WhatsApp, no ecrã "Venda nº" e na coluna Nº do Fecho ("rec. N").

## Comissões (01/12)
- Percentagem por vendedor: `users.commission` se for maior que 0; caso contrário, 3% (`COMM_DEFAULT`) para o papel seller e 0% para gerente/admin.
- Aparece no Relatório (Por vendedor, com o total de comissões) e no Fecho. O Relatório tem também os atalhos Hoje / Esta semana / Este mês / Mês passado.

## Histórico de vendas Jan–Nov 2026 (01/12)
- O ficheiro `functions/_lib/seed-history.js` tem 780 vendas da Google Sheet "Clientes_WhatsApp_OG" › Vendas (1.776.088 MT em peças + 18.048 MT de transporte). Faltam maio e quase todo agosto.
- A importação faz-se em Relatório → "Importar histórico" (só admin). Chama `POST /import/history` em blocos de 80; o progresso fica em `settings.hist_next` e o fim em `hist_done`.
- As vendas entram com `sales.imported=1`, um item `product_id='hist'` com o texto do artigo e a nota "importado". Ficam excluídas do saldo da caixa e não mexem no stock nem no nº de recibo.
- Os clientes com telefone válido são criados ou ligados (fonte "Histórico").
- Vendedores sem conta são criados inativos: Latifa, Pércia, Nércia (seller), Azevedo (manager, 0%) e "(sem vendedor)" (admin) para as 451 vendas sem nome. As vendas "Renato / Vishma" ficam com a Vishma; "STD" passou a STB.
- O nº de recibo passou a ser a coluna `sales.receipt` (MAX+1, começa em 224). As vendas antigas com offset são migradas.
- Mais vendidos: os itens do histórico (texto livre) são partidos por '+' e normalizados (`histParts`/`histKey`: quantidades, tamanhos, erros de escrita; pingente/medalha passam a colar), e o valor é repartido pelas peças. As vendas do POS juntam-se pelo nome com o prefixo da categoria (via `env.ASSETS` /pos/products.json).
- Logística: campo ZAR (`logistics.zar`). O MZN é calculado a `settings.zar_rate` (3,5 por defeito), e o admin muda o câmbio USD/ZAR no botão 'Câmbio' do separador.
- Logística: `supplier` (nome) + `supplier_url` (link clicável ↗). Os links escritos no campo do nome são movidos automaticamente para o link, e o nome passa a ser derivado do domínio.
- Equipa: os utilizadores criados pela importação (`pin_hash LIKE 'hist-%'`, campo `hist`) ficam escondidos, com a ligação 'Mostrar'. As vendas deles continuam no Relatório.

## Indicadores de clientes (02/12)
- O separador Clientes tem, no topo, os indicadores calculados por `GET /customers/insights?per=month|week`:
  - clientes na base e quantos já compraram;
  - novos no mês ou semana atual, comparados com o período anterior;
  - % que voltou a comprar e a mediana de dias até à 2.ª compra;
  - gasto médio por cliente;
  - clientes ativos nos últimos 90 dias e clientes fiéis parados;
  - % de vendas com cliente identificado.
- Tabela por período: novos (1.ª compra), clientes que voltaram, nº de vendas, valor de novos e de recorrentes, e vendas sem cliente.
- Origem dos clientes novos: no histórico usa-se o local da 1.ª compra; nas vendas do POS, o campo `source`. Mostra também o top 10 de clientes.
- Histórico 2025 (02/12): `functions/_lib/seed-history-2025.js` tem 1.118 vendas de 2025 (Notion), mais uma troca de 0 MT a 19/11/2026. A importação faz-se em Relatório → 'Importar 2025' (`POST /import/history {set:'2025'}`, com o progresso em `hist25_next`/`hist25_done`). No fim, corrige o transporte da venda de 23/11/2026 (100→200), como na folha.

## Relatório → Gráficos (02/12)
- O separador Relatório tem dois sub-separadores, Resumo e Gráficos. Os gráficos usam `GET /report/charts`, que devolve agregados por mês (valor, transporte, nº de vendas, clientes novos e recorrentes, pagamento, local, dias com vendas) e por dia da semana.
- São gráficos SVG feitos à mão, com tooltip ao passar o rato ou ao tocar (o primeiro é o crescimento anual acumulado, só com os meses completos nos dois anos, seguido do total por ano):
  - vendas por mês, ano contra ano, e o crescimento % face ao mesmo mês;
  - nº de vendas e ticket médio;
  - clientes novos contra recorrentes;
  - forma de pagamento e local da venda (100% empilhado);
  - média por dia da semana.
- Ficam de fora o mês atual e os meses com menos de 8 dias registados (por exemplo, agosto de 2026).
- Menu (02/12): o Ponto passou para dentro de Equipa (sub-separadores Equipa | Ponto). A gerente vê a Equipa só com o Ponto; o admin vê os dois.
- Menu (02/12): Clientes passou a sub-separador de Marketing, o primeiro e o que abre por defeito (Clientes | Anúncios Meta | Mensagens WhatsApp | Avaliações).
- Vender (04/12): gerente/admin têm o campo 'Data da venda' no Finalizar venda (max = hoje) para lançar vendas de dias anteriores. O servidor já aceitava `body.day` para mgr. O recibo mostra a data da venda.

## Reservas (04/12)
- Tabela `reservations` (total, prepaid, items em texto, status Aberta/Concluída/Cancelada) e coluna `sales.reservation_id`. O que já foi pago = prepaid + soma das vendas ligadas à reserva.
- **Reserva nova:** em Finalizar venda, escolher Tipo "📌 Reserva" e indicar o sinal (`body.reserve.deposit`).
  - A venda regista só o sinal (`subtotal = sinal`), mas os itens e o stock saem logo.
  - Nome e telefone do cliente são obrigatórios.
- **Receber pagamento:** `POST /reservations/:id/pay` cria uma venda com o item `resv` (não mexe no stock) e recibo próprio. Quando fica tudo pago, a reserva passa a Concluída.
- **Reserva antiga** (só gerência): `POST /reservations` com o sinal já pago guardado em `prepaid`. Não mexe no stock nem no fecho.
- **Cancelar** (gerência): devolve ao stock as peças do sinal.
- **Anular** uma venda ignora os itens `resv` e `hist` no stock.
- O botão "📌 Reservas" fica no cabeçalho do carrinho e permite lembrar o cliente por WhatsApp.
- Relatório (05/12): atalhos Hoje / 7 dias / 1 mês / 3 meses / 6 meses / 1 ano / Total (desde 2025-01-01), e ainda Esta semana / Este mês / Mês passado. O Total recebido e o Nº de vendas comparam com o período anterior de igual duração (exceto no Total). Períodos com mais de 62 dias mostram a tabela por mês.
