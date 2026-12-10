import { createSignal, createEffect, onMount, onCleanup, Show, For } from 'solid-js';
import { asset } from '~/utils/asset';
import {
  FILTERS,
  FRAMES,
  OCCASIONS,
  loadBrandLogos,
  renderFramedPhoto,
  type FilterId,
  type FrameId,
} from '~/utils/frames';
import {
  playCountdownBeat,
  playShutterFlash,
  playStartChime,
  unlockAudio,
} from '~/utils/sound';
import { launchSparkles } from '~/utils/confetti';
import { createQrDelivery, type QrDeliveryResult } from '~/utils/qrDelivery';

type Stage = 'attract' | 'mirror' | 'countdown' | 'review' | 'deliver';

const COUNTDOWN_COPY: Record<number, string> = {
  5: 'Dê um passinho para trás...',
  4: 'Mostre o caimento do vestido...',
  3: 'Ajeite a postura...',
  2: 'Sorria, Charmosa...',
  1: 'É o seu momento! ✨',
};

// 6 orbiting rose positions around the countdown ring (degrees)
const ORBIT_ANGLES = [0, 60, 120, 180, 240, 300];

// Floating side roses during countdown
const FLOATING_ROSES = [
  { left: '8%', bottom: '18%', delay: '0s', drift: '14px', size: 'h-9' },
  { left: '82%', bottom: '22%', delay: '0.45s', drift: '-16px', size: 'h-10' },
  { left: '14%', bottom: '56%', delay: '0.9s', drift: '18px', size: 'h-8' },
  { left: '78%', bottom: '60%', delay: '1.3s', drift: '-14px', size: 'h-9' },
];

export default function TotemApp() {
  const [stage, setStage] = createSignal<Stage>('attract');
  const [muted, setMuted] = createSignal(false);
  const [timerSeconds, setTimerSeconds] = createSignal<3 | 5>(3);
  const [countdownVal, setCountdownVal] = createSignal(3);
  const [facingMode, setFacingMode] = createSignal<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = createSignal<string | null>(null);
  const [cameraReady, setCameraReady] = createSignal(false);
  const [flashing, setFlashing] = createSignal(false);
  const [isFullscreen, setIsFullscreen] = createSignal(false);

  // Customization state
  const [selectedFrame, setSelectedFrame] = createSignal<FrameId>('gala');
  const [selectedFilter, setSelectedFilter] = createSignal<FilterId>('brilho');
  const [selectedOccasion, setSelectedOccasion] = createSignal<string>(OCCASIONS[0]);

  // Photo buffers & QR delivery
  const [cleanCanvas, setCleanCanvas] = createSignal<HTMLCanvasElement | null>(null);
  const [framedDataUrl, setFramedDataUrl] = createSignal<string>('');
  const [qrDelivery, setQrDelivery] = createSignal<QrDeliveryResult | null>(null);
  const [qrLoading, setQrLoading] = createSignal(false);
  const [shareStatus, setShareStatus] = createSignal<string | null>(null);
  const [idleSeconds, setIdleSeconds] = createSignal(90);

  let videoRef: HTMLVideoElement | undefined;
  let sparkleCanvasRef: HTMLCanvasElement | undefined;
  let fileInputRef: HTMLInputElement | undefined;
  let mediaStream: MediaStream | null = null;
  let countdownInterval: number | undefined;
  let idleInterval: number | undefined;
  let stopSparkles: (() => void) | null = null;
  let renderSeq = 0;

  onMount(() => {
    loadBrandLogos();
  });

  function stopCamera() {
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    setCameraReady(false);
  }

  async function startCamera(mode: 'user' | 'environment' = facingMode()) {
    stopCamera();
    setCameraError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Seu navegador não liberou acesso à câmera. Use HTTPS ou teste com uma foto da galeria.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      mediaStream = stream;
      if (videoRef) {
        videoRef.srcObject = stream;
        await videoRef.play();
        setCameraReady(true);
      }
    } catch {
      setCameraError(
        'Não conseguimos acessar a câmera. Verifique a permissão do navegador ou escolha uma foto da galeria abaixo.'
      );
    }
  }

  // Re-render framed preview whenever clean photo or styling changes
  createEffect(() => {
    const src = cleanCanvas();
    const frame = selectedFrame();
    const filter = selectedFilter();
    const occasion = selectedOccasion();
    if (!src) return;

    const seq = ++renderSeq;
    const renderNow = async () => {
      if (document.fonts?.ready) {
        await document.fonts.ready.catch(() => {});
      }
      const composed = await renderFramedPhoto(src, { frame, filter, occasion });
      if (seq === renderSeq) {
        setFramedDataUrl(composed.toDataURL('image/png'));
      }
    };
    renderNow();
  });

  // Auto-reset timer on Deliver screen (LGPD & kiosk readiness)
  createEffect(() => {
    if (idleInterval) {
      window.clearInterval(idleInterval);
      idleInterval = undefined;
    }
    if (stage() === 'deliver') {
      setIdleSeconds(90);
      idleInterval = window.setInterval(() => {
        setIdleSeconds((prev) => {
          if (prev <= 1) {
            resetSession();
            return 90;
          }
          return prev - 1;
        });
      }, 1000);
    }
  });

  onCleanup(() => {
    stopCamera();
    if (countdownInterval) window.clearInterval(countdownInterval);
    if (idleInterval) window.clearInterval(idleInterval);
    if (stopSparkles) stopSparkles();
  });

  function handleStart() {
    unlockAudio();
    playStartChime(muted());
    setStage('mirror');
    queueMicrotask(() => startCamera(facingMode()));
  }

  function handleToggleCamera() {
    const next = facingMode() === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    startCamera(next);
  }

  function handleToggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen?.()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen?.()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  }

  function triggerCaptureFlow() {
    if (!cameraReady() || !videoRef) return;
    unlockAudio();

    const startVal = timerSeconds();
    setCountdownVal(startVal);
    setStage('countdown');
    playCountdownBeat(startVal, muted());

    let current = startVal;
    countdownInterval = window.setInterval(() => {
      current -= 1;
      if (current >= 1) {
        setCountdownVal(current);
        playCountdownBeat(current, muted());
      } else {
        if (countdownInterval) {
          window.clearInterval(countdownInterval);
          countdownInterval = undefined;
        }
        captureFromVideo();
      }
    }, 1000);
  }

  function captureFromVideo() {
    if (!videoRef) return;
    const vw = videoRef.videoWidth || 1080;
    const vh = videoRef.videoHeight || 1920;

    const snap = document.createElement('canvas');
    snap.width = vw;
    snap.height = vh;
    const ctx = snap.getContext('2d');
    if (ctx) {
      if (facingMode() === 'user') {
        ctx.translate(vw, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(videoRef, 0, 0, vw, vh);
    }

    finishCapture(snap);
  }

  function handleGalleryUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    unlockAudio();

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const snap = document.createElement('canvas');
      snap.width = img.naturalWidth;
      snap.height = img.naturalHeight;
      const ctx = snap.getContext('2d');
      ctx?.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      finishCapture(snap);
    };
    img.src = url;
    input.value = '';
  }

  function finishCapture(snap: HTMLCanvasElement) {
    playShutterFlash(muted());
    setFlashing(true);
    setCleanCanvas(snap);

    window.setTimeout(() => {
      stopCamera();
      setStage('review');
      window.setTimeout(() => {
        if (sparkleCanvasRef) {
          if (stopSparkles) stopSparkles();
          stopSparkles = launchSparkles(sparkleCanvasRef);
        }
      }, 60);
    }, 160);

    window.setTimeout(() => setFlashing(false), 540);
  }

  async function goToDeliver() {
    setStage('deliver');
    setShareStatus(null);
    setQrLoading(true);
    setQrDelivery(null);

    try {
      const result = await createQrDelivery({
        framedDataUrl: framedDataUrl(),
        frame: selectedFrame(),
        occasion: selectedOccasion(),
      });
      setQrDelivery(result);
    } finally {
      setQrLoading(false);
    }
  }

  function handleRetake() {
    setShareStatus(null);
    setQrDelivery(null);
    setCleanCanvas(null);
    setFramedDataUrl('');
    setStage('mirror');
    queueMicrotask(() => startCamera(facingMode()));
  }

  function resetSession() {
    if (countdownInterval) window.clearInterval(countdownInterval);
    if (idleInterval) window.clearInterval(idleInterval);
    stopCamera();
    setCleanCanvas(null);
    setFramedDataUrl('');
    setQrDelivery(null);
    setShareStatus(null);
    setStage('attract');
  }

  async function handleSaveOrShare() {
    const dataUrl = framedDataUrl();
    if (!dataUrl) return;
    setShareStatus(null);

    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], 'rosa-charmosa-previa-festa.png', {
        type: 'image/png',
      });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Prévia da Festa — Rosa Charmosa',
          text: 'Minha prévia de festa na Rosa Charmosa ✨ @rosacharmosavestidos',
        });
        setShareStatus('Foto compartilhada! ✨');
        return;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    }

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'rosa-charmosa-previa-festa.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setShareStatus('Foto salva neste dispositivo! ✨');
  }

  function handlePrint() {
    window.print();
  }

  return (
    <>
      <div class="totem-viewport">
        <div class="totem-shell">
          {/* Hidden file input for gallery test fallback */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            class="hidden"
            onChange={handleGalleryUpload}
          />

          {/* Top utility controls */}
          <div class="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between px-3.5 py-3">
            <Show
              when={stage() !== 'attract'}
              fallback={
                <span class="inline-flex items-center gap-1.5 rounded-full border border-[#C9A961]/30 bg-[#2A1A1E]/60 px-3 py-1 text-[10px] font-normal tracking-[0.22em] text-[#E6D4A7] uppercase backdrop-blur-md">
                  <img src={asset('/logo/tulipa-mark-160.webp')} alt="" class="h-3.5 w-auto" />
                  Prévia Fase 1
                </span>
              }
            >
              <button
                type="button"
                onClick={resetSession}
                class="pointer-events-auto flex h-9 items-center gap-1.5 rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/70 px-3 text-[11px] font-normal tracking-wider text-[#FBF7F4] uppercase backdrop-blur-md transition active:scale-95"
              >
                <span>✕</span>
                <span>Início</span>
              </button>
            </Show>

            <div class="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                aria-label={muted() ? 'Ativar som' : 'Silenciar som'}
                onClick={() => setMuted((m) => !m)}
                class="flex h-9 w-9 items-center justify-center rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/70 text-sm text-[#FBF7F4] backdrop-blur-md transition active:scale-95"
                title={muted() ? 'Ativar som' : 'Silenciar'}
              >
                {muted() ? '🔇' : '🔊'}
              </button>
              <button
                type="button"
                aria-label="Tela cheia"
                onClick={handleToggleFullscreen}
                class="flex h-9 w-9 items-center justify-center rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/70 text-xs text-[#FBF7F4] backdrop-blur-md transition active:scale-95"
                title={isFullscreen() ? 'Sair da tela cheia' : 'Tela cheia (modo totem)'}
              >
                {isFullscreen() ? '⤢' : '⛶'}
              </button>
            </div>
          </div>

          {/* =========================================================
              STAGE 1: ATTRACT / STANDBY (Official Rose + Gala Mood)
              ========================================================= */}
          <Show when={stage() === 'attract'}>
            <div class="stage-enter relative flex h-full w-full flex-col items-center justify-between overflow-hidden px-6 pt-14 pb-7 text-center">
              {/* Animated bokeh + floating subtle roses */}
              <div class="pointer-events-none absolute inset-0 overflow-hidden">
                <div class="bokeh-orb-a absolute -top-16 -left-16 h-72 w-72 rounded-full bg-[#E9A8B8]/25 blur-3xl" />
                <div class="bokeh-orb-b absolute top-1/3 -right-20 h-80 w-80 rounded-full bg-[#C9A961]/22 blur-3xl" />
                <div class="bokeh-orb-c absolute -bottom-20 left-1/4 h-72 w-72 rounded-full bg-[#8A4552]/40 blur-3xl" />
                {/* Watermark rose like Hero.astro */}
                <img
                  src={asset('/logo/tulipa-mark-160.webp')}
                  alt=""
                  class="absolute -right-6 bottom-20 h-44 w-auto rotate-12 opacity-[0.09] blur-[0.5px]"
                />
                <img
                  src={asset('/logo/tulipa-mark-160.webp')}
                  alt=""
                  class="absolute -left-5 top-28 h-32 w-auto -rotate-12 opacity-[0.08]"
                />
                <div class="absolute inset-3.5 rounded-2xl border border-[#C9A961]/25" />
                <div class="absolute inset-5 rounded-xl border border-[#E9A8B8]/12" />
              </div>

              {/* Official Brand Lockup (Rose + ROSA CHARMOSA + vestidos de festa) */}
              <div class="relative z-10 flex flex-col items-center">
                <img
                  src={asset('/logo/rosa-charmosa-dark-800.webp')}
                  alt="Rosa Charmosa — vestidos de festa"
                  class="h-28 w-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.45)] sm:h-32"
                />
                <div class="mt-3 flex items-center justify-center gap-2.5 text-[#E6D4A7]">
                  <span class="h-px w-8 bg-gradient-to-r from-transparent to-[#C9A961]/80" />
                  <span class="text-[10px] font-normal tracking-[0.3em] uppercase">
                    Espelho das Charmosas
                  </span>
                  <span class="h-px w-8 bg-gradient-to-l from-transparent to-[#C9A961]/80" />
                </div>
              </div>

              {/* Editorial Hero Invitation (Cormorant Garamond 300 + Jost 300) */}
              <div class="relative z-10 flex max-w-xs flex-col items-center">
                <h1 class="font-serif text-[2.45rem] leading-[1.06] font-light tracking-tight text-[#FBF7F4] sm:text-[2.75rem]">
                  Veja como você vai{' '}
                  <span class="italic text-[#E9A8B8]">brilhar na festa</span>
                </h1>

                <div class="mt-3.5 flex items-center justify-center gap-2.5 text-[#C9A961]/80" aria-hidden="true">
                  <span class="h-px w-10 bg-gradient-to-r from-transparent to-[#C9A961]/70" />
                  <span class="text-[10px]">✦</span>
                  <span class="h-px w-10 bg-gradient-to-l from-transparent to-[#C9A961]/70" />
                </div>

                <p class="mt-3 text-sm leading-relaxed font-light text-[#F4D4DC]/85">
                  Pose com o seu vestido, viva a contagem mágica e leve sua lembrança pelo QR Code ou impressa na hora.
                </p>

                <button
                  type="button"
                  onClick={handleStart}
                  class="cta-glow shimmer-bar mt-7 flex items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-8 py-4 text-xs font-medium tracking-[0.2em] text-[#2A1A1E] uppercase transition duration-200 hover:brightness-105 active:scale-95"
                >
                  <span>Começar minha prévia</span>
                  <span class="text-sm">✦</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef?.click()}
                  class="mt-3.5 text-xs font-light tracking-widest text-[#E6D4A7]/80 underline decoration-[#C9A961]/40 underline-offset-4 transition hover:text-[#FBF7F4]"
                >
                  ou testar com uma foto da galeria
                </button>
              </div>

              {/* LGPD footer */}
              <div class="relative z-10 max-w-xs text-[10px] leading-relaxed font-light text-[#FBF7F4]/55">
                <p>Sua foto é usada apenas para esta lembrança e removida automaticamente em até 24h (LGPD).</p>
              </div>
            </div>
          </Show>

          {/* =========================================================
              STAGE 2 & 3: LIVE MIRROR + ROSE-BLOOMING 3-2-1 TIMER
              ========================================================= */}
          <Show when={stage() === 'mirror' || stage() === 'countdown'}>
            <div class="stage-enter relative flex h-full w-full flex-col bg-[#16080b]">
              <video
                ref={videoRef}
                autoplay
                playsinline
                muted
                class="h-full w-full object-cover transition-transform duration-300"
                classList={{
                  '-scale-x-100': facingMode() === 'user',
                  'scale-[1.03]': stage() === 'countdown',
                }}
              />

              {/* Subtle Studio Viewfinder Corners + top rose emblem */}
              <div class="pointer-events-none absolute inset-4 z-10">
                <span class="absolute top-0 left-0 h-7 w-7 border-t-2 border-l-2 border-[#E6D4A7]/75" />
                <span class="absolute top-0 right-0 h-7 w-7 border-t-2 border-r-2 border-[#E6D4A7]/75" />
                <span class="absolute bottom-0 left-0 h-7 w-7 border-b-2 border-l-2 border-[#E6D4A7]/75" />
                <span class="absolute bottom-0 right-0 h-7 w-7 border-b-2 border-r-2 border-[#E6D4A7]/75" />
              </div>

              {/* Camera Error / Fallback */}
              <Show when={cameraError()}>
                <div class="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#3F1A20]/95 px-7 text-center">
                  <img
                    src={asset('/logo/tulipa-mark-160.webp')}
                    alt=""
                    class="mb-4 h-16 w-auto drop-shadow-[0_6px_18px_rgba(233,168,184,0.35)]"
                  />
                  <h2 class="font-serif text-3xl font-light text-[#FBF7F4]">Câmera indisponível</h2>
                  <p class="mt-2 max-w-xs text-sm font-light text-[#F4D4DC]/85">{cameraError()}</p>
                  <div class="mt-6 flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => startCamera(facingMode())}
                      class="rounded-full border border-[#C9A961] px-6 py-3 text-xs font-normal tracking-[0.18em] text-[#E6D4A7] uppercase"
                    >
                      Tentar novamente
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef?.click()}
                      class="rounded-full bg-[#C9A961] px-6 py-3 text-xs font-medium tracking-[0.18em] text-[#2A1A1E] uppercase"
                    >
                      Escolher foto da galeria
                    </button>
                  </div>
                </div>
              </Show>

              {/* MIRROR CONTROLS */}
              <Show when={stage() === 'mirror' && !cameraError()}>
                <div class="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center bg-gradient-to-t from-[#2A1A1E]/95 via-[#2A1A1E]/60 to-transparent px-5 pt-14 pb-6">
                  <p class="mb-4 inline-flex items-center gap-2 rounded-full border border-[#E6D4A7]/30 bg-[#2A1A1E]/65 px-4 py-1.5 text-xs font-light tracking-wider text-[#FBF7F4]/90 backdrop-blur-md">
                    <img src={asset('/logo/tulipa-mark-160.webp')} alt="" class="h-4 w-auto" />
                    <span>Enquadre o vestido e toque para começar</span>
                  </p>

                  <div class="pointer-events-auto flex w-full max-w-xs items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setTimerSeconds((t) => (t === 3 ? 5 : 3))}
                      class="flex h-12 w-12 flex-col items-center justify-center rounded-full border border-[#FBF7F4]/25 bg-[#2A1A1E]/75 text-[#FBF7F4] backdrop-blur-md transition active:scale-95"
                      title="Tempo da contagem"
                    >
                      <span class="text-sm font-medium leading-none">{timerSeconds()}s</span>
                      <span class="mt-0.5 text-[9px] tracking-wider text-[#E6D4A7] uppercase">timer</span>
                    </button>

                    <button
                      type="button"
                      disabled={!cameraReady()}
                      onClick={triggerCaptureFlow}
                      class="cta-glow flex h-20 w-20 items-center justify-center rounded-full border-[3px] border-[#E6D4A7] bg-gradient-to-br from-[#E9A8B8] via-[#C9A961] to-[#A88845] p-1.5 shadow-2xl transition active:scale-90 disabled:opacity-50"
                      aria-label="Tirar foto"
                    >
                      <span class="flex h-full w-full items-center justify-center rounded-full border border-[#FBF7F4]/70 bg-[#FBF7F4]/15 text-[11px] font-medium tracking-[0.18em] text-[#2A1A1E] uppercase">
                        FOTO
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleCamera}
                      class="flex h-12 w-12 items-center justify-center rounded-full border border-[#FBF7F4]/25 bg-[#2A1A1E]/75 text-base text-[#FBF7F4] backdrop-blur-md transition active:scale-95"
                      title="Trocar câmera"
                    >
                      🔄
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => fileInputRef?.click()}
                    class="pointer-events-auto mt-3.5 text-[11px] font-light tracking-widest text-[#E6D4A7]/85 uppercase underline underline-offset-4"
                  >
                    Usar foto da galeria
                  </button>
                </div>
              </Show>

              {/* VIBRANT ROSE-BLOOMING 3, 2, 1 COUNTDOWN */}
              <Show when={stage() === 'countdown'}>
                <div class="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center overflow-hidden bg-radial from-transparent via-[#3F1A20]/25 to-[#3F1A20]/70">
                  {/* Floating rising brand roses on sides */}
                  <For each={FLOATING_ROSES}>
                    {(rose) => (
                      <img
                        src={asset('/logo/tulipa-mark-160.webp')}
                        alt=""
                        class={`rose-float absolute w-auto opacity-70 drop-shadow-[0_4px_14px_rgba(233,168,184,0.65)] ${rose.size}`}
                        style={{
                          left: rose.left,
                          bottom: rose.bottom,
                          'animation-delay': rose.delay,
                          '--drift-x': rose.drift,
                        }}
                      />
                    )}
                  </For>

                  <For each={[countdownVal()]}>
                    {(num) => (
                      <div class="flex flex-col items-center">
                        <div class="relative flex h-64 w-64 items-center justify-center">
                          {/* Radiant rose + gold glow aura */}
                          <div class="absolute inset-4 rounded-full bg-gradient-to-tr from-[#E9A8B8]/40 via-[#C9A961]/30 to-[#F4D4DC]/20 blur-2xl" />

                          {/* Orbiting crown of 6 official Rosa Charmosa roses */}
                          <div class="rose-orbit absolute inset-0">
                            <For each={ORBIT_ANGLES}>
                              {(deg) => (
                                <div
                                  class="absolute top-1/2 left-1/2"
                                  style={{
                                    transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(-116px)`,
                                  }}
                                >
                                  <img
                                    src={asset('/logo/tulipa-mark-160.webp')}
                                    alt=""
                                    class="h-8 w-auto drop-shadow-[0_2px_10px_rgba(233,168,184,0.8)]"
                                  />
                                </div>
                              )}
                            </For>
                          </div>

                          {/* Blooming center rose watermark behind the number */}
                          <img
                            src={asset('/logo/tulipa-mark-160.webp')}
                            alt=""
                            class="rose-bloom-bg absolute h-36 w-auto drop-shadow-[0_0_24px_rgba(233,168,184,0.55)]"
                          />

                          {/* Animated SVG gold/rose ring */}
                          <svg class="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] -rotate-90" viewBox="0 0 200 200">
                            <defs>
                              <linearGradient id="rc-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stop-color="#E9A8B8" />
                                <stop offset="50%" stop-color="#E6D4A7" />
                                <stop offset="100%" stop-color="#C9A961" />
                              </linearGradient>
                            </defs>
                            <circle
                              cx="100"
                              cy="100"
                              r="90"
                              fill="rgba(42, 26, 30, 0.36)"
                              stroke="rgba(251, 247, 244, 0.24)"
                              stroke-width="2.5"
                            />
                            <circle
                              cx="100"
                              cy="100"
                              r="90"
                              fill="none"
                              stroke="url(#rc-ring-grad)"
                              stroke-width="6"
                              stroke-linecap="round"
                              class="ring-sweep"
                            />
                          </svg>

                          {/* Giant Cormorant Garamond editorial numeral */}
                          <span class="countdown-num relative z-10 font-serif text-[7.8rem] leading-none font-light text-[#FBF7F4] drop-shadow-[0_10px_28px_rgba(42,26,30,0.85)]">
                            {num}
                          </span>
                        </div>

                        <p class="caption-rise mt-5 inline-flex items-center gap-2 rounded-full border border-[#E6D4A7]/45 bg-[#3F1A20]/85 px-6 py-2 font-serif text-2xl font-light italic text-[#FBF7F4] shadow-xl backdrop-blur-md">
                          <span>{COUNTDOWN_COPY[num] ?? 'Sorria, Charmosa! ✨'}</span>
                        </p>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>

          {/* =========================================================
              STAGE 4: REVEAL & PERSONALIZATION (ZERO HIDDEN CARDS!)
              ========================================================= */}
          <Show when={stage() === 'review'}>
            <div class="stage-enter relative flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#3F1A20] via-[#2F1318] to-[#230E12] px-3.5 pt-13 pb-4">
              {/* Photo Reveal Viewport — shrinks gracefully so ALL cards below fit cleanly */}
              <div class="relative flex min-h-0 flex-1 items-center justify-center py-1.5">
                <div class="photo-reveal shimmer-bar relative aspect-[9/16] h-full max-h-full max-w-full overflow-hidden rounded-2xl border border-[#C9A961]/50 shadow-[0_16px_44px_rgba(0,0,0,0.62)]">
                  <Show when={framedDataUrl()}>
                    <img
                      src={framedDataUrl()}
                      alt="Sua prévia da festa"
                      class="h-full w-full object-contain"
                    />
                  </Show>
                </div>
              </div>

              {/* Personalization Panel — ALL 4 frames + ALL 3 lights + ALL occasions visible! */}
              <div class="mt-2 flex shrink-0 flex-col gap-2">
                {/* 4 Molduras in a clean 2x2 grid (nothing clipped/hidden) */}
                <div class="grid grid-cols-2 gap-1.5">
                  <For each={FRAMES}>
                    {(frame) => (
                      <button
                        type="button"
                        onClick={() => setSelectedFrame(frame.id)}
                        class="flex items-center justify-between rounded-xl border px-3 py-1.5 text-left transition active:scale-[0.98]"
                        classList={{
                          'border-[#E6D4A7] bg-[#C9A961]/22 text-[#FBF7F4] shadow-[0_0_0_1px_rgba(230,212,167,0.3)]':
                            selectedFrame() === frame.id,
                          'border-[#FBF7F4]/14 bg-[#2A1A1E]/65 text-[#FBF7F4]/80':
                            selectedFrame() !== frame.id,
                        }}
                      >
                        <div class="min-w-0">
                          <span class="block truncate text-[11px] font-medium tracking-wide">
                            {frame.label}
                          </span>
                          <span class="block truncate text-[9px] font-light text-[#E6D4A7]/75">
                            {frame.subtitle}
                          </span>
                        </div>
                        <Show when={selectedFrame() === frame.id}>
                          <span class="ml-1 text-[10px] text-[#E6D4A7]">✦</span>
                        </Show>
                      </button>
                    )}
                  </For>
                </div>

                {/* 3 Lighting Filters in 3-column grid */}
                <div class="grid grid-cols-3 gap-1.5">
                  <For each={FILTERS}>
                    {(flt) => (
                      <button
                        type="button"
                        onClick={() => setSelectedFilter(flt.id)}
                        class="rounded-full border py-1 text-center text-[10px] font-normal tracking-wide transition"
                        classList={{
                          'border-[#E9A8B8] bg-[#E9A8B8]/22 text-[#FBF7F4]':
                            selectedFilter() === flt.id,
                          'border-[#FBF7F4]/14 bg-[#2A1A1E]/50 text-[#FBF7F4]/70':
                            selectedFilter() !== flt.id,
                        }}
                      >
                        {flt.label}
                      </button>
                    )}
                  </For>
                </div>

                {/* Occasion Tags — wrapped cleanly, zero hidden overflow */}
                <div class="flex flex-wrap justify-center gap-1">
                  <For each={OCCASIONS}>
                    {(occ) => (
                      <button
                        type="button"
                        onClick={() => setSelectedOccasion(occ)}
                        class="rounded-full border px-2.5 py-0.5 text-[10px] font-light transition"
                        classList={{
                          'border-[#C9A961] bg-[#C9A961]/25 font-normal text-[#E6D4A7]':
                            selectedOccasion() === occ,
                          'border-[#FBF7F4]/12 bg-transparent text-[#FBF7F4]/68':
                            selectedOccasion() !== occ,
                        }}
                      >
                        {occ}
                      </button>
                    )}
                  </For>
                </div>

                {/* Primary Actions */}
                <div class="mt-0.5 grid grid-cols-5 gap-2">
                  <button
                    type="button"
                    onClick={handleRetake}
                    class="col-span-2 rounded-full border border-[#FBF7F4]/25 bg-[#2A1A1E]/80 py-3 text-[11px] font-normal tracking-[0.14em] text-[#FBF7F4] uppercase transition active:scale-95"
                  >
                    Tirar outra
                  </button>
                  <button
                    type="button"
                    onClick={goToDeliver}
                    class="col-span-3 rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] py-3 text-[11px] font-medium tracking-[0.16em] text-[#2A1A1E] uppercase shadow-lg transition active:scale-95"
                  >
                    Gerar QR Code ✦
                  </button>
                </div>
              </div>
            </div>
          </Show>

          {/* =========================================================
              STAGE 5: DELIVERY — REAL SCANNABLE QR CODE + PRINT + SHARE
              ========================================================= */}
          <Show when={stage() === 'deliver'}>
            <div class="stage-enter relative flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#3F1A20] via-[#2C1116] to-[#1D0B0E] px-4 pt-13 pb-4 text-center">
              {/* Header */}
              <div class="shrink-0">
                <h2 class="font-serif text-[1.75rem] leading-tight font-light text-[#FBF7F4]">
                  Ficou <span class="italic text-[#E9A8B8]">deslumbrante</span>, Charmosa!
                </h2>
                <p class="mt-0.5 text-[11px] font-light text-[#F4D4DC]/85">
                  Escaneie o QR Code com seu celular para pegar a foto ou imprima agora.
                </p>
              </div>

              {/* Balanced 2-Column Center: Framed Photo (Left) + Official Scannable QR Card (Right) */}
              <div class="my-2.5 grid min-h-0 flex-1 grid-cols-2 items-center gap-3">
                {/* Left: Photo Preview */}
                <div class="flex h-full min-h-0 items-center justify-center">
                  <div class="relative aspect-[9/16] h-full max-h-full max-w-full overflow-hidden rounded-xl border border-[#C9A961]/55 shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
                    <Show when={framedDataUrl()}>
                      <img
                        src={framedDataUrl()}
                        alt="Foto pronta Rosa Charmosa"
                        class="h-full w-full object-contain"
                      />
                    </Show>
                  </div>
                </div>

                {/* Right: Scannable QR Code Card (Totem -> Customer's Phone) */}
                <div class="flex flex-col items-center justify-center rounded-2xl border border-[#C9A961]/60 bg-[#FBF7F4] p-3 text-[#2A1A1E] shadow-[0_16px_42px_rgba(0,0,0,0.55)]">
                  <img
                    src={asset('/logo/tulipa-mark-160.webp')}
                    alt="Rosa Charmosa"
                    class="mb-1 h-7 w-auto"
                  />
                  <p class="font-serif text-base leading-tight font-medium text-[#5F2A33]">
                    Leve no celular
                  </p>

                  <div class="my-2 flex aspect-square w-full max-w-[164px] items-center justify-center rounded-xl border border-[#C9A961]/35 bg-[#FBF7F4] p-1.5">
                    <Show
                      when={!qrLoading() && qrDelivery()?.qrDataUrl}
                      fallback={
                        <span class="text-[11px] text-[#5A4248]">Gerando QR...</span>
                      }
                    >
                      <img
                        src={qrDelivery()!.qrDataUrl}
                        alt="QR Code para pegar sua foto no celular"
                        class="h-full w-full object-contain"
                      />
                    </Show>
                  </div>

                  <p class="text-[10px] leading-snug font-normal text-[#5A4248]">
                    Aponte a câmera do celular para abrir sua foto
                  </p>

                  <Show when={qrDelivery()}>
                    <a
                      href={qrDelivery()!.pickupUrl}
                      target="_blank"
                      rel="noopener"
                      class="mt-1.5 text-[9px] font-medium tracking-wider text-[#5F2A33] uppercase underline underline-offset-2"
                    >
                      {qrDelivery()!.mode === 'cloud' ? 'Link ativo (24h LGPD)' : 'Ver tela do celular ↗'}
                    </a>
                  </Show>
                </div>
              </div>

              {/* Action Buttons */}
              <div class="flex shrink-0 flex-col gap-2">
                <Show when={shareStatus()}>
                  <p class="text-[11px] font-normal text-[#E6D4A7]">{shareStatus()}</p>
                </Show>

                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handlePrint}
                    class="cta-glow shimmer-bar rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] py-3 text-[11px] font-medium tracking-[0.14em] text-[#2A1A1E] uppercase transition active:scale-95"
                  >
                    🖨 Imprimir foto
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveOrShare}
                    class="rounded-full border border-[#E6D4A7]/50 bg-[#2A1A1E]/80 py-3 text-[11px] font-normal tracking-[0.12em] text-[#E6D4A7] uppercase transition active:scale-95"
                  >
                    Salvar aqui ✨
                  </button>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStage('review')}
                    class="rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/55 py-2.5 text-[10px] font-normal tracking-[0.14em] text-[#FBF7F4] uppercase transition active:scale-95"
                  >
                    Trocar moldura
                  </button>
                  <button
                    type="button"
                    onClick={handleRetake}
                    class="rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/55 py-2.5 text-[10px] font-normal tracking-[0.14em] text-[#FBF7F4] uppercase transition active:scale-95"
                  >
                    Nova foto
                  </button>
                </div>

                <div class="flex items-center justify-between pt-0.5 text-[10px] font-light text-[#FBF7F4]/55">
                  <span>
                    {qrDelivery()?.mode === 'cloud'
                      ? 'LGPD: expira em 24h'
                      : 'Preview estático · conecte Cloudflare R2 p/ foto real no QR'}
                  </span>
                  <span class="shrink-0 pl-2">Reinicia em {idleSeconds()}s</span>
                </div>
              </div>
            </div>
          </Show>

          {/* Champagne Flash Overlay */}
          <Show when={flashing()}>
            <div class="flash-overlay pointer-events-none absolute inset-0 z-40" />
          </Show>

          {/* Sparkle + Rose Confetti Canvas Overlay */}
          <canvas
            ref={sparkleCanvasRef}
            class="pointer-events-none absolute inset-0 z-40 h-full w-full"
          />
        </div>
      </div>

      {/* Print-only Full-Bleed Portrait */}
      <Show when={framedDataUrl()}>
        <div class="print-only-photo">
          <img src={framedDataUrl()} alt="Lembrança Rosa Charmosa" />
        </div>
      </Show>
    </>
  );
}
