# RollPortal — Reformulação completa da interface e experiência do usuário

## 1. Contexto e objetivo

Atue como um desenvolvedor front-end sênior, especialista em UI/UX, design de jogos, performance e plataformas Virtual Tabletop (VTT).

O RollPortal é uma plataforma de mesa virtual de RPG que já possui funcionalidades implementadas. Quero reformular a interface externa à mesa virtual, utilizando as imagens de referência e os protótipos anexados.

O projeto precisa adquirir uma identidade medieval própria, profissional e consistente, melhorar a experiência de Mestre e Jogador, reorganizar a navegação e reduzir problemas de carregamento.

**Não reconstruir o projeto do zero.** Analise a arquitetura, as rotas, os componentes, a autenticação, a persistência e as funcionalidades existentes antes de modificar o código. Todo o conteúdo visível da interface deve estar em português brasileiro.

## 2. Identidade visual oficial

Utilize uma estética medieval clássica sofisticada, com superfícies escuras, tons quentes, metais envelhecidos, detalhes dourados discretos e imagens de fantasia medieval. Priorize os protótipos aprovados como referência da organização visual, adaptando-os aos recursos reais do RollPortal.

### Paleta oficial

| Elemento | Cor |
|---|---|
| Fundo principal | #100F0D |
| Menu lateral e cartões | #211E18 |
| Superfícies secundárias | #2C281F |
| Ouro envelhecido | #C4A657 |
| Ouro claro | #E3CB80 |
| Texto principal | #E8E1D2 |
| Texto secundário | #989080 |
| Bordas e divisórias | #373126 |
| Verde floresta (confirmação) | #547C55 |
| Vermelho vinho (erros e exclusão) | #843F3A |

Centralize a paleta em variáveis CSS ou no sistema de temas existente. Garanta contraste e legibilidade.

### Nova marca RollPortal

Usar os dois novos arquivos PNG fornecidos juntamente com este prompt:

- **Logotipo horizontal:** portal medieval dourado, dado D20 e nome RollPortal. Utilizar no login, no cabeçalho e na tela de carregamento.
- **Símbolo isolado:** portal medieval com D20, sem texto. Utilizar como favicon, ícone do aplicativo quando aplicável e versão compacta do cabeçalho/menu recolhido.

Substituir a marca antiga pela nova nos componentes afetados, preservando o nome RollPortal. Manter a transparência e a proporção original das imagens. Não redesenhar, distorcer, recolorir ou adicionar efeitos à logo. Otimizar os arquivos para uso na web e, se necessário, gerar versões de tamanhos apropriados a partir dos arquivos fornecidos.

### Tipografia e componentes

- Títulos: Cinzel ou uma fonte serifada equivalente.
- Textos funcionais: Inter ou uma fonte equivalente.
- Bordas discretas, preferencialmente com raio entre 4px e 8px.
- Ícones consistentes e legíveis; reutilizar a biblioteca existente.
- Botões primários dourados com texto escuro, secundários com borda discreta, e ações destrutivas identificáveis.
- Texturas medievais muito sutis, sem competir com o conteúdo.

Evitar gradientes roxos ou azuis exagerados, neon, glassmorphism excessivo, sombras muito fortes, cartões extremamente arredondados, partículas desnecessárias, emojis como ícones, animações pesadas e decoração sem função.

## 3. Fluxo de navegação

1. Usuário não autenticado: tela de login com Google.
2. Autenticação oficial.
3. Tela de carregamento enquanto os dados necessários são preparados.
4. Página Início do dashboard.
5. Navegação entre Início, Salas, Configurações e Feedback.
6. Acesso à mesa virtual por uma sala válida.
7. Retorno ao dashboard ao sair da mesa.
8. Ao sair da conta, retornar ao login.

Usuários com sessão válida devem acessar o dashboard sem autenticar novamente. Se a sessão expirar, tratar o estado e retornar ao login conforme o fluxo de autenticação.

## 4. Tela de login

Criar uma tela em área total, com fundo de fantasia medieval, sobreposição escura discreta e painel central elegante. Utilizar a nova logo RollPortal, com bordas finas em bronze e boa leitura em desktop e celular.

Conteúdo:

- Logotipo RollPortal.
- Título: Entre no RollPortal.
- Botão oficial: Continuar com Google.
- Descrição curta: Acesse suas campanhas e salas de RPG.

Reutilizar a autenticação oficial do Google existente, se implementada. Caso não exista, primeiro identificar a arquitetura e os requisitos de integração com o provedor oficial e informar ao responsável quais configurações são necessárias. Nunca solicitar ou armazenar senhas do Google, simular autenticação real, colocar segredos em código público ou substituir contas existentes. Manter sessões válidas, tratar erros e permitir o encerramento correto da sessão.

## 5. Tela de carregamento

Seguir a referência de mapa medieval aprovada anteriormente.

- Imagem de mapa medieval ocupando a tela inteira, usando fundo responsivo e sem deformação.
- Nova logo RollPortal.
- Overlay escuro discreto, mantendo os detalhes do mapa visíveis.
- Barra de progresso fina em ouro envelhecido.
- Texto: Preparando sua aventura...
- Transições suaves na entrada e na saída.
- Evitar portais animados, partículas, brilhos excessivos e atrasos artificiais.

Integrar o visual ao mecanismo real de loading existente. Não criar uma segunda tela independente. Exibir porcentagem somente se for possível medir o progresso real; caso contrário, usar um indicador indeterminado. Priorizar a disponibilidade do conteúdo e tratar falhas de carregamento. Se a tela já tiver sido reformulada, preservar o resultado e apenas integrar a nova marca e o fluxo de login.

## 6. Estrutura do dashboard

Substituir o layout externo centralizado por um dashboard que aproveite a tela, conforme os protótipos anexados.

### Cabeçalho superior

- Nova logo horizontal RollPortal.
- Avatar e identificação da conta Google.
- Acesso às configurações da conta.

### Menu lateral esquerdo

**Navegação**

- Início.
- Salas.

**Minhas aventuras**

- Lista real das campanhas e salas disponíveis.
- Acesso rápido às respectivas salas, respeitando permissões.

**Menu inferior**

- Feedback.
- Configurações.
- Sair.

O item selecionado deverá possuir destaque sutil em ouro envelhecido. No computador, o menu pode ter aproximadamente 220–240 px e ser recolhível; quando recolhido, usar o novo símbolo isolado. No celular, utilizar um menu retrátil.

Não adicionar a opção Meus personagens/My Characters, lojas, assinaturas, classificações de contas ou páginas fictícias. Exibir status online e limites apenas quando houver dados reais.

## 7. Página Início

Exibir uma saudação com o nome real do usuário. Se houver campanha acessada recentemente, apresentar um cartão de destaque:

- Imagem da campanha.
- Nome.
- Papel do usuário (Mestre ou Jogador).
- Botão Continuar aventura.

Quando não houver campanha recente, usar um estado vazio adequado.

Apresentar dois atalhos principais:

- **Criar campanha:** abre o fluxo existente de criação de sala.
- **Entrar com código:** direciona à aba Jogador.

Exibir também as aventuras disponíveis ou recentes quando houver informações reais. Não duplicar desnecessariamente os conteúdos da página Salas nem inventar atividades.

## 8. Página Salas

Manter obrigatoriamente duas abas:

- Mestre.
- Jogador.

Preservar a lógica de alternância e permissões. A aba selecionada terá destaque dourado. Cada aba deve possuir finalidade própria.

## 9. Aba Mestre

Organizar a administração das campanhas criadas pelo usuário.

- Título Minhas campanhas.
- Quantidade utilizada e limite real de salas.
- Grade responsiva de cartões.
- Cartão Nova campanha.

Cada cartão deve apresentar:

- Imagem de capa personalizável em destaque, preferencialmente 16:9.
- Nome da campanha.
- Identificação de Mestre.
- Código da sala.
- Botão Entrar na sala.
- Botão Copiar código com feedback visual.
- Botão Editar.
- Demais ações existentes, respeitando as permissões.

Utilizar superfícies escuras, bordas finas, tipografia serifada nos títulos e botão principal dourado.

### Nova campanha

Adicionar um cartão com borda discreta, preferencialmente tracejada, ícone de adição, título Nova campanha e descrição curta: Crie sua próxima aventura.

Ao clicar, abrir o fluxo de criação existente. Respeitar limites, validações e configurações atuais.

## 10. Aba Jogador

Preservar integralmente as duas funcionalidades essenciais: entrada por código e acesso a salas salvas.

### Entrar em uma sala

Criar um painel com:

- Título Entrar em uma sala.
- Campo Código da sala.
- Campo Nome da sala (opcional).
- Botão Entrar na sala.

Descrição: Insira o código fornecido pelo mestre.

Manter o mecanismo existente de validação do código, o funcionamento do nome opcional, os erros, as permissões de Jogador e o salvamento automático da sala após a entrada bem-sucedida.

### Minhas aventuras salvas

Abaixo do formulário, apresentar os cartões de todas as salas já salvas pelo jogador:

- Imagem de capa.
- Nome da sala.
- Código.
- Identificação de Jogador.
- Botão Entrar na sala.
- Botão Copiar código.
- Botão Editar, conforme permissões.

Permitir reabertura sem digitar novamente o código. Não apagar salas anteriores nem conceder permissões de Mestre.

## 11. Criação e opções da sala

Reformular o formulário existente de criação e edição da campanha, utilizando o mesmo padrão visual.

Incluir:

- Nome da campanha ou da sala salva.
- Imagem de capa.
- Upload de imagem do dispositivo.
- Pré-visualização da capa.
- Alterar imagem.
- Restaurar capa padrão.
- Configurações adicionais já existentes.
- Salvar.
- Cancelar.

Aceitar formatos compatíveis como PNG, JPEG e WebP. Validar formato, tamanho e dimensões dos arquivos e otimizar quando necessário. Usar object-fit: cover e manter a proporção visual. Caso não haja capa, utilizar uma imagem medieval padrão.

Nome e capa deverão persistir após atualizar a página, fechar o navegador ou acessar posteriormente. Reutilizar a persistência existente. Se for necessária uma expansão de armazenamento, analisar a arquitetura e implementar uma solução compatível, sem substituir dados antigos.

**Permissões:** o Mestre poderá editar informações compartilhadas da própria campanha. O Jogador poderá personalizar o nome e a capa da sua sala salva apenas para a própria conta, sem modificar a campanha do Mestre ou os dados dos demais jogadores.

## 12. Configurações

Criar uma página organizada por categorias, com navegação interna e a mesma estética medieval.

### Conta

- Foto de perfil.
- Nome e e-mail da conta conectada.
- Informações da autenticação.
- Encerrar sessão.

### Aparência

- Escala da interface.
- Tamanho dos textos.
- Intensidade/redução de animações.
- Restaurar padrão.

Manter o tema medieval como identidade principal.

### Áudio

- Volume geral.
- Volume de músicas.
- Volume de efeitos sonoros.
- Volume dos dados.
- Sons da interface.
- Silenciar.

Integrar ao sistema de áudio existente.

### Desempenho

Disponibilizar perfis reais quando houver suporte:

- **Econômico:** reduzir animações, sombras e efeitos; priorizar fluidez.
- **Equilibrado:** equilíbrio entre qualidade visual e fluidez; perfil padrão.
- **Qualidade alta:** habilitar efeitos suportados; priorizar qualidade visual.

Não criar perfis que mudem apenas o nome na interface. Preferências locais de desempenho não devem interferir na sessão dos outros usuários.

### Mesa virtual

Preparar a categoria para preferências de sensibilidade de zoom, movimentação do mapa, seleção, comportamento de painéis, exibição da grade e movimentação de tokens.

Implementar somente opções que já possam ser integradas ao sistema atual sem comprometer o funcionamento. O redesign interno da mesa será realizado em uma etapa posterior.

### Atalhos de teclado

- Lista de atalhos existentes e respectivas descrições.
- Personalização, caso haja suporte.
- Restaurar padrão.

### Acessibilidade

- Redução de movimentos.
- Ajuste de escala e legibilidade.
- Contraste.
- Indicadores de foco.
- Navegação por teclado.

### Sobre

- Nova logo RollPortal.
- Nome da plataforma.
- Versão real, quando disponível.
- Informações de atualizações, quando disponíveis.

**Regras:** salvar preferências pelo mecanismo adequado, separando preferências individuais de configurações compartilhadas. Exibir somente controles que funcionem. Para opções que dependam da futura reformulação da mesa, registrar pendências em vez de apresentar controles inoperantes.

## 13. Feedback

Criar um formulário simples, mantendo a identidade visual:

- Categoria: Sugestão, Erro ou Outro.
- Título.
- Descrição.
- Anexo opcional, se houver suporte.
- Botão Enviar feedback.

Integrar a um mecanismo real de recebimento somente se estiver disponível ou devidamente configurado. Caso contrário, registrar a pendência e não simular envio bem-sucedido.

## 14. Design system e responsividade

Criar ou padronizar componentes reutilizáveis: cabeçalhos, menus laterais, botões primários e secundários, cartões, campos, abas, modais, menus de contexto, seletores, tooltips, notificações e indicadores de carregamento.

Definir estados hover, focus, active, disabled, loading e erro. Manter consistência de cores, espaçamentos, tipografia, bordas e ícones. Garantir que o estilo seja reutilizável quando a mesa virtual for reformulada.

- Desktop: menu lateral fixo ou recolhível; grade adaptável; conteúdo aproveita a largura.
- Notebook e tablet: ajustar colunas e largura sem sobreposição.
- Celular: menu retrátil, cartões verticais quando necessário, campos e botões adequados ao toque, sem rolagem horizontal desnecessária.

## 15. Performance

Analisar desempenho antes e depois da mudança e comparar em condições equivalentes, quando possível.

- Otimizar a logo, imagens de fundo e capas, usando WebP/AVIF para capas quando apropriado.
- Pré-carregar apenas recursos essenciais.
- Lazy loading das capas fora da região visível.
- Cache apropriado de recursos estáticos, sem armazenar dados privados de autenticação de forma insegura.
- Carregar componentes não essenciais sob demanda.
- Reduzir requisições duplicadas e renderizações desnecessárias.
- Otimizar fontes e evitar bibliotecas pesadas para efeitos simples.
- Utilizar transições CSS leves, priorizando transform e opacity.
- Respeitar prefers-reduced-motion.
- Não adicionar atrasos artificiais.

Priorizar a disponibilidade do conteúdo e a fluidez, inclusive em computadores modestos.

## 16. Estados da interface

Prever estados visuais para carregamento, nenhuma campanha criada, nenhuma sala salva, código inválido, erro de conexão, sessão expirada, falha na autenticação, limite de salas atingido, imagem indisponível, alterações salvas, falha ao salvar e botões desabilitados.

Todas as mensagens serão em português brasileiro, claras e coerentes com o estado real. Não inventar dados nem simular operações bem-sucedidas.

## 17. Restrições obrigatórias

- Não reconstruir o projeto do zero.
- Não apagar contas, campanhas, salas salvas ou informações existentes.
- Não alterar códigos das salas ou permissões de Mestre e Jogador.
- Não remover validações ou funcionalidades existentes.
- Não alterar o banco de dados sem necessidade; preservar dados e compatibilidade em eventuais migrações.
- Não substituir dados reais por dados fictícios.
- Não expor credenciais.
- Não criar botões sem funcionamento.
- Não introduzir dependências pesadas sem necessidade.
- Não alterar o nome RollPortal.
- Não modificar desnecessariamente o funcionamento interno da mesa virtual.
- **Não reformular a interface interna da mesa virtual nesta etapa.**

## 18. Ordem de implementação

1. Analisar a arquitetura, componentes, rotas, autenticação, persistência e funcionalidades.
2. Criar um ponto de restauração ou cópia de segurança.
3. Centralizar o tema e integrar os novos arquivos de marca.
4. Reformular o login.
5. Integrar a tela de carregamento.
6. Implementar o dashboard e menu lateral.
7. Implementar a página Início.
8. Reformular a aba Mestre.
9. Reformular a aba Jogador.
10. Reformular criação e edição das salas.
11. Implementar configurações funcionais.
12. Implementar Feedback conforme suporte.
13. Otimizar o desempenho e validar a responsividade.
14. Testar e corrigir regressões.

Realizar as mudanças de forma incremental; corrigir falhas essenciais antes de avançar.

## 19. Testes obrigatórios

- Login com Google, persistência da sessão, expiração e saída.
- Navegação entre páginas e abas.
- Criação de campanha e respeito ao limite de salas.
- Edição e persistência de nome e capa.
- Acesso como Mestre e como Jogador.
- Validação de códigos e funcionamento do campo de nome opcional.
- Salvamento e reabertura de salas do Jogador.
- Cópia de códigos.
- Personalização individual do Jogador sem alterar dados do Mestre.
- Configurações realmente suportadas e persistência das preferências.
- Loading sem atrasos artificiais.
- Responsividade em diferentes telas.
- Desempenho antes/depois quando mensurável.
- Ausência de erros relevantes no console.
- Preservação das funcionalidades da mesa virtual.

## 20. Entrega final

Ao concluir, informar:

- Arquivos modificados.
- Componentes criados.
- Alterações realizadas.
- Funcionalidades preservadas.
- Testes realizados e resultados.
- Melhorias de desempenho efetivamente verificadas.
- Pendências técnicas e configurações que dependam da futura reformulação da mesa.

Não afirmar que um recurso funciona ou foi testado se isso não tiver sido verificado.

O resultado deve ser um RollPortal profissional, rápido, organizado, imersivo e visualmente consistente. Utilize os protótipos anexados como referência principal e os novos PNGs do logotipo horizontal e do símbolo isolado como marca oficial.

A interface interna da mesa virtual será trabalhada separadamente na próxima etapa.
