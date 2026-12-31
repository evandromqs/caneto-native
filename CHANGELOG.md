# Changelog e plano de correções — Caneto Native

Este arquivo combina o plano de correções da migração web → nativo com o histórico de versões.
Cada versão abaixo tem escopo fechado, critério de aceite e arquivos esperados.

## Política de versionamento

- **PATCH** (`1.1.x`): correção de integridade, perda de dados ou bug bloqueante.
- **MINOR** (`1.2+`): paridade funcional/visual com a web.
- `versionCode` do Android é sempre incrementado e nunca reutilizado.
- `app.json` e `package.json` devem ter a mesma versão; o workflow de APK valida isso.
- Toda release gera tag `vX.Y.Z`; o workflow `.github/workflows/build-apk.yml` publica o APK.

## Mapa de versões

| Versão | Tipo | Correção | Origem na auditoria | status |
| --- | --- | --- | --- | --- |
| 1.1.2 | PATCH | Limpar comprados move todos os itens para a lixeira | P0.1 | Publicado |
| 1.1.3 | PATCH | Remover amigo usa a tabela `friendships` | P0.4 | Incluído na 1.3.1 |
| 1.1.4 | PATCH | Reabrir limpa pendência fiscal; histórico não é sobrescrito | P0.5 | Incluído na 1.3.1 |
| 1.1.5 | PATCH | Fila de sync resiste a erro permanente (dead-letter) | P0.7 | Pulado |
| 1.1.6 | PATCH | Tamanho de fonte, alto contraste e notificações com efeito real | P0.6 | Pulado |
| 1.1.7 | PATCH | Fotos de produto/etiqueta/recibo no Supabase Storage | P0.2 | Pulado |
| 1.1.8 | PATCH | Publicação de `store_prices` ao finalizar compra | P0.3 | Pulado |
| 1.2.0 | MINOR | Compra completa: foto do cupom, anexar depois, loja/histórico completos, CTA de finalizar e nova lista ao concluir | P1 | Publicado |
| 1.2.1 | PATCH | Corrige encerramento instantâneo ao abrir: remove `expo-av` (sem versão para o SDK 57) e adia módulos nativos | Crash no start | Publicado |
| 1.2.2 | MINOR | Conta: onboarding com perfil/@/visibilidade/preferências, avatar, troca de senha, excluir conta e tela de upgrade | P1 | Planejado |
| 1.2.3 | MINOR | Captura: lanterna, trocar câmera, galeria, modo etiqueta, modo lista e auditoria de nota | P1 | Planejado |
| 1.3.0 | MINOR | Social: presença, ranking com amigos e push real | P1 | Planejado |
| 1.3.1 | PATCH | Revisão geral: correções de compra, social, UI e modo escuro | Revisão de código | Publicado |
| 1.3.2 | MINOR | Lista ao vivo, barra de progresso, boas-vindas, skeletons e Social corrigida | Pedidos do Evandro | Publicado |
| 1.3.5 | PATCH | Ícone, leitura do EAN (Open Food Facts), miniatura da foto, avisos no design do app e captura mais rápida | Pedidos do Evandro | Publicado |
| 1.3.6 | PATCH | Vincular loja por distância com atacadistas, falhas silenciosas e fotos de etiqueta/nota reduzidas | Pedidos do Evandro | Publicação pendente |
| 1.3.3 | MINOR | Itens: observações, etiqueta com IA, nutrição/OFF, preço promocional, voz e multi-add inline | P1 | Planejado |
| 1.4.0 | MINOR | Locais: favoritos, métricas/ofertas e catálogo vivo | P1 | Planejado |
| 1.4.1 | PATCH | QA final, matriz de paridade atualizada, docs e alinhamento de versões | P2 | Planejado |

---

## v1.1.2 — Integridade da exclusão em lote (2026-11-03)

**Status:** Publicado

### Correções

- **P0.1 — Limpar comprados apagava apenas o último item.**
  O fluxo anterior chamava `startDeleteItem` em loop, mas mantinha um único item pendente; os demais voltavam após o refresh e nunca eram removidos do Supabase.
  Agora todos os itens comprados são movidos para a lixeira local em uma única operação, removidos da lista local de uma vez e enfileirados individualmente para exclusão no servidor.

### Arquivos

- `src/features/cart/trashRepository.ts`: nova `movePurchasedItemsToTrash`.
- `App.tsx`: `onClearPurchased` usa a operação em lote e atualiza a lixeira.

### Critério de aceite

- Com 3 ou mais itens comprados, “Limpar” remove todos da lista.
- Após matar o app e reabrir, nenhum item removido reaparece.
- Todos os itens removidos aparecem na lixeira e podem ser restaurados.
- Itens não marcados permanecem intactos.

---

## v1.3.6 — Lojas por perto e falhas silenciosas (2026-12-31)

**Status:** Publicação pendente (versionCode 28)

- Vincular loja: ordem só por distância (`compareByDistance`) e busca de supermercados + atacadistas juntos (`searchNearbyStores`). A rota `/api/places` do web também foi corrigida num branch do repo caneto (Nearby Search por distância), ainda fora do main.
- Adicionar produto sugerido, adicionar produtos de uma loja e excluir produto mostram o erro em vez de falhar em silêncio.
- Foto da etiqueta guardada com até 1024 px e da nota da galeria com até 1600 px (antes no tamanho original).
- Não testado em aparelho físico antes da publicação.

## v1.3.5 — Ícone, EAN, miniatura e avisos do app (2026-12-31)

**Status:** Publicado (versionCode 27)

- Ícone adaptável com a caneta do Caneto na área segura, fundo branco, ícone temático em traço e ícone de notificação próprio (antes eram as camadas de exemplo do Expo).
- Código de barras: consulta direta à Open Food Facts de produção (User-Agent, variações UPC-A/EAN-13), com a rota do Caneto como reserva. A rota do servidor apontava para o ambiente de teste da OFF.
- Foto do produto gravada como miniatura JPEG de 512 px (data URI), inclusive na captura com IA; nova dependência `expo-image-manipulator`.
- `Alert.alert` substituído por `appAlert` (avisos no design do app) e mensagens técnicas traduzidas.
- Captura: foto em ~1280 px, leitor só com formatos de produto, miniatura em paralelo e animação de obturador com linha de leitura.
- Não testado em aparelho físico antes da publicação.

## v1.3.2 — Lista ao vivo, boas-vindas e telas mais limpas (2026-12-15)

**Status:** Publicado

### Novo

- Topo da lista em edição igual ao web app: Itens marcados/total, Teto, Carrinho e barra de progresso azul. O botão "Finalizar lista" aparece acima da caixa de digitar só com todos os itens marcados.
- Removidos do código o contador "pendentes · no carrinho" e os botões Colar, Desmarcar e Limpar (`BatchImportModal`, `uncheckAllItems`, `movePurchasedItemsToTrash`). A lixeira continua no menu da lista.
- Presença ao vivo no canal `presence-list-<id>`, o mesmo do web app: faixa "Ao vivo" e selo "Fulano está editando" no item.
- Tela de boas-vindas ao entrar ou trocar de conta; listas, perfil, compras e amigos são carregados antes da tela inicial.
- Skeleton loading em Listas, Social, Ajustes, Locais e QR de compartilhar.

### Correções

- Lista compartilhada pelo QR: membro editor pode vincular o local pela RPC `set_list_store` (migração `20261215_shared_list_editors.sql` no repositório caneto, já aplicada no Supabase). Lista só de leitura mostra aviso no lugar do rodapé.
- Social: `SocialFriend.userId` separado do id da amizade; compartilhar lista e "Listas em comum" usavam o id errado. Perfis por id e @usuário com fallback na RPC `get_target_user_profile`; foto privada escondida.
- Avatar único (foto, emoji com ou sem prefixo, inicial) em Social, detalhes do amigo, Ajustes e Meu perfil.
- Permissão da lista sempre vem do servidor ao mesclar com o cache local.

### Design

- Medidas de layout no tema (`theme.layout`) aplicadas em Listas, lista aberta, Locais, Social e Ajustes.

---

## v1.3.1 — Revisão geral de falhas e UX (2026-12-14)

**Status:** Publicado

### Correções

- **P0.4 — Remover amigo:** `removeFriendship` usava a tabela inexistente `friends`; agora exclui de `friendships`, confere se o usuário faz parte da amizade e mostra o erro na tela.
- **P0.5 — Reabrir lista:** reabrir limpa a nota pendente e o comprovante da compra anterior e arquiva o histórico (`history-<lista>` → `history-<lista>-<data>`), então finalizar de novo cria um registro novo.
- **Lista finalizada sem itens:** a tela da lista finalizada (ou de visualizador) não mostrava os itens comprados; agora aparecem no bloco "No carrinho".
- **Total pago:** "12.50" era gravado como R$ 1.250,00 e campo vazio virava R$ 0,00. Novo `parseMoneyInput` aceita vírgula ou ponto e usa o total calculado se o campo estiver vazio.
- **Edição de item:** o modal fechava mesmo quando o salvamento falhava; agora o erro aparece e as edições ficam.
- **Nota fiscal por foto:** no modo recibo, a foto era enviada ao reconhecimento de produto (falhava e gastava cota de IA); agora é anexada direto.
- **Cota de IA esgotada:** o botão da câmera não dava retorno; agora mostra a mensagem.
- **Colar lista:** preços com vírgula ("R$ 24,90") eram quebrados em dois itens; erros de importação agora aparecem.
- **Som e vibração em dobro** ao adicionar ou marcar itens.
- **Câmera/galeria no item:** pede permissão antes e mostra erro em vez de falhar em silêncio; leitor de código de barras não dispara busca duplicada.
- **Entrar por QR:** leitura não dispara pedidos duplicados; o polling de pedidos de acesso não reinicia a cada atualização da lista.
- **Selo do Social** mostrava a quantidade de amigos como notificação.
- **Formas de pagamento** com acento (Débito, Crédito) e compras sem forma registrada não contam mais como crédito.

### Melhorias de UX

- Barra de ações na lista: contagem, Colar, Desmarcar, Limpar (com confirmação) e Lixeira.
- Opções da lista: Finalizar compra (parcial), Reabrir e Duplicar; Excluir e Compartilhar só para o dono.
- Janelas (`ModalSheet`) sobem com o teclado no Android; o fluxo de finalizar não fecha com toque fora.
- Botão "Reabrir" dentro da lista finalizada.
- Mensagem "Tudo no carrinho!" quando todos os itens estão marcados.
- Modo escuro: novo token `blueText` e `blueLight` mais claro para textos e ícones azuis legíveis.
- Valores em R$ no padrão pt-BR, espaço inferior correto no Social e em Locais, versão exibida sem ".0" extra e botão para buscar atualização online.

### CI

- Actions atualizadas para versões com Node 24 (`checkout`, `setup-node`, `setup-java`, `upload-artifact` @v5).
- O arquivo `.sha256` agora contém só o nome do APK, permitindo `sha256sum -c`.

---

## v1.1.3 — Remoção de amigo (planejado)

- Corrigir `removeFriendship` para excluir de `friendships` (hoje usa `friends`, tabela inexistente).
- Aceite: remover amigo em qualquer direção some da lista imediatamente e após refresh.

## v1.1.4 — Reabertura e histórico (planejado)

- Limpar `pendingReceipt` ao reabrir lista concluída.
- Não sobrescrever o histórico da compra anterior ao finalizar uma lista reaberta.
- Aceite: reabrir → finalizar gera um novo registro; o anterior continua no histórico.

## v1.1.5 — Fila de sync resistente (planejado)

- Mover operações com erro permanente para dead-letter após N tentativas.
- Expor contagem de itens não sincronizados na UI.
- Aceite: uma operação inválida não bloqueia as seguintes.

## v1.1.6 — Preferências reais (planejado)

- Aplicar tamanho de fonte e alto contraste em todo o app.
- Exibir e persistir o toggle de notificações apenas com permissão real.
- Aceite: alterar preferência muda a UI imediatamente e após reabrir o app.

## v1.1.7 — Fotos na nuvem (planejado)

- Upload de produto, etiqueta e recibo para bucket do Supabase; salvar caminho/URL no item.
- Migrar URIs locais existentes.
- Aceite: foto aparece em outro dispositivo e no app web.

## v1.1.8 — Base colaborativa de preços (planejado)

- Publicar preços confirmados/estimados em `store_prices` ao finalizar compra.
- Aceite: loja recém-utilizada aparece com catálogo na aba Locais em outro dispositivo.

## v1.2.0 — Compra completa (2026-11-03)

**Status:** Publicado

> Salto deliberado sobre 1.1.3–1.1.8. As correções pendentes dessas versões continuam válidas e serão retomadas após esta release, na ordem do mapa acima. O `versionCode` passou de 11 para 12.

### Correções e melhorias

- **Foto do comprovante no modo nota.** O passo 2 agora mostra a miniatura da foto capturada, permite remover e ler outra nota sem sair do fluxo, e exibe local/CNPJ identificados.
- **Anexar nota depois.** Lista finalizada com `pendingReceipt` ganhou o botão “Anexar nota ou escanear recibo”, que valida o comprovante e atualiza lista + histórico sem refazer a compra.
- **Dados completos da loja no histórico.** `loadHistory` passou a trazer endereço, CNPJ, forma de pagamento, pendência fiscal, comprovante e total detectado. O histórico mostra esses dados, prévia dos itens e o comprovante expansível.
- **CTA de finalizar na lista.** A área de compras exibe “Finalizar compra” com o total dos itens comprados (ou o estimado), abrindo o fluxo de 3 passos sem passar pelo menu.
- **Nova lista ao concluir.** Depois de finalizar, o app abre a próxima lista em aberto; se não existir, cria “Minha Lista de Compras” e já entra nela.
- **Recriar compra preserva categoria.** Listas recriadas a partir do histórico mantêm a categoria original dos itens.

### Arquivos

- `src/features/purchases/repository.ts`: `attachReceipt`, histórico completo, persistência de endereço/CNPJ da loja, categoria na recriação.
- `src/features/purchases/PurchaseModals.tsx`: preview/remoção do comprovante, histórico expandido.
- `src/features/cart/ShoppingListScreen.tsx`: CTA de finalizar, ação de anexar nota, endereço na lista concluída.
- `App.tsx`: wiring do anexo tardio e troca/criação de lista após finalizar.

### Critério de aceite

- Finalizar sem nota mantém a pendência visível e permite anexar o comprovante depois.
- Foto capturada no modo nota aparece no passo 2 e no histórico.
- Histórico exibe loja, endereço, CNPJ, pagamento e itens da compra.
- “Finalizar compra” aparece na lista e abre o fluxo de 3 passos.
- Ao concluir, o usuário cai na próxima lista aberta ou em uma lista nova criada automaticamente.

---

## v1.2.1 — Correção do encerramento instantâneo (2026-11-03)

**Status:** Publicado

> Causa confirmada no aparelho (Galaxy A51, Android 13) via `adb logcat`: `java.lang.UnsatisfiedLinkError` ao carregar `libexpo-av.so` (`cannot locate symbol ...facebook::jsi::Value::asObject`), a partir de `expo.modules.av.AVManager`. O pacote era registrado na criação da instância React e encerrava o processo antes da primeira tela. O APK 1.2.1 foi instalado e aberto no mesmo aparelho sem crash.

### Correções

- **`expo-av` incompatível com o SDK 57.** A dependência não existe na lista de módulos do SDK 57 (`bundledNativeModules`) e era registrada no binário nativo mesmo sem uso. O módulo nativo derrubava o processo antes de qualquer tela aparecer. A dependência foi removida; os efeitos sonoros (que já eram um stub sem áudio) não dependem mais dela.
- **Módulos nativos carregados sob demanda.** `expo-notifications` passou a ser requerido apenas quando solicitado, evitando falha de inicialização em ambientes sem o módulo.
- **Tela de erro em vez de fechamento.** `src/app/index.tsx` agora envolve o app em um `ErrorBoundary`; uma falha de renderização mostra a mensagem e um botão “Tentar novamente” em vez de encerrar.
- **`versionCode` 12 → 13.** Como o `runtimeVersion` usa `appVersion`, o novo APK ignora qualquer atualização EAS publicada para a 1.2.0.

### Arquivos

- `package.json` / `package-lock.json`: remoção de `expo-av`.
- `src/core/device/sounds.ts`: sem carregamento de `expo-av`.
- `src/core/device/notifications.ts`: carregamento sob demanda.
- `src/app/index.tsx`: `ErrorBoundary` de inicialização.
- `app.json`: versão 1.2.1 e `versionCode` 13.

### Critério de aceite

- Instalar o APK 1.2.1 e abrir: o app permanece aberto e chega à tela de login/lista.
- Nenhum crash nativo no `adb logcat -b crash` durante a abertura.
- Listas, sincronização e o fluxo de compra da 1.2.0 continuam funcionando.

---

## v1.2.2 — Conta e plano (planejado)

- Onboarding com perfil, @, visibilidade e preferências; avatar/emoji; disponibilidade de @; visibilidade discreta; troca de senha; exclusão de conta; tela de upgrade com cota.

## v1.2.3 — Captura completa (planejado)

- Lanterna, troca de câmera, galeria, modo etiqueta (`/api/label`), modo lista e auditoria de nota.

## v1.3.0 — Social e notificações (planejado)

- Presença em listas, ranking com amigos e push com token no perfil.

## v1.3.2 — Itens avançados (planejado)

- Observações, etiqueta com IA, nutrição/Open Food Facts, preço promocional, ditado por voz e multi-add inline.

## v1.4.0 — Locais avançados (planejado)

- Favoritos, métricas/ofertas e catálogo vivo.

## v1.4.1 — Qualidade (planejado)

- Atualizar `docs/MATRIZ_QA_PARIDADE_ANDROID.md`, testes ponta a ponta e alinhamento de versões web/nativo.
