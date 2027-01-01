# App de Finanças — regras do projeto

App web pessoal do Lucas e da Patrícia, substitui a planilha mensal do Google Sheets.
Tudo em português do Brasil. Valores em R$ com vírgula decimal.

## Stack
- Front-end estático, sem etapa de build: HTML + ES modules + Preact/htm via CDN. Publicado no GitHub Pages.
- Banco e login: Supabase (`supabase/schema.sql`). Configuração pública em `config.js` (URL + chave publishable; nunca a service_role).
- Responsivo: celular (abas embaixo), iPad/computador (menu lateral, quadros lado a lado). Instalável na tela inicial.

## Publicar uma mudança
Antes de cada commit, rode `python3 ferramentas/versao.py`: ele atualiza o mapa de versões no `index.html` para o navegador baixar os arquivos novos (sem isso, o cache do GitHub Pages segura a versão antiga).

## Abas (nesta ordem)
Início · Orçamento · Cartão (sub-abas: Cartão fixo [padrão] e Fatura) · Receber · Análise · Fatura (módulo separado, ver abaixo).

## Regras de negócio
- **Disponível no mês** = saldos das contas + salários ainda não recebidos + devedores ainda não pagos − contas do Orçamento ainda não pagas.
- **Por semana** = disponível ÷ semanas restantes do mês (arredondar para cima, mínimo 1).
- **Saldos** são editados à mão (Pix etc. mudam o saldo). Ao marcar/desmarcar conta paga, ganho recebido ou devedor pago, o app PERGUNTA se quer atualizar o saldo (Conta Lucas ou Conta Patrícia, mostrando o saldo novo, valor editável) — nunca muda sozinho.
- **Orçamento**: agrupado por categoria (Cartão primeiro, depois pelo valor total); dentro do grupo, pelo valor da conta. Ordem FIXA: marcar como paga não muda nada de lugar. Dia de vencimento opcional (etiqueta; atrasada em vermelho, até 3 dias em amarelo; quadro "Vencem nos próximos dias" no Início; função `contas_a_vencer` para o lembrete do Atalhos). Linha "Cartão Fixo" = soma do que falta lançar no Cartão fixo. Linhas de cartão = fatura do cartão.
- Quando o saldo do mês fica negativo e há investimento, sugerir reduzir o investimento até zerar. Saldo positivo em verde, negativo em vermelho.
- **Cartão fixo**: itens editáveis; "lançado" = já caiu na fatura. **Verba** (ex.: Gasolina R$ 1.000): falta = verba − abastecimentos; compras em posto são abatidas sozinhas.
- **Compra dividida**: na fatura entra o valor cheio; cada amigo vira devedor parcelado ligado ao fixo (`devedores.fixo_id`). Em Custo de Vida e Análise entra só a parte do Lucas.
- **Custo de Vida** = contas do Orçamento (sem Investimento e sem linhas de cartão) + Cartão fixo (verba cheia; sem "Parcelado terceiros"; dividida = só a sua parte). Mostrar renda (soma dos salários), % da renda, parte do cartão fixo, essencial × não essencial e categorias com %.
- **Análise**: só o que é do Lucas (exclui parcelado de terceiros; divididas pela parte dele). Histórico mês a mês (renda, Custo de Vida, investimento, cartão, sobra). Parcelados próprios: por mês, falta pagar no total, última e penúltima parcela; gráfico por mês clicável que filtra a lista.
- **Simular compra** (Análise): valor total ÷ vezes = parcela; para o mês escolhido (padrão: seguinte) mostra sobra = salários + devedores mensais/parcelados ativos − contas que se repetem (sem investimento e sem faturas) − Cartão fixo ativo (valor cheio) − investimento, em 3 cenários de investimento (5.000 / 2.500 / 1.000), sem e com a parcela. Botão lança como Parcelado próprio 1/n.
- **Fechar mês** (botão no Início): `meses.fechado`; bloqueia qualquer edição das tabelas do mês até reabrir. Faixa do mês mostra "Mês fechado · só leitura".
- **Devedores**: recorrência mensal | parcelado | avulso. A virada de mês **nunca apaga devedor**.
- **Virada de mês**: copia tudo para o mês seguinte; desmarca fixos/contas/salários; zera saldos; faturas começam em 0; verba volta cheia; parcelas avançam e as que terminaram saem; contas com `repete=false` não vão; devedores mensais e parcelados voltam como não pagos, avulsos ficam como estão.
- **Atalhos do iPhone**: notificação do C6 → função `registrar_compra` (token da casa; devolve `titulo` "R$ X em LOJA" para o menu). Menu: À vista | Parcelado (n vezes) | É de outra pessoa | Dividida | Não lançar. Sem resposta → "revisar". Estornos não têm notificação: botão Estornar + conferência com a fatura.

- **Widget do iPhone** (app Scriptable): `ferramentas/widget-iphone.js` chama a função `resumo_widget` (token da casa no Parâmetro do widget, nunca no código). Mostra disponível, por semana e verbas.

## Fatura (módulo separado)
- Sobe o CSV ou o zip com senha que o C6 envia. Não lê nem altera compras, categorias, Orçamento nem Cartão.
- Código: `js/fatura-calc.js` (funções puras: leitura do CSV, grupos, totais) e `js/telas/fatura.js` (tela). Tabelas: `faturas_importadas`, `fatura_lancamentos`, `fatura_regras`, `fatura_config` (`supabase/010_fatura.sql`).
- Zip: aberto no navegador com zip.js (carregado só na hora de importar). Senha salva fica em `fatura_config`, lida só pelo login da casa; nunca no código.
- Todos os cartões da fatura entram em todos os cálculos (total, grupos, parcelados, combustível, comparativo). Não há filtro por titular.
- Pagamento da fatura anterior fica fora de tudo. "Total da fatura" = o que o banco cobra, com os parcelados do mês (deve bater com o total impresso na fatura). Top 5, grupos, comparativo e "todas as categorias" são só da análise, sem parcelados (parcela diferente de "Única"). Não há gráficos na análise. Estorno cancela a compra ou tarifa de mesmo valor no mesmo cartão.
- Combustível só vira ofensor acima do limite (R$ 400, editável). Top 5 grupos não mostra Combustível (tem card próprio); o objetivo do top 5 é ver o gasto fora do planejado. Grupo: trecho do nome do estabelecimento (regra editável); sem regra, o grupo é o próprio nome do estabelecimento.
- Aprendizado: trocar a categoria de um lançamento na análise grava uma regra em `fatura_regras` (trecho = nome do estabelecimento sem prefixo do processador nem código do fim, função `chaveDaRegra`). A regra vale nesta fatura e nas próximas, porque os grupos são calculados ao abrir a tela.
- Nome da categoria: grafias diferentes da mesma categoria ("restaurante" e "Restaurantes") viram uma só, com o nome da lista inicial (`nomeDeGrupo`; a chave ignora maiúscula, acento e plural). Ao abrir a tela, regras com grafia antiga são corrigidas no banco.
- Mês das compras = mês anterior ao vencimento (`mesDeReferencia`): a fatura que vence em 05/01 traz as compras de dezembro e é analisada como dezembro. A aba segue o mês escolhido no topo do app (`FaixaMes`): o mês escolhido é o mês das compras e a análise é a fatura que vence no mês seguinte. Sem essa fatura, mostra o aviso com as faturas já importadas (a análise de um mês só sai quando a fatura dele fecha). Importar troca o app para o mês das compras da fatura importada. O vencimento continua sendo a data do arquivo.

## Privacidade
O repositório é público. Nunca colocar no código valores, saldos, salários, nomes de devedores ou finais de cartão. Dados pessoais ficam só no Supabase (o arquivo de dados iniciais é entregue ao Lucas fora do repositório).

## Visual
Limpo e minimalista, fonte Inter, fundo #F6F7FB, cartões brancos. Destaque índigo #4F46E5. Quadro do disponível no Início é preto (#15181D).
Etiquetas coloridas (fundo claro + texto escuro do mesmo tom) para categoria, tipo, tipo de pagamento, cartão e pessoa.
