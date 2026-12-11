# Reservas — Guarapas Bar e Espetaria

Site público de reservas do Guarapas Bar e Espetaria (Av. Guarapari, 646 — Santa Amélia, Belo Horizonte, MG), feito em HTML, CSS e JavaScript puros, sem build.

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
| `config.js` | URL e chave pública do Supabase (começa vazia). |
| `supabase/schema.sql` | Tabelas, segurança e função de reserva para rodar no Supabase. |
| `README.md` | Este arquivo. |

## 1. Publicar no GitHub Pages

1. No GitHub, crie (ou use) o repositório público **`guarapasbar/reservas-guarapas`**.
2. Suba todos os arquivos deste diretório para a branch `main`, na raiz do repositório.
3. Em **Settings > Pages**, em "Build and deployment", escolha **Deploy from a branch**, branch **`main`**, pasta **`/ (root)`** e salve.
4. Aguarde 1 a 2 minutos. O site fica no ar em:

   `https://guarapasbar.github.io/reservas-guarapas/`

   Esse é o link curto para divulgar na bio do Instagram, no WhatsApp e no salão. Para atualizar o site, basta subir os arquivos alterados de novo — o Pages republica sozinho.

> O repositório ser público não deixa ninguém mexer no site: só o dono da conta (e quem ele adicionar como colaborador) pode alterar os arquivos. Visitantes só leem a página.

## 2. Criar o Supabase e ligar o banco

Sem este passo, o site **continua funcionando**, mas não salva reservas: ele mostra o calendário com a disponibilidade conhecida e gera um resumo para o cliente enviar pelo Instagram, avisando que a reserva será confirmada pelo bar.

Com o Supabase ligado, as reservas são salvas de verdade e o calendário passa a mostrar a disponibilidade atualizada para todo mundo.

1. Crie uma conta/projeto gratuito em https://supabase.com (projeto novo, região mais próxima do Brasil).
2. No projeto, abra **SQL Editor > New query**, cole o conteúdo de `supabase/schema.sql` e rode (**Run**). Ele cria:
   - a tabela `reservas` (data, horário, nome, CPF, telefone, área, pessoas, mesas, aniversário, status e `synced_to_drive`);
   - a tabela `programacao` (data, título, descrição);
   - as políticas de segurança (a chave pública só pode criar reservas e ler programação/disponibilidade — **não lê CPF, telefone ou nome de outros clientes**);
   - a visão `disponibilidade` (só contagens de mesas por dia/área);
   - a função `reservar`, que confere o limite de mesas dentro da mesma transação e recusa overbooking.
3. Em **Settings > API**, copie a **Project URL** e a chave **anon public**.
4. Abra `config.js` e preencha:
   ```js
   const SUPABASE_URL = "https://seu-projeto.supabase.co";
   const SUPABASE_ANON_KEY = "sua-chave-anon-public";
   ```
   **Nunca** coloque a chave `service_role` aqui — ela é secreta e dá acesso total ao banco.
5. Suba o `config.js` atualizado para o GitHub. Pronto: o site passa a salvar.

### Programação do dia

A programação vem da tabela `programacao` do Supabase. Enquanto não houver nada cadastrado, o calendário mostra **"Programação a confirmar"** — nenhum nome de atração é inventado. Para cadastrar, no SQL Editor:

```sql
insert into programacao (data, titulo, descricao)
values ('2026-12-18', 'Sexta de música ao vivo', 'Show a partir das 19h');
```

## 3. Sincronização com a planilha do Drive

A planilha de controle do bar continua sendo o arquivo Excel **CONTROLE DE RESERVA - GUARAPAS 2.0.xlsx** no Google Drive (uma aba por mês, mês atual primeiro).

A sincronização é feita por um robô agendado (fora do site, no computador do assistente do bar), nesta ordem:

1. Lê as reservas novas no Supabase onde `synced_to_drive = false`.
2. Baixa o Excel do Drive.
3. Adiciona cada reserva na aba do mês correspondente (ex.: Dez 2026), com data, dia da semana, área, número de pessoas, nome e aniversário.
4. Sobe o arquivo atualizado de volta para o Drive, mantendo o mesmo nome e link.
5. Marca essas reservas como `synced_to_drive = true` no Supabase.

A planilha continua sendo a fonte de controle da equipe. O fluxo é num sentido só (site → Supabase → planilha) para ninguém sobrescrever a edição do outro: se a equipe editar a planilha na mão, a sincronização não apaga essa edição — ela só acrescenta as reservas novas vindas do site.

## Dúvidas frequentes

- **O cliente reservou e não apareceu?** A mesa fica segurada até 19:30 (quarta a sábado) ou 18:00 (domingos). Depois disso, mesas e cadeiras livres são liberadas para outros clientes.
- **Reserva de mais de 25 pessoas?** O site divide em 2 mesas, até 40 pessoas no total, e só deixa confirmar se houver 2 mesas livres na área escolhida.
- **O calendário mostra uma data como esgotada?** É porque as 5 mesas de perto do palco ou as 3 de longe já foram reservadas naquele dia. O cliente pode tentar a outra área ou outro dia.
