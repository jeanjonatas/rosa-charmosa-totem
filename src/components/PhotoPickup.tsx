import { createSignal, onMount, Show } from 'solid-js';
import { asset } from '~/utils/asset';
import { FRAMES, type FrameId } from '~/utils/frames';

export default function PhotoPickup() {
  const [photoId, setPhotoId] = createSignal<string | null>(null);
  const [isDemo, setIsDemo] = createSignal(false);
  const [frameLabel, setFrameLabel] = createSignal('Gala Dourada');
  const [occasion, setOccasion] = createSignal('Pronta para brilhar');
  const [photoUrl, setPhotoUrl] = createSignal<string | null>(null);
  const [statusMsg, setStatusMsg] = createSignal<string | null>(null);
  const [deleted, setDeleted] = createSignal(false);

  const apiUrl = (import.meta.env.PUBLIC_PHOTO_API_URL || '').trim().replace(/\/$/, '');

  onMount(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const demo = params.get('demo') === '1';
    const frameId = params.get('frame') as FrameId | null;
    const occ = params.get('occasion');

    if (frameId) {
      const found = FRAMES.find((f) => f.id === frameId);
      if (found) setFrameLabel(found.label);
    }
    if (occ) setOccasion(occ);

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
      setStatusMsg('No modo loja (com Cloudflare R2), sua foto real salva direto na galeria aqui! ✨');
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
        setStatusMsg('Foto compartilhada com sucesso! ✨');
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
        setStatusMsg('Não foi possível baixar agora. Tente segurar na foto para salvar.');
      }
    }
  }

  async function handleDeleteNow() {
    const id = photoId();
    if (id && apiUrl) {
      try {
        await fetch(`${apiUrl}/photos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch {
        // Ignore network errors in demo
      }
    }
    setDeleted(true);
    setPhotoUrl(null);
  }

  return (
    <main class="relative flex min-h-dvh w-full flex-col items-center justify-between overflow-x-hidden bg-gradient-to-b from-[#3F1A20] via-[#2C1116] to-[#1A090C] px-5 py-8 text-center text-[#FBF7F4]">
      {/* Brand Header */}
      <header class="flex flex-col items-center">
        <img
          src={asset('/logo/rosa-charmosa-dark-560.webp')}
          alt="Rosa Charmosa — vestidos de festa"
          class="h-20 w-auto object-contain"
        />
        <span class="mt-2 inline-flex items-center gap-2 text-[10px] font-normal tracking-[0.28em] text-[#E6D4A7] uppercase">
          <span class="h-px w-6 bg-[#C9A961]" />
          Sua Prévia da Festa
          <span class="h-px w-6 bg-[#C9A961]" />
        </span>
      </header>

      {/* Main Content */}
      <section class="my-6 flex w-full max-w-sm flex-col items-center">
        <Show
          when={!deleted()}
          fallback={
            <div class="rounded-2xl border border-[#C9A961]/30 bg-[#2A1A1E]/75 p-7">
              <img
                src={asset('/logo/tulipa-mark-160.webp')}
                alt=""
                class="mx-auto mb-3 h-12 w-auto opacity-85"
              />
              <h1 class="font-serif text-3xl font-light text-[#FBF7F4]">Foto apagada</h1>
              <p class="mt-2 text-sm font-light text-[#F4D4DC]/80">
                Conforme sua solicitação (LGPD), esta imagem foi removida imediatamente.
              </p>
            </div>
          }
        >
          <Show
            when={photoUrl()}
            fallback={
              <div class="relative w-full overflow-hidden rounded-2xl border border-[#C9A961]/45 bg-gradient-to-b from-[#5F2A33]/75 to-[#2A1A1E]/90 p-6 shadow-2xl">
                <span class="inline-block rounded-full border border-[#E9A8B8]/40 bg-[#E9A8B8]/15 px-3 py-1 text-[10px] font-medium tracking-[0.2em] text-[#F4D4DC] uppercase">
                  QR Code Validado · Modo Preview
                </span>
                <img
                  src={asset('/logo/tulipa-mark-160.webp')}
                  alt="Rosa Charmosa"
                  class="mx-auto my-5 h-20 w-auto drop-shadow-[0_6px_24px_rgba(233,168,184,0.45)]"
                />
                <h1 class="font-serif text-3xl font-light leading-tight text-[#FBF7F4]">
                  Olá, <span class="italic text-[#E9A8B8]">Charmosa!</span>
                </h1>
                <p class="mt-2 text-xs leading-relaxed font-light text-[#F4D4DC]/85">
                  Você escaneou o QR Code do totem com a moldura{' '}
                  <strong class="font-medium text-[#E6D4A7]">{frameLabel()}</strong> ({occasion()}).
                </p>
                <p class="mt-3 rounded-xl border border-[#C9A961]/25 bg-[#1D0B0E]/60 p-3 text-[11px] leading-relaxed font-light text-[#FBF7F4]/75">
                  No GitHub Pages (estático), a foto fica só no aparelho onde foi tirada. Ao publicar na{' '}
                  <strong class="font-medium text-[#E6D4A7]">Cloudflare Pages + R2</strong>, a foto real tirada no totem aparece aqui automaticamente pronta para baixar!
                </p>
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
            class="cta-glow shimmer-bar mt-5 w-full rounded-full bg-gradient-to-r from-[#C9A961] via-[#E6D4A7] to-[#C9A961] py-4 text-xs font-medium tracking-[0.18em] text-[#2A1A1E] uppercase transition active:scale-95"
          >
            {isDemo() ? 'Testar botão Salvar / Compartilhar ✨' : 'Salvar / Compartilhar Foto ✨'}
          </button>

          <p class="mt-4 text-[11px] leading-relaxed font-light text-[#FBF7F4]/60">
            Por privacidade (LGPD), sua foto fica disponível por até 24h e é apagada automaticamente.
          </p>

          <button
            type="button"
            onClick={handleDeleteNow}
            class="mt-2 text-[11px] font-light text-[#E9A8B8]/80 underline underline-offset-4 hover:text-[#FBF7F4]"
          >
            Apagar minha foto agora
          </button>
        </Show>
      </section>

      {/* Brand Footer Links */}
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
