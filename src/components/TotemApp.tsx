import { createSignal, createEffect, onMount, onCleanup, Show, For } from 'solid-js';
import { asset } from '~/utils/asset';
import {
  FRAMES,
  loadBrandLogos,
  renderFramedPhoto,
  renderThreePoseCollage,
  type FrameId,
} from '~/utils/frames';
import {
  playCountdownBeat,
  playNextPoseCue,
  playShutterFlash,
  playStartChime,
  unlockAudio,
} from '~/utils/sound';
import { launchSparkles } from '~/utils/confetti';
import { createQrDelivery, type QrDeliveryResult } from '~/utils/qrDelivery';
import { loadCatalogDresses, type CatalogDress } from '~/utils/catalog';
import {
  loadSavedTryOnConfig,
  saveTryOnConfig,
  type TryOnProviderId,
} from '~/utils/tryonProviders';
import VirtualTryOnFlow from '~/components/VirtualTryOnFlow';

type Stage = 'attract' | 'mirror' | 'countdown' | 'between' | 'review' | 'deliver' | 'tryon';
type SessionMode = 1 | 3;
type EntryFlow = 'photo' | 'tryon';

interface PoseGuide {
  stepTitle: string;
  mirrorHint: string;
  interludeHeadline: string;
  interludeSub: string;
}

const POSE_GUIDES: PoseGuide[] = [
  {
    stepTitle: 'Pose 1 de 3 · Frente',
    mirrorHint: 'Mostre a frente do vestido',
    interludeHeadline: 'Arrasou! ✨',
    interludeSub: 'Agora vire de ladinho ou dê um movimento na saia',
  },
  {
    stepTitle: 'Pose 2 de 3 · De Lado',
    mirrorHint: 'De lado ou em movimento',
    interludeHeadline: 'Deslumbrante! 🌸',
    interludeSub: 'Última pose! Mostre as costas ou faça um giro',
  },
  {
    stepTitle: 'Pose 3 de 3 · Gran Finale',
    mirrorHint: 'Costas ou sua melhor pose',
    interludeHeadline: 'Perfeita! ✨',
    interludeSub: 'Montando seu ensaio...',
  },
];

const COUNTDOWN_COPY: Record<number, string> = {
  5: 'Ajeite o vestido...',
  4: 'Postura de gala...',
  3: 'Olhe para a câmera...',
  2: 'Sorria, Charmosa...',
  1: 'É o seu momento! ✨',
};

const ORBIT_ANGLES = [0, 60, 120, 180, 240, 300];

const FLOATING_ROSES = [
  { left: '7%', bottom: '18%', delay: '0s', drift: '14px', size: 'h-9' },
  { left: '82%', bottom: '22%', delay: '0.45s', drift: '-16px', size: 'h-10' },
  { left: '13%', bottom: '56%', delay: '0.9s', drift: '18px', size: 'h-8' },
  { left: '78%', bottom: '60%', delay: '1.3s', drift: '-14px', size: 'h-9' },
];

export default function TotemApp() {
  const [stage, setStage] = createSignal<Stage>('attract');
  const [sessionMode, setSessionMode] = createSignal<SessionMode>(3);
  const [entryFlow, setEntryFlow] = createSignal<EntryFlow>('photo');
  const [currentPoseIdx, setCurrentPoseIdx] = createSignal(0);

  // Store staff / test settings (tucked inside discreet gear menu)
  const [showSettings, setShowSettings] = createSignal(false);
  const [muted, setMuted] = createSignal(false);
  const [timerSeconds, setTimerSeconds] = createSignal<3 | 5>(3);
  const [facingMode, setFacingMode] = createSignal<'user' | 'environment'>('user');
  const [isFullscreen, setIsFullscreen] = createSignal(false);

  // Phase 2 — Synced Catalog & Dual AI Provider settings
  const [catalogDresses, setCatalogDresses] = createSignal<CatalogDress[]>([]);
  const [catalogSource, setCatalogSource] = createSignal<'live' | 'fallback'>('fallback');
  const [tryOnProvider, setTryOnProvider] = createSignal<TryOnProviderId>('demo');
  const [geminiKey, setGeminiKey] = createSignal('');
  const [fashnKey, setFashnKey] = createSignal('');

  // Live capture state
  const [countdownVal, setCountdownVal] = createSignal(3);
  const [cameraError, setCameraError] = createSignal<string | null>(null);
  const [cameraReady, setCameraReady] = createSignal(false);
  const [flashing, setFlashing] = createSignal(false);
  const [liveThumbs, setLiveThumbs] = createSignal<string[]>([]);

  // Review & Carousel state (REAL photos only!)
  const [selectedFrame, setSelectedFrame] = createSignal<FrameId>('gala');
  const [rawPoses, setRawPoses] = createSignal<HTMLCanvasElement[]>([]);
  const [carouselSlides, setCarouselSlides] = createSignal<{ label: string; dataUrl: string }[]>([]);
  const [activeSlide, setActiveSlide] = createSignal(0);

  // Delivery state (REAL photos only — AI simulations are NEVER delivered/shared!)
  const [qrDelivery, setQrDelivery] = createSignal<QrDeliveryResult | null>(null);
  const [qrLoading, setQrLoading] = createSignal(false);
  const [shareStatus, setShareStatus] = createSignal<string | null>(null);
  const [idleSeconds, setIdleSeconds] = createSignal(90);

  let videoRef: HTMLVideoElement | undefined;
  let sparkleCanvasRef: HTMLCanvasElement | undefined;
  let fileInputRef: HTMLInputElement | undefined;
  let mediaStream: MediaStream | null = null;
  let countdownInterval: number | undefined;
  let interludeTimeout: number | undefined;
  let idleInterval: number | undefined;
  let stopSparkles: (() => void) | null = null;
  let captureRunId = 0;
  let renderSeq = 0;
  let touchStartX = 0;

  onMount(() => {
    loadBrandLogos();
    const saved = loadSavedTryOnConfig();
    setTryOnProvider(saved.provider);
    setGeminiKey(saved.geminiKey);
    setFashnKey(saved.fashnKey);

    loadCatalogDresses().then((res) => {
      setCatalogDresses(res.dresses);
      setCatalogSource(res.source);
    });
  });

  function persistTryOnSettings(
    provider = tryOnProvider(),
    gKey = geminiKey(),
    fKey = fashnKey()
  ) {
    setTryOnProvider(provider);
    setGeminiKey(gKey);
    setFashnKey(fKey);
    saveTryOnConfig({ provider, geminiKey: gKey, fashnKey: fKey });
  }

  function clearTimers() {
    captureRunId++;
    if (countdownInterval) {
      window.clearInterval(countdownInterval);
      countdownInterval = undefined;
    }
    if (interludeTimeout) {
      window.clearTimeout(interludeTimeout);
      interludeTimeout = undefined;
    }
  }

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
        'A câmera não está disponível neste navegador. Use HTTPS ou teste com fotos da galeria.'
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
        'Verifique a permissão de câmera no navegador ou use fotos da galeria para testar.'
      );
    }
  }

  // Re-compose all REAL slides (3-in-1 collage + each pose)
  createEffect(() => {
    const poses = rawPoses();
    const frame = selectedFrame();
    if (poses.length === 0) return;

    const seq = ++renderSeq;
    const renderAll = async () => {
      if (document.fonts?.ready) {
        await document.fonts.ready.catch(() => {});
      }

      const slides: { label: string; dataUrl: string }[] = [];

      if (poses.length > 1) {
        const collage = await renderThreePoseCollage(poses, frame);
        slides.push({ label: '3 em 1', dataUrl: collage.toDataURL('image/png') });
      }

      for (let i = 0; i < poses.length; i++) {
        const framed = await renderFramedPhoto(poses[i], frame);
        slides.push({
          label: poses.length > 1 ? `Pose ${i + 1}` : 'Sua Foto',
          dataUrl: framed.toDataURL('image/png'),
        });
      }

      if (seq === renderSeq) {
        setCarouselSlides(slides);
        if (activeSlide() >= slides.length) {
          setActiveSlide(0);
        }
      }
    };

    renderAll();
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
    clearTimers();
    stopCamera();
    if (idleInterval) window.clearInterval(idleInterval);
    if (stopSparkles) stopSparkles();
  });

  function startSession(mode: SessionMode, flow: EntryFlow = 'photo') {
    unlockAudio();
    playStartChime(muted());
    setSessionMode(mode);
    setEntryFlow(flow);
    setCurrentPoseIdx(0);
    setRawPoses([]);
    setLiveThumbs([]);
    setCarouselSlides([]);
    setActiveSlide(0);
    setStage('mirror');
    queueMicrotask(() => startCamera(facingMode()));
  }

  function handleToggleCamera() {
    const next = facingMode() === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    if (stage() === 'mirror') startCamera(next);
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

  function beginPoseSequence() {
    if (!cameraReady() || !videoRef) return;
    unlockAudio();
    clearTimers();
    const runId = captureRunId;
    setRawPoses([]);
    setLiveThumbs([]);
    setCurrentPoseIdx(0);
    runSinglePoseCountdown(0, [], runId);
  }

  function runSinglePoseCountdown(
    poseIdx: number,
    collected: HTMLCanvasElement[],
    runId: number
  ) {
    if (runId !== captureRunId) return;
    setCurrentPoseIdx(poseIdx);
    const startVal = timerSeconds();
    setCountdownVal(startVal);
    setStage('countdown');
    playCountdownBeat(startVal, muted());

    let current = startVal;
    countdownInterval = window.setInterval(() => {
      if (runId !== captureRunId) {
        if (countdownInterval) window.clearInterval(countdownInterval);
        return;
      }
      current -= 1;
      if (current >= 1) {
        setCountdownVal(current);
        playCountdownBeat(current, muted());
      } else {
        if (countdownInterval) {
          window.clearInterval(countdownInterval);
          countdownInterval = undefined;
        }
        capturePose(poseIdx, collected, runId);
      }
    }, 1000);
  }

  function capturePose(
    poseIdx: number,
    collected: HTMLCanvasElement[],
    runId: number
  ) {
    if (runId !== captureRunId || !videoRef) return;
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

    const updated = [...collected, snap];
    const total = sessionMode();
    const isLast = poseIdx + 1 >= total;

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 160;
    thumbCanvas.height = 240;
    const tCtx = thumbCanvas.getContext('2d');
    if (tCtx) {
      tCtx.drawImage(snap, 0, 0, 160, 240);
      setLiveThumbs((prev) => [...prev, thumbCanvas.toDataURL('image/jpeg', 0.7)]);
    }

    playShutterFlash(muted(), isLast);
    setFlashing(true);
    window.setTimeout(() => setFlashing(false), 480);

    if (isLast) {
      setRawPoses(updated);
      setActiveSlide(0);
      interludeTimeout = window.setTimeout(() => {
        if (runId !== captureRunId) return;
        stopCamera();
        if (entryFlow() === 'tryon') {
          setStage('tryon');
        } else {
          setStage('review');
          window.setTimeout(() => {
            if (sparkleCanvasRef) {
              if (stopSparkles) stopSparkles();
              stopSparkles = launchSparkles(sparkleCanvasRef);
            }
          }, 70);
        }
      }, 240);
    } else {
      setStage('between');
      interludeTimeout = window.setTimeout(() => {
        if (runId !== captureRunId) return;
        playNextPoseCue(muted());
      }, 650);

      interludeTimeout = window.setTimeout(() => {
        if (runId !== captureRunId) return;
        runSinglePoseCountdown(poseIdx + 1, updated, runId);
      }, 2700);
    }
  }

  function handleGalleryUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []).slice(0, 3);
    if (files.length === 0) return;
    unlockAudio();
    setShowSettings(false);

    Promise.all(
      files.map(
        (file) =>
          new Promise<HTMLCanvasElement>((resolve) => {
            const img = new Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
              const c = document.createElement('canvas');
              c.width = img.naturalWidth;
              c.height = img.naturalHeight;
              c.getContext('2d')?.drawImage(img, 0, 0);
              URL.revokeObjectURL(url);
              resolve(c);
            };
            img.src = url;
          })
      )
    ).then((canvases) => {
      stopCamera();
      let finalPoses = canvases;
      if (entryFlow() === 'tryon') {
        finalPoses = [canvases[0]];
        setSessionMode(1);
      } else {
        if (canvases.length === 1 && sessionMode() === 3) {
          finalPoses = [canvases[0], canvases[0], canvases[0]];
        } else if (canvases.length === 2) {
          finalPoses = [canvases[0], canvases[1], canvases[0]];
        }
        setSessionMode(finalPoses.length > 1 ? 3 : 1);
      }

      setRawPoses(finalPoses);
      setActiveSlide(0);
      playShutterFlash(muted(), true);
      setFlashing(true);
      setStage(entryFlow() === 'tryon' ? 'tryon' : 'review');
      window.setTimeout(() => setFlashing(false), 480);
      if (entryFlow() !== 'tryon') {
        window.setTimeout(() => {
          if (sparkleCanvasRef) {
            if (stopSparkles) stopSparkles();
            stopSparkles = launchSparkles(sparkleCanvasRef);
          }
        }, 80);
      }
    });

    input.value = '';
  }

  function activeImageUrl(): string {
    const slides = carouselSlides();
    return slides[activeSlide()]?.dataUrl ?? slides[0]?.dataUrl ?? '';
  }

  function stepSlide(delta: number) {
    const total = carouselSlides().length;
    if (total <= 1) return;
    setActiveSlide((prev) => (prev + delta + total) % total);
  }

  async function goToDeliver() {
    setStage('deliver');
    setShareStatus(null);
    setQrLoading(true);
    setQrDelivery(null);

    try {
      const result = await createQrDelivery({
        framedDataUrl: activeImageUrl(),
        frame: selectedFrame(),
        poseCount: sessionMode(),
      });
      setQrDelivery(result);
    } finally {
      setQrLoading(false);
    }
  }

  function handleRetake() {
    clearTimers();
    setShareStatus(null);
    setQrDelivery(null);
    setRawPoses([]);
    setLiveThumbs([]);
    setCarouselSlides([]);
    setActiveSlide(0);
    setStage('mirror');
    queueMicrotask(() => startCamera(facingMode()));
  }

  function resetSession() {
    clearTimers();
    if (idleInterval) window.clearInterval(idleInterval);
    stopCamera();
    setRawPoses([]);
    setLiveThumbs([]);
    setCarouselSlides([]);
    setQrDelivery(null);
    setShareStatus(null);
    setShowSettings(false);
    setEntryFlow('photo');
    setStage('attract');
  }

  async function handleSaveOrShare() {
    const dataUrl = activeImageUrl();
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
    setShareStatus('Foto salva neste aparelho! ✨');
  }

  function handlePrint() {
    window.print();
  }

  return (
    <>
      <div class="totem-viewport">
        <div class="totem-shell">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            class="hidden"
            onChange={handleGalleryUpload}
          />

          {/* Discreet top bar — concentric with inner frame border */}
          <div class="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between p-6">
            <Show when={stage() !== 'attract'} fallback={<span />}>
              <button
                type="button"
                onClick={resetSession}
                class="pointer-events-auto flex h-11 items-center gap-2 rounded-[14px] border border-[#FBF7F4]/25 bg-[#2A1A1E]/75 px-4 text-xs font-normal tracking-[0.16em] text-[#FBF7F4] uppercase backdrop-blur-md transition active:scale-95"
              >
                <span>✕</span>
                <span>Início</span>
              </button>
            </Show>

            <button
              type="button"
              aria-label="Configurações da loja"
              onClick={() => setShowSettings(true)}
              class="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-[14px] border border-[#C9A961]/30 bg-[#2A1A1E]/55 text-[#E6D4A7]/80 backdrop-blur-md transition hover:border-[#E6D4A7]/60 hover:text-[#FBF7F4] active:scale-95"
              title="Configurações do totem (equipe da loja)"
            >
              <svg
                class="h-[18px] w-[18px]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>

          {/* =========================================================
              STAGE 1: ATTRACT / STANDBY — 3 Clean Big Kiosk Choices
              ========================================================= */}
          <Show when={stage() === 'attract'}>
            <div class="stage-enter relative flex h-full w-full flex-col items-center justify-between overflow-hidden px-6 pt-12 pb-7 text-center">
              <div class="pointer-events-none absolute inset-0 overflow-hidden">
                <div class="bokeh-orb-a absolute -top-16 -left-16 h-72 w-72 rounded-full bg-[#E9A8B8]/25 blur-3xl" />
                <div class="bokeh-orb-b absolute top-1/3 -right-20 h-80 w-80 rounded-full bg-[#C9A961]/22 blur-3xl" />
                <div class="bokeh-orb-c absolute -bottom-20 left-1/4 h-72 w-72 rounded-full bg-[#8A4552]/40 blur-3xl" />
                <img
                  src={asset('/logo/tulipa-mark-160.webp')}
                  alt=""
                  class="absolute -right-6 bottom-24 h-44 w-auto rotate-12 opacity-[0.09]"
                />
                <img
                  src={asset('/logo/tulipa-mark-160.webp')}
                  alt=""
                  class="absolute -left-5 top-28 h-32 w-auto -rotate-12 opacity-[0.08]"
                />
                <div class="absolute inset-4 rounded-[22px] border border-[#C9A961]/25" />
              </div>

              {/* Official Brand Lockup */}
              <div class="relative z-10 flex flex-col items-center pt-1">
                <img
                  src={asset('/logo/rosa-charmosa-dark-800.webp')}
                  alt="Rosa Charmosa — vestidos de festa"
                  class="h-24 w-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.45)] sm:h-28"
                />
                <div class="mt-2.5 flex items-center justify-center gap-2.5 text-[#E6D4A7]">
                  <span class="h-px w-8 bg-gradient-to-r from-transparent to-[#C9A961]/80" />
                  <span class="text-[10px] font-normal tracking-[0.28em] uppercase">
                    Espelho das Charmosas
                  </span>
                  <span class="h-px w-8 bg-gradient-to-l from-transparent to-[#C9A961]/80" />
                </div>
              </div>

              {/* Hero Copy */}
              <div class="relative z-10 flex max-w-xs flex-col items-center">
                <h1 class="font-serif text-[2.35rem] leading-[1.06] font-light tracking-tight text-[#FBF7F4] sm:text-[2.7rem]">
                  Veja como você vai{' '}
                  <span class="italic text-[#E9A8B8]">brilhar na festa</span>
                </h1>
                <div class="mt-3 flex items-center justify-center gap-2.5 text-[#C9A961]/80" aria-hidden="true">
                  <span class="h-px w-10 bg-gradient-to-r from-transparent to-[#C9A961]/70" />
                  <span class="text-[10px]">✦</span>
                  <span class="h-px w-10 bg-gradient-to-l from-transparent to-[#C9A961]/70" />
                </div>
              </div>

              {/* Big Kiosk Action Stack */}
              <div class="relative z-10 flex w-full max-w-sm flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => startSession(3, 'photo')}
                  class="cta-glow shimmer-bar flex min-h-[70px] w-full items-center justify-between rounded-2xl bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-5 py-3.5 text-left text-[#2A1A1E] transition duration-200 hover:brightness-105 active:scale-[0.97]"
                >
                  <div>
                    <span class="block text-sm font-semibold tracking-[0.14em] uppercase">
                      Ensaio 3 Poses ✦
                    </span>
                    <span class="mt-0.5 block text-[11px] font-normal text-[#3F1A20]/85">
                      Frente · De lado · Costas + QR Code
                    </span>
                  </div>
                  <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#3F1A20]/15 text-lg">
                    📸
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => startSession(1, 'tryon')}
                  class="flex min-h-[66px] w-full items-center justify-between rounded-2xl border border-[#E9A8B8]/60 bg-gradient-to-r from-[#5F2A33]/85 to-[#3F1A20]/90 px-5 py-3 text-left text-[#FBF7F4] backdrop-blur-md transition hover:border-[#E6D4A7] active:scale-[0.97]"
                >
                  <div>
                    <span class="flex items-center gap-2 text-sm font-medium tracking-[0.14em] uppercase">
                      <span>Provador Virtual</span>
                      <span class="rounded-full bg-[#E9A8B8]/25 px-2 py-0.5 text-[9px] tracking-wider text-[#F4D4DC]">
                        IA
                      </span>
                    </span>
                    <span class="mt-0.5 block text-[11px] font-light text-[#F4D4DC]/85">
                      Teste até 2 vestidos do catálogo em você
                    </span>
                  </div>
                  <span class="text-xl text-[#E9A8B8]">✨</span>
                </button>

                <button
                  type="button"
                  onClick={() => startSession(1, 'photo')}
                  class="flex min-h-[58px] w-full items-center justify-between rounded-2xl border border-[#E6D4A7]/35 bg-[#2A1A1E]/60 px-5 py-3 text-left text-[#FBF7F4] backdrop-blur-md transition hover:border-[#E6D4A7] active:scale-[0.97]"
                >
                  <div>
                    <span class="block text-xs font-medium tracking-[0.16em] uppercase">
                      1 Foto Rápida
                    </span>
                    <span class="mt-0.5 block text-[11px] font-light text-[#F4D4DC]/75">
                      Retrato único de gala
                    </span>
                  </div>
                  <span class="text-base text-[#E6D4A7]">→</span>
                </button>

                <p class="mt-0.5 text-[10px] font-light text-[#FBF7F4]/50">
                  LGPD: somente fotos reais podem ser levadas via QR Code; simulações IA ficam apenas nesta tela.
                </p>
              </div>
            </div>
          </Show>

          {/* =========================================================
              STAGE 2, 3 & 3B: MIRROR + ROSE TIMER + AUTO POSE INTERLUDE
              ========================================================= */}
          <Show when={stage() === 'mirror' || stage() === 'countdown' || stage() === 'between'}>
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

              <div class="pointer-events-none absolute inset-4 z-10">
                <span class="absolute top-0 left-0 h-8 w-8 border-t-2 border-l-2 border-[#E6D4A7]/75" />
                <span class="absolute top-0 right-0 h-8 w-8 border-t-2 border-r-2 border-[#E6D4A7]/75" />
                <span class="absolute bottom-0 left-0 h-8 w-8 border-b-2 border-l-2 border-[#E6D4A7]/75" />
                <span class="absolute bottom-0 right-0 h-8 w-8 border-b-2 border-r-2 border-[#E6D4A7]/75" />
              </div>

              <Show when={sessionMode() === 3 && !cameraError()}>
                <div class="pointer-events-none absolute inset-x-0 top-18 z-20 flex flex-col items-center gap-2">
                  <div class="flex items-center gap-2.5 rounded-full border border-[#E6D4A7]/35 bg-[#2A1A1E]/75 px-4 py-1.5 backdrop-blur-md">
                    <For each={[0, 1, 2]}>
                      {(idx) => (
                        <div class="flex items-center gap-1.5">
                          <div
                            class="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border text-[11px] font-medium transition"
                            classList={{
                              'border-[#E6D4A7] bg-[#C9A961] text-[#2A1A1E]':
                                idx < liveThumbs().length,
                              'border-[#E9A8B8] bg-[#E9A8B8]/30 text-[#FBF7F4] scale-110':
                                idx === currentPoseIdx() && idx >= liveThumbs().length,
                              'border-[#FBF7F4]/25 bg-transparent text-[#FBF7F4]/50':
                                idx > currentPoseIdx(),
                            }}
                          >
                            <Show when={liveThumbs()[idx]} fallback={<span>{idx + 1}</span>}>
                              <img src={liveThumbs()[idx]} alt="" class="h-full w-full object-cover" />
                            </Show>
                          </div>
                          <Show when={idx < 2}>
                            <span class="h-px w-3 bg-[#E6D4A7]/35" />
                          </Show>
                        </div>
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              <Show when={cameraError()}>
                <div class="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#3F1A20]/95 px-7 text-center">
                  <img
                    src={asset('/logo/tulipa-mark-160.webp')}
                    alt=""
                    class="mb-4 h-16 w-auto drop-shadow-[0_6px_18px_rgba(233,168,184,0.35)]"
                  />
                  <h2 class="font-serif text-3xl font-light text-[#FBF7F4]">Câmera indisponível</h2>
                  <p class="mt-2 max-w-xs text-sm font-light text-[#F4D4DC]/85">{cameraError()}</p>
                  <div class="mt-6 flex w-full max-w-xs flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => startCamera(facingMode())}
                      class="min-h-[54px] rounded-full border border-[#C9A961] px-6 text-xs font-medium tracking-[0.18em] text-[#E6D4A7] uppercase"
                    >
                      Tentar novamente
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef?.click()}
                      class="min-h-[54px] rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-6 text-xs font-semibold tracking-[0.18em] text-[#2A1A1E] uppercase"
                    >
                      Testar com foto da galeria
                    </button>
                  </div>
                </div>
              </Show>

              <Show when={stage() === 'mirror' && !cameraError()}>
                <div class="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center bg-gradient-to-t from-[#2A1A1E]/95 via-[#2A1A1E]/65 to-transparent px-6 pt-16 pb-8 text-center">
                  <p class="font-serif text-2xl font-light text-[#FBF7F4]">
                    {entryFlow() === 'tryon'
                      ? 'Tire sua foto base de corpo inteiro'
                      : sessionMode() === 3
                        ? 'Prepare suas 3 poses!'
                        : 'Posicione-se em frente ao espelho'}
                  </p>
                  <p class="mt-1 mb-5 text-xs font-light text-[#F4D4DC]/85">
                    {entryFlow() === 'tryon'
                      ? 'Fique de frente com os braços levemente soltos para preservar seu caimento real ✨'
                      : sessionMode() === 3
                        ? 'Frente, de lado e costas — tudo automático após o toque ✨'
                        : 'Dê um passinho para trás e mostre o vestido ✨'}
                  </p>

                  <button
                    type="button"
                    disabled={!cameraReady()}
                    onClick={beginPoseSequence}
                    class="cta-glow shimmer-bar pointer-events-auto flex min-h-[68px] w-full max-w-xs items-center justify-center gap-3 rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-8 text-sm font-semibold tracking-[0.2em] text-[#2A1A1E] uppercase shadow-2xl transition active:scale-95 disabled:opacity-50"
                  >
                    <span>Começar agora</span>
                    <span class="text-base">✦</span>
                  </button>
                </div>
              </Show>

              {/* ROSE-BLOOMING 3, 2, 1 COUNTDOWN */}
              <Show when={stage() === 'countdown'}>
                <div class="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center overflow-hidden bg-radial from-transparent via-[#3F1A20]/25 to-[#3F1A20]/70">
                  <For each={FLOATING_ROSES}>
                    {(rose) => (
                      <img
                        src={asset('/logo/tulipa-mark-160.webp')}
                        alt=""
                        class={`rose-float absolute w-auto opacity-75 drop-shadow-[0_4px_14px_rgba(233,168,184,0.65)] ${rose.size}`}
                        style={{
                          left: rose.left,
                          bottom: rose.bottom,
                          'animation-delay': rose.delay,
                          '--drift-x': rose.drift,
                        }}
                      />
                    )}
                  </For>

                  <Show when={sessionMode() === 3}>
                    <span class="mb-4 rounded-full border border-[#E6D4A7]/45 bg-[#3F1A20]/80 px-5 py-1.5 text-xs font-medium tracking-[0.2em] text-[#E6D4A7] uppercase backdrop-blur-md">
                      {POSE_GUIDES[currentPoseIdx()]?.stepTitle}
                    </span>
                  </Show>

                  <For each={[countdownVal()]}>
                    {(num) => (
                      <div class="flex flex-col items-center">
                        <div class="relative flex h-64 w-64 items-center justify-center">
                          <div class="absolute inset-4 rounded-full bg-gradient-to-tr from-[#E9A8B8]/40 via-[#C9A961]/30 to-[#F4D4DC]/20 blur-2xl" />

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
                                    class="h-8 w-auto drop-shadow-[0_2px_10px_rgba(233,168,184,0.85)]"
                                  />
                                </div>
                              )}
                            </For>
                          </div>

                          <img
                            src={asset('/logo/tulipa-mark-160.webp')}
                            alt=""
                            class="rose-bloom-bg absolute h-36 w-auto drop-shadow-[0_0_24px_rgba(233,168,184,0.55)]"
                          />

                          <svg
                            class="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] -rotate-90"
                            viewBox="0 0 200 200"
                          >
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

                          <span class="countdown-num relative z-10 font-sans text-[6.8rem] leading-none font-light tabular-nums text-[#FBF7F4] drop-shadow-[0_10px_28px_rgba(42,26,30,0.85)]">
                            {num}
                          </span>
                        </div>

                        <p class="caption-rise mt-5 rounded-full border border-[#E6D4A7]/45 bg-[#3F1A20]/85 px-6 py-2 font-serif text-2xl font-light italic text-[#FBF7F4] shadow-xl backdrop-blur-md">
                          {COUNTDOWN_COPY[num] ?? 'Sorria, Charmosa! ✨'}
                        </p>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              <Show when={stage() === 'between'}>
                <div class="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#3F1A20]/65 px-7 text-center backdrop-blur-[3px]">
                  <div class="caption-rise flex flex-col items-center rounded-3xl border border-[#E6D4A7]/50 bg-[#2A1A1E]/85 px-7 py-7 shadow-2xl">
                    <img
                      src={asset('/logo/tulipa-mark-160.webp')}
                      alt=""
                      class="mb-3 h-14 w-auto drop-shadow-[0_4px_16px_rgba(233,168,184,0.6)]"
                    />
                    <p class="font-serif text-4xl font-light italic text-[#E9A8B8]">
                      {POSE_GUIDES[currentPoseIdx()]?.interludeHeadline}
                    </p>
                    <p class="mt-2 max-w-[260px] text-base leading-snug font-normal text-[#FBF7F4]">
                      {POSE_GUIDES[currentPoseIdx()]?.interludeSub}
                    </p>
                  </div>
                </div>
              </Show>
            </div>
          </Show>

          {/* =========================================================
              STAGE 4: REAL PHOTO CAROUSEL + ENTRY TO VIRTUAL TRY-ON
              ========================================================= */}
          <Show when={stage() === 'review'}>
            <div class="stage-enter relative flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#3F1A20] via-[#2F1318] to-[#230E12] px-4 pt-20 pb-4">
              <div
                class="relative flex min-h-0 flex-1 items-center justify-center py-1"
                onTouchStart={(e) => {
                  touchStartX = e.touches[0]?.clientX ?? 0;
                }}
                onTouchEnd={(e) => {
                  const endX = e.changedTouches[0]?.clientX ?? 0;
                  const diff = endX - touchStartX;
                  if (Math.abs(diff) > 40) stepSlide(diff < 0 ? 1 : -1);
                }}
              >
                <Show when={carouselSlides().length > 1}>
                  <button
                    type="button"
                    aria-label="Foto anterior"
                    onClick={() => stepSlide(-1)}
                    class="absolute left-1 z-20 flex h-13 w-13 items-center justify-center rounded-full border border-[#E6D4A7]/45 bg-[#2A1A1E]/80 text-2xl text-[#FBF7F4] shadow-lg backdrop-blur-md transition active:scale-90"
                  >
                    ‹
                  </button>
                </Show>

                <div class="photo-reveal shimmer-bar relative aspect-[9/16] h-full max-h-full max-w-full overflow-hidden rounded-2xl border border-[#C9A961]/55 shadow-[0_18px_48px_rgba(0,0,0,0.65)]">
                  <Show when={activeImageUrl()}>
                    <img
                      src={activeImageUrl()}
                      alt="Prévia do seu ensaio"
                      class="h-full w-full object-contain"
                    />
                  </Show>
                </div>

                <Show when={carouselSlides().length > 1}>
                  <button
                    type="button"
                    aria-label="Próxima foto"
                    onClick={() => stepSlide(1)}
                    class="absolute right-1 z-20 flex h-13 w-13 items-center justify-center rounded-full border border-[#E6D4A7]/45 bg-[#2A1A1E]/80 text-2xl text-[#FBF7F4] shadow-lg backdrop-blur-md transition active:scale-90"
                  >
                    ›
                  </button>
                </Show>
              </div>

              <div class="mt-2 flex shrink-0 flex-col gap-2">
                <Show when={carouselSlides().length > 1}>
                  <div class="grid grid-cols-4 gap-1.5">
                    <For each={carouselSlides()}>
                      {(slide, i) => (
                        <button
                          type="button"
                          onClick={() => setActiveSlide(i())}
                          class="min-h-[38px] rounded-xl border text-xs font-medium tracking-wide transition active:scale-95"
                          classList={{
                            'border-[#E9A8B8] bg-[#E9A8B8]/25 text-[#FBF7F4]':
                              activeSlide() === i(),
                            'border-[#FBF7F4]/15 bg-[#2A1A1E]/60 text-[#FBF7F4]/70':
                              activeSlide() !== i(),
                          }}
                        >
                          {slide.label}
                        </button>
                      )}
                    </For>
                  </div>
                </Show>

                <div class="grid grid-cols-3 gap-2">
                  <For each={FRAMES}>
                    {(frame) => (
                      <button
                        type="button"
                        onClick={() => setSelectedFrame(frame.id)}
                        class="flex min-h-[48px] flex-col items-center justify-center rounded-2xl border px-2 py-1.5 text-center transition active:scale-95"
                        classList={{
                          'border-[#E6D4A7] bg-[#C9A961]/25 text-[#FBF7F4] shadow-[0_0_0_1px_rgba(230,212,167,0.35)]':
                            selectedFrame() === frame.id,
                          'border-[#FBF7F4]/15 bg-[#2A1A1E]/65 text-[#FBF7F4]/75':
                            selectedFrame() !== frame.id,
                        }}
                      >
                        <span class="text-xs font-medium tracking-wide">{frame.label}</span>
                        <span class="text-[9px] font-light text-[#E6D4A7]/80">
                          {frame.subtitle}
                        </span>
                      </button>
                    )}
                  </For>
                </div>

                {/* Phase 2 Cross-Entry: Try catalog dresses right from her real photo! */}
                <button
                  type="button"
                  onClick={() => setStage('tryon')}
                  class="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[#E9A8B8]/55 bg-[#5F2A33]/70 px-4 text-xs font-medium tracking-[0.12em] text-[#FBF7F4] uppercase transition hover:border-[#E6D4A7] active:scale-[0.98]"
                >
                  <span>✨ Provar outros vestidos do catálogo (IA)</span>
                </button>

                <div class="grid grid-cols-5 gap-2">
                  <button
                    type="button"
                    onClick={handleRetake}
                    class="col-span-2 min-h-[54px] rounded-full border border-[#FBF7F4]/30 bg-[#2A1A1E]/80 text-xs font-medium tracking-[0.14em] text-[#FBF7F4] uppercase transition active:scale-95"
                  >
                    Refazer
                  </button>
                  <button
                    type="button"
                    onClick={goToDeliver}
                    class="cta-glow shimmer-bar col-span-3 min-h-[54px] rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] text-xs font-semibold tracking-[0.16em] text-[#2A1A1E] uppercase shadow-xl transition active:scale-95"
                  >
                    Pegar no Celular ✦
                  </button>
                </div>
              </div>
            </div>
          </Show>

          {/* =========================================================
              STAGE 4B: PHASE 2 VIRTUAL TRY-ON FLOW (SCREEN-ONLY AI)
              ========================================================= */}
          <Show when={stage() === 'tryon' && rawPoses()[0]}>
            <VirtualTryOnFlow
              customerCanvas={rawPoses()[0]}
              dresses={catalogDresses()}
              provider={tryOnProvider()}
              geminiKey={geminiKey()}
              fashnKey={fashnKey()}
              muted={muted()}
              hasRealPhotoForQr={entryFlow() === 'photo'}
              onBackToRealReview={() =>
                entryFlow() === 'photo' ? setStage('review') : handleRetake()
              }
              onGoToRealQr={goToDeliver}
              onResetSession={resetSession}
            />
          </Show>

          {/* =========================================================
              STAGE 5: DELIVERY — REAL PHOTOS ONLY (GIANT QR + PRINT)
              ========================================================= */}
          <Show when={stage() === 'deliver'}>
            <div class="stage-enter relative flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#3F1A20] via-[#2C1116] to-[#1D0B0E] px-5 pt-20 pb-5 text-center">
              <div class="shrink-0">
                <h2 class="font-serif text-[2rem] leading-tight font-light text-[#FBF7F4]">
                  Ficou <span class="italic text-[#E9A8B8]">deslumbrante</span>, Charmosa!
                </h2>
                <p class="mt-1 text-xs font-light text-[#F4D4DC]/85">
                  {sessionMode() === 3
                    ? 'Escaneie o QR Code para levar o carrossel das 3 fotos reais + montagem 3 em 1.'
                    : 'Aponte a câmera do seu celular para salvar sua foto real agora.'}
                </p>
              </div>

              <div class="my-3 flex min-h-0 flex-1 flex-col items-center justify-center">
                <div class="flex w-full max-w-[290px] flex-col items-center rounded-3xl border-2 border-[#C9A961]/70 bg-[#FBF7F4] p-4 text-[#2A1A1E] shadow-[0_22px_60px_rgba(0,0,0,0.6)]">
                  <div class="flex items-center gap-2">
                    <img
                      src={asset('/logo/tulipa-mark-160.webp')}
                      alt="Rosa Charmosa"
                      class="h-7 w-auto"
                    />
                    <span class="font-serif text-xl font-medium text-[#5F2A33]">
                      Aponte sua câmera
                    </span>
                  </div>

                  <div class="my-2.5 flex aspect-square w-full max-w-[205px] items-center justify-center rounded-2xl border border-[#C9A961]/35 bg-[#FBF7F4] p-2">
                    <Show
                      when={!qrLoading() && qrDelivery()?.qrDataUrl}
                      fallback={
                        <span class="text-xs text-[#5A4248]">Preparando QR Code...</span>
                      }
                    >
                      <img
                        src={qrDelivery()!.qrDataUrl}
                        alt="QR Code para pegar sua foto no celular"
                        class="h-full w-full object-contain"
                      />
                    </Show>
                  </div>

                  <Show when={qrDelivery()}>
                    <a
                      href={qrDelivery()!.pickupUrl}
                      target="_blank"
                      rel="noopener"
                      class="text-[11px] font-medium tracking-wider text-[#5F2A33] uppercase underline underline-offset-4"
                    >
                      {qrDelivery()!.mode === 'cloud'
                        ? 'Disponível por 24h (LGPD)'
                        : 'Abrir página do celular ↗'}
                    </a>
                  </Show>
                </div>
              </div>

              <div class="flex shrink-0 flex-col gap-2.5">
                <Show when={shareStatus()}>
                  <p class="text-xs font-normal text-[#E6D4A7]">{shareStatus()}</p>
                </Show>

                <div class="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handlePrint}
                    class="cta-glow shimmer-bar min-h-[58px] rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-4 text-xs font-semibold tracking-[0.14em] text-[#2A1A1E] uppercase transition active:scale-95"
                  >
                    🖨 Imprimir
                  </button>
                  <button
                    type="button"
                    onClick={resetSession}
                    class="min-h-[58px] rounded-full border border-[#E6D4A7]/50 bg-[#2A1A1E]/85 px-4 text-xs font-medium tracking-[0.14em] text-[#FBF7F4] uppercase transition active:scale-95"
                  >
                    Nova Cliente
                  </button>
                </div>

                <div class="flex items-center justify-between pt-1 text-[11px] font-light text-[#FBF7F4]/65">
                  <div class="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStage('review')}
                      class="underline underline-offset-4 hover:text-[#FBF7F4]"
                    >
                      Voltar às fotos
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveOrShare}
                      class="underline underline-offset-4 hover:text-[#FBF7F4]"
                    >
                      Salvar aqui
                    </button>
                  </div>
                  <span>Reinicia em {idleSeconds()}s</span>
                </div>
              </div>
            </div>
          </Show>

          {/* =========================================================
              DISCREET STORE SETTINGS MODAL (Staff & API Testing)
              ========================================================= */}
          <Show when={showSettings()}>
            <div
              class="absolute inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
              onClick={() => setShowSettings(false)}
            >
              <div
                class="max-h-[88dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[#C9A961]/40 bg-[#2A1A1E] p-5 text-left text-[#FBF7F4] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div class="flex items-center justify-between border-b border-[#FBF7F4]/10 pb-3">
                  <div>
                    <h3 class="font-serif text-2xl font-light text-[#FBF7F4]">
                      Ajustes do Totem
                    </h3>
                    <p class="text-[11px] font-light text-[#E6D4A7]/75">
                      Menu discreto para a equipe e testes de IA
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    class="flex h-9 w-9 items-center justify-center rounded-full bg-[#FBF7F4]/10 text-sm"
                  >
                    ✕
                  </button>
                </div>

                <div class="mt-4 flex flex-col gap-2.5 text-sm">
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    class="flex min-h-[44px] items-center justify-between rounded-xl border border-[#FBF7F4]/15 bg-[#3F1A20]/60 px-3.5"
                  >
                    <span class="text-xs">Efeitos sonoros</span>
                    <span class="text-xs font-medium text-[#E6D4A7]">
                      {muted() ? '🔇 Desligado' : '🔊 Ligado'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTimerSeconds((t) => (t === 3 ? 5 : 3))}
                    class="flex min-h-[44px] items-center justify-between rounded-xl border border-[#FBF7F4]/15 bg-[#3F1A20]/60 px-3.5"
                  >
                    <span class="text-xs">Tempo da contagem</span>
                    <span class="text-xs font-medium text-[#E6D4A7]">{timerSeconds()} segundos</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleCamera}
                    class="flex min-h-[44px] items-center justify-between rounded-xl border border-[#FBF7F4]/15 bg-[#3F1A20]/60 px-3.5"
                  >
                    <span class="text-xs">Câmera ativa</span>
                    <span class="text-xs font-medium text-[#E6D4A7]">
                      {facingMode() === 'user' ? 'Frontal (Espelho)' : 'Traseira'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    class="flex min-h-[44px] items-center justify-between rounded-xl border border-[#FBF7F4]/15 bg-[#3F1A20]/60 px-3.5"
                  >
                    <span class="text-xs">Modo Tela Cheia (Kiosk)</span>
                    <span class="text-xs font-medium text-[#E6D4A7]">
                      {isFullscreen() ? 'Ativo' : 'Ativar ⛶'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef?.click()}
                    class="flex min-h-[44px] items-center justify-between rounded-xl border border-[#C9A961]/40 bg-[#C9A961]/15 px-3.5 text-xs text-[#E6D4A7]"
                  >
                    <span>Testar com 1 a 3 fotos da galeria</span>
                    <span>↗</span>
                  </button>

                  {/* Phase 2 AI Provider Testing Section */}
                  <div class="mt-2 border-t border-[#FBF7F4]/10 pt-3">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-medium tracking-wider text-[#E6D4A7] uppercase">
                        Provador Virtual (IA)
                      </span>
                      <span class="text-[10px] text-[#F4D4DC]/75">
                        {catalogDresses().length} vestidos ·{' '}
                        {catalogSource() === 'live' ? 'Site ao vivo' : 'Local'}
                      </span>
                    </div>

                    <div class="mt-2 grid grid-cols-3 gap-1.5">
                      <For
                        each={[
                          { id: 'demo' as TryOnProviderId, label: 'Demo (R$ 0)' },
                          { id: 'gemini' as TryOnProviderId, label: 'Gemini' },
                          { id: 'fashn' as TryOnProviderId, label: 'FASHN v1.6' },
                        ]}
                      >
                        {(p) => (
                          <button
                            type="button"
                            onClick={() => persistTryOnSettings(p.id)}
                            class="min-h-[38px] rounded-xl border text-[11px] font-medium transition"
                            classList={{
                              'border-[#E6D4A7] bg-[#C9A961]/25 text-[#FBF7F4]':
                                tryOnProvider() === p.id,
                              'border-[#FBF7F4]/15 bg-[#1D0B0E]/60 text-[#FBF7F4]/70':
                                tryOnProvider() !== p.id,
                            }}
                          >
                            {p.label}
                          </button>
                        )}
                      </For>
                    </div>

                    <Show when={tryOnProvider() === 'gemini'}>
                      <div class="mt-2.5">
                        <label class="block text-[10px] text-[#F4D4DC]/80">
                          Gemini API Key (só nesta aba — nunca vai p/ GitHub)
                        </label>
                        <input
                          type="password"
                          value={geminiKey()}
                          onInput={(e) =>
                            persistTryOnSettings('gemini', e.currentTarget.value, fashnKey())
                          }
                          placeholder="AIza..."
                          class="mt-1 w-full rounded-xl border border-[#C9A961]/35 bg-[#18090C] px-3 py-2 text-xs text-[#FBF7F4] outline-none focus:border-[#E6D4A7]"
                        />
                      </div>
                    </Show>

                    <Show when={tryOnProvider() === 'fashn'}>
                      <div class="mt-2.5">
                        <label class="block text-[10px] text-[#F4D4DC]/80">
                          FASHN API Key (só nesta aba — em produção via Cloudflare)
                        </label>
                        <input
                          type="password"
                          value={fashnKey()}
                          onInput={(e) =>
                            persistTryOnSettings('fashn', geminiKey(), e.currentTarget.value)
                          }
                          placeholder="fa-..."
                          class="mt-1 w-full rounded-xl border border-[#C9A961]/35 bg-[#18090C] px-3 py-2 text-xs text-[#FBF7F4] outline-none focus:border-[#E6D4A7]"
                        />
                      </div>
                    </Show>
                  </div>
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

      {/* Print-only Full-Bleed Portrait — ONLY REAL PHOTOS (never AI try-on results) */}
      <Show when={stage() !== 'tryon' && activeImageUrl()}>
        <div class="print-only-photo">
          <img src={activeImageUrl()} alt="Lembrança Rosa Charmosa" />
        </div>
      </Show>
    </>
  );
}
