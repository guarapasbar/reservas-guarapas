/**
 * Reservas — Guarapas Bar e Espetaria
 * Google Apps Script ligado à planilha "CONTROLE DE RESERVA - GUARAPAS 2.0
 * (Google Planilhas)" (ID 1OVJnHPcZVMLlexUeDqOZLILuu1yZvhZ-O3Ztv-YmRAY).
 *
 * COMO PUBLICAR (o Pedro precisa fazer isto uma vez, na conta do bar):
 * 1. Abra a planilha no Google Planilhas.
 * 2. Menu Extensões > Apps Script. Apague o conteúdo de Code.gs e cole
 *    este arquivo inteiro no lugar.
 * 3. Clique em Implantar (Deploy) > Nova implantação (New deployment).
 * 4. Tipo: Aplicativo da Web (Web app).
 * 5. "Executar como" (Execute as): Eu (Me).
 * 6. "Quem tem acesso" (Who has access): Qualquer pessoa (Anyone).
 * 7. Clique em Implantar (Deploy) e copie a URL que termina em /exec.
 * 8. Cole essa URL em config.js do site, em APPS_SCRIPT_URL, e suba o
 *    arquivo para o GitHub. Pronto: o site passa a ler a disponibilidade
 *    da planilha e a salvar as reservas nela.
 *
 * O QUE ESTE SCRIPT FAZ:
 * - doGet?action=disponibilidade: devolve as mesas ocupadas por dia/área
 *   (lidas de todas as abas de mês) e a programação da aba "Programacao".
 * - doPost: recebe uma reserva em JSON, valida tudo, trava com
 *   LockService para não estourar o limite de mesas (5 perto do palco e
 *   3 longe do palco por dia) e grava a reserva na aba do mês, com
 *   Origem = "Site" e Status = "Pendente" (o bar confirma depois).
 *
 * Não há nenhuma senha ou chave secreta aqui: a URL do aplicativo é
 * pública por desenho, e a validação acontece no servidor (neste script).
 */

// ------------------------------------------------------------------
// Configuração
// ------------------------------------------------------------------

var LIMITES = { perto: 5, longe: 3 };

// Mês/ano -> nome da aba, em português (ex.: "Dez 2026", "Jan 2027").
var MESES_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
var DIAS_PT = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado'];

// Horários de funcionamento: dia da semana JS (0=dom ... 6=sáb).
// limite = até quando a mesa fica segurada.
var HORARIOS = {
  0: { limite: '18:00' },
  3: { limite: '19:30' },
  4: { limite: '19:30' },
  5: { limite: '19:30' },
  6: { limite: '19:30' }
};

// Calendário excepcional de dezembro/2026 e início de janeiro/2027.
var FUNCIONAMENTO_ESPECIAL = {
  '2026-12-01': false,
  '2026-12-02': false,
  '2026-12-03': true,
  '2026-12-04': true,
  '2026-12-05': true,
  '2026-12-06': true,
  '2026-12-07': true,
  '2026-12-08': true,
  '2026-12-09': false,
  '2026-12-10': false,
  '2026-12-11': true,
  '2026-12-12': true,
  '2026-12-13': true,
  '2026-12-14': false,
  '2026-12-15': false,
  '2026-12-16': true,
  '2026-12-17': true,
  '2026-12-18': true,
  '2026-12-19': true,
  '2026-12-20': true,
  '2026-12-21': false,
  '2026-12-22': false,
  '2026-12-23': false,
  '2026-12-24': false,
  '2026-12-25': false,
  '2026-12-26': true,
  '2026-12-27': true,
  '2026-12-28': false,
  '2026-12-29': false,
  '2026-12-30': false,
  '2026-12-31': false,
  '2027-01-01': false,
  '2027-01-02': true,
};

function diaAbertoISO(isoData) {
  if (Object.prototype.hasOwnProperty.call(FUNCIONAMENTO_ESPECIAL, isoData)) {
    return FUNCIONAMENTO_ESPECIAL[isoData];
  }
  return !!HORARIOS[diaDaSemanaISO(isoData)];
}

// Abas que NÃO são abas de mês (não entram na disponibilidade).
var ABAS_IGNORADAS = {
  'Resumo por mês': true,
  'Freelas': true,
  'Verificar - NÃO APAGAR': true,
  'Como foi organizado': true,
  'Programacao': true
};

// ------------------------------------------------------------------
// Utilidades
// ------------------------------------------------------------------

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

// "03/12/2026" (ou um objeto Date vindo da planilha) -> "2026-12-03".
// Devolve null se não der para entender a data.
function paraISO(valor) {
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return null;
    return valor.getFullYear() + '-' + pad2(valor.getMonth() + 1) + '-' + pad2(valor.getDate());
  }
  var s = String(valor).trim();
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + '-' + pad2(+m[2]) + '-' + pad2(+m[1]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]);
  return null;
}

function isoParaBR(iso) {
  var p = iso.split('-');
  return p[2] + '/' + p[1] + '/' + p[0];
}

function nomeAbaMes(iso) {
  var p = iso.split('-');
  return MESES_PT[+p[1] - 1] + ' ' + p[0];
}

function diaDaSemanaISO(iso) {
  var p = iso.split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]).getDay();
}

function classificarArea(texto) {
  var t = String(texto || '').toLowerCase();
  if (t.indexOf('perto') !== -1) return 'perto';
  if (t.indexOf('longe') !== -1 || t.indexOf('distante') !== -1 ||
      t.indexOf('inferior') !== -1) return 'longe';
  return null;
}

// Quantas mesas uma reserva ocupa: 2 se o texto de pessoas indicar
// "2 de" / "2/" ou o primeiro número for maior que 25; senão 1.
function mesasDaLinha(valorPessoas) {
  var s = String(valorPessoas == null ? '' : valorPessoas);
  if (/2\s*de/i.test(s) || /2\s*\//.test(s)) return 2;
  var m = s.match(/(\d+)/);
  if (m && parseInt(m[1], 10) > 25) return 2;
  return 1;
}

function vagasRestantes(ocupadas, isoData, area) {
  var usadas = ((ocupadas[isoData] || {})[area]) || 0;
  return LIMITES[area] - usadas;
}

// ------------------------------------------------------------------
// Leitura: disponibilidade e programação
// ------------------------------------------------------------------

// Aba de mês ("Dez 2026") é do mês atual ou de mês futuro?
// Meses passados não interessam para disponibilidade — pular essas abas
// deixa a leitura muito mais rápida.
function abaMesAtualOuFuturo(nome) {
  var m = /^(Jan|Fev|Mar|Abr|Mai|Jun|Jul|Ago|Set|Out|Nov|Dez) (\d{4})$/.exec(nome);
  if (!m) return false;
  var hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM');
  var anoMes = m[2] + '-' + ('0' + (MESES_PT.indexOf(m[1]) + 1)).slice(-2);
  return anoMes >= hoje;
}

// Soma as mesas ocupadas por dia/área nas abas do mês atual em diante.
// Se somenteAba for informado, lê só aquela aba (usado ao gravar reserva).
// Retorna { ocupadas: { "2026-12-11": { perto: 4, longe: 3 }, ... } }.
function lerDisponibilidade(planilha, somenteAba) {
  var ocupadas = {};
  var abas = planilha.getSheets();
  for (var i = 0; i < abas.length; i++) {
    var aba = abas[i];
    if (ABAS_IGNORADAS[aba.getName()]) continue;
    if (somenteAba) {
      if (aba.getName() !== somenteAba) continue;
    } else if (!abaMesAtualOuFuturo(aba.getName())) continue;
    var valores = aba.getRange(2, 1, Math.max(aba.getLastRow() - 1, 0), 4).getValues();
    for (var r = 0; r < valores.length; r++) {
      var linha = valores[r];
      if (!linha[0] && !linha[4]) continue; // linha vazia
      var iso = paraISO(linha[0]);
      if (!iso) continue;
      var area = classificarArea(linha[2]);
      if (!area) continue; // área não reconhecida: não conta
      var mesas = mesasDaLinha(linha[3]);
      ocupadas[iso] = ocupadas[iso] || { perto: 0, longe: 0 };
      ocupadas[iso][area] += mesas;
    }
  }
  return ocupadas;
}

function lerProgramacao(planilha) {
  var programacao = {};
  var aba = planilha.getSheetByName('Programacao');
  if (!aba) return programacao;
  var valores = aba.getRange(2, 1, Math.max(aba.getLastRow() - 1, 0), 3).getValues();
  for (var r = 0; r < valores.length; r++) {
    var linha = valores[r];
    if (!linha[0] || !linha[1]) continue;
    var iso = paraISO(linha[0]);
    if (!iso) continue;
    programacao[iso] = { titulo: String(linha[1]), descricao: String(linha[2] || '') };
  }
  return programacao;
}

function doGet(e) {
  var planilha = SpreadsheetApp.getActiveSpreadsheet();
  var acao = (e && e.parameter && e.parameter.action) || 'disponibilidade';
  if (acao === 'disponibilidade') {
    // Cache de 60s: o calendário carrega rápido e a conferência de
    // vagas ao gravar continua sendo feita direto na planilha.
    var cache = CacheService.getScriptCache();
    var emCache = cache.get('disponibilidade');
    if (emCache) return jsonOut(JSON.parse(emCache));
    var resposta = {
      ok: true,
      ocupadas: lerDisponibilidade(planilha),
      programacao: lerProgramacao(planilha)
    };
    try { cache.put('disponibilidade', JSON.stringify(resposta), 60); } catch (e) {}
    return jsonOut(resposta);
  }
  return jsonOut({ ok: false, error: 'Ação desconhecida.' });
}

// ------------------------------------------------------------------
// Validação de CPF (algoritmo padrão brasileiro, dígitos verificadores)
// ------------------------------------------------------------------

function validarCPF(cpf) {
  var n = String(cpf || '').replace(/\D/g, '');
  if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) return false;
  var soma = 0;
  for (var i = 0; i < 9; i++) soma += parseInt(n.charAt(i), 10) * (10 - i);
  var resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== parseInt(n.charAt(9), 10)) return false;
  soma = 0;
  for (var j = 0; j < 10; j++) soma += parseInt(n.charAt(j), 10) * (11 - j);
  resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  return resto === parseInt(n.charAt(10), 10);
}

// ------------------------------------------------------------------
// Escrita: receber uma reserva (doPost)
// ------------------------------------------------------------------

function doPost(e) {
  try {
    var corpo = JSON.parse(e.postData.contents);
    return salvarReserva(corpo);
  } catch (err) {
    return jsonOut({ ok: false, error: 'Não consegui ler os dados da reserva. Tente novamente.' });
  }
}

function salvarReserva(d) {
  // ---- Validação (antes do lock; o limite de mesas é conferido dentro) ----
  var isoData = paraISO(d.data || '');
  if (!isoData) return jsonOut({ ok: false, error: 'Data da reserva inválida.' });

  var hoje = new Date();
  var hojeISO = hoje.getFullYear() + '-' + pad2(hoje.getMonth() + 1) + '-' + pad2(hoje.getDate());
  if (isoData < hojeISO) {
    return jsonOut({ ok: false, error: 'A data precisa ser hoje ou uma data futura.' });
  }

  var dow = diaDaSemanaISO(isoData);
  if (!diaAbertoISO(isoData)) {
    return jsonOut({ ok: false, error: 'O bar estará fechado nesta data. Escolha um dia disponível no calendário.' });
  }

  var horario = String(d.horario || '');
  if (!/^\d{2}:\d{2}$/.test(horario) || horario > HORARIOS[dow].limite) {
    return jsonOut({ ok: false, error: 'Escolha um horário até o limite para segurar a mesa: ' + HORARIOS[dow].limite + '.' });
  }

  var nome = String(d.nome || '').trim();
  if (nome.length < 3) {
    return jsonOut({ ok: false, error: 'Informe o nome completo.' });
  }
  if (!validarCPF(d.cpf || '')) {
    return jsonOut({ ok: false, error: 'CPF inválido. Confira os números digitados.' });
  }
  var telefoneDigitos = String(d.telefone || '').replace(/\D/g, '');
  if (telefoneDigitos.length < 10) {
    return jsonOut({ ok: false, error: 'Informe o telefone com DDD (ex.: (31) 99999-9999).' });
  }
  var area = d.area === 'perto' ? 'perto' : (d.area === 'longe' ? 'longe' : null);
  if (!area) {
    return jsonOut({ ok: false, error: 'Escolha a área: perto do palco ou longe do palco.' });
  }
  var pessoas = parseInt(d.pessoas, 10);
  if (isNaN(pessoas) || pessoas < 1 || pessoas > 40) {
    return jsonOut({ ok: false, error: 'A quantidade de pessoas deve ser de 1 a 40.' });
  }
  if (d.maiores !== true) {
    return jsonOut({ ok: false, error: 'Não fazemos reservas com menores de 18 anos. Confirme que todos os convidados são maiores de 18 anos.' });
  }
  var aniversario = d.aniversario === true;

  var mesas = pessoas <= 25 ? 1 : 2;

  // ---- Lock: só uma reserva por vez confere o limite e grava ----
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ ok: false, error: 'O sistema está ocupado. Tente novamente em alguns segundos.' });
  }
  try {
    var planilha = SpreadsheetApp.getActiveSpreadsheet();
    var ocupadas = lerDisponibilidade(planilha, nomeAbaMes(isoData));
    var vagas = vagasRestantes(ocupadas, isoData, area);
    if (mesas > vagas) {
      var outra = area === 'perto' ? 'longe' : 'perto';
      var vagasOutra = vagasRestantes(ocupadas, isoData, outra);
      var nomeArea = area === 'perto' ? 'perto do palco' : 'longe do palco';
      var nomeOutra = outra === 'perto' ? 'perto do palco' : 'longe do palco';
      var msg = 'Não há mesas ' + nomeArea + ' suficientes para ' + pessoas +
        ' pessoas nessa data (seriam ' + mesas + ' mesa(s), restam ' +
        Math.max(vagas, 0) + ').';
      if (vagasOutra >= mesas) {
        msg += ' A área ' + nomeOutra + ' ainda tem ' + vagasOutra +
          ' mesa(s) livre(s) — tente trocar a área.';
      } else {
        msg += ' Tente outra data no calendário.';
      }
      return jsonOut({ ok: false, error: msg });
    }

    // ---- Grava na aba do mês (cria a aba se o mês ainda não existir) ----
    var abaNome = nomeAbaMes(isoData);
    var aba = planilha.getSheetByName(abaNome);
    if (!aba) {
      aba = planilha.insertSheet(abaNome, 0);
      aba.getRange(1, 1, 1, 11).setValues([[
        'DATA', 'DIA DA SEMANA', 'PERTO OU LONGE DA BANDA',
        'NÚMERO DE PESSOAS', 'NOME', 'ANIVERSÁRIO',
        'Telefone', 'CPF', 'Origem', 'Status', 'Código'
      ]]);
    }

    var codigo = Utilities.getUuid().replace(/-/g, '').substring(0, 8).toUpperCase();
    aba.appendRow([
      isoParaBR(isoData),
      DIAS_PT[dow],
      area === 'perto' ? 'Perto do palco' : 'Longe do palco',
      pessoas,
      nome,
      aniversario ? 'Sim' : 'Não',
      String(d.telefone || ''),
      String(d.cpf || ''),
      'Site',
      'Pendente',
      codigo
    ]);

    try { CacheService.getScriptCache().remove('disponibilidade'); } catch (e) {}
    return jsonOut({ ok: true, codigo: codigo });
  } finally {
    lock.releaseLock();
  }
}
