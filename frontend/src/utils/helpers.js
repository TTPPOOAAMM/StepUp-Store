export const ORDER_STATUS_META = {
  new: { label: 'Новый', badge: 'bg-sky-100 text-sky-800', step: 0 },
  confirmed: { label: 'Подтвержден', badge: 'bg-indigo-100 text-indigo-800', step: 1 },
  shipped: { label: 'В доставке', badge: 'bg-amber-100 text-amber-800', step: 2 },
  delivered: { label: 'Выполнен', badge: 'bg-emerald-100 text-emerald-800', step: 3 },
  cancelled: { label: 'Отменен', badge: 'bg-rose-100 text-rose-800', step: -1 },
  returned: { label: 'Возврат', badge: 'bg-purple-100 text-purple-800', step: -1 },
};

export const ORDER_STEPS = [
  { code: 'new', label: 'Оформлен' },
  { code: 'confirmed', label: 'Подтвержден' },
  { code: 'shipped', label: 'В доставке' },
  { code: 'delivered', label: 'Выполнен' },
];

export const FALLBACK_SHOE_IMG =
  'https://placehold.co/600x400/1e293b/ffffff?text=StepUp+Shoes';

export function formatDeliveryDaysLabel(daysMin, daysMax) {
  const min = Number(daysMin ?? 1);
  const max = Number(daysMax ?? 3);
  if (min === max) {
    return `${min} ${min === 1 ? 'день' : min < 5 ? 'дня' : 'дней'}`;
  }
  return `${min}–${max} ${max < 5 ? 'дня' : 'дней'}`;
}

export function formatDeliveryWindow(baseDate, daysMin, daysMax) {
  const startBase = baseDate ? new Date(baseDate) : new Date();
  if (Number.isNaN(startBase.getTime())) return '';
  const min = Number(daysMin ?? 1);
  const max = Number(daysMax ?? 3);
  const from = new Date(startBase.getTime() + min * 86400000);
  const to = new Date(startBase.getTime() + max * 86400000);
  const fmt = (d) => d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
  return min === max ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
}

export function exportChartToPng(containerEl, filename = 'chart.png') {
  if (!containerEl) return;
  const svg = containerEl.querySelector('.recharts-wrapper > svg.recharts-surface');
  if (!svg) return;

  const { width, height } = svg.getBoundingClientRect();
  if (!width || !height) return;

  const cloned = svg.cloneNode(true);
  cloned.setAttribute('width', String(width));
  cloned.setAttribute('height', String(height));
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.style.fontFamily = 'system-ui, -apple-system, sans-serif';

  const svgStr = new XMLSerializer().serializeToString(cloned);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const pad = 16;
    const canvas = document.createElement('canvas');
    canvas.width = (width + pad * 2) * scale;
    canvas.height = (height + pad * 2) * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, pad, pad, width, height);
    URL.revokeObjectURL(url);

    const a = document.createElement('a');
    a.download = filename;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };
  img.src = url;
}