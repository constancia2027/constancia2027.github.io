// Desempenho. Carregar depois de metas.js e antes de auth.js
(() => {
  const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem espaço: segue sem cache */ } };
  const chave = (id, ini) => `c:${id}:${iso(ini)}`;
  const historicos = new Map();
  let versao = 0; // muda a cada gravação
  const mudou = () => { versao++; historicos.clear(); };

  /* ---------- Hábitos: mostra o que já tem e atualiza por trás ---------- */
  function aplicarDados(texto) {
    [habitos, categorias, registros] = JSON.parse(texto);
    pendentes.forEach(aplicar);
    desenharHabitos();
  }

  carregar = async () => {
    const id = dono ?? usuario; // "dono" = quem está na tela
    if (!id) return;
    const atual = ++pedido;
    const ini = segunda(selecionado);
    const k = chave(id, ini);
    const salvo = ler(k);
    if (salvo) aplicarDados(salvo); // instantâneo
    atualizarHistorico();
    try {
      await fila; // não busca antes de gravar as marcações
      if (atual !== pedido) return;
      const v = versao;
      const dados = await Promise.all([
        checar(db.from('habits').select('*').eq('user_id', id).order('nome')),
        checar(db.from('categories').select('*').eq('user_id', id).order('ordem').order('nome')),
        checar(db.from('habit_logs').select('*').eq('user_id', id)
          .gte('data', iso(ini)).lte('data', iso(somarDias(ini, 6)))),
      ]);
      if (atual !== pedido) return;
      if (v !== versao) return carregar(); // houve clique durante a busca
      const texto = JSON.stringify(dados);
      guardar(k, texto);
      if (texto !== salvo) aplicarDados(texto);
      erro.textContent = '';
    } catch (e) {
      console.error(e);
      if (atual === pedido) erro.textContent = 'Não foi possível carregar os hábitos. Verifique a conexão.';
    }
  };

  const marcarAntes = marcar;
  marcar = (id, concluido) => {
    if ((dono ?? usuario) !== usuario) return;
    mudou();
    marcarAntes(id, concluido);
    guardar(chave(usuario, segunda(selecionado)), JSON.stringify([habitos, categorias, registros]));
  };

  const executarAntes = executar;
  executar = (acao) => executarAntes(async () => {
    mudou();
    try { await acao(); } finally { mudou(); }
  });

  // Depois que auth.js criar o "db"
  document.addEventListener('DOMContentLoaded', () => {
    /* ---------- Sequência/heatmap: reaproveita por 1 minuto ---------- */
    const rpc = db.rpc.bind(db);
    db.rpc = (nome, args) => {
      if (nome !== 'historico') return rpc(nome, args);
      const k = `${args.p_user}|${args.p_hoje}`;
      const c = historicos.get(k);
      if (c && Date.now() - c.quando < 60000) return Promise.resolve(c.resposta);
      const v = versao;
      return rpc(nome, args).then((resposta) => {
        if (!resposta.error && v === versao && !pendentes.size) historicos.set(k, { resposta, quando: Date.now() });
        return resposta;
      });
    };

    /* ---------- Fotos: mesma URL por 7 dias, para o navegador não baixar de novo ---------- */
    const PRAZO = 7 * 86400;
    const urlSalva = (path) => {
      const [url, expira] = JSON.parse(ler(`c:url:${path}`) ?? '[]');
      return expira > Date.now() + 60000 ? url : null;
    };
    const salvarUrl = (path, url) => guardar(`c:url:${path}`, JSON.stringify([url, Date.now() + PRAZO * 1000]));
    const from = db.storage.from.bind(db.storage);
    db.storage.from = (bucket) => {
      const api = from(bucket);
      const uma = api.createSignedUrl.bind(api);
      const varias = api.createSignedUrls.bind(api);
      const enviar = api.upload.bind(api);
      api.createSignedUrl = async (path) => {
        const salva = urlSalva(path);
        if (salva) return { data: { signedUrl: salva }, error: null };
        const r = await uma(path, PRAZO);
        if (!r.error) salvarUrl(path, r.data.signedUrl);
        return r;
      };
      api.createSignedUrls = async (paths) => {
        const faltam = paths.filter((p) => !urlSalva(p));
        if (faltam.length) {
          const r = await varias(faltam, PRAZO);
          if (r.error) return r;
          r.data.forEach((a) => { if (!a.error) salvarUrl(a.path, a.signedUrl); });
        }
        return { data: paths.map((path) => ({ path, signedUrl: urlSalva(path) })), error: null };
      };
      // o nome do arquivo é sempre novo, então pode cachear por 1 ano
      api.upload = (path, corpo, opcoes) => enviar(path, corpo, { ...opcoes, cacheControl: '31536000' });
      return api;
    };

    // Ao sair, apaga os dados guardados no aparelho
    db.auth.onAuthStateChange((evento) => {
      if (evento !== 'SIGNED_OUT') return;
      try { Object.keys(localStorage).filter((k) => k.startsWith('c:')).forEach((k) => localStorage.removeItem(k)); } catch { /* nada a apagar */ }
    });
  });
})();
