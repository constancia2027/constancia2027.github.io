// Tela Diário: anotação e foto do dia, minhas e da dupla. Carregar depois de app.js e antes de auth.js
document.head.append(el('style', { textContent: `
#diario h1{margin-bottom:16px}
.diario{display:grid;gap:10px;margin-top:20px}
.diario input[type=date]{appearance:auto;display:block;width:100%;height:44px;padding:0 12px;font:inherit;color:var(--texto);background:var(--superficie);border:1px solid var(--linha);border-radius:12px}
.memorias article button{justify-self:start;min-height:40px;color:var(--destaque);font-size:.875rem}
.memorias h2{font-size:.875rem;font-weight:600;color:var(--suave)}
.diario textarea{width:100%;min-height:88px;padding:12px 14px;resize:vertical;font:inherit;color:var(--texto);background:var(--superficie);border:1px solid var(--linha);border-radius:12px}
.diario img,.memorias img{display:block;width:100%;max-height:420px;object-fit:cover;border-radius:12px}
.diario-acoes{display:flex;gap:16px}
.diario-acoes button{min-height:44px;color:var(--destaque);font-size:.875rem}
.diario-acoes button:disabled{opacity:.6}
.diario [role=status]{font-size:.875rem;color:var(--suave)}
.diario [role=status]:empty{display:none}
.memorias{margin-top:28px;display:grid;gap:12px}
.memorias-donos{display:flex;gap:8px}
.memorias-donos button{min-height:40px;padding:0 16px;border:1px solid var(--linha);border-radius:20px;font-size:.875rem}
.memorias-donos [aria-pressed=true]{background:var(--texto);color:var(--fundo)}
.memorias article{display:grid;gap:8px;padding-bottom:16px;border-bottom:1px solid var(--linha)}
.memorias article p{white-space:pre-wrap;overflow-wrap:anywhere}
.memorias small,.memorias>p{color:var(--suave);font-size:.875rem}` }));

const fotos = () => db.storage.from('fotos');
const assinar = async (path) => (await checar(fotos().createSignedUrl(path, 3600))).signedUrl;
const buscarDia = (data) => checar(db.from('daily_entries').select('anotacao,foto_path')
  .eq('user_id', usuario).eq('data', data).maybeSingle());
const salvarDia = (campos) => checar(db.from('daily_entries').upsert(campos, { onConflict: 'user_id,data' }));

/* ---------- O meu dia ---------- */
const campoData = el('input', { type: 'date', ariaLabel: 'Dia' });
const campoNota = el('textarea', { maxLength: 2000, placeholder: 'Como foi o dia?', ariaLabel: 'Anotação do dia' });
const imagem = el('img', { alt: 'Foto do dia', hidden: true });
const arquivo = el('input', { type: 'file', accept: 'image/*', hidden: true });
const botaoFoto = el('button', { type: 'button' });
const botaoTirar = el('button', { type: 'button', textContent: 'Remover foto', hidden: true });
const aviso = el('p', { role: 'status' });
const editor = el('section', { className: 'diario' }, campoData, campoNota, imagem,
  el('div', { className: 'diario-acoes' }, botaoFoto, botaoTirar), arquivo, aviso);

let diaAberto = null;
let pedidoDia = 0;
let enviando = false;
let espera;
const rascunhos = new Map(); // data -> texto ainda não gravado
let filaNotas = Promise.resolve();

function gravarNotas() {
  clearTimeout(espera);
  filaNotas = filaNotas.then(async () => {
    for (const [data, texto] of rascunhos) {
      try {
        await salvarDia({ data, anotacao: texto.trim() || null });
        if (rascunhos.get(data) === texto) rascunhos.delete(data);
        aviso.textContent = '';
      } catch (e) {
        console.error(e); // o rascunho fica e é reenviado na próxima gravação
        aviso.textContent = 'Anotação não salva. Verifique a conexão.';
      }
    }
  });
}

campoNota.oninput = () => {
  rascunhos.set(diaAberto, campoNota.value);
  clearTimeout(espera);
  espera = setTimeout(gravarNotas, 800);
};
campoNota.onchange = gravarNotas;
document.addEventListener('visibilitychange', () => { if (document.hidden) gravarNotas(); });

async function mostrarFoto(path) {
  const data = diaAberto;
  botaoFoto.textContent = path ? 'Trocar foto' : 'Adicionar foto';
  botaoTirar.hidden = !path;
  imagem.hidden = true;
  if (!path) return;
  const url = await assinar(path);
  if (data !== diaAberto) return;
  imagem.src = url;
  imagem.hidden = false;
}

async function carregarDia() {
  const atual = ++pedidoDia;
  const data = diaAberto = campoData.value;
  campoNota.value = '';
  campoNota.disabled = botaoFoto.disabled = botaoTirar.disabled = true;
  aviso.textContent = '';
  mostrarFoto(null);
  if (!usuario) return;
  try {
    await filaNotas;
    const dia = await buscarDia(data);
    if (atual !== pedidoDia) return;
    campoNota.value = rascunhos.get(data) ?? dia?.anotacao ?? '';
    campoNota.disabled = false;
    botaoFoto.disabled = botaoTirar.disabled = enviando;
    await mostrarFoto(dia?.foto_path);
  } catch (e) {
    console.error(e);
    if (atual === pedidoDia) aviso.textContent = 'Não foi possível carregar a anotação e a foto.';
  }
}

// Reduz para no máximo 1600px em JPEG antes de enviar
async function comprimir(file) {
  const bitmap = await createImageBitmap(file);
  const escala = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const tela = el('canvas', { width: Math.round(bitmap.width * escala), height: Math.round(bitmap.height * escala) });
  tela.getContext('2d').drawImage(bitmap, 0, 0, tela.width, tela.height);
  return new Promise((ok, falha) => tela.toBlob((b) => b ? ok(b) : falha(new Error('Imagem inválida')), 'image/jpeg', 0.82));
}

// file nulo = remover
async function trocarFoto(file) {
  const data = diaAberto;
  enviando = true;
  botaoFoto.disabled = botaoTirar.disabled = true;
  aviso.textContent = file ? 'Enviando foto…' : 'Removendo foto…';
  try {
    const antiga = (await buscarDia(data))?.foto_path;
    const nova = file ? `${usuario}/${data}-${Date.now()}.jpg` : null;
    if (file) await checar(fotos().upload(nova, await comprimir(file), { contentType: 'image/jpeg' }));
    try {
      await salvarDia({ data, foto_path: nova });
    } catch (e) {
      if (nova) await fotos().remove([nova]); // não deixa arquivo órfão
      throw e;
    }
    if (antiga) await fotos().remove([antiga]);
    if (data === diaAberto) {
      aviso.textContent = '';
      await mostrarFoto(nova);
    }
  } catch (e) {
    console.error(e);
    if (data === diaAberto) aviso.textContent = 'Não foi possível atualizar a foto. Tente de novo.';
  } finally {
    enviando = false;
    botaoFoto.disabled = botaoTirar.disabled = campoNota.disabled;
  }
}

botaoFoto.onclick = () => arquivo.click();
botaoTirar.onclick = () => { if (confirm('Remover a foto deste dia?')) trocarFoto(null); };
arquivo.onchange = () => {
  const file = arquivo.files[0];
  arquivo.value = '';
  if (file) trocarFoto(file);
};

/* ---------- Lista e troca entre eu e a dupla ---------- */
const POR_PAGINA = 20;
const donos = el('div', { className: 'memorias-donos' });
const titulo = el('h2');
const listaMemorias = el('div', { className: 'memorias' });
const vazio = el('p');
const mais = el('button', { type: 'button', className: 'botao', textContent: 'Ver mais', hidden: true });
$('#diario').append(el('h1', { textContent: 'Diário' }), donos, editor,
  el('section', { className: 'memorias' }, titulo, listaMemorias, vazio, mais));

let dono = null;
let pessoas = [];
let pedidoMemorias = 0;

function desenharDonos() {
  const ordenadas = [...pessoas].sort((a, b) => (b.id === usuario) - (a.id === usuario));
  donos.replaceChildren(...ordenadas.map((p) => {
    const botao = el('button', {
      type: 'button',
      textContent: p.id === usuario ? 'Meu diário' : p.nome || 'Dupla',
      ariaPressed: String(p.id === dono),
    });
    botao.onclick = () => { gravarNotas(); dono = p.id; mostrar(); };
    return botao;
  }));
}

// Só o meu diário tem o editor; o da dupla é somente leitura
function mostrar() {
  const meu = dono === usuario;
  desenharDonos();
  editor.hidden = !meu;
  titulo.textContent = meu ? 'Outros dias' : 'Anotações e fotos';
  if (meu) carregarDia();
  carregarMemorias();
}

function abrirDia(data) {
  gravarNotas(); // grava o dia que está saindo
  campoData.value = data || iso(hoje());
  carregarDia();
  carregarMemorias();
}
campoData.onchange = () => abrirDia(campoData.value);

async function carregarMemorias(continuar = false) {
  const atual = ++pedidoMemorias;
  const inicio = continuar ? listaMemorias.children.length : 0;
  if (!continuar) listaMemorias.replaceChildren();
  mais.hidden = true;
  vazio.textContent = 'Carregando…';
  try {
    await filaNotas;
    let consulta = db.from('daily_entries').select('data,anotacao,foto_path')
      .eq('user_id', dono).or('anotacao.not.is.null,foto_path.not.is.null');
    if (dono === usuario) consulta = consulta.neq('data', campoData.value); // esse já está no editor
    const linhas = await checar(consulta
      .order('data', { ascending: false }).range(inicio, inicio + POR_PAGINA - 1));
    const caminhos = linhas.flatMap((l) => l.foto_path ?? []);
    const assinadas = caminhos.length ? await checar(fotos().createSignedUrls(caminhos, 3600)) : [];
    if (atual !== pedidoMemorias) return;
    const urls = new Map(assinadas.map((a) => [a.path, a.signedUrl]));
    listaMemorias.append(...linhas.map((l) => {
      const data = new Date(`${l.data}T00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
      const item = el('article', {}, el('small', { textContent: data }));
      const url = urls.get(l.foto_path);
      if (url) item.append(el('img', { src: url, alt: `Foto de ${data}`, loading: 'lazy' }));
      if (l.anotacao) item.append(el('p', { textContent: l.anotacao }));
      if (dono === usuario) {
        const editar = el('button', { type: 'button', textContent: 'Editar' });
        editar.onclick = () => { abrirDia(l.data); scrollTo(0, 0); };
        item.append(editar);
      }
      return item;
    }));
    vazio.textContent = listaMemorias.children.length ? '' : 'Nenhuma anotação ou foto ainda.';
    mais.hidden = linhas.length < POR_PAGINA;
  } catch (e) {
    console.error(e);
    if (atual !== pedidoMemorias) return;
    vazio.textContent = 'Não foi possível carregar. Toque em Diário para tentar de novo.';
  }
}

mais.onclick = () => carregarMemorias(true);
// Grava o que estiver pendente ao trocar de aba
$$('nav button').forEach((b) => b.addEventListener('click', gravarNotas));
$('nav [data-tela=diario]').addEventListener('click', async () => {
  campoData.max = campoData.value = iso(hoje());
  try {
    pessoas = await checar(db.from('profiles').select('id,nome')); // o RLS devolve eu e a dupla
  } catch (e) {
    console.error(e);
  }
  dono ??= usuario;
  mostrar();
});
