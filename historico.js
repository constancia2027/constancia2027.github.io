// Carregar depois de app.js e antes de auth.js
document.head.append(el('style', { textContent: `
.mapa{margin:28px 0}
.mapa h2{font-size:.875rem;color:var(--suave);margin-bottom:8px}
.mapa-rolagem{overflow-x:auto;direction:rtl}
.mapa-grade{display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,14px);grid-auto-columns:14px;gap:3px;width:max-content;direction:ltr}
.mapa-grade i{border:1px solid var(--linha);border-radius:3px}` }));

let pedidoHistorico = 0;
const sequenciaInicio = $('.progresso span');
sequenciaInicio.hidden = false;
sequenciaInicio.textContent = '';
const sequenciaPerfil = el('p');

const mapas = [16, 53].map((semanas) => { // início, perfil
  const grade = el('div', { className: 'mapa-grade' });
  const secao = el('section', { className: 'mapa' },
    el('h2', { textContent: 'Consistência' }),
    el('div', { className: 'mapa-rolagem' }, grade));
  return { semanas, grade, secao };
});
$('#inicio').append(mapas[0].secao);
$('#sair').before(sequenciaPerfil, mapas[1].secao);

function calcularSequencia(dias) {
  const primeiro = Object.keys(dias).sort()[0];
  let d = hoje();
  if (!(dias[iso(d)] >= 80)) d = somarDias(d, -1); // hoje ainda está em andamento
  let total = 0;
  for (; primeiro && iso(d) >= primeiro; d = somarDias(d, -1)) {
    const pct = dias[iso(d)];
    if (pct === undefined) continue; // sem hábito no dia: não conta nem quebra
    if (pct < 80) break;
    total++;
  }
  return total;
}

function desenharMapa({ semanas, grade }, dias) {
  const celulas = [];
  for (let d = somarDias(segunda(hoje()), -7 * (semanas - 1)); d <= hoje(); d = somarDias(d, 1)) {
    const pct = dias[iso(d)];
    const celula = el('i', { title: `${curta(d)}: ${pct === undefined ? 'sem hábitos' : `${pct}%`}` });
    if (pct !== undefined) {
      celula.style.background = `color-mix(in srgb, var(--ok) ${pct >= 80 ? 100 : pct * 0.6}%, var(--linha))`;
    }
    celulas.push(celula);
  }
  grade.replaceChildren(...celulas);
}

async function atualizarHistorico() {
  if (!usuario) return;
  const atual = ++pedidoHistorico;
  try {
    const dias = await checar(db.rpc('historico', { p_user: usuario, p_hoje: iso(hoje()) }));
    if (atual !== pedidoHistorico) return;
    const n = calcularSequencia(dias);
    sequenciaInicio.textContent = sequenciaPerfil.textContent = `Sequência de ${n} ${n === 1 ? 'dia' : 'dias'}`;
    mapas.forEach((m) => desenharMapa(m, dias));
  } catch (e) {
    console.error(e);
    if (atual === pedidoHistorico) {
      sequenciaInicio.textContent = sequenciaPerfil.textContent = 'Erro ao carregar a sequência';
    }
  }
}

// Atualiza o histórico junto com o app, sem alterar o app.js
const carregarOriginal = carregar;
carregar = async () => {
  await carregarOriginal();
  atualizarHistorico();
};
const marcarOriginal = marcar;
marcar = (id, concluido) => {
  marcarOriginal(id, concluido);
  fila.then(atualizarHistorico); // depois de gravar
};
