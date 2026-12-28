// Auto Chat - atendimento automático pelo WhatsApp e Instagram.
// Telas: Conversas (js/conversas.js), Agendamentos feitos pelo robô, Equipe e Configurações.
// O acesso de cada funcionário é definido pelo administrador e verificado também pelo banco.

/* ---------- Utilitários ---------- */
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => Array.from(raiz.querySelectorAll(sel));

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const normalizar = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const digitos = (s) => String(s || '').replace(/\D/g, '');
function isoData(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function hojeISO() {
  return isoData(new Date());
}
function somarDias(iso, dias) {
  const [a, m, d] = iso.split('-').map(Number);
  return isoData(new Date(a, m - 1, d + Number(dias || 0)));
}
function dataBR(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}
function dataHoraBR(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}
function lerForm(form) {
  const obj = {};
  new FormData(form).forEach((v, k) => (obj[k] = typeof v === 'string' ? v.trim() : v));
  $$('input[type=checkbox]', form).forEach((cb) => (obj[cb.name] = cb.checked));
  return obj;
}
function campo(rotulo, nome, valor = '', tipo = 'text', extra = '') {
  const cls = extra.includes('full') ? 'full' : '';
  if (tipo === 'textarea') {
    return `<label class="${cls}">${rotulo}<textarea name="${nome}">${esc(valor)}</textarea></label>`;
  }
  const attrs = extra.replace('full', '');
  return `<label class="${cls}">${rotulo}<input type="${tipo}" name="${nome}" value="${esc(valor)}" ${attrs}></label>`;
}
function avisar(msg, tipo = 'ok', duracao) {
  const el = $('#aviso-flutuante');
  el.textContent = msg;
  el.className = tipo;
  el.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => (el.hidden = true), duracao || (tipo === 'erro' ? 6000 : 2500));
}
// Executa uma ação assíncrona de um formulário, travando o botão enquanto salva.
async function enviando(botao, acao) {
  const texto = botao.textContent;
  botao.disabled = true;
  botao.textContent = 'Salvando...';
  try {
    await acao();
  } catch (e) {
    avisar(e.message || String(e), 'erro');
  } finally {
    botao.disabled = false;
    botao.textContent = texto;
  }
}

/* ---------- Ícones (SVG) ---------- */
const ICONES = {
  conversas: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z"/>',
  agendamentos: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  equipe: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  config: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  senha: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
};
const icone = (nome) => `<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome]}</svg>`;

/* ---------- Modal ---------- */
function abrirModal(titulo, html, aoMontar) {
  $('#modal-titulo').textContent = titulo;
  $('#modal-corpo').innerHTML = html;
  $('#modal').hidden = false;
  if (aoMontar) aoMontar($('#modal-corpo'));
  const primeiro = $('#modal-corpo input:not([type=checkbox]):not([disabled]), #modal-corpo select');
  if (primeiro) primeiro.focus();
}
function fecharModal() {
  $('#modal').hidden = true;
  $('#modal-corpo').innerHTML = '';
}
$('#modal-fechar').addEventListener('click', fecharModal);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') fecharModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) fecharModal(); });

/* ---------- Menu e roteamento ---------- */
// modulo: permissão exigida ('admin' = só administrador)
const ROTAS = [
  { rota: 'conversas', titulo: 'Conversas', modulo: 'conversas', fn: conversas },
  { rota: 'agendamentos', titulo: 'Agendamentos', modulo: 'agenda', fn: agendamentos },
  { rota: 'equipe', titulo: 'Equipe', modulo: 'admin', fn: equipe },
  { rota: 'config', titulo: 'Configurações', modulo: 'admin', fn: configuracoes },
];
function rotaPermitida(r) {
  if (r.modulo === 'admin') return Boolean(DB.perfil() && DB.perfil().admin);
  return DB.pode(r.modulo);
}
let rotaAtiva = (() => {
  try { return sessionStorage.getItem('autochat-rota') || 'conversas'; } catch { return 'conversas'; }
})();
function rotaAtual() {
  return rotaAtiva;
}
function irPara(rota) {
  rotaAtiva = rota;
  try { sessionStorage.setItem('autochat-rota', rota); } catch { /* sem armazenamento */ }
  history.pushState({ rota }, '', location.pathname + location.search);
  render();
}
function render() {
  const permitidas = ROTAS.filter(rotaPermitida);
  const r = permitidas.find((x) => x.rota === rotaAtiva) || permitidas[0];
  $$('.menu a').forEach((a) => a.classList.toggle('ativo', Boolean(r) && a.dataset.rota === r.rota));
  $('#menu').classList.remove('aberto');
  window.scrollTo(0, 0);
  if (!r) {
    $('#view').innerHTML = '<div class="cartao"><p>Você ainda não tem acesso a nenhuma área. Peça ao administrador para liberar em "Equipe".</p></div>';
    return;
  }
  r.fn($('#view'));
}
window.addEventListener('popstate', (e) => {
  if ($('#app').hidden || !e.state || !e.state.rota) return;
  rotaAtiva = e.state.rota;
  render();
});
function montarMenu() {
  const p = DB.perfil();
  $('#menu-links').innerHTML = ROTAS.filter(rotaPermitida)
    .map((r) => `<a href="#" data-rota="${r.rota}">${icone(r.rota)}<span>${r.titulo}</span></a>`).join('');
  $('#menu-btn').innerHTML = icone('menu');
  $('#perfil').innerHTML = `
    <div class="perfil-txt"><b>${esc(p.nome || p.email)}</b><small>${p.admin ? 'Administrador' : 'Funcionário'}</small></div>
    <button class="btn sec peq" id="perfil-senha" title="Alterar senha">${icone('senha')}</button>
    <button class="btn sec peq" id="perfil-sair" title="Sair">${icone('sair')}</button>`;
  $('#perfil-senha').addEventListener('click', formMinhaSenha);
  $('#perfil-sair').addEventListener('click', sair);
}
$('#menu').addEventListener('click', (e) => {
  const a = e.target.closest('a[data-rota]');
  if (!a) return;
  e.preventDefault();
  irPara(a.dataset.rota);
});
$('#menu-btn').addEventListener('click', () => $('#menu').classList.toggle('aberto'));

function formMinhaSenha() {
  abrirModal('Alterar minha senha', `
    <form class="form">
      ${campo('Nova senha (mínimo 6 caracteres)', 'senha', '', 'password', 'required minlength="6" autocomplete="new-password"')}
      ${campo('Repita a nova senha', 'senha2', '', 'password', 'required minlength="6" autocomplete="new-password"')}
      <div class="form-acoes"><button type="button" class="btn sec" data-cancelar>Cancelar</button><button class="btn">Salvar</button></div>
    </form>`, (raiz) => {
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    $('form', raiz).addEventListener('submit', (e) => {
      e.preventDefault();
      const d = lerForm(e.target);
      if (d.senha !== d.senha2) { avisar('As senhas não são iguais.', 'erro'); return; }
      enviando($('button:not([data-cancelar])', raiz), async () => {
        await DB.alterarMinhaSenha(d.senha);
        fecharModal();
        avisar('Senha alterada.');
      });
    });
  });
}

/* =====================================================================
   AGENDAMENTOS FEITOS PELO ROBÔ
   ===================================================================== */
const STATUS_AG = { agendado: ['Agendado', 'azul'], concluido: ['Concluído', 'verde'], cancelado: ['Cancelado', 'cinza'] };
const estadoAg = { filtro: 'proximos' };

async function agendamentos(el) {
  el.innerHTML = `
    <div class="cabecalho"><h2>Agendamentos do robô</h2></div>
    <p class="ajuda">Pedidos de agendamento feitos pelos clientes no WhatsApp e no Instagram. Confirme o horário com o cliente
      pela conversa. Cancelar libera a vaga para o robô oferecer de novo.</p>
    <div class="abas" id="ag-filtros">
      <button class="aba ${estadoAg.filtro === 'proximos' ? 'ativa' : ''}" data-filtro="proximos">Próximos</button>
      <button class="aba ${estadoAg.filtro === 'passados' ? 'ativa' : ''}" data-filtro="passados">Últimos 60 dias</button>
    </div>
    <div class="cartao" style="padding:0" id="ag-lista"><div class="vazio">Carregando...</div></div>`;
  $('#ag-filtros', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-filtro]');
    if (b) { estadoAg.filtro = b.dataset.filtro; agendamentos(el); }
  });
  const hoje = hojeISO();
  let lista;
  try {
    lista = await DB.listarAgendamentos(estadoAg.filtro === 'proximos' ? hoje : somarDias(hoje, -60));
    await DB.carregarClientes(lista.map((a) => a.clienteId));
  } catch (e) {
    $('#ag-lista', el).innerHTML = `<div class="vazio">${e.semTabela ? 'Falta rodar o arquivo supabase/schema.sql no Supabase.' : esc(e.message)}</div>`;
    return;
  }
  if (rotaAtual() !== 'agendamentos' || !$('#ag-lista', el)) return;
  lista = estadoAg.filtro === 'proximos'
    ? lista.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
    : lista.filter((a) => a.data < hoje).sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora));
  $('#ag-lista', el).innerHTML = lista.length ? `<div class="tabela-wrap"><table><thead><tr>
      <th>Data</th><th>Período</th><th>Cliente</th><th>Serviço</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
    ${lista.map((a) => {
      const cli = DB.cliente(a.clienteId) || {};
      const [rot, cor] = STATUS_AG[a.status] || [a.status, 'cinza'];
      const endereco = (String(a.obs || '').match(/Endereço: (.*)/) || [])[1] || cli.endereco || '';
      return `<tr>
        <td>${dataBR(a.data)}</td><td>${(a.hora || '') < '12:00' ? 'Manhã' : 'Tarde'} <small class="suave">(${esc(a.hora)})</small></td>
        <td><b>${esc(cli.nome || '—')}</b><br><small class="suave">${esc([cli.telefone, endereco].filter(Boolean).join(' · '))}</small></td>
        <td>${esc(a.servico)}</td><td><span class="tag ${cor}">${rot}</span></td>
        <td><div class="acoes">
          ${a.conversaId && DB.pode('conversas') ? `<button class="btn sec peq" data-ag="conversa" data-id="${a.id}">Conversa</button>` : ''}
          ${a.status === 'agendado' ? `<button class="btn peq" data-ag="concluido" data-id="${a.id}">Concluir</button>
            <button class="btn sec peq" data-ag="cancelado" data-id="${a.id}">Cancelar</button>` : ''}
        </div></td></tr>`;
    }).join('')}</tbody></table></div>`
    : `<div class="vazio">${estadoAg.filtro === 'proximos' ? 'Nenhum agendamento pelo robô daqui para frente.' : 'Nenhum agendamento pelo robô nos últimos 60 dias.'}</div>`;
  $('#ag-lista', el).addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ag]');
    if (!b) return;
    const a = lista.find((x) => x.id === b.dataset.id);
    if (b.dataset.ag === 'conversa') { abrirConversaDe(a.conversaId); return; }
    if (b.dataset.ag === 'cancelado' && !confirm('Cancelar este agendamento? A vaga volta a ser oferecida pelo robô.')) return;
    try {
      await DB.atualizarAgendamento(a, { status: b.dataset.ag });
      avisar(b.dataset.ag === 'concluido' ? 'Agendamento concluído.' : 'Agendamento cancelado.');
    } catch (err) {
      avisar(err.message, 'erro');
    }
    agendamentos(el);
  });
}

/* =====================================================================
   EQUIPE (somente administrador)
   ===================================================================== */
function tagsAcesso(p) {
  if (p.admin) return '<span class="tag laranja">Acesso total</span>';
  const nomes = DB.MODULOS.filter(([m]) => (p.permissoes || []).includes(m)).map(([, r]) => `<span class="tag cinza">${r}</span>`);
  return nomes.length ? nomes.join(' ') : '<span class="tag vermelho">Nenhum</span>';
}

async function equipe(el) {
  el.innerHTML = `
    <div class="cabecalho"><h2>Equipe</h2><button class="btn" id="novo">+ Novo funcionário</button></div>
    <p class="ajuda">Quem pode entrar no Auto Chat e o que cada um vê. Quem não tem acesso a uma área não a vê no menu e também
      é bloqueado pelo banco de dados.</p>
    <div class="cartao" style="padding:0" id="lista"><div class="vazio">Carregando...</div></div>`;
  $('#novo', el).addEventListener('click', () => formFuncionario(null, () => equipe(el)));
  let lista;
  try {
    lista = await DB.listarFuncionarios();
  } catch (e) {
    $('#lista', el).innerHTML = `<div class="vazio">${esc(e.message)}</div>`;
    return;
  }
  if (rotaAtual() !== 'equipe' || !$('#lista', el)) return;
  const eu = DB.perfil().id;
  $('#lista', el).innerHTML = `<div class="tabela-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Acesso</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
    ${lista.map((p) => `<tr><td><b>${esc(p.nome || '—')}</b>${p.id === eu ? ' <span class="tag azul">você</span>' : ''}</td><td>${esc(p.email)}</td>
      <td>${tagsAcesso(p)}</td>
      <td>${p.ativo ? '<span class="tag verde">Ativo</span>' : '<span class="tag amarelo">Bloqueado</span>'}</td>
      <td><button class="btn sec peq" data-id="${p.id}">Editar acesso</button></td></tr>`).join('')}
  </tbody></table></div>`;
  $('#lista', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (b) formFuncionario(lista.find((p) => p.id === b.dataset.id), () => equipe(el));
  });
}

function formFuncionario(p, aoSalvar) {
  const novo = !p;
  const f = p || { admin: false, ativo: true, permissoes: ['conversas', 'agenda'] };
  const euMesmo = !novo && p.id === DB.perfil().id;
  abrirModal(novo ? 'Novo funcionário' : 'Editar acesso', `
    <form class="form">
      ${campo('Nome', 'nome', f.nome, 'text', 'required')}
      ${novo ? campo('E-mail (login)', 'email', '', 'email', 'required') : `<label>E-mail (login)<input value="${esc(f.email)}" disabled></label>`}
      ${novo ? campo('Senha inicial (mínimo 6 caracteres)', 'senha', '', 'text', 'required minlength="6"') : ''}
      <div class="full permissoes">
        <label class="check"><input type="checkbox" name="ativo" ${f.ativo ? 'checked' : ''} ${euMesmo ? 'disabled' : ''}> Pode entrar no sistema</label>
        <label class="check"><input type="checkbox" name="admin" ${f.admin ? 'checked' : ''} ${euMesmo ? 'disabled' : ''}> Administrador (acesso total, equipe e configurações)</label>
        <div class="grade-perm">
          ${DB.MODULOS.map(([m, r]) => `<label class="check"><input type="checkbox" name="perm_${m}" ${(f.permissoes || []).includes(m) ? 'checked' : ''}> ${r}</label>`).join('')}
        </div>
      </div>
      <div class="form-acoes">
        ${!novo ? '<button type="button" class="btn sec" id="reset-senha">Enviar e-mail para trocar senha</button>' : ''}
        <button type="button" class="btn sec" data-cancelar>Cancelar</button><button class="btn">Salvar</button></div>
    </form>`, (raiz) => {
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    if (!novo) {
      $('#reset-senha', raiz).addEventListener('click', (e) => enviando(e.target, async () => {
        await DB.enviarRedefinicaoSenha(f.email);
        avisar('E-mail para trocar a senha enviado.');
      }));
    }
    $('form', raiz).addEventListener('submit', (e) => {
      e.preventDefault();
      const d = lerForm(e.target);
      // Mantém as áreas do sistema da Berbert que o Auto Chat não mostra.
      const nossas = DB.MODULOS.map(([m]) => m);
      const permissoes = (f.permissoes || []).filter((m) => !nossas.includes(m)).concat(nossas.filter((m) => d['perm_' + m]));
      enviando($('.form-acoes button:last-child', raiz), async () => {
        if (novo) await DB.criarFuncionario({ nome: d.nome, email: d.email, senha: d.senha, admin: d.admin, permissoes });
        else await DB.atualizarFuncionario(p.id, euMesmo ? { nome: d.nome, permissoes } : { nome: d.nome, admin: d.admin, ativo: d.ativo, permissoes });
        fecharModal();
        avisar('Acesso salvo.');
        if (euMesmo) montarMenu();
        aoSalvar();
      });
    });
  });
}

/* =====================================================================
   CONFIGURAÇÕES (somente administrador)
   ===================================================================== */
function configuracoes(el) {
  el.innerHTML = `<div class="cabecalho"><h2>Configurações</h2></div>${cartaoConfigRobo()}`;
  ligarConfigRobo(el);
}

/* =====================================================================
   INICIALIZAÇÃO E LOGIN
   ===================================================================== */
function mostrarTela(id) {
  ['carregando', 'tela-login', 'tela-aviso', 'app'].forEach((t) => ($('#' + t).hidden = t !== id));
}
function mostrarAviso(html) {
  $('#aviso-texto').innerHTML = html;
  mostrarTela('tela-aviso');
}

async function entrarNoApp(perfil) {
  if (!perfil) { mostrarTela('tela-login'); return; }
  if (!perfil.ativo) {
    mostrarAviso(`<p>Olá${perfil.nome ? ', ' + esc(perfil.nome) : ''}! Seu acesso ainda não foi liberado.</p>
      <p class="ajuda">Peça ao administrador para liberar o seu login na tela "Equipe".</p>
      <button class="btn" id="aviso-sair">Voltar</button>`);
    $('#aviso-sair').addEventListener('click', async () => { await DB.sair(); mostrarTela('tela-login'); });
    return;
  }
  mostrarTela('carregando');
  await DB.carregarConfig();
  montarMenu();
  mostrarTela('app');
  history.replaceState({ rota: rotaAtiva }, '', location.pathname + location.search);
  render();
  atualizarSeloConversas();
}

$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = lerForm(e.target);
  const erro = $('#login-erro');
  const botao = $('button', e.target);
  erro.hidden = true;
  botao.disabled = true;
  botao.textContent = 'Entrando...';
  try {
    const perfil = await DB.entrar(d.email, d.senha);
    e.target.reset();
    await entrarNoApp(perfil);
  } catch (err) {
    erro.textContent = err.semTabela ? 'O banco de dados ainda não foi preparado: rode o arquivo supabase/schema.sql no Supabase.' : DB.traduzirErro(err);
    erro.hidden = false;
    mostrarTela('tela-login');
  } finally {
    botao.disabled = false;
    botao.textContent = 'Entrar';
  }
});

async function sair() {
  await DB.sair();
  rotaAtiva = 'conversas';
  try { sessionStorage.removeItem('autochat-rota'); } catch { /* sem armazenamento */ }
  history.replaceState(null, '', location.pathname + location.search);
  mostrarTela('tela-login');
}

(async () => {
  if (!DB.configurado()) {
    mostrarAviso(`<h3>Banco de dados não configurado</h3>
      <p class="ajuda">Preencha o endereço e a chave do Supabase no arquivo <code>js/config.js</code>.
      O passo a passo completo está no README.</p>`);
    return;
  }
  try {
    await entrarNoApp(await DB.iniciar());
  } catch (e) {
    mostrarAviso(`<p>Não foi possível conectar ao banco de dados.</p>
      <p class="ajuda">${e.semTabela ? 'Falta rodar o arquivo supabase/schema.sql no SQL Editor do Supabase.' : esc(DB.traduzirErro(e))}</p>
      <button class="btn" id="tentar">Tentar novamente</button>`);
    $('#tentar').addEventListener('click', () => location.reload());
  }
})();
