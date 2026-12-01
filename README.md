# Fazenda Curió — relacionamento

## Cadastro público de hospedagem

`/cadastro/` recebe Data de Entrada, Data de Saída, Nome completo, Data de Nascimento, Idade calculada, CPF, RG e Profissão. Acompanhantes ficam em uma seção expansível: cada pessoa deve ser salva antes da próxima, com Nome, CPF, RG e Idade. Restrições alimentares e Observações são campos livres. A aquarela e as flores da homepage ilustram a página pública.

O envio público cria uma ficha **pendente**, sem incluir automaticamente um contato na base. Em `/clientes/`, somente administradores podem revisar, editar, aprovar ou recusar essas fichas. A aprovação inclui o cliente na base; caso o CPF já tenha uma conta, associa a ficha ao contato existente. Editar dados de um cliente não apaga seu telefone, cidade ou histórico de campanhas. A aprovação do cadastro não confirma nem cria reserva.

A página Clientes tem um menu suspenso para cadastro manual, um tópico de aprovação e a lista de clientes editáveis. O cadastro feito pelo administrador já é salvo como aprovado. As fichas antigas recebem os novos campos quando editadas. Mudanças nos dados de identificação revogam as sessões do cliente. Alterações simultâneas usam controle de versão. CPF e RG ficam disponíveis apenas nas APIs autenticadas de administração; o envio público não oferece consulta dos dados recebidos.

Antes da publicação, aplique somente `migrations/0012_guest_registrations.sql` no D1 existente. A migração cria a tabela de fichas e seus índices sem alterar contatos, reservas ou contas existentes. Build: `node scripts/build.mjs`. Testes do fluxo: `node --test tests/guest-registration.test.mjs tests/retorno.test.mjs`.

## Pedidos de disponibilidade e retorno

O botão de WhatsApp na homepage abre os campos Nome, WhatsApp e Cidade. O envio salva o pedido na lista de Novos pedidos em /retorno/ e mostra uma confirmação para o cliente aguardar o contato da administração. Os campos são removidos da tela após o envio. Não há abertura automática nem link para o WhatsApp no envio público; a equipe inicia o contato na área protegida. Há validação de telefone, limite de pedidos e uma chave de repetição que evita duplicar o mesmo envio após falha de conexão.

`/retorno/` exige uma sessão válida da equipe, incluindo para servir seus arquivos. Administradores e operadores acessam a aba Retorno no menu interno. A lista tem busca por nome/cidade, paginação e filtros Novos pedidos, WhatsApp aberto e Todos os clientes. Ao expandir um cliente, a equipe revisa a mensagem e abre o contato no WhatsApp. O registro indica a abertura, sem afirmar que a mensagem foi enviada. Telefones ficam no servidor, como em Campanhas.

No fim de `/retorno/`, a seção recolhível Criar e editar mensagens prontas permite criar, salvar e editar textos com `{nome}`. Usa as mesmas mensagens de Campanhas. Os pedidos de disponibilidade são armazenados separadamente dos contatos importados.

Antes de publicar, aplique **somente a nova migração** `migrations/0011_availability_leads.sql` no D1 existente. Ela cria a tabela de pedidos e seu índice sem modificar reservas ou contatos. Execute `node scripts/build.mjs` para incluir a página e os recursos públicos no pacote. Verificação do fluxo: `node --test tests/retorno.test.mjs`.

O histórico de classificação em `/retorno/` usa a migração aditiva `migrations/0014_return_lead_history.sql`. Se ela ainda não tiver sido aplicada, a primeira consulta autenticada de retorno prepara a tabela, o índice e o registro automático dos novos cadastros, recuperando os eventos disponíveis nos pedidos e na auditoria. A preparação é idempotente e não altera os contatos ou suas classificações. As migrações anteriores continuam obrigatórias.

Homepage existente e plataforma autenticada em `/campanhas`, executadas em Cloudflare Pages com D1. Build: `node scripts/build.mjs`; diretório publicado: `dist`. Node 22 ou superior. Sem dependências de produção.

## Funcionalidades

- Mensagens reutilizáveis em `/mensagens/`, com a variável `{nome}`.
- Fila global: Principal, Pendentes, Demonstrou interesse, Sem interesse, Não respondeu e Reservas realizadas. Trocar a mensagem não reinicia o acompanhamento.
- O servidor abre o WhatsApp e move o hóspede para pendente. Isso registra a abertura da conversa, não comprova o envio nem detecta respostas. O envio é feito no WhatsApp. Se não enviar, a equipe pode devolver o hóspede à principal.
- Estados exclusivos: não contatado, aguardando, interessado, sem interesse, sem resposta e reserva realizada.
- Os nomes expandem ao toque. Pendentes recebem um resultado exclusivo e passam para o estado selecionado. Telefones não são retornados nas listagens nem exibidos no HTML; são usados apenas pelo servidor para redirecionar ao WhatsApp após a ação de enviar. Não há exportação ou cópia de números. O WhatsApp e seu endereço de destino necessariamente recebem o número individual.
- Administradores podem criar, editar e bloquear usuários; operadores gerenciam campanhas e contatos.
- Importação administrativa de CSV; nome, telefone, cidade, estado, ativo, data de cadastro, profissão e nascimento. CPF, RG, endereço e passaporte não são importados.

## Segurança e operação

Senhas usam PBKDF2-SHA256 com salt individual e 100.000 iterações (Web Crypto Workers). Sessões de 8 horas em cookies HttpOnly/Secure/SameSite Strict; tokens armazenados apenas como hash. Operações validam sessão e origem no servidor. Há limite de tentativas de login, consultas parametrizadas, controle de perfil e trilha de auditoria. Editar/bloquear usuário revoga suas sessões. Dados retornam com `Cache-Control: no-store` e não ficam em localStorage.

O banco é a associação D1 `DB` de produção, identificada no wrangler.jsonc. Previews não recebem o banco de produção. O pacote público contém somente a lista explícita de arquivos do build; não contém CSV, SQL de carga, credenciais ou cópias do banco. Não altere a saída publicada para a raiz do repositório.

## Importação

O administrador importa o CSV na seção “Importar hóspedes”. O processamento descarta os campos desnecessários antes do envio e envia lotes de até 40 registros autenticados. Telefones são normalizados com código do país, repetições do mesmo número são unificadas e formatos inválidos permanecem sem telefone. A importação é idempotente para o mesmo arquivo e preserva bloqueios e histórico; ela atualiza cidade, estado, cadastro, profissão e nascimento, preservando nome, telefone, bloqueios e o andamento dos atendimentos. A validação de formato não confirma que o número possui WhatsApp.

Não publique arquivos de carga ou a senha do administrador no Git. A inicialização usa o schema em `migrations/0001_campanhas.sql`; foi aplicada ao D1 da primeira implantação. Não reaplique a migração inicial em um banco já inicializado. Migrações futuras devem ser novos arquivos, aplicados antes do código que as exige.

## Verificação e desenvolvimento

`node --test tests/campanhas.test.mjs` testa autenticação, permissões, resultados, bloqueio, revogação, limite de login e importação.

Para desenvolvimento opcional, `scripts/bootstrap.mjs` aceita JSON com login/senha exclusivamente por stdin e gera uma carga `.seed.sql` em `private/` (ignorada). A seguir, `node scripts/build.mjs` e `node scripts/preview.mjs` iniciam uma prévia local em `http://localhost:8788/campanhas`, com SQLite em memória. Essa prévia não modifica o D1 de produção.

## Escolha da integração

O fluxo mais simples para atendimento manual é o [Clique para conversar oficial do WhatsApp](https://faq.whatsapp.com/5913398998672934), com mensagem preenchida. Integração futura pela WhatsApp Business Platform é necessária caso se deseje automatizar o envio e receber eventos de resposta; não há leitura de conversas do WhatsApp Web nesta plataforma.

## Menu e painel

O menu compartilhado atende às rotas `/campanhas/`, `/painel/`, `/usuarios/` e `/mensagens/`. Painel e Usuários exigem perfil de administrador. `/painel/` usa a mesma sessão da plataforma.

A migração `0002_homepage_metrics.sql` adiciona os contadores diários de visualizações da homepage e cliques nos botões de reserva online e WhatsApp. O fuso é America/Fortaleza. A contagem única usa um identificador anônimo em cookie próprio, com validade de um ano. O servidor armazena apenas o hash e deduplica por dia; o total do período usa visitantes distintos. Não há armazenamento de IP nos contadores. Limpar cookies, usar outro navegador ou outro dispositivo gera outro identificador. Os contadores antigos de visualizações ficam preservados no banco, mas não são usados como acessos únicos. O endpoint público aceita visualizações e cliques no WhatsApp; as estatísticas são acessíveis exclusivamente à administração. Os totais são indicativos e podem incluir bots com JavaScript ou testes.

A prévia local simula a abertura do WhatsApp sem sair do servidor local. Os testes de fluxo não enviam mensagens.

## Fichas e edição antes do envio

Cidade, data de cadastro, profissão e nascimento aparecem junto ao nome. Campos ausentes são identificados como não informados. A migração `0003_contact_details.sql` deve ser aplicada antes de publicar esta versão. Reimportar o CSV original preenche os dados sem reiniciar as filas ou apagar resultados.

Ao expandir um hóspede na principal, a mensagem selecionada aparece preenchida com o primeiro nome e pode ser ajustada apenas para aquele envio. A mensagem padrão salva não é alterada. Em Pendente de retorno, a ação “Voltar à principal para reenviar” permite uma nova tentativa, inclusive escolhendo outra mensagem.

## Filtros e reservas

Os quadros Principal, Pendentes, Demonstrou interesse, Sem interesse, Não respondeu e Reservas realizadas filtram a listagem. A lista também pode ser filtrada pelo ano de cadastro. A ordenação considera a data de cadastro, da mais recente à mais antiga; cadastros sem data ficam no fim. A opção Reserva realizada na lista Demonstrou interesse move o hóspede para o quadro Reservas realizadas. A migração `0004_reserva_realizada.sql` amplia a validação de estados copiando todo o histórico, incluindo os rowids, para a nova definição antes de substituir a tabela.

## Compartilhamento e painel

A imagem pública atual de compartilhamento de `/campanhas/` está em `assets/campanhas-compartilhamento-v2.png`, com as tags Open Graph no HTML inicial e nenhuma informação dos hóspedes. Os campos de senha têm controle acessível para mostrar e ocultar o texto.

A migração `0005_unique_homepage_visits.sql` adiciona o registro de visitantes anônimos por dia. O gráfico do painel apresenta acessos únicos diários e números em cada barra. O cartão de acessos considera visitantes distintos no período escolhido; portanto, pode ser menor que a soma dos dias. Cliques continuam sendo contados como eventos.

## Idade dos hóspedes

A idade aparece junto ao nome quando a data de nascimento é válida. O cálculo é atualizado a cada renderização, considera o aniversário e usa a data de Fortaleza. Datas ausentes, inválidas ou futuras não geram uma idade. A imagem de compartilhamento v2 usa o símbolo em destaque para permanecer legível em miniaturas, com URL própria para evitar reaproveitar o arquivo v1 em cache.

## Aniversariantes do mês

Dentro da Principal, a aba Aniversariantes do mês filtra hóspedes elegíveis para envio cujo nascimento corresponde ao mês atual em Fortaleza. Pendentes, finalizados, inativos, bloqueados e contatos sem telefone não entram nesse filtro. O envio e o retorno à Principal continuam usando o mesmo fluxo; a seleção e a edição individual da mensagem permanecem disponíveis.

## Paginação dos contatos

As listas exibem até 10 clientes por página, incluindo Principal e Aniversariantes do mês. O intervalo mostrado e o total são retornados pelo servidor. A busca e a troca de filtro reiniciam na primeira página; se a última página encolher após um envio, o servidor ajusta a página automaticamente.

## Distribuição da base por cidade

O painel administrativo apresenta a quantidade e o percentual por cidade/UF de todos os contatos cadastrados, sem depender do período de acessos. A agregação normaliza maiúsculas, acentos, espaços e nomes/siglas de UF. Cidades homônimas de estados diferentes permanecem separadas. Cadastros sem cidade são agrupados em Não informada. O endpoint exige administrador e retorna somente dados agregados.

## Clientes e reservas

- O painel abre em Hoje, no fuso de Fortaleza. A taxa de WhatsApp divide os cliques no botão de reserva pelos acessos únicos. O painel também oferece Ontem e os períodos anteriores. A distribuição por cidade abre ao clicar no título.
- Em `/clientes/`, administradores pesquisam e editam toda a base, inclusive contatos importados. A listagem é paginada em ordem de nome e oferece intervalos de cadastro e nascimento. A busca no módulo de reservas retorna apenas os campos necessários para vincular o cliente.
- A disponibilidade mensal em `/reservas/` é pública. O cliente entra com CPF e data de nascimento para acessar a própria ficha e registrar intenções. Clientes novos informam esses dois dados no cadastro. Para dar acesso a contatos importados, a equipe associa o CPF e confere a data de nascimento na ficha.
- Em `/reservarquarto/`, administradores liberam ou bloqueiam fins de semana, vinculam clientes e analisam intenções. Pedidos pendentes, aprovados ou confirmados ocupam uma unidade do quarto escolhido. Reservas antigas sem quarto vinculado conservam o bloqueio do fim de semana completo.
- Em `/reservarquarto/quartos/`, administradores editam fotos do Hospedin, descrições, capacidade, quantidade de unidades e as diárias por adulto e criança. O catálogo inicial tem sete categorias, com uma unidade provisória em cada. As tarifas iniciais de adulto são estimadas pela divisão das tarifas exibidas para dois ou três adultos. As tarifas infantis vazias recebem provisoriamente 50% da diária adulta pela migração 0009. O valor zero permite cortesia.
- Em `/reservarquarto/reservados/`, administradores filtram reservas por estágio, editam data, quarto e ocupação das reservas pendentes ou aprovadas e aprovam as intenções pendentes. A edição recalcula o orçamento pelas tarifas atuais.
- A aba Quartos permite adicionar novas acomodações e enviar até cinco fotos JPG, PNG ou WebP por quarto. A primeira foto salva é a capa e todas são servidas pelo domínio da Fazenda Curió. O catálogo original é migrado pela versão 0010.
- A busca administrativa em Clientes e Reservar aceita nome ou CPF completo de clientes com CPF associado, com ou sem pontuação.
- O orçamento usa as diárias por pessoa de duas noites e guarda nome do quarto, ocupação e preços no momento da intenção. Alterações futuras nas tarifas se aplicam aos novos pedidos. A disponibilidade é gerida nesta plataforma e requer conferência com reservas recebidas no Hospedin.
- Ao aprovar a intenção, a equipe registra os dados de pagamento e abre a mensagem preenchida no WhatsApp. O envio e a verificação do comprovante são manuais. Depois de confirmar o pagamento na plataforma, a equipe pode enviar a confirmação pelo WhatsApp.
- Aplique as migrações de reservas ao D1 em ordem, incluindo `0008_rooms.sql` antes de publicar o catálogo de quartos.

## Histórico de estágios em Campanhas

A expansão de cada cliente em `/campanhas/` exibe o histórico global de estágios, com data no fuso de Fortaleza, responsável, mensagem e observações. A migração aditiva `0015_campaign_contact_history.sql` também é preparada automaticamente antes das consultas e mudanças de estágio. Gatilhos registram mudanças junto com a operação original; trocar a mensagem selecionada não reinicia o histórico. Para registros anteriores, são recuperados o cadastro, aberturas e classificações disponíveis nas interações; datas desconhecidas não são inventadas.

Os indicadores de Campanhas exibem a razão de cada estágio pelo total de clientes com `sent_at` registrado no acompanhamento atual; Na principal não exibe percentual por representar clientes ainda sem envio. Em Retorno, Na principal não exibe percentual e o denominador é a soma dos outros cinco estágios da busca atual. Sem denominador, os indicadores exibem 0%.

## Avaliações e experiências dos hóspedes

`/avalie/` recebe identificação, nota de recomendação de 0 a 10, avaliação de 1 a 5 pétalas de bougainvillea, experiência, sugestão interna e foto opcional. O navegador remove metadados e otimiza a foto para JPG de até 600 KB. O servidor limita o corpo do envio e valida assinatura e tamanho das imagens. Há controle de origem, limite de envios e chave idempotente para repetir uma tentativa sem duplicar a resposta.

Todas as respostas entram pendentes. `/avaliacoes/` e `/api/campanhas/reviews` exigem administrador; a equipe acompanha as métricas, revisa a resposta, publica, devolve para pendentes ou arquiva com observação interna e controle de versão. Publicação exige autorização separada do hóspede. E-mail, telefone, nota NPS, sugestão e observação de moderação nunca saem na API pública. Fotos pendentes ou arquivadas também ficam privadas. Retirar da publicação remove imediatamente a avaliação e o acesso público à foto.

A homepage exibe somente experiências aprovadas, acima de Hospedagem, com fotos, pétalas e leitura completa. Sem avaliações aprovadas, mostra um convite para compartilhar uma experiência, sem avaliações fictícias. A estrutura aditiva `0016_guest_reviews.sql` é inicializada automaticamente no D1 existente e pode ser aplicada novamente sem modificar dados anteriores. Não reaplique migrações antigas. Build: `node scripts/build.mjs`. Testes: `node --test tests/guest-reviews.test.mjs`.

A pesquisa /avalie agora apresenta uma pergunta por vez, nota de 1 a 10 estrelas, nome de exibição opcional e data digitada com máscara DD/MM/AAAA. Não solicita nome completo, e-mail ou telefone. A autorização para publicação é opcional e desmarcada por padrão; sem ela, a experiência permanece interna.
