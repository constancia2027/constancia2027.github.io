// Tela Metas. Carregar depois de dupla.js e antes de auth.js
(() => {
  document.head.append(el('style', { textContent: `
#metas h1{margin-bottom:16px}
.metas-grupo{margin-top:28px}
.metas-grupo h2{font-size:.875rem;font-weight:600;color:var(--suave)}
.meta{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;padding:16px 0;border-bottom:1px solid var(--linha)}
.anel{width:72px;height:72px;border-radius:50%;display:grid;place-content:center;background:radial-gradient(closest-side,var(--fundo) 78%,transparent 80% 99%,var(--fundo)),conic-gradient(var(--cor) var(--pct),var(--linha) 0);--cor:var(--destaque);font-size:.875rem;font-weight:600;font-variant-numeric:tabular-nums}
.anel.completa{--cor:var(--ok)}
.meta h3{font-size:1rem;font-weight:600;overflow-wrap:anywhere}
.meta p,.metas-grupo>p{font-size:.875rem;color:var(--suave);overflow-wrap:anywhere}
.meta form{grid-column:1/-1;display:flex;gap:12px;min-width:0}
.meta form input{appearance:auto;display:block;flex:1;width:0;min-width:0;height:44px;padding:0 12px;font:inherit;color:var(--texto);background:var(--superficie);border:1px solid var(--linha);border-radius:12px}
.meta form button{flex:none;min-height:44px;color:var(--destaque);font-size:.875rem}
.meta button:disabled{opacity:.6}
#metas [role=alert]:empty{display:none}
.metas-nova{width:100%;margin-top:24px}
.metas-dialogo{width:calc(100% - 32px);max-width:360px;max-height:calc(100dvh - 32px);overflow-y:auto}
.metas-dialogo form{grid-template-columns:minmax(0,1fr)}
.metas-dialogo input:not([type=checkbox]){min-width:0;max-width:100%}
.metas-dialogo input[type=date]{-webkit-appearance:none;appearance:none;text-align:left}
@media (max-width:340px){.meta .anel{width:56px;height:56px;font-size:.75rem}}` }));

  const erroMetas = el('p', { role: 'alert' });
  const listaMetas = el('div');
  const nova = el('button', { type: 'button', className: 'botao metas-nova', textContent: 'Nova meta' });
  $('#metas').replaceChildren(el('h1', { textContent: 'Metas' }), erroMetas, listaMetas, nova);

  const caixa = el('dialog', { className: 'metas-dialogo' });
  caixa.innerHTML = `<form>
    <label>Nome<input name="nome" required maxlength="80"></label>
    <label>Número alvo<input name="alvo" type="number" min="0.01" step="any" inputmode="decimal" required></label>
    <label>Unidade<input name="unidade" required maxlength="20" placeholder="km, livros, R$…"></label>
    <label>Prazo<input name="prazo" type="date" required></label>
    <label id="campo-dupla" style="display:flex;gap:10px"><input name="dupla" type="checkbox">Meta em dupla</label>
    <p role="alert"></p>
    <button class="botao">Salvar</button>
    <button type="button" data-apagar>Apagar meta</button>
    <button type="button" data-cancelar>Cancelar</button>
  </form>`;
  document.body.append(caixa);
  const campos = caixa.querySelector('form');
  const erroCaixa = campos.querySelector('[role=alert]');
  const apagar = campos.querySelector('[data-apagar]');

  let editando = null;
  let pedidoMetas = 0;
  const numero = (n) => Number(n).toLocaleString('pt-BR');

  function textoPrazo(meta, completa) {
    const data = new Date(`${meta.prazo}T00:00`);
    const texto = data.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
    if (completa) return `Concluída. Prazo: ${texto}`;
    const dias = Math.round((data - hoje()) / 864e5);
    if (dias < 0) return `Prazo encerrado em ${texto}`;
    if (dias === 0) return 'Termina hoje';
    return `Até ${texto} (${dias === 1 ? 'falta 1 dia' : `faltam ${dias} dias`})`;
  }

  function cartao(meta) {
    // floor: só mostra 100% quando o alvo foi de fato alcançado
    const pct = Math.min(100, Math.floor((meta.atual / meta.alvo) * 100));
    const anel = el('div', { className: `anel${pct === 100 ? ' completa' : ''}`, textContent: `${pct}%` });
    anel.style.setProperty('--pct', `${pct}%`);
    const item = el('article', { className: 'meta' }, anel, el('div', {},
      el('h3', { textContent: meta.nome }),
      el('p', { textContent: `${numero(meta.atual)} de ${numero(meta.alvo)} ${meta.unidade}` }),
      el('p', { textContent: textoPrazo(meta, pct === 100) })));

    // Metas individuais da dupla são somente leitura (o RLS também bloqueia)
    if (!meta.dupla && meta.user_id !== usuario) return item;

    const editar = el('button', { type: 'button', className: 'icone', textContent: '⋯', ariaLabel: `Editar ${meta.nome}` });
    editar.onclick = () => abrir(meta);
    const qtd = el('input', { type: 'number', step: 'any', required: true, placeholder: 'Quanto avançou?', ariaLabel: `Progresso a somar em ${meta.nome}` });
    const somar = el('button', { textContent: 'Somar' });
    const registro = el('form', {}, qtd, somar);
    registro.onsubmit = async (e) => {
      e.preventDefault();
      somar.disabled = true;
      try {
        await checar(db.rpc('somar_meta', { p_id: meta.id, p_qtd: Number(qtd.value) }));
        await carregarMetas();
      } catch (err) {
        console.error(err);
        erroMetas.textContent = 'Não foi possível salvar o progresso. Tente de novo.';
        somar.disabled = false;
      }
    };
    item.append(editar, registro);
    return item;
  }

  async function carregarMetas() {
    if (!usuario) return;
    const atual = ++pedidoMetas;
    try {
      const [metas, gente] = await Promise.all([
        checar(db.from('goals').select('*').order('prazo').order('criado_em')),
        checar(db.from('profiles').select('id,nome')), // o RLS devolve eu e a dupla
      ]);
      if (atual !== pedidoMetas) return;
      const parceiro = gente.find((p) => p.id !== usuario);
      const grupos = [
        ['Em dupla', metas.filter((m) => m.dupla)],
        ['Minhas metas', metas.filter((m) => !m.dupla && m.user_id === usuario)],
      ];
      if (parceiro) grupos.push([`Metas de ${parceiro.nome || 'sua dupla'}`,
        metas.filter((m) => !m.dupla && m.user_id !== usuario)]);
      listaMetas.replaceChildren(...grupos.map(([titulo, itens]) =>
        el('section', { className: 'metas-grupo' }, el('h2', { textContent: titulo }),
          ...(itens.length ? itens.map(cartao) : [el('p', { textContent: 'Nenhuma meta ainda.' })]))));
      erroMetas.textContent = '';
    } catch (e) {
      console.error(e);
      if (atual === pedidoMetas) erroMetas.textContent = 'Não foi possível carregar as metas. Toque em Metas para tentar de novo.';
    }
  }

  function abrir(meta) {
    editando = meta;
    campos.reset();
    erroCaixa.textContent = '';
    for (const nome of ['nome', 'alvo', 'unidade', 'prazo']) campos[nome].value = meta?.[nome] ?? '';
    campos.prazo.min = meta ? '' : iso(hoje());
    $('#campo-dupla').hidden = !!meta;
    // o style inline de display não vence o [hidden]{display:none!important}
    apagar.hidden = !meta;
    caixa.showModal();
  }

  async function executar(acao) {
    const botoes = campos.querySelectorAll('button');
    botoes.forEach((b) => b.disabled = true);
    try {
      await acao();
      caixa.close();
      await carregarMetas();
    } catch (e) {
      console.error(e);
      erroCaixa.textContent = 'Não foi possível salvar. Tente de novo.';
    } finally {
      botoes.forEach((b) => b.disabled = false);
    }
  }

  campos.onsubmit = (e) => {
    e.preventDefault();
    const meta = {
      nome: campos.nome.value.trim(),
      alvo: Number(campos.alvo.value),
      unidade: campos.unidade.value.trim(),
      prazo: campos.prazo.value,
    };
    executar(() => checar(editando
      ? db.from('goals').update(meta).eq('id', editando.id)
      : db.from('goals').insert({ ...meta, dupla: campos.dupla.checked })));
  };
  apagar.onclick = () => {
    if (confirm(`Apagar "${editando.nome}"?`)) executar(() => checar(db.from('goals').delete().eq('id', editando.id)));
  };
  campos.querySelector('[data-cancelar]').onclick = () => caixa.close();
  nova.onclick = () => abrir(null);
  $('nav [data-tela=metas]').addEventListener('click', carregarMetas);
})();
