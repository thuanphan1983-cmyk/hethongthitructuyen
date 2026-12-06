import { normalizeExamSubject, type ExamSubject } from './subjects';

export interface MysteryPictureOption {
  label: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export interface MysteryPictureTemplate {
  id: string;
  title: string;
  subject_hints: ExamSubject[];
  image_url: string;
  question_prompt: string;
  options: MysteryPictureOption[];
  correct_answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
}

function encodeSvgDataUri(svgMarkup: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup.replace(/\s{2,}/g, ' ').trim())}`;
}

export const MYSTERY_PICTURE_TEMPLATES: readonly MysteryPictureTemplate[] = [
  {
    id: 'khue_van_cac',
    title: 'Khuê Văn Các (Văn Miếu - Quốc Tử Giám)',
    subject_hints: ['Ngữ văn', 'Lịch sử', 'GDKT & PL', 'Toán học'],
    image_url: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600">
        <defs>
          <linearGradient id="sky1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0ea5e9"/>
            <stop offset="55%" stop-color="#bae6fd"/>
            <stop offset="100%" stop-color="#fef3c7"/>
          </linearGradient>
          <linearGradient id="water1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0284c7"/>
            <stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
        </defs>
        <rect width="960" height="600" fill="url(#sky1)"/>
        <circle cx="770" cy="110" r="52" fill="#fde047" opacity="0.92"/>
        <ellipse cx="220" cy="115" rx="95" ry="26" fill="#ffffff" opacity="0.75"/>
        <ellipse cx="640" cy="95" rx="110" ry="24" fill="#ffffff" opacity="0.68"/>
        <path d="M0 400 Q160 325 320 385 Q510 340 700 390 Q840 335 960 385 L960 440 L0 440 Z" fill="#15803d"/>
        <rect x="0" y="425" width="960" height="175" fill="url(#water1)"/>
        <rect x="275" y="405" width="410" height="32" rx="4" fill="#d97706"/>
        <rect x="255" y="432" width="450" height="18" rx="3" fill="#92400e"/>
        <rect x="330" y="295" width="300" height="110" fill="#b91c1c"/>
        <rect x="355" y="310" width="52" height="95" fill="#7f1d1d"/>
        <rect x="454" y="310" width="52" height="95" fill="#7f1d1d"/>
        <rect x="553" y="310" width="52" height="95" fill="#7f1d1d"/>
        <polygon points="295,295 480,255 665,295" fill="#7c2d12"/>
        <polygon points="315,295 480,262 645,295" fill="#dc2626"/>
        <rect x="380" y="182" width="200" height="82" fill="#991b1b" stroke="#fbbf24" stroke-width="4"/>
        <circle cx="480" cy="223" r="28" fill="#fef08a" stroke="#b45309" stroke-width="5"/>
        <line x1="480" y1="186" x2="480" y2="260" stroke="#b45309" stroke-width="3"/>
        <line x1="443" y1="223" x2="517" y2="223" stroke="#b45309" stroke-width="3"/>
        <line x1="454" y1="197" x2="506" y2="249" stroke="#b45309" stroke-width="3"/>
        <line x1="506" y1="197" x2="454" y2="249" stroke="#b45309" stroke-width="3"/>
        <circle cx="480" cy="223" r="14" fill="#ef4444" stroke="#fef08a" stroke-width="3"/>
        <polygon points="340,185 480,108 620,185" fill="#7c2d12"/>
        <polygon points="358,182 480,120 602,182" fill="#b91c1c"/>
        <rect x="474" y="92" width="12" height="20" fill="#fbbf24"/>
        <circle cx="480" cy="88" r="8" fill="#fde047"/>
        <rect x="335" y="458" width="290" height="90" fill="#7f1d1d" opacity="0.32"/>
        <circle cx="480" cy="500" r="24" fill="#fde047" opacity="0.28"/>
      </svg>
    `),
    question_prompt:
      'Công trình kiến trúc truyền thống xuất hiện trong bức ảnh bí mật là biểu tượng nổi tiếng nào của Việt Nam?',
    options: [
      { label: 'A', text: 'Khuê Văn Các (Văn Miếu - Quốc Tử Giám, Hà Nội)' },
      { label: 'B', text: 'Chùa Một Cột (Hà Nội)' },
      { label: 'C', text: 'Ngọ Môn (Kinh thành Huế)' },
      { label: 'D', text: 'Tháp Chăm Po Nagar (Khánh Hòa)' },
    ],
    correct_answer: 'A',
    explanation:
      'Khuê Văn Các được xây dựng năm 1805 trong Văn Miếu - Quốc Tử Giám, là biểu tượng văn hiến và truyền thống hiếu học ngàn đời của Thủ đô Hà Nội.',
  },
  {
    id: 'kim_tu_thap',
    title: 'Kim tự tháp Giza (Ai Cập)',
    subject_hints: ['Toán học', 'Lịch sử', 'Địa lý'],
    image_url: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600">
        <defs>
          <linearGradient id="sunset2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1e1b4b"/>
            <stop offset="45%" stop-color="#ea580c"/>
            <stop offset="100%" stop-color="#fde047"/>
          </linearGradient>
          <linearGradient id="sand2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f59e0b"/>
            <stop offset="100%" stop-color="#b45309"/>
          </linearGradient>
        </defs>
        <rect width="960" height="600" fill="url(#sunset2)"/>
        <circle cx="490" cy="240" r="110" fill="#fef08a" opacity="0.9"/>
        <polygon points="90,415 270,190 420,415" fill="#d97706"/>
        <polygon points="270,190 420,415 350,415" fill="#92400e"/>
        <polygon points="310,435 550,115 790,435" fill="#f59e0b"/>
        <polygon points="550,115 790,435 675,435" fill="#78350f"/>
        <polygon points="670,445 815,245 940,445" fill="#eab308"/>
        <polygon points="815,245 940,445 875,445" fill="#854d0e"/>
        <path d="M0 415 Q260 390 480 425 Q720 460 960 415 L960 600 L0 600 Z" fill="url(#sand2)"/>
        <path d="M0 485 Q310 450 610 505 Q810 535 960 495 L960 600 L0 600 Z" fill="#92400e" opacity="0.55"/>
      </svg>
    `),
    question_prompt:
      'Kỳ quan cổ đại hình khối chóp tứ giác đều nào vừa được lật mở trong bức ảnh?',
    options: [
      { label: 'A', text: 'Đấu trường La Mã Colosseum' },
      { label: 'B', text: 'Quần thể Kim tự tháp Giza (Ai Cập)' },
      { label: 'C', text: 'Đền Parthenon (Hy Lạp)' },
      { label: 'D', text: 'Thành cổ Machu Picchu (Peru)' },
    ],
    correct_answer: 'B',
    explanation:
      'Quần thể Kim tự tháp Giza mang dáng hình chóp tứ giác đều kỳ vĩ — minh chứng kinh điển cho ứng dụng hình học không gian cổ đại.',
  },
  {
    id: 'cau_parabol',
    title: 'Cầu vòm Parabol lúc hoàng hôn',
    subject_hints: ['Toán học', 'Vật lý', 'Công nghệ'],
    image_url: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600">
        <defs>
          <linearGradient id="sky3" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0f172a"/>
            <stop offset="50%" stop-color="#4338ca"/>
            <stop offset="100%" stop-color="#f97316"/>
          </linearGradient>
        </defs>
        <rect width="960" height="600" fill="url(#sky3)"/>
        <circle cx="480" cy="360" r="88" fill="#fde047" opacity="0.9"/>
        <rect x="0" y="410" width="960" height="190" fill="#0369a1"/>
        <path d="M90 410 Q275 110 460 410" fill="none" stroke="#ef4444" stroke-width="18"/>
        <path d="M500 410 Q685 110 870 410" fill="none" stroke="#ef4444" stroke-width="18"/>
        <rect x="267" y="130" width="16" height="310" fill="#dc2626"/>
        <rect x="677" y="130" width="16" height="310" fill="#dc2626"/>
        <rect x="0" y="392" width="960" height="18" fill="#1e293b"/>
        <line x1="150" y1="310" x2="150" y2="392" stroke="#fca5a5" stroke-width="4"/>
        <line x1="210" y1="240" x2="210" y2="392" stroke="#fca5a5" stroke-width="4"/>
        <line x1="340" y1="240" x2="340" y2="392" stroke="#fca5a5" stroke-width="4"/>
        <line x1="400" y1="310" x2="400" y2="392" stroke="#fca5a5" stroke-width="4"/>
        <line x1="560" y1="310" x2="560" y2="392" stroke="#fca5a5" stroke-width="4"/>
        <line x1="620" y1="240" x2="620" y2="392" stroke="#fca5a5" stroke-width="4"/>
        <line x1="750" y1="240" x2="750" y2="392" stroke="#fca5a5" stroke-width="4"/>
        <line x1="810" y1="310" x2="810" y2="392" stroke="#fca5a5" stroke-width="4"/>
        <ellipse cx="480" cy="495" rx="180" ry="14" fill="#fde047" opacity="0.45"/>
      </svg>
    `),
    question_prompt:
      'Đường cong chịu lực chính của dây cáp / vòm cây cầu trong bức ảnh mô phỏng dạng đồ thị hàm số nào?',
    options: [
      { label: 'A', text: 'Đường thẳng hàm số bậc nhất y = ax + b' },
      { label: 'B', text: 'Đường cong Parabol hàm số bậc hai y = ax² + bx + c' },
      { label: 'C', text: 'Đường tiệm cận phân thức hữu tỉ' },
      { label: 'D', text: 'Đường logarit cơ số tự nhiên' },
    ],
    correct_answer: 'B',
    explanation:
      'Cáp treo và vòm cầu chịu lực phân bố đều theo chiều ngang tạo thành đường cong Parabol — ứng dụng thực tiễn nổi bật của hàm số bậc hai.',
  },
  {
    id: 'chuoi_adn',
    title: 'Mô hình Chuỗi xoắn kép ADN',
    subject_hints: ['Sinh học', 'Hóa học'],
    image_url: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600">
        <defs>
          <linearGradient id="bioBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#064e3b"/>
            <stop offset="50%" stop-color="#0f766e"/>
            <stop offset="100%" stop-color="#0284c7"/>
          </linearGradient>
        </defs>
        <rect width="960" height="600" fill="url(#bioBg)"/>
        <circle cx="150" cy="130" r="65" fill="#34d399" opacity="0.18"/>
        <circle cx="810" cy="470" r="90" fill="#38bdf8" opacity="0.2"/>
        <path d="M120,210 C240,90 360,330 480,210 C600,90 720,330 840,210" fill="none" stroke="#fde047" stroke-width="18" stroke-linecap="round"/>
        <path d="M120,390 C240,510 360,270 480,390 C600,510 720,270 840,390" fill="none" stroke="#38bdf8" stroke-width="18" stroke-linecap="round"/>
        <line x1="180" y1="175" x2="180" y2="425" stroke="#f87171" stroke-width="10"/>
        <line x1="250" y1="168" x2="250" y2="432" stroke="#a7f3d0" stroke-width="10"/>
        <line x1="360" y1="245" x2="360" y2="355" stroke="#fbbf24" stroke-width="10"/>
        <line x1="420" y1="255" x2="420" y2="345" stroke="#f472b6" stroke-width="10"/>
        <line x1="540" y1="175" x2="540" y2="425" stroke="#a7f3d0" stroke-width="10"/>
        <line x1="610" y1="168" x2="610" y2="432" stroke="#f87171" stroke-width="10"/>
        <line x1="720" y1="245" x2="720" y2="355" stroke="#f472b6" stroke-width="10"/>
        <line x1="780" y1="240" x2="780" y2="360" stroke="#fbbf24" stroke-width="10"/>
        <circle cx="180" cy="175" r="14" fill="#fef08a"/>
        <circle cx="540" cy="175" r="14" fill="#fef08a"/>
        <circle cx="250" cy="432" r="14" fill="#bae6fd"/>
        <circle cx="610" cy="432" r="14" fill="#bae6fd"/>
      </svg>
    `),
    question_prompt:
      'Cấu trúc phân tử sinh học mang thông tin di truyền xuất hiện trong bức ảnh bí mật là gì?',
    options: [
      { label: 'A', text: 'Chuỗi xoắn kép phân tử ADN (DNA)' },
      { label: 'B', text: 'Phân tử Tinh bột dạng mạch nhánh' },
      { label: 'C', text: 'Mạng tinh thể Muối ăn NaCl' },
      { label: 'D', text: 'Lục lạp ở tế bào thực vật' },
    ],
    correct_answer: 'A',
    explanation:
      'Phân tử ADN gồm 2 mạch polinucleotit xoắn đều quanh một trục, liên kết với nhau theo nguyên tắc bổ sung A–T và G–X.',
  },
  {
    id: 'fansipan_sun',
    title: 'Đỉnh núi Fansipan & Cột cờ Tổ quốc',
    subject_hints: ['Địa lý', 'Ngữ văn', 'Lịch sử'],
    image_url: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600">
        <defs>
          <linearGradient id="sky5" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1d4ed8"/>
            <stop offset="65%" stop-color="#93c5fd"/>
            <stop offset="100%" stop-color="#fef9c3"/>
          </linearGradient>
        </defs>
        <rect width="960" height="600" fill="url(#sky5)"/>
        <circle cx="720" cy="145" r="56" fill="#fef08a"/>
        <polygon points="0,560 220,250 430,560" fill="#1e3a8a" opacity="0.8"/>
        <polygon points="180,560 480,150 780,560" fill="#0f766e"/>
        <polygon points="480,150 780,560 610,560" fill="#115e59"/>
        <polygon points="560,560 810,270 960,560" fill="#065f46"/>
        <ellipse cx="220" cy="435" rx="220" ry="48" fill="#ffffff" opacity="0.72"/>
        <ellipse cx="670" cy="410" rx="240" ry="52" fill="#ffffff" opacity="0.65"/>
        <ellipse cx="470" cy="475" rx="340" ry="55" fill="#f8fafc" opacity="0.82"/>
        <rect x="475" y="70" width="9" height="90" fill="#e2e8f0"/>
        <rect x="484" y="72" width="84" height="52" fill="#dc2626"/>
        <polygon points="526,83 531,96 544,96 533,104 537,117 526,109 515,117 519,104 508,96 521,96" fill="#facc15"/>
      </svg>
    `),
    question_prompt:
      'Ngọn núi cao 3.143m mệnh danh là "Nóc nhà Đông Dương" trong bức ảnh vừa mở là đỉnh núi nào?',
    options: [
      { label: 'A', text: 'Đỉnh Lang Biang (Lâm Đồng)' },
      { label: 'B', text: 'Đỉnh Bà Đen (Tây Ninh)' },
      { label: 'C', text: 'Đỉnh Fansipan (Dãy Hoàng Liên Sơn)' },
      { label: 'D', text: 'Đỉnh Bạch Mã (Thừa Thiên Huế)' },
    ],
    correct_answer: 'C',
    explanation:
      'Đỉnh Fansipan thuộc dãy Hoàng Liên Sơn (Lào Cai) là ngọn núi cao nhất Việt Nam và cả ba nước Đông Dương.',
  },
  {
    id: 'he_mat_troi',
    title: 'Hệ Mặt Trời & Quỹ đạo các Hành tinh',
    subject_hints: ['Vật lý', 'Tin học', 'Toán học'],
    image_url: encodeSvgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600">
        <defs>
          <radialGradient id="sunCore" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fef9c3"/>
            <stop offset="50%" stop-color="#f59e0b"/>
            <stop offset="100%" stop-color="#ea580c"/>
          </radialGradient>
        </defs>
        <rect width="960" height="600" fill="#090d1f"/>
        <circle cx="110" cy="85" r="3" fill="#fff"/>
        <circle cx="240" cy="140" r="2" fill="#bae6fd"/>
        <circle cx="780" cy="95" r="3" fill="#fff"/>
        <circle cx="850" cy="210" r="2.5" fill="#fde047"/>
        <circle cx="140" cy="490" r="2.5" fill="#fff"/>
        <circle cx="810" cy="510" r="3" fill="#fff"/>
        <ellipse cx="480" cy="300" rx="140" ry="68" fill="none" stroke="#334155" stroke-width="2" stroke-dasharray="6 6"/>
        <ellipse cx="480" cy="300" rx="235" ry="116" fill="none" stroke="#475569" stroke-width="2" stroke-dasharray="6 6"/>
        <ellipse cx="480" cy="300" rx="335" ry="165" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="6 6"/>
        <ellipse cx="480" cy="300" rx="425" ry="215" fill="none" stroke="#475569" stroke-width="2" stroke-dasharray="6 6"/>
        <circle cx="480" cy="300" r="64" fill="url(#sunCore)"/>
        <circle cx="350" cy="272" r="14" fill="#94a3b8"/>
        <circle cx="675" cy="235" r="22" fill="#38bdf8"/>
        <circle cx="680" cy="231" r="8" fill="#22c55e"/>
        <circle cx="205" cy="395" r="28" fill="#f97316"/>
        <ellipse cx="815" cy="405" rx="52" ry="16" fill="none" stroke="#fde68a" stroke-width="7" transform="rotate(-18 815 405)"/>
        <circle cx="815" cy="405" r="26" fill="#eab308"/>
      </svg>
    `),
    question_prompt:
      'Bức ảnh vừa mở mô phỏng hệ thống thiên văn nào trong vũ trụ?',
    options: [
      { label: 'A', text: 'Cấu trúc tinh thể Kim cương' },
      { label: 'B', text: 'Hệ Mặt Trời với Mặt Trời và các hành tinh chuyển động trên quỹ đạo' },
      { label: 'C', text: 'Lưới kinh tuyến - vĩ tuyến Trái Đất' },
      { label: 'D', text: 'Sơ đồ truyền dẫn sóng vô tuyến vệ tinh' },
    ],
    correct_answer: 'B',
    explanation:
      'Các hành tinh chuyển động quanh Mặt Trời theo quỹ đạo hình elip gần tròn dưới tác dụng của lực hấp dẫn.',
  },
];

export function pickDefaultMysteryPictureTemplate(subject?: string): MysteryPictureTemplate {
  const normalizedSubject = normalizeExamSubject(subject);
  const matching = MYSTERY_PICTURE_TEMPLATES.filter((t) =>
    t.subject_hints.includes(normalizedSubject)
  );
  if (matching.length > 0) {
    return matching[0];
  }
  return MYSTERY_PICTURE_TEMPLATES[0];
}
