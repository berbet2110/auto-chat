// Testes do roteiro do robô, com um banco de dados e um envio falsos (não falam com a Meta nem com o Supabase).
// Rodar: npm test   (Node 22 ou mais novo)
import * as R from '../supabase/functions/robo/index.ts';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

const agora = Date.parse('2026-10-24T15:00:00Z'); // sábado
const conversas: any = {};
const msgs: any[] = [];
const ags: any[] = [];
const clientes: any = { c1: { nome: 'Maria Souza', endereco: 'Rua A, 10', bairro: 'Centro', cidade: 'Maringá' } };
const ocupado: Record<string, string[]> = {};
const banco = {
  async conversa(id: string) { return conversas[id] ? { ...conversas[id] } : null; },
  async criarConversa(c: any) { conversas[c.id] = { atendimento: 'robo', estado: 'inicio', dados: {}, nao_lidas: 0, ...c }; return { ...conversas[c.id] }; },
  async atualizarConversa(id: string, m: any) { Object.assign(conversas[id], m); },
  async gravarMensagem(m: any) { if (m.externo_id && msgs.some((x) => x.externo_id === m.externo_id)) return null; msgs.push(m); return m; },
  async config() { return R.montarConfig({}, { empresa: 'Berbert Pest Control' }); },
  async clientePorTelefone(n: string) { return n === '5544999990001' ? 'c1' : null; },
  async cliente(id: string) { return clientes[id]; },
  async diasLivres(cfg: any, ag: number) {
    const hoje = R.hojeLocal(ag);
    const out: any[] = [];
    for (let i = cfg.antecedencia; out.length < cfg.diasOferecidos && i < 30; i++) {
      const d = R.somarDias(hoje, i);
      if (!cfg.dias.includes(new Date(d + 'T12:00Z').getUTCDay())) continue;
      const p = ['manha', 'tarde'].filter((x) => !(ocupado[d] || []).includes(x));
      if (p.length) out.push({ data: d, periodos: p });
    }
    return out;
  },
  async agendar(c: any, d: any) { ags.push({ ...d, conv: c.id }); return { agendamentoId: 'ag' + ags.length, clienteId: c.cliente_id || 'novo' }; },
};
const enviados: any[] = [];
const enviar = async (_c: any, r: any) => { enviados.push(r); return 'wamid.' + enviados.length; };
let n = 0;
const verbose = process.argv.includes('-v');
async function fala(contato: string, texto: string, extra: any = {}, canal = 'whatsapp') {
  const antes = enviados.length;
  await R.processar({ canal, contato, nome: 'Ju', texto, externoId: 'in' + (++n), ...extra }, banco, enviar, agora);
  const novas = enviados.slice(antes);
  if (verbose) {
    console.log(`\n> ${texto}${extra.opcaoId ? ' {' + extra.opcaoId + '}' : ''}`);
    for (const r of novas) console.log('  ' + R.textoComOpcoes(r).replace(/\n/g, '\n  '));
  }
  return novas;
}
const conv = (id: string) => conversas[id];
let ok = 0;
async function teste(nome: string, fn: () => Promise<void>) { await fn(); ok++; console.log('✔ ' + nome); }

await teste('cliente novo agenda pelo WhatsApp do começo ao fim', async () => {
  const c = '5544988887777';
  let r = await fala(c, 'oi');
  assert.match(r[0].texto, /Olá, Ju! Aqui é da Berbert Pest Control/);
  assert.equal(r[0].opcoes.length, 3);
  r = await fala(c, 'olá, bom dia'); // cumprimento no menu: repete o menu, sem "não entendi"
  assert.match(r[0].texto, /^Olá, Ju!/);
  assert.equal(conv('whatsapp:' + c).dados.erros, undefined);
  await fala(c, '1');
  r = await fala(c, 'tem barata na cozinha');
  assert.equal(r[0].texto, 'Qual é o seu nome completo?');
  await fala(c, 'João da Silva');
  r = await fala(c, 'Rua das Flores, 123, Zona 7, Maringá');
  assert.equal(r[0].opcoes[0].titulo, 'Seg, 26/10'); // sábado -> amanhã é domingo (sem atendimento)
  await fala(c, '', { opcaoId: 'd:2026-10-27' });
  r = await fala(c, 'tarde');
  assert.match(r[0].texto, /Confira o agendamento/);
  r = await fala(c, 'sim');
  assert.match(r[0].texto, /Agendamos Dedetização para terça-feira, 27\/10, no período da tarde/);
  assert.equal(ags.length, 1);
  assert.deepEqual([ags[0].servico, ags[0].data, ags[0].periodo, ags[0].nome], ['Dedetização', '2026-10-27', 'tarde', 'João da Silva']);
  assert.equal(conv('whatsapp:' + c).estado, 'concluido');
  r = await fala(c, 'obrigado!');
  assert.match(r[0].texto, /agradecemos/);
  r = await fala(c, 'quero outra coisa');
  assert.match(r[0].texto, /está marcado para terça-feira, 27\/10/);
});

await teste('cliente cadastrado: acha pelo telefone, oferece o endereço e respeita período lotado', async () => {
  const c = '5544999990001';
  await fala(c, 'boa tarde');
  assert.equal(conv('whatsapp:' + c).cliente_id, 'c1');
  await fala(c, 'agendar');
  let r = await fala(c, 'cupim');
  assert.match(r[0].texto, /Rua A, 10, Centro, Maringá/);
  await fala(c, '', { opcaoId: 'sim' });
  ocupado['2026-10-26'] = ['manha'];
  r = await fala(c, '1');
  assert.deepEqual(r[0].opcoes.map((o: any) => o.titulo), ['Tarde']);
  await fala(c, '1'); // só tarde disponível -> 1 = tarde
  assert.equal(conv('whatsapp:' + c).dados.periodo, 'tarde');
  await fala(c, 'corrigir');
  assert.equal(conv('whatsapp:' + c).estado, 'servico');
});

await teste('mensagem repetida da Meta não é gravada nem respondida de novo', async () => {
  const qtd = msgs.length, env = enviados.length;
  await R.processar({ canal: 'whatsapp', contato: '5544999990001', texto: 'x', externoId: 'in' + n }, banco, enviar, agora);
  assert.equal(msgs.length, qtd);
  assert.equal(enviados.length, env);
});

await teste('não entendeu 3 vezes chama atendente; com atendente o robô fica calado; encerrada recomeça', async () => {
  const c = '5544911112222';
  await fala(c, 'oi');
  await fala(c, 'blablabla');
  await fala(c, 'hã?');
  await fala(c, 'nada');
  assert.equal(conv('whatsapp:' + c).atendimento, 'humano');
  assert.equal((await fala(c, 'alô?')).length, 0);
  conv('whatsapp:' + c).atendimento = 'encerrada';
  const r = await fala(c, 'oi de novo');
  assert.equal(r.length, 1);
  assert.equal(conv('whatsapp:' + c).atendimento, 'robo');
});

await teste('Instagram pede telefone; "menu" volta; orçamento chama atendente', async () => {
  const c = '17841400000000', id = 'instagram:' + c;
  await fala(c, 'Olá', {}, 'instagram');
  await fala(c, '', { opcaoId: 'agendar' }, 'instagram');
  await fala(c, '5', {}, 'instagram');
  await fala(c, 'Ana Paula', {}, 'instagram');
  const r = await fala(c, '44 99876-5432', {}, 'instagram');
  assert.match(r[0].texto, /endereço/);
  assert.equal(conv(id).dados.telefone, '(44) 99876-5432');
  await fala(c, 'menu', {}, 'instagram');
  assert.equal(conv(id).estado, 'menu');
  await fala(c, 'quanto custa?', {}, 'instagram');
  await fala(c, 'ratos no forro, casa, bairro Zona 2', {}, 'instagram');
  assert.equal(conv(id).atendimento, 'humano');
  assert.equal(conv(id).dados.orcamento, 'ratos no forro, casa, bairro Zona 2');
});

await teste('corpo das mensagens para a API do WhatsApp e do Instagram', async () => {
  const b: any = R.corpoWhatsApp('5544', { texto: 'Oi', opcoes: [{ id: 'a', titulo: 'Agendar serviço' }] });
  assert.equal(b.interactive.type, 'button');
  const l: any = R.corpoWhatsApp('5544', { texto: 'Dia?', opcoes: Array.from({ length: 5 }, (_, i) => ({ id: 'd' + i, titulo: "Limpeza de caixa d'água " + i })) });
  assert.equal(l.interactive.type, 'list');
  assert.ok(l.interactive.action.sections[0].rows.every((r: any) => r.title.length <= 24));
  const ig: any = R.corpoInstagram('1784', { texto: 'Serviço?', opcoes: [{ id: 's1', titulo: "Limpeza de caixa d'água" }, { id: 's2', titulo: 'Dedetização' }] });
  assert.match(ig.message.text, /1\. Limpeza de caixa d'água/);
  assert.ok(ig.message.quick_replies.every((q: any) => q.title.length <= 20));
  assert.equal((R.corpoWhatsApp('554499990000', { texto: 'x' }) as any).to, '5544999990000'); // celular sem o 9
  assert.equal(R.destinoWhatsApp('5544999990000'), '5544999990000');
  assert.equal(R.destinoWhatsApp('554430301234'), '554430301234'); // fixo não muda
  assert.equal(R.formatarTelefone('554499990000'), '(44) 99999-0000');
  assert.equal(R.formatarTelefone('5544999990000'), '(44) 99999-0000');
  assert.equal(R.formatarTelefone('554430301234'), '(44) 3030-1234');
});

await teste('leitura do webhook do WhatsApp e do Instagram', async () => {
  const wa = { object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1' }, contacts: [{ wa_id: '5544', profile: { name: 'Zé' } }], messages: [
    { from: '5544', id: 'w1', type: 'text', text: { body: 'oi' } },
    { from: '5544', id: 'w2', type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'd:2026-10-27', title: 'Ter, 27/10' } } },
    { from: '5544', id: 'w3', type: 'audio', audio: {} },
    { from: '5544', id: 'w4', type: 'location', location: { latitude: -23.4, longitude: -51.9 } },
    { from: '5544', id: 'w5', type: 'reaction', reaction: {} }] } }, { field: 'messages', value: { statuses: [{}] } }] }] };
  const e = R.extrairEntradas(wa);
  assert.deepEqual(e.map((x) => x.texto), ['oi', 'Ter, 27/10', '[áudio]', '[localização] https://maps.google.com/?q=-23.4,-51.9']);
  assert.equal(e[1].opcaoId, 'd:2026-10-27');
  assert.equal(e[0].nome, 'Zé');
  const ig = { object: 'instagram', entry: [{ id: '999', messaging: [
    { sender: { id: '123' }, recipient: { id: '999' }, message: { mid: 'm1', text: 'Oi', quick_reply: { payload: 'agendar' } } },
    { sender: { id: '999' }, recipient: { id: '123' }, message: { mid: 'm2', text: 'eco', is_echo: true } },
    { sender: { id: '123' }, recipient: { id: '999' }, read: { mid: 'm1' } }] }] };
  const i = R.extrairEntradas(ig);
  assert.equal(i.length, 1);
  assert.equal(i[0].opcaoId, 'agendar');
});

await teste('assinatura da Meta (X-Hub-Signature-256)', async () => {
  process.env.META_APP_SECRET = 'segredo';
  const corpo = '{"a":1}';
  const sig = 'sha256=' + createHmac('sha256', 'segredo').update(corpo).digest('hex');
  assert.equal(await R.assinaturaValida(corpo, sig), true);
  assert.equal(await R.assinaturaValida(corpo + ' ', sig), false);
  assert.equal(await R.assinaturaValida(corpo, null), false);
});

await teste('token do Instagram pego da Página com o token do usuário do sistema', async () => {
  process.env.WHATSAPP_TOKEN = 'sistema'; process.env.INSTAGRAM_PAGE_ID = '150';
  const pedidos: any[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, op: any) => { pedidos.push([url, op.headers.Authorization]); return new Response(JSON.stringify({ access_token: 'pagina' })); }) as any;
  try {
    assert.equal(await R.tokenInstagram(1000), 'pagina');
    assert.equal(await R.tokenInstagram(2000), 'pagina'); // guardado: não pede de novo
    assert.equal(pedidos.length, 2); // token da Página + inscrição da Página no app, uma vez só
    assert.match(pedidos[0][0], /\/150\?fields=access_token$/);
    assert.equal(pedidos[0][1], 'Bearer sistema');
    assert.match(pedidos[1][0], /\/150\/subscribed_apps\?subscribed_fields=messages$/);
    assert.equal(pedidos[1][1], 'Bearer pagina');
  } finally { globalThis.fetch = original; }
});

console.log(`\n${ok} testes passaram.`);
