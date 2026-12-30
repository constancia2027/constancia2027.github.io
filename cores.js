// Cor do app, escolhida no Perfil. Carregar depois de metas.js e antes de auth.js
(() => {
  const CORES = {
    amarelo: ['Amarelo', '#f2b544'],
    laranja: ['Laranja', '#ff9452'],
    coral: ['Coral', '#ff7f73'],
    rosa: ['Rosa', '#f585b5'],
    lilas: ['Lilás', '#b79cff'],
    azul: ['Azul', '#72adff'],
    turquesa: ['Turquesa', '#4fd1d9'],
    lima: ['Lima', '#b5d95a'],
  };

  document.head.append(el('style', { textContent: `
.cores{border:0;display:flex;flex-wrap:wrap;gap:12px;margin-top:12px}
.cores legend{color:var(--suave);font-size:.875rem;margin-bottom:8px}
.cores button{width:44px;height:44px;border-radius:50%;border:3px solid var(--fundo)}
.cores [aria-pressed=true]{box-shadow:0 0 0 2px var(--texto)}` }));

  /* ---------- Ícone: troca só o amarelo do original, mantendo fundo e bordas ---------- */
  const original = new Image();
  original.src = 'icon-192.png';
  const carregado = original.decode();
  let atual = 'amarelo';

  async function pintarIcone() {
    try {
      await carregado;
      const tela = el('canvas', { width: original.width, height: original.height });
      const ctx = tela.getContext('2d');
      ctx.drawImage(original, 0, 0);
      const img = ctx.getImageData(0, 0, tela.width, tela.height);
      const p = img.data;
      const cor = CORES[atual][1].match(/\w\w/g).map((h) => parseInt(h, 16));
      const fundo = [18, 20, 26];
      for (let i = 0; i < p.length; i += 4) {
        const [r, g, b] = [p[i], p[i + 1], p[i + 2]];
        if (r - b < 20 || g < b) continue; // não é amarelo/laranja
        const t = Math.min(1, (r - fundo[0]) / (242 - fundo[0]));
        for (let c = 0; c < 3; c++) p[i + c] = fundo[c] + t * (cor[c] - fundo[c]);
      }
      ctx.putImageData(img, 0, 0);
      const url = tela.toDataURL('image/png');
      $$('link[rel=icon], link[rel=apple-touch-icon]').forEach((l) => l.href = url);
    } catch (e) {
      console.error(e); // sem o ícone colorido, o app segue normal
    }
  }

  /* ---------- Aplicar ---------- */
  const caixa = el('fieldset', { className: 'cores' }, el('legend', { textContent: 'Cor do app' }));
  const status = el('p', { role: 'status' });

  function aplicar(chave) {
    atual = CORES[chave] ? chave : 'amarelo';
    document.documentElement.style.setProperty('--destaque', CORES[atual][1]);
    localStorage.setItem('cor', atual); // evita piscar amarelo ao abrir
    caixa.querySelectorAll('button').forEach((b) => b.ariaPressed = String(b.value === atual));
    pintarIcone();
  }

  // Salva na conta: vale em qualquer aparelho e não muda a cor da dupla
  async function escolher(chave) {
    const anterior = atual;
    aplicar(chave);
    status.textContent = '';
    const { error } = await db.auth.updateUser({ data: { cor: chave } });
    if (error) {
      console.error(error);
      aplicar(anterior);
      status.textContent = 'Não foi possível salvar a cor. Verifique a conexão.';
    }
  }

  for (const [chave, [nome, hex]] of Object.entries(CORES)) {
    const b = el('button', { type: 'button', value: chave, title: nome, ariaLabel: nome });
    b.style.background = hex;
    b.onclick = () => escolher(chave);
    caixa.append(b);
  }
  // Dentro do formulário do meu perfil: some ao ver o perfil da dupla
  $('#perfil form').append(caixa, status);
  aplicar(localStorage.getItem('cor'));

  // "db" é criado em auth.js, que carrega depois deste arquivo
  document.addEventListener('DOMContentLoaded', () => {
    db.auth.onAuthStateChange((_, sessao) => {
      if (sessao) aplicar(sessao.user.user_metadata?.cor);
    });
  });
})();
