# Reservas — Guarapas Bar e Espetaria

Site público de reservas do Guarapas Bar e Espetaria (Av. Guarapari, 646 — Santa Amélia, Belo Horizonte, MG), feito em HTML, CSS e JavaScript puros, sem build.

## Calendário especial de dezembro/2026

- Funcionamento: 03–08, 11–13, 16–20, 23 e 25–27/12/2026.
- Demais dias de dezembro: recesso.
- 01/01/2027: recesso; reabertura em 02/01/2027.
- Fora dessas datas, permanece a rotina semanal da casa.

As exceções estão em `FUNCIONAMENTO_ESPECIAL`, em `app.js` e `apps-script/Code.gs`. Ao alterar esse calendário, atualize também a implantação existente do Google Apps Script para manter a validação da planilha sincronizada com o site. As datas passadas não aceitam novas reservas.

Verificação local: `node --check app.js` e `node --test calendario.test.mjs`.

## O que o site faz

- Portão de confirmação de idade (18 anos ou mais) na abertura.
- Calendário com os dias de funcionamento (quarta a domingo; segunda e terça, fechado), vagas por área e programação do dia.
- Limites da casa: **5 mesas perto do palco e 3 mesas longe do palco por dia**. De 1 a 25 pessoas, a reserva usa 1 mesa; de 26 a 40, usa 2 mesas.
- Formulário com data, horário (até o limite de segurar a mesa: 19:30 de quarta a sábado, 18:00 aos domingos), nome completo, CPF, telefone com DDD, área, quantidade de pessoas e aniversário/comemoração.
- Regra do aniversário: com 15 ou mais convidados, R$ 100 em consumação como desconto no fechamento da conta, confirmado só se houver ao menos 15 presentes na conferência por volta das 20:30 (quarta a sábado) ou 19:00 (domingos).
- O bar **não é pet friendly** — isso está escrito no site.

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html` | Página inteira (estrutura + CSS). A logo está embutida em base64, então não precisa de arquivo de imagem separado. |
| `app.js` | Calendário, disponibilidade, validação do formulário e envio da reserva. |
| `config.js` | URL do aplicativo da Web da planilha (começa vazia). |
| `apps-script/Code.gs` | Código do Google Apps Script que lê e grava na planilha (disponibilidade, programação e reservas). |
| `supabase/schema.sql` | **Descontinuado e sem uso** — ficou de uma versão anterior do projeto, que usava Supabase. Não apague por aqui; só não use. |
| `README.md` | Este arquivo. |

## 1. Publicar no GitHub Pages

1. No GitHub, crie (ou use) o repositório público **`guarapasbar/reservas-guarapas`**.
2. Suba todos os arquivos deste diretório para a branch `main`, na raiz do repositório.
3. Em **Settings > Pages**, em "Build and deployment", escolha **Deploy from a branch**, branch **`main`**, pasta **`/ (root)`** e salve.
4. Aguarde 1 a 2 minutos. O site fica no ar em:

   `https://guarapasbar.github.io/reservas-guarapas/`

   Esse é o link curto para divulgar na bio do Instagram, no WhatsApp e no salão. Para atualizar o site, basta subir os arquivos alterados de novo — o Pages republica sozinho.

> O repositório ser público não deixa ninguém mexer no site: só o dono da conta (e quem ele adicionar como colaborador) pode alterar os arquivos. Visitantes só leem a página.

## 2. A planilha é o único banco de dados (sem Supabase)

O site usa **somente** a planilha do Google como banco de dados. Não há Supabase neste projeto — o arquivo `supabase/schema.sql` ficou de uma versão anterior e **não é usado**.

A planilha é a **"CONTROLE DE RESERVA - GUARAPAS 2.0 (Google Planilhas)"**, ID `1OVJnHPcZVMLlexUeDqOZLILuu1yZvhZ-O3Ztv-YmRAY`, convertida do Excel de controle do bar. Ela tem:

- Uma aba por mês, com o mês atual primeiro (Dez 2026, Nov 2026, …, Ago 2025), mais as abas Resumo por mês, Freelas, Verificar - NÃO APAGAR e Como foi organizado. **Não mexa nos dados que já estão lá.**
- Colunas A–F em cada aba de mês (as de sempre): DATA, DIA DA SEMANA, PERTO OU LONGE DA BANDA, NÚMERO DE PESSOAS, NOME, ANIVERSÁRIO.
- Colunas G–K em cada aba de mês (novas, para as reservas do site): Telefone, CPF, Origem, Status, Código.
- Aba **Programacao** (DATA | TITULO | DESCRICAO), vazia por enquanto — o Pedro envia a programação depois e ela é cadastrada lá.

### Como o site fala com a planilha

Um Google Apps Script ligado à planilha faz o meio de campo (`apps-script/Code.gs`):

- `doGet?action=disponibilidade` — lê **todas** as abas de mês, soma as mesas ocupadas por dia e área (perto = texto com "perto"; longe = "longe", "distante" ou "inferior"; 2 mesas quando a reserva é de 26 a 40 pessoas ou o texto indica "2 de" / "2/") e devolve também a programação da aba Programacao. É daí que o calendário do site tira a disponibilidade.
- `doPost` — recebe a reserva, valida tudo (data futura, dia aberto, horário até o limite, CPF válido, telefone com DDD, 1 a 40 pessoas, todos maiores de 18 anos) e, com `LockService` (trava para uma reserva por vez), confere o limite de mesas **dentro da trava** (5 perto do palco / 3 longe do palco por dia) antes de gravar. Se não houver mesa, devolve o erro e não grava nada.
- A reserva gravada cai na aba do mês da data, com Origem = **Site**, Status = **Pendente** e um Código de 8 letras/números. **O bar precisa confirmar cada reserva** — é só trocar o Status na planilha (ex.: de "Pendente" para "Confirmado"). A aba do mês é criada automaticamente se ainda não existir (com o cabeçalho A–K).

### Publicar o Apps Script (o Pedro precisa fazer isto uma vez)

1. Abra a planilha no Google Planilhas, na conta do bar.
2. Menu **Extensões > Apps Script**. Apague o conteúdo de `Code.gs` e cole o arquivo `apps-script/Code.gs` deste repositório.
3. Clique em **Implantar (Deploy) > Nova implantação (New deployment)**.
4. Tipo: **Aplicativo da Web (Web app)**.
5. **Executar como: Eu (Me)**.
6. **Quem tem acesso: Qualquer pessoa (Anyone)**.
7. Clique em **Implantar (Deploy)** e copie a URL que termina em `/exec`.
8. Abra `config.js` e preencha:
   ```js
   const APPS_SCRIPT_URL = "https://script.google.com/macros/s/SEU-ID/exec";
   ```
   **Só essa URL** — não há senha nem chave secreta para colocar aqui.
9. Suba o `config.js` atualizado para o GitHub. Pronto: o site passa a ler a disponibilidade da planilha e a salvar as reservas nela.

Sem este passo, o site **continua funcionando**, mas não salva reservas: ele mostra o calendário com a disponibilidade conhecida (foto de 11/12/2026) e gera um resumo para o cliente enviar pelo Instagram, avisando que a reserva será confirmada pelo bar.

### Programação do dia

A programação vem da aba **Programacao** da planilha. Enquanto não houver nada cadastrado, o calendário mostra **"Programação a confirmar"** — nenhum nome de atração é inventado. Para cadastrar, é só escrever na aba: DATA (dd/mm/aaaa), TITULO e DESCRICAO.

## 3. Reservas que chegam pelo site

Não há sincronização separada: a planilha **é** o banco. O fluxo é direto:

1. O cliente preenche o formulário no site.
2. O Apps Script valida e grava a reserva na aba do mês, com Origem = Site, Status = Pendente e um código.
3. A equipe vê a reserva na planilha, confirma com o cliente e troca o Status.

A equipe continua editando a planilha na mão normalmente (reservas por Instagram, telefone, etc.) — o site lê essas reservas também, porque a disponibilidade é calculada a partir de todas as linhas das abas de mês. A única regra é não apagar as colunas G–K nem mudar o cabeçalho das abas de mês.

## Dúvidas frequentes

- **O cliente reservou e não apareceu?** A mesa fica segurada até 19:30 (quarta a sábado) ou 18:00 (domingos). Depois disso, mesas e cadeiras livres são liberadas para outros clientes.
- **Reserva de mais de 25 pessoas?** O site divide em 2 mesas, até 40 pessoas no total, e só deixa confirmar se houver 2 mesas livres na área escolhida.
- **O calendário mostra uma data como esgotada?** É porque as 5 mesas de perto do palco ou as 3 de longe já foram reservadas naquele dia. O cliente pode tentar a outra área ou outro dia.
