const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Único lugar que decide o que aparece: login ou app
function aplicarSessao(sessao) {
  $('#login').hidden = !!sessao;
  $('#app').hidden = !sessao;
}

db.auth.onAuthStateChange((evento, sessao) => {
  // Recarrega ao sair para não deixar dados do usuário anterior na tela
  if (evento === 'SIGNED_OUT') return location.reload();
  aplicarSessao(sessao);
});

$('#form-login').onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target;
  const botao = form.querySelector('button');
  const erro = $('#erro-login');
  botao.disabled = true;
  erro.textContent = '';
  const { error } = await db.auth.signInWithPassword({
    email: form.email.value.trim(),
    password: form.senha.value,
  });
  botao.disabled = false;
    if (error) {
    console.error(error.status, error.code, error.message);
    erro.textContent = `Não foi possível entrar: ${error.code ?? error.message} (${error.status ?? 'sem resposta'})`;
    return;
  }
  form.reset();
};

$('#sair').onclick = () => db.auth.signOut({ scope: 'local' });
