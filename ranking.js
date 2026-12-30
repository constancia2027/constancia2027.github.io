// Tela Ranking. Carregar depois de metas.js e antes de auth.js
(() => {
  document.head.append(el('style', { textContent: `
#ranking h1{margin-bottom:16px}
.placar{margin-top:8px}
.placar div{display:grid;grid-template-columns:1fr auto;gap:8px;padding:14px 0}
.placar span{overflow-wrap:anywhere}
.placar b{font-size:1.5rem;font-variant-numeric:tabular-nums}
.placar progress{grid-column:1/-1;width:100%;height:8px;appearance:none;border:0;border-radius:8px;overflow:hidden;background:var(--linha)}
.placar progress::-webkit-progress-bar{background:var(--linha)}
.placar progress::-webkit-progress-value{background:var(--destaque)}
.placar progress::-moz-progress-bar{background:var(--destaque)}
.premio{display:flex;gap:12px;margin-top:12px}
.premio input{appearance:auto;display:block;flex:1;min-width:0;width:auto;height:44px;padding:0 12px;color:var(--texto);background:var(--superficie);border:1px solid var(--linha);border-radius:12px}
.premio button{color:var(--destaque);min-height:44px}
#ranking h2{font-size:.875rem;color:var(--suave);margin-top:32px}
.vencedor{padding:12px 0;border-bottom:1px solid var(--linha);overflow-wrap:anywhere}
.vencedor small,.nota{display:block;color:var(--suave);font-size:.875rem}` }));

  let tipo = 'semana';
  let pedidoRanking = 0;
  const abas = el('div', { className: 'quem' });
  const periodo = el('p', { className: 'nota' });
  const placar = el('div', { className: 'placar' });
  const campo = el('input', { maxLength: 120, placeholder: 'Ex.: jantar por conta de quem perder', ariaLabel: 'Prêmio da rodada' });
  const salvar = el('button', { textContent: 'Salvar' });
  const premio = el('form', { className: 'premio' }, campo, salvar);
  const status = el('p', { role: 'status', className: 'nota' });
  const historico = el('div');
  $('#ranking').replaceChildren(el('h1', { textContent: 'Ranking' }), abas, periodo, placar,
    el('h2', { textContent: 'Prêmio da rodada' }), premio, status,
    el('h2', { textContent: 'Vencedores' }), historico);

  const inicioDe = (d) => tipo === 'semana' ? segunda(d) : new Date(d.getFullYear(), d.getMonth(), 1);
  const rotulo = (ini) => tipo === 'semana'
    ? `${curta(ini)} a ${curta(somarDias(ini, 6))} de ${somarDias(ini, 6).getFullYear()}`
    : ini.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  async function carregarRanking() {
    if (!usuario) return;
    const atual = ++pedidoRanking;
    const ini = inicioDe(hoje());
    abas.replaceChildren(...[['semana', 'Semana'], ['mes', 'Mês']].map(([v, nome]) => {
      const b = el('button', { type: 'button', textContent: nome, ariaPressed: String(v === tipo) });
      b.onclick = () => { tipo = v; carregarRanking(); };
      return b;
    }));
    periodo.textContent = rotulo(ini);
    placar.replaceChildren();
    historico.replaceChildren();
    campo.value = '';
    campo.disabled = salvar.disabled = true;
    status.textContent = 'Carregando…';
    try {
      const gente = await checar(db.from('profiles').select('id,nome'));
      if (gente.length < 2) {
        if (atual === pedidoRanking) status.textContent = 'Ligue sua dupla para começar o ranking.';
        return;
      }
      await checar(db.rpc('fechar_rodadas'));
      const [rodadas, ...dias] = await Promise.all([
        checar(db.from('rodadas').select('*').eq('tipo', tipo).order('inicio', { ascending: false })),
        ...gente.map((p) => checar(db.rpc('historico', { p_user: p.id, p_hoje: iso(hoje()) }))),
      ]);
      if (atual !== pedidoRanking) return;
      const nome = (id) => id === usuario ? 'Eu' : gente.find((p) => p.id === id)?.nome || 'Dupla';
      const pontos = gente.map((p, i) => {
        const v = Object.entries(dias[i]).filter(([d]) => d >= iso(ini) && d <= iso(hoje())).map(([, n]) => Number(n));
        return { id: p.id, pct: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0 };
      }).sort((a, b) => b.pct - a.pct);
      placar.replaceChildren(...pontos.map((p) => el('div', {},
        el('span', { textContent: nome(p.id) }), el('b', { textContent: `${p.pct}%` }),
        el('progress', { max: 100, value: p.pct, ariaLabel: `Pontuação de ${nome(p.id)}` }))));
      campo.value = rodadas.find((r) => r.inicio === iso(ini))?.premio ?? '';
      campo.disabled = salvar.disabled = false;
      status.textContent = '';
      const fechadas = rodadas.filter((r) => r.fechada);
      historico.replaceChildren(...(fechadas.length ? fechadas.map((r) => el('div', { className: 'vencedor' },
        el('b', { textContent: r.vencedor ? nome(r.vencedor) : 'Empate' }),
        el('small', { textContent: `${rotulo(new Date(`${r.inicio}T00:00`))}: ${Object.entries(r.placar).map(([id, n]) => `${nome(id)} ${n}%`).join(', ')}` }),
        el('small', { textContent: r.premio ? `Prêmio: ${r.premio}` : 'Sem prêmio definido' })))
        : [el('p', { className: 'nota', textContent: 'Nenhuma rodada encerrada ainda. Cada uma fecha um dia depois do fim.' })]));
    } catch (e) {
      console.error(e);
      if (atual === pedidoRanking) status.textContent = 'Não foi possível carregar o ranking. Verifique a conexão e toque em Ranking.';
    }
  }

  premio.onsubmit = async (e) => {
    e.preventDefault();
    salvar.disabled = true;
    try {
      await checar(db.rpc('definir_premio', { p_tipo: tipo, p_premio: campo.value }));
      status.textContent = 'Prêmio salvo.';
    } catch (err) {
      console.error(err);
      status.textContent = 'Não foi possível salvar o prêmio. Tente de novo.';
    }
    salvar.disabled = false;
  };
  $('nav [data-tela=ranking]').addEventListener('click', carregarRanking);
})();
