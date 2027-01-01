# Finanças da Família

Controle de orçamento familiar compartilhado para celular, computador e tablet, em português ou inglês. Todos os aparelhos usam os mesmos dados.

- **App:** uma página estática (HTML + JavaScript puro, sem build, framework ou CDN), publicada no **GitHub Pages**.
- **Dados:** um arquivo JSON num **repositório privado** do GitHub. Cada alteração vira um commit, então o histórico mostra quem lançou o quê e quando.
- **Offline:** os dados ficam salvos no aparelho e sincronizam quando a internet volta. O app pode ser instalado na tela inicial (PWA).

## O que tem

| Tela | Para que serve |
|---|---|
| **Painel** | Receitas, despesas, saldo e taxa de poupança do mês. Mostra o consumo do orçamento com marcador de ritmo (contas fixas contam inteiras, o resto é proporcional aos dias), alertas, contas fixas a lançar, gráfico de 12 meses, gastos por grupo e por pessoa, e metas. |
| **Lançamentos** | Lista por dia, com busca em todos os meses e filtros. Importa extratos CSV (Chase, Amex, BofA, Citi, Nubank, Itaú…) e exporta. Aponta **possíveis duplicados** para você conferir. Cada lançamento tem **cidade**, lida do extrato ou do recibo quando eles trazem; sem isso, o app sugere a do último lançamento igual. Compra pela internet leva a marca 🌐 e uma cidade de referência. |
| **Orçamento** | Orçamento padrão mensal ou ajustado para um mês específico, previsto × realizado e **saldo a alocar** (orçamento base zero). O botão "Sugerir pela média de 3 meses" preenche os valores. A **visão anual** cruza 12 meses × categorias, com variação. |
| **Relatórios** | 12 meses de receitas e despesas, despesas por grupo e o **Gastos no mapa**: começa no mapa-múndi por país; dois toques num país abrem as cidades e **‹ Mundo** volta. As compras online contam na cidade de referência e também aparecem somadas numa linha própria. **Revisar cidades sugeridas** lista as sugestões por quem recebeu, com o motivo e os palpites fracos separados, para confirmar ou trocar o grupo inteiro. |
| **Investimentos** | Posições nos EUA e no Brasil (401(k), corretora, Tesouro, previdência…). Mostra patrimônio, variação no mês, **rendimento no ano já descontados aportes e resgates**, evolução em 12 meses e alocação por classe e moeda. **Atualizar todos** faz o fechamento mensal de uma vez. |
| **Contas fixas** | Aluguel, escola, internet, salários… lançados com um toque. Contas de valor variável pedem confirmação do valor. |
| **Metas** | Entrada da casa, reserva, viagens: progresso, prazo e quanto guardar por mês. |
| **Ajustes** | Idioma, formato dos números, tema, pessoas, câmbio, categorias, contas/cartões, sincronização e backup. |

### Investimentos por quantidade × preço e cotações automáticas

Cada investimento pode ser de dois tipos:
- **Quantidade × preço** (ações, ETFs, FIIs, BDRs, Tesouro Direto, fundos, cripto): você informa a posição (quantidade e preço médio) e registra **compras e vendas** com quantidade, preço e taxas. O app calcula **preço médio, custo, ganho não realizado, lucro realizado** e rendimento no ano. A cotação é atualizada automaticamente.
- **Só o saldo** (previdência, 401(k), conta remunerada): você informa o saldo, como antes.

| Mercado | Código | Fonte (pública e oficial) |
|---|---|---|
| EUA: ações, ETFs, fundos | `AAPL`, `VOO`, `VTSAX`, `BRK.B` | **Nasdaq** (fechamento oficial "Close/Last"); reserva: Yahoo Finance |
| B3: ações, FIIs, ETFs, BDRs | `PETR4`, `BOVA11`, `HGLG11` | **B3**: arquivo oficial de cotações diárias (COTAHIST), preço de fechamento |
| Tesouro Direto | `Tesouro IPCA+ 2035` | **Tesouro Nacional** (Tesouro Transparente), PU de venda |
| Fundos no Brasil | CNPJ do fundo | **CVM**, dados abertos: informe diário (valor da cota) |
| Cripto | `bitcoin`, `ethereum` | CoinGecko |
| Outro | qualquer | preço informado por você |

**Por que um "robô"?** Essas fontes não deixam um site ler os dados direto do navegador (CORS). Por isso a busca roda num **robô do GitHub Actions dentro do seu repositório privado de dados**. Ele lê os seus investimentos, busca as cotações e grava `prices.json`, que o app lê na sincronização. O robô roda sozinho em todo dia útil, à noite (depois do fechamento da B3 e de Nova York) e de novo de manhã. O botão **Atualizar cotações** aciona o robô na hora.

### Robô de cotações: instalação (uma vez, uns 5 minutos)

1. No repositório **privado de dados** (`financas-familia-dados`), vá em **Add file › Upload files** e arraste **o conteúdo** da pasta `repo-dados` deste zip, ou seja, as pastas `.github` e `scripts`. Clique em **Commit changes**.
   - No Mac, o Finder esconde pastas que começam com ponto. Use **Cmd+Shift+.** para mostrá-las.
   - Alternativa: **Add file › Create new file**, digite o nome `.github/workflows/cotacoes.yml` e cole o conteúdo do arquivo. Repita com `scripts/cotacoes.mjs`.
2. Na aba **Actions** do repositório de dados, abra **Cotações**, clique em **Run workflow** e confirme. Em cerca de 1 minuto aparece o arquivo `prices.json`.
3. *(Opcional, para o botão "Atualizar cotações" funcionar)* Em **github.com/settings/personal-access-tokens**, edite o token do app e, em *Repository permissions*, dê **Actions: Read and write**. Sem essa permissão, o robô continua rodando sozinho todo dia útil.

Cada execução leva cerca de 1 minuto, bem dentro da cota gratuita do GitHub Actions. Se o robô não encontrar um código, a tela de Investimentos mostra o aviso (ex.: ticker digitado errado).

### Idioma

Em **Ajustes › Idioma e exibição** dá para escolher Português ou English. A escolha vale **por aparelho**: cada pessoa usa o idioma que preferir, e os dados são os mesmos. As categorias padrão são traduzidas automaticamente; as que vocês renomearem aparecem como foram escritas.

### Câmbio automático (fonte oficial)

- Uma vez por dia útil o app busca a **PTAX de venda do Banco Central do Brasil** (API pública Olinda, boletim de fechamento). Quem abrir o app primeiro atualiza para todos.
- Cada **lançamento em R$ (ou €) usa a PTAX da data do lançamento**. Na importação de extratos, cada linha usa a PTAX do seu dia, e nos investimentos cada saldo usa a do dia informado. Nos fins de semana e feriados vale o último dia útil anterior.
- Se a PTAX não responder, o app usa as **taxas de referência do Banco Central Europeu** e indica a fonte.
- Em Ajustes dá para atualizar na hora, desligar a atualização automática ou informar um câmbio manual.

### Contas, cartões e ícones dos bancos

- Em **Ajustes › Contas e cartões**, use **+ Conta** ou **+ Cartão** e escolha a instituição num catálogo com busca. O catálogo tem os 10 maiores bancos dos EUA (Chase, Bank of America, Citi, Wells Fargo, Goldman Sachs/Marcus, U.S. Bank, Capital One, PNC, Truist, BNY) e os 10 maiores do Brasil (Itaú, Banco do Brasil, Caixa, Bradesco, Santander, BTG Pactual, Nubank, XP, Safra, Inter). O BNDES ficou de fora porque não atende pessoa física. Também há American Express, Discover, Synchrony, Merrill, Schwab, Fidelity, Santander US, TD, Citizens, Webster, C6 e cartões de loja (Amazon, Apple Card, Costco).
- **Ícones:** o app não embute logotipos, que são marcas registradas. Ele mostra o **ícone oficial que cada banco publica no próprio site** (favicon), carregado por um serviço público de ícones (Google, com DuckDuckGo de reserva). Só o domínio do banco é consultado, nenhum dado financeiro. Depois do primeiro carregamento, o ícone fica guardado para uso offline. Se não houver ícone, aparece um monograma neutro com as iniciais. Você também pode **enviar uma imagem própria** para qualquer conta; ela é reduzida para 96×96 e sincronizada.
- **Cartões** têm bandeira, **apenas os 4 últimos dígitos**, cor (para o cartãozinho desenhado pelo app), dia de fechamento e dia de vencimento. Com esses dias, cada cartão mostra a **fatura aberta** (soma dos lançamentos do ciclo) e as datas de fechamento e vencimento.
- No lançamento, a conta ou o cartão é escolhido tocando no ícone. Um cartão em reais troca a moeda para BRL sozinho e usa a PTAX do dia.

### Plano de categorias (29 de despesa + 4 de receita)

| Grupo | Categorias (o que entra) |
|---|---|
| **Moradia** | Aluguel / Hipoteca · Property tax, HOA & seguro · Luz, gás & água · Internet, TV & celular · **Serviços & manutenção** (limpeza, jardim, neve, reparos) · Móveis & utilidades |
| **Alimentação** | Mercado · Restaurantes & delivery |
| **Transporte** | Combustível · Carro: parcela, seguro & manutenção · Trem, pedágio & estacionamento |
| **Filhos** | Escola & material · Atividades & esportes · Babá, roupas & brinquedos |
| **Saúde** | Plano, consultas & dentista · Farmácia |
| **Lazer & viagens** | Passeios & lazer · Viagens · Hobbies |
| **Pessoal** | Roupas & cuidados pessoais · Assinaturas & apps · Presentes & doações |
| **Financeiro** | Impostos & contador · Tarifas & juros · Remessas Brasil |
| **Poupança & investimentos** | Aporte investimentos · Fundo da casa (entrada) · Reserva de emergência (não contam como gasto) |
| **Outros** | Outros gastos |
| **Receitas** | Salário · Bônus & RSU · Rendimentos · Reembolsos & outras |

Quem já usava a primeira versão do app (43 categorias) **é migrado automaticamente**. Lançamentos, contas fixas e orçamentos vão para a categoria nova correspondente, e os orçamentos de categorias fundidas são somados (Luz + Gás + Água → "Luz, gás & água"). A migração roda uma vez e é registrada no histórico do GitHub.

---

## Atualizar o app (de uma versão para a próxima)

1. Descompacte o zip novo.
2. No repositório **público** do app (`financas-familia`), clique em **Add file › Upload files**, arraste **todo o conteúdo** da pasta e clique em **Commit changes**. Os arquivos com o mesmo nome são substituídos.
3. Espere de 1 a 2 minutos (GitHub Pages) e abra o app. Nos celulares, feche e abra o app de novo.

O repositório de **dados** não muda e nada precisa ser reconectado.

---

## Instalação (primeira vez)

### 1. Repositório do app (público, só código)
1. Crie um repositório **público** chamado `financas-familia`, sem README.
2. Clique em **uploading an existing file** e arraste o conteúdo desta pasta (não a pasta em si). Clique em **Commit changes**.
3. Vá em **Settings › Pages**: *Deploy from a branch*, `main`, `/ (root)`, **Save**. O app fica em `https://SEU-USUARIO.github.io/financas-familia/`.

> No plano gratuito do GitHub, o Pages só publica a partir de repositório público. O código não tem dados nem senhas.

### 2. Repositório dos dados (PRIVADO)
Crie `financas-familia-dados` marcando **Private** e **Add README**. O app cria o `financas.json`.

### 3. Token de acesso
Acesse **github.com/settings/personal-access-tokens/new** e crie um *fine-grained token*:
- **Repository access:** *Only select repositories*, apenas `financas-familia-dados`
- **Contents:** *Read and write*
- **Expiration:** até 1 ano (anote a data para renovar)

Cole o token **apenas no app**, nunca em mensagens.

### 4. Primeiro aparelho
Abra o app e escolha **Começar um novo controle**. Depois vá em **Ajustes › Sincronização › Configurar repositório**, informe usuário, repositório, `main`, `financas.json` e o token, e clique em **Conectar**.

### 5. Outros aparelhos
No aparelho que já está conectado, vá em **Ajustes › Conectar outro aparelho › Copiar código** e envie o código por um canal privado. No outro aparelho, escolha **Entrar no controle da família**, cole o código e escolha a pessoa.

Para instalar como app:
- **iPhone:** Safari › Compartilhar › *Adicionar à Tela de Início*
- **Android:** Chrome › ⋮ › *Instalar app*

> Alternativa mais segura: adicione o cônjuge como colaborador do repositório de dados. Assim cada um gera o próprio token e os commits aparecem no nome de cada um.

---

## Uso no dia a dia

- **+** (ou a tecla **N** no computador) abre um novo lançamento. A categoria é sugerida pela descrição e a dica do que entra em cada categoria aparece abaixo dela.
- **Uma nota em mais de uma categoria** (ex.: presentes e roupas na mesma compra): no lançamento, toque em **✂️ Dividir entre categorias** e informe a categoria e o valor de cada parte. Deixe um valor em branco e ele fica com o restante. Painel, orçamento, visão anual, filtros e exportação contam cada parte na sua categoria; o saldo da conta e os possíveis duplicados usam o valor total. Categorias de poupança ficam fora da divisão.
- **Início do mês:** no Painel, lance as contas fixas.
- **Semanal ou mensal:** importe o extrato do cartão (Lançamentos › Importar extrato). Duplicados e pagamentos de fatura vêm desmarcados.
- **Possíveis duplicados:** o Painel avisa e Lançamentos mostra a lista quando aparecem dois lançamentos de mesmo valor na mesma conta com poucos dias de diferença: lançado à mão e também importado (até 5 dias), o mesmo extrato importado duas vezes (até 3 dias) ou a mesma cobrança duas vezes no extrato (até 3 dias, a partir de US$ 25, sem números de referência diferentes). Transferências entre contas próprias ficam de fora. Você apaga um ou toca em **Manter os dois**; o app não apaga nada sozinho e não mostra de novo um par mantido.
- **Fim do mês:** em Investimentos › **Atualizar todos**, informe os saldos e, se houver, os aportes ou resgates.

## Como a sincronização funciona

Cada registro guarda a hora da última alteração. Ao sincronizar, o app baixa o arquivo do GitHub, junta registro por registro (vence a versão mais recente) e grava de volta. Se duas pessoas gravarem ao mesmo tempo, o app relê, junta de novo e tenta outra vez. Assim dá para lançar ao mesmo tempo, até offline, sem perder nada.

## Segurança

- Os dados ficam só no repositório privado e no `localStorage` de cada aparelho. As consultas de câmbio enviam apenas a data, e as de ícones apenas o domínio do banco; nenhum dado financeiro sai do app.
- O token só acessa o repositório de dados.
- Se perder um aparelho, revogue o token no GitHub, gere outro e reconecte os aparelhos.
- O histórico de commits é a trilha de auditoria. Qualquer versão anterior do `financas.json` pode ser restaurada.

## Estrutura

```
index.html              página única
css/app.css             estilos (claro/escuro, mobile primeiro)
js/app.js               telas e interações
js/store.js             modelo de dados, categorias, migração, cálculos
js/fx.js                câmbio oficial (PTAX/BCB, reserva BCE)
js/institutions.js      catálogo de bancos/cartões, ícones, fatura
js/dupes.js             possíveis lançamentos duplicados
js/places.js            cidade do lançamento: leitura, busca e soma por lugar
js/spendmap.js          mapa dos gastos (mundo, país e cidades)
geo/                    contornos e cidades (Natural Earth e GeoNames, créditos em geo/LEIA-ME.md)
repo-dados/             robô de cotações (vai no repositório PRIVADO de dados)
js/i18n.js, i18n-en.js  idioma (português/inglês)
js/github.js            leitura/gravação no GitHub
js/csv.js               leitura de extratos CSV
js/util.js              datas, moeda, formatação
sw.js                   service worker (offline)
manifest.webmanifest    instalação como app
tests/                  testes (node --test)
```

Para rodar localmente, execute `python3 -m http.server 8000` nesta pasta. Os testes rodam com `npm test` (Node 20+).
