import { useEffect, useRef, useState } from 'react';
 import { AppModal, ModalBubble, Presence } from '../../ui/AppModal';
import { ActivityIndicator, Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CameraView, type BarcodeScanningResult } from 'expo-camera';
import { useCameraGate } from '../../ui/PermissionGate';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { CANETO_API } from '../../core/api';
import { makeProductThumbnail, RECEIPT_MAX_SIDE } from '../../core/media/thumbnail';
import { cleanBarcode, isProductBarcode, lookupProductByBarcode } from '../products/barcode';
import { parseNfceQrCode } from '../../core/scanner/nfce';
import { fetchNfceHtmlOnDevice } from '../../core/scanner/sefazClient';
import { assertCanScan, consumeAiScan, readScanQuota, recordLocalAiScan, type ScanQuota } from '../../core/scanner/quota';
import { canetoData } from '../../core/data/supabaseAdapter';
import { supabase } from '../../supabase';
import { createThemedStyles } from '../../ui/theme';
import { getErrorMessage } from '../../ui/error';
import { useReducedMotion } from '../../ui/motion';
import { triggerHaptic } from '../../core/device/haptics';

// Foto menor = captura, envio e reconhecimento mais rápidos (a IA não precisa dos 12 MP do sensor).
const TARGET_PICTURE_SIDE = 1280;

/** Escolhe o menor tamanho de foto com o lado maior >= 1280 px (ou o maior disponível). */
export function pickPictureSize(sizes: string[]): string | undefined {
  const parsed = sizes
    .map(size => { const [w, h] = size.split('x').map(Number); return { size, side: Math.max(w || 0, h || 0), area: (w || 0) * (h || 0) }; })
    .filter(item => item.side > 0)
    .sort((a, b) => a.area - b.area);
  if (!parsed.length) return undefined;
  return (parsed.find(item => item.side >= TARGET_PICTURE_SIDE) ?? parsed[parsed.length - 1]).size;
}

export type CapturedItem = {
  name: string;
  quantity: number;
  unit: string;
  price: number | null;
  categoryId: string;
  ean?: string;
  brand?: string;
  photoUrl?: string;
};

export type CaptureResult = {
  items: CapturedItem[];
  receiptQr?: string;
  receiptPhoto?: string;
  total?: number;
  cnpj?: string;
  storeName?: string;
};

type Mode = 'ean' | 'product' | 'invoice';

export function ScannerModal({ visible, userId, purpose = 'items', onClose, onConfirm }: {
  visible: boolean;
  userId: string;
  purpose?: 'items' | 'receipt';
  onClose: () => void;
  onConfirm: (result: CaptureResult, options?: { openEdit?: boolean }) => Promise<void>;
}) {
  return <Presence visible={visible}><ScannerDialog key={purpose} userId={userId} purpose={purpose} onClose={onClose} onConfirm={onConfirm} /></Presence>;
}

function ScannerDialog({ userId, purpose, onClose, onConfirm }: {
  userId: string;
  purpose: 'items' | 'receipt';
  onClose: () => void;
  onConfirm: (result: CaptureResult, options?: { openEdit?: boolean }) => Promise<void>;
}) {
  const camera = useRef<CameraView>(null);
  const { granted: cameraGranted, blocked, request } = useCameraGate();
  const [mode] = useState<Mode>(purpose === 'receipt' ? 'invoice' : 'ean');
  const [torch, setTorch] = useState(false);
  const [quota, setQuota] = useState<ScanQuota | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<CaptureResult | null>(null);
  const lock = useRef(false);
  const reducedMotion = useReducedMotion();
  const [pictureSize, setPictureSize] = useState<string | undefined>();
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const flash = useRef(new Animated.Value(0)).current;
  const shotIn = useRef(new Animated.Value(0)).current;
  const sweep = useRef(new Animated.Value(0)).current;

  const onCameraReady = () => {
    if (pictureSize) return;
    void camera.current?.getAvailablePictureSizesAsync()
      .then(sizes => setPictureSize(pickPictureSize(sizes)))
      .catch(() => undefined);
  };

  // Clarão rápido no toque, como o obturador de uma câmera.
  const playShutter = () => {
    void triggerHaptic('medium');
    if (reducedMotion) return;
    flash.stopAnimation();
    flash.setValue(0.9);
    Animated.timing(flash, { toValue: 0, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  };

  // A foto congelada encolhe para dentro da moldura e uma linha de leitura passa por ela enquanto a IA analisa.
  useEffect(() => {
    if (!capturedUri) return;
    shotIn.setValue(0);
    Animated.spring(shotIn, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true }).start();
    if (reducedMotion) return;
    sweep.setValue(0);
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [capturedUri, reducedMotion, shotIn, sweep]);

  useEffect(() => {
    void canetoData.profile(userId).then(profile => setQuota(readScanQuota(profile))).catch(() => setQuota(readScanQuota()));
  }, [userId]);

  const remember = (result: CaptureResult) => {
    setDraft(result);
    setError('');
  };

  const lookupEan = async (code: string) => {
    if (!isProductBarcode(code)) throw new Error('Código de barras não reconhecido. Tente aproximar a câmera.');
    const product = await lookupProductByBarcode(code);
    remember({
      items: [{
        name: product?.name || `Produto ${code}`,
        quantity: 1,
        unit: 'un',
        price: null,
        categoryId: product?.categoryId || 'mercearia',
        ean: product?.ean || code,
        brand: product?.brand,
        photoUrl: product?.image,
      }],
    });
    if (!product) setError('Produto não encontrado na Open Food Facts. Confira o nome antes de adicionar.');
  };

  const recognizeBase64 = async (base64: string, thumbnail?: Promise<string>) => {
    const image = `data:image/jpeg;base64,${base64}`;
    const { data: { session } } = await supabase.auth.getSession();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const response = await fetch(`${CANETO_API}/api/products/ai-recognize`, {
      method: 'POST', headers, body: JSON.stringify({ image }),
    });
    const body = await response.json() as { error?: string; product?: { name?: string; brand?: string; categoryId?: string; unit?: string; quantity?: number; price?: number; barcode?: string } };
    if (!response.ok || !body.product?.name) throw new Error(body.error || 'Não foi possível reconhecer o produto.');
    setQuota(recordLocalAiScan());
    const product = body.product;
    const photoUrl = thumbnail ? await thumbnail.catch(() => '') : '';
    remember({
      items: [{
        name: product.name || 'Produto',
        quantity: product.quantity || 1,
        unit: product.unit || 'un',
        price: typeof product.price === 'number' ? product.price : null,
        categoryId: product.categoryId || 'mercearia',
        ean: product.barcode,
        brand: product.brand,
        photoUrl: photoUrl || undefined,
      }],
      receiptPhoto: mode === 'invoice' ? image : undefined,
    });
  };

  const attachReceiptPhoto = (base64: string) => {
    remember({ items: [], receiptPhoto: base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}` });
  };

  const recognizePhoto = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (purpose !== 'receipt') assertCanScan(quota);
      playShutter();
      const shot = await camera.current?.takePictureAsync({ base64: true, quality: 0.5, shutterSound: false });
      if (!shot?.base64) throw new Error('Não foi possível capturar a foto.');
      setCapturedUri(shot.uri);
      if (purpose === 'receipt') attachReceiptPhoto(shot.base64);
      // A miniatura é gerada enquanto a foto vai para a IA, sem esperar uma pela outra.
      else await recognizeBase64(shot.base64, makeProductThumbnail(shot));
    } catch (cause) {
      setError(getErrorMessage(cause));
      void triggerHaptic('error');
    } finally { setBusy(false); setCapturedUri(null); }
  };

  const pickFromGallery = async () => {
    if (busy) return;
    setError('');
    try {
      if (purpose !== 'receipt') assertCanScan(quota);
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.45 });
      if (result.canceled || !result.assets[0]?.base64) return;
      setBusy(true);
      setCapturedUri(result.assets[0].uri);
      // Foto da galeria vem no tamanho original (vários MB): a nota é guardada reduzida, ainda legível.
      if (purpose === 'receipt') attachReceiptPhoto((await makeProductThumbnail(result.assets[0], RECEIPT_MAX_SIDE)) || result.assets[0].base64);
      else await recognizeBase64(result.assets[0].base64, makeProductThumbnail(result.assets[0]));
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally { setBusy(false); setCapturedUri(null); }
  };

  const onBarcode = async (scan: BarcodeScanningResult) => {
    if (lock.current || busy || draft) return;
    lock.current = true;
    void triggerHaptic('success');
    setBusy(true);
    setError('');
    try {
      if (mode === 'invoice') {
        const parsed = parseNfceQrCode(scan.data);
        if (!parsed.chaveAcesso) throw new Error(parsed.erroValidacao || 'QR fiscal não reconhecido.');
        let storeName: string | undefined;
        let total = parsed.valorTotal;
        let items: CapturedItem[] = [];
        let detailError = '';
        try {
          assertCanScan(quota);
          // A SEFAZ bloqueia o servidor; baixamos a nota aqui no celular e o backend só interpreta o HTML.
          const html = await fetchNfceHtmlOnDevice(parsed.urlConsulta);
          const response = await fetch(`${CANETO_API}/api/invoices/parse`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: parsed.urlConsulta || parsed.chaveAcesso, ...(html ? { html } : {}) }),
          });
          const body = await response.json() as { ok?: boolean; error?: string; totalAmount?: number; items?: { name?: string; quantity?: number; unit?: string; price?: number; categoryId?: string }[] };
          if (parsed.cnpj) {
            const company = await fetch(`${CANETO_API}/api/cnpj/${parsed.cnpj}`).then(res => res.json()).catch(() => null) as { ok?: boolean; store?: { nomeFantasia?: string; razaoSocial?: string } } | null;
            storeName = company?.store?.nomeFantasia || company?.store?.razaoSocial;
          }
          if (response.ok || body.ok) {
            await consumeAiScan(userId);
            setQuota(readScanQuota());
          }
          items = (body.items || []).filter(item => item.name).map(item => ({
            name: item.name || 'Item', quantity: item.quantity || 1, unit: item.unit || 'un',
            price: typeof item.price === 'number' ? item.price : null, categoryId: item.categoryId || 'mercearia',
          }));
          total = body.totalAmount || parsed.valorTotal;
          if (!response.ok && !parsed.valorTotal) detailError = body.error || 'A nota foi lida, mas o detalhe fiscal não voltou.';
        } catch (cause) {
          detailError = getErrorMessage(cause);
        }
        remember({
          items: purpose === 'receipt' ? [] : items,
          receiptQr: scan.data, total, cnpj: parsed.cnpjFormatado, storeName,
        });
        if (detailError) setError(detailError);
      } else {
        await lookupEan(cleanBarcode(scan.data));
      }
    } catch (cause) {
      setError(getErrorMessage(cause));
      lock.current = false;
    } finally { setBusy(false); }
  };

  const confirm = async (openEdit = false) => {
    if (!draft) return;
    setBusy(true);
    try {
      await onConfirm(draft, { openEdit });
      onClose();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally { setBusy(false); }
  };

  return <AppModal fullscreen visible onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.floatingOverlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar câmera" />
      <ModalBubble style={styles.floatingCard}>
        <View style={styles.header}>
          <View style={styles.scannerMark}><Ionicons name="scan-outline" size={17} color="#8FABFF" /></View>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{purpose === 'receipt' ? 'Capturar nota fiscal' : 'Capturar produto'}</Text>
            <Text style={styles.headerSubtitle}>{purpose === 'receipt' ? 'QR Code ou foto da nota' : 'Código ou foto'}</Text>
          </View>
          <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar câmera" hitSlop={8}><Ionicons name="close" size={19} color="white" /></Pressable>
        </View>

        {!draft ? <View style={styles.captureArea}>
          {!cameraGranted ? <View style={styles.permissionCard}><View style={styles.permissionIcon}><Ionicons name="camera-outline" size={30} color="#8FABFF" /></View><Text style={styles.permissionTitle}>{blocked ? 'Câmera desativada' : 'Precisamos da sua câmera'}</Text><Text style={styles.permissionText}>{blocked ? 'Ative a câmera nas permissões do Caneto para ler códigos, notas e reconhecer produtos.' : 'Usamos a câmera só para ler códigos, notas fiscais e reconhecer produtos. Nada é gravado sem você confirmar.'}</Text><Pressable style={styles.permissionButton} onPress={() => void request()} accessibilityRole="button"><Text style={styles.primaryText}>{blocked ? 'Abrir ajustes' : 'Permitir câmera'}</Text></Pressable><Pressable onPress={onClose} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.permissionText}>Agora não</Text></Pressable></View> : <>
            <View style={styles.cameraFrame}>
              <CameraView ref={camera} style={styles.camera} facing="back" enableTorch={torch} animateShutter={false} pictureSize={pictureSize} onCameraReady={onCameraReady} barcodeScannerSettings={{ barcodeTypes: purpose === 'receipt' ? ['qr'] : ['ean13', 'ean8', 'upc_a', 'upc_e'] }} onBarcodeScanned={event => { void onBarcode(event); }} />
              <View style={styles.cameraOverlay} pointerEvents="none">
                {!!quota && <View style={styles.quotaOverlay}><Ionicons name="sparkles" size={12} color="#A7F3D0" /><Text style={styles.quotaText}>{quota.scansRemaining}/{quota.scansLimit} IA</Text></View>}
                <View style={styles.scanTarget}><View style={styles.scanLine} /></View>
                <Text style={styles.cameraHint}>{purpose === 'receipt' ? 'Aponte para o QR Code ou toque na câmera para fotografar a nota' : 'Aponte para o código ou toque na câmera'}</Text>
              </View>
              {!!capturedUri && <Animated.View pointerEvents="none" style={[styles.shotWrap, { opacity: shotIn, transform: [{ scale: shotIn.interpolate({ inputRange: [0, 1], outputRange: [1.06, 0.9] }) }] }]}>
                <Image source={{ uri: capturedUri }} style={styles.shotImage} resizeMode="cover" />
                {!reducedMotion && <Animated.View style={[styles.shotSweep, { transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [-10, 290] }) }] }]} />}
                <View style={styles.shotBadge}><ActivityIndicator color="#FFFFFF" size="small" /><Text style={styles.cameraBusyText}>{purpose === 'receipt' ? 'Preparando a foto...' : 'Reconhecendo o produto...'}</Text></View>
              </Animated.View>}
              {busy && !capturedUri && <View style={styles.cameraBusy}><ActivityIndicator color="#FFFFFF" size="large" /><Text style={styles.cameraBusyText}>Buscando o produto...</Text></View>}
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, { opacity: flash }]} />
            </View>
            <View style={styles.footerControls}>
              <Pressable style={({ pressed }) => [styles.sideButton, pressed && styles.capturePressed, busy && styles.disabled]} disabled={busy} onPress={() => void pickFromGallery()} accessibilityLabel="Importar foto da galeria">
                <Ionicons name="images-outline" size={22} color="#FFFFFF" />
              </Pressable>
              <Pressable style={({ pressed }) => [styles.captureButton, pressed && styles.capturePressed, busy && styles.disabled]} disabled={busy} onPress={() => void recognizePhoto()} accessibilityLabel={purpose === 'receipt' ? 'Fotografar nota fiscal' : 'Fotografar produto'}>
                <View style={styles.captureButtonInner}><Ionicons name="camera" size={26} color="#FFFFFF" /></View>
              </Pressable>
              <Pressable style={({ pressed }) => [styles.sideButton, torch && styles.sideButtonActive, pressed && styles.capturePressed]} onPress={() => setTorch(v => !v)} accessibilityLabel={torch ? 'Desligar flash' : 'Ligar flash'}>
                <Ionicons name={torch ? 'flash' : 'flash-outline'} size={22} color={torch ? '#FBBF24' : '#FFFFFF'} />
              </Pressable>
            </View>
          </>}
          {!!error && <View style={styles.errorBanner}><Ionicons name="alert-circle-outline" size={18} color="#FCA5A5" /><Text style={styles.error}>{error}</Text></View>}
        </View> : <ScrollView style={styles.draftScroll} contentContainerStyle={styles.draft} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.draftHeader}><View style={styles.draftIcon}><Ionicons name="scan-outline" size={20} color="#8FABFF" /></View><View style={styles.draftHeading}><Text style={styles.draftTitle}>{mode === 'invoice' ? 'Nota Fiscal Reconhecida' : 'Confirmar Item'}</Text><Text style={styles.draftSubtitle}>Revise os dados antes de salvar</Text></View><Pressable style={styles.draftClose} onPress={() => { setDraft(null); lock.current = false; }} accessibilityLabel="Fechar confirmação"><Ionicons name="close" size={20} color="#CBD5E1" /></Pressable></View>
      {draft.items.map((item, index) => purpose === 'items' ? <View key={`${item.ean || index}`} style={styles.summaryCard}>
        <View style={styles.summaryTop}>
          <View style={styles.summaryVisual}>{item.photoUrl ? <Image source={{ uri: item.photoUrl }} style={styles.productImage} /> : <Ionicons name="cube-outline" size={30} color="#8FABFF" />}</View>
          <View style={styles.summaryInfo}>
            <Text style={styles.summaryName} numberOfLines={2}>{item.name}</Text>
            {!!item.brand && <Text style={styles.summaryMeta} numberOfLines={1}>{item.brand}</Text>}
            <Text style={styles.summaryMeta} numberOfLines={1}>{item.categoryId}{item.ean ? ` · EAN ${item.ean}` : ''}{item.price != null ? ` · ${item.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : ''}</Text>
          </View>
        </View>
      </View> : <View key={`${item.ean || index}`} style={styles.invoiceItem}><View style={styles.invoiceIndex}><Text style={styles.invoiceIndexText}>{index + 1}</Text></View><View style={styles.invoiceCopy}><Text style={styles.invoiceName}>{item.name}</Text><Text style={styles.invoiceMeta}>{item.quantity} {item.unit}{item.price != null ? ` · ${item.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : ''}</Text></View></View>)}
      {(draft.storeName || draft.total != null) && <View style={styles.invoiceSummary}>{!!draft.storeName && <Text style={styles.storeName}>{draft.storeName}</Text>}{draft.total != null && <Text style={styles.invoiceTotal}>Total da nota: {draft.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</Text>}</View>}
      {!!draft.receiptPhoto && !draft.items.length && <Image source={{ uri: draft.receiptPhoto }} style={styles.receiptPhotoPreview} resizeMode="contain" accessibilityLabel="Foto da nota fiscal" />}
      {!draft.items.length && !draft.receiptQr && !draft.receiptPhoto && <Text style={styles.emptyDraft}>Nada identificado.</Text>}
      {!!error && <View style={styles.errorBanner}><Ionicons name="alert-circle-outline" size={18} color="#FCA5A5" /><Text style={styles.error}>{error}</Text></View>}
      <View style={styles.confirmActions}>
        {purpose === 'items' ? (
          <>
            <Pressable style={[styles.secondary, busy && styles.disabled]} disabled={busy} onPress={() => void confirm(true)}>
              <Ionicons name="create-outline" size={17} color="#CBD5E1" />
              <Text style={styles.secondaryText}>Mais info</Text>
            </Pressable>
            <Pressable style={[styles.primary, busy && styles.disabled]} disabled={busy} onPress={() => void confirm(false)}>
              <Ionicons name="checkmark" size={18} color="#FFFFFF" />
              <Text style={styles.primaryText}>Adicionar</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable style={styles.secondary} onPress={() => { setDraft(null); lock.current = false; }}>
              <Ionicons name="refresh-outline" size={18} color="#CBD5E1" />
              <Text style={styles.secondaryText}>Ler de novo</Text>
            </Pressable>
            <Pressable style={[styles.primary, busy && styles.disabled]} disabled={busy} onPress={() => void confirm(false)}>
              <Ionicons name="checkmark" size={19} color="#FFFFFF" />
              <Text style={styles.primaryText}>Usar comprovante</Text>
            </Pressable>
          </>
        )}
      </View>
      {purpose === 'items' && (
        <Pressable style={styles.rescanLink} onPress={() => { setDraft(null); lock.current = false; }}>
          <Ionicons name="refresh-outline" size={15} color="#8FABFF" />
          <Text style={styles.rescanLinkText}>Ler outro código</Text>
        </Pressable>
      )}
    </ScrollView>}
      </ModalBubble>
    </View>
  </AppModal>;
}

const styles = createThemedStyles(theme => StyleSheet.create({
  floatingOverlay: { flex: 1, backgroundColor: 'rgba(2, 6, 23, 0.80)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: '5%', paddingVertical: '10%' },
  floatingCard: { width: '100%', maxHeight: '100%', backgroundColor: '#020817', borderRadius: 24, borderWidth: 1, borderColor: '#1E293B', paddingHorizontal: 14, paddingBottom: 14, overflow: 'hidden' },
  footerControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22, paddingTop: 12 },
  sideButton: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#172033', borderWidth: 1, borderColor: '#334155', alignItems: 'center', justifyContent: 'center' },
  sideButtonActive: { borderColor: '#FBBF24', backgroundColor: 'rgba(251, 191, 36, 0.16)' },
  quotaOverlay: { position: 'absolute', top: 10, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(2, 8, 23, 0.72)', borderWidth: 1, borderColor: 'rgba(167, 243, 208, 0.30)' },
  cameraHint: { marginTop: 12, color: '#E2E8F0', fontFamily: theme.font.semibold, fontSize: 11, textAlign: 'center', paddingHorizontal: 12, textShadowColor: 'rgba(0,0,0,0.75)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  fullscreen: { flex: 1, backgroundColor: '#020817', paddingHorizontal: 16 },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, paddingBottom: 6 },
  close: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#172033', alignItems: 'center', justifyContent: 'center' },
  scannerMark: { width: 32, height: 32, borderRadius: 10, backgroundColor: 'rgba(9,67,241,0.22)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(143,171,255,0.25)' },
  headerText: { flex: 1 },
  headerTitle: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 15 },
  headerSubtitle: { color: '#94A3B8', fontFamily: theme.font.regular, fontSize: 10 },
  quota: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.14)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)' },
  quotaText: { color: '#A7F3D0', fontFamily: theme.font.bold, fontSize: 11 },
  modes: { flexDirection: 'row', gap: 7, marginVertical: 10, padding: 4, borderRadius: 15, backgroundColor: '#0F172A', borderWidth: 1, borderColor: '#1E293B' },
  mode: { flex: 1, minHeight: 43, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5 },
  modeOn: { backgroundColor: theme.blue, borderColor: theme.blue },
  modeText: { color: '#94A3B8', fontFamily: theme.font.semibold, fontSize: 12 },
  modeTextOn: { color: '#FFFFFF' },
  captureArea: { paddingBottom: 4 },
  cameraFrame: { height: 360, borderRadius: 20, overflow: 'hidden', backgroundColor: '#0F172A', borderWidth: 1, borderColor: '#334155' },
  camera: { flex: 1 },
  cameraOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(2,8,23,0.12)' },
  scanTarget: { width: '78%', height: '47%', borderRadius: 20, borderWidth: 2, borderColor: 'rgba(255,255,255,0.72)', justifyContent: 'center', overflow: 'hidden' },
  scanLine: { height: 2, width: '88%', alignSelf: 'center', backgroundColor: '#386BF6', shadowColor: '#386BF6', shadowOpacity: 0.9, shadowRadius: 7, elevation: 4 },
  cameraBusy: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: 'rgba(2,8,23,0.72)' },
  cameraBusyText: { color: '#FFFFFF', fontFamily: theme.font.semibold, fontSize: 13 },
  flash: { backgroundColor: '#FFFFFF' },
  shotWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 18, overflow: 'hidden', borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: '#0F172A' },
  shotImage: { width: '100%', height: '100%' },
  shotSweep: { position: 'absolute', left: 0, right: 0, top: 0, height: 3, backgroundColor: '#386BF6', shadowColor: '#386BF6', shadowOpacity: 0.9, shadowRadius: 10, elevation: 6 },
  shotBadge: { position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 9, borderRadius: 14, backgroundColor: 'rgba(2,8,23,0.78)' },
  instruction: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  instructionText: { color: '#CBD5E1', fontFamily: theme.font.semibold, fontSize: 12, textAlign: 'center' },
  captureButton: { width: 68, height: 68, borderRadius: 34, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.14)' },
  captureButtonInner: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.blue },
  capturePressed: { transform: [{ scale: 0.95 }], opacity: 0.85 },
  permissionCard: { marginTop: 24, padding: 24, borderRadius: 22, alignItems: 'center', gap: 9, backgroundColor: '#0F172A', borderWidth: 1, borderColor: '#334155' },
  permissionIcon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(9,67,241,0.20)' },
  permissionTitle: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 17, textAlign: 'center' },
  permissionText: { color: '#94A3B8', fontFamily: theme.font.regular, fontSize: 13, textAlign: 'center', lineHeight: 20 },
  permissionButton: { minHeight: 46, marginTop: 8, borderRadius: 12, paddingHorizontal: 22, backgroundColor: theme.blue, alignItems: 'center', justifyContent: 'center' },
  primary: { flex: 1.2, minHeight: 48, borderRadius: 12, backgroundColor: theme.blue, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7, paddingHorizontal: 12 },
  primaryText: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 13 },
  secondary: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: '#475569', backgroundColor: '#172033', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 10 },
  secondaryText: { color: '#CBD5E1', fontFamily: theme.font.semibold, fontSize: 13 },
  errorBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 9, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: 'rgba(248,113,113,0.30)', backgroundColor: 'rgba(127,29,29,0.25)' },
  error: { flex: 1, color: '#FCA5A5', fontFamily: theme.font.regular, fontSize: 12, lineHeight: 18 },
  disabled: { opacity: 0.5 },
  draftScroll: { maxHeight: '100%' },
  draft: { gap: 12, paddingVertical: 4, paddingBottom: 12 },
  draftHeader: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: '#0F172A', borderWidth: 1, borderColor: '#273449' },
  draftIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(9,67,241,0.20)' },
  draftHeading: { flex: 1 },
  draftTitle: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 16 },
  draftSubtitle: { color: '#94A3B8', fontFamily: theme.font.regular, fontSize: 11 },
  draftClose: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#172033' },
  row: { flexDirection: 'row', gap: 9 },
  summaryCard: { padding: 14, borderRadius: 16, backgroundColor: '#0F172A', borderWidth: 1, borderColor: '#273449' },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  summaryVisual: { width: 64, height: 64, borderRadius: 14, backgroundColor: '#172033', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  summaryInfo: { flex: 1, minWidth: 0, gap: 3 },
  summaryName: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 15, lineHeight: 20 },
  summaryMeta: { color: '#94A3B8', fontFamily: theme.font.regular, fontSize: 12 },
  rescanLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 6 },
  rescanLinkText: { color: '#8FABFF', fontFamily: theme.font.semibold, fontSize: 12 },
  productDraft: { gap: 7, padding: 13, borderWidth: 1, borderColor: '#273449', borderRadius: 17, backgroundColor: '#0F172A' },
  productVisual: { width: 92, height: 92, borderRadius: 18, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 4, backgroundColor: '#172033', overflow: 'hidden' },
  productImage: { width: '100%', height: '100%' },
  fieldLabel: { color: '#CBD5E1', fontFamily: theme.font.semibold, fontSize: 12, marginTop: 3 },
  field: { minHeight: 44, borderWidth: 1, borderColor: '#334155', backgroundColor: '#111B2E', borderRadius: 10, paddingHorizontal: 11, color: '#FFFFFF', fontFamily: theme.font.semibold, fontSize: 13 },
  flexField: { flex: 1, minWidth: 0 },
  shortField: { width: 92 },
  priceField: { minHeight: 44, flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#334155', backgroundColor: '#111B2E', paddingHorizontal: 11 },
  pricePrefix: { color: '#94A3B8', fontFamily: theme.font.bold, fontSize: 13 },
  priceInput: { flex: 1, color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 16, textAlign: 'center', paddingVertical: 8 },
  invoiceItem: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 13, backgroundColor: '#0F172A', borderWidth: 1, borderColor: '#273449' },
  invoiceIndex: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(9,67,241,0.22)' },
  invoiceIndexText: { color: '#8FABFF', fontFamily: theme.font.bold, fontSize: 12 },
  invoiceCopy: { flex: 1 },
  invoiceName: { color: '#FFFFFF', fontFamily: theme.font.semibold, fontSize: 13 },
  invoiceMeta: { color: '#94A3B8', fontFamily: theme.font.regular, fontSize: 11 },
  invoiceSummary: { padding: 14, borderRadius: 15, backgroundColor: 'rgba(9,67,241,0.18)', borderWidth: 1, borderColor: 'rgba(56,107,246,0.30)' },
  storeName: { color: '#FFFFFF', fontFamily: theme.font.bold, fontSize: 14 },
  invoiceTotal: { color: '#A7F3D0', fontFamily: theme.font.bold, fontSize: 15, marginTop: 3 },
  emptyDraft: { color: '#CBD5E1', fontFamily: theme.font.regular, textAlign: 'center', padding: 20 },
  receiptPhotoPreview: { width: '100%', height: 260, borderRadius: 14, backgroundColor: '#0F172A' },
  confirmActions: { flexDirection: 'row', gap: 9, marginTop: 2 },
}));
