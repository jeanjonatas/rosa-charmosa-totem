// Loads the live Rosa Charmosa catalog JSON (synced from Google Sheets on the main site)
// with an embedded fallback of the real dresses so the totem always works offline too.
import { asset } from '~/utils/asset';

export interface CatalogDress {
  id: string;
  codigo: string;
  nome: string;
  descricao: string;
  cor: string;
  corLabel: string;
  corHex: string;
  modelagem: string;
  modelagemLabel: string;
  ocasioes: string[];
  tamanhos: string[];
  imagens: string[];
  destaque?: boolean;
  premium?: boolean;
  url?: string;
}

const DEFAULT_CATALOG_URL = 'https://jeanjonatas.github.io/rosa-charmosa/catalog.json';

function getFallbackDresses(): CatalogDress[] {
  return [
    {
      id: 'ref-001-azul-royal-princesa',
      codigo: 'REF-001',
      nome: 'Azul Royal Princesa',
      descricao:
        'Vestido longo azul royal em cetim, modelagem princesa com saia volumosa. Corselet bordado com aplicações cristalinas delicadas.',
      cor: 'azul-royal',
      corLabel: 'Azul Royal',
      corHex: '#1E3A9F',
      modelagem: 'princesa',
      modelagemLabel: 'Princesa',
      ocasioes: ['Formatura', 'Debutante', 'Madrinha'],
      tamanhos: ['P', 'M', 'G'],
      imagens: [
        asset('/img/catalog/ref-001-azul-royal-princesa-41ec2d5734.webp'),
        asset('/img/catalog/ref-001-azul-royal-princesa-65ba3cd015.webp'),
      ],
      destaque: true,
      premium: true,
    },
    {
      id: 'ref-002-serenity-floral',
      codigo: 'REF-002',
      nome: 'Serenity Floral',
      descricao:
        'Azul serenity em jacquard floral com corselet estruturado e laço no ombro, saia em camadas armadas.',
      cor: 'azul-serenity',
      corLabel: 'Azul Serenity',
      corHex: '#A4B8DC',
      modelagem: 'princesa',
      modelagemLabel: 'Princesa',
      ocasioes: ['Madrinha', 'Formatura', 'Convidada'],
      tamanhos: ['P', 'M', 'G'],
      imagens: [
        asset('/img/catalog/ref-002-serenity-floral-db520aa36b.webp'),
        asset('/img/catalog/ref-002-serenity-floral-2801c9837e.webp'),
        asset('/img/catalog/ref-002-serenity-floral-d34e4bb28a.webp'),
      ],
      destaque: true,
      premium: true,
    },
    {
      id: 'ref-006-champagne-franjas',
      codigo: 'REF-006',
      nome: 'Champagne Franjas',
      descricao:
        'Champagne em tecido bordado com cristais e franjas em camadas. Peça icônica da linha Premium — brilha em cada movimento.',
      cor: 'champagne',
      corLabel: 'Champagne',
      corHex: '#D4B896',
      modelagem: 'reto',
      modelagemLabel: 'Reto',
      ocasioes: ['Madrinha', 'Formatura', 'Convidada'],
      tamanhos: ['P', 'M', 'G'],
      imagens: [
        asset('/img/catalog/ref-006-champagne-franjas-c4f341ce99.webp'),
        asset('/img/catalog/ref-006-champagne-franjas-da64a7c8fa.webp'),
      ],
      destaque: true,
      premium: true,
    },
    {
      id: 'ref-010-azul-marinho-camadas',
      codigo: 'REF-010',
      nome: 'Azul Marinho Camadas',
      descricao:
        'Vestido longo azul marinho tomara que caia com echarpe delicada no pescoço, corpo ajustado drapeado e saia em camadas fluidas.',
      cor: 'azul-marinho',
      corLabel: 'Azul Marinho',
      corHex: '#1E2D5A',
      modelagem: 'sereia',
      modelagemLabel: 'Sereia',
      ocasioes: ['Formatura', 'Madrinha', 'Convidada'],
      tamanhos: ['P', 'M', 'G'],
      imagens: [asset('/img/catalog/ref-010-azul-marinho-camadas-d9a5a7069b.webp')],
      destaque: true,
      premium: true,
    },
  ];
}

let cachedCatalog: { dresses: CatalogDress[]; source: 'live' | 'fallback' } | null = null;

export async function loadCatalogDresses(): Promise<{
  dresses: CatalogDress[];
  source: 'live' | 'fallback';
}> {
  if (cachedCatalog) return cachedCatalog;

  const catalogUrl = (import.meta.env.PUBLIC_CATALOG_JSON_URL || DEFAULT_CATALOG_URL).trim();

  if (catalogUrl && typeof fetch !== 'undefined') {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(catalogUrl, { signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as { vestidos?: CatalogDress[] };
        if (Array.isArray(json.vestidos) && json.vestidos.length > 0) {
          cachedCatalog = { dresses: json.vestidos, source: 'live' };
          return cachedCatalog;
        }
      }
    } catch {
      window.clearTimeout(timer);
    }
  }

  cachedCatalog = { dresses: getFallbackDresses(), source: 'fallback' };
  return cachedCatalog;
}
