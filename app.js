const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

// Função, e não constante: o app instalado pode ficar aberto depois da meia-noite
const hoje = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
let selecionado = hoje();
let usuario = null;
let habitos = [];
let categorias = [];
let registros = [];
let pedido = 0;

const somarDias = (data, n) => {
  const d = new Date(data);
  d.setDate(d.getDate() + Number(n));
  return d;
};
const curta = (d) => d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
const iso = (d) => d.toLocaleDateString('en-CA'); // AAAA-MM-DD no fuso local
const diaSemana = (d) => ((d.getDay() + 6) % 7) + 1; // 1 = segunda
const segunda = (d) => somarDias(d, 1 - diaSemana(d));
const NOMES = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

const el = (tag, props = {}, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
};

/* ---------- Interface criada pelo app ---------- */
document.head.append(el('style', { textContent: `
.linha{display:flex;align-items:center;border-bottom:1px solid var(--linha)}
.linha label{flex:1;border:0;min-width:0;overflow-wrap:anywhere}
.linha small{margin-left:auto;color:var(--suave)}
.icone{min-width:44px;height:44px;color:var(--suave)}
.acoes{display:flex;gap:12px;margin-top:24px}
dialog{margin:auto;width:min(360px,calc(100% - 32px));padding:20px;border:1px solid var(--linha);border-radius:20px;background:var(--superficie);color:var(--texto)}
dialog::backdrop{background:#000a}
dialog form{display:grid;gap:14px}
dialog label{display:block;border:0;min-height:0}
dialog input:not([type=checkbox]),dialog select{appearance:auto;display:block;width:100%;height:44px;padding:0 12px;border:1px solid var(--linha);border-radius:12px;background:var(--fundo);color:var(--texto);font:inherit}
dialog fieldset{border:0;display:flex;flex-wrap:wrap;gap:4px 14px}
dialog fieldset label{display:flex;gap:6px;min-height:36px}` }));

$$('#inicio .categoria').forEach((s) => s.remove());
$('.progresso span').hidden = true; // a sequência ainda não é calculada
const lista = el('div');
const erro = el('p', { role: 'alert' });
const novo = el('button', { className: 'botao', textContent: 'Novo hábito', style: 'flex:1' });
$('#inicio').append(erro, lista, el('div', { className: 'acoes' }, novo));

const dialogo = el('dialog');
dialogo.innerHTML = `<form>
  <label>Nome<input name="nome" required maxlength="80"></label>
  <label>Categoria<select name="categoria"></select></label>
  <label id="campo-nova">Nova categoria<input name="nova" maxlength="40"></label>
  <label>Tipo<select name="tipo"><option value="diario">Dias fixos</option><option value="semanal">Meta semanal</option></select></label>
  <fieldset id="campo-dias">${NOMES.map((n, i) => `<label><input type="checkbox" name="dia" value="${i + 1}">${n}</label>`).join('')}</fieldset>
  <label id="campo-meta">Vezes por semana<input name="meta" type="number" min="1" max="7"></label>
  <p id="escopo"></p>
  <p id="erro-habito" role="alert"></p>
  <button class="botao">Salvar</button>
  <button type="button" id="remover">Remover hábito</button>
  <button type="button" id="renomear">Renomear categoria</button>
  <button type="button" id="cancelar">Cancelar</button>
</form>`;
document.body.append(dialogo);
const form = dialogo.querySelector('form');

/* ---------- Regra de histórico ---------- */
// Dia (ou semana) passado: muda só ele. Atual ou futuro: muda de hoje em diante.
function intervalo(tipo) {
  const unidade = tipo === 'semanal' ? segunda : (d) => d;
  const sel = unidade(selecionado);
  const atual = unidade(hoje());
  if (sel >= atual) return { de: iso(atual), ate: null };
  return { de: iso(sel), ate: iso(tipo === 'semanal' ? somarDias(sel, 6) : sel) };
}

const valeEm = (h, data) => h.inicio <= data && (!h.fim || h.fim >= data);

/* ---------- Dados ---------- */
async function checar(consulta) {
  const { data, error } = await consulta;
  if (error) throw error;
  return data;
}

async function carregar() {
  if (!usuario) return;
  const atual = ++pedido;
  const ini = segunda(selecionado);
  try {
    const dados = await Promise.all([
      checar(db.from('habits').select('*').eq('user_id', usuario).order('nome')),
      checar(db.from('categories').select('*').eq('user_id', usuario).order('ordem').order('nome')),
      checar(db.from('habit_logs').select('*').eq('user_id', usuario)
        .gte('data', iso(ini)).lte('data', iso(somarDias(ini, 6)))),
    ]);
    if (atual !== pedido) return; // o usuário já mudou de dia
    [habitos, categorias, registros] = dados;
    pendentes.forEach(aplicar); // marcações ainda não gravadas
    erro.textContent = '';
    desenharHabitos();
  } catch (e) {
    console.error(e);
    if (atual === pedido) erro.textContent = 'Não foi possível carregar os hábitos. Verifique a conexão.';
  }
}

/* ---------- Tela ---------- */
function habitosDoDia() {
  const data = iso(selecionado);
  const ini = iso(segunda(selecionado));
  const fim = iso(somarDias(segunda(selecionado), 6));
  return habitos.flatMap((h) => {
    const log = registros.find((r) => r.habit_id === h.id && r.data === data);
    const semanal = h.tipo === 'semanal';
    const aparece = semanal
      // uma versão encerrada antes de começar (fim < inicio) não aparece
      ? h.inicio <= fim && (!h.fim || (h.fim >= ini && h.fim >= h.inicio))
      : valeEm(h, data) && h.dias_semana.includes(diaSemana(selecionado));
    if (!aparece || log?.removido) return [];
    const vezes = registros.filter((r) => r.habit_id === h.id && r.concluido).length;
    return [{ ...h, feito: !!log?.concluido, vezes }];
  });
}

function atualizarProgresso(itens) {
  const diarios = itens.filter((h) => h.tipo === 'diario');
  const total = diarios.length;
  const feitos = diarios.filter((h) => h.feito).length;
  const pct = total ? Math.round((feitos / total) * 100) : 0;
  const faltam = Math.max(0, Math.ceil(total * 0.8) - feitos);
  $('#pct').textContent = total ? `${pct}%` : '—';
  $('#preenchimento').style.width = `${pct}%`;
  $('.barra').setAttribute('aria-valuenow', pct);
  $('.progresso').classList.toggle('atingiu', total > 0 && !faltam);
  $('#aviso').textContent = !total ? 'Nenhum hábito diário neste dia.'
    : faltam ? `${faltam === 1 ? 'Falta 1 hábito' : `Faltam ${faltam} hábitos`} para chegar aos 80%.`
    : 'Meta de 80% atingida.';
}

function desenharHabitos() {
  const itens = habitosDoDia();
  const grupos = [...categorias, { id: null, nome: 'Sem categoria' }];
  lista.replaceChildren(...grupos.flatMap((c) => {
    const doGrupo = itens.filter((h) => h.category_id === c.id);
    if (!doGrupo.length) return [];
    return [el('section', { className: 'categoria' }, el('h2', { textContent: c.nome }),
      ...doGrupo.map((h) => {
        const caixa = el('input', { type: 'checkbox', checked: h.feito });
        caixa.dataset.id = h.id;
        caixa.onchange = () => marcar(h.id, caixa.checked);
        const rotulo = el('label', {}, caixa, el('span', { textContent: h.nome }));
        if (h.tipo === 'semanal') rotulo.append(el('small', { textContent: `${h.vezes}/${h.meta} na semana` }));
        const editar = el('button', { className: 'icone', textContent: '⋯', ariaLabel: `Editar ${h.nome}` });
        editar.onclick = () => abrir(h);
        return el('div', { className: 'linha' }, rotulo, editar);
      }))];
  }));
  atualizarProgresso(itens);
}

// A tela muda na hora; a gravação segue em segundo plano, na ordem dos cliques
const pendentes = new Map();
let fila = Promise.resolve();

function aplicar(registro) {
  const atual = registros.find((r) => r.habit_id === registro.habit_id && r.data === registro.data);
  if (atual) Object.assign(atual, registro);
  else registros.push({ ...registro });
}

function redesenharMarcacao(id) {
  desenharHabitos();
  lista.querySelector(`input[data-id="${id}"]`)?.focus({ preventScroll: true });
}

function marcar(id, concluido) {
  const registro = { habit_id: id, data: iso(selecionado), concluido };
  const chave = `${id}|${registro.data}`;
  pendentes.set(chave, registro);
  aplicar(registro);
  erro.textContent = '';
  redesenharMarcacao(id);

  fila = fila.then(async () => {
    try {
      await checar(db.from('habit_logs').upsert(registro, { onConflict: 'habit_id,data' }));
      if (pendentes.get(chave) === registro) pendentes.delete(chave);
    } catch (e) {
      console.error(e);
      if (pendentes.get(chave) !== registro) return; // há um clique mais novo na fila
      pendentes.delete(chave);
      // só desfaz na tela se a semana desse registro ainda estiver aberta
      if (registro.data >= iso(segunda(selecionado)) && registro.data <= iso(somarDias(segunda(selecionado), 6))) {
        aplicar({ ...registro, concluido: !concluido });
        redesenharMarcacao(id);
      }
      erro.textContent = 'Não foi possível salvar. Tente de novo.';
    }
  });
}

/* ---------- Criar, editar, remover ---------- */
let editando = null;

function ajustarCampos() {
  const semanal = form.tipo.value === 'semanal';
  const cat = form.categoria.value;
  $('#campo-dias').hidden = semanal;
  $('#campo-meta').hidden = !semanal;
  $('#campo-nova').hidden = cat !== 'nova';
  form.nova.required = cat === 'nova';
  $('#renomear').hidden = !cat || cat === 'nova';
  const { de, ate } = intervalo(form.tipo.value);
  const br = (s) => curta(new Date(`${s}T00:00`));
  $('#escopo').textContent = !ate ? (semanal ? 'Vale desta semana em diante.' : 'Vale de hoje em diante.')
    : semanal ? `Vale só para a semana de ${br(de)}.` : `Vale só para ${br(de)}.`;
}

function opcoesCategoria(valor) {
  form.categoria.replaceChildren(
    new Option('Sem categoria', ''),
    ...categorias.map((c) => new Option(c.nome, c.id)),
    new Option('Criar categoria…', 'nova'));
  form.categoria.value = valor;
}

function abrir(h) {
  editando = h;
  form.reset();
  $('#erro-habito').textContent = '';
  opcoesCategoria(h?.category_id ?? '');
  form.nome.value = h?.nome ?? '';
  form.tipo.value = h?.tipo ?? 'diario';
  form.tipo.disabled = !!h; // evita misturar a regra de dia com a de semana
  form.meta.value = h?.meta ?? 3;
  const dias = h?.dias_semana ?? [1, 2, 3, 4, 5, 6, 7];
  form.querySelectorAll('[name=dia]').forEach((c) => c.checked = dias.includes(Number(c.value)));
  $('#remover').hidden = !h;
  ajustarCampos();
  dialogo.showModal();
}

async function executar(acao) {
  const botoes = form.querySelectorAll('button');
  botoes.forEach((b) => b.disabled = true);
  try {
    await fila; // grava as marcações antes de alterar o hábito
    await acao();
    dialogo.close();
    await carregar();
  } catch (e) {
    console.error(e);
    $('#erro-habito').textContent = 'Não foi possível salvar. Tente de novo.';
  } finally {
    botoes.forEach((b) => b.disabled = false);
  }
}

form.onsubmit = (e) => {
  e.preventDefault();
  const tipo = form.tipo.value;
  const dias = [...form.querySelectorAll('[name=dia]:checked')].map((c) => Number(c.value));
  if (tipo === 'diario' && !dias.length) {
    $('#erro-habito').textContent = 'Escolha pelo menos um dia.';
    return;
  }
  executar(async () => {
    let category_id = form.categoria.value || null;
    if (category_id === 'nova') {
      const criada = await checar(db.from('categories')
        .insert({ nome: form.nova.value.trim() }).select().single());
      categorias.push(criada);
      opcoesCategoria(criada.id); // não duplica se o próximo passo falhar
      category_id = criada.id;
    }
    const habito = {
      nome: form.nome.value.trim(), tipo, category_id,
      dias_semana: tipo === 'diario' ? dias : [1, 2, 3, 4, 5, 6, 7],
      meta: tipo === 'semanal' ? Number(form.meta.value || 1) : 1,
    };
    const { de, ate } = intervalo(tipo);
    await checar(editando
      ? db.rpc('alterar_habito', { p_id: editando.id, p_de: de, p_ate: ate, p_novo: habito })
      : db.from('habits').insert({ ...habito, inicio: de, fim: ate }));
  });
};

$('#remover').onclick = () => {
  if (!confirm(`Remover "${editando.nome}"? ${$('#escopo').textContent}`)) return;
  const { de, ate } = intervalo(editando.tipo);
  executar(() => checar(db.rpc('alterar_habito', { p_id: editando.id, p_de: de, p_ate: ate })));
};
// O nome da categoria é só um rótulo: renomear vale também para o histórico
$('#renomear').onclick = () => {
  const id = form.categoria.value;
  const nome = prompt('Novo nome da categoria (vale também para dias passados):',
    categorias.find((c) => c.id === id).nome)?.trim();
  if (nome) executar(() => checar(db.from('categories').update({ nome }).eq('id', id)));
};
$('#cancelar').onclick = () => dialogo.close();
form.tipo.onchange = form.categoria.onchange = ajustarCampos;
novo.onclick = () => abrir(null);

/* ---------- Semana e navegação ---------- */
function desenharSemana() {
  // A semana começa na segunda-feira
  const inicio = segunda(selecionado);
  $('#periodo').textContent = `${curta(inicio)} a ${curta(somarDias(inicio, 6))}`;
  $('#dias').replaceChildren(...NOMES.map((nome, i) => {
    const data = somarDias(inicio, i);
    const botao = document.createElement('button');
    botao.innerHTML = `${nome}<b>${data.getDate()}</b>`;
    botao.setAttribute('aria-pressed', data.getTime() === selecionado.getTime());
    if (data.getTime() === hoje().getTime()) botao.className = 'hoje';
    botao.onclick = () => selecionar(data);
    return botao;
  }));
}

function selecionar(data) {
  selecionado = data;
  desenharSemana();
  // Limpa antes de buscar para não marcar um hábito no dia errado
  lista.replaceChildren();
  atualizarProgresso([]);
  $('#aviso').textContent = 'Carregando…';
  carregar();
}

$$('[data-semana]').forEach((b) => b.onclick = () => selecionar(somarDias(selecionado, 7 * b.dataset.semana)));

$$('nav button').forEach((botao) => botao.onclick = () => {
  $$('.tela').forEach((t) => t.hidden = t.id !== botao.dataset.tela);
  $$('nav button').forEach((b) => b.removeAttribute('aria-current'));
  botao.setAttribute('aria-current', 'page');
});

// "db" é criado em auth.js, que carrega depois deste arquivo
document.addEventListener('DOMContentLoaded', () => {
  db.auth.onAuthStateChange((_, sessao) => {
    const id = sessao?.user.id ?? null;
    if (id === usuario) return;
    usuario = id;
    // fora do callback: consultar o Supabase dentro dele pode travar
    setTimeout(() => selecionar(selecionado));
  });
});

desenharSemana();
atualizarProgresso([]);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
