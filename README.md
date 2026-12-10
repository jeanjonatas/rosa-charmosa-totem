# Rosa Charmosa — Totem "Prévia da Festa"

Totem fotográfico interativo (Web App / Kiosk) da **Rosa Charmosa — Moda Festa**, pensado para transformar o momento da prova do vestido na loja em uma prévia vibrante da festa.

- **Preview HTTPS (GitHub Pages):** `https://jeanjonatas.github.io/rosa-charmosa-totem/`
- **Domínio futuro planejado:** `https://totem.rosacharmosavestidos.com.br`

## O que já funciona nesta Fase 1 (Preview)

- **Tela de atração (Standby):** identidade oficial da Rosa Charmosa (burgundy profundo, rose, ouro champagne, `Cormorant Garamond` + `Jost`, bokeh festivo).
- **Espelho ao vivo 9:16:** suporte a webcam (PC/Mac) e câmera frontal/traseira (celular/tablet), com botão de alternância de câmera e fallback para testar com foto da galeria.
- **Contagem regressiva vibrante (`3, 2, 1` ou `5s`):** anel luminoso animado, frases divertidas, efeitos sonoros em Web Audio API (com botão mudo), flash champagne e explosão de brilhos/sparkles na revelação.
- **4 Molduras exclusivas em alta resolução (1080×1920):** *Gala Dourada*, *Capa Charmosa*, *Polaroid Festa* e *Editorial Clean*, com seletor de **ocasião** e **3 luzes/filtros** renderizados em tempo real no `<canvas>`.
- **Entrega imediata:** salvar/compartilhar nativo no celular (WhatsApp, Stories, Galeria) ou download direto no computador + impressão local limpa (`@media print`).
- **Privacidade (LGPD):** processamento 100% no navegador da cliente, sem envio nem armazenamento em servidor neste modo preview, e reinício automático da sessão.

## Roadmap

- **Fase 1.5 (Loja Física):** subdomínio `totem.rosacharmosavestidos.com.br` + Cloudflare R2 com expiração automática em 24h para gerar **QR Code** na tela do totem + PIN de proteção da loja.
- **Fase 2 (Provador Virtual com IA):** reaproveitar a captura limpa da cliente no totem para experimentar outros vestidos do catálogo da Rosa Charmosa com IA generativa.

## Rodar localmente

```bash
npm install
npm run dev
```

Abre em `http://localhost:4321`.
