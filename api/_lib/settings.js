import { getJSON, setJSON } from './redis.js';

export const DEFAULT_SETTINGS = {
  store: {
    name: 'Clínica Dra. Sara',
    whatsapp: '244923349722',
    supportEmail: '',
  },
  product: {
    id: 'protocolo',
    name: 'Protocolo Natural Dra. Sara',
    subtitle: 'Guia completo em PDF + acesso imediato',
    price: 6500,
    image: '/assets/capa.svg',
    deliveryUrl: '',
  },
  bumps: [
    {
      id: 'vip', active: true, icon: 'whatsapp',
      title: 'ACOMPANHAMENTO VIP DRA.SARA',
      description: 'Acompanhamento exclusivo e particular da nutricionista',
      price: 3500,
    },
    {
      id: 'vitalicio', active: true, icon: 'vitalicio',
      title: 'Acesso Vitalício',
      description: 'Acesso permanente a todas as atualizações',
      price: 2500,
    },
    {
      id: 'consulta', active: true, icon: 'calendar',
      title: 'Agendamento de consulta presencial',
      description: 'Marcação de uma consulta presencial com a Dra.Sara',
      price: 12000,
    },
  ],
  payment: {
    // manual: entidade/referência fixas da conta da clínica + aprovação manual no painel
    // proxypay: referência única por pedido via API ProxyPay, aprovação automática
    mode: 'manual',
    entity: '',
    reference: '',
    expiresHours: 48,
    instructions: 'Depois de pagar, envie o comprovativo pelo WhatsApp indicando o código do pedido.',
    proxypayEnv: 'production',
    proxypayApiKey: '',
    proxypayEntity: '',
  },
  tracking: {
    metaPixelId: '1066925756024597',
    metaCapiToken: '',
    metaTestEventCode: '',
    utmifyPixelId: '6a7dd1c143e1a5e6112c8558',
    utmifyApiToken: '',
    utmifyPaymentMethod: 'pix',
  },
  webhooks: [],
  sales: {
    muxPlaybackId: 'Ma02eTCrXfmBW02cKg1jPz5yI018aH901Dd6yKw6RC5oXL00',
    videoUrl: 'https://iframe.mediadelivery.net/embed/770366/01cce4fe-3f62-4404-94e2-b3c3c496d33e?autoplay=false&preload=true&responsive=true&showSpeed=false&showHeatmap=false',
    ctaSeconds: 1020,
  },
};

const KEY = 'pnds:settings';

function merge(base, extra) {
  if (Array.isArray(base)) return Array.isArray(extra) ? extra : base;
  if (base && typeof base === 'object') {
    const out = { ...base };
    for (const k of Object.keys(extra || {})) {
      out[k] = k in base ? merge(base[k], extra[k]) : extra[k];
    }
    return out;
  }
  return extra === undefined ? base : extra;
}

export async function getSettings() {
  const saved = await getJSON(KEY);
  return merge(DEFAULT_SETTINGS, saved || {});
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = merge(current, patch);
  await setJSON(KEY, next);
  return next;
}

// Versão sem segredos, para as páginas públicas
export function publicSettings(s) {
  return {
    store: { name: s.store.name, whatsapp: s.store.whatsapp },
    product: { id: s.product.id, name: s.product.name, subtitle: s.product.subtitle, price: s.product.price, image: s.product.image },
    bumps: s.bumps.filter((b) => b.active).map(({ id, icon, title, description, price }) => ({ id, icon, title, description, price })),
    tracking: { metaPixelId: s.tracking.metaPixelId, utmifyPixelId: s.tracking.utmifyPixelId },
    sales: s.sales,
  };
}

// Versão para o painel: segredos mascarados
export function maskSecrets(s) {
  const mask = (v) => (v ? '••••' + String(v).slice(-4) : '');
  return {
    ...s,
    payment: { ...s.payment, proxypayApiKey: mask(s.payment.proxypayApiKey) },
    tracking: { ...s.tracking, metaCapiToken: mask(s.tracking.metaCapiToken), utmifyApiToken: mask(s.tracking.utmifyApiToken) },
  };
}

export const SECRET_PATHS = [
  ['payment', 'proxypayApiKey'],
  ['tracking', 'metaCapiToken'],
  ['tracking', 'utmifyApiToken'],
];
