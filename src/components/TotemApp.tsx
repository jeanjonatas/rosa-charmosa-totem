import { createSignal, createEffect, onCleanup, Show, For } from 'solid-js';
import { asset } from '~/utils/asset';
import {
  FILTERS,
  FRAMES,
  OCCASIONS,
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

type Stage = 'attract' | 'mirror' | 'countdown' | 'review' | 'deliver';

const COUNTDOWN_COPY: Record<number, string> = {
  5: 'Dê um passinho para trás...',
  4: 'Mostre o caimento do vestido...',
  3: 'Ajeite a postura...',
  2: 'Sorria, Charmosa...',
  1: 'É o seu momento! ✨',
};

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

  // Captured photo buffers (clean photo kept in memory for instant re-framing & future Phase 2 AI)
  const [cleanCanvas, setCleanCanvas] = createSignal<HTMLCanvasElement | null>(null);
  const [framedDataUrl, setFramedDataUrl] = createSignal<string>('');
  const [shareStatus, setShareStatus] = createSignal<string | null>(null);
  const [idleSeconds, setIdleSeconds] = createSignal(90);

  let videoRef: HTMLVideoElement | undefined;
  let sparkleCanvasRef: HTMLCanvasElement | undefined;
  let fileInputRef: HTMLInputElement | undefined;
  let mediaStream: MediaStream | null = null;
  let countdownInterval: number | undefined;
  let idleInterval: number | undefined;
  let stopSparkles: (() => void) | null = null;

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
        'Seu navegador não liberou acesso à câmera. Use HTTPS (GitHub Pages) ou teste com uma foto da galeria.'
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

    const renderNow = () => {
      const composed = renderFramedPhoto(src, { frame, filter, occasion });
      setFramedDataUrl(composed.toDataURL('image/png'));
    };

    if (document.fonts?.ready) {
      document.fonts.ready.then(renderNow).catch(renderNow);
    } else {
      renderNow();
    }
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
      // Match mirror preview on front camera so pose looks natural to the guest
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

  function handleRetake() {
    setShareStatus(null);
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
      // User cancelled share sheet — don't trigger fallback download
      if ((err as Error)?.name === 'AbortError') return;
    }

    // Desktop / fallback direct download
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'rosa-charmosa-previa-festa.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setShareStatus('Foto salva no seu dispositivo! ✨');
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

          {/* Top utility controls (Sound + Fullscreen) */}
          <div class="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between p-4">
            <Show
              when={stage() !== 'attract'}
              fallback={
                <span class="rounded-full border border-[#C9A961]/30 bg-[#2A1A1E]/55 px-3 py-1 text-[10px] font-medium tracking-[0.22em] text-[#E6D4A7] uppercase backdrop-blur-md">
                  Prévia Fase 1
                </span>
              }
            >
              <button
                type="button"
                onClick={resetSession}
                class="pointer-events-auto flex h-10 items-center gap-1.5 rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/65 px-3.5 text-xs tracking-wider text-[#FBF7F4] uppercase backdrop-blur-md transition active:scale-95"
              >
                <span>✕</span>
                <span>Início</span>
              </button>
            </Show>

            <div class="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                aria-label={muted() ? 'Ativar som' : 'Silenciar som'}
                onClick={() => setMuted((m) => !m)}
                class="flex h-10 w-10 items-center justify-center rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/65 text-base text-[#FBF7F4] backdrop-blur-md transition active:scale-95"
                title={muted() ? 'Ativar som' : 'Silenciar'}
              >
                {muted() ? '🔇' : '🔊'}
              </button>
              <button
                type="button"
                aria-label="Tela cheia"
                onClick={handleToggleFullscreen}
                class="flex h-10 w-10 items-center justify-center rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/65 text-sm text-[#FBF7F4] backdrop-blur-md transition active:scale-95"
                title={isFullscreen() ? 'Sair da tela cheia' : 'Tela cheia (modo totem)'}
              >
                {isFullscreen() ? '⤢' : '⛶'}
              </button>
            </div>
          </div>

          {/* =========================================================
              STAGE 1: ATTRACT / STANDBY (Gala Party Mood)
              ========================================================= */}
          <Show when={stage() === 'attract'}>
            <div class="stage-enter relative flex h-full w-full flex-col items-center justify-between overflow-hidden px-7 pt-16 pb-8 text-center">
              {/* Animated party bokeh background */}
              <div class="pointer-events-none absolute inset-0 overflow-hidden">
                <div class="bokeh-orb-a absolute -top-16 -left-16 h-72 w-72 rounded-full bg-[#E9A8B8]/25 blur-3xl" />
                <div class="bokeh-orb-b absolute top-1/3 -right-20 h-80 w-80 rounded-full bg-[#C9A961]/22 blur-3xl" />
                <div class="bokeh-orb-c absolute -bottom-20 left-1/4 h-72 w-72 rounded-full bg-[#8A4552]/40 blur-3xl" />
                {/* Hairline luxury border */}
                <div class="absolute inset-4 rounded-2xl border border-[#C9A961]/25" />
                <div class="absolute inset-6 rounded-xl border border-[#E9A8B8]/12" />
              </div>

              {/* Brand Header */}
              <div class="relative z-10 flex flex-col items-center">
                <img
                  src={asset('/logo/rosa-charmosa-dark-560.webp')}
                  alt="Rosa Charmosa"
                  class="h-24 w-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.45)] sm:h-28"
                />
                <span class="mt-3 inline-flex items-center gap-2 text-[11px] font-medium tracking-[0.3em] text-[#E6D4A7] uppercase">
                  <span class="h-px w-6 bg-[#C9A961]" />
                  Espelho das Charmosas
                  <span class="h-px w-6 bg-[#C9A961]" />
                </span>
              </div>

              {/* Center hero invitation */}
              <div class="relative z-10 flex max-w-xs flex-col items-center">
                <p class="font-serif text-[2.55rem] leading-[1.06] font-normal tracking-tight text-[#FBF7F4] sm:text-[2.85rem]">
                  Veja como você vai <span class="italic text-[#E9A8B8]">brilhar</span> na festa
                </p>
                <p class="mt-4 text-sm leading-relaxed font-light text-[#F4D4DC]/85">
                  Pose com o seu vestido, viva a contagem regressiva e leve sua lembrança personalizada na hora.
                </p>

                <button
                  type="button"
                  onClick={handleStart}
                  class="cta-glow shimmer-bar mt-9 flex items-center justify-center gap-3 rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-9 py-4.5 text-sm font-medium tracking-[0.2em] text-[#2A1A1E] uppercase transition duration-200 hover:brightness-105 active:scale-95"
                >
                  <span>Começar minha prévia</span>
                  <span class="text-base">✨</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef?.click()}
                  class="mt-4 text-xs tracking-widest text-[#E6D4A7]/75 underline decoration-[#C9A961]/40 underline-offset-4 transition hover:text-[#FBF7F4]"
                >
                  ou testar com uma foto da galeria
                </button>
              </div>

              {/* LGPD footer */}
              <div class="relative z-10 max-w-xs text-[11px] leading-relaxed text-[#FBF7F4]/55">
                <p>Sua foto é processada apenas no seu navegador para esta lembrança e não fica armazenada no totem.</p>
              </div>
            </div>
          </Show>

          {/* =========================================================
              STAGE 2 & 3: LIVE MIRROR + VIBRANT 3-2-1 COUNTDOWN
              ========================================================= */}
          <Show when={stage() === 'mirror' || stage() === 'countdown'}>
            <div class="stage-enter relative flex h-full w-full flex-col bg-[#16080b]">
              {/* Live Video Feed */}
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

              {/* Subtle Studio Viewfinder Corners */}
              <div class="pointer-events-none absolute inset-5 z-10">
                <span class="absolute top-0 left-0 h-8 w-8 border-t-2 border-l-2 border-[#E6D4A7]/75" />
                <span class="absolute top-0 right-0 h-8 w-8 border-t-2 border-r-2 border-[#E6D4A7]/75" />
                <span class="absolute bottom-0 left-0 h-8 w-8 border-b-2 border-l-2 border-[#E6D4A7]/75" />
                <span class="absolute bottom-0 right-0 h-8 w-8 border-b-2 border-r-2 border-[#E6D4A7]/75" />
              </div>

              {/* Camera Error / Fallback Overlay */}
              <Show when={cameraError()}>
                <div class="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#3F1A20]/95 px-8 text-center">
                  <img src={asset('/tulipa.svg')} alt="" class="mb-4 h-12 w-auto opacity-80 invert" />
                  <p class="font-serif text-2xl text-[#FBF7F4]">Câmera indisponível</p>
                  <p class="mt-2 max-w-xs text-sm text-[#F4D4DC]/85">{cameraError()}</p>
                  <div class="mt-6 flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => startCamera(facingMode())}
                      class="rounded-full border border-[#C9A961] px-6 py-3 text-xs font-medium tracking-[0.18em] text-[#E6D4A7] uppercase"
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

              {/* MIRROR CONTROLS (hidden during countdown) */}
              <Show when={stage() === 'mirror' && !cameraError()}>
                <div class="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center bg-gradient-to-t from-[#2A1A1E]/95 via-[#2A1A1E]/55 to-transparent px-6 pt-16 pb-8">
                  <p class="mb-5 rounded-full border border-[#E6D4A7]/30 bg-[#2A1A1E]/60 px-4 py-1.5 text-xs tracking-wider text-[#FBF7F4]/90 backdrop-blur-md">
                    Enquadre o vestido e toque para começar ✨
                  </p>

                  <div class="pointer-events-auto flex w-full max-w-xs items-center justify-between">
                    {/* Timer toggle 3s / 5s */}
                    <button
                      type="button"
                      onClick={() => setTimerSeconds((t) => (t === 3 ? 5 : 3))}
                      class="flex h-12 w-12 flex-col items-center justify-center rounded-full border border-[#FBF7F4]/25 bg-[#2A1A1E]/75 text-[#FBF7F4] backdrop-blur-md transition active:scale-95"
                      title="Tempo da contagem"
                    >
                      <span class="text-sm font-medium leading-none">{timerSeconds()}s</span>
                      <span class="mt-0.5 text-[9px] tracking-wider text-[#E6D4A7] uppercase">timer</span>
                    </button>

                    {/* Giant Shutter Button */}
                    <button
                      type="button"
                      disabled={!cameraReady()}
                      onClick={triggerCaptureFlow}
                      class="cta-glow flex h-22 w-22 items-center justify-center rounded-full border-[3px] border-[#E6D4A7] bg-gradient-to-br from-[#E9A8B8] via-[#C9A961] to-[#A88845] p-1.5 shadow-2xl transition active:scale-90 disabled:opacity-50"
                      aria-label="Tirar foto"
                    >
                      <span class="flex h-full w-full items-center justify-center rounded-full border border-[#FBF7F4]/70 bg-[#FBF7F4]/15 text-xs font-semibold tracking-[0.18em] text-[#2A1A1E] uppercase">
                        FOTO
                      </span>
                    </button>

                    {/* Switch Front/Back Camera */}
                    <button
                      type="button"
                      onClick={handleToggleCamera}
                      class="flex h-12 w-12 items-center justify-center rounded-full border border-[#FBF7F4]/25 bg-[#2A1A1E]/75 text-lg text-[#FBF7F4] backdrop-blur-md transition active:scale-95"
                      title="Trocar câmera"
                    >
                      🔄
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => fileInputRef?.click()}
                    class="pointer-events-auto mt-4 text-[11px] tracking-widest text-[#E6D4A7]/80 uppercase underline underline-offset-4"
                  >
                    Usar foto da galeria
                  </button>
                </div>
              </Show>

              {/* VIBRANT 3, 2, 1 COUNTDOWN OVERLAY */}
              <Show when={stage() === 'countdown'}>
                <div class="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-radial from-transparent via-[#3F1A20]/25 to-[#3F1A20]/65">
                  <For each={[countdownVal()]}>
                    {(num) => (
                      <div class="flex flex-col items-center">
                        <div class="relative flex h-56 w-56 items-center justify-center">
                          {/* Vibrant radial aura */}
                          <div class="absolute inset-4 rounded-full bg-gradient-to-tr from-[#E9A8B8]/35 via-[#C9A961]/30 to-transparent blur-2xl" />

                          {/* Animated SVG gold/rose ring */}
                          <svg class="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 200 200">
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
                              fill="rgba(42, 26, 30, 0.34)"
                              stroke="rgba(251, 247, 244, 0.22)"
                              stroke-width="3"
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

                          {/* Giant serif number */}
                          <span class="countdown-num font-serif text-[8.5rem] leading-none font-normal text-[#FBF7F4] drop-shadow-[0_10px_28px_rgba(42,26,30,0.75)]">
                            {num}
                          </span>
                        </div>

                        <p class="caption-rise mt-6 rounded-full border border-[#E6D4A7]/40 bg-[#3F1A20]/80 px-6 py-2 font-serif text-2xl italic text-[#FBF7F4] shadow-xl backdrop-blur-md">
                          {COUNTDOWN_COPY[num] ?? 'Sorria, Charmosa! ✨'}
                        </p>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>

          {/* =========================================================
              STAGE 4: REVEAL & FRAME PERSONALIZATION
              ========================================================= */}
          <Show when={stage() === 'review'}>
            <div class="stage-enter relative flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#3F1A20] via-[#2F1318] to-[#230E12] px-4 pt-15 pb-5">
              {/* Photo Reveal Viewport */}
              <div class="relative flex min-h-0 flex-1 items-center justify-center py-2">
                <div class="photo-reveal shimmer-bar relative aspect-[9/16] h-full max-h-full overflow-hidden rounded-2xl border border-[#C9A961]/45 shadow-[0_20px_55px_rgba(0,0,0,0.65)]">
                  <Show when={framedDataUrl()}>
                    <img
                      src={framedDataUrl()}
                      alt="Sua prévia da festa"
                      class="h-full w-full object-contain"
                    />
                  </Show>
                </div>
              </div>

              {/* Personalization Panel */}
              <div class="mt-2 flex flex-col gap-2.5">
                {/* Molduras */}
                <div class="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
                  <For each={FRAMES}>
                    {(frame) => (
                      <button
                        type="button"
                        onClick={() => setSelectedFrame(frame.id)}
                        class="flex shrink-0 flex-col items-start rounded-xl border px-3.5 py-2 text-left transition active:scale-95"
                        classList={{
                          'border-[#E6D4A7] bg-[#C9A961]/22 text-[#FBF7F4]':
                            selectedFrame() === frame.id,
                          'border-[#FBF7F4]/12 bg-[#2A1A1E]/60 text-[#FBF7F4]/75':
                            selectedFrame() !== frame.id,
                        }}
                      >
                        <span class="text-xs font-medium tracking-wide">{frame.label}</span>
                        <span class="text-[10px] text-[#E6D4A7]/75">{frame.subtitle}</span>
                      </button>
                    )}
                  </For>
                </div>

                {/* Luz / Filtro + Ocasião */}
                <div class="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                  <For each={FILTERS}>
                    {(flt) => (
                      <button
                        type="button"
                        onClick={() => setSelectedFilter(flt.id)}
                        class="shrink-0 rounded-full border px-3 py-1 text-[11px] transition"
                        classList={{
                          'border-[#E9A8B8] bg-[#E9A8B8]/20 text-[#FBF7F4]':
                            selectedFilter() === flt.id,
                          'border-[#FBF7F4]/12 bg-transparent text-[#FBF7F4]/65':
                            selectedFilter() !== flt.id,
                        }}
                      >
                        {flt.label}
                      </button>
                    )}
                  </For>

                  <span class="mx-1 h-4 w-px shrink-0 bg-[#FBF7F4]/15" />

                  <For each={OCCASIONS}>
                    {(occ) => (
                      <button
                        type="button"
                        onClick={() => setSelectedOccasion(occ)}
                        class="shrink-0 rounded-full border px-3 py-1 text-[11px] transition"
                        classList={{
                          'border-[#C9A961] bg-[#C9A961]/25 text-[#E6D4A7]':
                            selectedOccasion() === occ,
                          'border-[#FBF7F4]/12 bg-transparent text-[#FBF7F4]/65':
                            selectedOccasion() !== occ,
                        }}
                      >
                        {occ}
                      </button>
                    )}
                  </For>
                </div>

                {/* Primary Actions */}
                <div class="mt-1 grid grid-cols-5 gap-2.5">
                  <button
                    type="button"
                    onClick={handleRetake}
                    class="col-span-2 rounded-full border border-[#FBF7F4]/25 bg-[#2A1A1E]/75 py-3.5 text-xs font-medium tracking-[0.14em] text-[#FBF7F4] uppercase transition active:scale-95"
                  >
                    Tirar outra
                  </button>
                  <button
                    type="button"
                    onClick={() => setStage('deliver')}
                    class="col-span-3 rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] py-3.5 text-xs font-semibold tracking-[0.16em] text-[#2A1A1E] uppercase shadow-lg transition active:scale-95"
                  >
                    Levar minha foto ✨
                  </button>
                </div>
              </div>
            </div>
          </Show>

          {/* =========================================================
              STAGE 5: DELIVERY (Save / Share + Print + Reset)
              ========================================================= */}
          <Show when={stage() === 'deliver'}>
            <div class="stage-enter relative flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#3F1A20] via-[#2C1116] to-[#1D0B0E] px-5 pt-15 pb-6 text-center">
              <div>
                <p class="font-serif text-3xl text-[#FBF7F4]">
                  Ficou <span class="italic text-[#E9A8B8]">deslumbrante</span>, Charmosa!
                </p>
                <p class="mt-1 text-xs text-[#F4D4DC]/80">
                  Salve no celular, compartilhe ou imprima sua lembrança.
                </p>
              </div>

              {/* Final Framed Portrait */}
              <div class="relative my-3 flex min-h-0 flex-1 items-center justify-center">
                <div class="relative aspect-[9/16] h-full max-h-full overflow-hidden rounded-2xl border border-[#C9A961]/55 shadow-[0_20px_60px_rgba(0,0,0,0.7)]">
                  <Show when={framedDataUrl()}>
                    <img
                      src={framedDataUrl()}
                      alt="Foto pronta Rosa Charmosa"
                      class="h-full w-full object-contain"
                    />
                  </Show>
                </div>
              </div>

              {/* Delivery Actions */}
              <div class="flex flex-col gap-2.5">
                <Show when={shareStatus()}>
                  <p class="text-xs font-medium text-[#E6D4A7]">{shareStatus()}</p>
                </Show>

                <button
                  type="button"
                  onClick={handleSaveOrShare}
                  class="cta-glow shimmer-bar w-full rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] py-4 text-xs font-semibold tracking-[0.18em] text-[#2A1A1E] uppercase transition active:scale-95"
                >
                  Salvar / Compartilhar Foto ✨
                </button>

                <div class="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handlePrint}
                    class="rounded-full border border-[#E6D4A7]/40 bg-[#2A1A1E]/75 py-3 text-xs font-medium tracking-[0.14em] text-[#E6D4A7] uppercase transition active:scale-95"
                  >
                    🖨 Imprimir
                  </button>
                  <button
                    type="button"
                    onClick={() => setStage('review')}
                    class="rounded-full border border-[#FBF7F4]/20 bg-[#2A1A1E]/60 py-3 text-xs font-medium tracking-[0.14em] text-[#FBF7F4] uppercase transition active:scale-95"
                  >
                    Trocar moldura
                  </button>
                </div>

                {/* Roadmap note for QR Code in store */}
                <p class="mt-1 rounded-xl border border-[#C9A961]/20 bg-[#2A1A1E]/55 px-3 py-2 text-[10px] leading-relaxed text-[#FBF7F4]/65">
                  💡 No totem físico da loja (<strong class="text-[#E6D4A7]">totem.rosacharmosavestidos.com.br</strong>), esta tela também exibirá o <strong class="text-[#FBF7F4]">QR Code temporário (24h LGPD)</strong> para baixar no celular sem tocar em nada.
                </p>

                <div class="flex items-center justify-between pt-1 text-[11px] text-[#FBF7F4]/55">
                  <button
                    type="button"
                    onClick={handleRetake}
                    class="underline underline-offset-4 hover:text-[#FBF7F4]"
                  >
                    Tirar nova foto
                  </button>
                  <span>Reinício automático em {idleSeconds()}s</span>
                </div>
              </div>
            </div>
          </Show>

          {/* Champagne Flash Overlay */}
          <Show when={flashing()}>
            <div class="flash-overlay pointer-events-none absolute inset-0 z-40" />
          </Show>

          {/* Sparkle Confetti Canvas Overlay */}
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
