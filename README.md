# Auto Chat

Robô de atendimento automático no **WhatsApp** e no **Instagram**, feito para a Dedetizadora Berbert. É uma alternativa
gratuita ao ManyChat que usa as **APIs oficiais da Meta**, sem risco de bloqueio do número.

O que ele faz:

- **Atende sozinho** quem manda mensagem. Ele mostra um menu com três opções: Agendar serviço, Pedir orçamento e Falar com atendente.
- **Agenda o serviço.** Ele pergunta o serviço, o nome, o endereço, o dia e o período (manhã ou tarde), só oferecendo horários com vaga.
  Depois cria o cliente (se ainda não existir) e o agendamento. Um cliente que já está cadastrado é reconhecido pelo telefone.
- **Chama a equipe** quando o cliente pede um atendente, pede orçamento ou não é entendido três vezes. Nessa hora o robô
  para de responder naquela conversa.
- A **tela Conversas** mostra todas as conversas, e a equipe responde por ela. A tela **Agendamentos** lista os pedidos
  feitos pelo robô.

Ele usa o mesmo banco de dados (Supabase) do sistema da Dedetizadora Berbert. Por isso, os clientes e agendamentos criados
pelo robô aparecem lá também.

## Quanto custa

| Item | Custo |
|---|---|
| Hospedagem do site (GitHub Pages) | grátis |
| Banco de dados e robô (Supabase, plano Free) | grátis |
| Instagram (API oficial) | grátis |
| WhatsApp (API oficial) | **grátis para responder** quem escreveu nas últimas 24 horas. Só as mensagens que a *empresa* começa (modelos de marketing, lembretes) são cobradas pela Meta. |

> ⚠️ Não use "APIs" não oficiais de WhatsApp (Baileys, Evolution, WPPConnect etc.) no número da empresa. Elas imitam o
> WhatsApp Web, violam os termos e o número pode ser **banido**.

## Estrutura

```
index.html                      telas do sistema (login, Conversas, Agendamentos, Equipe, Configurações)
css/style.css                   visual
js/config.js                    endereço e chave pública do Supabase
js/db.js                        acesso ao banco
js/app.js                       telas, menu e login
js/conversas.js                 tela Conversas e configurações do robô
supabase/schema.sql             tabelas, permissões e funções do banco
supabase/functions/robo/        o robô (Supabase Edge Function)
tests/robo.test.ts              testes do roteiro do robô (npm test)
```

## Passo a passo

### 1. Banco de dados

1. No [Supabase](https://supabase.com), abra o projeto (o mesmo do sistema da Berbert, ou crie um novo).
2. Vá em **SQL Editor → New query**. Cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**. O arquivo pode
   ser executado mais de uma vez sem problema e não apaga nada.
3. Se for um projeto novo:
   - Em **Authentication → Sign In / Providers → Email**, desligue **Confirm email**.
   - Crie o primeiro login. O primeiro a entrar vira administrador.
   - Coloque o endereço e a *publishable key* do projeto em `js/config.js`.
4. No sistema, em **Equipe**, dê a área **Conversas** a quem vai responder os clientes, e **Agendamentos** a quem cuida
   da agenda.

### 2. Publicar o site

No GitHub, vá em **Settings → Pages**, escolha *Deploy from a branch*, a branch principal e a pasta `/ (root)`. O site fica em
`https://<usuário>.github.io/auto-chat/`.

### 3. Publicar o robô no Supabase

1. No Supabase, vá em **Edge Functions → Deploy a new function → Via Editor**.
2. Dê o nome **`robo`**. Apague o exemplo, cole todo o conteúdo de `supabase/functions/robo/index.ts` e clique em **Deploy**.
3. Abra a função, vá em **Details** e **desligue "Verify JWT"** (a Meta não faz login no Supabase; o robô confere a assinatura
   da Meta sozinho). Salve.

   Pelo terminal, o mesmo é feito com `supabase functions deploy robo --no-verify-jwt`.

O endereço do robô (webhook) é:

```
https://<seu-projeto>.supabase.co/functions/v1/robo
```

No sistema, em **Configurações → Verificar conexão com a Meta**, o endereço aparece pronto para copiar.

### 4. Criar o app na Meta

1. Entre em [developers.facebook.com](https://developers.facebook.com) com a conta que administra a página/empresa.
   Clique em **Meus apps → Criar app**, tipo **Empresa (Business)**, e ligue o app ao *Business Manager* da empresa.
2. Em **Configurações do app → Básico**:
   - copie a **Chave secreta do app**; ela vai no secret `META_APP_SECRET`;
   - preencha a **URL da Política de Privacidade**, que é obrigatória para publicar o app.
3. Invente uma senha qualquer para o webhook (por exemplo `berbert-robo-2026`). Ela vai no secret `META_VERIFY_TOKEN`
   e é a mesma que você digita no painel da Meta.

### 5. WhatsApp

1. No app, adicione o produto **WhatsApp**. Em **Configuração da API**, cadastre e verifique o número da empresa.
   - O número **não pode estar em uso no aplicativo WhatsApp** comum ou Business. Use um número novo, ou apague a conta
     do app antes.
   - Copie a **Identificação do número de telefone**; ela vai no secret `WHATSAPP_PHONE_ID`.
2. Crie um token permanente:
   - No **Business Manager**, vá em **Configurações → Usuários do sistema → Adicionar** (função Administrador).
   - Em **Atribuir ativos**, dê ao usuário o app e a conta do WhatsApp.
   - Clique em **Gerar token**, com as permissões `whatsapp_business_messaging` e `whatsapp_business_management` e
     validade **Nunca**.
   - O token vai no secret `WHATSAPP_TOKEN`.
3. Em **WhatsApp → Configuração → Webhook**:
   - **URL de retorno**: o endereço do robô (passo 3).
   - **Token de verificação**: a senha do `META_VERIFY_TOKEN`.
   - Clique em **Verificar e salvar**. Depois, em **Campos do webhook**, assine **`messages`**.

### 6. Instagram

1. A conta do Instagram precisa ser **profissional** (Empresa ou Criador de conteúdo) e estar **ligada à Página do
   Facebook** da empresa (no Meta Business Suite: "Conectar Instagram").
2. No **app do celular** do Instagram: **Configurações → Mensagens e respostas a stories → Controles de mensagens →
   Ferramentas conectadas** e ligue **Permitir acesso às mensagens** (essa opção não existe na versão web).
3. No app da Meta, o webhook do Instagram usa a mesma URL e o mesmo token de verificação do WhatsApp, com o campo
   **`messages`** assinado. A assinatura das mensagens é conferida com a `META_APP_SECRET`.
4. Token: o mais simples é salvar o ID da Página em `INSTAGRAM_PAGE_ID` e usar no `WHATSAPP_TOKEN` o token de um
   **usuário do sistema** que tenha também a Página e o Instagram (o robô pega o token da Página sozinho).
   Ou, no lugar disso, um `INSTAGRAM_TOKEN`:
   - **Apps novos ("login unificado")**: use o **token da Página do Facebook** ligada ao Instagram (começa com `EAA`),
     de preferência gerado por um **usuário do sistema** com a Página e o Instagram como ativos e as permissões
     `instagram_basic`, `instagram_manage_messages`, `pages_manage_metadata` e `pages_show_list`. A Página também
     precisa estar inscrita no app (`subscribed_apps` com o campo `messages`).
   - **Apps antigos ("API com login do Instagram")**: use o token gerado na tela dessa API (começa com `IG`) e, se o
     app tiver, a "Chave secreta do app do Instagram" em `INSTAGRAM_APP_SECRET`.

   O robô escolhe sozinho o endereço da API pelo começo do token.

### 7. Secrets do robô

No Supabase, em **Edge Functions → Secrets**, adicione:

| Nome | O que é |
|---|---|
| `META_VERIFY_TOKEN` | a senha inventada para o webhook |
| `META_APP_SECRET` | Chave secreta do app (Configurações → Básico) |
| `WHATSAPP_TOKEN` | token permanente do usuário do sistema |
| `WHATSAPP_PHONE_ID` | Identificação do número de telefone |
| `INSTAGRAM_PAGE_ID` | ID da Página do Facebook ligada ao Instagram: o robô pega o token da Página com o `WHATSAPP_TOKEN` (um token só) |
| `INSTAGRAM_TOKEN` | opcional, no lugar do `INSTAGRAM_PAGE_ID`: token da Página ou do login do Instagram |
| `INSTAGRAM_APP_SECRET` | só se existir uma Chave secreta do app do Instagram |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já vêm prontos no Supabase. **Nunca** coloque esses
tokens nem a chave `service_role` em `js/config.js` ou em qualquer arquivo do site.

No sistema, em **Configurações**, clique em **Verificar conexão com a Meta**. Todos os itens que você vai usar devem
aparecer com ✅.

### 8. Colocar no ar para todos os clientes

Enquanto o app da Meta está em **modo de desenvolvimento**, o robô só responde às pessoas cadastradas como testadoras do app.
Quando os testes estiverem bons:

- Mude o app para o modo **Ao vivo (Live)**.
- Para o Instagram, peça a **Análise do app** da permissão `instagram_business_manage_messages`. Isso exige um vídeo
  mostrando o robô funcionando.
- No WhatsApp, verifique a empresa no Business Manager para aumentar o limite de conversas.

## Como usar no dia a dia

- **Conversas → Esperando equipe**: são os clientes que pediram atendente. Ao responder, você assume a conversa e o robô
  fica calado nela.
  - **Devolver ao robô** faz o robô voltar a responder.
  - **Encerrar atendimento** termina a conversa; se o cliente escrever de novo, o robô recomeça do menu.
- **Regra das 24 horas**: a Meta só deixa responder até 24 horas depois da última mensagem do cliente. Depois disso, é
  preciso esperar ele escrever de novo (ou ligar).
- **Agendamentos**: confirme o horário com o cliente pela conversa e marque como concluído depois do serviço.
  **Cancelar** libera a vaga para o robô oferecer de novo.
- **Configurações**: liga e desliga o robô e muda as mensagens, os serviços, os dias de atendimento, quantos
  agendamentos cabem por período e o horário de cada período.

## Testes

Precisa do Node 22 ou mais novo:

```
npm test
```

Os testes simulam conversas completas (agendamento, cliente já cadastrado, período lotado, mensagens repetidas, chamar
atendente, Instagram) sem falar com a Meta nem com o Supabase.
