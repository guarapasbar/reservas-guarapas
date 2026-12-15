import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const errorElement = { hidden: true, textContent: '' };
const context = vm.createContext({
  document: {
    addEventListener() {},
    getElementById(id) {
      if (id === 'formErro') return errorElement;
      return { value: '', checked: false };
    },
    querySelector() { return null; },
  },
});
vm.runInContext(source, context);
const run = (code) => vm.runInContext(code, context);

test('confere cada dia de dezembro com a tabela enviada pelo bar', () => {
  const abertos = new Set([3, 4, 5, 6, 7, 8, 11, 12, 13, 16, 17, 18, 19, 20, 25, 26, 27]);
  for (let dia = 1; dia <= 31; dia++) {
    assert.equal(run(`diaAberto(new Date(2026, 11, ${dia}))`), abertos.has(dia), `dezembro, dia ${dia}`);
  }
});

test('fecha 1 de janeiro e reabre em 2 de janeiro', () => {
  assert.equal(run("diaAberto(parseISO('2027-01-01'))"), false);
  assert.equal(run("diaAberto(parseISO('2027-01-02'))"), true);
});

test('preserva a rotina semanal fora do período excepcional', () => {
  for (let dia = 3; dia <= 9; dia++) {
    assert.equal(run(`diaAberto(new Date(2027, 0, ${dia}))`), ![4, 5].includes(dia));
  }
  assert.equal(run("diaAberto(parseISO('2027-12-24'))"), true);
});

test('impede selecionar recessos e datas passadas', () => {
  run("hojeISO = () => '2026-12-15'");
  for (const data of ['2026-12-07', '2026-12-08', '2026-12-23', '2026-12-31', '2027-01-01']) {
    run(`dataSelecionada = null; selecionarData('${data}')`);
    assert.equal(run('dataSelecionada'), null, data);
  }
});

test('validação recusa data de recesso antes de salvar uma reserva', async () => {
  run("dataSelecionada = '2026-12-24'");
  await run('enviarReserva({ preventDefault() {} })');
  assert.match(errorElement.textContent, /fechado nesta data/);
});

const backendSource = readFileSync(new URL('./apps-script/Code.gs', import.meta.url), 'utf8');
const backendContext = vm.createContext({});
vm.runInContext(backendSource, backendContext);
vm.runInContext('jsonOut = function (obj) { return obj; }', backendContext);

test('o servidor segue a tabela de funcionamento em todas as datas', () => {
  const abertos = new Set([3, 4, 5, 6, 7, 8, 11, 12, 13, 16, 17, 18, 19, 20, 25, 26, 27]);
  for (let dia = 1; dia <= 31; dia++) {
    const data = `2026-12-${String(dia).padStart(2, '0')}`;
    assert.equal(vm.runInContext(`diaAbertoISO('${data}')`, backendContext), abertos.has(dia), data);
  }
  assert.equal(vm.runInContext("diaAbertoISO('2027-01-01')", backendContext), false);
  assert.equal(vm.runInContext("diaAbertoISO('2027-01-02')", backendContext), true);
  assert.equal(vm.runInContext("diaAbertoISO('2027-01-06')", backendContext), true);
});

test('recusa uma reserva em recesso antes de acessar ou modificar a planilha', () => {
  const resultado = vm.runInContext("salvarReserva({ data: '2026-12-24' })", backendContext);
  assert.equal(resultado.ok, false);
  assert.match(resultado.error, /fechado nesta data/);
});
