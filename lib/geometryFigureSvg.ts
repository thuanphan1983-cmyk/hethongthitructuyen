import type {
  GeometryFigureAngleArc,
  GeometryFigureCircle,
  GeometryFigureData,
  GeometryFigurePoint,
  GeometryFigurePolygonFill,
  GeometryFigureRightAngle,
  GeometryFigureSegment,
  GeometryFigureTextLabel,
  GeometryLabelDir,
} from './types';

/**
 * Dựng lại hình vẽ tay / hình học (hình học phẳng / không gian) thành hình chuẩn SGK KNTT:
 * - Màu sắc hài hòa (tô nhạt mặt đáy/hình tròn, đường cao & góc vuông màu nổi bật, cung góc & vectơ sắc nét);
 * - Nét liền đều tay cho cạnh nhìn thấy, nét đứt cho cạnh khuất;
 * - Nhãn đỉnh/điểm in nghiêng đậm (Times New Roman Italic) đặt phía ngoài hình, tự tìm góc + bán kính
 *   không đè nét vẽ/nhãn khác và có viền trắng halo bảo vệ để tên điểm luôn rõ ràng tuyệt đối;
 * - Ký hiệu góc vuông, cung góc, dấu đoạn bằng nhau, chấm tròn tại đỉnh.
 */

const MAX_POINTS = 40;
const MAX_SEGMENTS = 80;
const MAX_CIRCLES = 12;
const MAX_MARKS = 12;
const MAX_TEXT_LABELS = 8;
const MAX_FILLS = 8;

const CANVAS_CONTENT_W = 300;
const CANVAS_CONTENT_H = 240;
const CANVAS_PAD = 38;
const MIN_SVG_W = 140;
const MIN_SVG_H = 110;

const LABEL_FONT_SIZE = 15.5;
const LABEL_GAPS_PX = [8, 12, 16, 20];
const INK = '#0f172a';
const SOLID_INK = '#1e293b';
const DASH_INK = '#475569';
const ACCENT_RIGHT_ANGLE = '#dc2626';
const ACCENT_RIGHT_ANGLE_FILL = '#fee2e2';
const ACCENT_ANGLE = '#0284c7';
const ACCENT_VECTOR = '#2563eb';
const ACCENT_TICK = '#d97706';
const DEFAULT_BASE_FILL = '#dbeafe';
const DEFAULT_CIRCLE_FILL = '#e0f2fe';
const PASTEL_FILL_PALETTE = ['#dbeafe', '#fef3c7', '#dcfce7', '#ede9fe'] as const;

const DIR_VECTORS: Record<GeometryLabelDir, [number, number]> = {
  n: [0, -1],
  ne: [Math.SQRT1_2, -Math.SQRT1_2],
  e: [1, 0],
  se: [Math.SQRT1_2, Math.SQRT1_2],
  s: [0, 1],
  sw: [-Math.SQRT1_2, Math.SQRT1_2],
  w: [-1, 0],
  nw: [-Math.SQRT1_2, -Math.SQRT1_2],
};

const ALL_DIRS = Object.keys(DIR_VECTORS) as GeometryLabelDir[];

const SEARCH_ANGLES: Array<{ dx: number; dy: number; dir: GeometryLabelDir }> = [
  ...ALL_DIRS.map((dir) => ({
    dx: DIR_VECTORS[dir][0],
    dy: DIR_VECTORS[dir][1],
    dir,
  })),
  // Thêm 8 hướng trung gian 22.5° để luồn khéo léo qua khe hẹp giữa các tia trong hình không gian dày nét
  ...[
    Math.PI * 0.125,
    Math.PI * 0.375,
    Math.PI * 0.625,
    Math.PI * 0.875,
    -Math.PI * 0.125,
    -Math.PI * 0.375,
    -Math.PI * 0.625,
    -Math.PI * 0.875,
  ].map((rad) => {
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const dir: GeometryLabelDir =
      Math.abs(dx) < 0.38
        ? dy < 0
          ? 'n'
          : 's'
        : Math.abs(dy) < 0.38
        ? dx > 0
          ? 'e'
          : 'w'
        : dx > 0
        ? dy < 0
          ? 'ne'
          : 'se'
        : dy < 0
        ? 'nw'
        : 'sw';
    return { dx, dy, dir };
  }),
];

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function num(v: number): string {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function toFinite(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

function toBool(raw: unknown): boolean | undefined {
  if (raw === true || raw === 'true') return true;
  if (raw === false || raw === 'false') return false;
  return undefined;
}

function cleanPointName(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^A-Za-zÀ-ỹ0-9'’′_]/g, '')
    .replace(/[’′]/g, "'")
    .slice(0, 6);
}

function isDir(raw: unknown): raw is GeometryLabelDir {
  return typeof raw === 'string' && (ALL_DIRS as string[]).includes(raw);
}

function sanitizeFillColor(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_BASE_FILL;
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed) || /^[a-z]{3,20}$/i.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_BASE_FILL;
}

function cleanAnnotationLabel(raw: string): string {
  return raw
    .trim()
    .replace(/^\$+|\$+$/g, '')
    .replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\sqrt\s*([a-zA-Z0-9])/g, '√$1')
    .replace(/\^?\\circ\b|\\degree\b/g, '°')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\gamma\b/g, 'γ')
    .replace(/\\delta\b/g, 'δ')
    .replace(/\\theta\b/g, 'θ')
    .replace(/\\(?:var)?phi\b/g, 'φ')
    .replace(/\\omega\b/g, 'ω')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Làm sạch và kiểm tra dữ liệu hình vẽ AI trả về. Trả undefined nếu không đủ để dựng hình.
 */
export function normalizeGeometryFigureData(raw: unknown): GeometryFigureData | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;

  const points: GeometryFigurePoint[] = [];
  const nameSet = new Set<string>();
  if (Array.isArray(obj.points)) {
    for (const item of obj.points) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const name = cleanPointName(rec.name);
      const x = toFinite(rec.x);
      const y = toFinite(rec.y);
      if (!name || x === null || y === null || nameSet.has(name)) continue;
      nameSet.add(name);
      const dot = toBool(rec.dot);
      const hide = toBool(rec.hide_label);
      points.push({
        name,
        x,
        y,
        ...(dot !== undefined ? { dot } : {}),
        ...(isDir(rec.label_dir) ? { label_dir: rec.label_dir } : {}),
        ...(hide ? { hide_label: true } : {}),
      });
      if (points.length >= MAX_POINTS) break;
    }
  }
  const hasRawCircles = Array.isArray(obj.circles) && obj.circles.length > 0;
  if (points.length === 0 || (points.length < 2 && !hasRawCircles)) return undefined;

  const segments: GeometryFigureSegment[] = [];
  const segKeys = new Set<string>();
  if (Array.isArray(obj.segments)) {
    for (const item of obj.segments) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const from = cleanPointName(rec.from);
      const to = cleanPointName(rec.to);
      if (!from || !to || from === to || !nameSet.has(from) || !nameSet.has(to)) continue;
      const key = [from, to].sort().join('|');
      if (segKeys.has(key)) continue;
      segKeys.add(key);
      const tickRaw = toFinite(rec.tick);
      const tick = tickRaw !== null ? Math.max(0, Math.min(3, Math.round(tickRaw))) : 0;
      const dashed = toBool(rec.dashed);
      const arrow = toBool(rec.arrow);
      segments.push({
        from,
        to,
        ...(dashed ? { dashed: true } : {}),
        ...(tick > 0 ? { tick } : {}),
        ...(arrow ? { arrow: true } : {}),
      });
      if (segments.length >= MAX_SEGMENTS) break;
    }
  }

  const circles: GeometryFigureCircle[] = [];
  if (Array.isArray(obj.circles)) {
    for (const item of obj.circles) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const center = cleanPointName(rec.center);
      const rx = toFinite(rec.rx);
      const ryRaw = toFinite(rec.ry);
      if (!center || !nameSet.has(center) || rx === null || rx <= 0) continue;
      const ry = ryRaw !== null && ryRaw > 0 ? ryRaw : rx;
      const arc =
        rec.arc === 'upper' ||
        rec.arc === 'lower' ||
        rec.arc === 'left' ||
        rec.arc === 'right'
          ? rec.arc
          : 'full';
      circles.push({
        center,
        rx,
        ...(ry !== rx ? { ry } : {}),
        ...(arc !== 'full' ? { arc } : {}),
        ...(toBool(rec.dashed) ? { dashed: true } : {}),
      });
      if (circles.length >= MAX_CIRCLES) break;
    }
  }

  if (segments.length === 0 && circles.length === 0) return undefined;

  const right_angles: GeometryFigureRightAngle[] = [];
  if (Array.isArray(obj.right_angles)) {
    for (const item of obj.right_angles) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const vertex = cleanPointName(rec.vertex);
      const from = cleanPointName(rec.from);
      const to = cleanPointName(rec.to);
      if (!nameSet.has(vertex) || !nameSet.has(from) || !nameSet.has(to)) continue;
      if (vertex === from || vertex === to || from === to) continue;
      right_angles.push({ vertex, from, to });
      if (right_angles.length >= MAX_MARKS) break;
    }
  }

  const angle_arcs: GeometryFigureAngleArc[] = [];
  if (Array.isArray(obj.angle_arcs)) {
    for (const item of obj.angle_arcs) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const vertex = cleanPointName(rec.vertex);
      const from = cleanPointName(rec.from);
      const to = cleanPointName(rec.to);
      if (!nameSet.has(vertex) || !nameSet.has(from) || !nameSet.has(to)) continue;
      if (vertex === from || vertex === to || from === to) continue;
      const label =
        typeof rec.label === 'string'
          ? cleanAnnotationLabel(rec.label).slice(0, 12)
          : '';
      const arcsRaw = toFinite(rec.arcs);
      const arcs = arcsRaw !== null ? Math.max(1, Math.min(3, Math.round(arcsRaw))) : 1;
      angle_arcs.push({
        vertex,
        from,
        to,
        ...(label ? { label } : {}),
        ...(arcs > 1 ? { arcs } : {}),
      });
      if (angle_arcs.length >= MAX_MARKS) break;
    }
  }

  const text_labels: GeometryFigureTextLabel[] = [];
  if (Array.isArray(obj.text_labels)) {
    for (const item of obj.text_labels) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const text =
        typeof rec.text === 'string'
          ? cleanAnnotationLabel(rec.text).slice(0, 18)
          : '';
      const x = toFinite(rec.x);
      const y = toFinite(rec.y);
      if (!text || x === null || y === null) continue;
      text_labels.push({ text, x, y });
      if (text_labels.length >= MAX_TEXT_LABELS) break;
    }
  }

  const fills: GeometryFigurePolygonFill[] = [];
  if (Array.isArray(obj.fills)) {
    for (const item of obj.fills) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const ptsRaw = Array.isArray(rec.points) ? rec.points : [];
      const polyPts = ptsRaw
        .map((p) => cleanPointName(p))
        .filter((name) => Boolean(name) && nameSet.has(name));
      if (polyPts.length < 3) continue;
      const opacityRaw = toFinite(rec.opacity);
      const opacity =
        opacityRaw !== null ? Math.max(0.08, Math.min(0.7, opacityRaw)) : 0.3;
      fills.push({
        points: polyPts,
        fill: sanitizeFillColor(rec.fill),
        opacity,
      });
      if (fills.length >= MAX_FILLS) break;
    }
  }

  const yDown = toBool(obj.y_down);

  return {
    ...(yDown ? { y_down: true } : {}),
    points,
    segments,
    ...(circles.length > 0 ? { circles } : {}),
    ...(right_angles.length > 0 ? { right_angles } : {}),
    ...(angle_arcs.length > 0 ? { angle_arcs } : {}),
    ...(text_labels.length > 0 ? { text_labels } : {}),
    ...(fills.length > 0 ? { fills } : {}),
  };
}

interface Pt {
  x: number;
  y: number;
}

interface PxSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Rect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface GeometryLabelLayout {
  name: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  dir: GeometryLabelDir;
  /** Khoảng cách tối thiểu (px) từ khung nhãn tới nét vẽ gần nhất. */
  clearance: number;
}

export interface GeometryFigureLayout {
  width: number;
  height: number;
  scale: number;
  toPx: (rawX: number, rawY: number) => Pt;
  points: Map<string, Pt>;
  segments: Array<PxSegment & { dashed: boolean; arrow: boolean; tick: number }>;
  obstacles: PxSegment[];
  labels: GeometryLabelLayout[];
}

function distPointSeg(p: Pt, s: PxSegment): number {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return Math.hypot(p.x - s.x1, p.y - s.y1);
  let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (s.x1 + t * dx), p.y - (s.y1 + t * dy));
}

function segSegIntersect(a: PxSegment, b: PxSegment): boolean {
  const d = (a.x2 - a.x1) * (b.y2 - b.y1) - (a.y2 - a.y1) * (b.x2 - b.x1);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((b.x1 - a.x1) * (b.y2 - b.y1) - (b.y1 - a.y1) * (b.x2 - b.x1)) / d;
  const u = ((b.x1 - a.x1) * (a.y2 - a.y1) - (b.y1 - a.y1) * (a.x2 - a.x1)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function pointInRect(p: Pt, r: Rect): boolean {
  return p.x >= r.x1 && p.x <= r.x2 && p.y >= r.y1 && p.y <= r.y2;
}

/** Khoảng cách từ đoạn thẳng tới hình chữ nhật (0 nếu cắt hoặc nằm trong). */
function distSegRect(s: PxSegment, r: Rect): number {
  if (pointInRect({ x: s.x1, y: s.y1 }, r) || pointInRect({ x: s.x2, y: s.y2 }, r)) return 0;
  const edges: PxSegment[] = [
    { x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y1 },
    { x1: r.x2, y1: r.y1, x2: r.x2, y2: r.y2 },
    { x1: r.x2, y1: r.y2, x2: r.x1, y2: r.y2 },
    { x1: r.x1, y1: r.y2, x2: r.x1, y2: r.y1 },
  ];
  if (edges.some((e) => segSegIntersect(s, e))) return 0;
  let best = Infinity;
  for (const e of edges) {
    best = Math.min(best, distPointSeg({ x: s.x1, y: s.y1 }, e), distPointSeg({ x: s.x2, y: s.y2 }, e));
    best = Math.min(best, distPointSeg({ x: e.x1, y: e.y1 }, s));
  }
  return best;
}

function rectsOverlap(a: Rect, b: Rect, margin = 2): boolean {
  return !(
    a.x2 + margin < b.x1 ||
    b.x2 + margin < a.x1 ||
    a.y2 + margin < b.y1 ||
    b.y2 + margin < a.y1
  );
}

function estimateLabelBox(name: string): { w: number; h: number } {
  const visible = name.replace(/_/g, '');
  const w = Math.max(12, visible.length * 9 + 3);
  return { w, h: 16 };
}

function ellipsePolyline(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  arc: NonNullable<GeometryFigureCircle['arc']>
): PxSegment[] {
  const ranges: Record<string, [number, number]> = {
    full: [0, Math.PI * 2],
    upper: [Math.PI, Math.PI * 2],
    lower: [0, Math.PI],
    left: [Math.PI / 2, (3 * Math.PI) / 2],
    right: [-Math.PI / 2, Math.PI / 2],
  };
  const [a0, a1] = ranges[arc] || ranges.full;
  const steps = 28;
  const out: PxSegment[] = [];
  let prev: Pt | null = null;
  for (let i = 0; i <= steps; i += 1) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const p = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
    if (prev) out.push({ x1: prev.x, y1: prev.y, x2: p.x, y2: p.y });
    prev = p;
  }
  return out;
}

function renderPointLabelMarkup(name: string, cx: number, cy: number): string {
  const baseY = cy + LABEL_FONT_SIZE * 0.34;
  const sub = name.match(/^([A-Za-zÀ-ỹ]+['’′]*)_?(\d{1,2})$/);
  const toMarkup = (s: string) => escapeXml(s.replace(/'/g, '′'));
  const haloAttrs = 'paint-order="stroke fill" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"';
  if (sub) {
    return `<text x="${num(cx)}" y="${num(baseY)}" ${haloAttrs}>${toMarkup(sub[1])}<tspan font-size="11" dy="3">${escapeXml(
      sub[2]
    )}</tspan></text>`;
  }
  return `<text x="${num(cx)}" y="${num(baseY)}" ${haloAttrs}>${toMarkup(name)}</text>`;
}

function areBoundaryVerticesConnected(
  a: { name: string; p: Pt },
  b: { name: string; p: Pt },
  pool: Array<{ name: string; p: Pt }>,
  segPairSet: Set<string>
): boolean {
  if (segPairSet.has([a.name, b.name].sort().join('|'))) return true;
  const dx = b.p.x - a.p.x;
  const dy = b.p.y - a.p.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return false;
  const len = Math.sqrt(lenSq);

  const mids = pool
    .filter((m) => m.name !== a.name && m.name !== b.name)
    .map((m) => {
      const mx = m.p.x - a.p.x;
      const my = m.p.y - a.p.y;
      const t = (mx * dx + my * dy) / lenSq;
      const perpDist = Math.abs(mx * dy - my * dx) / len;
      return { item: m, t, perpDist };
    })
    .filter((entry) => entry.t > 0.02 && entry.t < 0.98 && entry.perpDist <= 2.5)
    .sort((u, v) => u.t - v.t);

  if (mids.length === 0) return false;
  const chain = [a, ...mids.map((m) => m.item), b];
  for (let i = 0; i < chain.length - 1; i += 1) {
    if (!segPairSet.has([chain[i].name, chain[i + 1].name].sort().join('|'))) {
      return false;
    }
  }
  return true;
}

/**
 * Tìm đa giác mặt đáy của hình chóp / lăng trụ / đa giác phẳng để tô màu xanh dịu chuẩn SGK KNTT.
 */
function inferBasePolygonPoints(
  data: GeometryFigureData,
  pxMap: Map<string, Pt>
): Pt[] | null {
  if ((data.fills && data.fills.length > 0) || data.points.length < 3) return null;
  const hasDashed = data.segments.some((s) => s.dashed);

  let minY = Infinity;
  let maxY = -Infinity;
  pxMap.forEach((p) => {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  });
  const spanY = maxY - minY;
  if (spanY < 20) return null;

  const segPairSet = new Set(data.segments.map((s) => [s.from, s.to].sort().join('|')));
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  // Với hình học phẳng (không có nét đứt và không phải bài tròn đơn thuần), tô nhạt toàn đa giác chính
  const fracs = hasDashed
    ? [0.58, 0.48, 0.38]
    : (data.circles?.length || 0) === 0
    ? [0]
    : [];

  for (const frac of fracs) {
    const thresholdY = frac === 0 ? -Infinity : minY + spanY * frac;
    const bottomNames = data.points
      .map((pt) => ({ name: pt.name, p: pxMap.get(pt.name)! }))
      .filter((item) => item.p.y >= thresholdY);

    if (bottomNames.length < 3) continue;

    const sorted = [...bottomNames].sort((a, b) =>
      a.p.x !== b.p.x ? a.p.x - b.p.x : a.p.y - b.p.y
    );
    const lower: typeof sorted = [];
    for (const item of sorted) {
      while (lower.length >= 2 && cross(lower[lower.length - 2].p, lower[lower.length - 1].p, item.p) <= 0) {
        lower.pop();
      }
      lower.push(item);
    }
    const upper: typeof sorted = [];
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      const item = sorted[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2].p, upper[upper.length - 1].p, item.p) <= 0) {
        upper.pop();
      }
      upper.push(item);
    }
    const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
    if (hull.length < 3 || hull.length > 6) continue;

    let matchedEdges = 0;
    for (let i = 0; i < hull.length; i += 1) {
      if (areBoundaryVerticesConnected(hull[i], hull[(i + 1) % hull.length], bottomNames, segPairSet)) {
        matchedEdges += 1;
      }
    }
    if (matchedEdges === hull.length) {
      return hull.map((item) => item.p);
    }
  }
  return null;
}

/**
 * Bố cục hình vẽ (tọa độ px) — tách riêng để kiểm thử khoảng cách nhãn / nét vẽ.
 */
export function layoutGeometryFigure(data: GeometryFigureData): GeometryFigureLayout | null {
  const rawPts = new Map<string, Pt>();
  for (const p of data.points) rawPts.set(p.name, { x: p.x, y: p.y * (data.y_down ? -1 : 1) });

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const grow = (x: number, y: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  rawPts.forEach((p) => grow(p.x, p.y));
  for (const c of data.circles || []) {
    const ctr = rawPts.get(c.center);
    if (!ctr) continue;
    const ry = c.ry ?? c.rx;
    grow(ctr.x - c.rx, ctr.y - ry);
    grow(ctr.x + c.rx, ctr.y + ry);
  }
  for (const t of data.text_labels || []) grow(t.x, t.y * (data.y_down ? -1 : 1));

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (!Number.isFinite(spanX) || !Number.isFinite(spanY) || (spanX < 1e-9 && spanY < 1e-9)) {
    return null;
  }

  const scaleX = spanX > 1e-9 ? CANVAS_CONTENT_W / spanX : Infinity;
  const scaleY = spanY > 1e-9 ? CANVAS_CONTENT_H / spanY : Infinity;
  const scale = Math.min(scaleX, scaleY);

  const contentW = (spanX > 1e-9 ? spanX : 0) * scale;
  const contentH = (spanY > 1e-9 ? spanY : 0) * scale;
  const width = Math.max(MIN_SVG_W, contentW + CANVAS_PAD * 2);
  const height = Math.max(MIN_SVG_H, contentH + CANVAS_PAD * 2);
  const offX = (width - contentW) / 2;
  const offY = (height - contentH) / 2;

  const toPx = (p: Pt): Pt => ({
    x: offX + (p.x - minX) * scale,
    y: offY + (maxY - p.y) * scale,
  });

  const px = new Map<string, Pt>();
  rawPts.forEach((p, name) => px.set(name, toPx(p)));

  const segments = data.segments.map((s) => {
    const a = px.get(s.from)!;
    const b = px.get(s.to)!;
    return {
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      dashed: Boolean(s.dashed),
      arrow: Boolean(s.arrow),
      tick: s.tick || 0,
    };
  });

  const obstacles: PxSegment[] = segments.map((s) => ({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }));
  for (const c of data.circles || []) {
    const ctr = px.get(c.center);
    if (!ctr) continue;
    obstacles.push(
      ...ellipsePolyline(ctr.x, ctr.y, c.rx * scale, (c.ry ?? c.rx) * scale, c.arc || 'full')
    );
  }

  let cxSum = 0;
  let cySum = 0;
  px.forEach((p) => {
    cxSum += p.x;
    cySum += p.y;
  });
  const centroid = { x: cxSum / px.size, y: cySum / px.size };

  const placed: Rect[] = [];
  const labels: GeometryLabelLayout[] = [];

  for (const t of data.text_labels || []) {
    const p = toPx({ x: t.x, y: t.y * (data.y_down ? -1 : 1) });
    const { w, h } = estimateLabelBox(t.text);
    placed.push({ x1: p.x - w / 2, y1: p.y - h / 2, x2: p.x + w / 2, y2: p.y + h / 2 });
  }

  // Giữ chỗ cho nhãn góc (alpha, 60°...) trước khi đặt tên điểm
  for (const aa of data.angle_arcs || []) {
    if (!aa.label) continue;
    const v = px.get(aa.vertex);
    const a = px.get(aa.from);
    const b = px.get(aa.to);
    if (!v || !a || !b) continue;
    const u = unit(v, a);
    const wVec = unit(v, b);
    let bx = u.x + wVec.x;
    let by = u.y + wVec.y;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-6) {
      bx = -u.y;
      by = u.x;
    } else {
      bx /= bl;
      by /= bl;
    }
    const arcs = aa.arcs || 1;
    const lr = 17 + (arcs - 1) * 4 + 12;
    const ax = v.x + bx * lr;
    const ay = v.y + by * lr;
    const box = estimateLabelBox(aa.label);
    placed.push({ x1: ax - box.w / 2, y1: ay - box.h / 2, x2: ax + box.w / 2, y2: ay + box.h / 2 });
  }

  const orderedPoints = [...data.points].sort((a, b) => {
    const pa = px.get(a.name)!;
    const pb = px.get(b.name)!;
    return (
      Math.hypot(pb.x - centroid.x, pb.y - centroid.y) -
      Math.hypot(pa.x - centroid.x, pa.y - centroid.y)
    );
  });

  for (const pt of orderedPoints) {
    if (pt.hide_label) continue;
    const p = px.get(pt.name)!;
    const { w, h } = estimateLabelBox(pt.name);

    let outwardX = p.x - centroid.x;
    let outwardY = p.y - centroid.y;
    const outLen = Math.hypot(outwardX, outwardY);
    if (outLen > 1e-6) {
      outwardX /= outLen;
      outwardY /= outLen;
    } else {
      outwardX = 0;
      outwardY = -1;
    }

    let bestScore = -Infinity;
    let best: GeometryLabelLayout | null = null;

    for (const gap of LABEL_GAPS_PX) {
      for (const cand of SEARCH_ANGLES) {
        const { dx, dy, dir } = cand;
        const half = Math.abs(dx) * (w / 2) + Math.abs(dy) * (h / 2);
        const cx = p.x + dx * (gap + half);
        const cy = p.y + dy * (gap + half);
        const rect: Rect = { x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 };

        let clearance = Infinity;
        for (const ob of obstacles) {
          const d = distSegRect(ob, rect);
          if (d < clearance) clearance = d;
          if (clearance === 0) break;
        }
        const cappedClear = Math.min(clearance, 14);

        let penalty = 0;
        if (rect.x1 < 5 || rect.y1 < 5 || rect.x2 > width - 5 || rect.y2 > height - 5) penalty += 70;
        if (placed.some((r) => rectsOverlap(r, rect, 3))) penalty += 90;
        px.forEach((other, name) => {
          if (name === pt.name) return;
          if (pointInRect(other, { x1: rect.x1 - 3, y1: rect.y1 - 3, x2: rect.x2 + 3, y2: rect.y2 + 3 })) {
            penalty += 45;
          }
        });

        const outwardBonus = (dx * outwardX + dy * outwardY) * 3.2;
        const explicitBonus = pt.label_dir === dir && clearance >= 1.8 ? 2.4 : 0;
        const distancePenalty = (gap - LABEL_GAPS_PX[0]) * 0.45;
        const score = cappedClear * 1.6 + outwardBonus + explicitBonus - penalty - distancePenalty;

        if (score > bestScore) {
          bestScore = score;
          best = { name: pt.name, cx, cy, w, h, dir, clearance };
        }
      }
    }

    if (best) {
      labels.push(best);
      placed.push({
        x1: best.cx - best.w / 2,
        y1: best.cy - best.h / 2,
        x2: best.cx + best.w / 2,
        y2: best.cy + best.h / 2,
      });
    }
  }

  const mapPoint = (rawX: number, rawY: number): Pt => toPx({ x: rawX, y: rawY * (data.y_down ? -1 : 1) });

  return { width, height, scale, toPx: mapPoint, points: px, segments, obstacles, labels };
}

function unit(a: Pt, b: Pt): Pt {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}

/**
 * Render hình vẽ chuẩn SGK KNTT thành chuỗi SVG có màu sắc phân lớp hài hòa và tên điểm sắc nét.
 */
export function renderGeometryFigureSvg(data: GeometryFigureData): string {
  const layout = layoutGeometryFigure(data);
  if (!layout) return '';
  const { width, height, points: px, segments, labels } = layout;

  const fillShapes: string[] = [];
  (data.fills || []).forEach((f, fillIdx) => {
    const polyPts = f.points
      .map((name) => px.get(name))
      .filter((p): p is Pt => Boolean(p));
    if (polyPts.length < 3) return;
    const ptsAttr = polyPts.map((p) => `${num(p.x)},${num(p.y)}`).join(' ');
    const chosenFill =
      f.fill || PASTEL_FILL_PALETTE[fillIdx % PASTEL_FILL_PALETTE.length] || DEFAULT_BASE_FILL;
    fillShapes.push(
      `<polygon points="${ptsAttr}" fill="${escapeXml(chosenFill)}" fill-opacity="${
        f.opacity ?? 0.3
      }" stroke="none"/>`
    );
  });

  if (fillShapes.length === 0) {
    const inferredBase = inferBasePolygonPoints(data, px);
    if (inferredBase) {
      const ptsAttr = inferredBase.map((p) => `${num(p.x)},${num(p.y)}`).join(' ');
      fillShapes.push(
        `<polygon points="${ptsAttr}" fill="${DEFAULT_BASE_FILL}" fill-opacity="0.28" stroke="none"/>`
      );
    }
  }

  const solidLines: string[] = [];
  const vectorLines: string[] = [];
  const dashedLines: string[] = [];
  const tickMarks: string[] = [];
  const rightAnglePolys: string[] = [];
  const rightAngleStrokes: string[] = [];
  const angleArcStrokes: string[] = [];
  const angleLabels: string[] = [];
  const vertexDots: string[] = [];
  const accentDots: string[] = [];
  const hasArrow = segments.some((s) => s.arrow);

  for (const s of segments) {
    if (s.arrow) {
      vectorLines.push(
        `<line x1="${num(s.x1)}" y1="${num(s.y1)}" x2="${num(s.x2)}" y2="${num(s.y2)}" marker-end="url(#geo-arrow)"/>`
      );
    } else {
      const markup = `<line x1="${num(s.x1)}" y1="${num(s.y1)}" x2="${num(s.x2)}" y2="${num(s.y2)}"/>`;
      (s.dashed ? dashedLines : solidLines).push(markup);
    }

    if (s.tick > 0) {
      const mx = (s.x1 + s.x2) / 2;
      const my = (s.y1 + s.y2) / 2;
      const u = unit({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
      const nx = -u.y;
      const ny = u.x;
      for (let k = 0; k < s.tick; k += 1) {
        const off = (k - (s.tick - 1) / 2) * 3.6;
        const cx = mx + u.x * off;
        const cy = my + u.y * off;
        tickMarks.push(
          `<line x1="${num(cx - nx * 3.8)}" y1="${num(cy - ny * 3.8)}" x2="${num(cx + nx * 3.8)}" y2="${num(
            cy + ny * 3.8
          )}"/>`
        );
      }
    }
  }

  const pxPerUnit = layout.scale;

  const circleWashMarkup: string[] = [];
  const ellipseMarkup: string[] = [];
  const ellipseDashedMarkup: string[] = [];
  const pairedArcKeys = new Set<string>();
  for (const c of data.circles || []) {
    const ctr = px.get(c.center);
    if (!ctr) continue;
    const rx = c.rx * pxPerUnit;
    const ry = (c.ry ?? c.rx) * pxPerUnit;
    const arc = c.arc || 'full';
    const pairKey = `${c.center}|${num(rx)}|${num(ry)}`;

    if (arc === 'full') {
      circleWashMarkup.push(
        `<ellipse cx="${num(ctr.x)}" cy="${num(ctr.y)}" rx="${num(rx)}" ry="${num(ry)}" fill="${DEFAULT_CIRCLE_FILL}" fill-opacity="0.28" stroke="none"/>`
      );
      const markup = `<ellipse cx="${num(ctr.x)}" cy="${num(ctr.y)}" rx="${num(rx)}" ry="${num(ry)}"/>`;
      (c.dashed ? ellipseDashedMarkup : ellipseMarkup).push(markup);
    } else {
      if (!pairedArcKeys.has(pairKey) && (arc === 'upper' || arc === 'lower')) {
        const hasUpperAndLower = (data.circles || []).some(
          (other) =>
            other !== c &&
            other.center === c.center &&
            Math.abs(other.rx - c.rx) < 1e-3 &&
            Math.abs((other.ry ?? other.rx) - (c.ry ?? c.rx)) < 1e-3 &&
            (other.arc === 'upper' || other.arc === 'lower')
        );
        if (hasUpperAndLower) {
          pairedArcKeys.add(pairKey);
          circleWashMarkup.push(
            `<ellipse cx="${num(ctr.x)}" cy="${num(ctr.y)}" rx="${num(rx)}" ry="${num(ry)}" fill="${DEFAULT_CIRCLE_FILL}" fill-opacity="0.30" stroke="none"/>`
          );
        }
      }
      let markup: string;
      if (arc === 'upper') {
        markup = `<path d="M${num(ctr.x - rx)} ${num(ctr.y)}A${num(rx)} ${num(ry)} 0 0 1 ${num(ctr.x + rx)} ${num(ctr.y)}"/>`;
      } else if (arc === 'lower') {
        markup = `<path d="M${num(ctr.x - rx)} ${num(ctr.y)}A${num(rx)} ${num(ry)} 0 0 0 ${num(ctr.x + rx)} ${num(ctr.y)}"/>`;
      } else if (arc === 'left') {
        markup = `<path d="M${num(ctr.x)} ${num(ctr.y - ry)}A${num(rx)} ${num(ry)} 0 0 0 ${num(ctr.x)} ${num(ctr.y + ry)}"/>`;
      } else {
        markup = `<path d="M${num(ctr.x)} ${num(ctr.y - ry)}A${num(rx)} ${num(ry)} 0 0 1 ${num(ctr.x)} ${num(ctr.y + ry)}"/>`;
      }
      (c.dashed ? ellipseDashedMarkup : ellipseMarkup).push(markup);
    }
  }

  const rightAngleVertices = new Set<string>();
  for (const ra of data.right_angles || []) {
    const v = px.get(ra.vertex);
    const a = px.get(ra.from);
    const b = px.get(ra.to);
    if (!v || !a || !b) continue;
    rightAngleVertices.add(ra.vertex);
    const u = unit(v, a);
    const w = unit(v, b);
    const s = 8.5;
    const p1x = num(v.x + u.x * s);
    const p1y = num(v.y + u.y * s);
    const p2x = num(v.x + (u.x + w.x) * s);
    const p2y = num(v.y + (u.y + w.y) * s);
    const p3x = num(v.x + w.x * s);
    const p3y = num(v.y + w.y * s);
    rightAnglePolys.push(`<polygon points="${num(v.x)},${num(v.y)} ${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y}"/>`);
    rightAngleStrokes.push(`<path d="M${p1x} ${p1y}L${p2x} ${p2y}L${p3x} ${p3y}"/>`);
  }

  for (const aa of data.angle_arcs || []) {
    const v = px.get(aa.vertex);
    const a = px.get(aa.from);
    const b = px.get(aa.to);
    if (!v || !a || !b) continue;
    const u = unit(v, a);
    const w = unit(v, b);
    const cross = u.x * w.y - u.y * w.x;
    const sweep = cross > 0 ? 1 : 0;
    const arcs = aa.arcs || 1;
    for (let k = 0; k < arcs; k += 1) {
      const r = 17 + k * 4;
      angleArcStrokes.push(
        `<path d="M${num(v.x + u.x * r)} ${num(v.y + u.y * r)}A${r} ${r} 0 0 ${sweep} ${num(v.x + w.x * r)} ${num(
          v.y + w.y * r
        )}"/>`
      );
    }
    if (aa.label) {
      let bx = u.x + w.x;
      let by = u.y + w.y;
      const bl = Math.hypot(bx, by);
      if (bl < 1e-6) {
        bx = -u.y;
        by = u.x;
      } else {
        bx /= bl;
        by /= bl;
      }
      const lr = 17 + (arcs - 1) * 4 + 12;
      angleLabels.push(
        `<text x="${num(v.x + bx * lr)}" y="${num(v.y + by * lr + 5)}" fill="${ACCENT_ANGLE}" paint-order="stroke fill" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round">${escapeXml(
          aa.label
        )}</text>`
      );
    }
  }

  const circleCenters = new Set((data.circles || []).map((c) => c.center));
  for (const pt of data.points) {
    const p = px.get(pt.name)!;
    if (pt.dot === false) continue;
    const isHighlight = rightAngleVertices.has(pt.name) || circleCenters.has(pt.name);
    if (isHighlight) {
      accentDots.push(`<circle cx="${num(p.x)}" cy="${num(p.y)}" r="2.7"/>`);
    } else {
      vertexDots.push(`<circle cx="${num(p.x)}" cy="${num(p.y)}" r="2.3"/>`);
    }
  }

  const labelMarkup = labels.map((l) => renderPointLabelMarkup(l.name, l.cx, l.cy));
  for (const t of data.text_labels || []) {
    const tp = layout.toPx(t.x, t.y);
    labelMarkup.push(
      `<text x="${num(tp.x)}" y="${num(tp.y + LABEL_FONT_SIZE * 0.34)}" paint-order="stroke fill" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round">${escapeXml(
        t.text
      )}</text>`
    );
  }

  const parts: string[] = [];
  parts.push(
    `<svg id="geo-sgk" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(width)} ${num(height)}" width="${num(
      width
    )}" height="${num(height)}">`
  );
  if (hasArrow) {
    parts.push(
      `<defs><marker id="geo-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1L10 5L0 9z" fill="${ACCENT_VECTOR}"/></marker></defs>`
    );
  }
  parts.push(`<rect x="0" y="0" width="${num(width)}" height="${num(height)}" fill="#ffffff"/>`);
  if (circleWashMarkup.length > 0 || fillShapes.length > 0) {
    parts.push(`<g>${circleWashMarkup.join('')}${fillShapes.join('')}</g>`);
  }
  if (rightAnglePolys.length > 0) {
    parts.push(
      `<g fill="${ACCENT_RIGHT_ANGLE_FILL}" fill-opacity="0.55" stroke="none">${rightAnglePolys.join('')}</g>`
    );
  }
  if (dashedLines.length > 0 || ellipseDashedMarkup.length > 0) {
    parts.push(
      `<g fill="none" stroke="${DASH_INK}" stroke-width="1.25" stroke-dasharray="5 4">${ellipseDashedMarkup.join(
        ''
      )}${dashedLines.join('')}</g>`
    );
  }
  if (solidLines.length > 0 || ellipseMarkup.length > 0) {
    parts.push(
      `<g fill="none" stroke="${SOLID_INK}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${ellipseMarkup.join(
        ''
      )}${solidLines.join('')}</g>`
    );
  }
  if (vectorLines.length > 0) {
    parts.push(
      `<g fill="none" stroke="${ACCENT_VECTOR}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${vectorLines.join(
        ''
      )}</g>`
    );
  }
  if (rightAngleStrokes.length > 0) {
    parts.push(
      `<g fill="none" stroke="${ACCENT_RIGHT_ANGLE}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">${rightAngleStrokes.join(
        ''
      )}</g>`
    );
  }
  if (angleArcStrokes.length > 0) {
    parts.push(
      `<g fill="none" stroke="${ACCENT_ANGLE}" stroke-width="1.25" stroke-linecap="round">${angleArcStrokes.join(
        ''
      )}</g>`
    );
  }
  if (tickMarks.length > 0) {
    parts.push(
      `<g fill="none" stroke="${ACCENT_TICK}" stroke-width="1.25" stroke-linecap="round">${tickMarks.join(
        ''
      )}</g>`
    );
  }
  if (vertexDots.length > 0) {
    parts.push(
      `<g fill="${INK}" stroke="#ffffff" stroke-width="0.9">${vertexDots.join('')}</g>`
    );
  }
  if (accentDots.length > 0) {
    parts.push(
      `<g fill="${ACCENT_RIGHT_ANGLE}" stroke="#ffffff" stroke-width="1">${accentDots.join('')}</g>`
    );
  }
  if (labelMarkup.length > 0 || angleLabels.length > 0) {
    parts.push(
      `<g font-family="Times New Roman, Times, serif" font-style="italic" font-weight="700" font-size="${LABEL_FONT_SIZE}" fill="${INK}" text-anchor="middle">${labelMarkup.join(
        ''
      )}${angleLabels.join('')}</g>`
    );
  }
  parts.push('</svg>');
  return parts.join('');
}

/**
 * Tiện ích: chuẩn hóa dữ liệu thô rồi dựng SVG chuẩn SGK; trả '' nếu dữ liệu không hợp lệ.
 */
export function buildGeometryFigureSvgFromRaw(raw: unknown): string {
  const data = normalizeGeometryFigureData(raw);
  return data ? renderGeometryFigureSvg(data) : '';
}
