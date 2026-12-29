// Visão da dupla (somente leitura). Carregar depois de diario.js e antes de auth.js
(() => {
  document.head.append(el('style', { textContent: `
.quem{display:flex;gap:8px;margin-bottom:12px}
.quem:empty{display:none}
.quem button{min-height:40px;padding:0 16px;border:1px solid var(--linha);border-radius:20px;font-size:.875rem}
.quem [aria-pressed=true]{background:var(--texto);color:var(--fundo)}
#inicio input:disabled{cursor:default}
#inicio label:has(input:disabled){cursor:default}
.perfil{display:grid;gap:16px;margin-top:16px}
.perfil-topo{display:flex;align-items:center;gap:16px}
.perfil-foto{width:72px;height:72px;flex:none;border-radius:50%;background:var(--superficie);display:grid;place-content:center;font-size:1.5rem;overflow:hidden}
.perfil-foto img{width:72px;height:72px;object-fit:cover}
.perfil-topo h2{font-size:1.25rem;overflow-wrap:anywhere}
.numeros{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.numeros div{background:var(--superficie);border-radius:16px;padding:16px}
.numeros strong{display:block;font-size:2rem;line-height:1.2;font-variant-numeric:tabular-nums}
.numeros span,.perfil [role=status]{color:var(--suave);font-size:.875rem}
.perfil-acao{justify-self:start;min-height:44px;color:var(--destaque);font-size:.875rem}
.perfil input[name=nome]{appearance:auto;display:block;width:100%;height:44px;margin-top:6px;padding:0 12px;font:inherit;color:var(--texto);background:var(--superficie);border:1px solid var(--linha);border-radius:12px}
.perfil form{display:grid;gap:4px}
.perfil form label{display:block;border:0;color:var(--suave);font-size:.875rem}` }));

  let visto = null; // id de quem está na tela (null = eu)
  let perfis = [];
  const alvo = () => visto ?? usuario;
  const souEu = () => alvo() === usuario;
  const nomeDe = (p) => p?.id === usuario ? p.nome || 'Eu' : p?.nome || 'Dupla';

  /* ---------- Alternador Eu / Dupla ---------- */
  const trocaInicio = el('div', { className: 'quem' });
  const trocaPerfil = el('div', { className: 'quem' });
  $('#inicio').prepend(trocaInicio);

  function preencher(caixa) {
    const ordem = [...perfis].sort((a, b) => (b.id === usuario) - (a.id === usuario));
    caixa.replaceChildren(...(ordem.length < 2 ? [] : ordem.map((p) => {
      const botao = el('button', { type: 'button',
        textContent: p.id === usuario ? 'Eu' : nomeDe(p), ariaPressed: String(p.id === alvo()) });
      botao.onclick = () => trocar(p.id);
      return botao;
    })));
  }
  // O Diário usa o mesmo alternador
  desenharDonos = () => preencher(donos);

  function trocar(id) {
    if (id === alvo()) return;
    gravarNotas();
    visto = dono = id;
    preencher(trocaInicio);
    preencher(trocaPerfil);
    // nada da pessoa anterior fica na tela enquanto carrega
    habitos = []; categorias = []; registros = [];
    sequenciaInicio.textContent = '';
    erro.textContent = '';
    mapas.forEach((m) => m.grade.replaceChildren());
    novo.hidden = !souEu();
    desenharPerfil();
    selecionar(selecionado);
    if (!$('#diario').hidden) mostrar();
  }

  /* ---------- Hábitos ---------- */
  carregar = async () => {
    const id = alvo();
    if (!id) return;
    const atual = ++pedido;
    const ini = segunda(selecionado);
    atualizarHistorico();
    try {
      const dados = await Promise.all([
        checar(db.from('habits').select('*').eq('user_id', id).order('nome')),
        checar(db.from('categories').select('*').eq('user_id', id).order('ordem').order('nome')),
        checar(db.from('habit_logs').select('*').eq('user_id', id)
          .gte('data', iso(ini)).lte('data', iso(somarDias(ini, 6)))),
      ]);
      if (atual !== pedido) return;
      [habitos, categorias, registros] = dados;
      pendentes.forEach(aplicar);
      erro.textContent = '';
      desenharHabitos();
    } catch (e) {
      console.error(e);
      if (atual === pedido) erro.textContent = 'Não foi possível carregar os hábitos. Verifique a conexão.';
    }
  };

  const desenharOriginal = desenharHabitos;
  desenharHabitos = () => {
    desenharOriginal();
    if (souEu()) return;
    lista.querySelectorAll('input').forEach((c) => c.disabled = true);
    lista.querySelectorAll('.icone').forEach((b) => b.remove());
  };

  const marcarAtual = marcar;
  marcar = (id, concluido) => { if (souEu()) marcarAtual(id, concluido); };

  /* ---------- Perfil ---------- */
  const foto = el('div', { className: 'perfil-foto' });
  const nome = el('h2');
  const sequencia = el('strong', { textContent: '—' });
  const geral = el('strong', { textContent: '—' });
  const verDiario = el('button', { type: 'button', className: 'perfil-acao', textContent: 'Ver anotações e fotos' });
  const campoNome = el('input', { name: 'nome', maxLength: 60, required: true });
  const salvar = el('button', { className: 'perfil-acao', textContent: 'Salvar nome' });
  const trocarImagem = el('button', { type: 'button', className: 'perfil-acao', textContent: 'Trocar foto de perfil' });
  const arquivoPerfil = el('input', { type: 'file', accept: 'image/*', hidden: true });
  const status = el('p', { role: 'status' });
  const edicao = el('form', {}, el('label', {}, 'Meu nome', campoNome), salvar, trocarImagem, arquivoPerfil);

  $('#perfil > p')?.remove();
  $('#perfil h1').after(el('div', { className: 'perfil' }, trocaPerfil,
    el('div', { className: 'perfil-topo' }, foto, nome),
    el('div', { className: 'numeros' },
      el('div', {}, sequencia, el('span', { textContent: 'dias em sequência' })),
      el('div', {}, geral, el('span', { textContent: 'porcentagem geral' })))));
  $('#sair').before(el('div', { className: 'perfil' }, verDiario, edicao, status));
  sequenciaPerfil.remove();

  async function desenharPerfil() {
    const p = perfis.find((x) => x.id === alvo());
    nome.textContent = p ? nomeDe(p) : '';
    foto.textContent = p ? nomeDe(p)[0].toUpperCase() : '';
    edicao.hidden = !souEu();
    campoNome.value = p?.nome ?? '';
    status.textContent = '';
    if (!p?.foto_path) return;
    try {
      const url = await assinar(p.foto_path);
      if (p.id === alvo()) foto.replaceChildren(el('img', { src: url, alt: `Foto de ${nomeDe(p)}` }));
    } catch (e) {
      console.error(e);
    }
  }

  atualizarHistorico = async () => {
    const id = alvo();
    if (!id) return;
    const atual = ++pedidoHistorico;
    sequencia.textContent = geral.textContent = '—';
    try {
      const dias = await checar(db.rpc('historico', { p_user: id, p_hoje: iso(hoje()) }));
      if (atual !== pedidoHistorico) return;
      const n = calcularSequencia(dias);
      sequenciaInicio.textContent = `Sequência de ${n} ${n === 1 ? 'dia' : 'dias'}`;
      sequencia.textContent = n;
      // Média dos dias encerrados (hoje ainda está em andamento)
      const passados = Object.keys(dias).filter((d) => d < iso(hoje())).map((d) => Number(dias[d]));
      if (passados.length) geral.textContent = `${Math.round(passados.reduce((a, b) => a + b, 0) / passados.length)}%`;
      mapas.forEach((m) => desenharMapa(m, dias));
    } catch (e) {
      console.error(e);
      if (atual === pedidoHistorico) sequenciaInicio.textContent = 'Erro ao carregar a sequência';
    }
  };

  async function carregarPerfis() {
    try {
      perfis = await checar(db.from('profiles').select('id,nome,foto_path')); // o RLS devolve eu e a dupla
      pessoas = perfis;
      preencher(trocaInicio);
      preencher(trocaPerfil);
      desenharPerfil();
    } catch (e) {
      console.error(e);
      status.textContent = 'Não foi possível carregar o perfil.';
    }
  }

  // Só o próprio perfil é gravado (o RLS também bloqueia o da dupla)
  async function atualizarPerfil(acao) {
    salvar.disabled = trocarImagem.disabled = true;
    status.textContent = 'Salvando…';
    try {
      await acao();
      await carregarPerfis();
    } catch (e) {
      console.error(e);
      status.textContent = 'Não foi possível salvar o perfil. Tente de novo.';
    } finally {
      salvar.disabled = trocarImagem.disabled = false;
    }
  }

  edicao.onsubmit = (e) => {
    e.preventDefault();
    atualizarPerfil(() => checar(db.from('profiles').update({ nome: campoNome.value.trim() }).eq('id', usuario)));
  };
  trocarImagem.onclick = () => arquivoPerfil.click();
  arquivoPerfil.onchange = () => {
    const file = arquivoPerfil.files[0];
    arquivoPerfil.value = '';
    if (!file) return;
    atualizarPerfil(async () => {
      const antiga = perfis.find((p) => p.id === usuario)?.foto_path;
      const nova = `${usuario}/perfil-${Date.now()}.jpg`;
      await checar(fotos().upload(nova, await comprimir(file), { contentType: 'image/jpeg' }));
      await checar(db.from('profiles').update({ foto_path: nova }).eq('id', usuario));
      if (antiga) await fotos().remove([antiga]);
    });
  };

  verDiario.onclick = () => $('nav [data-tela=diario]').click();
  $('nav [data-tela=perfil]').addEventListener('click', () => { carregarPerfis(); atualizarHistorico(); });

  // "db" é criado em auth.js, que carrega depois deste arquivo
  document.addEventListener('DOMContentLoaded', () => {
    db.auth.onAuthStateChange((evento, sessao) => {
      if (sessao && (evento === 'INITIAL_SESSION' || evento === 'SIGNED_IN')) setTimeout(carregarPerfis);
    });
  });
})();
