import { createSignal, createEffect, onCleanup, Show, For } from 'solid-js';
import { asset } from '~/utils/asset';
import type { CatalogDress } from '~/utils/catalog';
import {
  canvasToJpegBase64,
  generateVirtualTryOn,
  type TryOnProviderId,
  type TryOnResult,
  type TryOnStatus,
} from '~/utils/tryonProviders';
import { playNextPoseCue, playStartChime } from '~/utils/sound';

type TryOnStep = 'catalog' | 'generating' | 'result';

interface DressJobState {
  dress: CatalogDress;
  status: TryOnStatus;
  label: string;
  imageDataUrl?: string;
  error?: string;
  isDemo?: boolean;
}

interface Props {
  customerCanvas: HTMLCanvasElement;
  dresses: CatalogDress[];
  provider: TryOnProviderId;
  geminiKey: string;
  fashnKey: string;
  muted: boolean;
  hasRealPhotoForQr: boolean;
  onBackToRealReview: () => void;
  onGoToRealQr: () => void;
  onResetSession: () => void;
}

const MAX_DRESSES = 2;

export default function VirtualTryOnFlow(props: Props) {
  const [step, setStep] = createSignal<TryOnStep>('catalog');
  const [selectedIds, setSelectedIds] = createSignal<string[]>([]);
  const [limitHint, setLimitHint] = createSignal<string | null>(null);

  // Generation & Ateliê Digital Showcase state
  const [jobs, setJobs] = createSignal<DressJobState[]>([]);
  const [showcaseIdx, setShowcaseIdx] = createSignal(0);

  // Result comparison state
  const [activeTab, setActiveTab] = createSignal(0);
  const [originalPreviewUrl, setOriginalPreviewUrl] = createSignal('');

  let abortCtrl: AbortController | null = null;
  let showcaseTimer: number | undefined;
  let touchStartX = 0;

  createEffect(() => {
    const src = props.customerCanvas;
    if (src) {
      setOriginalPreviewUrl(canvasToJpegBase64(src, 900).dataUrl);
    }
  });

  // Cycle through the chosen dresses' real catalog photos & info during generation
  createEffect(() => {
    if (showcaseTimer) {
      window.clearInterval(showcaseTimer);
      showcaseTimer = undefined;
    }
    if (step() === 'generating') {
      setShowcaseIdx(0);
      showcaseTimer = window.setInterval(() => {
        setShowcaseIdx((prev) => prev + 1);
      }, 4200);
    }
  });

  onCleanup(() => {
    abortCtrl?.abort();
    if (showcaseTimer) window.clearInterval(showcaseTimer);
  });

  const selectedDresses = () =>
    selectedIds()
      .map((id) => props.dresses.find((d) => d.id === id))
      .filter((d): d is CatalogDress => Boolean(d));

  // Build showcase items from the selected dresses (all real angles + extra catalog photos)
  const showcaseSlides = () => {
    const chosen = selectedDresses();
    const list: { dress: CatalogDress; imgUrl: string; angleLabel: string }[] = [];
    for (const d of chosen) {
      d.imagens.forEach((imgUrl, idx) => {
        list.push({
          dress: d,
          imgUrl,
          angleLabel: idx === 0 ? 'Modelo do catálogo' : `Detalhe ${idx + 1}`,
        });
      });
    }
    if (list.length === 0 && props.dresses.length > 0) {
      const first = props.dresses[0];
      list.push({ dress: first, imgUrl: first.imagens[0], angleLabel: 'Catálogo Rosa Charmosa' });
    }
    return list;
  };

  const currentShowcase = () => {
    const slides = showcaseSlides();
    if (slides.length === 0) return null;
    return slides[showcaseIdx() % slides.length];
  };

  function toggleDress(dressId: string) {
    setLimitHint(null);
    const current = selectedIds();
    if (current.includes(dressId)) {
      setSelectedIds(current.filter((id) => id !== dressId));
      return;
    }
    if (current.length >= MAX_DRESSES) {
      setLimitHint('Você pode provar até 2 vestidos por rodada. Toque em um marcado para trocar.');
      return;
    }
    setSelectedIds([...current, dressId]);
  }

  async function startGeneration() {
    const chosen = selectedDresses();
    if (chosen.length === 0) return;

    playStartChime(props.muted);
    abortCtrl?.abort();
    abortCtrl = new AbortController();
    const signal = abortCtrl.signal;

    const initialJobs: DressJobState[] = chosen.map((dress) => ({
      dress,
      status: 'preparing',
      label: 'Preparando...',
    }));
    setJobs(initialJobs);
    setStep('generating');

    const updateJob = (index: number, patch: Partial<DressJobState>) => {
      setJobs((prev) => prev.map((j, i) => (i === index ? { ...j, ...patch } : j)));
    };

    try {
      const results: TryOnResult[] = await Promise.all(
        chosen.map((dress, idx) =>
          generateVirtualTryOn(
            props.customerCanvas,
            dress,
            {
              provider: props.provider,
              geminiKey: props.geminiKey,
              fashnKey: props.fashnKey,
              signal,
              onProgress: (status, label) => {
                updateJob(idx, { status, label });
              },
            },
            idx
          ).then((res) => {
            updateJob(idx, {
              status: res.status,
              label: res.statusLabel,
              imageDataUrl: res.imageDataUrl,
              error: res.error,
              isDemo: res.isDemo,
            });
            if (res.status === 'completed') {
              playNextPoseCue(props.muted);
            }
            return res;
          })
        )
      );

      if (signal.aborted) return;

      // Small beat so the guest sees both checks turn green before revealing
      window.setTimeout(() => {
        if (signal.aborted) return;
        const okCount = results.filter((r) => r.status === 'completed').length;
        setActiveTab(okCount >= 2 ? 0 : okCount === 1 ? 0 : 0);
        setStep('result');
      }, 450);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    }
  }

  function cancelGeneration() {
    abortCtrl?.abort();
    setStep('catalog');
  }

  // Result tabs: if 2 succeeded -> [Lado a Lado, Vestido 1, Vestido 2, Foto Real]
  // else -> [Vestido 1, (Vestido 2), Foto Real]
  const resultTabs = () => {
    const list = jobs();
    const completed = list.filter((j) => j.status === 'completed' && j.imageDataUrl);
    const tabs: { id: string; label: string }[] = [];
    if (completed.length === 2) {
      tabs.push({ id: 'compare', label: 'Lado a Lado' });
    }
    list.forEach((j, idx) => {
      tabs.push({ id: `dress-${idx}`, label: j.dress.codigo });
    });
    tabs.push({ id: 'original', label: 'Foto Real' });
    return tabs;
  };

  function stepResultTab(delta: number) {
    const total = resultTabs().length;
    if (total <= 1) return;
    setActiveTab((prev) => (prev + delta + total) % total);
  }

  const providerLabel = () => {
    if (props.provider === 'gemini') return 'Gemini Image';
    if (props.provider === 'fashn') return 'FASHN v1.6';
    return 'Modo Demo';
  };

  return (
    <div class="stage-enter relative flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#3F1A20] via-[#2D1116] to-[#1D0B0E] px-4 pt-20 pb-4">
      {/* =========================================================
          STEP 1: CATALOG PICKER (MAX 2 DRESSES, BIG TOUCH CARDS)
          ========================================================= */}
      <Show when={step() === 'catalog'}>
        <div class="flex h-full min-h-0 flex-col justify-between">
          <div class="shrink-0 text-center">
            <span class="inline-flex items-center gap-1.5 rounded-full border border-[#C9A961]/35 bg-[#2A1A1E]/70 px-3 py-0.5 text-[10px] font-normal tracking-[0.2em] text-[#E6D4A7] uppercase">
              Provador Virtual · {providerLabel()}
            </span>
            <h2 class="mt-1.5 font-serif text-[1.85rem] leading-tight font-light text-[#FBF7F4]">
              Escolha até <span class="italic text-[#E9A8B8]">2 vestidos</span>
            </h2>
            <p class="mt-0.5 text-[11px] font-light text-[#F4D4DC]/80">
              Prévia gerada por IA só nesta tela para ajudar na sua escolha na loja.
            </p>
          </div>

          <Show when={limitHint()}>
            <p class="mt-2 shrink-0 rounded-xl border border-[#E9A8B8]/40 bg-[#5F2A33]/75 px-3 py-1.5 text-center text-[11px] text-[#FBF7F4]">
              {limitHint()}
            </p>
          </Show>

          {/* 2-column Big Touch Dress Grid */}
          <div class="my-2.5 grid min-h-0 flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-0.5">
            <For each={props.dresses}>
              {(dress) => {
                const pickIndex = () => selectedIds().indexOf(dress.id);
                const isSelected = () => pickIndex() !== -1;

                return (
                  <button
                    type="button"
                    onClick={() => toggleDress(dress.id)}
                    class="group relative flex flex-col overflow-hidden rounded-2xl border text-left transition active:scale-[0.98]"
                    classList={{
                      'border-[#E6D4A7] bg-[#5F2A33]/65 shadow-[0_0_0_2px_rgba(230,212,167,0.55)]':
                        isSelected(),
                      'border-[#FBF7F4]/15 bg-[#2A1A1E]/75': !isSelected(),
                    }}
                  >
                    <div class="relative aspect-[3/4] w-full overflow-hidden bg-[#1A090C]">
                      <img
                        src={dress.imagens[0]}
                        alt={dress.nome}
                        class="h-full w-full object-cover object-top transition duration-300 group-hover:scale-105"
                      />
                      <Show when={isSelected()}>
                        <span class="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#FBF7F4] bg-[#C9A961] text-sm font-semibold text-[#2A1A1E] shadow-lg">
                          {pickIndex() + 1}
                        </span>
                      </Show>
                      <span class="absolute bottom-1.5 left-1.5 rounded-full bg-[#2A1A1E]/80 px-2 py-0.5 text-[9px] font-medium tracking-wider text-[#E6D4A7] backdrop-blur-sm">
                        {dress.codigo}
                      </span>
                    </div>

                    <div class="p-2.5">
                      <p class="truncate font-serif text-base leading-tight font-medium text-[#FBF7F4]">
                        {dress.nome}
                      </p>
                      <div class="mt-1 flex items-center gap-1.5 text-[10px] font-light text-[#F4D4DC]/85">
                        <span
                          class="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
                          style={{ background: dress.corHex }}
                        />
                        <span class="truncate">
                          {dress.corLabel} · {dress.modelagemLabel}
                        </span>
                      </div>
                      <p class="mt-0.5 truncate text-[9px] font-light text-[#E6D4A7]/75">
                        Tam: {dress.tamanhos.join(' · ')}
                      </p>
                    </div>
                  </button>
                );
              }}
            </For>
          </div>

          {/* Bottom Bar: 2 Selected Slots + Giant Generate Button */}
          <div class="flex shrink-0 flex-col gap-2">
            <div class="grid grid-cols-2 gap-2">
              <For each={[0, 1]}>
                {(slotIdx) => {
                  const chosen = () => selectedDresses()[slotIdx];
                  return (
                    <div class="flex h-11 items-center gap-2 rounded-xl border border-[#C9A961]/30 bg-[#2A1A1E]/75 px-2.5">
                      <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#C9A961]/25 text-[11px] font-medium text-[#E6D4A7]">
                        {slotIdx + 1}
                      </span>
                      <Show
                        when={chosen()}
                        fallback={
                          <span class="truncate text-[11px] font-light text-[#FBF7F4]/45">
                            Toque em um vestido
                          </span>
                        }
                      >
                        {(d) => (
                          <span class="truncate text-[11px] font-normal text-[#FBF7F4]">
                            {d().nome}
                          </span>
                        )}
                      </Show>
                    </div>
                  );
                }}
              </For>
            </div>

            <div class="grid grid-cols-5 gap-2">
              <button
                type="button"
                onClick={props.onBackToRealReview}
                class="col-span-2 min-h-[56px] rounded-full border border-[#FBF7F4]/25 bg-[#2A1A1E]/80 text-xs font-medium tracking-[0.14em] text-[#FBF7F4] uppercase transition active:scale-95"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={selectedIds().length === 0}
                onClick={startGeneration}
                class="cta-glow shimmer-bar col-span-3 min-h-[56px] rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-3 text-xs font-semibold tracking-[0.14em] text-[#2A1A1E] uppercase transition active:scale-95 disabled:opacity-40"
              >
                Provar ({selectedIds().length}/2) ✦
              </button>
            </div>
          </div>
        </div>
      </Show>

      {/* =========================================================
          STEP 2: ATELIÊ DIGITAL — WAITING SHOWCASE WITH REAL CATALOG
          PHOTOS & FULL DRESS DETAILS WHILE AI GENERATES
          ========================================================= */}
      <Show when={step() === 'generating'}>
        <div class="flex h-full min-h-0 flex-col justify-between text-center">
          {/* Header with spinning brand rose + indeterminate champagne bar */}
          <div class="shrink-0">
            <div class="mx-auto flex items-center justify-center gap-2">
              <img
                src={asset('/logo/tulipa-mark-160.webp')}
                alt=""
                class="atelier-spin h-7 w-auto drop-shadow-[0_0_12px_rgba(233,168,184,0.65)]"
              />
              <span class="text-[11px] font-medium tracking-[0.24em] text-[#E6D4A7] uppercase">
                Ateliê Digital em ação
              </span>
            </div>
            <h2 class="mt-1 font-serif text-2xl font-light text-[#FBF7F4]">
              Enquanto preparamos sua <span class="italic text-[#E9A8B8]">prévia</span>...
            </h2>

            <div class="mx-auto mt-2.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[#FBF7F4]/15">
              <div class="atelier-bar h-full w-2/5 rounded-full bg-gradient-to-r from-[#E9A8B8] via-[#E6D4A7] to-[#C9A961]" />
            </div>
          </div>

          {/* Center Editorial Showcase: Real Catalog Model Photo + Full Dress Info */}
          <Show when={currentShowcase()}>
            {(slide) => (
              <div class="my-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-[#C9A961]/45 bg-[#2A1A1E]/85 text-left shadow-2xl">
                <div class="relative min-h-0 flex-1 overflow-hidden bg-[#18090C]">
                  <For each={[slide().imgUrl]}>
                    {(url) => (
                      <img
                        src={url}
                        alt={slide().dress.nome}
                        class="showcase-zoom h-full w-full object-cover object-top"
                      />
                    )}
                  </For>
                  <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2A1A1E] via-[#2A1A1E]/60 to-transparent p-3.5 pt-12">
                    <div class="flex items-center justify-between gap-2">
                      <span class="rounded-full border border-[#E6D4A7]/45 bg-[#3F1A20]/85 px-2.5 py-0.5 text-[10px] font-medium tracking-wider text-[#E6D4A7]">
                        {slide().dress.codigo} · {slide().angleLabel}
                      </span>
                      <span class="inline-flex items-center gap-1.5 text-[10px] text-[#F4D4DC]">
                        <span
                          class="h-2.5 w-2.5 rounded-full border border-white/50"
                          style={{ background: slide().dress.corHex }}
                        />
                        {slide().dress.corLabel}
                      </span>
                    </div>
                    <h3 class="mt-1 font-serif text-2xl leading-tight font-normal text-[#FBF7F4]">
                      {slide().dress.nome}
                    </h3>
                  </div>
                </div>

                {/* Dress details panel */}
                <div class="shrink-0 space-y-2 p-3.5">
                  <p class="line-clamp-3 text-xs leading-relaxed font-light text-[#F4D4DC]/90">
                    {slide().dress.descricao}
                  </p>
                  <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span class="rounded-full border border-[#C9A961]/35 bg-[#C9A961]/15 px-2.5 py-0.5 text-[#E6D4A7]">
                      Modelagem {slide().dress.modelagemLabel}
                    </span>
                    <span class="rounded-full border border-[#FBF7F4]/15 bg-[#FBF7F4]/5 px-2.5 py-0.5 text-[#FBF7F4]/85">
                      Tamanhos: {slide().dress.tamanhos.join(' · ')}
                    </span>
                    <For each={slide().dress.ocasioes.slice(0, 2)}>
                      {(oc) => (
                        <span class="rounded-full border border-[#E9A8B8]/25 bg-[#E9A8B8]/10 px-2.5 py-0.5 text-[#F4D4DC]">
                          {oc}
                        </span>
                      )}
                    </For>
                  </div>
                </div>
              </div>
            )}
          </Show>

          {/* Bottom Live Progress Chips per Chosen Dress */}
          <div class="flex shrink-0 flex-col gap-2">
            <div class="grid gap-2" classList={{ 'grid-cols-2': jobs().length === 2, 'grid-cols-1': jobs().length === 1 }}>
              <For each={jobs()}>
                {(job) => (
                  <div
                    class="flex items-center justify-between rounded-xl border px-3 py-2 text-left"
                    classList={{
                      'border-[#C9A961] bg-[#C9A961]/20': job.status === 'completed',
                      'border-[#E9A8B8]/40 bg-[#2A1A1E]/75': job.status !== 'completed' && job.status !== 'error',
                      'border-red-400/50 bg-red-950/50': job.status === 'error',
                    }}
                  >
                    <div class="min-w-0">
                      <span class="block truncate text-[11px] font-medium text-[#FBF7F4]">
                        {job.dress.codigo} · {job.dress.nome}
                      </span>
                      <span class="block truncate text-[10px] font-light text-[#E6D4A7]">
                        {job.label}
                      </span>
                    </div>
                    <span class="ml-2 text-sm">
                      {job.status === 'completed' ? '✓' : job.status === 'error' ? '!' : '⏳'}
                    </span>
                  </div>
                )}
              </For>
            </div>

            <button
              type="button"
              onClick={cancelGeneration}
              class="mx-auto py-1 text-[11px] font-light text-[#FBF7F4]/60 underline underline-offset-4 hover:text-[#FBF7F4]"
            >
              Cancelar e voltar ao catálogo
            </button>
          </div>
        </div>
      </Show>

      {/* =========================================================
          STEP 3: RESULT & COMPARISON — SCREEN-ONLY (NO QR / NO SHARE / NO PRINT)
          ========================================================= */}
      <Show when={step() === 'result'}>
        <div class="flex h-full min-h-0 flex-col justify-between">
          {/* Mandatory AI Disclaimer Banner */}
          <div class="shrink-0 rounded-2xl border border-[#C9A961]/45 bg-[#2A1A1E]/85 px-3.5 py-2 text-center">
            <p class="text-[10px] leading-snug font-normal text-[#E6D4A7]">
              ⚠️ <strong>Simulação gerada por Inteligência Artificial</strong> — pode apresentar pequenas distorções de caimento ou cor. Prove na loja para sentir o caimento real.
            </p>
          </div>

          {/* Carousel / Side-by-Side Comparison Viewport */}
          <div
            class="relative my-2 flex min-h-0 flex-1 items-center justify-center"
            onTouchStart={(e) => {
              touchStartX = e.touches[0]?.clientX ?? 0;
            }}
            onTouchEnd={(e) => {
              const endX = e.changedTouches[0]?.clientX ?? 0;
              const diff = endX - touchStartX;
              if (Math.abs(diff) > 40) stepResultTab(diff < 0 ? 1 : -1);
            }}
          >
            <Show when={resultTabs().length > 1}>
              <button
                type="button"
                aria-label="Anterior"
                onClick={() => stepResultTab(-1)}
                class="absolute left-1 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-[#E6D4A7]/45 bg-[#2A1A1E]/80 text-2xl text-[#FBF7F4] shadow-lg backdrop-blur-md transition active:scale-90"
              >
                ‹
              </button>
            </Show>

            {(() => {
              const tab = resultTabs()[activeTab()];
              if (!tab) return null;

              if (tab.id === 'compare') {
                const okJobs = jobs().filter((j) => j.status === 'completed' && j.imageDataUrl);
                return (
                  <div class="grid h-full w-full grid-cols-2 gap-2">
                    <For each={okJobs}>
                      {(j) => (
                        <div class="relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-[#C9A961]/55 bg-[#18090C] shadow-xl">
                          <img
                            src={j.imageDataUrl}
                            alt={j.dress.nome}
                            class="h-full w-full object-cover object-top"
                          />
                          <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2A1A1E] via-[#2A1A1E]/80 to-transparent px-2.5 pt-8 pb-2">
                            <span class="block text-[10px] font-medium tracking-wider text-[#E6D4A7]">
                              {j.dress.codigo}
                            </span>
                            <span class="block truncate font-serif text-base leading-tight text-[#FBF7F4]">
                              {j.dress.nome}
                            </span>
                          </div>
                        </div>
                      )}
                    </For>
                  </div>
                );
              }

              if (tab.id === 'original') {
                return (
                  <div class="relative aspect-[9/16] h-full max-h-full max-w-full overflow-hidden rounded-2xl border border-[#FBF7F4]/30 bg-[#18090C] shadow-xl">
                    <img
                      src={originalPreviewUrl()}
                      alt="Sua foto real"
                      class="h-full w-full object-contain"
                    />
                    <span class="absolute top-3 left-3 rounded-full bg-[#2A1A1E]/80 px-3 py-1 text-[10px] font-medium tracking-wider text-[#FBF7F4] uppercase">
                      Sua Foto Real
                    </span>
                  </div>
                );
              }

              const idx = Number(tab.id.replace('dress-', ''));
              const job = jobs()[idx];
              if (!job) return null;

              return (
                <Show
                  when={job.status === 'completed' && job.imageDataUrl}
                  fallback={
                    <div class="flex h-full w-full flex-col items-center justify-center rounded-2xl border border-red-400/35 bg-[#2A1A1E]/85 p-6 text-center">
                      <img src={asset('/logo/tulipa-mark-160.webp')} alt="" class="mb-3 h-12 w-auto opacity-75" />
                      <p class="font-serif text-2xl text-[#FBF7F4]">{job.dress.nome}</p>
                      <p class="mt-2 max-w-xs text-xs leading-relaxed text-[#F4D4DC]/85">
                        {job.error || 'Não foi possível gerar esta prévia agora.'}
                      </p>
                    </div>
                  }
                >
                  <div class="photo-reveal relative aspect-[9/16] h-full max-h-full max-w-full overflow-hidden rounded-2xl border border-[#C9A961]/55 bg-[#18090C] shadow-2xl">
                    <img
                      src={job.imageDataUrl}
                      alt={job.dress.nome}
                      class="h-full w-full object-contain"
                    />
                    <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2A1A1E]/95 via-[#2A1A1E]/60 to-transparent px-4 pt-10 pb-3">
                      <span class="text-[10px] font-medium tracking-widest text-[#E6D4A7] uppercase">
                        {job.dress.codigo} · {job.dress.corLabel}
                      </span>
                      <p class="font-serif text-2xl leading-tight text-[#FBF7F4]">
                        {job.dress.nome}
                      </p>
                    </div>
                  </div>
                </Show>
              );
            })()}

            <Show when={resultTabs().length > 1}>
              <button
                type="button"
                aria-label="Próximo"
                onClick={() => stepResultTab(1)}
                class="absolute right-1 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-[#E6D4A7]/45 bg-[#2A1A1E]/80 text-2xl text-[#FBF7F4] shadow-lg backdrop-blur-md transition active:scale-90"
              >
                ›
              </button>
            </Show>
          </div>

          {/* Tabs + Consultant Reference Card + Screen-Only Privacy Notice */}
          <div class="flex shrink-0 flex-col gap-2">
            <div class="grid gap-1.5" style={{ 'grid-template-columns': `repeat(${resultTabs().length}, minmax(0, 1fr))` }}>
              <For each={resultTabs()}>
                {(t, i) => (
                  <button
                    type="button"
                    onClick={() => setActiveTab(i())}
                    class="min-h-[40px] truncate rounded-xl border px-1.5 text-[11px] font-medium transition active:scale-95"
                    classList={{
                      'border-[#E9A8B8] bg-[#E9A8B8]/25 text-[#FBF7F4]': activeTab() === i(),
                      'border-[#FBF7F4]/15 bg-[#2A1A1E]/65 text-[#FBF7F4]/70': activeTab() !== i(),
                    }}
                  >
                    {t.label}
                  </button>
                )}
              </For>
            </div>

            {/* Reference card for asking the store consultant — NO sharing of AI images */}
            <div class="rounded-2xl border border-[#C9A961]/30 bg-[#2A1A1E]/75 px-3.5 py-2 text-center">
              <p class="text-[11px] font-normal text-[#FBF7F4]">
                Peça na cabine:{' '}
                <strong class="text-[#E6D4A7]">
                  {jobs()
                    .map((j) => `${j.dress.codigo} (${j.dress.nome})`)
                    .join(' · ')}
                </strong>
              </p>
              <p class="mt-0.5 text-[10px] font-light text-[#F4D4DC]/70">
                🔒 Simulações de IA são exibidas apenas nesta tela (somente fotos reais podem ser levadas no QR Code).
              </p>
            </div>

            {/* Big Action Buttons */}
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStep('catalog')}
                class="min-h-[54px] rounded-full border border-[#E6D4A7]/50 bg-[#2A1A1E]/85 px-3 text-xs font-medium tracking-[0.12em] text-[#E6D4A7] uppercase transition active:scale-95"
              >
                Provar outros 2
              </button>

              <Show
                when={props.hasRealPhotoForQr}
                fallback={
                  <button
                    type="button"
                    onClick={props.onResetSession}
                    class="min-h-[54px] rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-3 text-xs font-semibold tracking-[0.14em] text-[#2A1A1E] uppercase transition active:scale-95"
                  >
                    Encerrar ✦
                  </button>
                }
              >
                <button
                  type="button"
                  onClick={props.onGoToRealQr}
                  class="cta-glow shimmer-bar min-h-[54px] rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] px-3 text-[11px] font-semibold tracking-[0.12em] text-[#2A1A1E] uppercase transition active:scale-95"
                >
                  QR da Foto Real ✦
                </button>
              </Show>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
