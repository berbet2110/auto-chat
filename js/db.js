// Camada de dados: login dos funcionários e acesso ao banco (Supabase).
// As conversas, mensagens e agendamentos são buscados quando a tela precisa;
// os nomes dos clientes ficam guardados em memória depois da primeira busca.
const DB = (() => {
  // Áreas que o Auto Chat usa. O banco pode ter outras (do sistema da Berbert), que são preservadas.
  const MODULOS = [
    ['conversas', 'Conversas'],
    ['agenda', 'Agendamentos'],
  ];

  let sb = null;
  let perfil = null;
  let usuario = null;
  let robo = {};    // configuração do robô (config 'robo')
  let empresa = {}; // dados da empresa (config 'empresa', compartilhada com o sistema da Berbert)
  const clientes = new Map(); // id -> dados do cliente

  function configurado() {
    const c = window.AUTOCHAT_CONFIG || {};
    return Boolean(c.supabaseUrl && c.supabaseAnonKey);
  }
  function traduzirErro(e) {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(m)) return 'E-mail ainda não confirmado. Desative a confirmação de e-mail no Supabase (veja o README).';
    if (/already registered|already been registered/i.test(m)) return 'Já existe um login com este e-mail.';
    if (/Password should be at least/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres.';
    if (/row-level security|permission denied|Sem permissão/i.test(m)) return 'Você não tem permissão para esta ação.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com a internet.';
    return m;
  }
  // Tabela que ainda não foi criada no banco (falta rodar o supabase/schema.sql).
  function semTabela(error) {
    return error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message || ''));
  }
  function erroBanco(error) {
    if (semTabela(error)) return Object.assign(new Error('sem_tabela'), { semTabela: true });
    return new Error(traduzirErro(error));
  }
  // Erro devolvido pela função "robo" do Supabase (a mensagem vem no corpo da resposta).
  async function erroFuncao(error) {
    try {
      const j = await error.context.json();
      if (j && j.erro) return j.erro;
    } catch { /* sem corpo */ }
    if (/not found|404|Failed to send|fetch/i.test(error.message || '')) {
      return 'a função "robo" ainda não foi publicada no Supabase (veja o passo a passo no README).';
    }
    return traduzirErro(error);
  }
  function pode(modulo) {
    if (!perfil || !perfil.ativo) return false;
    return perfil.admin || (perfil.permissoes || []).includes(modulo);
  }

  async function carregarPerfil() {
    const { data: s } = await sb.auth.getSession();
    if (!s.session) { perfil = null; usuario = null; return null; }
    usuario = s.session.user;
    const { data, error } = await sb.from('perfis').select('*').eq('id', s.session.user.id).maybeSingle();
    if (error) throw erroBanco(error);
    perfil = data;
    return perfil;
  }

  return {
    MODULOS,
    configurado,
    traduzirErro,
    pode,
    perfil: () => perfil,
    usuario: () => usuario,

    /* ---------- Sessão ---------- */
    async iniciar() {
      const c = window.AUTOCHAT_CONFIG;
      sb = supabase.createClient(c.supabaseUrl, c.supabaseAnonKey);
      return carregarPerfil();
    },
    async entrar(email, senha) {
      const { error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) throw new Error(traduzirErro(error));
      return carregarPerfil();
    },
    async sair() {
      await sb.auth.signOut();
      perfil = null;
      usuario = null;
      robo = {};
      empresa = {};
      clientes.clear();
    },
    async alterarMinhaSenha(senha) {
      const { error } = await sb.auth.updateUser({ password: senha });
      if (error) throw new Error(traduzirErro(error));
    },
    async carregarConfig() {
      const { data, error } = await sb.from('config').select('chave, valor').in('chave', ['empresa', 'robo']);
      if (error) throw erroBanco(error);
      const por = Object.fromEntries((data || []).map((x) => [x.chave, x.valor]));
      robo = por.robo || {};
      empresa = por.empresa || {};
    },

    /* ---------- Clientes (só leitura: quem cadastra é o robô ou o sistema da Berbert) ---------- */
    cliente: (id) => (id && clientes.get(id)) || null,
    // Busca no banco os clientes que ainda não estão em memória.
    async carregarClientes(ids) {
      const faltam = [...new Set(ids.filter((id) => id && !clientes.has(id)))];
      for (let i = 0; i < faltam.length; i += 100) {
        const { data, error } = await sb.from('clientes').select('id, dados').in('id', faltam.slice(i, i + 100));
        if (error) throw erroBanco(error);
        (data || []).forEach((l) => clientes.set(l.id, { ...l.dados, id: l.id }));
      }
    },
    async buscarClientes(texto) {
      const t = String(texto || '').trim().replace(/[%_,()]/g, ' ');
      if (t.length < 2) return [];
      const { data, error } = await sb.from('clientes').select('id, dados').ilike('dados->>nome', `%${t}%`).limit(20);
      if (error) throw erroBanco(error);
      return (data || []).map((l) => {
        const c = { ...l.dados, id: l.id };
        clientes.set(l.id, c);
        return c;
      });
    },

    /* ---------- Conversas do WhatsApp e Instagram ---------- */
    async listarConversas() {
      const { data, error } = await sb.from('conversas').select('*').order('ultima_em', { ascending: false }).limit(500);
      if (error) throw erroBanco(error);
      return data || [];
    },
    // As últimas 300 mensagens da conversa, da mais antiga para a mais nova.
    async mensagensDa(conversaId) {
      const { data, error } = await sb.from('mensagens').select('*').eq('conversa_id', conversaId).order('id', { ascending: false }).limit(300);
      if (error) throw erroBanco(error);
      return (data || []).reverse();
    },
    async contarConversasEsperando() {
      const { count, error } = await sb.from('conversas').select('id', { count: 'exact', head: true }).eq('atendimento', 'humano').gt('nao_lidas', 0);
      if (error) throw erroBanco(error);
      return count || 0;
    },
    async atualizarConversa(id, campos) {
      const { error } = await sb.from('conversas').update(campos).eq('id', id);
      if (error) throw erroBanco(error);
    },
    // A mensagem sai pela função "robo", que guarda as chaves da Meta.
    async enviarMensagem(conversaId, texto) {
      const { data, error } = await sb.functions.invoke('robo', { body: { acao: 'enviar', conversa_id: conversaId, texto } });
      if (error) throw new Error(await erroFuncao(error));
      return data;
    },
    async statusRobo() {
      const { data, error } = await sb.functions.invoke('robo', { body: { acao: 'status' } });
      if (error) throw new Error(await erroFuncao(error));
      return data;
    },

    /* ---------- Agendamentos feitos pelo robô ---------- */
    async listarAgendamentos(desde) {
      const { data, error } = await sb.from('agendamentos').select('id, dados')
        .eq('dados->>origem', 'robo').gte('dados->>data', desde).limit(1000);
      if (error) throw erroBanco(error);
      return (data || []).map((l) => ({ ...l.dados, id: l.id }));
    },
    async atualizarAgendamento(ag, campos) {
      const { id, ...dados } = { ...ag, ...campos };
      const { error } = await sb.from('agendamentos').update({ dados, atualizado_em: new Date().toISOString() }).eq('id', id);
      if (error) throw erroBanco(error);
    },

    /* ---------- Configurações ---------- */
    roboConfig: () => ({ ...robo }),
    empresa: () => ({ ...empresa }),
    async salvarRoboConfig(cfg) {
      const novo = { ...robo, ...cfg };
      const { error } = await sb.from('config').upsert({ chave: 'robo', valor: novo });
      if (error) throw erroBanco(error);
      robo = novo;
    },

    /* ---------- Equipe (somente administrador) ---------- */
    async listarFuncionarios() {
      const { data, error } = await sb.from('perfis').select('*').order('nome');
      if (error) throw erroBanco(error);
      return data;
    },
    async criarFuncionario({ nome, email, senha, admin, permissoes }) {
      // Cliente separado, sem guardar sessão, para não desconectar o administrador.
      const c = window.AUTOCHAT_CONFIG;
      const temp = supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'autochat-temp' },
      });
      const { data, error } = await temp.auth.signUp({ email, password: senha, options: { data: { nome } } });
      if (error) throw new Error(traduzirErro(error));
      if (!data.user || (data.user.identities && data.user.identities.length === 0)) {
        throw new Error('Já existe um login com este e-mail.');
      }
      await this.atualizarFuncionario(data.user.id, { nome, admin, permissoes, ativo: true });
    },
    async atualizarFuncionario(id, campos) {
      const { error } = await sb.from('perfis').update(campos).eq('id', id);
      if (error) throw new Error(traduzirErro(error));
      if (perfil && id === perfil.id) await carregarPerfil();
    },
    async enviarRedefinicaoSenha(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
      if (error) throw new Error(traduzirErro(error));
    },
  };
})();
