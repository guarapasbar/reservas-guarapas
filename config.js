// Configuração da planilha — Guarapas Bar e Espetaria
// ------------------------------------------------------------------
// O site usa SOMENTE a planilha do Google como banco de dados.
// Não há Supabase neste projeto.
//
// COMO PREENCHER:
// 1. Abra a planilha "CONTROLE DE RESERVA - GUARAPAS 2.0
//    (Google Planilhas)" no Google Planilhas.
// 2. Menu Extensões > Apps Script. Cole o conteúdo do arquivo
//    apps-script/Code.gs deste repositório.
// 3. Implantar (Deploy) > Nova implantação (New deployment) >
//    Aplicativo da Web (Web app), "Executar como: Eu",
//    "Quem tem acesso: Qualquer pessoa".
// 4. Copie a URL da implantação (termina em /exec) e cole aqui
//    embaixo, entre as aspas.
// 5. Faça commit e push: o site no GitHub Pages passa a ler a
//    disponibilidade da planilha e a salvar as reservas nela
//    (aba do mês, Origem = "Site", Status = "Pendente").
//
// ATENÇÃO: coloque aqui SOMENTE a URL do aplicativo da Web (/exec).
// Não há nenhuma senha ou chave secreta para colocar aqui.
// Enquanto o campo abaixo estiver vazio, o site funciona em modo
// demonstração: mostra o calendário com a disponibilidade conhecida
// e gera um resumo da reserva para o cliente enviar pelo Instagram —
// sem fingir que a reserva foi salva.

const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzwCXFwR7FpHgQiiTADK9ud_oGUT7Id9KWq1QnSPzwTnG2RDze1OUdAxf37vjcWY3ib/exec";
