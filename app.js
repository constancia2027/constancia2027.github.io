const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const hoje = new Date();
hoje.setHours(0, 0, 0, 0);
let selecionado = new Date(hoje);

const somarDias = (data, n) => {
  const d = new Date(data);
  d.setDate(d.getDate() + n);
  return d;
};
const curta = (d) => d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });

function desenharSemana() {
  // A semana começa na segunda-feira
  const inicio = somarDias(selecionado, -((selecionado.getDay() + 6) % 7));
  $('#periodo').textContent = `${curta(inicio)} a ${curta(somarDias(inicio, 6))}`;
  $('#dias').replaceChildren(...['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((nome, i) => {
    const data = somarDias(inicio, i);
    const botao = document.createElement('button');
    botao.innerHTML = `${nome}<b>${data.getDate()}</b>`;
    botao.setAttribute('aria-pressed', data.getTime() === selecionado.getTime());
    if (data.getTime() === hoje.getTime()) botao.className = 'hoje';
    botao.onclick = () => { selecionado = data; desenharSemana(); };
    return botao;
  }));
}

$$('[data-semana]').forEach((b) => b.onclick = () => {
  selecionado = somarDias(selecionado, 7 * b.dataset.semana);
  desenharSemana();
});

// Demonstração: os dados são fixos e os mesmos em todos os dias
function atualizarProgresso() {
  const caixas = [...$$('#inicio input')];
  const feitos = caixas.filter((c) => c.checked).length;
  const pct = Math.round((feitos / caixas.length) * 100);
  const faltam = Math.max(0, Math.ceil(caixas.length * 0.8) - feitos);
  $('#pct').textContent = `${pct}%`;
  $('#preenchimento').style.width = `${pct}%`;
  $('.barra').setAttribute('aria-valuenow', pct);
  $('.progresso').classList.toggle('atingiu', !faltam);
  $('#aviso').textContent = faltam
    ? `${faltam === 1 ? 'Falta 1 hábito' : `Faltam ${faltam} hábitos`} para chegar aos 80% e manter a sequência.`
    : 'Meta de 80% atingida. Este dia conta para a sequência.';
}
$('#inicio').addEventListener('change', atualizarProgresso);

$$('nav button').forEach((botao) => botao.onclick = () => {
  $$('.tela').forEach((t) => t.hidden = t.id !== botao.dataset.tela);
  $$('nav button').forEach((b) => b.removeAttribute('aria-current'));
  botao.setAttribute('aria-current', 'page');
});

desenharSemana();
atualizarProgresso();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
