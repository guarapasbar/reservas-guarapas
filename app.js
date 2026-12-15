/* Guarapas Bar e Espetaria — lógica do site de reservas
   Sem build: HTML + CSS + este arquivo + config.js.
   - Calendário com disponibilidade por área (5 perto / 3 longe).
   - Formulário com validação e trava de mesas.
   - O banco de dados é SOMENTE a planilha do Google, através do
     aplicativo da Web do Google Apps Script (apps-script/Code.gs),
     cuja URL vai em config.js (APPS_SCRIPT_URL). Se a URL não estiver
     configurada, o site gera um resumo para enviar pelo Instagram,
     sem fingir que salvou. Não há Supabase neste projeto. */

'use strict';

/* ---------- Dados fixos da casa ---------- */

const LIMITES = { perto: 5, longe: 3 };

// Horários de funcionamento (dia da semana JS: 0=dom, 1=seg, ..., 6=sáb)
const HORARIOS = {
  0: { abre: '14:00', fecha: '00:15', limite: '18:00', label: 'Domingo' },
  3: { abre: '17:30', fecha: '00:30', limite: '19:30', label: 'Quarta-feira' },
  4: { abre: '17:30', fecha: '00:30', limite: '19:30', label: 'Quinta-feira' },
  5: { abre: '17:30', fecha: '02:00', limite: '19:30', label: 'Sexta-feira' },
  6: { abre: '15:30', fecha: '01:45', limite: '19:30', label: 'Sábado' },
};

// Calendário enviado pelo Guarapas: exceções válidas somente nestas datas.
// Os dias 07 e 08/12 já passaram; não são oferecidos para novas reservas.
const FUNCIONAMENTO_ESPECIAL = {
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
  '2026-12-25': true,
  '2026-12-26': true,
  '2026-12-27': true,
  '2026-12-28': false,
  '2026-12-29': false,
  '2026-12-30': false,
  '2026-12-31': false,
  '2027-01-01': false,
  '2027-01-02': true,
};

// Mesas já ocupadas em 11/12/2026, conforme a planilha de controle
// do bar (foto de 2026-12-11). Usado só quando o aplicativo da Web da
// planilha NÃO está configurado em config.js. Quando está configurado,
// a disponibilidade vem da planilha, que é a fonte atualizada.
const SNAPSHOT_OCUPADAS = {
  '2026-12-11': { perto: 4, longe: 3 },
  '2026-12-12': { perto: 5, longe: 1 },
  '2026-12-13': { perto: 0, longe: 1 },
  '2026-12-18': { perto: 1, longe: 0 },
  '2026-12-19': { perto: 2, longe: 0 },
};

// Programação de dezembro/2026, conforme a planilha "2026 Bandas Guarapas".
// Usada só quando o Apps Script NÃO está configurado; com ele configurado,
// a programação vem da aba Programacao da planilha de reservas.
const PROGRAMACAO_SNAPSHOT = {
  '2026-12-04': { titulo: 'Ditres', descricao: 'Música ao vivo' },
  '2026-12-05': { titulo: 'Brasilitudes', descricao: 'Música ao vivo' },
  '2026-12-07': { titulo: 'Max', descricao: 'Música ao vivo' },
  '2026-12-08': { titulo: 'Leo Costa', descricao: 'Música ao vivo' },
  '2026-12-11': { titulo: 'Isabella Ferreira', descricao: 'Música ao vivo' },
  '2026-12-12': { titulo: 'Tulio Macedo', descricao: 'Música ao vivo' },
  '2026-12-13': { titulo: 'Mania D+', descricao: 'Música ao vivo' },
  '2026-12-18': { titulo: 'Luiz Zanon', descricao: 'Música ao vivo' },
  '2026-12-19': { titulo: 'Kaike', descricao: 'Música ao vivo' },
  '2026-12-26': { titulo: 'Paulinho Fontes', descricao: 'Música ao vivo' },
  '2026-12-27': { titulo: 'Leo Costa', descricao: 'Música ao vivo' },
};

/* ---------- Estado ---------- */

let planilhaOk = false;
let ocupadas = {};      // 'AAAA-MM-DD' -> { perto: n, longe: n }
let programacao = {};   // 'AAAA-MM-DD' -> { titulo, descricao }
let versaoDados = 0;    // incrementado a cada troca dos dados de disponibilidade/programação; usado para invalidar o cache da grade e dos chips
let calendarioMes = null; // Date do 1º dia do mês exibido
let dataSelecionada = null;
let enviando = false;

/* ---------- Utilidades ---------- */

const $ = (id) => document.getElementById(id);

function iso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function hojeISO() {
  return iso(new Date());
}

function diaAberto(d) {
  const data = iso(d);
  if (Object.hasOwn(FUNCIONAMENTO_ESPECIAL, data)) return FUNCIONAMENTO_ESPECIAL[data];
  return !!HORARIOS[d.getDay()];
}

function mesasNecessarias(pessoas) {
  return pessoas <= 25 ? 1 : 2;
}

function vagas(isoData, area) {
  const usadas = (ocupadas[isoData] || { perto: 0, longe: 0 })[area] || 0;
  return LIMITES[area] - usadas;
}

function fmtDataBR(isoData) {
  const d = parseISO(isoData);
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

function horaCheckBeneficio(isoData) {
  // Conferência ~1h após o limite de segurar a mesa.
  const dow = parseISO(isoData).getDay();
  return dow === 0 ? '19:00' : '20:30';
}

/* ---------- Planilha (Google Apps Script) ---------- */

// Lê a disponibilidade e a programação da planilha, através do
// aplicativo da Web. Se a URL não estiver configurada ou a leitura
// falhar, usa o snapshot local e o site fica no modo Instagram.
async function initPlanilha() {
  const url = (typeof APPS_SCRIPT_URL !== 'undefined' ? APPS_SCRIPT_URL : '').trim();
  if (!url) {
    planilhaOk = false;
    ocupadas = JSON.parse(JSON.stringify(SNAPSHOT_OCUPADAS));
    programacao = JSON.parse(JSON.stringify(PROGRAMACAO_SNAPSHOT));
    return;
  }
  try {
    await carregarDisponibilidade();
    planilhaOk = true;
  } catch (e) {
    console.error('Planilha indisponível, usando dados locais.', e);
    planilhaOk = false;
    ocupadas = JSON.parse(JSON.stringify(SNAPSHOT_OCUPADAS));
    programacao = JSON.parse(JSON.stringify(PROGRAMACAO_SNAPSHOT));
  }
}

async function carregarDisponibilidade() {
  const url = (typeof APPS_SCRIPT_URL !== 'undefined' ? APPS_SCRIPT_URL : '').trim();
  const resp = await fetch(`${url}?action=disponibilidade`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const dados = await resp.json();
  if (!dados || dados.ok === false) throw new Error((dados && dados.error) || 'Resposta inválida da planilha.');
  versaoDados++;
  ocupadas = {};
  Object.keys(dados.ocupadas || {}).forEach((isoData) => {
    ocupadas[isoData] = {
      perto: dados.ocupadas[isoData].perto || 0,
      longe: dados.ocupadas[isoData].longe || 0,
    };
  });
  programacao = {};
  Object.keys(dados.programacao || {}).forEach((isoData) => {
    programacao[isoData] = {
      titulo: dados.programacao[isoData].titulo,
      descricao: dados.programacao[isoData].descricao || '',
    };
  });
}

/* ---------- Calendário ---------- */

const MESES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/* A grade mensal é reconstruída só quando o mês ou os dados mudam.
   Trocar só a data selecionada apenas marca/desmarca as células —
   antes, cada toque recriava ~35 botões e os 30 chips, e era isso que
   deixava a abertura do calendário mensal lenta no celular. */
let gradeMesChave = '';

function renderCalendario() {
  const ano = calendarioMes.getFullYear();
  const mes = calendarioMes.getMonth();
  $('calTitulo').textContent = `${MESES_PT[mes][0].toUpperCase()}${MESES_PT[mes].slice(1)} de ${ano}`;

  const grade = $('calGrade');
  const chave = `${ano}-${mes}-v${versaoDados}`;
  if (chave === gradeMesChave) {
    grade.querySelectorAll('.cal-dia[data-data]').forEach((el) =>
      el.classList.toggle('selecionado', el.dataset.data === dataSelecionada));
  } else {
  grade.querySelectorAll('.cal-dia').forEach((el) => el.remove());

  const primeiro = new Date(ano, mes, 1);
  const diasNoMes = new Date(ano, mes + 1, 0).getDate();
  const inicio = primeiro.getDay(); // 0 = domingo
  const hoje = hojeISO();

  for (let i = 0; i < inicio; i++) {
    const vazio = document.createElement('div');
    vazio.className = 'cal-dia vazio';
    grade.appendChild(vazio);
  }

  for (let dia = 1; dia <= diasNoMes; dia++) {
    const d = new Date(ano, mes, dia);
    const key = iso(d);
    const aberto = diaAberto(d);
    const passado = key < hoje;
    const prog = programacao[key];

    // Dias passados não aparecem: viram células vazias, sem texto.
    if (passado) {
      const vazio = document.createElement('div');
      vazio.className = 'cal-dia vazio';
      vazio.setAttribute('aria-hidden', 'true');
      grade.appendChild(vazio);
      continue;
    }

    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'cal-dia';
    el.dataset.data = key;

    let status, vagasHtml;
    if (!aberto) {
      el.classList.add('fechado');
      status = 'Fechado';
      vagasHtml = `<span class="cal-vagas">${Object.hasOwn(FUNCIONAMENTO_ESPECIAL, key) ? 'Recesso' : 'seg/ter'}</span>`;
    } else if (passado) {
      el.classList.add('passado');
      status = 'Dia passado';
      vagasHtml = '<span class="cal-vagas">—</span>';
    } else {
      const vp = vagas(key, 'perto');
      const vl = vagas(key, 'longe');
      if (vp <= 0 && vl <= 0) {
        el.classList.add('esgotado');
        status = 'Lotado';
      } else {
        el.classList.add('disponivel');
        status = 'Livre';
      }
      // Duas linhas curtas ("P 1/5" / "L 0/3"): cabem na célula estreita
      // sem cortar — as frases longas "Disponível" e "Perto 1/5 · Longe 0/3"
      // não cabiam e eram cortadas por reticências.
      vagasHtml = `<span class="cal-vagas">P ${Math.max(vp, 0)}/5</span><span class="cal-vagas">L ${Math.max(vl, 0)}/3</span>`;
    }
    if (key === hoje) el.classList.add('hoje');
    if (key === dataSelecionada) el.classList.add('selecionado');
    if (passado || !aberto) el.disabled = true;

    el.innerHTML =
      `<span class="cal-num">${dia}</span>` +
      `<span class="cal-status">${status}</span>` +
      vagasHtml;

    el.addEventListener('click', () => selecionarData(key));
    grade.appendChild(el);
  }
    gradeMesChave = chave;
  }

  atualizarPainelDia();
  renderDiasLista();
  atualizarVagasArea();
  atualizarResumoSelecao();
}

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/* Seletor de dias para celular: carrossel horizontal com os próximos
   30 dias abertos. Cada chip mostra só semana, data e vagas — sem
   repetir a programação em cada célula. */
let diasListaChave = '';

function renderDiasLista() {
  const lista = $('diasLista');
  if (!lista) return;
  // Mesma ideia da grade: sem troca de dados, só marca a seleção.
  const chave = `v${versaoDados}`;
  if (chave === diasListaChave && lista.children.length) {
    lista.querySelectorAll('.dia-chip').forEach((el) => {
      const sel = el.dataset.data === dataSelecionada;
      el.classList.toggle('selecionado', sel);
      el.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
    return;
  }
  diasListaChave = chave;
  lista.innerHTML = '';
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  for (let off = 0; off < 30; off++) {
    const d = new Date(hoje);
    d.setDate(d.getDate() + off);
    if (!diaAberto(d)) continue;
    const key = iso(d);
    const vp = Math.max(vagas(key, 'perto'), 0);
    const vl = Math.max(vagas(key, 'longe'), 0);
    const total = vp + vl;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'dia-chip';
    el.dataset.data = key;
    el.setAttribute('role', 'option');
    el.setAttribute('aria-selected', key === dataSelecionada ? 'true' : 'false');
    let cls, rotulo;
    if (total <= 0) {
      cls = 'esgotado';
      rotulo = 'Esgotado';
      el.disabled = true;
    } else if (total <= 2) {
      cls = 'poucas';
      rotulo = `${vp} perto · ${vl} longe`;
    } else {
      cls = 'disponivel';
      rotulo = `${vp} perto · ${vl} longe`;
    }
    el.classList.add(cls);
    if (key === dataSelecionada) el.classList.add('selecionado');
    const ehHoje = key === hojeISO();
    if (ehHoje) el.classList.add('hoje');
    el.innerHTML =
      `<span class="dia-chip-semana">${DIAS_CURTOS[d.getDay()]}${ehHoje ? ' • hoje' : ''}</span>` +
      `<span class="dia-chip-num">${d.getDate()}/${String(d.getMonth() + 1).padStart(2, '0')}</span>` +
      `<span class="dia-chip-vagas">${rotulo}</span>`;
    el.addEventListener('click', () => selecionarData(key));
    lista.appendChild(el);
  }
}

/* Mesas livres por área na data selecionada (números reais da planilha).
   Áreas esgotadas ficam desabilitadas. */
function atualizarVagasArea() {
  const vpEl = $('vagasPerto');
  const vlEl = $('vagasLonge');
  if (!vpEl || !vlEl) return;
  const rPerto = document.querySelector('input[name="area"][value="perto"]');
  const rLonge = document.querySelector('input[name="area"][value="longe"]');
  if (!dataSelecionada) {
    vpEl.textContent = 'Escolha a data para ver as mesas livres';
    vlEl.textContent = 'Escolha a data para ver as mesas livres';
    if (rPerto) rPerto.disabled = false;
    if (rLonge) rLonge.disabled = false;
    return;
  }
  const vp = vagas(dataSelecionada, 'perto');
  const vl = vagas(dataSelecionada, 'longe');
  vpEl.textContent = vp > 0 ? `${vp} de 5 mesas livres` : 'Esgotado neste dia';
  vlEl.textContent = vl > 0 ? `${vl} de 3 mesas livres` : 'Esgotado neste dia';
  if (rPerto) {
    rPerto.disabled = vp <= 0;
    if (rPerto.disabled) rPerto.checked = false;
  }
  if (rLonge) {
    rLonge.disabled = vl <= 0;
    if (rLonge.disabled) rLonge.checked = false;
  }
}

/* Resumo compacto da reserva + indicador de passos + botão de envio. */
function atualizarResumoSelecao() {
  const dataEl = $('dataEscolhida');
  if (dataEl) {
    dataEl.textContent = dataSelecionada
      ? `Data escolhida: ${fmtDataBR(dataSelecionada)} · mesa reservada até ${HORARIOS[parseISO(dataSelecionada).getDay()].limite}.`
      : 'Escolha a data no calendário acima.';
  }
  const area = document.querySelector('input[name="area"]:checked')?.value;
  const pessoas = parseInt($('campoPessoas').value, 10) || 0;
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('resData', dataSelecionada ? fmtDataBR(dataSelecionada) : '—');
  set('resHorario', $('campoHorario').value || '—');
  set('resArea', area ? (area === 'perto' ? 'Perto do palco' : 'Longe do palco') : '—');
  set('resPessoas', pessoas > 0 ? `${pessoas} pessoa${pessoas > 1 ? 's' : ''}` : '—');
  set('resMesas', pessoas > 0 ? `${mesasNecessarias(pessoas)} conjunto${mesasNecessarias(pessoas) > 1 ? 's' : ''} de mesas` : '—');
  set('resNome', $('campoNome').value.trim() || '—');
  set('resAniv', $('campoAniversario').checked ? 'Sim' : 'Não');
  atualizarPassos();
}

function formCompleto() {
  if (!dataSelecionada) return false;
  if (!$('campoHorario').value) return false;
  if ($('campoNome').value.trim().length < 3) return false;
  if (!validarCPF($('campoCpf').value)) return false;
  if ($('campoTelefone').value.replace(/\D/g, '').length < 10) return false;
  if (!document.querySelector('input[name="area"]:checked')) return false;
  const pessoas = parseInt($('campoPessoas').value, 10);
  if (!pessoas || pessoas < 1 || pessoas > 40) return false;
  if (!$('campoMaiores').checked) return false;
  if (!$('campoDeclaracao').checked) return false;
  return true;
}

function atualizarBotao() {
  const btn = $('btnReservar');
  if (!btn || enviando) return;
  btn.disabled = false;
  btn.textContent = formCompleto() ? 'Confirmar reserva' : 'Complete sua reserva';
}

function atualizarPassos() {
  const passos = document.querySelectorAll('.passo');
  if (!passos.length) return;
  const area = document.querySelector('input[name="area"]:checked');
  const pessoas = parseInt($('campoPessoas').value, 10) || 0;
  const dadosOk =
    $('campoNome').value.trim().length >= 3 &&
    $('campoCpf').value.replace(/\D/g, '').length === 11 &&
    $('campoTelefone').value.replace(/\D/g, '').length >= 10;
  const estados = [!!dataSelecionada, !!(area && pessoas > 0), dadosOk];
  passos.forEach((p, i) => {
    p.classList.toggle('feito', estados[i]);
    p.classList.toggle('ativo', !estados[i] && (i === 0 || estados[i - 1]));
  });
  atualizarBotao();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/* Painel de programação do dia selecionado (card compacto). */
function atualizarPainelDia() {
  const painel = $('diaInfo');
  if (!dataSelecionada) {
    painel.innerHTML = '<p class="muted">Toque em um dia do calendário para ver a programação e as vagas.</p>';
    return;
  }
  const d = parseISO(dataSelecionada);
  const h = HORARIOS[d.getDay()];
  const prog = programacao[dataSelecionada];
  const vp = vagas(dataSelecionada, 'perto');
  const vl = vagas(dataSelecionada, 'longe');
  const progHtml = prog
    ? `<div class="prog-card">` +
      `<span class="prog-icone"><svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></span>` +
      `<div class="prog-texto"><strong>${escapeHtml(prog.titulo)}</strong><small>${escapeHtml(prog.descricao || 'Música ao vivo')}</small></div>` +
      `<button type="button" class="btn btn-fantasma" id="btnVerProg">Ver programação</button>` +
      `</div>`
    : `<p class="muted" style="margin:0">Programação ainda não divulgada para este dia.</p>`;
  painel.innerHTML =
    `<p class="prog-data">${fmtDataBR(dataSelecionada)} · ${h.abre} às ${h.fecha} · mesa reservada até ${h.limite}</p>` +
    progHtml +
    `<p class="prog-vagas"><span class="chip ${vp > 0 ? 'ok' : 'off'}">Perto do palco: ${Math.max(vp, 0)} de 5 livres</span> ` +
    `<span class="chip ${vl > 0 ? 'ok' : 'off'}">Longe do palco: ${Math.max(vl, 0)} de 3 livres</span></p>`;
  const btnProg = $('btnVerProg');
  if (btnProg) btnProg.addEventListener('click', abrirModalProg);
}

function selecionarData(key) {
  if (key < hojeISO() || !diaAberto(parseISO(key))) return;
  dataSelecionada = key;
  // Se a escolha veio do calendário mensal (modal), fecha a janela
  // para o cliente seguir o preenchimento sem precisar fechar na mão.
  if (!$('modalMes').hidden) fecharModal('modalMes');
  atualizarHorarios();
  atualizarBeneficio();
  renderCalendario();
  atualizarResumoSelecao();
  if (window.innerWidth <= 640) {
    $('diaInfo').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

/* ---------- Modais ---------- */

function abrirModal(id) {
  $(id).hidden = false;
  document.body.classList.add('travado');
}

function fecharModal(id) {
  $(id).hidden = true;
  if (id === 'modalMes') devolverGrade();
  if ($('idadeOverlay').hidden) document.body.classList.remove('travado');
}

let gradeCasa = null;
function abrirModalMes() {
  const bloco = $('calBloco');
  if (!bloco) return;
  gradeCasa = bloco.parentElement;
  $('modalMesCorpo').appendChild(bloco);
  abrirModal('modalMes');
}
function devolverGrade() {
  const bloco = $('calBloco');
  if (gradeCasa && bloco && bloco.parentElement !== gradeCasa) gradeCasa.appendChild(bloco);
}

function abrirModalProg() {
  if (!dataSelecionada) return;
  const prog = programacao[dataSelecionada];
  if (!prog) return;
  $('modalProgData').textContent = fmtDataBR(dataSelecionada);
  $('modalProgTexto').textContent = prog.titulo;
  $('modalProgDesc').textContent = prog.descricao || 'Música ao vivo';
  abrirModal('modalProg');
}

/* ---------- Formulário ---------- */

/* Horários como botões (chips) em vez de select nativo: o select só
   tinha a opção "Escolha o horário" enquanto nenhuma data estava
   escolhida, e no celular ele abria vazio — parecia quebrado.
   Sem data, mostra o aviso; com data, mostra os horários de 30 em
   30 min, da abertura até o limite de segurar a mesa. */
function atualizarHorarios() {
  const campo = $('campoHorario');
  const slots = $('horarioSlots');
  if (!slots) return;
  slots.innerHTML = '';
  const dataVal = dataSelecionada;
  if (!dataVal) {
    campo.value = '';
    const aviso = document.createElement('p');
    aviso.className = 'horario-vazio';
    aviso.textContent = 'Escolha a data primeiro para ver os horários.';
    slots.appendChild(aviso);
    return;
  }
  const d = parseISO(dataVal);
  const h = HORARIOS[d.getDay()];
  if (!h) return;
  const [ah, am] = h.abre.split(':').map(Number);
  const [lh, lm] = h.limite.split(':').map(Number);
  let t = ah * 60 + am;
  const fim = lh * 60 + lm;
  const anterior = campo.value;
  let manteve = false;
  while (t <= fim) {
    const hh = String(Math.floor(t / 60)).padStart(2, '0');
    const mm = String(t % 60).padStart(2, '0');
    const valor = `${hh}:${mm}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'horario-chip';
    btn.textContent = valor;
    btn.setAttribute('aria-pressed', valor === anterior ? 'true' : 'false');
    if (valor === anterior) { btn.classList.add('selecionado'); manteve = true; }
    btn.addEventListener('click', () => {
      campo.value = valor;
      slots.querySelectorAll('.horario-chip').forEach((b) => {
        b.classList.remove('selecionado');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('selecionado');
      btn.setAttribute('aria-pressed', 'true');
      atualizarResumoSelecao();
      atualizarBotao();
    });
    slots.appendChild(btn);
    t += 30;
  }
  if (!manteve) campo.value = '';
}

function atualizarBeneficio() {
  const box = $('beneficioBox');
  const pessoas = parseInt($('campoPessoas').value, 10) || 0;
  const ehAniv = $('campoAniversario').checked;
  const dataVal = dataSelecionada;
  const anivInfo = $('anivInfo');
  if (anivInfo) anivInfo.hidden = !ehAniv;
  if (ehAniv && pessoas >= 15 && dataVal) {
    box.hidden = false;
    box.innerHTML =
      `<strong>Você ganha R$ 100 em consumação!</strong> O desconto é aplicado no fechamento da conta. ` +
      `A conferência do número de convidados acontece por volta das ${horaCheckBeneficio(dataVal)} ` +
      `(cerca de 1 hora após o horário limite da reserva), e é preciso haver ao menos 15 convidados presentes nesse momento para confirmar o benefício.`;
  } else {
    box.hidden = true;
    box.innerHTML = '';
  }
}

function validarCPF(cpf) {
  const n = cpf.replace(/\D/g, '');
  if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += parseInt(n[i], 10) * (10 - i);
  let resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== parseInt(n[9], 10)) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += parseInt(n[i], 10) * (11 - i);
  resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  return resto === parseInt(n[10], 10);
}

function mascaraCPF(v) {
  const n = v.replace(/\D/g, '').slice(0, 11);
  return n.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

function mascaraTelefone(v) {
  const n = v.replace(/\D/g, '').slice(0, 11);
  if (n.length <= 10) return n.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  return n.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}

function mostrarErro(msg) {
  const el = $('formErro');
  el.hidden = !msg;
  el.textContent = msg || '';
}

/* ---------- Stepper de pessoas + validação em tempo real ---------- */

function atualizarMesasInfo() {
  const el = $('campoPessoas');
  const n = parseInt(el.value, 10) || 0;
  const span = $('mesasInfo')?.querySelector('span');
  if (span) {
    const mesas = mesasNecessarias(n);
    span.textContent = n > 0
      ? `Sua reserva utilizará ${mesas} conjunto${mesas > 1 ? 's' : ''} de mesas.`
      : 'Informe a quantidade de pessoas.';
  }
  if ($('btnMenos')) $('btnMenos').disabled = n <= 1;
  if ($('btnMais')) $('btnMais').disabled = n >= 40;
}

function ajustarPessoas(delta) {
  const el = $('campoPessoas');
  let n = parseInt(el.value, 10);
  if (isNaN(n)) n = 10;
  n = Math.min(40, Math.max(1, n + delta));
  el.value = String(n);
  atualizarMesasInfo();
  atualizarBeneficio();
  atualizarResumoSelecao();
}

function validarCampo(id, erroId, valido, msg) {
  const el = $(id);
  const err = $(erroId);
  if (!el || !err) return;
  if (el.value.trim() === '') {
    err.textContent = '';
    el.classList.remove('invalido');
    return;
  }
  if (valido) {
    err.textContent = '';
    el.classList.remove('invalido');
  } else {
    err.textContent = msg;
    el.classList.add('invalido');
  }
}

function validarNome() {
  validarCampo('campoNome', 'erroNome', $('campoNome').value.trim().length >= 3, 'Informe o nome completo.');
}
function validarCpfCampo() {
  const digitos = $('campoCpf').value.replace(/\D/g, '');
  validarCampo('campoCpf', 'erroCpf', digitos.length !== 11 || validarCPF($('campoCpf').value), 'CPF inválido. Confira os números digitados.');
}
function validarTelefoneCampo() {
  const digitos = $('campoTelefone').value.replace(/\D/g, '');
  validarCampo('campoTelefone', 'erroTelefone', digitos.length === 0 || digitos.length >= 10, 'Informe o telefone com DDD (ex.: (31) 99999-9999).');
}

function mostrarResultado(html) {
  const el = $('resultado');
  el.hidden = false;
  el.innerHTML = html;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function enviarReserva(e) {
  e.preventDefault();
  mostrarErro('');

  const dataVal = dataSelecionada;
  const horario = $('campoHorario').value;
  const nome = $('campoNome').value.trim();
  const cpf = $('campoCpf').value.trim();
  const telefone = $('campoTelefone').value.trim();
  const area = document.querySelector('input[name="area"]:checked')?.value;
  const pessoas = parseInt($('campoPessoas').value, 10);
  const aniversario = $('campoAniversario').checked;

  if (!dataVal) return mostrarErro('Escolha a data da reserva no calendário.');
  const d = parseISO(dataVal);
  if (dataVal < hojeISO()) return mostrarErro('A data precisa ser hoje ou uma data futura.');
  if (!diaAberto(d)) return mostrarErro('O bar estará fechado nesta data. Escolha um dia disponível no calendário.');
  if (!horario) return mostrarErro('Escolha o horário da reserva.');
  if (nome.length < 3) return mostrarErro('Informe o nome completo.');
  if (!validarCPF(cpf)) return mostrarErro('CPF inválido. Confira os números digitados.');
  if (telefone.replace(/\D/g, '').length < 10) return mostrarErro('Informe o telefone com DDD (ex.: (31) 99999-9999).');
  if (!area) return mostrarErro('Escolha a área: perto do palco ou longe do palco.');
  if (!pessoas || pessoas < 1 || pessoas > 40) return mostrarErro('A quantidade de pessoas deve ser de 1 a 40.');
  if (!$('campoMaiores').checked) return mostrarErro('Não fazemos reservas com menores de 18 anos. Confirme que todos os convidados são maiores de 18 anos.');
  if (!$('campoDeclaracao').checked) return mostrarErro('Confirme que você leu e concorda com as regras da casa.');

  const mesas = mesasNecessarias(pessoas);
  const vagasArea = vagas(dataVal, area);
  if (mesas > vagasArea) {
    const outra = area === 'perto' ? 'longe' : 'perto';
    const vagasOutra = vagas(dataVal, outra);
    const nomeArea = area === 'perto' ? 'perto do palco' : 'longe do palco';
    const nomeOutra = outra === 'perto' ? 'perto do palco' : 'longe do palco';
    let sugestao = `Não há mesas ${nomeArea} suficientes para ${pessoas} pessoas nessa data (seriam ${mesas} mesa(s), restam ${Math.max(vagasArea, 0)}).`;
    if (vagasOutra >= mesas) sugestao += ` A área ${nomeOutra} ainda tem ${vagasOutra} mesa(s) livre(s) — tente trocar a área.`;
    else sugestao += ' Tente outra data no calendário.';
    return mostrarErro(sugestao);
  }

  const btn = $('btnReservar');
  btn.disabled = true;
  enviando = true;
  btn.textContent = 'Confirmando reserva...';

  const resumoLinhas = [
    `Reserva — Guarapas Bar e Espetaria`,
    `Data: ${fmtDataBR(dataVal)}`,
    `Horário: ${horario} (mesa reservada até ${HORARIOS[d.getDay()].limite})`,
    `Nome: ${nome}`,
    `CPF: ${cpf}`,
    `Telefone: ${telefone}`,
    `Área: ${area === 'perto' ? 'Perto do palco' : 'Longe do palco'}`,
    `Pessoas: ${pessoas} (${mesas} mesa${mesas > 1 ? 's' : ''})`,
    `Aniversário/comemoração: ${aniversario ? 'Sim' : 'Não'}`,
    `Todos os convidados maiores de 18 anos: Sim`,
  ];
  if (aniversario && pessoas >= 15) {
    resumoLinhas.push(`Benefício: R$ 100 em consumação, a confirmar com ao menos 15 presentes por volta das ${horaCheckBeneficio(dataVal)}.`);
  }
  const resumo = resumoLinhas.join('\n');
  // No resumo exibido na tela o CPF aparece mascarado.
  const resumoExibir = resumoLinhas.map((l) =>
    l.startsWith('CPF:') ? `CPF: ${cpfMascarado(cpf)}` : l).join('\n');

  try {
    if (planilhaOk) {
      const url = (typeof APPS_SCRIPT_URL !== 'undefined' ? APPS_SCRIPT_URL : '').trim();
      // Content-Type text/plain evita o preflight de CORS no Apps Script.
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          data: dataVal,
          horario,
          nome,
          cpf,
          telefone,
          area,
          pessoas,
          aniversario,
          maiores: true,
        }),
      });
      const resultado = await resp.json();
      if (!resultado || resultado.ok !== true) {
        throw new Error((resultado && resultado.error) || 'Não foi possível registrar a reserva.');
      }
      const codigo = String(resultado.codigo).toUpperCase();
      // Mostra o sucesso na hora; a disponibilidade atualiza em segundo
      // plano (antes o cliente esperava essa segunda leitura também).
      carregarDisponibilidade().then(renderCalendario).catch(() => {});
      mostrarSucesso({
        codigo, data: dataVal, horario, nome, telefone, area, pessoas, mesas, aniversario, resumoExibir,
      });
    } else {
      // Sem a planilha ligada: não fingir que salvou. Gera o resumo para o
      // cliente enviar pelo Instagram, onde o bar confirma.
      mostrarResultado(
        `<h3>Pedido pronto para enviar</h3>` +
        `<p>O site ainda não está ligado à planilha de reservas, então este pedido <strong>não foi salvo automaticamente</strong>. Envie o resumo abaixo pelo Instagram e o bar confirma sua reserva por lá.</p>` +
        `<pre id="resumoTexto">${escapeHtml(resumo)}</pre>` +
        `<div class="resultado-botoes">` +
        `<button type="button" class="btn btn-secundario" id="btnCopiar">Copiar resumo</button>` +
        `<a class="btn btn-primario" href="https://instagram.com/guarapas.bar" target="_blank" rel="noopener">Enviar pedido pelo Instagram</a>` +
        `</div>`
      );
      $('btnCopiar').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(resumo);
          $('btnCopiar').textContent = 'Resumo copiado!';
        } catch (err) {
          const ta = document.createElement('textarea');
          ta.value = resumo;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          $('btnCopiar').textContent = 'Resumo copiado!';
        }
      });
    }
  } catch (err) {
    mostrarErro(err?.message || 'Não foi possível registrar a reserva. Tente novamente ou fale com o bar pelo Instagram @guarapas.bar.');
  } finally {
    enviando = false;
    atualizarBotao();
  }
}

/* ---------- Tela de sucesso ---------- */

function cpfMascarado(cpf) {
  const n = String(cpf).replace(/\D/g, '');
  return n.length === 11 ? `***.***.***-${n.slice(9)}` : String(cpf);
}

function mostrarSucesso(dados) {
  const el = $('resultado');
  const logoSrc = document.querySelector('.banner-logo')?.src || '';
  el.hidden = false;
  // Trava o envio até o usuário voltar à página inicial (evita duplicar a reserva).
  const btnSubmit = $('btnReservar');
  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.textContent = 'Reserva confirmada';
  }
  el.innerHTML =
    `<div class="sucesso-check"><svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></div>` +
    (logoSrc ? `<img class="sucesso-mascote" src="${logoSrc}" alt="Tiao, mascote do Guarapas Bar e Espetaria">` : '') +
    `<h3>Reserva confirmada!</h3>` +
    `<p>Seu pedido foi registrado na planilha do bar e está <strong>pendente de confirmação</strong>.</p>` +
    `<span class="sucesso-codigo">Código: ${escapeHtml(dados.codigo)}</span>` +
    `<p>Sua mesa fica reservada até <strong>${HORARIOS[parseISO(dados.data).getDay()].limite}</strong>. Chegue dentro do horário para garantir seu lugar.</p>` +
    `<pre>${escapeHtml(dados.resumoExibir)}</pre>` +
    `<div class="resultado-botoes">` +
    `<button type="button" class="btn btn-secundario" id="btnIcs">Adicionar ao calendário</button>` +
    `<button type="button" class="btn btn-secundario" id="btnCompartilhar">Compartilhar</button>` +
    `<button type="button" class="btn btn-primario" id="btnVoltar">Voltar à página inicial</button>` +
    `</div>` +
    `<p class="muted">Qualquer dúvida, fale com o bar pelo Instagram @guarapas.bar.</p>`;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('btnIcs').addEventListener('click', () => baixarICS(dados));
  $('btnCompartilhar').addEventListener('click', () => compartilharReserva(dados));
  $('btnVoltar').addEventListener('click', novaReserva);
}

function baixarICS(dados) {
  const [hh, mm] = dados.horario.split(':').map(Number);
  const d = parseISO(dados.data);
  const inicio = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm);
  const fim = new Date(inicio.getTime() + 2 * 60 * 60 * 1000);
  const fmt = (x) =>
    `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}` +
    `T${String(x.getHours()).padStart(2, '0')}${String(x.getMinutes()).padStart(2, '0')}00`;
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Guarapas Bar e Espetaria//Reserva//PT-BR',
    'BEGIN:VEVENT',
    `UID:${dados.codigo}@guarapasbar`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(inicio)}`,
    `DTEND:${fmt(fim)}`,
    `SUMMARY:Reserva Guarapas — ${dados.nome}`,
    `DESCRIPTION:Código ${dados.codigo}. Mesa ${dados.area === 'perto' ? 'perto do palco' : 'longe do palco'} para ${dados.pessoas} pessoa(s). Mesa reservada até ${HORARIOS[d.getDay()].limite}.`,
    'LOCATION:Av. Guarapari\\, 646 — Santa Amélia\\, Belo Horizonte/MG',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `reserva-guarapas-${dados.codigo}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function compartilharReserva(dados) {
  const texto = `Reserva Guarapas Bar e Espetaria\nCódigo: ${dados.codigo}\n${dados.resumoExibir}`;
  const btn = $('btnCompartilhar');
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Reserva Guarapas', text: texto });
      return;
    }
    throw new Error('compartilhamento indisponível');
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    try {
      await navigator.clipboard.writeText(texto);
      if (btn) btn.textContent = 'Dados copiados!';
    } catch (err) {
      const ta = document.createElement('textarea');
      ta.value = texto;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (btn) btn.textContent = 'Dados copiados!';
    }
  }
}

function novaReserva() {
  $('formReserva').reset();
  dataSelecionada = null;
  const el = $('resultado');
  el.hidden = true;
  el.innerHTML = '';
  mostrarErro('');
  atualizarHorarios();
  atualizarBeneficio();
  atualizarMesasInfo();
  renderCalendario();
  atualizarResumoSelecao();
  atualizarBotao();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------- Portão de idade ---------- */

function initIdade() {
  const overlay = $('idadeOverlay');
  $('btnMaior').addEventListener('click', () => {
    overlay.hidden = true;
    document.body.classList.remove('travado');
  });
  $('btnMenor').addEventListener('click', () => {
    $('idadePergunta').hidden = true;
    $('idadeMenor').hidden = false;
  });
}

/* ---------- Inicialização ---------- */

document.addEventListener('DOMContentLoaded', async () => {
  document.body.classList.add('travado');
  initIdade();

  const agora = new Date();
  calendarioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
  // Começa em dezembro de 2026, como combinado.
  if (calendarioMes < new Date(2026, 11, 1)) calendarioMes = new Date(2026, 11, 1);

  $('calAnterior').addEventListener('click', () => {
    const agora = new Date();
    const mesAtual = new Date(agora.getFullYear(), agora.getMonth(), 1);
    if (calendarioMes <= mesAtual) return;
    calendarioMes = new Date(calendarioMes.getFullYear(), calendarioMes.getMonth() - 1, 1);
    renderCalendario();
  });
  $('calProximo').addEventListener('click', () => {
    calendarioMes = new Date(calendarioMes.getFullYear(), calendarioMes.getMonth() + 1, 1);
    renderCalendario();
  });

  $('btnMenos').addEventListener('click', () => ajustarPessoas(-1));
  $('btnMais').addEventListener('click', () => ajustarPessoas(1));
  $('campoPessoas').addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2);
    atualizarMesasInfo();
    atualizarBeneficio();
    atualizarResumoSelecao();
  });
  $('campoPessoas').addEventListener('blur', (e) => {
    let n = parseInt(e.target.value, 10);
    if (isNaN(n)) n = 10;
    e.target.value = String(Math.min(40, Math.max(1, n)));
    atualizarMesasInfo();
    atualizarBeneficio();
    atualizarResumoSelecao();
  });

  $('campoNome').addEventListener('input', () => { validarNome(); atualizarResumoSelecao(); });
  $('campoCpf').addEventListener('input', (e) => {
    e.target.value = mascaraCPF(e.target.value);
    validarCpfCampo();
    atualizarPassos();
  });
  $('campoTelefone').addEventListener('input', (e) => {
    e.target.value = mascaraTelefone(e.target.value);
    validarTelefoneCampo();
    atualizarPassos();
  });
  $('campoAniversario').addEventListener('change', () => {
    atualizarBeneficio();
    atualizarResumoSelecao();
    atualizarBotao();
  });
  $('campoMaiores').addEventListener('change', atualizarBotao);
  $('campoDeclaracao').addEventListener('change', atualizarBotao);
  document.querySelectorAll('input[name="area"]').forEach((r) =>
    r.addEventListener('change', () => { atualizarResumoSelecao(); atualizarBotao(); }));
  $('formReserva').addEventListener('submit', enviarReserva);

  // Modais: horários, calendário mensal e programação.
  $('btnHorarios').addEventListener('click', () => abrirModal('modalHorarios'));
  $('btnVerMes').addEventListener('click', abrirModalMes);
  document.querySelectorAll('[data-fechar]').forEach((b) =>
    b.addEventListener('click', () => fecharModal(b.dataset.fechar)));
  document.querySelectorAll('.modal-overlay').forEach((ov) =>
    ov.addEventListener('click', (e) => { if (e.target === ov) fecharModal(ov.id); }));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    ['modalHorarios', 'modalMes', 'modalProg'].forEach((id) => {
      if (!$(id).hidden) fecharModal(id);
    });
  });

  /* O calendário aparecia só depois que o Apps Script respondia — e ele
     demora alguns segundos quando está "frio". Agora a página renderiza
     na hora com os dados locais (snapshot) e busca os dados ao vivo em
     segundo plano; quando chegam, o calendário é atualizado sozinho. */
  ocupadas = JSON.parse(JSON.stringify(SNAPSHOT_OCUPADAS));
  programacao = JSON.parse(JSON.stringify(PROGRAMACAO_SNAPSHOT));
  renderCalendario();
  atualizarHorarios();
  atualizarMesasInfo();
  atualizarResumoSelecao();
  atualizarBotao();
  initPlanilha().then(() => {
    if (!planilhaOk) {
      const aviso = $('avisoPlanilha');
      if (aviso) aviso.hidden = false;
      return;
    }
    renderCalendario();
    atualizarHorarios();
    atualizarMesasInfo();
    atualizarResumoSelecao();
    atualizarBotao();
  });
});
