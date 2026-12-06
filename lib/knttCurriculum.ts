import type { ExamSubject } from './subjects';

export interface KnttUnitCurriculum {
  unitName: string;
  bietYccd: string;
  hieuYccd: string;
  vandungYccd: string;
  vandungCaoYccd: string;
  competencyCodes?: string;
}

export interface KnttChapterCurriculum {
  chapterName: string;
  semester: 1 | 2;
  /** 'first' = nửa đầu học kì (Giữa HK), 'second' = nửa sau học kì (Cuối HK) */
  half?: 'first' | 'second';
  units: KnttUnitCurriculum[];
}

function u(
  unitName: string,
  bietYccd: string,
  hieuYccd: string,
  vandungYccd: string,
  vandungCaoYccd = '',
  competencyCodes?: string
): KnttUnitCurriculum {
  return {
    unitName,
    bietYccd,
    hieuYccd,
    vandungYccd,
    vandungCaoYccd,
    ...(competencyCodes ? { competencyCodes } : {}),
  };
}

type GradeCurriculumMap = Partial<Record<number, KnttChapterCurriculum[]>>;

const KNTT_CURRICULUM_BY_SUBJECT: Record<ExamSubject, GradeCurriculumMap> = {
  'Toán học': {
    6: [
      {
        chapterName: 'Chương I. Tập hợp các số tự nhiên',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–5: Tập hợp, thứ tự, phép tính và lũy thừa với số mũ tự nhiên',
            'Nhận biết tập hợp N, cách ghi số thập phân/La Mã và công thức nhân, chia hai lũy thừa cùng cơ số.',
            'Thực hiện đúng thứ tự các phép tính có dấu ngoặc và lũy thừa trong biểu thức số tự nhiên.',
            'Vận dụng tính chất phép tính và lũy thừa để giải toán tìm x, tính nhanh hợp lí.',
            'Chứng minh chữ số tận cùng hoặc tính giá trị biểu thức quy luật lũy thừa tổng quát.',
            'TD, GT'
          ),
        ],
      },
      {
        chapterName: 'Chương II. Tính chia hết trong tập hợp các số tự nhiên',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 8–12: Dấu hiệu chia hết, số nguyên tố, ƯCLN và BCNN',
            'Nhận biết số nguyên tố, hợp số và các dấu hiệu chia hết cho 2, 3, 5, 9.',
            'Phân tích được một hợp số ra thừa số nguyên tố; tìm được ƯCLN và BCNN của hai hoặc ba số.',
            'Giải bài toán thực tế chia nhóm, xếp hàng, chu kì gặp nhau bằng ƯCLN, BCNN.',
            'Giải bài toán tìm số tự nhiên thỏa mãn nhiều điều kiện chia có dư.',
            'TD, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương III. Số nguyên & Chương IV–V. Hình học trực quan',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Tập hợp số nguyên Z, các phép tính và quy tắc dấu ngoặc',
            'Nhận biết số nguyên âm, số đối và giá trị thứ tự trên trục số.',
            'Thực hiện thành thạo cộng, trừ, nhân, chia hai số nguyên và quy tắc dấu ngoặc.',
            'Vận dụng số nguyên tính toán nhiệt độ, độ cao, tài chính thực tế.',
            'Giải bài toán tìm số nguyên x thỏa mãn điều kiện ước – bội trong Z.',
            'TD, MH'
          ),
          u(
            'Chu vi, diện tích một số hình phẳng & Tính đối xứng (Chương IV–V)',
            'Nhận biết tam giác đều, lục giác đều, hình thoi, hình bình hành, hình thang cân và trục/tâm đối xứng.',
            'Tính được chu vi, diện tích các hình phẳng từ kích thước cho trước.',
            'Giải bài toán lát gạch, rào vườn thực tế ghép nhiều hình phẳng.',
            'Phân chia hình phức hợp tính diện tích tối ưu vật liệu.',
            'CC, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương VI–VII. Phân số và Số thập phân',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Phân số, hỗn số và bốn phép tính với phân số, số thập phân',
            'Nhận biết phân số bằng nhau, phân số tối giản, số đối và số nghịch đảo.',
            'Thực hiện tính toán phân số, số thập phân, tỉ số và tỉ số phần trăm.',
            'Giải hai bài toán cơ bản về phân số và bài toán giảm giá, lãi suất thực tế.',
            'Tính tổng dãy phân số viết theo quy luật hoặc chứng minh bất đẳng thức phân số.',
            'TD, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương VIII–IX. Hình học phẳng cơ bản & Xác suất thực nghiệm',
        semester: 2,
        half: 'second',
        units: [
          u(
            'Điểm, đường thẳng, đoạn thẳng, góc và xác suất thực nghiệm',
            'Nhận biết điểm thuộc đường thẳng, hai tia đối nhau, trung điểm đoạn thẳng và các loại góc.',
            'Tính độ dài đoạn thẳng, số đo góc và đọc biểu đồ tranh/cột kép.',
            'Tính xác suất thực nghiệm của sự kiện từ bảng kết quả tung đồng xu/xúc xắc.',
            'Vận dụng trung điểm và tia phân chia đoạn thẳng giải bài toán đếm điểm/đoạn thẳng.',
            'GT, CC'
          ),
        ],
      },
    ],
    7: [
      {
        chapterName: 'Chương I–II. Số hữu tỉ và Số thực',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Tập hợp số hữu tỉ Q, căn bậc hai số học và số vô tỉ, số thực R',
            'Nhận biết số hữu tỉ, lũy thừa số mũ tự nhiên của số hữu tỉ, căn bậc hai số học và số thực.',
            'Thực hiện phép tính cộng, trừ, nhân, chia, lũy thừa số hữu tỉ và làm tròn số với độ chính xác cho trước.',
            'Vận dụng làm tròn số và tính giá trị biểu thức số thực trong bài toán đo đạc thực tế.',
            'So sánh lũy thừa tầng hoặc tìm x chứa giá trị tuyệt đối, căn bậc hai.',
            'TD, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV–V. Góc song song, Tam giác bằng nhau & Dữ liệu',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Góc ở vị trí đặc biệt, hai đường thẳng song song & Tam giác bằng nhau',
            'Nhận biết hai góc đối đỉnh, kề bù, tia phân giác và tiên đề Euclid về đường thẳng song song.',
            'Tính số đo góc dựa vào tính chất hai đường thẳng song song và tổng ba góc trong tam giác.',
            'Chứng minh hai tam giác bằng nhau (c.c.c, c.g.c, g.c.g, cạnh huyền – góc nhọn/cạnh góc vuông) và suy ra đoạn/góc bằng nhau.',
            'Chứng minh ba điểm thẳng hàng hoặc hai đường thẳng vuông góc/song song qua tam giác phụ.',
            'TD, CC'
          ),
          u(
            'Biểu đồ hình quạt tròn và biểu đồ đoạn thẳng (Chương V)',
            'Đọc được số liệu trực tiếp trên biểu đồ hình quạt tròn và biểu đồ đoạn thẳng.',
            'Tính tỉ lệ phần trăm, mức tăng giảm số liệu giữa các mốc thời gian trên biểu đồ.',
            'Nhận xét xu thế biến động và trả lời bài toán thực tế từ biểu đồ thống kê.',
            'Phối hợp số liệu biểu đồ kép giải bài toán tối ưu chi phí/kế hoạch.',
            'GT, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương VI–VII. Tỉ lệ thức, Đại lượng tỉ lệ & Đa thức một biến',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Tỉ lệ thức, tính chất dãy tỉ số bằng nhau & Đa thức một biến',
            'Nhận biết tỉ lệ thức, đại lượng tỉ lệ thuận/nghịch, bậc và hệ số cao nhất của đa thức một biến.',
            'Vận dụng tính chất dãy tỉ số bằng nhau và thực hiện cộng, trừ, nhân, chia đa thức một biến.',
            'Giải bài toán chia tỉ lệ năng suất/số lượng thực tế bằng dãy tỉ số bằng nhau.',
            'Tìm nghiệm nguyên hoặc xác định hệ số đa thức chia hết cho nhị thức bậc nhất.',
            'TD, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương VIII–IX–X. Xác suất, Đường đồng quy tam giác & Hình khối',
        semester: 2,
        half: 'second',
        units: [
          u(
            'Biến cố ngẫu nhiên, Bất đẳng thức tam giác, Đường đồng quy & Hình lăng trụ đứng',
            'Nhận biết bất đẳng thức tam giác, trọng tâm, trực tâm, tâm đường tròn ngoại/nội tiếp và hình hộp/lăng trụ đứng.',
            'Tính diện tích xung quanh, thể tích hình hộp chữ nhật, hình lập phương, hình lăng trụ đứng tam giác/tứ giác.',
            'Chứng minh quan hệ vuông góc/song song bằng đường trung trực, đường cao, trọng tâm tam giác.',
            'Chứng minh bất đẳng thức độ dài hoặc tìm giá trị nhỏ nhất của tổng khoảng cách.',
            'MH, GQ'
          ),
        ],
      },
    ],
    8: [
      {
        chapterName: 'Chương I–II. Đa thức nhiều biến & Hằng đẳng thức đáng nhớ',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Đơn thức, đa thức nhiều biến & Bảy hằng đẳng thức đáng nhớ',
            'Nhận biết đơn thức đồng dạng, bậc đa thức và dạng khai triển 7 hằng đẳng thức đáng nhớ.',
            'Thực hiện cộng, trừ, nhân, chia đa thức và phân tích đa thức thành nhân tử bằng các phương pháp cơ bản.',
            'Vận dụng hằng đẳng thức rút gọn biểu thức, tìm x và chứng minh đẳng thức số học.',
            'Tìm giá trị lớn nhất, giá trị nhỏ nhất của đa thức bậc hai hoặc chứng minh chia hết.',
            'TD, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV–V. Tứ giác, Định lí Thalès & Dữ liệu biểu đồ',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Tứ giác đặc biệt (Hình thang cân, HBH, HCN, Hình thoi, Hình vuông) & Định lí Thalès',
            'Phát biểu được định nghĩa, dấu hiệu nhận biết các tứ giác đặc biệt và nội dung định lí Thalès, đường trung bình.',
            'Tính độ dài đoạn thẳng dùng định lí Thalès, tính chất đường phân giác và đường trung bình tam giác.',
            'Chứng minh tứ giác là hình bình hành, hình chữ nhật, hình thoi, hình vuông và ứng dụng đo chiều cao thực tế.',
            'Chứng minh đẳng thức đoạn thẳng hoặc ba điểm thẳng hàng qua tỉ số Thalès.',
            'TD, CC'
          ),
        ],
      },
      {
        chapterName: 'Chương VI–VII. Phân thức đại số & Phương trình, Hàm số bậc nhất',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Phân thức đại số, Phương trình bậc nhất một ẩn & Hàm số y = ax + b',
            'Nhận biết điều kiện xác định của phân thức, phương trình bậc nhất ax + b = 0 và hệ số góc của đường thẳng.',
            'Rút gọn phân thức, giải phương trình bậc nhất và vẽ đồ thị hàm số y = ax + b.',
            'Giải bài toán thực tế chuyển động, năng suất bằng cách lập phương trình bậc nhất.',
            'Tìm giá trị nguyên của x để phân thức nguyên hoặc tìm tọa độ giao điểm thỏa điều kiện diện tích.',
            'TD, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương VIII–IX–X. Xác suất, Tam giác đồng dạng & Hình chóp đều',
        semester: 2,
        half: 'second',
        units: [
          u(
            'Xác suất biến cố, Tam giác đồng dạng & Hình chóp tam giác đều, tứ giác đều',
            'Nhận biết 3 trường hợp đồng dạng của hai tam giác, định lí Pythagore và các yếu tố của hình chóp đều.',
            'Tính diện tích xung quanh, thể tích hình chóp tam giác đều/tứ giác đều và xác suất biến cố đơn giản.',
            'Chứng minh hai tam giác đồng dạng và tính tích hai đoạn thẳng bằng nhau.',
            'Bài toán cực trị diện tích tam giác hoặc tính toán chiều cao thực tế qua giác kế/bóng nắng.',
            'MH, CC'
          ),
        ],
      },
    ],
    9: [
      {
        chapterName: 'Chương I–II. Phương trình, Hệ phương trình & Bất phương trình bậc nhất',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Hệ hai phương trình bậc nhất hai ẩn & Bất phương trình bậc nhất một ẩn',
            'Nhận biết nghiệm của phương trình/hệ hai ẩn bậc nhất và bất đẳng thức, bất phương trình bậc nhất một ẩn.',
            'Giải hệ phương trình bằng phương pháp thế/cộng đại số; giải phương trình tích, chứa ẩn ở mẫu và BPT bậc nhất.',
            'Giải bài toán thực tế (năng suất, pha chế dung dịch, chuyển động, mua bán) bằng lập hệ phương trình.',
            'Tìm tham số m để hệ phương trình có nghiệm duy nhất thỏa điều kiện nguyên/hình học.',
            'TD, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV–V. Căn thức, Hệ thức lượng tam giác vuông & Đường tròn',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Căn bậc hai, căn bậc ba & Rút gọn biểu thức chứa căn',
            'Tìm điều kiện xác định của căn thức bậc hai và thực hiện phép đưa thừa số ra/vào dấu căn.',
            'Trục căn thức ở mẫu và rút gọn biểu thức chứa căn số học/biến số.',
            'Tìm giá trị của x để biểu thức rút gọn bằng hằng số hoặc thỏa mãn bất phương trình.',
            'Tìm giá trị nguyên hoặc GTLN/GTNN của biểu thức chứa căn sau rút gọn.',
            'TD, GQ'
          ),
          u(
            'Tỉ số lượng giác góc nhọn, Hệ thức lượng & Đường tròn (Vị trí tương đối, Tiếp tuyến, Góc ở tâm)',
            'Nhận biết sin, cos, tan, cot góc nhọn; tính chất hai tiếp tuyến cắt nhau và góc ở tâm/góc nội tiếp.',
            'Tính độ dài cạnh, số đo góc tam giác vuông, độ dài cung tròn và diện tích hình quạt tròn, hình vành khuyên.',
            'Ứng dụng tỉ số lượng giác giải toán đo chiều cao tháp, góc nâng hạ thực tế và chứng minh tiếp tuyến đường tròn.',
            'Bài toán chứng minh điểm cố định hoặc đồng quy gắn đường tròn và hai tiếp tuyến.',
            'CC, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương VI. Hàm số y = ax² (a ≠ 0) & Phương trình bậc hai một ẩn',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Đồ thị parabol y = ax², công thức nghiệm & Định lí Viète',
            'Nhận biết tính chất đồng biến/nghịch biến của y = ax² và công thức biệt thức Δ.',
            'Giải phương trình bậc hai, vẽ parabol y = ax² và tính tổng – tích hai nghiệm theo định lí Viète.',
            'Tìm tham số m để phương trình bậc hai có hai nghiệm thỏa hệ thức đối xứng hoặc giao điểm (P) và (d).',
            'Giải hệ thức Viète không đối xứng hoặc bài toán mô hình cổng parabol, quỹ đạo ném.',
            'TD, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương VII–VIII–IX–X. Thống kê, Xác suất, Đường tròn ngoại tiếp & Hình khối',
        semester: 2,
        half: 'second',
        units: [
          u(
            'Tần số, xác suất & Tứ giác nội tiếp, Hình trụ – Hình nón – Hình cầu',
            'Nhận biết bảng tần số ghép nhóm, điều kiện tứ giác nội tiếp và công thức mặt cầu, hình trụ, hình nón.',
            'Tính diện tích xung quanh, thể tích hình trụ, hình nón, hình cầu và tính xác suất cổ điển.',
            'Chứng minh tứ giác nội tiếp đường tròn và vận dụng tính thể tích vật thể ghép thực tế.',
            'Bài toán tổng hợp hình học phẳng chứng minh 3 điểm thẳng hàng/đường thẳng đi qua điểm cố định.',
            'GQ, CC'
          ),
        ],
      },
    ],
    10: [
      {
        chapterName: 'Chương I–II. Mệnh đề, Tập hợp & Bất phương trình bậc nhất hai ẩn',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–4: Mệnh đề, Tập hợp & Hệ bất phương trình bậc nhất hai ẩn',
            'Nhận biết mệnh đề phủ định, kéo theo, tương đương, tập hợp con/giao/hợp và bất phương trình bậc nhất hai ẩn.',
            'Biểu diễn được miền nghiệm của bất phương trình và hệ bất phương trình bậc nhất hai ẩn trên mặt phẳng tọa độ.',
            'Vận dụng tập hợp và hệ bất phương trình bậc nhất hai ẩn giải bài toán quy hoạch tuyến tính thực tế (tối đa lợi nhuận / tối thiểu chi phí).',
            'Bài toán tìm giá trị tối ưu mô hình sản xuất có nhiều ràng buộc nguyên.',
            'TD, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV–V. Hệ thức lượng trong tam giác, Vectơ & Thống kê',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 5–11: Định lí Côsin, Định lí Sin, Vectơ & Tích vô hướng của hai vectơ',
            'Phát biểu được định lí Côsin, Sin, quy tắc ba điểm/hình bình hành và định nghĩa tích vô hướng.',
            'Tính độ dài cạnh, góc, diện tích tam giác, tọa độ vectơ và độ dài/góc giữa hai vectơ.',
            'Ứng dụng hệ thức lượng đo khoảng cách, chiều cao địa hình không tiếp cận được; phân tích vectơ tổng hợp lực.',
            'Chứng minh đẳng thức vectơ hoặc tìm quỹ tích điểm thỏa điều kiện độ dài/tích vô hướng.',
            'GQ, MH'
          ),
          u(
            'Bài 12–14: Số gần đúng và các số đặc trưng của mẫu số liệu không ghép nhóm',
            'Nhận biết số trung bình, trung vị, tứ phân vị, mốt, khoảng biến thiên và phương sai.',
            'Tính được các số đặc trưng đo xu thế trung tâm và độ phân tán của mẫu số liệu.',
            'Nhận xét ý nghĩa, phát hiện giá trị bất thường (ngoại lệ) và so sánh độ ổn định hai mẫu số liệu.',
            'Phân tích dữ liệu thực tế đa tiêu chí kết hợp tứ phân vị và độ lệch chuẩn.',
            'TD, GT'
          ),
        ],
      },
      {
        chapterName: 'Chương VI–VII. Hàm số bậc hai & Phương pháp tọa độ trong mặt phẳng',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Hàm số bậc hai y = ax² + bx + c, Dấu tam thức bậc hai & Phương trình quy về bậc hai',
            'Tìm tập xác định của hàm số, xác định đỉnh và trục đối xứng parabol, xét dấu tam thức bậc hai.',
            'Giải bất phương trình bậc hai một ẩn và phương trình chứa căn quy về bậc hai.',
            'Ứng dụng parabol và bất phương trình bậc hai giải bài toán quỹ đạo chuyển động/tối ưu doanh thu.',
            'Biện luận tham số m để tam thức bậc hai không đổi dấu trên R hoặc thỏa mãn khoảng nghiệm.',
            'TD, MH'
          ),
          u(
            'Đường thẳng, Đường tròn & Ba đường Conic (Elip, Hypebol, Parabol) trong Oxy',
            'Nhận biết vectơ pháp tuyến/chỉ phương của đường thẳng, tâm và bán kính đường tròn, phương trình chính tắc Elip/Parabol.',
            'Lập phương trình đường thẳng, tiếp tuyến đường tròn, tính góc và khoảng cách từ điểm đến đường thẳng.',
            'Vận dụng phương pháp tọa độ Oxy giải bài toán thực tế vòm cầu parabol, gương phản xạ elip.',
            'Bài toán cực trị khoảng cách/diện tích gắn đường tròn và đường thẳng trong Oxy.',
            'CC, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương VIII–IX. Đại số tổ hợp & Xác suất cổ điển',
        semester: 2,
        half: 'second',
        units: [
          u(
            'Quy tắc đếm, Hoán vị – Chỉnh hợp – Tổ hợp, Nhị thức Newton & Xác suất cổ điển',
            'Phân biệt hoán vị, chỉnh hợp, tổ hợp và viết khai triển nhị thức Newton với số mũ n = 4, 5.',
            'Đếm số phần tử không gian mẫu, tìm hệ số trong khai triển nhị thức Newton và tính xác suất biến cố cơ bản.',
            'Tính xác suất các biến cố phức hợp (dùng quy tắc cộng, biến cố đối) trong trò chơi/chọn mẫu.',
            'Bài toán đếm và xác suất có điều kiện ràng buộc xen kẽ, chia nhóm nhiều bước.',
            'TD, GQ'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương I. Hàm số lượng giác và Phương trình lượng giác',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–4: Giá trị lượng giác góc lượng giác, công thức, hàm số & phương trình lượng giác cơ bản',
            'Nhận biết công thức lượng giác cơ bản, tập xác định/tính chẵn lẻ/chu kì và công thức nghiệm PT lượng giác cơ bản.',
            'Biến đổi công thức cộng/nhân đôi/biến đổi tổng thành tích và giải phương trình lượng giác đưa về dạng cơ bản.',
            'Tìm số nghiệm trên khoảng/đoạn cho trước và vận dụng hàm số lượng giác mô hình hóa dao động thủy triều, giờ nắng.',
            'Giải phương trình lượng giác có tham số hoặc kết hợp tìm GTLN/GTNN hàm lượng giác.',
            'TD, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương II. Dãy số. Cấp số cộng và Cấp số nhân',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 5–7: Dãy số, Cấp số cộng và Cấp số nhân',
            'Nhận biết tính tăng/giảm/bị chặn của dãy số; định nghĩa số hạng tổng quát và công sai/công bội của CSC, CSN.',
            'Tính số hạng thứ n và tổng n số hạng đầu của cấp số cộng, cấp số nhân.',
            'Giải bài toán thực tế xếp gạch, lãi kép chu kì, tăng trưởng dân số bằng mô hình CSC/CSN.',
            'Xác định công thức số hạng tổng quát dãy truy hồi phi tuyến hoặc tổng hợp CSC và CSN.',
            'TD, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương III. Các số đặc trưng đo xu thế trung tâm mẫu số liệu ghép nhóm',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 8–9: Mẫu số liệu ghép nhóm, số trung bình, mốt, trung vị và tứ phân vị',
            'Nhận biết giá trị đại diện của nhóm, nhóm chứa mốt và công thức tính số trung bình cộng ghép nhóm.',
            'Tính chính xác số trung bình, mốt, trung vị và các tứ phân vị Q1, Q2, Q3 của mẫu số liệu ghép nhóm.',
            'Vận dụng số đặc trưng ghép nhóm phân tích, đánh giá phân bố lương/chiều cao/điểm thi thực tế.',
            'Phân tích dữ liệu thực tế kết hợp nội suy từ biểu đồ tần số ghép nhóm.',
            'GT, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương IV. Quan hệ song song trong không gian',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 10–14: Đường thẳng và mặt phẳng trong không gian, Quan hệ song song & Phép chiếu song song',
            'Nhận biết cách xác định mặt phẳng, vị trí tương đối hai đường thẳng, đường – mặt và hai mặt phẳng song song.',
            'Tìm giao tuyến hai mặt phẳng, giao điểm đường thẳng – mặt phẳng và chứng minh đường thẳng song song mặt phẳng.',
            'Xác định thiết diện của hình chóp/lăng trụ cắt bởi mặt phẳng song song và vận dụng định lí Thalès trong không gian.',
            'Tính diện tích/tỉ số thiết diện song song gắn tỉ số đoạn thẳng.',
            'TD, CC'
          ),
        ],
      },
      {
        chapterName: 'Chương V. Giới hạn. Hàm số liên tục',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 15–17: Giới hạn của dãy số, Giới hạn của hàm số và Hàm số liên tục',
            'Nhận biết các giới hạn cơ bản $\\lim 1/n^k$, $\\lim q^n$, giới hạn hàm số tại điểm/vô cực và điều kiện liên tục tại điểm.',
            'Tính giới hạn dạng vô định $\\infty/\\infty$, $0/0$, $\\infty - \\infty$ (rút nhân tử chung, nhân liên hợp) và xét tính liên tục tại điểm.',
            'Tìm tham số a, b để hàm số liên tục tại điểm hoặc trên R; vận dụng hàm liên tục chứng minh PT có nghiệm.',
            'Giải bài toán giới hạn chứa tham số hoặc tổng cấp số nhân lùi vô hạn trong hình học fractal/vật lí.',
            'TD, GQ'
          ),
        ],
      },
      {
        chapterName: 'Chương VI–IX. Hàm số mũ – Lôgarit, Quan hệ vuông góc, Xác suất & Đạo hàm',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Bài 18–21: Lũy thừa, Lôgarit, Hàm số & Phương trình/Bất phương trình mũ – lôgarit',
            'Nhận biết công thức lũy thừa số thực, lôgarit thập phân/tự nhiên, tập xác định và chiều biến thiên hàm mũ – lôgarit.',
            'Biến đổi biểu thức lôgarit và giải phương trình, bất phương trình mũ – lôgarit cơ bản.',
            'Ứng dụng hàm mũ/lôgarit giải bài toán lãi suất ngân hàng, phân rã phóng xạ, độ pH/độ lớn động đất.',
            'Biện luận số nghiệm phương trình/bất phương trình mũ – lôgarit chứa tham số.',
            'TD, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương VII–VIII–IX. Vuông góc trong không gian, Xác suất & Đạo hàm',
        semester: 2,
        half: 'second',
        units: [
          u(
            'Quan hệ vuông góc, Góc, Khoảng cách & Thể tích khối chóp/lăng trụ (Bài 22–27)',
            'Nhận biết điều kiện đường thẳng vuông góc mặt phẳng, hai mặt phẳng vuông góc và định nghĩa góc phẳng nhị diện.',
            'Tính góc giữa đường thẳng và mặt phẳng, góc nhị diện, khoảng cách từ điểm đến mặt phẳng và thể tích hình chóp/lăng trụ.',
            'Tính khoảng cách giữa hai đường thẳng chéo nhau trong hình chóp/lăng trụ đặc biệt.',
            'Bài toán tổng hợp khoảng cách/góc nhị diện trong không gian hoặc tối ưu thể tích thực tế.',
            'TD, CC'
          ),
          u(
            'Các quy tắc tính xác suất (Hợp, Giao, Độc lập) & Đạo hàm (Bài 28–33)',
            'Nhận biết biến cố xung khắc/độc lập, công thức cộng/nhân xác suất và đạo hàm các hàm sơ cấp cơ bản.',
            'Tính xác suất dùng công thức cộng/nhân và tính đạo hàm hàm hợp, viết phương trình tiếp tuyến tại điểm.',
            'Ứng dụng đạo hàm tính vận tốc tức thời, gia tốc và lập phương trình tiếp tuyến thỏa điều kiện cho trước.',
            'Tính đạo hàm cấp hai / vận dụng quy tắc nhân xác suất nhiều bước thực tế.',
            'GQ, MH'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chương I. Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–2: Tính đơn điệu và Giá trị lớn nhất, giá trị nhỏ nhất của hàm số',
            'Nhận biết khoảng đồng biến, nghịch biến, điểm cực trị qua bảng biến thiên hoặc đồ thị f(x), f\'(x).',
            'Tìm khoảng đơn điệu, cực trị và GTLN/GTNN của hàm đa thức, phân thức, chứa căn trên đoạn/khoảng.',
            'Giải bài toán tối ưu hóa chi phí, diện tích, lợi nhuận thực tế bằng đạo hàm và GTLN/GTNN.',
            'Biện luận tham số m về tính đơn điệu/cực trị hàm hợp $f(u(x))$ hoặc bài toán tối ưu hình học đa biến.',
            'TD, MH'
          ),
          u(
            'Bài 3–5: Đường tiệm cận của đồ thị & Khảo sát, vẽ đồ thị hàm số',
            'Nhận biết đường tiệm cận đứng, ngang, xiên từ giới hạn hoặc bảng biến thiên; nhận dạng đồ thị hàm bậc 3, phân thức bậc 1/1, 2/1.',
            'Xác định đúng phương trình các đường tiệm cận và tính chất đối xứng của đồ thị hàm số.',
            'Đọc dấu hệ số a, b, c, d từ đồ thị hàm số và giải quyết bài toán tương giao cơ bản.',
            'Vận dụng tính chất tiệm cận xiên/tâm đối xứng giải bài toán tiếp tuyến/khoảng cách cực tiểu.',
            'TD, GT'
          ),
        ],
      },
      {
        chapterName: 'Chương II. Vectơ và hệ trục tọa độ trong không gian',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 6–8: Vectơ trong không gian, Hệ trục tọa độ Oxyz và Biểu thức tọa độ các phép toán',
            'Nhận biết tọa độ điểm, vectơ đơn vị, quy tắc hình hộp và công thức trọng tâm/trung điểm trong Oxyz.',
            'Tính tổng hiệu, tích vô hướng, độ dài vectơ và góc giữa hai vectơ từ tọa độ Oxyz.',
            'Mô hình hóa vị trí máy bay/radar/cần cẩu trong không gian Oxyz để tính khoảng cách và góc.',
            'Giải bài toán cực trị tổng độ dài vectơ hoặc quỹ tích điểm thỏa điều kiện độ dài trong Oxyz.',
            'GQ, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương III. Các số đặc trưng đo mức độ phân tán mẫu số liệu ghép nhóm',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 9–10: Khoảng biến thiên, Khoảng tứ phân vị, Phương sai và Độ lệch chuẩn',
            'Nhận biết ý nghĩa và công thức khoảng biến thiên $R$, khoảng tứ phân vị $\\Delta_Q$, phương sai $s^2$ và độ lệch chuẩn $s$.',
            'Tính chính xác khoảng biến thiên, khoảng tứ phân vị, phương sai và độ lệch chuẩn từ bảng tần số ghép nhóm.',
            'So sánh độ đồng đều/rủi ro của hai mẫu số liệu thực tế dựa vào $\\Delta_Q$ và độ lệch chuẩn.',
            'Phân tích phát hiện giá trị ngoại lệ và kết luận thống kê tổng hợp từ biểu đồ.',
            'GT, TD'
          ),
        ],
      },
      {
        chapterName: 'Chương IV. Nguyên hàm và tích phân',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Bài 11–13: Nguyên hàm, Tích phân và Ứng dụng hình học của tích phân',
            'Nhận biết bảng nguyên hàm cơ bản và công thức diện tích hình phẳng, thể tích khối tròn xoay.',
            'Tính nguyên hàm, tích phân các hàm đa thức, lượng giác, mũ và tích phân đổi biến/từng phần cơ bản.',
            'Ứng dụng tích phân tính quãng đường chuyển động, diện tích cổng vòm parabol/elip và thể tích vật tròn xoay.',
            'Bài toán tích phân hàm ẩn, liên hệ $f(x)$ – $f\'(x)$ hoặc mô hình thể tích bồn chứa nghiêng.',
            'TD, MH'
          ),
        ],
      },
      {
        chapterName: 'Chương V–VI. Phương trình mặt phẳng/đường thẳng/mặt cầu & Xác suất có điều kiện',
        semester: 2,
        half: 'second',
        units: [
          u(
            'Phương trình mặt phẳng, đường thẳng, mặt cầu trong Oxyz & Công thức Bayes (Bài 14–19)',
            'Nhận biết vectơ pháp tuyến mặt phẳng, vectơ chỉ phương đường thẳng, tâm-bán kính mặt cầu và công thức xác suất có điều kiện.',
            'Viết phương trình mặt phẳng, đường thẳng, mặt cầu; tính góc và khoảng cách trong Oxyz; tính xác suất theo công thức xác suất toàn phần & Bayes.',
            'Vận dụng mặt phẳng/đường thẳng/mặt cầu Oxyz giải bài toán đường đi tia sáng/cáp treo và ứng dụng Bayes vào chẩn đoán y khoa/kiểm tra chất lượng.',
            'Cực trị khoảng cách/góc giữa đường thẳng – mặt phẳng – mặt cầu trong không gian Oxyz.',
            'GQ, MH'
          ),
        ],
      },
    ],
  },
  'Vật lý': {
    10: [
      {
        chapterName: 'Chương I–II. Mở đầu & Động học',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Độ dịch chuyển, Vận tốc, Gia tốc, Chuyển động thẳng biến đổi đều & Sự rơi tự do',
            'Phân biệt quãng đường và độ dịch chuyển, vận tốc trung bình và tức thời, công thức rơi tự do.',
            'Đọc đồ thị $(d-t)$, $(v-t)$ và tính gia tốc, quãng đường đi được trong chuyển động biến đổi đều.',
            'Giải bài toán chuyển động ném ngang/ném xiên và gặp nhau của hai vật.',
            'Phân tích đồ thị vận tốc nhiều giai đoạn hoặc bài toán ném xiên va chạm thực tế.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Chương III. Động lực học',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Ba định luật Newton, Trọng lực, Lực ma sát, Lực cản & Moment lực – Ngẫu lực',
            'Phát biểu ba định luật Newton, điều kiện cân bằng vật rắn và quy tắc moment lực.',
            'Xác định hợp lực, gia tốc và tính lực căng dây, lực ma sát trượt trên mặt phẳng ngang/nghiêng.',
            'Vận dụng định luật II Newton và quy tắc moment giải bài toán hệ vật ròng rọc, đòn bẩy cân bằng.',
            'Phân tích hệ nhiều vật có ma sát trên mặt phẳng nghiêng hoặc điều kiện lật đổ.',
            'NT, VD'
          ),
        ],
      },
      {
        chapterName: 'Chương IV–VII. Năng lượng, Động lượng & Chuyển động tròn đều',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Công cơ học, Công suất, Động năng, Thế năng, Cơ năng & Động lượng',
            'Nhận biết biểu thức công, công suất, hiệu suất, cơ năng và định luật bảo toàn động lượng.',
            'Tính động năng, thế năng, độ biến thiên cơ năng và vận tốc sau va chạm mềm/đàn hồi.',
            'Vận dụng bảo toàn cơ năng và định luật bảo toàn động lượng giải bài toán con lắc, giật lùi súng/tên lửa.',
            'Phối hợp bảo toàn cơ năng – động lượng ở bài toán va chạm kết hợp ma sát hoặc chuyển động tròn đứng.',
            'NT, VD'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương I. Dao động',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–6: Dao động điều hòa, Con lắc lò xo, Con lắc đơn & Hiện tượng cộng hưởng',
            'Nhận biết biên độ, tần số góc, chu kì, pha ban đầu và công thức vận tốc, gia tốc cực đại.',
            'Xác định li độ, vận tốc, động năng, thế năng từ phương trình hoặc đồ thị hình sin của dao động điều hòa.',
            'Giải bài toán thời gian, quãng đường trong một chu kì và ứng dụng tránh cộng hưởng phá hủy thực tế.',
            'Phân tích đồ thị lực phục hồi/năng lượng theo thời gian và bài toán va chạm với con lắc lò xo.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Chương II. Sóng',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 7–13: Mô tả sóng, Sóng ngang/dọc, Sóng điện từ, Giao thoa sóng & Sóng dừng',
            'Phát biểu được định nghĩa bước sóng, điều kiện giao thoa hai nguồn cùng pha và điều kiện có sóng dừng.',
            'Tính bước sóng, tần số, vị trí vân sáng giao thoa ánh sáng Y-âng và số bụng/nút sóng dừng trên dây.',
            'Xác định số điểm cực đại/cực tiểu giao thoa trên đoạn thẳng nối hai nguồn và đo bước sóng thực nghiệm.',
            'Bài toán giao thoa hai/ba bức xạ trùng nhau hoặc cực trị khoảng cách điểm dao động cùng pha nguồn.',
            'TH, VD'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV. Điện trường & Dòng điện – Mạch điện',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Định luật Coulomb, Cường độ điện trường, Điện thế – Tụ điện & Định luật Ohm toàn mạch',
            'Nhận biết công thức lực Coulomb, tụ điện $Q=CU$, suất điện động $E$ và định luật Joule-Lenz.',
            'Tính điện trường tổng hợp, công lực điện, điện dung bộ tụ và cường độ dòng điện, hiệu suất nguồn điện.',
            'Vận dụng bảo toàn năng lượng điện tích chuyển động trong điện trường đều và tối ưu công suất mạch ngoài.',
            'Phân tích mạch cầu không cân bằng hoặc điện tích cân bằng/dao động trong điện trường.',
            'NT, VD'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chương I. Vật lí nhiệt',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–7: Mô hình động học phân tử, Nội năng, Định luật I nhiệt động lực học & Nhiệt chuyển thể',
            'Nhận biết mô hình động học phân tử, công thức $\\Delta U = A + Q$, nhiệt dung riêng và nhiệt nóng chảy/hóa hơi riêng.',
            'Tính nhiệt lượng thu vào/tỏa ra, độ biến thiên nội năng và hiệu suất đun nóng chất từ thí nghiệm.',
            'Giải bài toán cân bằng nhiệt có chuyển thể (nước đá tan hoàn toàn/một phần, ngưng tụ hơi nước).',
            'Phân tích đồ thị nhiệt độ – thời gian/nhiệt lượng trong thí nghiệm đo ẩn nhiệt thực tế.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Chương II. Khí lí tưởng',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 8–13: Định luật Boyle, Charles, Phương trình trạng thái khí lí tưởng & Áp suất khí',
            'Phát biểu định luật Boyle, Charles, phương trình Clapeyron $pV = nRT$ và công thức động năng trung bình $W_đ = \\frac{3}{2}kT$.',
            'Tính áp suất, thể tích, nhiệt độ tuyệt đối của lượng khí qua các quá trình đẳng nhiệt, đẳng áp, đẳng tích và đọc đồ thị.',
            'Vận dụng phương trình trạng thái giải bài toán ống nghiệm thủy ngân, bơm khí vào bình/lốp xe, khinh khí cầu.',
            'Bài toán piston cân bằng có ma sát/lò xo khi truyền nhiệt cho nhiều ngăn khí.',
            'TH, VD'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV. Từ trường & Vật lí hạt nhân',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Từ trường, Lực từ, Cảm ứng điện từ, Máy phát điện xoay chiều & Vật lí hạt nhân',
            'Nhận biết quy tắc bàn tay trái/nắm tay phải, định luật Faraday, cấu trúc hạt nhân, độ hụt khối và định luật phóng xạ.',
            'Tính độ lớn lực từ $F=BI\\ell\\sin\\alpha$, suất điện động cảm ứng, điện áp hiệu dụng và tuổi mẫu vật phóng xạ.',
            'Giải bài toán thanh dẫn chuyển động trong từ trường đều và năng lượng tỏa ra từ phản ứng phân hạch/nhiệt hạch.',
            'Phân tích đồ thị từ thông/suất điện động xoay chiều và bài toán chuỗi phóng xạ liên tiếp.',
            'NT, VD'
          ),
        ],
      },
    ],
  },
  'Hóa học': {
    10: [
      {
        chapterName: 'Chương I–II. Cấu tạo nguyên tử & Bảng tuần hoàn các nguyên tố hóa học',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Thành phần nguyên tử, Orbital – Cấu hình electron & Quy luật biến đổi tuần hoàn',
            'Nhận biết các hạt cơ bản (p, n, e), số hiệu nguyên tử Z, đồng vị và cấu tạo bảng tuần hoàn.',
            'Viết cấu hình electron (theo lớp và phân lớp), xác định vị trí nguyên tố và so sánh bán kính nguyên tử, độ âm điện.',
            'Suy luận vị trí, tính kim loại/phi kim, công thức oxide cao nhất và hydroxide từ cấu hình e.',
            'Bài toán xác định tên nguyên tố từ tổng số hạt và phần trăm khối lượng đồng vị/hợp chất.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV–V. Liên kết hóa học, Phản ứng oxi hóa-khử & Năng lượng hóa học',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Liên kết ion/cộng hóa trị, Số oxi hóa, Phản ứng oxi hóa–khử & Biến thiên Enthalpy',
            'Nhận biết liên kết ion, cộng hóa trị, liên kết hydrogen; xác định số oxi hóa và quy ước dấu $\\Delta_r H^\\circ_{298}$.',
            'Cân bằng phương trình phản ứng oxi hóa – khử bằng phương pháp thăng bằng electron và tính $\\Delta_r H^\\circ_{298}$ theo nhiệt tạo thành/năng lượng liên kết.',
            'Vận dụng bảo toàn electron và năng lượng hóa học giải bài toán đốt cháy nhiên liệu thực tiễn.',
            'Giải bài toán tổng hợp nhiều quá trình oxi hóa – khử nối tiếp hoặc hiệu suất tỏa nhiệt.',
            'NT, VD'
          ),
        ],
      },
      {
        chapterName: 'Chương VI–VII. Tốc độ phản ứng & Nguyên tố nhóm VIIA (Halogen)',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Tốc độ phản ứng, Cân bằng tốc độ Van\'t Hoff & Tính chất nhóm Halogen',
            'Nhận biết các yếu tố ảnh hưởng tốc độ phản ứng (nồng độ, áp suất, nhiệt độ, xúc tác) và tính chất vật lí/hóa học halogen.',
            'Tính tốc độ trung bình phản ứng, hệ số nhiệt độ $\\gamma$ và viết phương trình phản ứng của Cl2, HCl, halide.',
            'Giải thích thí nghiệm nhận biết ion halide ($F^-, Cl^-, Br^-, I^-$) bằng $AgNO_3$ và giải toán halogen tác dụng kim loại/kiềm.',
            'Bài toán định lượng phản ứng điện phân hoặc hỗn hợp halide kết tủa nhiều giai đoạn.',
            'TH, VD'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương I. Cân bằng hóa học',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–4: Khái niệm cân bằng, Hằng số Kc, Sự điện li, Thuyết Bronsted-Lowry & pH',
            'Nhận biết phản ứng thuận nghịch, biểu thức hằng số $K_c$, chất điện li mạnh/yếu và khái niệm acid/base theo Bronsted-Lowry.',
            'Vận dụng nguyên lí chuyển dịch cân bằng Le Chatelier và tính giá trị $pH$ của dung dịch acid/base mạnh, chuẩn độ đơn giản.',
            'Giải thích ảnh hưởng nồng độ, nhiệt độ, áp suất tới cân bằng sản xuất NH3/H2SO4 và tính toán phép chuẩn độ acid-base thực tế.',
            'Tính hằng số cân bằng $K_c$ tại trạng thái cân bằng đa cấu tử hoặc bài toán pha trộn dung dịch nhiều bước.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Chương II. Nitrogen và Sulfur',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 5–9: Đơn chất N2, NH3 – Muối ammonium, Hợp chất của N với O & Lưu huỳnh – H2SO4',
            'Nhận biết tính chất hóa học đặc trưng của $N_2$, $NH_3$, $HNO_3$, $SO_2$, $H_2SO_4$ loãng/đặc và hiện tượng mưa acid, phú dưỡng.',
            'Viết phương trình chứng minh tính oxi hóa/khử của $N_2, NH_3, H_2SO_4$ đặc và mô tả thí nghiệm thử ion $NH_4^+$, $SO_4^{2-}$.',
            'Giải bài toán bảo toàn electron kim loại tác dụng $HNO_3$ / $H_2SO_4$ đặc và hiệu suất tổng hợp $NH_3$, $H_2SO_4$.',
            'Bài toán hỗn hợp kim loại – oxit tác dụng dung dịch hỗn hợp acid nhiều sản phẩm khử.',
            'NT, VD'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV–V–VI. Đại cương Hóa hữu cơ, Hydrocarbon & Dẫn xuất',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Đại cương Hóa hữu cơ (Phổ IR, MS), Hydrocarbon (Alkane/Alkene/Alkyne/Arene), Alcohol – Carbonyl – Carboxylic acid',
            'Nhận biết nhóm chức qua phổ hồng ngoại IR, danh pháp IUPAC, đồng phân cấu tạo/hình học.',
            'Xác định công thức phân tử từ kết quả phân tích nguyên tố và phổ khối lượng MS; viết phương trình cộng/thế/trùng hợp/tráng bạc.',
            'Giải thích thí nghiệm điều chế và nhận biết ethyne, alcohol, aldehyde, carboxylic acid; tính hiệu suất phản ứng hữu cơ.',
            'Biện luận cấu tạo nhiều chất hữu cơ từ sơ đồ chuyển hóa kết hợp phổ IR/MS.',
            'TH, VD'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chương I. Ester – Lipid',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–2: Ester và Lipid – Xà phòng, chất giặt rửa',
            'Nhận biết đặc điểm cấu tạo, danh pháp IUPAC của ester, chất béo và phân biệt xà phòng với chất giặt rửa tổng hợp.',
            'Viết phương trình phản ứng thủy phân ester trong môi trường acid/kiềm (xà phòng hóa) và hydrogen hóa chất béo lỏng.',
            'Tính toán lượng xà phòng/glycerol thu được từ phản ứng thủy phân hỗn hợp ester/chất béo và chỉ số xà phòng hóa.',
            'Biện luận công thức cấu tạo hỗn hợp ester đa chức/ester của phenol kết hợp bảo toàn khối lượng.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Chương II. Carbohydrate',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 3–5: Glucose – Fructose, Saccharose – Maltose & Tinh bột – Cellulose',
            'Nhận biết cấu trúc phân tử mạch hở/vòng của glucose, saccharose, amylose, amylopectin và cellulose.',
            'Trình bày phản ứng với $Cu(OH)_2$, thuốc thử Tollens, nước bromine, phản ứng thủy phân và hồ tinh bột với iodine.',
            'Giải bài toán hiệu suất lên men glucose thành ethanol và điều chế cellulose trinitrate.',
            'Tính toán sơ đồ thủy phân hỗn hợp carbohydrate nối tiếp phản ứng tráng bạc.',
            'NT, VD'
          ),
        ],
      },
      {
        chapterName: 'Chương III–IV. Hợp chất chứa Nitrogen & Polymer',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Amine, Amino acid – Peptide – Protein & Vật liệu Polymer',
            'Nhận biết tính base của amine, tính lưỡng tính của amino acid, liên kết peptide và phân loại chất dẻo, tơ, cao su.',
            'Viết phương trình amino acid tác dụng acid/kiềm, phản ứng trùng hợp/trùng ngưng và nhận biết peptide phản ứng màu biuret.',
            'Tính toán khối lượng muối amino acid/amine và bài toán thủy phân hỗn hợp peptide.',
            'Xác định cấu tạo chuỗi polypeptide từ dữ kiện thủy phân không hoàn toàn và bảo toàn nguyên tố.',
            'TH, VD'
          ),
        ],
      },
      {
        chapterName: 'Chương V–VIII. Pin điện – Điện phân, Đại cương Kim loại & Phức chất',
        semester: 2,
        half: 'first',
        units: [
          u(
            'Thế điện cực chuẩn, Pin điện hóa, Điện phân, Kim loại IA/IIA & Sơ lược kim loại chuyển tiếp – Phức chất',
            'Nhận biết cấu tạo pin Galvani, thứ tự điện phân ở hai điện cực, tính chất nhóm IA/IIA và cấu trúc phức chất bát diện/tứ diện.',
            'Tính sức điện động chuẩn của pin điện hóa, khối lượng kim loại/khí thu được sau điện phân (định luật Faraday) và nhận biết độ cứng của nước.',
            'Giải bài toán điện phân dung dịch hỗn hợp $CuSO_4/NaCl$ theo thời gian hoặc bảo toàn điện tích.',
            'Biện luận quá trình điện phân kết hợp đồ thị số mol khí/khối lượng dung dịch giảm.',
            'NT, VD'
          ),
        ],
      },
    ],
  },
  'Sinh học': {
    10: [
      {
        chapterName: 'Phần I–II. Giới thiệu Sinh học & Sinh học tế bào',
        semester: 1,
        units: [
          u(
            'Thành phần hóa học, Cấu trúc tế bào nhân sơ/nhân thực & Trao đổi chất qua màng',
            'Nhận biết nguyên tố đại/vi lượng, các đại phân tử sinh học và chức năng từng bào quan trong tế bào.',
            'Phân biệt vận chuyển thụ động, chủ động và giải thích hiện tượng co nguyên sinh/tan máu trong thí nghiệm.',
            'Vận dụng cơ chế enzyme và hô hấp tế bào/quang hợp giải thích quy trình bảo quản nông sản thực tiễn.',
            'Phân tích kết quả thí nghiệm đo tốc độ phản ứng enzyme theo pH/nhiệt độ.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Phần III. Chu kì tế bào, Nguyên phân – Giảm phân & Vi sinh vật',
        semester: 2,
        units: [
          u(
            'Chu kì tế bào, Nguyên phân – Giảm phân, Sinh trưởng vi sinh vật & Virus',
            'Nhận biết diễn biến các kì nguyên phân, giảm phân và cấu tạo cơ bản của virus/phage.',
            'Tính số tế bào con, số NST/chromatid qua nguyên phân, giảm phân và tốc độ phân chia vi khuẩn theo thế hệ.',
            'Giải thích cơ chế gây bệnh của virus, cơ sở khoa học vaccine và kháng sinh.',
            'Bài toán đột biến số lượng NST xảy ra trong giảm phân tạo giao tử bất thường.',
            'TH, VD'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương I. Trao đổi chất và Chuyển hóa năng lượng ở sinh vật',
        semester: 1,
        units: [
          u(
            'Trao đổi nước – khoáng, Quang hợp ở thực vật C3/C4/CAM, Tiêu hóa – Hô hấp – Tuần hoàn ở động vật',
            'Nhận biết cơ chế hấp thụ nước/ion khoáng, pha sáng/pha tối quang hợp và cấu trúc tim, hệ mạch.',
            'So sánh quang hợp C3, C4, CAM; đọc chỉ số huyết áp, nhịp tim và phân tích đồ thị cường độ quang hợp.',
            'Vận dụng kiến thức dinh dưỡng, tuần hoàn và hô hấp đề xuất biện pháp bảo vệ sức khỏe tim mạch, năng suất cây trồng.',
            'Thiết kế hoặc phân tích số liệu thí nghiệm ảnh hưởng ánh sáng/CO2 lên cường độ quang hợp.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Chương II–IV. Cảm ứng, Sinh trưởng – Phát triển & Sinh sản ở sinh vật',
        semester: 2,
        units: [
          u(
            'Cảm ứng ở thực vật – động vật, Hormone, Tập tính & Sinh sản hữu tính/vô tính',
            'Nhận biết các loại hướng động/ứng động, cung phản xạ, synapse và vai trò hormone thực vật/động vật.',
            'Phân biệt cảm ứng ở thực vật và động vật; giải thích vai trò của auxin, gibberellin, insulin trong thực tế.',
            'Vận dụng kiến thức hormone và chu kì sinh trưởng giải quyết bài toán kỹ thuật chiết/ghép cành, điều khiển ra hoa.',
            'Phân tích thí nghiệm cắt/nối dây thần kinh hoặc ức chế chất trung gian hóa học tại synapse.',
            'NT, VD'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Phần I–II. Di truyền phân tử & Nhiễm sắc thể',
        semester: 1,
        half: 'first',
        units: [
          u(
            'DNA, Phiên mã, Dịch mã, Điều hòa Operon Lac & Đột biến gen/NST',
            'Nhận biết nguyên tắc bổ sung, bán bảo toàn của DNA, thành phần Operon Lac ở E.coli và các dạng đột biến cấu trúc/số lượng NST.',
            'Tính số nucleotide, chiều dài, liên kết hydrogen, số chuỗi polypeptide và số NST trong thể lệch bội/đa bội.',
            'Xác định hậu quả đột biến điểm hoặc rối loạn thành phần điều hòa Operon Lac lên tổng hợp protein.',
            'Phối hợp tính toán nhân đôi – phiên mã – dịch mã nối tiếp kèm đột biến mất/thay thế cặp nucleotide.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Phần III. Các quy luật di truyền, Quần thể & Phả hệ học',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Quy luật Mendel, Tương tác gen, Liên kết – Hoán vị gen, Liên kết giới tính & Di truyền quần thể',
            'Phát biểu được nội dung quy luật phân li, phân li độc lập, hoán vị gen và điều kiện cân bằng Hardy-Weinberg.',
            'Viết sơ đồ lai, tính tần số hoán vị gen f%, cấu trúc di truyền quần thể và xác định quy luật di truyền qua phả hệ.',
            'Tính xác suất sinh con mang kiểu gen/kiểu hình xác định trong bài toán hoán vị gen hoặc phả hệ nhiều thế hệ.',
            'Bài toán phả hệ kết hợp dữ kiện quần thể cân bằng Hardy-Weinberg có tần số alen lặn/bệnh liên kết X.',
            'TH, VD'
          ),
        ],
      },
      {
        chapterName: 'Phần IV–V. Tiến hóa & Sinh thái học',
        semester: 2,
        units: [
          u(
            'Bằng chứng tiến hóa, Thuyết tiến hóa tổng hợp hiện đại, Quần thể – Quần xã – Hệ sinh thái',
            'Phân biệt cơ quan tương đồng/tương tự, nhân tố tiến hóa, đặc trưng cơ bản quần thể và lưới thức ăn.',
            'Tính mật độ cá thể, kích thước quần thể, bậc dinh dưỡng và hiệu suất sinh thái giữa các bậc dinh dưỡng.',
            'Phân tích diễn thế sinh thái, tháp sinh thái và đề xuất giải pháp bảo tồn đa dạng sinh học bền vững.',
            'Tính toán sản lượng sinh vật sơ cấp/thứ cấp và dòng năng lượng thất thoát qua hệ sinh thái.',
            'NT, VD'
          ),
        ],
      },
    ],
  },
  'Tin học': {
    10: [
      {
        chapterName: 'Chủ đề 1–4. Tin học & Xử lí thông tin, Mạng máy tính, Đạo đức số & Đồ họa',
        semester: 1,
        units: [
          u(
            'Biểu diễn thông tin (Nhị phân, ASCII/Unicode), Mạng LAN/Internet, Bản quyền số & Đồ họa vector/bitmap',
            'Nhận biết đơn vị đo dung lượng (Byte, KB, MB), địa chỉ IP, hành vi vi phạm bản quyền và phần mềm GIMP/Inkscape.',
            'Quy đổi giữa hệ thập phân và nhị phân; nhận diện mối nguy hại an ninh mạng và cách phòng tránh.',
            'Xử lí ảnh thực hành (cắt ghép lớp layer, vẽ đường cong Bézier) và đánh giá an toàn thông tin cá nhân.',
            'Thiết kế quy trình xử lí dữ liệu đa phương tiện kết hợp chuẩn định dạng web.',
            'NLa, NLb'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 5. Giải quyết vấn đề với sự trợ giúp của máy tính (Python)',
        semester: 2,
        units: [
          u(
            'Biến, rẽ nhánh if-else, vòng lặp for/while, danh sách (list), xâu (string) và hàm trong Python',
            'Nhận biết cú pháp khai báo biến, cấu trúc rẽ nhánh if/elif/else, vòng lặp và kiểu list/str trong Python.',
            'Đọc hiểu, lần vết (trace) xác định giá trị biến và kết quả in ra màn hình của đoạn chương trình Python.',
            'Viết hoặc hoàn chỉnh hàm Python giải quyết bài toán xử lí dãy số, đếm tần suất hoặc xâu kí tự.',
            'Tối ưu giải thuật giảm số bước lặp trên mảng/xâu lớn tránh quá thời gian.',
            'NLc, NLd'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chủ đề 1–4. Hệ điều hành, Phần mềm nguồn mở, Lưu trữ đám mây & An toàn số',
        semester: 1,
        units: [
          u(
            'Hệ điều hành Windows/Linux/di động, Phần mềm nguồn mở & Tìm kiếm, quản trị dữ liệu trực tuyến',
            'Phân biệt chức năng hệ điều hành, phần mềm thương mại với phần mềm nguồn mở và lưu trữ đám mây.',
            'Sử dụng đúng phân quyền chia sẻ tệp đám mây, công cụ tìm kiếm nâng cao và bảo mật xác thực hai lớp.',
            'Đề xuất giải pháp nâng cấp thiết bị số hoặc bảo vệ dữ liệu trước tấn công lừa đảo trực tuyến.',
            'Phân tích mô hình triển khai phần mềm mã nguồn mở an toàn trong tổ chức.',
            'NLa, NLb'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 5–6. Cơ sở dữ liệu quan hệ & Quản trị CSDL (SQL)',
        semester: 2,
        units: [
          u(
            'Bảng, Khóa chính (Primary Key), Khóa ngoài (Foreign Key) & Truy vấn SQL',
            'Nhận biết khái niệm trường, bản ghi, khóa chính, khóa ngoại và câu lệnh SQL cơ bản SELECT, FROM, WHERE.',
            'Thiết lập quan hệ giữa các bảng dữ liệu; viết truy vấn SQL lọc, sắp xếp ORDER BY và kết nối bảng JOIN.',
            'Chuẩn hóa mô hình CSDL quản lí thư viện/điểm học sinh và phát hiện lỗi thừa dữ liệu/toàn vẹn tham chiếu.',
            'Viết câu lệnh SQL kết hợp nhóm dữ liệu GROUP BY, HAVING và truy vấn lồng nhau.',
            'NLc, NLe'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chủ đề A–D. Trí tuệ nhân tạo (AI), Mạng máy tính & Đạo đức thế giới số',
        semester: 1,
        units: [
          u(
            'Giới thiệu Trí tuệ nhân tạo (AI), Mạng máy tính – Giao thức TCP/IP, Wi-Fi & Ứng xử nhân văn số',
            'Nhận biết hai nhóm AI hẹp/rộng, các thiết bị mạng (Switch, Router, Access Point), giao thức IP/DNS/HTTP.',
            'Giải thích chức năng của Switch, Router trong kết nối LAN – Internet và rủi ro đạo đức khi dùng AI tạo sinh.',
            'Thiết kế sơ đồ kết nối mạng cho gia đình/văn phòng nhỏ và xử lí tình huống giao tiếp an toàn trên mạng xã hội.',
            'Đánh giá sự cố địa chỉ IP trùng/sai Gateway và giải pháp tối ưu hạ tầng mạng LAN.',
            'NLa, NLb'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề F. Tạo trang web với HTML & CSS (và định hướng CSDL/KHMT)',
        semester: 2,
        units: [
          u(
            'Cấu trúc tài liệu HTML5, Thẻ đa phương tiện/biểu mẫu & Định dạng giao diện với CSS',
            'Nhận biết các thẻ HTML cơ bản (`<h1>..<h6>`, `<p>`, `<a>`, `<img>`, `<table>`, `<form>`) và bộ chọn selector CSS.',
            'Đọc hiểu kết quả hiển thị trình duyệt từ đoạn mã HTML + CSS cho trước và xác định thuộc tính định dạng sai.',
            'Viết/chỉnh sửa đoạn mã HTML + CSS tạo bảng biểu, menu điều hướng hoặc biểu mẫu đăng kí chuẩn responsive.',
            'Sửa lỗi xung đột độ ưu tiên CSS (Specificity) và chuẩn hóa bố cục Flex/Grid.',
            'NLc, NLd'
          ),
        ],
      },
    ],
  },
  'Ngữ văn': {
    10: [
      {
        chapterName: 'I. ĐỌC HIỂU (Ngữ liệu ngoài SGK: Thần thoại / Sử thi / Thơ Đường luật / Kịch / Nghị luận)',
        semester: 1,
        units: [
          u(
            'Đọc hiểu văn bản văn học (Thần thoại, Sử thi, Thơ) hoặc văn bản nghị luận',
            'Nhận biết được thể loại, không gian – thời gian, nhân vật anh hùng/trữ tình, vần nhịp và biện pháp tu từ trong ngữ liệu.',
            'Phân tích ý nghĩa chi tiết tiêu biểu, tác dụng biện pháp nghệ thuật và cảm hứng chủ đạo của văn bản.',
            'Rút ra thông điệp nhân sinh tích cực và trình bày quan điểm cá nhân mạch lạc từ ngữ liệu đọc.',
            '',
            'ĐH, NN'
          ),
        ],
      },
      {
        chapterName: 'II. VIẾT (Nghị luận xã hội & Nghị luận văn học Lớp 10)',
        semester: 1,
        units: [
          u(
            'Viết bài văn nghị luận phân tích, đánh giá tác phẩm (hoặc nghị luận về một vấn đề xã hội)',
            'Xác định đúng kiểu bài nghị luận, bố cục 3 phần rõ ràng, nêu chính xác vấn đề cần bàn luận.',
            'Triển khai hệ thống luận điểm logic, phân tích dẫn chứng thuyết phục về nội dung và nghệ thuật.',
            'Thể hiện cách nhìn sáng tạo, liên hệ mở rộng giàu sức thuyết phục và diễn đạt chuẩn xác.',
            'Liên hệ mở rộng so sánh tác phẩm/vấn đề sâu sắc với văn phong giàu hình ảnh.',
            'VT, VH'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'I. ĐỌC HIỂU (Ngữ liệu ngoài SGK: Truyện ngắn / Thơ tượng trưng / Văn bản thông tin – Nghị luận)',
        semester: 1,
        units: [
          u(
            'Đọc hiểu truyện ngắn, thơ có yếu tố tượng trưng hoặc văn bản nghị luận xã hội/văn học',
            'Nhận biết điểm nhìn trần thuật, ngôi kể, đề tài, chi tiết nghệ thuật hoặc yếu tố tượng trưng trong ngữ liệu.',
            'Phân tích hiệu quả thẩm mĩ của cấu tứ, ngôn từ, điểm nhìn nghệ thuật và thái độ của người viết.',
            'Liên hệ vấn đề gợi ra từ văn bản với nhận thức, lối sống của bản thân trong bối cảnh hiện đại.',
            '',
            'ĐH, NN'
          ),
        ],
      },
      {
        chapterName: 'II. VIẾT (Nghị luận xã hội & Nghị luận tác phẩm văn học Lớp 11)',
        semester: 1,
        units: [
          u(
            'Viết đoạn văn/bài văn nghị luận xã hội hoặc phân tích cấu tứ – hình ảnh tác phẩm văn học',
            'Đảm bảo đúng quy cách đoạn/bài văn nghị luận, giới thiệu chính xác vấn đề xã hội hoặc tác phẩm.',
            'Kết hợp nhuần nhuyễn lí lẽ và bằng chứng thực tế/văn học để làm rõ đặc sắc nội dung và nghệ thuật.',
            'Đánh giá khái quát giá trị tư tưởng và rút ra thông điệp có chiều sâu cá nhân.',
            'Vận dụng kiến thức lí luận văn học phân tích chiều sâu phong cách tác giả.',
            'VT, VH'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'I. ĐỌC HIỂU (Ngữ liệu ngoài SGK theo định hướng đề thi Tốt nghiệp THPT)',
        semester: 1,
        units: [
          u(
            'Đọc hiểu văn bản văn học hiện đại (Tiểu thuyết/Truyện ngắn/Thơ/Hài kịch) hoặc văn bản nghị luận',
            'Nhận biết phương thức biểu đạt, thể loại, ngôi kể/chủ thể trữ tình và biện pháp tu từ trong đoạn ngữ liệu.',
            'Lí giải ý nghĩa hình tượng, chi tiết đặc sắc, giọng điệu nghệ thuật và thông điệp tư tưởng của tác giả.',
            'Trình bày suy nghĩ độc lập, phản biện và bài học ứng xử nhân văn gắn bối cảnh đương đại.',
            '',
            'ĐH, NN'
          ),
        ],
      },
      {
        chapterName: 'II. VIẾT (Đoạn văn NLXH 200 chữ & Bài văn NLVH 600 chữ)',
        semester: 1,
        units: [
          u(
            'Câu 1: Viết đoạn văn Nghị luận xã hội (~200 chữ)',
            'Xác định đúng hình thức đoạn văn (200 chữ) và nêu rõ vấn đề nghị luận đặt ra ở đề bài.',
            'Triển khai lập luận chặt chẽ, lựa chọn dẫn chứng thực tế tiêu biểu, phù hợp lứa tuổi.',
            'Nêu bài học nhận thức, hành động thiết thực với giọng văn chân thành, diễn đạt mạch lạc.',
            '',
            'VT, NN'
          ),
          u(
            'Câu 2: Viết bài văn Nghị luận văn học (~600 chữ)',
            'Đảm bảo cấu trúc bài văn hoàn chỉnh, xác định đúng đối tượng, phạm vi phân tích/đánh giá.',
            'Phân tích thuyết phục các phương diện nội dung, nghệ thuật đặc sắc của tác phẩm qua hệ thống luận điểm.',
            'Đánh giá vị trí, giá trị nhân văn của tác phẩm đối với người đọc hôm nay.',
            'So sánh mở rộng liên văn bản và vận dụng góc nhìn lí luận văn học sắc sảo.',
            'VT, VH'
          ),
        ],
      },
    ],
  },
  'Tiếng Anh': {
    10: [
      {
        chapterName: '1. Language Knowledge (Units 1–5 Global Success 10: Family Life, Environment, Music, Community, Inventions)',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Pronunciation, Word Stress, Vocabulary & Grammar (Tenses, Passive Voice, To-infinitive/Gerund)',
            'Nhận biết quy tắc phát âm phụ âm đôi/trọng âm từ 2–3 âm tiết và cấu trúc hiện tại đơn/tiếp diễn, bị động cơ bản.',
            'Chọn đúng thì tương lai (will/be going to), từ vựng chủ điểm gia đình – môi trường – âm nhạc – sáng chế.',
            'Vận dụng thành ngữ, cụm động từ (collocations) và mệnh đề ghép đúng sắc thái ngữ cảnh.',
            '',
            'NN'
          ),
        ],
      },
      {
        chapterName: '2. Reading & Communication Arrangement (Units 1–5)',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Cloze Test (Notice/Leaflet/Passage) & Reading Comprehension',
            'Nhận biết từ nối, giới từ và thông tin hiển ngôn (scanning) trong thông báo hoặc bài đọc 220–280 từ.',
            'Suy luận nghĩa từ vựng theo ngữ cảnh, đại từ quy chiếu và ý chính từng đoạn văn.',
            'Sắp xếp đúng trật tự hội thoại/lá thư và suy luận hàm ý, thái độ của tác giả.',
            'Tổng hợp thông tin đa đoạn để chọn tiêu đề phù hợp nhất hoặc câu kết luận chính xác.',
            'Đ, GT'
          ),
        ],
      },
      {
        chapterName: '3. Writing (Sentence Transformation & Paragraph Writing)',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Viết lại câu đồng nghĩa & Viết đoạn văn (120–150 từ) chủ điểm Global Success 10',
            'Viết đúng cấu trúc câu bị động, hiện tại hoàn thành và câu ghép cơ bản.',
            'Phát triển ý rõ ràng với từ nối mạch lạc và vốn từ đúng chủ điểm.',
            'Hoàn thành đoạn văn 120–150 từ mạch lạc, ngữ pháp chính xác, không lặp từ.',
            'Sử dụng linh hoạt cấu trúc phức hợp và từ vựng học thuật B1+.',
            'V'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: '1. Language Knowledge (Units 1–5 Global Success 11: Healthy Life, Generation Gap, Cities, ASEAN, Global Warming)',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Pronunciation, Stress, Vocabulary & Grammar (Past Simple vs Present Perfect, Modals, Gerunds, Participle Clauses)',
            'Nhận biết phát âm chuẩn, trọng âm và cấu trúc động từ khuyết thiếu (must/have to/should), danh động từ.',
            'Chọn đúng thì quá khứ đơn/hiện tại hoàn thành, phân từ hiện tại/quá khứ và từ vựng chủ đề sức khỏe – ASEAN – nóng lên toàn cầu.',
            'Vận dụng cấu trúc câu phức phân từ rút gọn và collocation học thuật tự nhiên.',
            '',
            'NN'
          ),
        ],
      },
      {
        chapterName: '2. Reading & Arrangement (Units 1–5 Global Success 11)',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Announcement/Leaflet Cloze, Text Arrangement & Reading Comprehension',
            'Nhận biết từ loại, mạo từ, giới từ và thông tin chi tiết nêu trực tiếp trong văn bản.',
            'Phân tích liên kết câu trong sắp xếp đoạn thư/hội thoại và tìm nghĩa tương đồng (paraphrase).',
            'Suy luận luận điểm ngầm, mục đích đoạn văn và định vị câu chèn hợp lí trong bài đọc.',
            'Tổng hợp luận điểm phản biện từ bài đọc học thuật độ dài 300–350 từ.',
            'Đ, GT'
          ),
        ],
      },
      {
        chapterName: '3. Writing (Global Success 11)',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Sentence Transformation (Participle/Modal/Gerund) & Essay/Paragraph Writing (150 words)',
            'Chuyển đổi đúng câu sử dụng phân từ rút gọn, danh động từ làm chủ ngữ và động từ khuyết thiếu.',
            'Viết đoạn văn đề xuất giải pháp bảo vệ môi trường/rút ngắn khoảng cách thế hệ mạch lạc.',
            'Trình bày lập luận có dẫn chứng rõ ràng, đa dạng mẫu câu và từ nối học thuật.',
            'Sử dụng linh hoạt câu đảo ngữ/phân từ hoàn thành và từ vựng mức B2.',
            'V'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: '1. Language Knowledge (Units 1–5 Global Success 12: Life Stories, Multicultural World, Green Living, Urbanisation, World of Work)',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Ngữ âm – Trọng âm – Ngữ pháp & Từ vựng (Past Continuous, Articles, Relative Clauses, Compound/Complex Sentences)',
            'Nhận biết mạo từ, giới từ, phối hợp thì quá khứ và quy tắc nối mệnh đề quan hệ xác định/không xác định.',
            'Chọn đúng liên từ ghép/phức, cụm động từ (phrasal verbs) và từ vựng chủ đề đa văn hóa – sống xanh – đô thị hóa.',
            'Phân biệt sắc thái nghĩa collocations và cấu trúc nâng cao trong ngữ cảnh thực tế.',
            '',
            'NN'
          ),
        ],
      },
      {
        chapterName: '2. Reading, Cloze & Arrangement (Định hướng đề THPT 2025 – Global Success 12)',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Thông báo/Tờ rơi (Cloze), Sắp xếp đoạn hội thoại/văn bản & Đọc hiểu chuyên sâu',
            'Nhận biết chi tiết thông tin hiển ngôn và điền từ loại, mạo từ, giới từ phù hợp.',
            'Hiểu ý chính đoạn văn, suy đoán nghĩa từ vựng qua ngữ cảnh và đại từ quy chiếu.',
            'Sắp xếp logic hội thoại/email và xác định câu chèn/paraphrase trong bài đọc.',
            'Tổng hợp lập luận hàm ý toàn văn bản học thuật và xác định tiêu đề/kết luận chuẩn xác nhất.',
            'Đ, GT'
          ),
        ],
      },
      {
        chapterName: '3. Writing (Global Success 12 – Kiểm tra định kì)',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Sentence Transformation & Opinion/Problem-Solution Essay (150–180 words)',
            'Chuyển đổi đúng câu phức có liên từ nhượng bộ, mệnh đề quan hệ thay thế cả mệnh đề.',
            'Lập dàn ý rõ ràng với câu chủ đề và các ý triển khai cân đối.',
            'Hoàn chỉnh bài viết 150–180 từ mạch lạc, giàu từ vựng chủ đề nghề nghiệp/đô thị hóa.',
            'Vận dụng ngôn ngữ học thuật C1 và cấu trúc câu đa dạng không lỗi ngữ pháp.',
            'V'
          ),
        ],
      },
    ],
  },
  'Lịch sử': {
    10: [
      {
        chapterName: 'Chủ đề 1–2. Lịch sử – Sử học & Vai trò Sử học; Một số nền văn minh thế giới cổ – trung đại',
        semester: 1,
        units: [
          u(
            'Hiện thực lịch sử vs Nhận thức lịch sử, Sử liệu & Văn minh Ai Cập, Trung Hoa, Ấn Độ, Hy Lạp – La Mã cổ đại',
            'Phân biệt hiện thực lịch sử và nhận thức lịch sử; nêu tên thành tựu tiêu biểu của các nền văn minh cổ – trung đại.',
            'Giải thích ý nghĩa thành tựu chữ viết, khoa học kĩ thuật, tư tưởng đối với sự phát triển nhân loại.',
            'Vận dụng sử liệu đánh giá vai trò của Sử học trong bảo tồn di sản và du lịch bền vững.',
            'Đánh giá sự giao lưu, tiếp biến văn hóa Đông – Tây cổ trung đại.',
            'TH, NT'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 3–5. Các cuộc Cách mạng công nghiệp & Văn minh Đại Việt',
        semester: 2,
        units: [
          u(
            'Cách mạng công nghiệp thời cận/hiện đại & Thành tựu Văn minh Đại Việt – Văn minh các dân tộc trên đất nước VN',
            'Nêu được phát minh cốt lõi qua 4 cuộc CMCN và thành tựu chính trị, kinh tế, văn hóa Đại Việt.',
            'Phân tích tác động hai mặt của CMCN đối với sản xuất và đời sống xã hội; lí giải giá trị Văn minh Đại Việt.',
            'Rút ra bài học thích ứng công nghệ và gìn giữ bản sắc văn hóa dân tộc trong bối cảnh toàn cầu hóa.',
            'Đánh giá đóng góp đặc sắc của văn minh Đại Việt vào tiến trình lịch sử khu vực.',
            'NT, VD'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chủ đề 1–3. Cách mạng tư sản, CNXH (1917–nay) & Quá trình giành độc lập ở Đông Nam Á',
        semester: 1,
        units: [
          u(
            'Cách mạng tư sản cận đại, Sự ra đời Liên Xô – hệ thống XHCN & Đấu tranh giải phóng dân tộc ở Đông Nam Á',
            'Nhận biết mục tiêu, lực lượng lãnh đạo các cuộc CMTS và mốc thành lập Liên Xô, công cuộc cải cách ở Trung Quốc – Việt Nam.',
            'Giải thích tính chất, hạn chế của CMTS và tác động chế độ thực dân đối với Đông Nam Á.',
            'So sánh con đường phát triển khu vực Đông Nam Á và rút ra ý nghĩa lịch sử.',
            'Phân tích tư liệu lịch sử về sự sụp đổ mô hình Đông Âu – Liên Xô và bài học cho CNXH hiện đại.',
            'TH, NT'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 4–6. Chiến tranh bảo vệ Tổ quốc trong lịch sử VN (trước 1945) & Lịch sử Biển Đông',
        semester: 2,
        units: [
          u(
            'Các cuộc kháng chiến chống ngoại xâm tiêu biểu (Bạch Đằng, Tống, Mông-Nguyên, Lam Sơn, Rạch Gầm, Ngọc Hồi) & Chủ quyền Biển Đông',
            'Nêu được mốc thời gian, người chỉ huy, chiến thắng quyết định và các cuộc cải cách của Hồ Quý Ly, Lê Thánh Tông, Minh Mạng.',
            'Phân tích nguyên nhân thắng lợi (nghệ thuật quân sự toàn dân, tiên phát chế nhân, lấy ít địch nhiều) và tầm quan trọng Biển Đông.',
            'Vận dụng bằng chứng lịch sử – pháp lí khẳng định chủ quyền Hoàng Sa, Trường Sa.',
            'Đánh giá bài học đoàn kết dân tộc và kế sách giữ nước từ thời bình hiện nay.',
            'NT, VD'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chủ đề 1–2. Thế giới trong và sau Chiến tranh lạnh & ASEAN: Những chặng đường lịch sử',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–5: Trật tự hai cực I-an-ta, Trật tự thế giới đa cực, Sự hình thành & Phát triển Cộng đồng ASEAN',
            'Nhận biết sự hình thành Trật tự hai cực I-an-ta, vai trò Liên hợp quốc, Tuyên bố Băng Cốc 1967 và 3 trụ cột Cộng đồng ASEAN.',
            'Phân tích nguyên nhân sụp đổ trật tự hai cực, xu thế đa cực và thời cơ – thách thức của Việt Nam khi gia nhập ASEAN.',
            'Đánh giá đóng góp của Việt Nam trong ASEAN và bài học giải quyết hòa bình các xung đột quốc tế.',
            'Phân tích tư liệu gốc nhận xét sự biến chuyển quan hệ quốc tế từ đối đầu sang đối thoại đa phương.',
            'TH, NT'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 3. Cách mạng tháng Tám năm 1945 và Kháng chiến bảo vệ Tổ quốc (1945–1975)',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 6–9: Cách mạng tháng Tám 1945, Kháng chiến chống Pháp (1945–1954), Kháng chiến chống Mỹ (1954–1975) & Bảo vệ biên giới/biển đảo sau 1975',
            'Nêu đúng mốc các chiến dịch Việt Bắc 1947, Biên giới 1950, Điện Biên Phủ 1954, Đồng khởi, Tổng tiến công Mậu Thân 1968 và Chiến dịch Hồ Chí Minh 1975.',
            'Phân tích nghệ thuật chớp thời cơ năm 1945, đường lối kháng chiến toàn dân toàn diện và bước ngoặt ngoại giao Genève 1954 – Paris 1973.',
            'Đánh giá vai trò hậu phương miền Bắc – tiền tuyến miền Nam và bài học phát huy sức mạnh đại đoàn kết.',
            'Đối chiếu tư liệu lịch sử rút ra nét độc đáo của chiến tranh nhân dân Việt Nam.',
            'NT, VD'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 4–6. Công cuộc Đổi mới (1986–nay), Hoạt động đối ngoại VN & Hồ Chí Minh trong lịch sử',
        semester: 2,
        units: [
          u(
            'Bài 10–17: Đường lối Đổi mới từ 1986, Thành tựu hội nhập quốc tế, Đối ngoại VN & Cuộc đời – Sự nghiệp Hồ Chí Minh',
            'Nhận biết nội dung trọng tâm Đại hội VI (1986), chính sách đối ngoại đa phương hóa và mốc hoạt động của Nguyễn Ái Quốc – Hồ Chí Minh.',
            'Giải thích ý nghĩa thành tựu Đổi mới kinh tế – xã hội và vai trò quyết định của Chủ tịch Hồ Chí Minh đối với thắng lợi cách mạng.',
            'Vận dụng bài học Đổi mới và tư tưởng ngoại giao Hồ Chí Minh liên hệ trách nhiệm thế hệ trẻ hiện nay.',
            'Phản biện nhận định lịch sử từ đoạn trích văn kiện Đảng hoặc Di chúc Chủ tịch Hồ Chí Minh.',
            'TH, VD'
          ),
        ],
      },
    ],
  },
  'Địa lý': {
    10: [
      {
        chapterName: 'Phần I. Địa lí tự nhiên đại cương (Bản đồ, Trái Đất, Thạch quyển, Khí quyển, Thủy quyển, Sinh quyển)',
        semester: 1,
        units: [
          u(
            'Phương pháp biểu hiện bản đồ, Hệ quả chuyển động Trái Đất, Nội lực – Ngoại lực, Khí hậu & Thủy quyển',
            'Nhận biết các phương pháp bản đồ, hệ quả chuyển động tự quay/quay quanh Mặt Trời và thành phần các quyển.',
            'Tính giờ khu vực, góc nhập xạ, biên độ nhiệt từ bảng số liệu và giải thích sự phân hóa vành đai khí hậu.',
            'Vận dụng kiến thức tự nhiên giải thích hiện tượng El Nino, triều cường, gió mùa trong sản xuất và đời sống.',
            'Xây dựng nhận xét tổng hợp bảng số liệu biến đổi khí hậu toàn cầu.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Phần II. Địa lí kinh tế – xã hội đại cương',
        semester: 2,
        units: [
          u(
            'Dân cư thế giới, Cơ cấu kinh tế & Địa lí Nông nghiệp – Công nghiệp – Dịch vụ',
            'Nhận biết tỉ suất sinh/tử, gia tăng dân số tự nhiên và nhân tố ảnh hưởng phân bố nông – công nghiệp – dịch vụ.',
            'Tính mật độ dân số, cơ cấu lao động và chọn biểu đồ thích hợp cho bảng số liệu kinh tế – dân cư.',
            'Giải thích xu hướng đô thị hóa, phát triển công nghiệp xanh và giao thông vận tải bền vững.',
            'Đánh giá tác động của cơ cấu dân số già/trẻ đến tăng trưởng kinh tế.',
            'TH, VD'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Phần I. Một số vấn đề về kinh tế – xã hội thế giới & Khu vực Mỹ La-tinh, EU',
        semester: 1,
        units: [
          u(
            'Toàn cầu hóa, Khu vực hóa, An ninh toàn cầu & Địa lí Mỹ La-tinh, Liên minh Châu Âu (EU)',
            'Nhận biết biểu hiện toàn cầu hóa, trụ cột kinh tế – tiền tệ EU và đặc điểm tự nhiên – dân cư Mỹ La-tinh.',
            'Tính cán cân xuất nhập khẩu, tỉ trọng GDP từ bảng số liệu và giải thích vai trò EU trong thương mại thế giới.',
            'Phân tích thách thức phát triển bền vững ở Mỹ La-tinh và cơ hội hợp tác Việt Nam – EU.',
            'Đánh giá mối liên hệ giữa an ninh năng lượng, lương thực và biến động kinh tế khu vực.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Phần II. Địa lí khu vực Đông Nam Á & Một số nền kinh tế lớn (Hoa Kỳ, LB Nga, Nhật Bản, Trung Quốc)',
        semester: 2,
        units: [
          u(
            'Địa lí tự nhiên, dân cư & kinh tế Đông Nam Á, Hoa Kỳ, LB Nga, Nhật Bản, Trung Quốc',
            'Nhận biết thế mạnh tài nguyên, đặc điểm phân bố dân cư và các ngành công nghiệp mũi nhọn của từng quốc gia/khu vực.',
            'Tính tốc độ tăng trưởng, thu nhập bình quân từ bảng số liệu các nước và nhận xét sự chuyển dịch cơ cấu ngành.',
            'Giải thích bài học phát triển kinh tế tri thức (Nhật Bản, Hoa Kỳ) hoặc công nghiệp chế tạo (Trung Quốc) cho Việt Nam.',
            'Tổng hợp nhận xét bảng số liệu đa chỉ tiêu đối chiếu nhiều quốc gia.',
            'TH, VD'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chủ đề 1. Địa lí tự nhiên Việt Nam',
        semester: 1,
        half: 'first',
        units: [
          u(
            'Bài 1–5: Vị trí địa lí, Phạm vi lãnh thổ, Thiên nhiên nhiệt đới ẩm gió mùa & Phân hóa đa dạng thiên nhiên',
            'Nhận biết tọa độ các điểm cực, phạm vi vùng biển VN theo Luật Biển, đặc trưng khí hậu 3 miền và 3 đai cao.',
            'Tính nhiệt độ trung bình năm, cân bằng ẩm, biên độ nhiệt và giải thích sự phân hóa Bắc–Nam, Đông–Tây, theo đai cao.',
            'Vận dụng kiến thức tự nhiên giải thích tác động gió mùa Đông Bắc/Tây Nam và giải pháp phòng chống thiên tai.',
            'Phân tích bảng số liệu nhiệt – ẩm đối chiếu chế độ sông ngòi các trạm khí tượng.',
            'NT, TH'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 2–3. Địa lí Dân cư & Chuyển dịch cơ cấu kinh tế, Địa lí các ngành',
        semester: 1,
        half: 'second',
        units: [
          u(
            'Bài 6–20: Dân số, Lao động – Việc làm, Đô thị hóa & Ngành Nông – Lâm – Thủy sản, Công nghiệp, Dịch vụ',
            'Nhận biết đặc điểm dân cư, tỉ trọng cơ cấu kinh tế theo ngành/thành phần/lãnh thổ và thế mạnh các ngành chủ lực.',
            'Tính mật độ dân số, năng suất cây trồng, tỉ trọng ngành công nghiệp/du lịch và nhận xét biểu đồ – bảng số liệu.',
            'Giải thích xu hướng chuyển dịch công nghiệp xanh, nông nghiệp công nghệ cao và hành lang logistics trọng điểm.',
            'Xử lí số liệu tổng hợp chọn biểu đồ tối ưu và biện giải nguyên nhân chuyển dịch cơ cấu.',
            'TH, VD'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 4. Địa lí các vùng kinh tế & Phát triển kinh tế – An ninh Biển Đông',
        semester: 2,
        units: [
          u(
            'Bài 21–30: Trung du & miền núi Bắc Bộ, ĐB sông Hồng, Bắc Trung Bộ, Duyên hải Nam Trung Bộ, Tây Nguyên, Đông Nam Bộ, ĐBSCL & Biển Đông',
            'Nhận biết thế mạnh đặc trưng từng vùng kinh tế (thủy điện, cây công nghiệp lâu năm, cảng biển, lúa gạo – thủy sản).',
            'Phân tích ý nghĩa phát triển kinh tế gắn với bảo vệ chủ quyền, an ninh Biển Đông và thích ứng xâm nhập mặn ĐBSCL.',
            'Tính toán chỉ số phát triển vùng kinh tế trọng điểm và đề xuất định hướng phát triển bền vững cho vùng.',
            'So sánh chuyên môn hóa sản xuất giữa hai vùng kinh tế qua bảng số liệu tổng hợp.',
            'NT, VD'
          ),
        ],
      },
    ],
  },
  'GDKT & PL': {
    10: [
      {
        chapterName: 'Phần Giáo dục Kinh tế (Chủ đề 1–5)',
        semester: 1,
        units: [
          u(
            'Nền kinh tế & các chủ thể kinh tế, Thị trường – Cơ chế thị trường, Ngân sách nhà nước, Thuế & Tín dụng – Tài chính cá nhân',
            'Nhận biết 4 chủ thể của nền kinh tế, chức năng thị trường, vai trò ngân sách nhà nước, các loại thuế và dịch vụ tín dụng.',
            'Phân biệt chức năng giá cả/điều tiết của thị trường và giải thích quyền, nghĩa vụ nộp thuế của công dân.',
            'Lập kế hoạch chi tiêu cá nhân hợp lí và xử lí tình huống sử dụng thẻ tín dụng/vay vốn an toàn.',
            'Đánh giá tác động điều chỉnh chính sách thuế đến hành vi sản xuất và tiêu dùng.',
            'ĐC, PT'
          ),
        ],
      },
      {
        chapterName: 'Phần Giáo dục Pháp luật (Chủ đề 6–9)',
        semester: 2,
        units: [
          u(
            'Hệ thống chính trị nước CHXHCN Việt Nam, Pháp luật và đời sống & Hiến pháp năm 2013',
            'Nhận biết cấu trúc bộ máy nhà nước (Quốc hội, Chính phủ, Tòa án, VKS), đặc trưng pháp luật và nội dung cơ bản Hiến pháp.',
            'Phân biệt các hình thức thực hiện pháp luật (tuân thủ, thi hành, sử dụng, áp dụng) qua tình huống đời sống.',
            'Vận dụng quy định Hiến pháp 2013 giải quyết tình huống thực hiện quyền con người, quyền và nghĩa vụ công dân.',
            'Đánh giá hành vi vi phạm Hiến pháp và đề xuất phương thức bảo vệ quyền lợi hợp pháp.',
            'ĐC, VD'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Phần Giáo dục Kinh tế (Chủ đề 1–5)',
        semester: 1,
        units: [
          u(
            'Cạnh tranh, Cung – Cầu, Lạm phát, Thất nghiệp, Thị trường lao động & Ý tưởng – Đạo đức kinh doanh, Văn hóa tiêu dùng',
            'Nhận biết khái niệm cạnh tranh lành mạnh/không lành mạnh, quy luật cung–cầu, lạm phát, thất nghiệp và đạo đức kinh doanh.',
            'Phân tích mối quan hệ cung – cầu ảnh hưởng đến giá cả thị trường và tác hại của lạm phát cao/thất nghiệp.',
            'Đánh giá tính khả thi của ý tưởng kinh doanh và xử lí tình huống bảo vệ quyền lợi người tiêu dùng.',
            'Đề xuất giải pháp nâng cao văn hóa tiêu dùng bền vững hoặc thích ứng thị trường việc làm số.',
            'PT, VD'
          ),
        ],
      },
      {
        chapterName: 'Phần Giáo dục Pháp luật (Chủ đề 6–9)',
        semester: 2,
        units: [
          u(
            'Quyền bình đẳng của công dân (trước pháp luật, giữa các dân tộc/tôn giáo, nam nữ) & Quyền dân chủ (bầu cử, khiếu nại, tố cáo)',
            'Nhận biết nội dung quyền bình đẳng, quyền tham gia quản lí nhà nước, bầu cử – ứng cử và khiếu nại – tố cáo.',
            'Phân biệt mục đích, chủ thể và thẩm quyền giải quyết giữa quyền khiếu nại và quyền tố cáo.',
            'Xử lí tình huống bảo vệ quyền bình đẳng công dân, tự do ngôn luận, bất khả xâm phạm thân thể/chỗ ở.',
            'Phân tích đa chiều tình huống pháp lí phức tạp vi phạm nhiều quyền công dân đồng thời.',
            'ĐC, VD'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Phần Giáo dục Kinh tế (Bài 1–8)',
        semester: 1,
        units: [
          u(
            'Tăng trưởng và Phát triển kinh tế, Hội nhập kinh tế quốc tế, Bảo hiểm & An sinh xã hội',
            'Nhận biết các chỉ tiêu GDP, GNI, HDI, loại hình hội nhập kinh tế (song phương, khu vực, toàn cầu) và bảo hiểm bắt buộc/tự nguyện.',
            'Phân biệt tăng trưởng với phát triển bền vững; giải thích vai trò an sinh xã hội và nguyên tắc tham gia bảo hiểm.',
            'Xử lí tình huống lựa chọn gói bảo hiểm phù hợp và đánh giá cơ hội hội nhập quốc tế của doanh nghiệp địa phương.',
            'Phân tích số liệu vĩ mô GDP/HDI/tỉ lệ nghèo để đề xuất kiến nghị phát triển bền vững.',
            'PT, VD'
          ),
          u(
            'Lập kế hoạch kinh doanh, Trách nhiệm xã hội doanh nghiệp & Quản lí thu chi gia đình',
            'Nêu được cấu trúc lập kế hoạch kinh doanh và 4 khía cạnh trách nhiệm xã hội doanh nghiệp (kinh tế, pháp lí, đạo đức, nhân văn).',
            'Phân tích rủi ro tài chính, chi phí và phương án quản lí thu chi gia đình cân đối, có tiết kiệm dự phòng.',
            'Đánh giá hành vi trách nhiệm xã hội của doanh nghiệp và xây dựng kế hoạch kinh doanh quy mô nhỏ.',
            'Xây dựng giải pháp xử lí tình huống khủng hoảng kinh doanh kết hợp tuân thủ pháp luật và đạo đức.',
            'PT, VD'
          ),
        ],
      },
      {
        chapterName: 'Phần Giáo dục Pháp luật (Bài 9–17)',
        semester: 2,
        units: [
          u(
            'Quyền & nghĩa vụ công dân về kinh doanh, nộp thuế, sở hữu tài sản, hôn nhân gia đình, học tập & Một số vấn đề Pháp luật quốc tế',
            'Nhận biết quyền tự do kinh doanh, quyền sở hữu, nghĩa vụ nộp thuế, quy định pháp luật lao động – dân sự và công pháp quốc tế.',
            'Phân tích căn cứ pháp lí đối với vi phạm hợp đồng lao động, quyền tác giả, bình đẳng giới và bảo vệ môi trường.',
            'Xử lí tình huống tranh chấp hợp đồng, quyền thừa kế hoặc nguyên tắc tôn trọng chủ quyền quốc gia (UNCLOS 1982).',
            'Phản biện và đề xuất hướng giải quyết trọn vẹn tình huống pháp lí liên ngành kinh tế – lao động.',
            'ĐC, VD'
          ),
        ],
      },
    ],
  },
  'Công nghệ': {
    10: [
      {
        chapterName: 'Phần I. Thiết kế kĩ thuật & Vẽ kĩ thuật cơ bản (KNTT Công nghệ 10)',
        semester: 1,
        units: [
          u(
            'Công nghệ và Đời sống, Bản vẽ kĩ thuật, Hình chiếu vuông góc, Hình chiếu trục đo & Hình cắt',
            'Nhận biết tiêu chuẩn khổ giấy, tỉ lệ, nét vẽ, vị trí các hình chiếu vuông góc và quy ước bản vẽ cơ khí/xây dựng.',
            'Đọc được hình chiếu vuông góc đơn giản của vật thể và phân biệt hình cắt toàn phần/bán phần.',
            'Vẽ hình chiếu vuông góc vật thể đơn giản hoặc đọc bản vẽ chi tiết ren, lắp ghép.',
            'Xác định đúng hình dạng không gian phức tạp từ 2 hình chiếu cho trước.',
            'NT, GT'
          ),
        ],
      },
      {
        chapterName: 'Phần II. Thiết kế kĩ thuật',
        semester: 2,
        units: [
          u(
            'Quy trình thiết kế kĩ thuật, Thiết kế sản phẩm thân thiện môi trường & Thử nghiệm đánh giá',
            'Trình bày đúng 5 bước cơ bản của quy trình thiết kế kĩ thuật và các yếu tố ảnh hưởng đến thiết kế.',
            'Lựa chọn vật liệu, công cụ chế tạo và lập tiêu chí đánh giá sản phẩm kĩ thuật.',
            'Đề xuất giải pháp cải tiến thiết kế sản phẩm cơ khí/điện gia dụng tiết kiệm năng lượng.',
            'Phân tích đa tiêu chí (giá thành, độ bền, sinh thái) để hoàn thiện bản thiết kế tối ưu.',
            'TK, ĐG'
          ),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chủ đề 1–3. Vật liệu cơ khí & Gia công cơ khí (KNTT Công nghệ 11)',
        semester: 1,
        units: [
          u(
            'Cơ khí chế tạo, Vật liệu kim loại – phi kim, Đúc, Hàn & Gia công cắt gọt tiện/phay/khoan',
            'Nhận biết tính chất cơ bản của gang, thép, vật liệu composite và nguyên lí gia công đúc, hàn, tiện.',
            'Lựa chọn đúng vật liệu cơ khí và phương pháp gia công phù hợp yêu cầu kĩ thuật chi tiết máy.',
            'Phân tích quy trình công nghệ chế tạo chi tiết trục/bánh răng đơn giản và an toàn lao động cơ khí.',
            'So sánh đánh giá ưu nhược điểm phương án gia công CNC và gia công truyền thống.',
            'NT, SD'
          ),
        ],
      },
      {
        chapterName: 'Chủ đề 4–5. Động cơ đốt trong & Ô tô',
        semester: 2,
        units: [
          u(
            'Nguyên lí động cơ đốt trong 4 kì, Hệ thống nhiên liệu/bôi trơn/làm mát & Truyền lực ô tô',
            'Nhận biết cấu tạo cơ cấu trục khuỷu thanh truyền, chu trình 4 kì (nạp, nén, nổ, xả) và hệ thống an toàn ô tô.',
            'Giải thích sự phối hợp hoạt động của hệ thống bôi trơn, làm mát bằng chất lỏng và hộp số truyền lực.',
            'Chẩn đoán nguyên nhân hư hỏng thông thường của động cơ và vận dụng quy tắc bảo dưỡng định kì.',
            'Phân tích hiệu suất nhiệt và xu hướng xe điện/hybrid bảo vệ môi trường.',
            'NT, ĐG'
          ),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Phần I. Kĩ thuật điện (KNTT Công nghệ 12 – Công nghệ Điện – Điện tử)',
        semester: 1,
        units: [
          u(
            'Bài 1–10: Hệ thống điện quốc gia, Mạch điện xoay chiều ba pha, Mạng điện sinh hoạt & An toàn – Tiết kiệm điện',
            'Nhận biết vai trò các nhà máy điện, lưới điện truyền tải/phân phối, cách nối sao/tam giác mạch ba pha và thiết bị bảo vệ aptomat.',
            'Tính điện áp dây/điện áp pha ($U_d = \\sqrt{3}U_p$, $U_d = U_p$), công suất tiêu thụ và chọn dây dẫn – aptomat phù hợp phụ tải gia đình.',
            'Thiết kế sơ đồ mạng điện trong nhà an toàn và tính tiền điện sinh hoạt, đề xuất biện pháp tiết kiệm điện.',
            'Phân tích sự cố quá tải/ngắn mạch và cân bằng pha trong mạch điện ba pha tải đối xứng.',
            'NT, SD'
          ),
        ],
      },
      {
        chapterName: 'Phần II. Kĩ thuật điện tử (Linh kiện, Khuếch đại & Vi điều khiển)',
        semester: 2,
        units: [
          u(
            'Bài 11–25: Điện trở – Tụ điện – Diode – Transistor, Cổng logic cơ bản, Op-Amp & Bo mạch lập trình vi điều khiển',
            'Nhận biết kí hiệu, công dụng diode chỉnh lưu, transistor BJT, cổng logic (AND, OR, NOT, NAND) và cấu trúc vi điều khiển.',
            'Đọc trị số vòng màu điện trở, lập bảng chân lí mạch cổng logic tổ hợp và tính hệ số khuếch đại đảo/không đảo của Op-Amp.',
            'Thiết kế mạch cảnh báo đơn giản dùng cảm biến – vi điều khiển Arduino/ESP trong thực tiễn.',
            'Phân tích hàm logic tổ hợp rút gọn và thiết kế mạch tự động hóa đóng ngắt relay theo ngưỡng cảm biến.',
            'TK, SD'
          ),
        ],
      },
    ],
  },
};

function resolveGradeChaptersForSubject(subject: ExamSubject, grade: number): KnttChapterCurriculum[] {
  const subjMap = KNTT_CURRICULUM_BY_SUBJECT[subject] || {};
  if (subjMap[grade] && subjMap[grade]!.length > 0) {
    return subjMap[grade]!;
  }
  // THCS (6-9) cho các môn KHTN/XH học xuyên suốt hoặc chưa tách lớp chi tiết -> map về khung gần nhất của đúng môn học và ghi đúng Khối
  const availableGrades = Object.keys(subjMap)
    .map(Number)
    .sort((a, b) => a - b);
  if (availableGrades.length === 0) return [];
  const nearest = availableGrades.reduce((best, g) =>
    Math.abs(g - grade) < Math.abs(best - grade) ? g : best
  );
  return subjMap[nearest]!.map((ch) => ({
    ...ch,
    chapterName: ch.chapterName.replace(/Lớp\s*\d+/gi, `Lớp ${grade}`),
  }));
}

function normalizeKeywordText(input: string): string {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

/**
 * Lấy danh sách chủ đề / chương & bài học chuẩn CT GDPT 2018 — bộ SGK Kết nối tri thức
 * khớp đúng Môn học, Khối lớp, Kỳ kiểm tra và trọng tâm trong mô tả của giáo viên (nếu có).
 */
export function getKnttCurriculumChapters(params: {
  subject: ExamSubject;
  grade: number;
  examType: string;
  promptText?: string;
}): KnttChapterCurriculum[] {
  const allForGrade = resolveGradeChaptersForSubject(params.subject, params.grade);
  if (allForGrade.length === 0) return [];

  const lowerType = (params.examType || '').toLowerCase();
  const isMock = /thi\s*thử|ôn\s*tập/i.test(lowerType);
  const isHk2 = /hk2|học\s*k[ìỳ]\s*2|k[ìỳ]\s*2|ck2|gk2/i.test(lowerType);
  const isMidTerm = /giữa/i.test(lowerType);

  let scoped: KnttChapterCurriculum[];
  if (isMock) {
    scoped = allForGrade;
  } else if (isHk2) {
    const sem2 = allForGrade.filter((c) => c.semester === 2);
    scoped = sem2.length > 0 ? sem2 : allForGrade;
    if (isMidTerm) {
      const firstHalf = scoped.filter((c) => c.half !== 'second');
      if (firstHalf.length > 0) scoped = firstHalf;
    }
  } else {
    const sem1 = allForGrade.filter((c) => c.semester === 1);
    scoped = sem1.length > 0 ? sem1 : allForGrade;
    if (isMidTerm) {
      const firstHalf = scoped.filter((c) => c.half !== 'second');
      if (firstHalf.length > 0) scoped = firstHalf;
    }
  }

  // Nếu giáo viên nêu rõ trọng tâm chương/bài trong prompt (VD: "Dãy số - Cấp số cộng - Cấp số nhân và Giới hạn"),
  // lọc và ưu tiên đúng các chương khớp từ khóa thay vì lấy tràn lan các chương khác!
  const normPrompt = normalizeKeywordText(params.promptText || '');
  if (normPrompt.length >= 8) {
    const scored = allForGrade.map((ch) => {
      const hay = normalizeKeywordText(
        `${ch.chapterName} ${ch.units.map((x) => x.unitName).join(' ')}`
      );
      const tokens = hay
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !['bai', 'chuong', 'chu', 'de', 'mon', 'lop', 'cac', 'cua', 'voi', 'trong', 'mot', 'nhung'].includes(w));
      const uniqueTokens = Array.from(new Set(tokens));
      let hits = 0;
      for (const tok of uniqueTokens) {
        if (normPrompt.includes(tok)) hits += 1;
      }
      // Bonus nếu cụm tên chương/bài xuất hiện trực tiếp
      const inScoped = scoped.includes(ch);
      return { ch, hits, inScoped };
    });

    const strongMatches = scored.filter((s) => s.hits >= 2);
    if (strongMatches.length >= 1) {
      const sorted = strongMatches
        .sort((a, b) => b.hits - a.hits || (b.inScoped ? 1 : 0) - (a.inScoped ? 1 : 0))
        .map((s) => s.ch);
      return sorted;
    }
  }

  return scoped;
}

/**
 * Tạo khối tham chiếu chương trình SGK Kết nối tri thức để chèn trực tiếp vào prompt AI lập Ma trận & Đặc tả.
 */
export function formatKnttCurriculumPromptReference(params: {
  subject: ExamSubject;
  grade: number;
  examType: string;
  promptText?: string;
}): string {
  const chapters = getKnttCurriculumChapters(params);
  if (chapters.length === 0) return '';

  const lines = chapters.map((ch, idx) => {
    const unitLines = ch.units
      .map(
        (unit) =>
          `   * ${unit.unitName} (NL: ${unit.competencyCodes || 'chuẩn môn'})\n     - Biết: ${unit.bietYccd}\n     - Hiểu: ${unit.hieuYccd}\n     - Vận dụng: ${unit.vandungYccd}${
            unit.vandungCaoYccd ? `\n     - Vận dụng cao: ${unit.vandungCaoYccd}` : ''
          }`
      )
      .join('\n');
    return `${idx + 1}. ${ch.chapterName}\n${unitLines}`;
  });

  return `TÀI LIỆU CHUẨN BẮT BUỘC — CT GDPT 2018 (BỘ SGK KẾT NỐI TRI THỨC VỚI CUỘC SỐNG) · MÔN ${params.subject.toUpperCase()} LỚP ${params.grade} · KỲ "${params.examType}":\n${lines.join('\n')}\n=> YÊU CẦU: Chỉ sử dụng đúng tên chương, bài học, đơn vị kiến thức và Yêu cầu cần đạt chuẩn KNTT nêu trên (tuyệt đối KHÔNG lấy nhầm chương trình cũ 2006 hay chương trình lớp/môn khác).`;
}

/**
 * Tách các bài học / mảng kiến thức con khi unitName gộp nhiều bài (VD: "Bài 5–7: Dãy số, Cấp số cộng và Cấp số nhân").
 * Bảo vệ các cụm từ chuyên môn có dấu phẩy nội tại để không cắt gãy tên bài học.
 */
const PROTECTED_PHRASES = [
  'Khảo sát, vẽ đồ thị',
  'Giá trị lớn nhất, giá trị nhỏ nhất',
  'giá trị lớn nhất, giá trị nhỏ nhất',
  'Phương trình, bất phương trình',
  'phương trình, bất phương trình',
  'cộng, trừ, nhân, chia',
  'Cộng, trừ, nhân, chia',
  'giao điểm, giao tuyến',
  'Góc, Khoảng cách',
  'Đơn điệu, Cực trị',
];

export function splitKnttCompoundUnitTopics(unitName: string): string[] {
  let cleaned = String(unitName || '')
    .replace(/^\s*(?:Bài|Chủ đề|Chương)\s*\d+(?:\s*[-–—]\s*\d+)?\s*[:.]\s*/i, '')
    .replace(/\(\s*Bài\s*\d+(?:\s*[-–—]\s*\d+)?\s*\)\s*$/i, '')
    .replace(/\(\s*Chương\s*[IVXLC]+\s*\)\s*$/i, '')
    .trim();
  if (!cleaned) return [];

  const placeholders: Array<{ key: string; value: string }> = [];
  PROTECTED_PHRASES.forEach((phrase, idx) => {
    if (cleaned.includes(phrase)) {
      const key = `__KEEP_${idx}__`;
      cleaned = cleaned.split(phrase).join(key);
      placeholders.push({ key, value: phrase });
    }
  });

  const restore = (s: string) => {
    let out = s;
    for (const p of placeholders) {
      out = out.split(p.key).join(p.value);
    }
    return out.trim();
  };

  const rawParts = cleaned
    .split(/\s*(?:,|;|&|\svà\s)\s*/i)
    .map(restore)
    .filter((p) => p.length >= 4);
  if (rawParts.length <= 1) return [];
  return Array.from(new Set(rawParts));
}

export interface SelectableKnttLesson {
  id: string;
  title: string;
  sourceUnitName: string;
  chapterName: string;
  bietYccd: string;
  hieuYccd: string;
  vandungYccd: string;
  vandungCaoYccd: string;
}

/**
 * Mở rộng danh sách các bài học có thể tick chọn (1, 2, 3... hoặc tất cả bài) trong một Chương SGK.
 */
export function getSelectableKnttLessonsInChapter(
  chapter?: KnttChapterCurriculum | null
): SelectableKnttLesson[] {
  if (!chapter || !Array.isArray(chapter.units)) return [];
  const items: SelectableKnttLesson[] = [];
  const seen = new Set<string>();

  for (const unit of chapter.units) {
    const subs = splitKnttCompoundUnitTopics(unit.unitName);
    if (subs.length >= 2) {
      for (const sub of subs) {
        const norm = normalizeKeywordText(sub);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        items.push({
          id: `${items.length + 1}_${norm.slice(0, 24)}`,
          title: sub,
          sourceUnitName: unit.unitName,
          chapterName: chapter.chapterName,
          bietYccd: unit.bietYccd,
          hieuYccd: unit.hieuYccd,
          vandungYccd: unit.vandungYccd,
          vandungCaoYccd: unit.vandungCaoYccd,
        });
      }
    } else {
      const norm = normalizeKeywordText(unit.unitName);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      items.push({
        id: `${items.length + 1}_${norm.slice(0, 24)}`,
        title: unit.unitName,
        sourceUnitName: unit.unitName,
        chapterName: chapter.chapterName,
        bietYccd: unit.bietYccd,
        hieuYccd: unit.hieuYccd,
        vandungYccd: unit.vandungYccd,
        vandungCaoYccd: unit.vandungCaoYccd,
      });
    }
  }

  return items;
}

/**
 * Tra cứu và khóa phạm vi cho 1 bài, nhiều bài (2, 3...), hoặc TOÀN BỘ các bài trong một Chương SGK KNTT 2018.
 */
export function formatSingleKnttUnitPromptReference(params: {
  subject: ExamSubject;
  grade: number;
  chapterName?: string;
  lessonName?: string;
  lessonNames?: string[];
  allLessonsInChapter?: boolean;
  knowledgeFocus?: string;
  unitDetails?: {
    bietYccd?: string;
    hieuYccd?: string;
    vandungYccd?: string;
    vandungCaoYccd?: string;
  };
}): {
  matchedChapterName: string;
  matchedUnit: KnttUnitCurriculum | null;
  resolvedLessonTitle: string;
  selectedLessonTitles: string[];
  siblingUnitNames: string[];
  isFullChapter: boolean;
  promptBlock: string;
} {
  const allForGrade = resolveGradeChaptersForSubject(params.subject, params.grade);
  const requestedList = Array.from(
    new Set(
      [
        ...(Array.isArray(params.lessonNames) ? params.lessonNames : []),
        ...(params.lessonName ? [params.lessonName] : []),
      ]
        .map((s) => String(s || '').trim())
        .filter(Boolean)
    )
  );
  const cleanReqLesson = requestedList[0] || '';
  const normTargetLesson = normalizeKeywordText(cleanReqLesson);
  const normTargetChapter = normalizeKeywordText(params.chapterName || '');
  const cleanFocus = (params.knowledgeFocus || '').trim();
  const normFocus = normalizeKeywordText(cleanFocus);

  let matchedChapter: KnttChapterCurriculum | null = null;
  let matchedUnit: KnttUnitCurriculum | null = null;

  if (allForGrade.length > 0 && normTargetChapter) {
    matchedChapter =
      allForGrade.find((c) => normalizeKeywordText(c.chapterName) === normTargetChapter) ||
      allForGrade.find((c) => {
        const nc = normalizeKeywordText(c.chapterName);
        return nc.includes(normTargetChapter) || normTargetChapter.includes(nc);
      }) ||
      null;
  }

  if (allForGrade.length > 0 && normTargetLesson) {
    const orderedChapters = matchedChapter
      ? [matchedChapter, ...allForGrade.filter((c) => c !== matchedChapter)]
      : allForGrade;

    for (const ch of orderedChapters) {
      const exact = ch.units.find(
        (unit) => normalizeKeywordText(unit.unitName) === normTargetLesson
      );
      if (exact) {
        matchedChapter = ch;
        matchedUnit = exact;
        break;
      }
    }

    if (!matchedUnit) {
      for (const ch of orderedChapters) {
        const partial = ch.units.find((unit) => {
          const normU = normalizeKeywordText(unit.unitName);
          return normU.includes(normTargetLesson) || normTargetLesson.includes(normU);
        });
        if (partial) {
          matchedChapter = ch;
          matchedUnit = partial;
          break;
        }
      }
    }
  }

  const chapterLabel =
    matchedChapter?.chapterName || params.chapterName?.trim() || 'Chương theo lựa chọn giáo viên';

  const chapterLessons = getSelectableKnttLessonsInChapter(matchedChapter);
  const effectiveSelectedTitles =
    params.allLessonsInChapter && chapterLessons.length > 0
      ? chapterLessons.map((l) => l.title)
      : requestedList.length > 0
      ? requestedList
      : matchedUnit
      ? [matchedUnit.unitName]
      : ['Bài học theo lựa chọn giáo viên'];

  const isMultiLesson = effectiveSelectedTitles.length > 1;
  const isFullChapter =
    Boolean(params.allLessonsInChapter) ||
    (chapterLessons.length > 0 &&
      chapterLessons.every((cl) =>
        effectiveSelectedTitles.some((st) => {
          const nst = normalizeKeywordText(st);
          const ncl = normalizeKeywordText(cl.title);
          return nst === ncl || ncl.includes(nst) || nst.includes(ncl);
        })
      ));

  const matchedNorm = normalizeKeywordText(matchedUnit?.unitName || '');
  const requestedIsNarrowerSubLesson =
    !isMultiLesson &&
    Boolean(cleanReqLesson && matchedUnit) &&
    matchedNorm !== normTargetLesson &&
    matchedNorm.includes(normTargetLesson);

  const resolvedLessonTitle = isMultiLesson
    ? effectiveSelectedTitles.join(' + ')
    : requestedIsNarrowerSubLesson
    ? cleanReqLesson
    : matchedUnit?.unitName || cleanReqLesson || 'Bài học theo lựa chọn giáo viên';

  // Tổng hợp YCCĐ cho toàn bộ các bài đang được chọn trong chương
  const matchedUnitsForSelected = matchedChapter
    ? matchedChapter.units.filter((unit) => {
        const nu = normalizeKeywordText(unit.unitName);
        return effectiveSelectedTitles.some((st) => {
          const nst = normalizeKeywordText(st);
          return nu === nst || nu.includes(nst) || nst.includes(nu);
        });
      })
    : [];

  const combinedUnits =
    matchedUnitsForSelected.length > 0
      ? matchedUnitsForSelected
      : matchedUnit
      ? [matchedUnit]
      : [];

  const biet = (
    params.unitDetails?.bietYccd ||
    combinedUnits.map((u) => u.bietYccd).filter(Boolean).join(' ')
  ).trim();
  const hieu = (
    params.unitDetails?.hieuYccd ||
    combinedUnits.map((u) => u.hieuYccd).filter(Boolean).join(' ')
  ).trim();
  const vandung = (
    params.unitDetails?.vandungYccd ||
    combinedUnits.map((u) => u.vandungYccd).filter(Boolean).join(' ')
  ).trim();
  const vandungCao = (
    params.unitDetails?.vandungCaoYccd ||
    combinedUnits.map((u) => u.vandungCaoYccd).filter(Boolean).join(' ')
  ).trim();

  // Danh sách các bài TRONG CÙNG CHƯƠNG nhưng KHÔNG nằm trong các bài giáo viên chọn
  const siblingSet = new Set<string>();
  if (!isFullChapter && matchedChapter) {
    const selectedNorms = new Set(effectiveSelectedTitles.map(normalizeKeywordText));
    const focusOrSelected = [...effectiveSelectedTitles, ...(cleanFocus ? [cleanFocus] : [])].map(
      normalizeKeywordText
    );

    for (const cl of chapterLessons) {
      const ncl = normalizeKeywordText(cl.title);
      const isChosen =
        selectedNorms.has(ncl) ||
        focusOrSelected.some((fs) => fs && (fs.includes(ncl) || ncl.includes(fs)));
      if (!isChosen) {
        siblingSet.add(cl.title);
      }
    }

    // Fallback kiểm tra thêm ở mức unitName nếu unitName chưa có trong chapterLessons
    if (matchedUnit) {
      const compoundSubs = splitKnttCompoundUnitTopics(matchedUnit.unitName);
      const activeSelectorNorm =
        normFocus || (!isMultiLesson && requestedIsNarrowerSubLesson ? normTargetLesson : '');
      if (compoundSubs.length > 1 && (activeSelectorNorm || isMultiLesson)) {
        for (const sub of compoundSubs) {
          const ns = normalizeKeywordText(sub);
          const inSelected = focusOrSelected.some((fs) => fs && (fs.includes(ns) || ns.includes(fs)));
          if (!inSelected) {
            siblingSet.add(sub);
          }
        }
      }
    }
  }

  const siblingUnitNames = Array.from(siblingSet);
  const otherChapters = allForGrade
    .map((c) => c.chapterName)
    .filter((name) => name !== chapterLabel);

  const yccdLines = [
    biet ? `  + Nhận biết (Biết): ${biet}` : '',
    hieu ? `  + Thông hiểu (Hiểu): ${hieu}` : '',
    vandung ? `  + Vận dụng: ${vandung}` : '',
    vandungCao ? `  + Vận dụng cao: ${vandungCao}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const promptBlock = [
    `PHẠM VI BÀI HỌC ĐƯỢC PHÉP RA ĐỀ (CT GDPT 2018 — SGK KẾT NỐI TRI THỨC · ${params.subject.toUpperCase()} LỚP ${params.grade}):`,
    `- Chương: ${chapterLabel}`,
    isFullChapter
      ? `- Chế độ: TOÀN BỘ CÁC BÀI TRONG CHƯƠNG NÀY (${effectiveSelectedTitles.length} bài: ${effectiveSelectedTitles.join(', ')}). Phân bổ câu hỏi đều qua tất cả các bài trong chương.`
      : isMultiLesson
      ? `- CÁC BÀI HỌC ĐƯỢC CHỌN (${effectiveSelectedTitles.length} bài): ${effectiveSelectedTitles.join(' | ')}.\n  => YÊU CẦU: Phân bổ câu hỏi CÂN ĐỐI trên cả ${effectiveSelectedTitles.length} bài này và ghi rõ tên bài ở "knowledge_point".`
      : `- Bài học DUY NHẤT BẮT BUỘC: ${resolvedLessonTitle}`,
    cleanFocus ? `- TRỌNG TÂM PHẦN KIẾN THỨC CỤ THỂ: "${cleanFocus}"` : '',
    yccdLines
      ? `- Yêu cầu cần đạt tham chiếu (chỉ dùng nội dung thuộc đúng bài/phần đã chọn ở trên):\n${yccdLines}`
      : '',
    siblingUnitNames.length > 0
      ? `- PHẠM VI LOẠI TRỪ (TUYỆT ĐỐI KHÔNG lấy câu hỏi thuộc các bài/phần KHÔNG được chọn này): ${siblingUnitNames.join('; ')}`
      : '',
    otherChapters.length > 0
      ? `- KHÔNG lấy câu hỏi từ các chương khác: ${otherChapters.slice(0, 6).join('; ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    matchedChapterName: chapterLabel,
    matchedUnit,
    resolvedLessonTitle,
    selectedLessonTitles: effectiveSelectedTitles,
    siblingUnitNames,
    isFullChapter,
    promptBlock,
  };
}
