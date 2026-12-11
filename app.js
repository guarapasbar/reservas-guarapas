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
  0: { abre: '14:00', fecha: '21:30', limite: '18:00', label: 'Domingo' },
  3: { abre: '17:30', fecha: '00:00', limite: '19:30', label: 'Quarta-feira' },
  4: { abre: '17:30', fecha: '00:00', limite: '19:30', label: 'Quinta-feira' },
  5: { abre: '17:30', fecha: '02:30', limite: '19:30', label: 'Sexta-feira' },
  6: { abre: '15:30', fecha: '00:00', limite: '19:30', label: 'Sábado' },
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
let calendarioMes = null; // Date do 1º dia do mês exibido
let dataSelecionada = null;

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

function renderCalendario() {
  const ano = calendarioMes.getFullYear();
  const mes = calendarioMes.getMonth();
  $('calTitulo').textContent = `${MESES_PT[mes][0].toUpperCase()}${MESES_PT[mes].slice(1)} de ${ano}`;

  const grade = $('calGrade');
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

    let status, vagasTxt;
    if (!aberto) {
      el.classList.add('fechado');
      status = 'Fechado';
      vagasTxt = 'segunda/terça';
    } else if (passado) {
      el.classList.add('passado');
      status = 'Dia passado';
      vagasTxt = '—';
    } else {
      const vp = vagas(key, 'perto');
      const vl = vagas(key, 'longe');
      if (vp <= 0 && vl <= 0) {
        el.classList.add('esgotado');
        status = 'Esgotado';
      } else {
        el.classList.add('disponivel');
        status = 'Disponível';
      }
      vagasTxt = `Perto ${Math.max(vp, 0)}/5 · Longe ${Math.max(vl, 0)}/3`;
    }
    if (key === hoje) el.classList.add('hoje');
    if (key === dataSelecionada) el.classList.add('selecionado');
    if (passado || !aberto) el.disabled = true;

    el.innerHTML =
      `<span class="cal-num">${dia}</span>` +
      `<span class="cal-status">${status}</span>` +
      `<span class="cal-vagas">${vagasTxt}</span>`;

    el.addEventListener('click', () => selecionarData(key));
    grade.appendChild(el);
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
function renderDiasLista() {
  const lista = $('diasLista');
  if (!lista) return;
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
    el.innerHTML =
      `<span class="dia-chip-semana">${DIAS_CURTOS[d.getDay()]}${ehHoje ? ' • hoje' : ''}</span>` +
      `<span class="dia-chip-num">${d.getDate()}/${String(d.getMonth() + 1).padStart(2, '0')}</span>` +
      `<span class="dia-chip-vagas">${rotulo}</span>`;
    el.addEventListener('click', () => selecionarData(key));
    lista.appendChild(el);
  }
}

/* Resumo da seleção (fixo acima do formulário) + indicador de passos. */
function atualizarVagasArea() {
  const vpEl = $('vagasPerto');
  const vlEl = $('vagasLonge');
  if (!vpEl || !vlEl) return;
  if (!dataSelecionada) {
    vpEl.textContent = '5 mesas por dia';
    vlEl.textContent = '3 mesas por dia';
    return;
  }
  const vp = vagas(dataSelecionada, 'perto');
  const vl = vagas(dataSelecionada, 'longe');
  vpEl.textContent = vp > 0 ? `${vp} de 5 livres no dia` : 'Esgotado no dia';
  vlEl.textContent = vl > 0 ? `${vl} de 3 livres no dia` : 'Esgotado no dia';
}

function atualizarResumoSelecao() {
  const el = $('resumoSelecao');
  if (!el) return;
  if (!dataSelecionada) {
    el.innerHTML = '<strong>Passo 1 — escolha o dia:</strong> <span>Escolha um dia no calendário acima.</span>';
  } else {
    const d = parseISO(dataSelecionada);
    const area = document.querySelector('input[name="area"]:checked')?.value;
    const pessoas = parseInt($('campoPessoas').value, 10) || 0;
    let t = `${DIAS_CURTOS[d.getDay()]} ${d.getDate()}/${String(d.getMonth() + 1).padStart(2, '0')} · mesa segurada até ${HORARIOS[d.getDay()].limite}`;
    if (area) t += ` · ${area === 'perto' ? 'Perto do palco' : 'Longe do palco'}`;
    if (pessoas > 0) t += ` · ${pessoas} pessoa${pessoas > 1 ? 's' : ''}`;
    el.innerHTML = `<strong>Sua reserva:</strong> <span>${escapeHtml(t)}</span>`;
  }
  atualizarPassos();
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
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function atualizarPainelDia() {
  const painel = $('diaInfo');
  if (!dataSelecionada) {
    painel.innerHTML = '<p class="muted">Toque em um dia do calendário para ver a programação e as vagas, ou escolha a data no formulário.</p>';
    return;
  }
  const d = parseISO(dataSelecionada);
  const h = HORARIOS[d.getDay()];
  const prog = programacao[dataSelecionada];
  const vp = vagas(dataSelecionada, 'perto');
  const vl = vagas(dataSelecionada, 'longe');
  painel.innerHTML =
    `<h3>${fmtDataBR(dataSelecionada)}</h3>` +
    `<p><strong>Funcionamento:</strong> ${h.abre} às ${h.fecha} · reservas seguradas até ${h.limite}</p>` +
    `<p><strong>Programação:</strong> ${prog ? escapeHtml(prog.titulo) + (prog.descricao ? ' — ' + escapeHtml(prog.descricao) : '') : 'Programação a confirmar'}</p>` +
    `<p class="vagas-linha"><span class="chip ${vp > 0 ? 'ok' : 'off'}">Perto do palco: ${Math.max(vp, 0)} de 5 mesas livres</span> ` +
    `<span class="chip ${vl > 0 ? 'ok' : 'off'}">Longe do palco: ${Math.max(vl, 0)} de 3 mesas livres</span></p>`;
}

function selecionarData(key) {
  dataSelecionada = key;
  const input = $('campoData');
  input.value = key;
  atualizarHorarios();
  atualizarBeneficio();
  renderCalendario();
  atualizarResumoSelecao();
  if (window.innerWidth <= 640) {
    $('diaInfo').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } else {
    $('formReserva').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ---------- Formulário ---------- */

function atualizarHorarios() {
  const sel = $('campoHorario');
  const dataVal = $('campoData').value;
  sel.innerHTML = '<option value="">Escolha o horário</option>';
  if (!dataVal) return;
  const d = parseISO(dataVal);
  const h = HORARIOS[d.getDay()];
  if (!h) return;
  const [ah, am] = h.abre.split(':').map(Number);
  const [lh, lm] = h.limite.split(':').map(Number);
  let t = ah * 60 + am;
  const fim = lh * 60 + lm;
  while (t <= fim) {
    const hh = String(Math.floor(t / 60)).padStart(2, '0');
    const mm = String(t % 60).padStart(2, '0');
    const opt = document.createElement('option');
    opt.value = `${hh}:${mm}`;
    opt.textContent = `${hh}:${mm}`;
    sel.appendChild(opt);
    t += 30;
  }
}

function atualizarBeneficio() {
  const box = $('beneficioBox');
  const pessoas = parseInt($('campoPessoas').value, 10) || 0;
  const ehAniv = $('campoAniversario').checked;
  const dataVal = $('campoData').value;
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

function mostrarResultado(html) {
  const el = $('resultado');
  el.hidden = false;
  el.innerHTML = html;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function enviarReserva(e) {
  e.preventDefault();
  mostrarErro('');

  const dataVal = $('campoData').value;
  const horario = $('campoHorario').value;
  const nome = $('campoNome').value.trim();
  const cpf = $('campoCpf').value.trim();
  const telefone = $('campoTelefone').value.trim();
  const area = document.querySelector('input[name="area"]:checked')?.value;
  const pessoas = parseInt($('campoPessoas').value, 10);
  const aniversario = $('campoAniversario').checked;

  if (!dataVal) return mostrarErro('Escolha a data da reserva no calendário ou no campo de data.');
  const d = parseISO(dataVal);
  if (dataVal < hojeISO()) return mostrarErro('A data precisa ser hoje ou uma data futura.');
  if (!diaAberto(d)) return mostrarErro('O bar não abre às segundas e terças-feiras. Escolha de quarta a domingo.');
  if (!horario) return mostrarErro('Escolha o horário da reserva.');
  if (nome.length < 3) return mostrarErro('Informe o nome completo.');
  if (!validarCPF(cpf)) return mostrarErro('CPF inválido. Confira os números digitados.');
  if (telefone.replace(/\D/g, '').length < 10) return mostrarErro('Informe o telefone com DDD (ex.: (31) 99999-9999).');
  if (!area) return mostrarErro('Escolha a área: perto do palco ou longe do palco.');
  if (!pessoas || pessoas < 1 || pessoas > 40) return mostrarErro('A quantidade de pessoas deve ser de 1 a 40.');
  if (!$('campoMaiores').checked) return mostrarErro('Não fazemos reservas com menores de 18 anos. Confirme que todos os convidados são maiores de 18 anos.');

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
  btn.textContent = 'Enviando…';

  const resumoLinhas = [
    `Reserva — Guarapas Bar e Espetaria`,
    `Data: ${fmtDataBR(dataVal)}`,
    `Horário: ${horario} (mesa segurada até ${HORARIOS[d.getDay()].limite})`,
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
      try { await carregarDisponibilidade(); } catch (e) { /* mantém os dados atuais */ }
      renderCalendario();
      mostrarResultado(
        `<h3>Reserva recebida! 🎉</h3>` +
        `<p>Seu pedido foi registrado na planilha do bar e está <strong>pendente de confirmação</strong>. <strong>Código da reserva: ${escapeHtml(codigo)}</strong> — guarde esse código e apresente na chegada.</p>` +
        `<p>A mesa fica segurada até ${HORARIOS[d.getDay()].limite}. Chegue dentro do horário para garantir seu lugar.</p>` +
        `<pre>${escapeHtml(resumo)}</pre>` +
        `<p class="muted">Qualquer dúvida, fale com o bar pelo Instagram @guarapas.bar.</p>`
      );
      $('formReserva').reset();
      dataSelecionada = null;
      atualizarHorarios();
      atualizarBeneficio();
      atualizarResumoSelecao();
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
    btn.disabled = false;
    btn.textContent = 'Confirmar reserva';
  }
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

  const campoData = $('campoData');
  campoData.min = hojeISO();
  campoData.addEventListener('change', () => {
    const v = campoData.value;
    if (!v) return;
    const d = parseISO(v);
    if (!diaAberto(d)) {
      mostrarErro('O bar não abre às segundas e terças-feiras. Escolha de quarta a domingo.');
      campoData.value = '';
      return;
    }
    mostrarErro('');
    dataSelecionada = v;
    calendarioMes = new Date(d.getFullYear(), d.getMonth(), 1);
    atualizarHorarios();
    atualizarBeneficio();
    renderCalendario();
    atualizarResumoSelecao();
  });

  $('campoCpf').addEventListener('input', (e) => { e.target.value = mascaraCPF(e.target.value); });
  $('campoTelefone').addEventListener('input', (e) => { e.target.value = mascaraTelefone(e.target.value); });
  $('campoPessoas').addEventListener('input', atualizarBeneficio);
  $('campoPessoas').addEventListener('input', atualizarResumoSelecao);
  $('campoAniversario').addEventListener('change', atualizarBeneficio);
  $('campoNome').addEventListener('input', atualizarPassos);
  $('campoCpf').addEventListener('input', atualizarPassos);
  $('campoTelefone').addEventListener('input', atualizarPassos);
  document.querySelectorAll('input[name="area"]').forEach((r) =>
    r.addEventListener('change', atualizarResumoSelecao));
  $('formReserva').addEventListener('submit', enviarReserva);

  await initPlanilha();
  if (!planilhaOk) {
    const aviso = $('avisoPlanilha');
    aviso.hidden = false;
  }
  renderCalendario();
  atualizarHorarios();
});
