import { createSignal, onMount, Show, For } from 'solid-js';
import { asset } from '~/utils/asset';
import { FRAMES, type FrameId } from '~/utils/frames';

export default function PhotoPickup() {
  const [photoId, setPhotoId] = createSignal<string | null>(null);
  const [isDemo, setIsDemo] = createSignal(false);
  const [frameLabel, setFrameLabel] = createSignal('Gala Dourada');
  const [poseCount, setPoseCount] = createSignal<1 | 3>(3);
  const [demoSlide, setDemoSlide] = createSignal(0);
  const [photoUrl, setPhotoUrl] = createSignal<string | null>(null);
  const [statusMsg, setStatusMsg] = createSignal<string | null>(null);
  const [deleted, setDeleted] = createSignal(false);

  const apiUrl = (import.meta.env.PUBLIC_PHOTO_API_URL || '').trim().replace(/\/$/, '');

  const demoSlides = () =>
    poseCount() === 3
      ? [
          { label: '3 em 1', title: 'Montagem 3 em 1', desc: 'Frente, lado e costas prontos para Stories ou impressão' },
          { label: 'Pose 1', title: 'Pose 1 · Frente', desc: 'Detalhes do decote e caimento frontal do vestido' },
          { label: 'Pose 2', title: 'Pose 2 · De Lado', desc: 'Perfil, cintura e movimento da saia' },
          { label: 'Pose 3', title: 'Pose 3 · Costas', desc: 'Costas do vestido ou giro final de festa' },
        ]
      : [{ label: 'Foto', title: 'Retrato de Gala', desc: 'Sua foto em alta resolução (1080×1920)' }];

  onMount(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const demo = params.get('demo') === '1';
    const frameId = params.get('frame') as FrameId | null;
    const poses = params.get('poses') === '1' ? 1 : 3;

    setPoseCount(poses);
    if (frameId) {
      const found = FRAMES.find((f) => f.id === frameId);
      if (found) setFrameLabel(found.label);
    }

    if (id && apiUrl) {
      setPhotoId(id);
      setPhotoUrl(`${apiUrl}/photos/${encodeURIComponent(id)}`);
    } else {
      setIsDemo(demo || !id);
    }
  });

  async function handleSaveOrShare() {
    const url = photoUrl();
    if (!url) {
      setStatusMsg('No modo loja (Cloudflare R2), suas fotos reais salvam direto na galeria aqui! ✨');
      return;
    }

    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const file = new File([blob], 'rosa-charmosa-previa-festa.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Prévia da Festa — Rosa Charmosa',
          text: 'Minha prévia de festa na Rosa Charmosa ✨ @rosacharmosavestidos',
        });
        setStatusMsg('Foto compartilhada! ✨');
        return;
      }
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = 'rosa-charmosa-previa-festa.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(dlUrl);
      setStatusMsg('Foto salva na galeria! ✨');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setStatusMsg('Segure na foto para salvar direto na sua galeria.');
      }
    }
  }

  async function handleDeleteNow() {
    const id = photoId();
    if (id && apiUrl) {
      try {
        await fetch(`${apiUrl}/photos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch {
        // Ignore in preview
      }
    }
    setDeleted(true);
    setPhotoUrl(null);
  }

  return (
    <main class="relative flex min-h-dvh w-full flex-col items-center justify-between overflow-x-hidden bg-gradient-to-b from-[#3F1A20] via-[#2C1116] to-[#1A090C] px-5 py-7 text-center text-[#FBF7F4]">
      {/* Official Brand Header */}
      <header class="flex flex-col items-center">
        <img
          src={asset('/logo/rosa-charmosa-dark-800.webp')}
          alt="Rosa Charmosa — vestidos de festa"
          class="h-20 w-auto object-contain"
        />
        <span class="mt-2 inline-flex items-center gap-2 text-[10px] font-normal tracking-[0.28em] text-[#E6D4A7] uppercase">
          <span class="h-px w-6 bg-[#C9A961]" />
          {poseCount() === 3 ? 'Seu Ensaio · 3 Poses' : 'Sua Prévia da Festa'}
          <span class="h-px w-6 bg-[#C9A961]" />
        </span>
      </header>

      {/* Main Content */}
      <section class="my-5 flex w-full max-w-sm flex-col items-center">
        <Show
          when={!deleted()}
          fallback={
            <div class="rounded-2xl border border-[#C9A961]/30 bg-[#2A1A1E]/75 p-7">
              <img
                src={asset('/logo/tulipa-mark-160.webp')}
                alt=""
                class="mx-auto mb-3 h-12 w-auto opacity-85"
              />
              <h1 class="font-serif text-3xl font-light text-[#FBF7F4]">Fotos apagadas</h1>
              <p class="mt-2 text-sm font-light text-[#F4D4DC]/80">
                Conforme sua solicitação (LGPD), suas imagens foram removidas imediatamente.
              </p>
            </div>
          }
        >
          <Show
            when={photoUrl()}
            fallback={
              <div class="w-full">
                <div class="relative w-full overflow-hidden rounded-3xl border border-[#C9A961]/45 bg-gradient-to-b from-[#5F2A33]/75 to-[#2A1A1E]/90 p-6 shadow-2xl">
                  <span class="inline-block rounded-full border border-[#E9A8B8]/40 bg-[#E9A8B8]/15 px-3 py-1 text-[10px] font-medium tracking-[0.2em] text-[#F4D4DC] uppercase">
                    QR Code Validado · Modo Preview
                  </span>
                  <img
                    src={asset('/logo/tulipa-mark-160.webp')}
                    alt="Rosa Charmosa"
                    class="mx-auto my-4 h-16 w-auto drop-shadow-[0_6px_24px_rgba(233,168,184,0.45)]"
                  />
                  <h1 class="font-serif text-3xl font-light leading-tight text-[#FBF7F4]">
                    {demoSlides()[demoSlide()]?.title}
                  </h1>
                  <p class="mt-1.5 text-xs font-light text-[#F4D4DC]/85">
                    {demoSlides()[demoSlide()]?.desc} · Moldura{' '}
                    <strong class="font-medium text-[#E6D4A7]">{frameLabel()}</strong>
                  </p>

                  {/* Carousel tabs preview when 3 poses */}
                  <Show when={poseCount() === 3}>
                    <div class="mt-4 grid grid-cols-4 gap-1.5">
                      <For each={demoSlides()}>
                        {(s, i) => (
                          <button
                            type="button"
                            onClick={() => setDemoSlide(i())}
                            class="min-h-[38px] rounded-xl border text-[11px] font-medium transition"
                            classList={{
                              'border-[#E6D4A7] bg-[#C9A961]/25 text-[#FBF7F4]':
                                demoSlide() === i(),
                              'border-[#FBF7F4]/15 bg-[#1D0B0E]/45 text-[#FBF7F4]/65':
                                demoSlide() !== i(),
                            }}
                          >
                            {s.label}
                          </button>
                        )}
                      </For>
                    </div>
                  </Show>

                  <p class="mt-4 rounded-xl border border-[#C9A961]/25 bg-[#1D0B0E]/60 p-3 text-[11px] leading-relaxed font-light text-[#FBF7F4]/75">
                    Ao publicar na <strong class="font-medium text-[#E6D4A7]">Cloudflare Pages + R2</strong>,
                    as fotos reais tiradas no totem aparecem aqui prontas para salvar no celular ou mandar no WhatsApp.
                  </p>
                </div>
              </div>
            }
          >
            <div class="w-full overflow-hidden rounded-2xl border border-[#C9A961]/50 shadow-2xl">
              <img
                src={photoUrl()!}
                alt="Sua foto na Rosa Charmosa"
                class="h-auto w-full object-contain"
              />
            </div>
          </Show>

          <Show when={statusMsg()}>
            <p class="mt-3 text-xs font-normal text-[#E6D4A7]">{statusMsg()}</p>
          </Show>

          <button
            type="button"
            onClick={handleSaveOrShare}
            class="cta-glow shimmer-bar mt-5 min-h-[58px] w-full rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] text-xs font-semibold tracking-[0.18em] text-[#2A1A1E] uppercase transition active:scale-95"
          >
            {isDemo() ? 'Testar Salvar / Compartilhar ✨' : 'Salvar / Compartilhar Fotos ✨'}
          </button>

          <p class="mt-4 text-[11px] leading-relaxed font-light text-[#FBF7F4]/60">
            Por privacidade (LGPD), suas fotos ficam disponíveis por até 24h e são apagadas automaticamente.
          </p>

          <button
            type="button"
            onClick={handleDeleteNow}
            class="mt-2 text-[11px] font-light text-[#E9A8B8]/85 underline underline-offset-4 hover:text-[#FBF7F4]"
          >
            Apagar minhas fotos agora
          </button>
        </Show>
      </section>

      <footer class="flex flex-col items-center gap-2 text-xs text-[#E6D4A7]/80">
        <div class="flex items-center gap-4">
          <a
            href="https://www.instagram.com/rosacharmosavestidos"
            target="_blank"
            rel="noopener"
            class="underline decoration-[#C9A961]/40 underline-offset-4 hover:text-[#FBF7F4]"
          >
            @rosacharmosavestidos
          </a>
          <span class="text-[#C9A961]/50">✦</span>
          <a
            href="https://jeanjonatas.github.io/rosa-charmosa/"
            target="_blank"
            rel="noopener"
            class="underline decoration-[#C9A961]/40 underline-offset-4 hover:text-[#FBF7F4]"
          >
            Ver catálogo
          </a>
        </div>
        <p class="text-[10px] font-light text-[#FBF7F4]/45">Setor Campinas · Goiânia-GO</p>
      </footer>
    </main>
  );
}
