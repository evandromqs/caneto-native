import React from 'react';
import { AppModal, ModalBubble } from '../../ui/AppModal';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createThemedStyles, theme } from '../../ui/theme';

interface Highlight {
  tag: 'novo' | 'melhoria' | 'correcao' | 'design';
  text: string;
}

interface VersionItem {
  version: string;
  date: string;
  title: string;
  highlights: Highlight[];
}

const VERSIONS: VersionItem[] = [
  {
    version: 'v1.3.4',
    date: '21 de Dezembro de 2026',
    title: 'Lojas mais completas e janelas com animaÃ§Ã£o suave',
    highlights: [
      { tag: 'novo', text: 'Lojas mostram aberto/fechado, quantidade de produtos, Ãºltima atualizaÃ§Ã£o e selo de nota fiscal verificada.' },
      { tag: 'novo', text: 'Favoritos, busca por produto com menor preÃ§o e comparaÃ§Ã£o com a sua lista.' },
      { tag: 'novo', text: 'Detalhes da loja em 3 abas (Produtos, Detalhes e Dados), com busca e filtro de preÃ§os confirmados.' },
      { tag: 'melhoria', text: 'Lista de lojas mais rÃ¡pida e cartÃµes com o mesmo formato.' },
      { tag: 'melhoria', text: 'Todas as janelas abrem e fecham com a mesma animaÃ§Ã£o suave.' },
      { tag: 'correcao', text: 'Lojas com preÃ§os cadastrados nÃ£o somem mais da busca.' },
    ],
  },
  {
    version: 'v1.3.3',
    date: '21 de Dezembro de 2026',
    title: 'Primeiro acesso mais rÃ¡pido e permissÃµes mais claras',
    highlights: [
      { tag: 'novo', text: 'Guia de boas-vindas em 3 passos, com opÃ§Ã£o de pular e o botÃ£o Voltar do Android funcionando.' },
      { tag: 'novo', text: 'Sua primeira lista jÃ¡ Ã© criada ao terminar o guia, pronta para adicionar itens.' },
      { tag: 'melhoria', text: 'CÃ¢mera e localizaÃ§Ã£o sÃ£o pedidas sÃ³ na hora de usar, com atalho para Abrir ajustes se estiverem bloqueadas.' },
      { tag: 'correcao', text: 'Sair de uma lista vazia ou finalizar uma compra nÃ£o cria nem apaga listas sozinho.' },
      { tag: 'correcao', text: 'Excluir conta agora mostra o erro real quando algo falha, em vez de dizer que deu certo.' },
      { tag: 'correcao', text: 'O perfil Discreto nÃ£o vira PÃºblico ao concluir o guia, e o GPS nÃ£o fica ligado ao sair de Locais.' },
      { tag: 'design', text: 'Texto de exemplo dos campos mais claro e abertura do app mais rÃ¡pida.' },
    ],
  },
  {
    version: 'v1.3.2',
    date: '15 de Dezembro de 2026',
    title: 'Listas compartilhadas ao vivo, boas-vindas e telas mais limpas',
    highlights: [
      { tag: 'novo', text: 'Barra de progresso no topo da lista; o botÃ£o Finalizar lista aparece quando todos os itens sÃ£o marcados.' },
      { tag: 'novo', text: 'Veja quem estÃ¡ na lista agora e quem estÃ¡ editando cada item, no app e no site.' },
      { tag: 'novo', text: 'Tela de boas-vindas ao entrar na conta, com tudo carregado antes de abrir.' },
      { tag: 'correcao', text: 'Quem entra numa lista pelo QR Code pode adicionar, editar itens e vincular o local.' },
      { tag: 'correcao', text: 'Compartilhar lista com amigo e Listas em comum voltaram a funcionar.' },
      { tag: 'correcao', text: 'Fotos, emojis e nomes dos amigos aparecem certos no Social.' },
      { tag: 'design', text: 'Carregamento com blocos animados e espaÃ§amentos padronizados em todas as telas principais.' },
      { tag: 'melhoria', text: 'Topo da lista mais limpo, sem Colar, Desmarcar e Limpar.' },
    ],
  },
  {
    version: 'v1.3.1',
    date: '14 de Dezembro de 2026',
    title: 'CorreÃ§Ãµes de compras, listas finalizadas e modo escuro',
    highlights: [
      { tag: 'correcao', text: 'Listas finalizadas voltam a mostrar os itens comprados.' },
      { tag: 'correcao', text: 'Reabrir e finalizar de novo cria uma nova compra no histÃ³rico, sem apagar a anterior.' },
      { tag: 'correcao', text: 'Remover amigo agora funciona.' },
      { tag: 'correcao', text: 'Total pago aceita valores com ponto ou vÃ­rgula e nÃ£o grava mais valores errados.' },
      { tag: 'correcao', text: 'Foto da nota fiscal anexa direto, sem gastar a cota de IA.' },
      { tag: 'correcao', text: 'Som e vibraÃ§Ã£o nÃ£o tocam mais em dobro ao adicionar ou marcar itens.' },
      { tag: 'novo', text: 'Barra de aÃ§Ãµes na lista: colar itens, desmarcar todos, limpar comprados e abrir a lixeira.' },
      { tag: 'novo', text: 'OpÃ§Ãµes da lista: finalizar compra parcial, reabrir e duplicar.' },
      { tag: 'melhoria', text: 'Janelas sobem junto com o teclado e o fluxo de finalizar nÃ£o fecha com um toque fora.' },
      { tag: 'design', text: 'Textos em azul mais legÃ­veis no modo escuro e valores no formato R$ 1.234,56.' },
    ],
  },
  {
    version: 'v1.1.0',
    date: '29 de Outubro de 2026',
    title: 'ImportaÃ§Ã£o em lote, aÃ§Ãµes de mercado, tela ativa, vibraÃ§Ã£o e novo fechamento',
    highlights: [
      { tag: 'novo', text: 'Colar Lista Completa: importe mÃºltiplos itens de uma sÃ³ vez colando texto do WhatsApp ou notas.' },
      { tag: 'novo', text: 'AÃ§Ãµes de Mercado: desmarque todos os itens ou limpe os comprados com um Ãºnico toque.' },
      { tag: 'novo', text: 'Tela Sempre Ativa: mantenha a tela do aparelho acesa enquanto faz compras no mercado.' },
      { tag: 'novo', text: 'Resposta TÃ¡til e Sons: vibraÃ§Ã£o e feedback ao marcar itens na lista.' },
      { tag: 'novo', text: 'Perfil de Amigos: veja detalhes e compartilhe listas diretamente no Social.' },
      { tag: 'melhoria', text: 'Fechamento de Compras: fluxo em 3 passos com conferÃªncia de nota fiscal e divergÃªncia de preÃ§o.' },
      { tag: 'melhoria', text: 'Estilo de MarcaÃ§Ã£o: selecione entre cÃ­rculo tradicional e chave deslizante.' },
      { tag: 'melhoria', text: 'Resumo com MÃ©tricas: visualize gastos por categoria e histÃ³rico detalhado das compras.' },
    ],
  },
  {
    version: 'v1.0.8',
    date: '28 de Outubro de 2026',
    title: 'AtualizaÃ§Ãµes contÃ­nuas via EAS e ediÃ§Ã£o aprimorada',
    highlights: [
      { tag: 'novo', text: 'AtualizaÃ§Ãµes Online: recebimento de melhorias JavaScript instantaneamente via EAS Update.' },
      { tag: 'melhoria', text: 'EdiÃ§Ã£o de Itens: teclado numÃ©rico BRL, foto de etiqueta e leitor de cÃ³digo de barras.' },
      { tag: 'melhoria', text: 'Unir Listas: combinaÃ§Ã£o rÃ¡pida de itens de listas abertas.' },
    ],
  },
  {
    version: 'v1.0.7',
    date: '27 de Outubro de 2026',
    title: 'Lixeira local e sincronizaÃ§Ã£o offline com o Supabase',
    highlights: [
      { tag: 'novo', text: 'Lixeira de Itens: retenÃ§Ã£o com desfazer e restauraÃ§Ã£o segura.' },
      { tag: 'melhoria', text: 'SincronizaÃ§Ã£o Local-First: fila de alteraÃ§Ãµes offline que sincroniza ao reconectar.' },
    ],
  },
];

interface ChangelogModalProps {
  visible: boolean;
  onClose: () => void;
}

export function ChangelogModal({ visible, onClose }: ChangelogModalProps) {
  if (!visible) return null;

  const renderBadge = (tag: Highlight['tag']) => {
    switch (tag) {
      case 'novo':
        return (
          <View style={[styles.badge, styles.badgeNovo]}>
            <Ionicons name="sparkles" size={10} color="#059669" />
            <Text style={[styles.badgeText, { color: '#059669' }]}>Novo</Text>
          </View>
        );
      case 'melhoria':
        return (
          <View style={[styles.badge, styles.badgeMelhoria]}>
            <Ionicons name="flash" size={10} color={theme.blueText} />
            <Text style={[styles.badgeText, { color: theme.blueText }]}>Melhoria</Text>
          </View>
        );
      case 'correcao':
        return (
          <View style={[styles.badge, styles.badgeCorrecao]}>
            <Ionicons name="bug" size={10} color="#D97706" />
            <Text style={[styles.badgeText, { color: '#D97706' }]}>CorreÃ§Ã£o</Text>
          </View>
        );
      case 'design':
        return (
          <View style={[styles.badge, styles.badgeDesign]}>
            <Ionicons name="color-palette" size={10} color="#7C3AED" />
            <Text style={[styles.badgeText, { color: '#7C3AED' }]}>Visual</Text>
          </View>
        );
    }
  };

  return (
    <AppModal
      visible={visible}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <ModalBubble style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <View style={styles.dot} />
              <Text style={styles.headerTitle}>Novidades do Caneto</Text>
            </View>
            <Pressable
              onPress={onClose}
              style={styles.closeButton}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
            >
              <Ionicons name="close" size={20} color={theme.muted} />
            </Pressable>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {VERSIONS.map((v, index) => (
              <View key={v.version} style={styles.versionCard}>
                <View style={styles.versionHeader}>
                  <View style={styles.versionBadge}>
                    <Text style={styles.versionBadgeText}>{v.version}</Text>
                  </View>
                  <Text style={styles.versionDate}>{v.date}</Text>
                </View>

                <Text style={styles.versionTitle}>{v.title}</Text>

                <View style={styles.highlightsList}>
                  {v.highlights.map((h, i) => (
                    <View key={i} style={styles.highlightRow}>
                      <View style={styles.highlightBadgeWrapper}>
                        {renderBadge(h.tag)}
                      </View>
                      <Text style={styles.highlightText}>{h.text}</Text>
                    </View>
                  ))}
                </View>

                {index < VERSIONS.length - 1 && <View style={styles.cardDivider} />}
              </View>
            ))}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <Pressable style={styles.doneButton} onPress={onClose}>
              <Text style={styles.doneButtonText}>Entendido</Text>
            </Pressable>
          </View>
        </ModalBubble>
      </View>
    </AppModal>
  );
}

const styles = createThemedStyles(theme =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(2, 6, 23, 0.75)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 16,
    },
    container: {
      width: '100%',
      maxWidth: 520,
      maxHeight: '88%',
      backgroundColor: theme.surface,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: theme.border,
      overflow: 'hidden',
      elevation: 10,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    headerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    dot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: theme.blue,
    },
    headerTitle: {
      color: theme.ink,
      fontFamily: theme.font.bold,
      fontSize: 16,
    },
    closeButton: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.surfaceMuted,
    },
    body: {
      flex: 1,
    },
    bodyContent: {
      padding: 20,
      gap: 18,
    },
    versionCard: {
      gap: 10,
    },
    versionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    versionBadge: {
      backgroundColor: theme.blueSoft,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
    },
    versionBadgeText: {
      color: theme.blueText,
      fontFamily: theme.font.bold,
      fontSize: 12,
    },
    versionDate: {
      color: theme.muted,
      fontFamily: theme.font.regular,
      fontSize: 12,
    },
    versionTitle: {
      color: theme.ink,
      fontFamily: theme.font.bold,
      fontSize: 14,
    },
    highlightsList: {
      gap: 9,
      marginTop: 2,
    },
    highlightRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
    },
    highlightBadgeWrapper: {
      marginTop: 2,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
      borderWidth: 1,
    },
    badgeNovo: {
      backgroundColor: '#ECFDF5',
      borderColor: '#A7F3D0',
    },
    badgeMelhoria: {
      backgroundColor: theme.blueSoft,
      borderColor: theme.blueSoft,
    },
    badgeCorrecao: {
      backgroundColor: '#FFFBEB',
      borderColor: '#FDE68A',
    },
    badgeDesign: {
      backgroundColor: '#F5F3FF',
      borderColor: '#DDD6FE',
    },
    badgeText: {
      fontFamily: theme.font.bold,
      fontSize: 9,
      textTransform: 'uppercase',
    },
    highlightText: {
      flex: 1,
      color: theme.ink,
      fontFamily: theme.font.regular,
      fontSize: 13,
      lineHeight: 18,
    },
    cardDivider: {
      height: 1,
      backgroundColor: theme.border,
      marginTop: 14,
    },
    footer: {
      padding: 16,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    doneButton: {
      minHeight: 46,
      borderRadius: 14,
      backgroundColor: theme.blue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    doneButtonText: {
      color: 'white',
      fontFamily: theme.font.bold,
      fontSize: 14,
    },
  })
);
