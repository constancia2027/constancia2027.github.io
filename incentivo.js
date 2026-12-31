// Incentivo à dupla, mostrado dentro do app. Carregar depois de cores.js e antes de auth.js
(() => {
  document.head.append(el('style', { textContent: `
.incentivo{margin-top:12px;display:grid;gap:6px;text-align:center}
.incentivo>button{min-height:48px;border-radius:14px;border:1px solid var(--destaque);color:var(--destaque);font-weight:600}
.incentivo button:disabled{opacity:.6}
.incentivo p{font-size:.875rem;color:var(--suave)}
.incentivo p:empty{display:none}
.recado{display:flex;align-items:center;gap:12px;padding:12px 16px;text-align:left;border-radius:var(--raio);background:var(--superficie)}
.recado span{flex:1;overflow-wrap:anywhere}
.recado button{min-height:44px;min-width:44px;color:var(--destaque)}` }));

  const FRASES = ['Bora fechar o dia? 💪', 'Tô torcendo por você!', 'Só mais um hábito. Você consegue!', 'Não deixa a sequência cair 🔥'];
  const texto = el('span');
  const ok = el('button', { type: 'button', textContent: 'Ok' });
  const recado = el('div', { className: 'recado', hidden: true }, texto, ok);
  const botao = el('button', { type: 'button', textContent: 'Incentivar minha dupla' });
  const retorno = el('p', { role: 'status' });
  const caixa = el('div', { className: 'incentivo', hidden: true }, recado, botao, retorno);
  $('.progresso').after(caixa);

  botao.onclick = async () => {
    botao.disabled = true;
    retorno.textContent = 'Enviando…';
    try {
      await checar(db.from('recados').upsert({
        de: usuario,
        texto: FRASES[Math.floor(Math.random() * FRASES.length)],
        em: new Date().toISOString(),
      }));
      retorno.textContent = 'Enviado! Aparece quando sua dupla abrir o app.';
    } catch (e) {
      console.error(e);
      retorno.textContent = 'Não foi possível enviar. Tente de novo.';
    }
    botao.disabled = false;
  };

  const chave = () => `recado-visto:${usuario}`;
  let recebido = null;

  async function buscar() {
    if (!usuario) return;
    try {
      const gente = await checar(db.from('profiles').select('id,nome')); // eu e a dupla
      const par = gente.find((p) => p.id !== usuario);
      caixa.hidden = !par;
      if (!par) return;
      recebido = await checar(db.from('recados').select('texto,em').eq('de', par.id).maybeSingle());
      recado.hidden = !recebido || localStorage.getItem(chave()) === recebido.em;
      if (!recado.hidden) texto.textContent = `${par.nome || 'Sua dupla'}: ${recebido.texto}`;
    } catch (e) {
      console.error(e);
    }
  }

  ok.onclick = () => {
    localStorage.setItem(chave(), recebido.em);
    recado.hidden = true;
  };
  // Confere de novo ao voltar para o app
  document.addEventListener('visibilitychange', () => { if (!document.hidden) buscar(); });
  document.addEventListener('DOMContentLoaded', () => {
    db.auth.onAuthStateChange((_, sessao) => { if (sessao) setTimeout(buscar); });
  });
})();
