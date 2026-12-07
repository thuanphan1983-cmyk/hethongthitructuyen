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

export type GradeCurriculumMap = Partial<Record<number, KnttChapterCurriculum[]>>;

export const KNTT_CURRICULUM_BY_SUBJECT: Record<ExamSubject, GradeCurriculumMap> = {
  'Toán học': {
    6: [
      {
        chapterName: 'Chương I. Tập hợp các số tự nhiên',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Tập hợp', 'Nhận biết tập hợp, phần tử thuộc hay không thuộc tập hợp và hai cách cho tập hợp.', 'Viết được tập hợp bằng cách liệt kê phần tử và chỉ ra tính chất đặc trưng.', 'Vận dụng tập hợp biểu diễn các nhóm đối tượng trong tình huống thực tế.', '', 'TD, GT'),
          u('Bài 2: Cách ghi số tự nhiên', 'Nhận biết cấu tạo thập phân của số tự nhiên và các chữ số La Mã cơ bản.', 'Đọc, viết số tự nhiên trong hệ thập phân và chuyển đổi các số La Mã từ 1 đến 30.', 'Vận dụng cấu tạo số giải bài toán tìm chữ số thỏa mãn điều kiện.', '', 'TD, GT'),
          u('Bài 3: Thứ tự trong tập hợp các số tự nhiên', 'Nhận biết thứ tự các số tự nhiên và kí hiệu <, >, ≤, ≥ trên tia số.', 'So sánh hai số tự nhiên và sắp xếp dãy số theo thứ tự tăng/giảm.', 'Tìm các số tự nhiên thỏa mãn điều kiện bất đẳng thức trong thực tiễn.', '', 'TD, GQ'),
          u('Bài 4: Phép cộng và phép trừ số tự nhiên', 'Nhận biết tính chất giao hoán, kết hợp của phép cộng và điều kiện thực hiện phép trừ.', 'Thực hiện cộng, trừ số tự nhiên và tính nhẩm hợp lí dựa vào tính chất phép cộng.', 'Giải bài toán thực tế về tính tổng tiền, quãng đường, tìm x.', '', 'GQ, CC'),
          u('Bài 5: Phép nhân và phép chia số tự nhiên', 'Nhận biết tính chất phép nhân, phép chia hết và phép chia có dư.', 'Thực hiện phép nhân, phép chia hết/có dư và vận dụng tính chất phân phối.', 'Giải bài toán thực tế tính số xe, số hộp cần dùng với phép chia có dư.', '', 'GQ, MH'),
          u('Bài 6: Lũy thừa với số mũ tự nhiên', 'Nhận biết cơ số, số mũ, lũy thừa bậc n và công thức nhân/chia hai lũy thừa cùng cơ số.', 'Viết gọn tích bằng lũy thừa và tính giá trị biểu thức chứa lũy thừa.', 'Tìm số mũ tự nhiên hoặc chứng minh chữ số tận cùng của lũy thừa.', 'Tính tổng dãy lũy thừa theo quy luật.', 'TD, GQ'),
          u('Bài 7: Thứ tự thực hiện các phép tính', 'Nhận biết quy ước thứ tự thực hiện phép tính đối với biểu thức không ngoặc và có ngoặc.', 'Tính đúng giá trị biểu thức số học có lũy thừa và dấu ngoặc (), [], {}.', 'Giải toán tìm x nhiều bước và lập biểu thức tính toán thực tế.', '', 'GQ, CC'),
        ],
      },
      {
        chapterName: 'Chương II. Tính chia hết trong tập hợp các số tự nhiên',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 8: Quan hệ chia hết và tính chất', 'Nhận biết khái niệm ước, bội và tính chất chia hết của một tổng.', 'Tìm ước, bội của một số và xét tính chia hết của tổng/hiệu không cần tính giá trị.', 'Giải bài toán tìm x sao cho biểu thức chia hết cho một số cho trước.', '', 'TD, GQ'),
          u('Bài 9: Dấu hiệu chia hết', 'Phát biểu dấu hiệu chia hết cho 2, 3, 5 và 9.', 'Nhận diện và điền chữ số thích hợp để số tự nhiên chia hết cho 2, 3, 5, 9.', 'Tìm số thỏa mãn đồng thời nhiều điều kiện chia hết trong bài toán thực tế.', '', 'TD, GQ'),
          u('Bài 10: Số nguyên tố', 'Nhận biết định nghĩa số nguyên tố và hợp số.', 'Phân biệt số nguyên tố – hợp số và phân tích một hợp số ra thừa số nguyên tố.', 'Vận dụng phân tích thừa số nguyên tố để tìm ước hoặc chứng minh hợp số.', '', 'TD, GQ'),
          u('Bài 11: Ước chung. Ước chung lớn nhất', 'Nhận biết khái niệm ước chung, ước chung lớn nhất (ƯCLN) và hai số nguyên tố cùng nhau.', 'Tìm ƯCLN và ước chung của hai hay nhiều số; rút gọn phân số bằng ƯCLN.', 'Giải bài toán chia đều phần thưởng, chia nhóm, cắt giấy thành các phần bằng nhau lớn nhất.', 'Tìm số tự nhiên khi biết số dư và điều kiện ƯCLN.', 'GQ, MH'),
          u('Bài 12: Bội chung. Bội chung nhỏ nhất', 'Nhận biết khái niệm bội chung và bội chung nhỏ nhất (BCNN).', 'Tìm BCNN và bội chung của hai hay ba số; quy đồng mẫu số bằng BCNN.', 'Giải bài toán chu kì gặp nhau, xếp hàng, số học sinh thỏa mãn điều kiện chia hết.', 'Giải bài toán tìm số có điều kiện chia có dư tổng hợp.', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương III. Số nguyên',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 13: Tập hợp các số nguyên', 'Nhận biết số nguyên âm, tập hợp Z, số đối và thứ tự trên trục số.', 'Biểu diễn số nguyên trên trục số và so sánh hai số nguyên.', 'Diễn tả các đại lượng nhiệt độ, độ cao dưới mực nước biển, nợ/có bằng số nguyên.', '', 'TD, GT'),
          u('Bài 14: Phép cộng và phép trừ số nguyên', 'Nhận biết quy tắc cộng hai số nguyên cùng dấu, khác dấu và quy tắc trừ hai số nguyên.', 'Thực hiện phép cộng, trừ số nguyên và vận dụng tính chất giao hoán, kết hợp tính hợp lí.', 'Tính chênh lệch nhiệt độ, độ cao, số dư tài khoản trong bài toán thực tiễn.', '', 'GQ, CC'),
          u('Bài 15: Quy tắc dấu ngoặc', 'Phát biểu quy tắc bỏ dấu ngoặc có dấu + hoặc dấu − đằng trước.', 'Áp dụng quy tắc dấu ngoặc để tính nhanh tổng đại số nhiều số hạng.', 'Biến đổi biểu thức tìm số nguyên x thỏa mãn đẳng thức chứa ngoặc.', '', 'TD, GQ'),
          u('Bài 16: Phép nhân số nguyên', 'Nhận biết quy tắc nhân hai số nguyên cùng dấu và hai số nguyên khác dấu.', 'Thực hiện phép nhân số nguyên và áp dụng tính chất phân phối tính giá trị biểu thức.', 'Vận dụng phép nhân số nguyên giải bài toán chi tiêu, nhiệt độ giảm đều theo giờ.', '', 'GQ, CC'),
          u('Bài 17: Phép chia hết. Ước và bội của một số nguyên', 'Nhận biết phép chia hết, ước và bội trong tập hợp số nguyên Z.', 'Tìm tất cả các ước nguyên và một số bội của một số nguyên cho trước.', 'Tìm số nguyên x thỏa mãn điều kiện chia hết của biểu thức đại số đơn giản.', 'Tìm cặp số nguyên thỏa mãn phương trình tích dạng (x - a)(y - b) = k.', 'TD, GQ'),
        ],
      },
      {
        chapterName: 'Chương IV. Một số hình phẳng trong thực tiễn',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 18: Hình tam giác đều. Hình vuông. Hình lục giác đều', 'Nhận biết đặc điểm cạnh, góc của tam giác đều, hình vuông và lục giác đều.', 'Mô tả được cấu tạo và vẽ bằng thước, compa, ê ke các hình cơ bản.', 'Nhận dạng hình phẳng đối xứng đều trong kiến trúc và tự nhiên.', '', 'TD, CC'),
          u('Bài 19: Hình chữ nhật. Hình thoi. Hình bình hành. Hình thang cân', 'Nhận biết các yếu tố cạnh, góc, đường chéo của hình chữ nhật, hình thoi, hình bình hành, hình thang cân.', 'Phân biệt được tính chất đặc trưng và vẽ được các tứ giác bằng dụng cụ học tập.', 'Vận dụng tính chất đường chéo/cạnh giải quyết bài toán gấp giấy, đo đạc đơn giản.', '', 'TD, CC'),
          u('Bài 20: Chu vi và diện tích của một số tứ giác đã học', 'Nhận biết công thức tính chu vi, diện tích hình vuông, hình chữ nhật, hình thang, hình bình hành, hình thoi.', 'Tính được chu vi và diện tích các tứ giác khi biết số đo kích thước.', 'Giải bài toán thực tế tính diện tích sân vườn, số viên gạch lát nền, chi phí làm rào.', 'Phân chia hình phức hợp tính diện tích phần còn lại tối ưu vật liệu.', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương V. Tính đối xứng của hình phẳng trong tự nhiên',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 21: Hình có trục đối xứng', 'Nhận biết khái niệm hình có trục đối xứng và chỉ ra trục đối xứng của hình đơn giản.', 'Xác định số trục đối xứng của tam giác đều, hình vuông, hình thoi, hình tròn, chữ cái.', 'Gấp, cắt hoặc vẽ tiếp nửa còn lại của hình qua trục đối xứng cho trước.', '', 'TD, GT'),
          u('Bài 22: Hình có tâm đối xứng', 'Nhận biết khái niệm hình có tâm đối xứng và điểm đối xứng.', 'Nhận diện các hình có tâm đối xứng như hình bình hành, hình chữ nhật, hình thoi, hình lục giác đều.', 'Vận dụng tính đối xứng giải thích cấu tạo họa tiết trang trí và chữ số trong thực tế.', '', 'TD, GT'),
        ],
      },
      {
        chapterName: 'Chương VI. Phân số',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 23: Mở rộng phân số. Phân số bằng nhau', 'Nhận biết phân số với tử và mẫu là số nguyên, phân số tối giản và tính chất cơ bản của phân số.', 'Rút gọn phân số và nhận biết hai phân số bằng nhau.', 'Tìm số nguyên x thỏa mãn điều kiện bằng nhau của hai phân số.', '', 'TD, GQ'),
          u('Bài 24: So sánh phân số. Hỗn số dương', 'Nhận biết cách quy đồng mẫu nhiều phân số và cấu tạo hỗn số dương.', 'So sánh các phân số âm/dương và đổi qua lại giữa phân số lớn hơn 1 với hỗn số.', 'Sắp xếp các số đo phân số theo thứ tự trong bài toán thực tiễn.', '', 'TD, GQ'),
          u('Bài 25: Phép cộng và phép trừ phân số', 'Nhận biết quy tắc cộng, trừ phân số, số đối và tính chất phép cộng phân số.', 'Thực hiện phép cộng, trừ phân số và hỗn số, tính hợp lí biểu thức nhiều số hạng.', 'Giải bài toán thực tế về phần công việc chung, phần quãng đường còn lại.', '', 'GQ, CC'),
          u('Bài 26: Phép nhân và phép chia phân số', 'Nhận biết quy tắc nhân, chia phân số và khái niệm số nghịch đảo.', 'Thực hiện phép nhân, chia phân số, hỗn số và tính giá trị biểu thức phân số.', 'Tính tổng dãy phân số viết theo quy luật sai phân.', 'Chứng minh bất đẳng thức dãy phân số đơn giản.', 'TD, GQ'),
          u('Bài 27: Hai bài toán về phân số', 'Nhận biết quy tắc tìm giá trị phân số của một số cho trước và tìm một số biết giá trị phân số của nó.', 'Tính được phần trăm/phân số của đại lượng hoặc ngược lại trong một bước.', 'Giải bài toán thực tế nhiều bước về số học sinh giỏi/khá hoặc lượng hàng còn lại.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương VII. Số thập phân',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 28: Số thập phân', 'Nhận biết số thập phân âm, phân số thập phân và số đối của số thập phân.', 'Đọc, viết, đổi giữa phân số thập phân và số thập phân; so sánh hai số thập phân.', 'Sắp xếp nhiệt độ/chiều cao âm dương biểu diễn bằng số thập phân.', '', 'TD, GT'),
          u('Bài 29: Tính toán với số thập phân', 'Nhận biết quy tắc cộng, trừ, nhân, chia số thập phân âm và dương.', 'Thực hiện đúng bốn phép tính và tính nhẩm hợp lí với số thập phân.', 'Giải bài toán thực tế tính hóa đơn, cân nặng, vận tốc dạng thập phân.', '', 'GQ, CC'),
          u('Bài 30: Làm tròn và ước lượng', 'Nhận biết quy tắc làm tròn số thập phân đến hàng phần mười, phần trăm, hàng đơn vị.', 'Làm tròn số thập phân theo yêu cầu độ chính xác cho trước.', 'Ước lượng nhanh kết quả phép tính trong mua sắm thực tế.', '', 'TD, MH'),
          u('Bài 31: Một số bài toán về tỉ số và tỉ số phần trăm', 'Nhận biết công thức tính tỉ số và tỉ số phần trăm của hai đại lượng.', 'Tính được tỉ số phần trăm và đổi giữa phân số, số thập phân, phần trăm.', 'Giải bài toán giảm giá, khuyến mãi, lãi suất tiết kiệm và tỉ lệ trên bản đồ.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương VIII. Những hình học cơ bản',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 32: Điểm và đường thẳng', 'Nhận biết điểm thuộc/không thuộc đường thẳng, ba điểm thẳng hàng và đường thẳng cắt/song song.', 'Đọc tên và chỉ ra các đường thẳng cắt nhau, song song, bộ ba điểm thẳng hàng trên hình.', 'Xác định số đường thẳng đi qua các cặp điểm cho trước.', '', 'TD, GT'),
          u('Bài 33: Điểm nằm giữa hai điểm. Tia', 'Nhận biết khái niệm điểm nằm giữa, tia và hai tia đối nhau, trùng nhau.', 'Nhận diện điểm nằm giữa và phân biệt hai tia đối nhau trên hình vẽ.', 'Áp dụng quan hệ nằm giữa nhận xét vị trí các điểm trên một đường thẳng.', '', 'TD, GT'),
          u('Bài 34: Đoạn thẳng. Độ dài đoạn thẳng', 'Nhận biết đoạn thẳng và tính chất cộng độ dài đoạn thẳng khi điểm nằm giữa.', 'Tính độ dài đoạn thẳng còn lại khi biết tổng độ dài và vị trí điểm nằm giữa.', 'Giải bài toán thực tế đo khoảng cách giữa các điểm dọc theo tuyến đường thẳng.', '', 'GQ, CC'),
          u('Bài 35: Trung điểm của đoạn thẳng', 'Nhận biết định nghĩa trung điểm của đoạn thẳng.', 'Tính độ dài nửa đoạn thẳng và chứng tỏ một điểm là trung điểm khi thỏa điều kiện.', 'Giải bài toán nhiều trung điểm liên tiếp trên đoạn thẳng.', '', 'TD, GQ'),
          u('Bài 36: Góc', 'Nhận biết đỉnh, cạnh của góc, góc bẹt và điểm nằm trong góc.', 'Đọc, viết kí hiệu góc và đếm số góc tạo thành từ các tia chung gốc.', 'Ứng dụng đếm số góc giữa hai kim đồng hồ tại các mốc giờ.', '', 'TD, GT'),
          u('Bài 37: Số đo góc', 'Nhận biết góc nhọn, góc vuông, góc tù, góc bẹt và đơn vị đo góc (độ).', 'Đọc số đo góc bằng thước đo góc và phân loại góc theo số đo.', 'So sánh và nhận biết góc tạo bởi kim đồng hồ ở các thời điểm cụ thể.', '', 'TD, CC'),
        ],
      },
      {
        chapterName: 'Chương IX. Dữ liệu và xác suất thực nghiệm',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 38: Dữ liệu và thu thập dữ liệu', 'Nhận biết khái niệm dữ liệu số liệu và dữ liệu không phải là số.', 'Phân loại dữ liệu thu thập và nhận diện giá trị không hợp lí trong bảng dữ liệu.', 'Thu thập, phân nhóm dữ liệu khảo sát trong lớp học.', '', 'GT, TD'),
          u('Bài 39: Bảng thống kê và biểu đồ tranh', 'Nhận biết cách lập bảng thống kê và kí hiệu biểu tượng trong biểu đồ tranh.', 'Đọc thông tin, tổng số lượng và so sánh từ bảng thống kê, biểu đồ tranh.', 'Vẽ hoặc hoàn thiện bảng thống kê, biểu đồ tranh từ dữ liệu thực tế.', '', 'GT, MH'),
          u('Bài 40: Biểu đồ cột', 'Nhận biết các thành phần trục ngang, trục đứng và chiều cao cột trên biểu đồ cột.', 'Đọc số liệu, tìm giá trị lớn nhất/nhỏ nhất và tính tỉ lệ từ biểu đồ cột.', 'Biểu diễn bảng thống kê bằng biểu đồ cột và rút ra nhận xét thực tế.', '', 'GT, MH'),
          u('Bài 41: Biểu đồ cột kép', 'Nhận biết mục đích sử dụng biểu đồ cột kép để so sánh hai nhóm đối tượng.', 'Đọc và tính chênh lệch giữa hai dãy số liệu trên biểu đồ cột kép.', 'Nhận xét xu hướng thay đổi và so sánh hai nhóm dữ liệu thực tiễn.', '', 'GT, MH'),
          u('Bài 42: Kết quả có thể và sự kiện trong trò chơi, thí nghiệm', 'Nhận biết tập hợp các kết quả có thể và khái niệm sự kiện chắc chắn/không thể/có thể.', 'Liệt kê đầy đủ các kết quả có thể khi tung đồng xu, xúc xắc hoặc rút thẻ.', 'Phân loại sự kiện xảy ra hay không trong một phép thử thực tế.', '', 'TD, GT'),
          u('Bài 43: Xác suất thực nghiệm', 'Nhận biết công thức tính xác suất thực nghiệm của một sự kiện qua số lần lặp.', 'Tính xác suất thực nghiệm từ bảng kết quả trò chơi tung xúc xắc, đồng xu.', 'Dự đoán tần suất xuất hiện khi thực hiện phép thử với số lần lớn.', '', 'GQ, MH'),
        ],
      },
    ],
    7: [
      {
        chapterName: 'Chương I. Số hữu tỉ',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Tập hợp các số hữu tỉ', 'Nhận biết số hữu tỉ, kí hiệu Q, số đối và cách biểu diễn trên trục số.', 'Biểu diễn số hữu tỉ trên trục số và so sánh hai số hữu tỉ bất kì.', 'Sắp xếp số liệu âm dương dạng phân số/thập phân trong thực tế.', '', 'TD, GT'),
          u('Bài 2: Cộng, trừ, nhân, chia số hữu tỉ', 'Nhận biết quy tắc bốn phép tính và tính chất phép cộng, nhân số hữu tỉ.', 'Thực hiện thành thạo cộng, trừ, nhân, chia và tính hợp lí biểu thức số hữu tỉ.', 'Giải bài toán tìm x và toán thực tế có dữ kiện phân số, thập phân.', '', 'GQ, CC'),
          u('Bài 3: Lũy thừa với số mũ tự nhiên của một số hữu tỉ', 'Nhận biết công thức lũy thừa của tích, thương, lũy thừa của lũy thừa.', 'Tính giá trị và rút gọn biểu thức chứa lũy thừa số hữu tỉ.', 'Giải phương trình tìm x ở số mũ hoặc cơ số.', 'So sánh hai lũy thừa số hữu tỉ lớn.', 'TD, GQ'),
          u('Bài 4: Thứ tự thực hiện các phép tính. Quy tắc chuyển vế', 'Phát biểu quy tắc dấu ngoặc, quy tắc chuyển vế và thứ tự tính toán trong Q.', 'Vận dụng quy tắc chuyển vế và tính chất phép tính để giải toán tìm x nhanh gọn.', 'Giải quyết bài toán thực tế lập phép tính đa bước với số hữu tỉ.', '', 'GQ, CC'),
        ],
      },
      {
        chapterName: 'Chương II. Số thực',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 5: Làm quen với số thập phân vô hạn tuần hoàn', 'Nhận biết số thập phân hữu hạn, vô hạn tuần hoàn và quy tắc làm tròn số.', 'Đổi phân số tối giản sang số thập phân và xác định chu kì tuần hoàn.', 'Làm tròn và ước lượng kết quả trong các phép đo thực tế.', '', 'TD, GT'),
          u('Bài 6: Số vô tỉ. Căn bậc hai số học', 'Nhận biết số vô tỉ và định nghĩa căn bậc hai số học của số không âm.', 'Tính căn bậc hai số học của số chính phương và ước lượng căn bậc hai.', 'Tính cạnh hình vuông hoặc bán kính hình tròn khi biết diện tích.', '', 'TD, GQ'),
          u('Bài 7: Tập hợp các số thực', 'Nhận biết tập hợp số thực R, giá trị tuyệt đối của số thực và trục số thực.', 'So sánh các số thực, tính giá trị tuyệt đối và làm tròn với độ chính xác d.', 'Tìm x chứa dấu giá trị tuyệt đối hoặc rút gọn biểu thức số thực.', '', 'TD, GQ'),
        ],
      },
      {
        chapterName: 'Chương III. Góc và đường thẳng song song',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 8: Góc ở vị trí đặc biệt. Tia phân giác của một góc', 'Nhận biết hai góc kề bù, hai góc đối đỉnh và định nghĩa tia phân giác.', 'Tính số đo góc dựa vào tính chất kề bù, đối đỉnh và tia phân giác.', 'Vận dụng tính chất hai góc đối đỉnh/kề bù tìm góc chưa biết trên hình phức hợp.', '', 'TD, GQ'),
          u('Bài 9: Hai đường thẳng song song và dấu hiệu nhận biết', 'Nhận biết cặp góc so le trong, đồng vị và dấu hiệu nhận biết hai đường thẳng song song.', 'Tính góc và chứng minh hai đường thẳng song song qua góc so le trong/đồng vị bằng nhau.', 'Nhận biết tính song song trong thiết kế kỹ thuật đơn giản.', '', 'TD, GQ'),
          u('Bài 10: Tiên đề Euclid. Tính chất của hai đường thẳng song song', 'Phát biểu tiên đề Euclid và tính chất của hai đường thẳng song song.', 'Vận dụng tính chất hai đường thẳng song song để tính số đo góc liên quan.', 'Chứng minh đường thẳng vuông góc/song song kết hợp nhiều tính chất.', '', 'TD, GQ'),
          u('Bài 11: Định lí và chứng minh định lí', 'Nhận biết giả thiết, kết luận của định lí và khái niệm chứng minh định lí.', 'Phát biểu định lí dưới dạng "Nếu... thì..." và viết giả thiết – kết luận.', 'Trình bày chứng minh một định lí hình học ngắn gọn, logic.', '', 'GT, TD'),
        ],
      },
      {
        chapterName: 'Chương IV. Tam giác bằng nhau',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 12: Tổng các góc trong một tam giác', 'Phát biểu định lí tổng ba góc của tam giác và khái niệm góc ngoài tam giác.', 'Tính số đo góc còn lại trong tam giác khi biết hai góc hoặc tỉ lệ góc.', 'Vận dụng định lí góc ngoài để suy luận so sánh góc trong hình học.', '', 'TD, GQ'),
          u('Bài 13: Hai tam giác bằng nhau. Trường hợp bằng nhau thứ nhất của tam giác', 'Nhận biết định nghĩa hai tam giác bằng nhau và trường hợp cạnh-cạnh-cạnh (c.c.c).', 'Viết đúng thứ tự đỉnh hai tam giác bằng nhau và chứng minh hai tam giác bằng nhau (c.c.c).', 'Chứng minh hai góc hoặc hai đoạn thẳng bằng nhau qua c.c.c.', '', 'TD, GQ'),
          u('Bài 14: Trường hợp bằng nhau thứ hai và thứ ba của tam giác', 'Phát biểu trường hợp cạnh-góc-cạnh (c.g.c) và góc-cạnh-góc (g.c.g).', 'Nhận diện và chứng minh hai tam giác bằng nhau theo c.g.c hoặc g.c.g.', 'Ứng dụng đo khoảng cách giữa hai điểm bị ngăn cách bởi vật cản thực tế.', '', 'GQ, MH'),
          u('Bài 15: Các trường hợp bằng nhau của tam giác vuông', 'Nhận biết bốn trường hợp bằng nhau của tam giác vuông (gồm cạnh huyền – góc nhọn, cạnh huyền – cạnh góc vuông).', 'Chọn đúng tiêu chuẩn và chứng minh hai tam giác vuông bằng nhau.', 'Chứng minh tia phân giác, trung điểm, đường cao trong bài toán hình tổng hợp.', '', 'TD, GQ'),
          u('Bài 16: Tam giác cân. Đường trung trực của đoạn thẳng', 'Nhận biết định nghĩa, tính chất tam giác cân, tam giác đều và đường trung trực đoạn thẳng.', 'Tính góc ở đáy/góc ở đỉnh của tam giác cân và nhận diện điểm nằm trên đường trung trực.', 'Chứng minh tam giác cân và bài toán cách đều đoạn thẳng thực tế.', 'Bài toán vẽ đường phụ chứng minh tam giác đều/cân.', 'TD, GQ'),
        ],
      },
      {
        chapterName: 'Chương V. Thu thập và biểu diễn dữ liệu',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 17: Thu thập và phân loại dữ liệu', 'Phân biệt dữ liệu định tính và dữ liệu định lượng, tính đại diện của mẫu.', 'Đánh giá tính hợp lí của dữ liệu thống kê theo tiêu chí cho trước.', 'Thiết kế bảng hỏi thu thập dữ liệu lớp học hợp lí.', '', 'GT, TD'),
          u('Bài 18: Biểu đồ hình quạt tròn', 'Nhận biết các yếu tố trên biểu đồ hình quạt tròn (tỉ lệ %, hình quạt).', 'Đọc số liệu phần trăm, tính giá trị thành phần từ biểu đồ hình quạt tròn.', 'Phân tích cơ cấu và so sánh tỉ trọng các nhóm qua biểu đồ quạt.', '', 'GT, MH'),
          u('Bài 19: Biểu đồ đoạn thẳng', 'Nhận biết biểu đồ đoạn thẳng dùng biểu diễn sự thay đổi đại lượng theo thời gian.', 'Đọc giá trị tại các mốc thời gian và xác định mức tăng/giảm lớn nhất.', 'Vẽ biểu đồ đoạn thẳng và phân tích xu hướng nhiệt độ/doanh thu thực tế.', '', 'GT, MH'),
        ],
      },
      {
        chapterName: 'Chương VI. Tỉ lệ thức và đại lượng tỉ lệ',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 20: Tỉ lệ thức', 'Nhận biết định nghĩa tỉ lệ thức và tính chất nhân chéo ad = bc.', 'Lập các tỉ lệ thức từ đẳng thức tích và tìm x trong tỉ lệ thức.', 'Giải thích tỉ lệ xích hoặc pha chế theo tỉ lệ đơn giản.', '', 'TD, GQ'),
          u('Bài 21: Tính chất của dãy tỉ số bằng nhau', 'Nhận biết tính chất của dãy tỉ số bằng nhau.', 'Tìm hai hay ba số x, y, z biết tỉ lệ và tổng hoặc hiệu của chúng.', 'Giải bài toán thực tế chia số cây trồng, số quyển vở theo tỉ lệ lớp.', 'Tìm x, y, z khi điều kiện chứa bình phương hoặc tích.', 'GQ, MH'),
          u('Bài 22: Đại lượng tỉ lệ thuận', 'Nhận biết công thức y = kx và tính chất của hai đại lượng tỉ lệ thuận.', 'Xác định hệ số tỉ lệ k và tính giá trị tương ứng.', 'Giải bài toán thực tế về khối lượng, quãng đường, tiền công tỉ lệ thuận.', '', 'GQ, MH'),
          u('Bài 23: Đại lượng tỉ lệ nghịch', 'Nhận biết công thức y = a/x và tính chất tích không đổi của đại lượng tỉ lệ nghịch.', 'Xác định hệ số tỉ lệ nghịch và hoàn thành bảng giá trị.', 'Giải bài toán số công nhân – thời gian hoàn thành, số vòng quay bánh răng.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương VII. Biểu thức đại số và đa thức một biến',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 24: Biểu thức đại số', 'Nhận biết biểu thức số và biểu thức đại số.', 'Viết biểu thức đại số diễn tả chu vi, diện tích hoặc bài toán có chữ; tính giá trị biểu thức.', 'Lập biểu thức biểu diễn chi phí/lợi nhuận theo biến thực tế.', '', 'TD, MH'),
          u('Bài 25: Đa thức một biến', 'Nhận biết đơn thức, đa thức một biến, bậc, hệ số cao nhất, hệ số tự do và nghiệm đa thức.', 'Thu gọn, sắp xếp đa thức một biến và kiểm tra một số có là nghiệm không.', 'Tìm hệ số hoặc nghiệm của đa thức một biến bậc 1–2.', '', 'TD, GQ'),
          u('Bài 26: Phép cộng và phép trừ đa thức một biến', 'Nhận biết quy tắc cộng, trừ hai đa thức một biến theo hàng ngang hoặc cột dọc.', 'Thực hiện cộng, trừ hai đa thức một biến và tìm đa thức P(x) + Q(x), P(x) - Q(x).', 'Tìm đa thức chưa biết M(x) khi biết tổng hoặc hiệu với đa thức khác.', '', 'GQ, CC'),
          u('Bài 27: Phép nhân đa thức một biến', 'Nhận biết quy tắc nhân đơn thức với đa thức và nhân hai đa thức một biến.', 'Thực hiện phép nhân đa thức một biến và thu gọn biểu thức.', 'Chứng minh giá trị biểu thức đại số không phụ thuộc vào biến x.', '', 'TD, GQ'),
          u('Bài 28: Phép chia đa thức một biến', 'Nhận biết phép chia hết và phép chia có dư của hai đa thức một biến.', 'Thực hiện chia đa thức đã sắp xếp cho đa thức một biến bậc nhất hoặc bậc hai.', 'Tìm tham số a để đa thức P(x) chia hết cho đa thức (x - b).', 'Tìm x nguyên để giá trị đa thức chia hết cho nhị thức bậc nhất.', 'TD, GQ'),
        ],
      },
      {
        chapterName: 'Chương VIII. Làm quen với biến cố và xác suất của biến cố',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 29: Làm quen với biến cố', 'Phân biệt biến cố chắc chắn, biến cố không thể và biến cố ngẫu nhiên.', 'Nhận diện tính chất chắc chắn/không thể/ngẫu nhiên của sự kiện trong trò chơi thực tế.', 'Lấy ví dụ và liệt kê kết quả thuận lợi của một biến cố đơn giản.', '', 'TD, GT'),
          u('Bài 30: Làm quen với xác suất của biến cố', 'Nhận biết khái niệm xác suất của biến cố đồng khả năng, biến cố chắc chắn (P=1) và không thể (P=0).', 'Tính xác suất của các biến cố đơn giản khi gieo xúc xắc hoặc rút thẻ.', 'Giải bài toán xác suất trò chơi vòng quay may mắn, bốc thăm thực tế.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương IX. Quan hệ giữa các yếu tố trong một tam giác',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 31: Quan hệ giữa góc và cạnh đối diện trong một tam giác', 'Phát biểu định lí so sánh cạnh đối diện với góc lớn hơn và ngược lại.', 'So sánh các cạnh khi biết số đo góc và so sánh các góc khi biết độ dài ba cạnh.', 'Vận dụng so sánh đoạn thẳng trong bài toán hình nhiều tam giác.', '', 'TD, GQ'),
          u('Bài 32: Quan hệ giữa đường vuông góc và đường xiên', 'Nhận biết đường vuông góc, đường xiên và tính chất đường vuông góc ngắn nhất.', 'So sánh độ dài đường vuông góc và các đường xiên kẻ từ một điểm tới đường thẳng.', 'Giải thích bài toán đường đi ngắn nhất từ điểm tới bờ sông/đường thẳng.', '', 'TD, MH'),
          u('Bài 33: Quan hệ giữa ba cạnh của một tam giác', 'Phát biểu bất đẳng thức tam giác và hệ quả hiệu hai cạnh.', 'Kiểm tra bộ ba độ dài có lập thành một tam giác được không.', 'Tìm độ dài nguyên cạnh thứ ba và ước lượng khoảng cách thực tế giữa ba vị trí.', '', 'TD, GQ'),
          u('Bài 34: Sự đồng quy của ba đường trung tuyến, ba đường phân giác trong một tam giác', 'Nhận biết định nghĩa trọng tâm, tính chất 2/3 của trung tuyến và tính chất ba đường phân giác.', 'Tính độ dài đoạn thẳng liên quan trọng tâm và chứng minh điểm cách đều ba cạnh tam giác.', 'Chứng minh hai đoạn bằng nhau hoặc đẳng thức tỉ số nhờ tính chất trọng tâm.', '', 'TD, GQ'),
          u('Bài 35: Sự đồng quy của ba đường trung trực, ba đường cao trong một tam giác', 'Nhận biết tâm đường tròn ngoại tiếp (giao ba trung trực) và trực tâm (giao ba đường cao).', 'Xác định vị trí trực tâm, giao ba trung trực trong tam giác nhọn, vuông, tù.', 'Ứng dụng tìm điểm đặt trạm phát sóng/giếng nước cách đều ba đỉnh tam giác thực tế.', 'Chứng minh ba điểm thẳng hàng hoặc vuông góc dùng tính chất trực tâm.', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương X. Một số hình khối trong thực tiễn',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 36: Hình hộp chữ nhật và hình lập phương', 'Nhận biết số mặt, cạnh, đỉnh, công thức diện tích xung quanh và thể tích hình hộp chữ nhật, lập phương.', 'Tính diện tích xung quanh, diện tích toàn phần và thể tích khi biết kích thước.', 'Giải bài toán thực tế sơn tường, đổ nước bể cá hình hộp chữ nhật.', '', 'GQ, MH'),
          u('Bài 37: Hình lăng trụ đứng tam giác và hình lăng trụ đứng tứ giác', 'Nhận biết mặt đáy, mặt bên, chiều cao và công thức Sxq, V của hình lăng trụ đứng.', 'Tính diện tích xung quanh và thể tích lăng trụ đứng đáy tam giác vuông/hình thang.', 'Giải bài toán thực tế lều trại, bục gỗ, mương dẫn nước hình lăng trụ đứng.', '', 'GQ, MH'),
        ],
      },
    ],
    8: [
      {
        chapterName: 'Chương I. Đa thức',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Đơn thức', 'Nhận biết đơn thức, đơn thức thu gọn, hệ số, phần biến và bậc của đơn thức.', 'Thu gọn đơn thức và nhận biết các đơn thức đồng dạng.', 'Cộng, trừ các đơn thức đồng dạng và tính giá trị tại giá trị biến.', '', 'TD, GQ'),
          u('Bài 2: Đa thức', 'Nhận biết đa thức nhiều biến, hạng tử và bậc của đa thức.', 'Thu gọn đa thức nhiều biến và xác định bậc sau thu gọn.', 'Tính giá trị đa thức nhiều biến gắn biểu thức chu vi/diện tích.', '', 'TD, GQ'),
          u('Bài 3: Phép cộng và phép trừ đa thức', 'Nhận biết quy tắc cộng, trừ hai đa thức nhiều biến.', 'Thực hiện cộng, trừ hai đa thức nhiều biến chính xác.', 'Tìm đa thức ẩn khi biết tổng hoặc hiệu hai đa thức.', '', 'GQ, CC'),
          u('Bài 4: Phép nhân đa thức', 'Nhận biết quy tắc nhân đơn thức với đa thức và nhân đa thức với đa thức.', 'Thực hiện phép nhân đa thức nhiều biến và rút gọn kết quả.', 'Chứng minh đẳng thức hoặc giá trị biểu thức không phụ thuộc vào biến.', '', 'TD, GQ'),
          u('Bài 5: Phép chia đa thức cho đơn thức', 'Nhận biết điều kiện đơn thức A chia hết cho đơn thức B và quy tắc chia đa thức cho đơn thức.', 'Thực hiện phép chia đa thức cho đơn thức và kiểm tra tính chia hết.', 'Rút gọn biểu thức kết hợp phép chia đa thức tìm giá trị.', '', 'GQ, CC'),
        ],
      },
      {
        chapterName: 'Chương II. Hằng đẳng thức đáng nhớ và ứng dụng',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 6: Hiệu hai bình phương. Bình phương của một tổng hay một hiệu', 'Nhận biết ba hằng đẳng thức bình phương đầu tiên.', 'Khai triển và viết ngược thành bình phương tổng/hiệu hoặc hiệu hai bình phương.', 'Tính nhanh, rút gọn biểu thức và tìm GTNN/GTLN tam thức bậc hai.', 'Chứng minh bất đẳng thức bằng tổng các bình phương.', 'TD, GQ'),
          u('Bài 7: Lập phương của một tổng. Lập phương của một hiệu', 'Nhận biết công thức lập phương của một tổng và lập phương của một hiệu.', 'Khai triển biểu thức lập phương và đưa biểu thức về dạng lập phương một tổng/hiệu.', 'Tính giá trị biểu thức số hoặc giải phương trình quy về lập phương.', '', 'TD, GQ'),
          u('Bài 8: Tổng và hiệu hai lập phương', 'Nhận biết công thức tổng hai lập phương và hiệu hai lập phương.', 'Vận dụng tách tích hoặc thu gọn biểu thức dạng a³ ± b³.', 'Rút gọn biểu thức phối hợp cả 7 hằng đẳng thức đáng nhớ.', '', 'TD, GQ'),
          u('Bài 9: Phân tích đa thức thành nhân tử', 'Nhận biết ba phương pháp phân tích đa thức thành nhân tử cơ bản.', 'Phân tích đa thức thành nhân tử bằng đặt nhân tử chung, hằng đẳng thức, nhóm hạng tử.', 'Giải phương trình tích và chứng minh chia hết của biểu thức số nguyên.', 'Phối hợp tách hạng tử, thêm bớt để phân tích đa thức bậc cao.', 'GQ, TD'),
        ],
      },
      {
        chapterName: 'Chương III. Tứ giác',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 10: Tứ giác', 'Nhận biết tứ giác lồi và định lí tổng bốn góc trong một tứ giác.', 'Tính số đo góc còn lại của tứ giác khi biết ba góc hoặc tỉ lệ góc.', 'Vận dụng tính chất góc tứ giác trong chứng minh hình học.', '', 'TD, GQ'),
          u('Bài 11: Hình thang cân', 'Nhận biết định nghĩa, tính chất và dấu hiệu nhận biết hình thang, hình thang cân.', 'Tính góc/cạnh và chứng minh một tứ giác là hình thang cân.', 'Vận dụng hình thang cân trong bài toán kết cấu cầu/mái nhà.', '', 'TD, GQ'),
          u('Bài 12: Hình bình hành', 'Nhận biết định nghĩa, tính chất và năm dấu hiệu nhận biết hình bình hành.', 'Chứng minh tứ giác là hình bình hành và tính cạnh, góc tương ứng.', 'Ứng dụng hình bình hành chứng minh hai đường thẳng song song hoặc đồng quy.', '', 'TD, GQ'),
          u('Bài 13: Hình chữ nhật', 'Nhận biết định nghĩa, tính chất hai đường chéo và dấu hiệu nhận biết hình chữ nhật.', 'Chứng minh hình chữ nhật và áp dụng định lí trung tuyến ứng với cạnh huyền.', 'Tính độ dài đoạn thẳng trong tam giác vuông và chứng minh vuông góc.', '', 'TD, GQ'),
          u('Bài 14: Hình thoi và hình vuông', 'Nhận biết định nghĩa, tính chất và dấu hiệu nhận biết hình thoi, hình vuông.', 'Chứng minh tứ giác là hình thoi, hình vuông và tính diện tích/chu vi.', 'Tìm điều kiện của hình ban đầu để tứ giác nội tiếp trở thành hình thoi hoặc hình vuông.', '', 'TD, GQ'),
        ],
      },
      {
        chapterName: 'Chương IV. Định lí Thalès',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 15: Định lí Thalès trong tam giác', 'Phát biểu định lí Thalès thuận, đảo và hệ quả định lí Thalès.', 'Tính độ dài đoạn thẳng và chứng minh song song bằng định lí Thalès đảo.', 'Ứng dụng hệ quả Thalès đo gián tiếp chiều rộng sông hoặc chiều cao vật.', '', 'GQ, MH'),
          u('Bài 16: Đường trung bình của tam giác', 'Nhận biết định nghĩa và tính chất đường trung bình của tam giác.', 'Tính độ dài cạnh và chứng minh song song nhờ đường trung bình tam giác.', 'Vận dụng đường trung bình chứng minh hình bình hành hoặc ba điểm thẳng hàng.', '', 'TD, GQ'),
          u('Bài 17: Tính chất đường phân giác của tam giác', 'Phát biểu định lí tính chất đường phân giác trong của tam giác.', 'Tính tỉ số hoặc độ dài hai đoạn thẳng trên cạnh đối diện do tia phân giác chia ra.', 'Kết hợp tính chất phân giác và định lí Thalès giải bài toán tỉ số diện tích.', '', 'TD, GQ'),
        ],
      },
      {
        chapterName: 'Chương V. Dữ liệu và biểu đồ',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 18: Thu thập và phân loại dữ liệu', 'Nhận biết phương pháp thu thập dữ liệu trực tiếp/gián tiếp và phân loại dữ liệu liên tục/rời rạc.', 'Phân loại dãy dữ liệu và phát hiện số liệu không hợp lí.', 'Lựa chọn phương pháp thu thập phù hợp cho mục đích khảo sát thực tế.', '', 'GT, TD'),
          u('Bài 19: Biểu diễn dữ liệu bằng bảng, biểu đồ', 'Nhận biết loại biểu đồ phù hợp với từng kiểu dữ liệu (tròn, cột, đoạn thẳng).', 'Đọc và chuyển đổi số liệu giữa bảng thống kê và biểu đồ tương ứng.', 'Phát hiện lỗi sai hoặc biểu diễn gây hiểu lầm trên biểu đồ.', '', 'GT, MH'),
          u('Bài 20: Phân tích số liệu thống kê dựa vào biểu đồ', 'Nhận biết mối liên hệ và xu hướng biến thiên thể hiện trên biểu đồ.', 'Tính tỉ lệ tăng trưởng, hiệu số hoặc tỉ trọng giữa các nhóm từ biểu đồ.', 'Đưa ra nhận xét và dự báo hợp lí dựa vào số liệu thống kê thực tiễn.', '', 'GT, MH'),
        ],
      },
      {
        chapterName: 'Chương VI. Phân thức đại số',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 21: Phân thức đại số', 'Nhận biết phân thức đại số, hai phân thức bằng nhau và điều kiện xác định của phân thức.', 'Tìm điều kiện xác định và tính giá trị phân thức tại giá trị hợp lệ của biến.', 'Tìm x để phân thức nhận giá trị cho trước.', '', 'TD, GQ'),
          u('Bài 22: Tính chất cơ bản của phân thức đại số', 'Nhận biết tính chất nhân/chia tử và mẫu với cùng đa thức khác 0, quy tắc đổi dấu.', 'Rút gọn phân thức và quy đồng mẫu nhiều phân thức đại số.', 'Rút gọn biểu thức chứa phân thức phức hợp và kiểm tra điều kiện.', '', 'TD, GQ'),
          u('Bài 23: Phép cộng và phép trừ phân thức đại số', 'Nhận biết quy tắc cộng, trừ phân thức cùng mẫu và khác mẫu.', 'Thực hiện phép cộng, trừ các phân thức đại số và rút gọn kết quả.', 'Rút gọn biểu thức đại số tổng hợp và tìm giá trị nguyên của biến x.', '', 'GQ, CC'),
          u('Bài 24: Phép nhân và phép chia phân thức đại số', 'Nhận biết quy tắc nhân, chia phân thức và phân thức nghịch đảo.', 'Thực hiện phép nhân, chia và tính giá trị biểu thức phân thức phức hợp.', 'Giải bài toán thực tế viết biểu thức năng suất, thời gian dưới dạng phân thức.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương VII. Phương trình bậc nhất và hàm số bậc nhất',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 25: Phương trình bậc nhất một ẩn', 'Nhận biết phương trình bậc nhất ax + b = 0 (a ≠ 0) và hai quy tắc biến đổi phương trình.', 'Giải thành thạo phương trình bậc nhất một ẩn và phương trình đưa được về dạng ax + b = 0.', 'Tìm tham số m để phương trình nhận x0 làm nghiệm hoặc vô nghiệm.', '', 'GQ, CC'),
          u('Bài 26: Giải bài toán bằng cách lập phương trình', 'Nhận biết các bước giải bài toán thực tế bằng lập phương trình bậc nhất một ẩn.', 'Chọn ẩn, đặt điều kiện và biểu diễn các đại lượng liên quan qua ẩn.', 'Giải bài toán chuyển động, năng suất, tỉ lệ phần trăm, tiền lãi thực tế.', '', 'MH, GQ'),
          u('Bài 27: Khái niệm hàm số và đồ thị của hàm số', 'Nhận biết khái niệm hàm số, giá trị f(x0) và mặt phẳng tọa độ Oxy.', 'Xác định tọa độ điểm trên Oxy và vẽ điểm/kiểm tra điểm thuộc đồ thị hàm số.', 'Đọc giá trị từ đồ thị nhiệt độ/quãng đường theo thời gian.', '', 'TD, GT'),
          u('Bài 28: Hàm số bậc nhất và đồ thị của hàm số bậc nhất', 'Nhận biết hàm số bậc nhất y = ax + b (a ≠ 0) và dạng đồ thị là đường thẳng.', 'Vẽ đồ thị hàm số y = ax + b bằng hai giao điểm với trục tọa độ.', 'Lập công thức hàm số bậc nhất mô tả chi phí taxi, cước điện thoại, mực nước.', '', 'MH, GQ'),
          u('Bài 29: Hệ số góc của đường thẳng', 'Nhận biết hệ số góc a và điều kiện hai đường thẳng song song, trùng, cắt nhau.', 'Xác định hai đường thẳng song song/cắt nhau và viết phương trình đường thẳng qua hệ số góc.', 'Tìm tham số để hai đường thẳng cắt nhau tại điểm thỏa điều kiện tọa độ/diện tích.', '', 'TD, GQ'),
        ],
      },
      {
        chapterName: 'Chương VIII. Mở đầu về tính xác suất của biến cố',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 30: Kết quả có thể và kết quả thuận lợi', 'Nhận biết kết quả có thể và mô tả được kết quả thuận lợi cho một biến cố.', 'Đếm chính xác số kết quả có thể và số kết quả thuận lợi trong phép thử đơn giản.', 'Vận dụng liệt kê kết quả thuận lợi ở bài toán chọn số, bốc thăm.', '', 'TD, GT'),
          u('Bài 31: Cách tính xác suất của biến cố bằng tỉ số', 'Nhận biết công thức tính xác suất P(A) khi các kết quả có thể đồng khả năng.', 'Tính được xác suất biến cố khi gieo đồng xu, xúc xắc hoặc chọn thẻ.', 'Giải bài toán xác suất gắn với tình huống chia lớp, chọn nhóm thực tiễn.', '', 'GQ, MH'),
          u('Bài 32: Mối liên hệ giữa xác suất thực nghiệm với xác suất và ứng dụng', 'Nhận biết xác suất thực nghiệm xấp xỉ xác suất lí thuyết khi số lần thử đủ lớn.', 'Tính xác suất thực nghiệm và đối chiếu với xác suất lí thuyết tương ứng.', 'Ước tính số cá thể/sản phẩm lỗi trong lô hàng qua xác suất thực nghiệm.', '', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương IX. Tam giác đồng dạng',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 33: Hai tam giác đồng dạng', 'Nhận biết định nghĩa hai tam giác đồng dạng và tỉ số đồng dạng k.', 'Viết đúng cặp góc bằng nhau, tỉ số cạnh tương ứng và tính cạnh khi biết tỉ số k.', 'Áp dụng định lí tạo tam giác đồng dạng khi kẻ đường thẳng song song một cạnh.', '', 'TD, GQ'),
          u('Bài 34: Ba trường hợp đồng dạng của hai tam giác', 'Phát biểu ba trường hợp đồng dạng của tam giác (c.c.c, c.g.c, g.g).', 'Chứng minh hai tam giác đồng dạng và suy ra đẳng thức tích đoạn thẳng.', 'Giải bài toán hình học tổng hợp chứng minh tỉ số đồng dạng và tích không đổi.', '', 'TD, GQ'),
          u('Bài 35: Định lí Pythagore và ứng dụng', 'Phát biểu định lí Pythagore thuận và định lí Pythagore đảo.', 'Tính độ dài cạnh còn lại của tam giác vuông và nhận diện tam giác vuông từ ba cạnh.', 'Vận dụng định lí Pythagore tính chiều dài thang, đường chéo màn hình, độ cao diều.', '', 'GQ, MH'),
          u('Bài 36: Các trường hợp đồng dạng của hai tam giác vuông', 'Nhận biết các trường hợp đồng dạng của hai tam giác vuông (đặc biệt cạnh huyền – cạnh góc vuông).', 'Chứng minh hai tam giác vuông đồng dạng và tính độ dài đường cao, hình chiếu.', 'Ứng dụng đồng dạng tam giác vuông đo chiều cao cột cờ/cây xanh bằng bóng nắng hoặc thước ngắm.', 'Bài toán cực trị diện tích tam giác nội tiếp.', 'GQ, MH'),
          u('Bài 37: Hình đồng dạng', 'Nhận biết hai hình đồng dạng phối cảnh và hai hình đồng dạng trong thực tế.', 'Nhận diện cặp hình đồng dạng và xác định tỉ số phóng đại/thu nhỏ.', 'Tính kích thước thực tế qua tỉ lệ đồng dạng bản vẽ/ảnh phóng to.', '', 'TD, GT'),
        ],
      },
      {
        chapterName: 'Chương X. Một số hình khối trong thực tiễn',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 38: Hình chóp tam giác đều', 'Nhận biết đáy, mặt bên, trung đoạn, đường cao và công thức Sxq, V của hình chóp tam giác đều.', 'Tính diện tích xung quanh và thể tích hình chóp tam giác đều từ thông số cho trước.', 'Giải bài toán thực tế về khối rubik tam giác hoặc chóp trang trí.', '', 'GQ, MH'),
          u('Bài 39: Hình chóp tứ giác đều', 'Nhận biết đáy vuông, mặt bên tam giác cân, trung đoạn và công thức Sxq, V của chóp tứ giác đều.', 'Tính diện tích toàn phần, diện tích xung quanh và thể tích hình chóp tứ giác đều.', 'Giải bài toán thực tế tính diện tích bạt lều chóp hoặc thể tích mô hình kim tự tháp.', '', 'GQ, MH'),
        ],
      },
    ],
    9: [
      {
        chapterName: 'Chương I. Phương trình và hệ hai phương trình bậc nhất hai ẩn',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Khái niệm phương trình và hệ hai phương trình bậc nhất hai ẩn', 'Nhận biết phương trình ax + by = c, nghiệm của phương trình và nghiệm của hệ hai PT bậc nhất hai ẩn.', 'Kiểm tra một cặp số (x0; y0) có phải nghiệm của hệ phương trình hay không.', 'Biểu diễn nghiệm tổng quát và minh họa đường thẳng trên mặt phẳng tọa độ.', '', 'TD, GT'),
          u('Bài 2: Giải hệ hai phương trình bậc nhất hai ẩn', 'Nhận biết phương pháp thế và phương pháp cộng đại số giải hệ hai PT bậc nhất hai ẩn.', 'Giải thành thạo hệ hai PT bậc nhất hai ẩn và phương trình đưa về hệ bậc nhất.', 'Giải hệ phương trình bằng cách đặt ẩn phụ hoặc xác định hệ số đa thức/cân bằng phản ứng.', 'Tìm tham số m để hệ có nghiệm duy nhất thỏa điều kiện nguyên hoặc hình học.', 'TD, GQ'),
          u('Bài 3: Giải bài toán bằng cách lập hệ phương trình', 'Nhận biết quy trình đặt hai ẩn, lập hai phương trình từ hai điều kiện độc lập của bài toán.', 'Lập đúng hệ phương trình cho các bài toán tỉ lệ phần trăm, năng suất, chuyển động.', 'Giải hoàn chỉnh bài toán thực tế về dòng nước, pha chế dung dịch, làm chung công việc, mua bán.', '', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương II. Phương trình và bất phương trình bậc nhất một ẩn',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 4: Phương trình quy về phương trình bậc nhất một ẩn', 'Nhận biết phương trình tích và phương trình chứa ẩn ở mẫu cùng điều kiện xác định.', 'Tìm ĐKXĐ, khử mẫu hợp lệ và giải phương trình tích, phương trình chứa ẩn ở mẫu.', 'Giải bài toán thực tế quy về phương trình chứa ẩn ở mẫu.', '', 'GQ, CC'),
          u('Bài 5: Bất đẳng thức và tính chất', 'Nhận biết bất đẳng thức và tính chất liên hệ giữa thứ tự với phép cộng, phép nhân.', 'Vận dụng tính chất bất đẳng thức để so sánh hai biểu thức khi biết điều kiện a < b.', 'Chứng minh bất đẳng thức đơn giản dựa vào tính chất cộng/nhân hai vế.', '', 'TD, GQ'),
          u('Bài 6: Bất phương trình bậc nhất một ẩn', 'Nhận biết bất phương trình bậc nhất một ẩn ax + b < 0 (a ≠ 0) và nghiệm của nó.', 'Giải đúng bất phương trình bậc nhất một ẩn (chú ý đổi chiều khi nhân/chia số âm).', 'Giải bài toán thực tế tìm số sản phẩm tối thiểu để đạt doanh thu/chi phí mục tiêu.', '', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương III. Căn bậc hai và căn bậc ba',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 7: Căn bậc hai và căn thức bậc hai', 'Nhận biết căn bậc hai, căn thức bậc hai √A và điều kiện xác định A ≥ 0.', 'Tìm ĐKXĐ của căn thức bậc hai và áp dụng hằng đẳng thức √(A²) = |A|.', 'Giải phương trình chứa căn đơn giản quy về hằng đẳng thức |A| = B.', '', 'TD, GQ'),
          u('Bài 8: Khai căn bậc hai với phép nhân và phép chia', 'Nhận biết quy tắc khai phương một tích và khai phương một thương.', 'Áp dụng quy tắc nhân, chia căn thức bậc hai để tính nhanh biểu thức số.', 'Giải phương trình hoặc rút gọn biểu thức chứa tích/thương các căn thức.', '', 'GQ, CC'),
          u('Bài 9: Biến đổi đơn giản và rút gọn biểu thức chứa căn thức bậc hai', 'Nhận biết quy tắc đưa thừa số ra ngoài/vào trong dấu căn và trục căn thức ở mẫu.', 'Trục căn thức ở mẫu và rút gọn biểu thức chứa biến với điều kiện xác định.', 'Tìm giá trị biến x để biểu thức rút gọn nhận giá trị nguyên hoặc thỏa bất đẳng thức.', 'Tìm giá trị lớn nhất/nhỏ nhất của biểu thức chứa căn.', 'TD, GQ'),
          u('Bài 10: Căn bậc ba và căn thức bậc ba', 'Nhận biết khái niệm căn bậc ba và tính chất căn bậc ba của mọi số thực.', 'Tính căn bậc ba của biểu thức số, rút gọn và giải phương trình căn bậc ba cơ bản.', 'Tính cạnh khối lập phương thực tế khi biết thể tích.', '', 'GQ, CC'),
        ],
      },
      {
        chapterName: 'Chương IV. Hệ thức lượng trong tam giác vuông',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 11: Tỉ số lượng giác của góc nhọn', 'Nhận biết định nghĩa sin, cos, tan, cot của góc nhọn và mối quan hệ hai góc phụ nhau.', 'Tính các tỉ số lượng giác của góc nhọn, nhớ giá trị đặc biệt 30°, 45°, 60°.', 'Vận dụng hệ thức cơ bản sin²α + cos²α = 1 tính giá trị lượng giác còn lại.', '', 'TD, GQ'),
          u('Bài 12: Một số hệ thức giữa cạnh, góc trong tam giác vuông và ứng dụng', 'Nhận biết hệ thức tính cạnh góc vuông theo cạnh huyền hoặc cạnh góc vuông kia và tỉ số lượng giác.', 'Giải tam giác vuông khi biết hai cạnh hoặc một cạnh và một góc nhọn.', 'Giải bài toán thực tế đo chiều cao tòa nhà, góc nâng tia nắng, độ dốc cầu thang, tàu ngầm.', '', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương V. Đường tròn',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 13: Mở đầu về đường tròn', 'Nhận biết định nghĩa đường tròn, tính đối xứng tâm và trục đối xứng của đường tròn.', 'Xác định vị trí tương đối của điểm với đường tròn qua khoảng cách d và R.', 'Chứng minh nhiều điểm cùng nằm trên một đường tròn.', '', 'TD, GQ'),
          u('Bài 14: Cung và dây của một đường tròn', 'Nhận biết cung, dây cung, đường kính và tính chất đường kính vuông góc dây cung.', 'So sánh độ dài dây và khoảng cách từ tâm đến dây; áp dụng Pythagore tính độ dài dây.', 'Giải bài toán cầu vòm tròn hoặc đường kính đường ống thực tế.', '', 'GQ, MH'),
          u('Bài 15: Độ dài của cung tròn. Diện tích hình quạt tròn và hình vành khuyên', 'Nhận biết công thức độ dài cung tròn, diện tích hình quạt tròn và diện tích hình vành khuyên.', 'Tính độ dài cung, diện tích hình quạt, hình vành khuyên khi biết bán kính R và góc ở tâm.', 'Giải bài toán thực tế diện tích mặt đồng hồ, cần gạt nước ô tô, sân khấu hình quạt.', '', 'GQ, MH'),
          u('Bài 16: Vị trí tương đối của đường thẳng và đường tròn', 'Nhận biết ba vị trí tương đối đường thẳng – đường tròn, tiếp tuyến và tính chất hai tiếp tuyến cắt nhau.', 'Nhận diện tiếp tuyến và vận dụng tính chất hai tiếp tuyến cắt nhau tính góc/đoạn thẳng.', 'Chứng minh đường thẳng là tiếp tuyến của đường tròn và giải bài toán chu vi.', '', 'TD, GQ'),
          u('Bài 17: Vị trí tương đối của hai đường tròn', 'Nhận biết ba vị trí tương đối của hai đường tròn (cắt nhau, tiếp xúc, không giao nhau) qua OO\' và R ± r.', 'Xác định vị trí tương đối của hai đường tròn khi biết R, r, OO\'.', 'Giải bài toán tiếp tuyến chung hoặc hai bánh răng/ròng rọc tiếp xúc ngoài.', '', 'TD, MH'),
        ],
      },
      {
        chapterName: 'Chương VI. Hàm số y = ax² (a ≠ 0). Phương trình bậc hai một ẩn',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 18: Hàm số y = ax² (a ≠ 0)', 'Nhận biết tính chất đồng biến/nghịch biến và dạng parabol đồ thị hàm số y = ax².', 'Lập bảng giá trị, vẽ parabol y = ax² và tìm tọa độ giao điểm đường thẳng với parabol.', 'Mô hình hóa cổng vòm parabol hoặc quỹ đạo ném đơn giản.', '', 'TD, MH'),
          u('Bài 19: Phương trình bậc hai một ẩn', 'Nhận biết phương trình bậc hai ax² + bx + c = 0 (a ≠ 0) và công thức nghiệm Δ, Δ\'.', 'Giải phương trình bậc hai một ẩn bằng công thức nghiệm và nhẩm nghiệm a ± b + c = 0.', 'Tìm điều kiện tham số m để phương trình có hai nghiệm phân biệt, nghiệm kép, vô nghiệm.', '', 'GQ, CC'),
          u('Bài 20: Định lí Viète và ứng dụng', 'Phát biểu định lí Viète về tổng x1 + x2 = -b/a và tích x1x2 = c/a.', 'Tính giá trị biểu thức đối xứng của hai nghiệm và tìm hai số biết tổng và tích.', 'Tìm tham số m để hai nghiệm thỏa điều kiện đẳng thức/bất đẳng thức cho trước.', 'Giải bài toán tham số không đối xứng hoặc điều kiện nghiệm cùng dấu/trái dấu.', 'TD, GQ'),
          u('Bài 21: Giải bài toán bằng cách lập phương trình', 'Nhận biết quy trình lập phương trình bậc hai giải quyết bài toán có yếu tố tích/vận tốc/diện tích.', 'Lập phương trình bậc hai cho bài toán diện tích khu vườn, năng suất tổ sản xuất.', 'Giải hoàn chỉnh bài toán thực tế chuyển động, lãi suất kép 2 kì, tăng giảm kích thước.', '', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương VII. Tần số và tần số tương đối',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 22: Bảng tần số và biểu đồ tần số', 'Nhận biết khái niệm tần số, bảng tần số và biểu đồ cột/đoạn thẳng tần số.', 'Lập bảng tần số và đọc giá trị từ biểu đồ tần số.', 'Nhận xét sự phân bố số liệu từ biểu đồ tần số thực tiễn.', '', 'GT, TD'),
          u('Bài 23: Bảng tần số tương đối và biểu đồ tần số tương đối', 'Nhận biết công thức tần số tương đối f_i = n_i / N (%) và biểu đồ quạt/cột.', 'Tính tần số tương đối, lập bảng và đọc số liệu từ biểu đồ quạt tần số tương đối.', 'Khôi phục số lượng phần tử khi biết tần số tương đối và tổng cỡ mẫu.', '', 'GT, MH'),
          u('Bài 24: Bảng tần số, tần số tương đối ghép nhóm và biểu đồ', 'Nhận biết cách ghép nhóm số liệu thành các nửa khoảng [a; b) và tần số tương đối ghép nhóm.', 'Lập bảng tần số, tần số tương đối ghép nhóm và đọc biểu đồ cột ghép nhóm.', 'Phân tích số liệu chiều cao, điểm thi, thời gian chạy cự li dưới dạng ghép nhóm.', '', 'GT, MH'),
        ],
      },
      {
        chapterName: 'Chương VIII. Xác suất của biến cố trong một số mô hình xác suất đơn giản',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 25: Phép thử ngẫu nhiên và không gian mẫu', 'Nhận biết khái niệm phép thử ngẫu nhiên và không gian mẫu Ω.', 'Mô tả và đếm số phần tử của không gian mẫu Ω cho phép thử 2–3 bước (bảng/sơ đồ cây).', 'Liệt kê đầy đủ không gian mẫu bài toán chọn hai đối tượng ngẫu nhiên.', '', 'TD, GT'),
          u('Bài 26: Xác suất của biến cố liên quan tới phép thử', 'Nhận biết công thức tính xác suất P(A) = n(A)/n(Ω) khi các kết quả đồng khả năng.', 'Tính xác suất của biến cố khi tung 2 đồng xu/2 xúc xắc hoặc rút 2 thẻ ngẫu nhiên.', 'Giải bài toán xác suất ứng dụng trong xếp chỗ, bốc thăm trúng thưởng thực tế.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương IX. Đường tròn ngoại tiếp và đường tròn nội tiếp',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 27: Góc nội tiếp', 'Nhận biết định nghĩa góc nội tiếp và tính chất số đo góc nội tiếp bằng nửa góc ở tâm.', 'Tính số đo góc nội tiếp, góc ở tâm và vận dụng tính chất góc nội tiếp chắn nửa đường tròn.', 'Chứng minh các góc bằng nhau hoặc hệ thức hình học dựa vào góc nội tiếp.', '', 'TD, GQ'),
          u('Bài 28: Đường tròn ngoại tiếp và đường tròn nội tiếp của một tam giác', 'Nhận biết khái niệm, tâm và công thức bán kính đường tròn ngoại/nội tiếp tam giác vuông/đều.', 'Tính bán kính đường tròn ngoại tiếp, nội tiếp tam giác đều và tam giác vuông.', 'Vận dụng tính chất tiếp tuyến và tâm nội tiếp trong chứng minh hình học.', '', 'TD, GQ'),
          u('Bài 29: Tứ giác nội tiếp', 'Nhận biết định nghĩa, tính chất tổng hai góc đối bằng 180° và dấu hiệu nhận biết tứ giác nội tiếp.', 'Chứng minh tứ giác nội tiếp đường tròn và tính số đo góc liên quan.', 'Vận dụng tứ giác nội tiếp chứng minh 3 điểm thẳng hàng, đẳng thức tích đoạn thẳng.', 'Bài toán điểm cố định hoặc đường thẳng Euler gắn tứ giác nội tiếp.', 'TD, GQ'),
          u('Bài 30: Đa giác đều', 'Nhận biết định nghĩa đa giác đều và phép quay giữ nguyên đa giác đều.', 'Xác định phép quay, góc quay biến đa giác đều thành chính nó và tính góc của đa giác đều.', 'Ứng dụng tính cạnh/diện tích lục giác đều, bát giác đều trong thiết kế thực tiễn.', '', 'TD, MH'),
        ],
      },
      {
        chapterName: 'Chương X. Một số hình khối trong thực tiễn',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 31: Hình trụ và hình nón', 'Nhận biết yếu tố chiều cao, bán kính đáy, đường sinh và công thức Sxq, V hình trụ, hình nón.', 'Tính diện tích xung quanh, diện tích toàn phần và thể tích hình trụ, hình nón.', 'Giải bài toán thực tế làm hộp sữa trụ, nón lá, thùng nước ghép trụ – nón.', '', 'GQ, MH'),
          u('Bài 32: Hình cầu', 'Nhận biết tâm, bán kính và công thức diện tích mặt cầu, thể tích hình cầu.', 'Tính diện tích mặt cầu và thể tích hình cầu khi biết đường kính hoặc bán kính.', 'Giải bài toán thực tế tính thể tích bóng thể thao, bể chứa hình cầu kết hợp trụ.', '', 'GQ, MH'),
        ],
      },
    ],
    10: [
      {
        chapterName: 'Chương I. Mệnh đề và tập hợp',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Mệnh đề', 'Nhận biết mệnh đề, mệnh đề chứa biến, mệnh đề phủ định, kéo theo, tương đương và kí hiệu ∀, ∃.', 'Xác định tính đúng/sai của mệnh đề và lập mệnh đề phủ định, đảo của mệnh đề.', 'Phát biểu điều kiện cần, điều kiện đủ trong các định lí toán học và lập luận.', '', 'TD, GT'),
          u('Bài 2: Tập hợp và các phép toán trên tập hợp', 'Nhận biết các tập con của R (khoảng, đoạn, nửa khoảng) và kí hiệu hợp, giao, hiệu, phần bù.', 'Thực hiện phép hợp, giao, hiệu, phần bù của hai tập hợp trên trục số.', 'Giải bài toán thực tế về số phần tử tập hợp bằng biểu đồ Ven hoặc tìm tham số giao/hợp.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương II. Bất phương trình và hệ bất phương trình bậc nhất hai ẩn',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 3: Bất phương trình bậc nhất hai ẩn', 'Nhận biết bất phương trình bậc nhất hai ẩn ax + by ≤ c và nghiệm của nó.', 'Xác định và biểu diễn miền nghiệm của bất phương trình bậc nhất hai ẩn trên mặt phẳng Oxy.', 'Lập bất phương trình bậc nhất hai ẩn biểu diễn ràng buộc ngân sách/nguyên liệu thực tế.', '', 'TD, MH'),
          u('Bài 4: Hệ bất phương trình bậc nhất hai ẩn', 'Nhận biết hệ bất phương trình bậc nhất hai ẩn và miền nghiệm đa giác lồi.', 'Biểu diễn miền nghiệm của hệ bất phương trình bậc nhất hai ẩn và tìm tọa độ các đỉnh.', 'Giải bài toán quy hoạch tuyến tính tìm giá trị lớn nhất/nhỏ nhất chi phí – lợi nhuận.', 'Tìm phương án tối ưu với điều kiện số lượng nguyên trong sản xuất thực tế.', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương III. Hệ thức lượng trong tam giác',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 5: Giá trị lượng giác của một góc từ 0° đến 180°', 'Nhận biết định nghĩa giá trị lượng giác góc 0°–180° và tính chất hai góc bù nhau.', 'Tính giá trị lượng giác của góc đặc biệt (120°, 135°, 150°) và vận dụng sin²α + cos²α = 1.', 'Rút gọn hoặc tính giá trị biểu thức lượng giác khi biết sin α hoặc tan α.', '', 'TD, GQ'),
          u('Bài 6: Hệ thức lượng trong tam giác', 'Phát biểu định lí Côsin, định lí Sin và các công thức tính diện tích tam giác.', 'Giải tam giác (tính cạnh, góc, bán kính R, r, diện tích S) khi biết đủ dữ kiện.', 'Vận dụng định lí Côsin, Sin tính khoảng cách tàu thuyền, chiều cao tháp trên địa hình thực tế.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương IV. Vectơ',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 7: Các khái niệm mở đầu', 'Nhận biết khái niệm vectơ, độ dài vectơ, hai vectơ cùng phương, cùng hướng, bằng nhau.', 'Chỉ ra các cặp vectơ cùng hướng, ngược hướng, bằng nhau trên hình đa giác.', 'Vận dụng biểu diễn đại lượng vận tốc, lực bằng vectơ.', '', 'TD, GT'),
          u('Bài 8: Tổng và hiệu của hai vectơ', 'Nhận biết quy tắc ba điểm, quy tắc hình bình hành, quy tắc hiệu và tính chất trung điểm/trọng tâm.', 'Chứng minh đẳng thức vectơ và dựng, tính độ dài vectơ tổng/hiệu.', 'Tính hợp lực của hai lực đồng quy trong vật lí/cơ học thực tế.', '', 'GQ, MH'),
          u('Bài 9: Tích của một vectơ với một số', 'Nhận biết định nghĩa, tính chất tích của một số với vectơ và điều kiện ba điểm thẳng hàng.', 'Biểu diễn một vectơ theo hai vectơ không cùng phương và chứng minh ba điểm thẳng hàng.', 'Giải bài toán phân tích lực hoặc quỹ tích điểm liên quan đẳng thức vectơ.', '', 'TD, GQ'),
          u('Bài 10: Vectơ trong mặt phẳng tọa độ', 'Nhận biết tọa độ điểm, tọa độ vectơ, công thức trung điểm, trọng tâm và phép toán tọa độ.', 'Tính tọa độ tổng, hiệu, tích số, độ dài vectơ và kiểm tra hai vectơ cùng phương.', 'Tìm tọa độ đỉnh thứ tư hình bình hành hoặc điểm thẳng hàng trong Oxy.', '', 'GQ, CC'),
          u('Bài 11: Tích vô hướng của hai vectơ', 'Nhận biết định nghĩa tích vô hướng, góc giữa hai vectơ và biểu thức tọa độ tích vô hướng.', 'Tính tích vô hướng, góc giữa hai vectơ và chứng minh hai đường thẳng vuông góc.', 'Tính công cơ học sinh bởi lực có hướng và giải bài toán cực trị độ dài/tích vô hướng.', '', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương V. Các số đặc trưng của mẫu số liệu không ghép nhóm',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 12: Số gần đúng và sai số', 'Nhận biết số gần đúng, sai số tuyệt đối, sai số tương đối và quy ước quy tròn theo độ chính xác d.', 'Quy tròn số gần đúng theo độ chính xác d cho trước và ước lượng sai số tương đối.', 'Đánh giá độ chính xác kết quả đo đạc vật lí/địa lí thực tế.', '', 'TD, GT'),
          u('Bài 13: Các số đặc trưng đo xu thế trung tâm', 'Nhận biết công thức và ý nghĩa số trung bình, trung vị, tứ phân vị và mốt.', 'Tính chính xác số trung bình, trung vị, tứ phân vị (Q1, Q2, Q3) và mốt từ mẫu số liệu.', 'Lựa chọn số đặc trưng đại diện phù hợp khi mẫu có giá trị bất thường.', '', 'GT, MH'),
          u('Bài 14: Các số đặc trưng đo độ phân tán', 'Nhận biết công thức khoảng biến thiên R, khoảng tứ phân vị ΔQ, phương sai s² và độ lệch chuẩn s.', 'Tính R, ΔQ, phương sai, độ lệch chuẩn và phát hiện giá trị ngoại lệ của mẫu số liệu.', 'So sánh mức độ ổn định, đồng đều của hai dây chuyền sản xuất hay hai đội tuyển.', '', 'GT, GQ'),
        ],
      },
      {
        chapterName: 'Chương VI. Hàm số, đồ thị và ứng dụng',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 15: Hàm số', 'Nhận biết tập xác định, tập giá trị, tính đồng biến/nghịch biến trên khoảng của hàm số.', 'Tìm tập xác định của hàm phân thức/chứa căn và đọc khoảng biến thiên từ đồ thị.', 'Mô tả quan hệ phụ thuộc trong bài toán thực tiễn bằng hàm số cho nhiều công thức.', '', 'TD, GT'),
          u('Bài 16: Hàm số bậc hai', 'Nhận biết đỉnh I, trục đối xứng, chiều bề lõm và bảng biến thiên của parabol y = ax² + bx + c.', 'Vẽ đồ thị parabol và xác định công thức hàm số bậc hai từ tọa độ đỉnh/điểm đi qua.', 'Giải bài toán thực tế về quỹ đạo vật ném, cổng vòm cầu, tối ưu doanh thu – lợi nhuận.', '', 'MH, GQ'),
          u('Bài 17: Dấu của tam thức bậc hai', 'Nhận biết định lí dấu tam thức bậc hai ax² + bx + c theo dấu Δ và hệ số a.', 'Xét dấu tam thức bậc hai và giải bất phương trình bậc hai một ẩn.', 'Tìm tham số m để tam thức bậc hai luôn dương/âm trên R hoặc giải bài toán chiều cao/lợi nhuận.', '', 'TD, GQ'),
          u('Bài 18: Phương trình quy về phương trình bậc hai', 'Nhận biết hai dạng phương trình chứa căn √f(x) = √g(x) và √f(x) = g(x).', 'Giải thành thạo hai dạng phương trình chứa căn bằng bình phương hai vế và thử lại nghiệm.', 'Giải bài toán thực tế thiết kế khoảng cách/dây cáp đưa về phương trình chứa căn.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương VII. Phương pháp tọa độ trong mặt phẳng',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 19: Phương trình đường thẳng', 'Nhận biết vectơ pháp tuyến, vectơ chỉ phương, phương trình tổng quát và tham số của đường thẳng.', 'Viết phương trình tổng quát, phương trình tham số của đường thẳng đi qua điểm/song song/vuông góc.', 'Mô hình hóa chuyển động thẳng và quỹ đạo trên mặt phẳng Oxy.', '', 'TD, MH'),
          u('Bài 20: Vị trí tương đối giữa hai đường thẳng. Góc và khoảng cách', 'Nhận biết điều kiện hai đường thẳng cắt/song song/trùng, công thức góc và khoảng cách từ điểm đến đường thẳng.', 'Xét vị trí tương đối, tính góc giữa hai đường thẳng và khoảng cách từ M đến đường thẳng Δ.', 'Giải bài toán thực tế khoảng cách ngắn nhất tàu thuyền/radar và viết PT đường thẳng thỏa khoảng cách.', '', 'GQ, MH'),
          u('Bài 21: Đường tròn trong mặt phẳng tọa độ', 'Nhận biết hai dạng phương trình đường tròn, tâm, bán kính và phương trình tiếp tuyến tại tiếp điểm.', 'Viết phương trình đường tròn qua 3 điểm/biết tâm – tiếp xúc và viết phương trình tiếp tuyến.', 'Giải bài toán phủ sóng trạm phát hoặc quỹ đạo chuyển động tròn trong Oxy.', 'Tìm điểm thuộc đường tròn thỏa cực trị khoảng cách/diện tích.', 'GQ, MH'),
          u('Bài 22: Ba đường conic', 'Nhận biết định nghĩa, phương trình chính tắc, tiêu điểm, tâm sai của Elip, Hypebol và Parabol.', 'Xác định tọa độ tiêu điểm, trục lớn/trục nhỏ của Elip, Hypebol, đường chuẩn Parabol.', 'Giải bài toán thực tế gương parabol, vòm cầu elip, định vị hypebol.', '', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương VIII. Đại số tổ hợp',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 23: Quy tắc đếm', 'Nhận biết quy tắc cộng, quy tắc nhân và sơ đồ hình cây trong bài toán đếm.', 'Áp dụng quy tắc cộng và quy tắc nhân đếm số cách lập số tự nhiên, chọn phương án.', 'Giải bài toán đếm phối hợp nhiều trường hợp loại trừ trong thực tiễn.', '', 'TD, GQ'),
          u('Bài 24: Hoán vị, chỉnh hợp và tổ hợp', 'Phân biệt hoán vị Pn, chỉnh hợp A_n^k và tổ hợp C_n^k cùng công thức tính.', 'Tính số hoán vị, chỉnh hợp, tổ hợp trong chọn ban cán sự, xếp hàng, tạo tam giác/đoạn thẳng.', 'Giải bài toán đếm phân loại nhiều trường hợp (sắp xếp có điều kiện kề nhau/không kề nhau).', '', 'TD, GQ'),
          u('Bài 25: Nhị thức Newton', 'Nhận biết công thức khai triển nhị thức Newton với số mũ n = 4 và n = 5.', 'Tìm hệ số hoặc số hạng chứa x^k trong khai triển (ax + b)^n (n = 4, 5).', 'Tính tổng các hệ số trong khai triển nhị thức Newton.', '', 'TD, CC'),
        ],
      },
      {
        chapterName: 'Chương IX. Tính xác suất theo định nghĩa cổ điển',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 26: Biến cố và định nghĩa cổ điển của xác suất', 'Nhận biết phép thử, không gian mẫu Ω, biến cố đối và công thức xác suất cổ điển.', 'Xác định không gian mẫu bằng quy tắc đếm/tổ hợp và biến cố đối trong phép thử ngẫu nhiên.', 'Phân biệt kết quả đồng khả năng và thiết lập biến cố phức hợp.', '', 'TD, GT'),
          u('Bài 27: Thực hành tính xác suất theo định nghĩa cổ điển', 'Nhận biết quy trình tính xác suất kết hợp tổ hợp và sử dụng biến cố đối.', 'Tính xác suất các biến cố chọn bi, chọn học sinh, chia tổ, lập số ngẫu nhiên.', 'Giải bài toán xác suất có nhiều trường hợp chia nhóm hoặc điều kiện "ít nhất/nhiều nhất".', '', 'GQ, MH'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương I. Hàm số lượng giác và phương trình lượng giác',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Giá trị lượng giác của góc lượng giác', 'Nhận biết đơn vị radian, đường tròn lượng giác và dấu các giá trị lượng giác trên góc phần tư.', 'Đổi độ – radian, tính sin, cos, tan, cot của góc lượng giác và áp dụng liên hệ góc có liên quan đặc biệt.', 'Tính giá trị biểu thức lượng giác khi biết một giá trị và khoảng góc α.', '', 'TD, GQ'),
          u('Bài 2: Công thức lượng giác', 'Nhận biết công thức cộng, công thức nhân đôi, công thức biến đổi tích thành tổng và tổng thành tích.', 'Biến đổi, rút gọn biểu thức lượng giác bằng công thức cộng, nhân đôi, hạ bậc.', 'Chứng minh đẳng thức lượng giác và giải bài toán thực tế góc quay/góc nâng.', '', 'TD, GQ'),
          u('Bài 3: Hàm số lượng giác', 'Nhận biết tập xác định, tập giá trị, tính chẵn lẻ, tuần hoàn và đồ thị của sin x, cos x, tan x, cot x.', 'Tìm tập xác định, chu kì tuần hoàn, tập giá trị lớn nhất/nhỏ nhất và khoảng đơn điệu.', 'Ứng dụng hàm số sin/cos mô hình hóa dao động thủy triều, đu quay, ánh sáng trong ngày.', '', 'MH, GT'),
          u('Bài 4: Phương trình lượng giác cơ bản', 'Nhận biết điều kiện có nghiệm và công thức nghiệm tổng quát của sin x = m, cos x = m, tan x = m, cot x = m.', 'Giải phương trình lượng giác cơ bản và tìm nghiệm trên khoảng/đoạn cho trước.', 'Giải bài toán thực tế tìm thời điểm mực nước, độ cao cabin đạt mức cho trước bằng PT lượng giác.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương II. Dãy số. Cấp số cộng và cấp số nhân',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 5: Dãy số', 'Nhận biết cách cho dãy số (liệt kê, số hạng tổng quát, truy hồi) và dãy số tăng/giảm, bị chặn.', 'Tìm các số hạng đầu tiên của dãy truy hồi và xét tính đơn điệu, bị chặn của dãy đơn giản.', 'Tìm công thức số hạng tổng quát từ dãy quy nạp thực tế.', '', 'TD, GQ'),
          u('Bài 6: Cấp số cộng', 'Nhận biết định nghĩa cấp số cộng, công sai d, công thức u_n và tổng S_n.', 'Tìm số hạng tổng quát, công sai d và tổng n số hạng đầu của cấp số cộng.', 'Giải bài toán thực tế xếp hàng gạch, tiền thưởng tăng đều hằng năm bằng cấp số cộng.', '', 'GQ, MH'),
          u('Bài 7: Cấp số nhân', 'Nhận biết định nghĩa cấp số nhân, công bội q, công thức u_n và tổng S_n.', 'Tìm số hạng tổng quát, công bội q và tổng n số hạng đầu của cấp số nhân.', 'Giải bài toán lãi kép ngân hàng, tăng trưởng dân số, nhân đôi tế bào bằng cấp số nhân.', 'Kết hợp tính chất cấp số cộng và cấp số nhân giải bài toán thực tiễn tổng hợp.', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương III. Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 8: Mẫu số liệu ghép nhóm', 'Nhận biết cấu trúc nhóm [a; b), giá trị đại diện và tần số của mẫu số liệu ghép nhóm.', 'Chuyển đổi mẫu số liệu rời rạc thành bảng tần số ghép nhóm hoặc đọc hiểu bảng ghép nhóm.', 'Hiệu chỉnh các nhóm có đầu mút rời rạc sang khoảng ghép nhóm chuẩn.', '', 'GT, TD'),
          u('Bài 9: Các số đặc trưng đo xu thế trung tâm', 'Nhận biết công thức tính số trung bình, trung vị, tứ phân vị Q1, Q2, Q3 và mốt của mẫu ghép nhóm.', 'Tính chính xác số trung bình, trung vị, tứ phân vị và mốt từ bảng tần số ghép nhóm.', 'Phân tích số liệu bảng điểm/thời gian chạy/lương công nhân và đưa ra quyết định thực tế.', '', 'GT, MH'),
        ],
      },
      {
        chapterName: 'Chương IV. Quan hệ song song trong không gian',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 10: Đường thẳng và mặt phẳng trong không gian', 'Nhận biết các tiên đề xác định mặt phẳng, giao tuyến hai mặt phẳng và hình chóp/tứ diện.', 'Tìm giao tuyến của hai mặt phẳng và giao điểm của đường thẳng với mặt phẳng.', 'Tìm thiết diện của mặt phẳng cắt hình chóp dựa vào tìm giao tuyến.', '', 'TD, GQ'),
          u('Bài 11: Hai đường thẳng song song', 'Nhận biết định nghĩa hai đường thẳng chéo nhau, cắt nhau, song song và định lí ba đường giao tuyến.', 'Chứng minh hai đường thẳng song song và xác định giao tuyến dựa vào định lí song song.', 'Ứng dụng trong dựng thiết diện song song cạnh của hình chóp.', '', 'TD, GQ'),
          u('Bài 12: Đường thẳng và mặt phẳng song song', 'Nhận biết dấu hiệu đường thẳng song song với mặt phẳng và tính chất.', 'Chứng minh đường thẳng song song với mặt phẳng và xác định giao tuyến.', 'Dựng thiết diện song song với đường thẳng cho trước và tính tỉ số đoạn thẳng.', '', 'TD, GQ'),
          u('Bài 13: Hai mặt phẳng song song', 'Nhận biết dấu hiệu hai mặt phẳng song song, tính chất giao tuyến song song và định lí Thalès không gian.', 'Chứng minh hai mặt phẳng song song và tính tỉ số đoạn thẳng theo định lí Thalès trong không gian.', 'Tìm thiết diện song song với mặt phẳng cho trước và giải bài toán mặt phẳng cắt tầng nhà.', '', 'TD, MH'),
          u('Bài 14: Phép chiếu song song', 'Nhận biết khái niệm phép chiếu song song và các tính chất bảo toàn tỉ số, tính song song.', 'Vẽ hình biểu diễn của hình chóp, hình lăng trụ, hình lập phương đúng phép chiếu song song.', 'Xác định hình chiếu song song của đa giác phẳng qua phương chiếu cho trước.', '', 'TD, GT'),
        ],
      },
      {
        chapterName: 'Chương V. Giới hạn. Hàm số liên tục',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 15: Giới hạn của dãy số', 'Nhận biết giới hạn cơ bản lim 1/n^k, lim q^n (|q|<1) và công thức tổng cấp số nhân lùi vô hạn.', 'Tính giới hạn dãy số phân thức hữu tỉ, dãy chứa căn và tổng CSN lùi vô hạn.', 'Giải bài toán hình học fractal tính tổng chu vi/diện tích chuỗi hình vô hạn.', '', 'TD, MH'),
          u('Bài 16: Giới hạn của hàm số', 'Nhận biết giới hạn hữu hạn, giới hạn một bên, giới hạn tại vô cực và giới hạn vô cực của hàm số.', 'Khử dạng vô định 0/0, ∞/∞ (nhân liên hợp/phân tích nhân tử) và tính giới hạn một bên.', 'Tìm tham số để hàm số có giới hạn hữu hạn tại x0.', '', 'GQ, CC'),
          u('Bài 17: Hàm số liên tục', 'Nhận biết điều kiện hàm số liên tục tại một điểm và tính chất hàm số liên tục trên đoạn.', 'Xét tính liên tục và tìm tham số để hàm số cho nhiều công thức liên tục tại x0.', 'Chứng minh phương trình có nghiệm trong khoảng bằng tính chất hàm liên tục.', '', 'TD, GQ'),
        ],
      },
      {
        chapterName: 'Chương VI. Hàm số mũ và hàm số lôgarit',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 18: Luỹ thừa với số mũ thực', 'Nhận biết khái niệm căn bậc n, lũy thừa với số mũ hữu tỉ/thực và các tính chất phép tính.', 'Rút gọn biểu thức chứa lũy thừa mũ hữu tỉ và căn thức bậc cao.', 'Vận dụng tính chất tăng giảm so sánh hai lũy thừa mũ thực.', '', 'GQ, CC'),
          u('Bài 19: Lôgarit', 'Nhận biết định nghĩa lôgarit, lôgarit thập phân, lôgarit tự nhiên và các quy tắc biến đổi lôgarit.', 'Tính giá trị biểu thức lôgarit, đổi cơ số và biểu diễn lôgarit theo tham số.', 'Giải bài toán tính độ pH dung dịch, độ lớn động đất Richter, mức cường độ âm decibel.', '', 'GQ, MH'),
          u('Bài 20: Hàm số mũ và hàm số lôgarit', 'Nhận biết dạng đồ thị, tập xác định, tập giá trị và chiều biến thiên của y = a^x và y = log_a x.', 'Tìm tập xác định hàm lôgarit, nhận diện đồ thị và so sánh cơ số a, b từ đồ thị.', 'Mô hình hóa lãi kép liên tục hoặc phân rã phóng xạ bằng hàm mũ.', '', 'TD, MH'),
          u('Bài 21: Phương trình, bất phương trình mũ và lôgarit', 'Nhận biết phương trình/bất phương trình mũ – lôgarit cơ bản và điều kiện xác định.', 'Giải phương trình, bất phương trình mũ – lôgarit bằng đưa về cùng cơ số hoặc đặt ẩn phụ.', 'Giải bài toán thực tế tính thời gian gửi tiết kiệm, tuổi cổ vật C14, tăng trưởng vi khuẩn.', 'Tìm tham số m để PT/BPT mũ – lôgarit có nghiệm thuộc khoảng.', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương VII. Quan hệ vuông góc trong không gian',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 22: Hai đường thẳng vuông góc', 'Nhận biết định nghĩa góc giữa hai đường thẳng trong không gian và hai đường thẳng vuông góc.', 'Tính góc giữa hai đường thẳng và chứng minh hai đường thẳng vuông góc qua quan hệ song song.', 'Tính góc giữa cặp cạnh chéo nhau của tứ diện đều/hình lập phương.', '', 'TD, GQ'),
          u('Bài 23: Đường thẳng vuông góc với mặt phẳng', 'Nhận biết điều kiện đường thẳng vuông góc mặt phẳng, định lí ba đường vuông góc và phép chiếu vuông góc.', 'Chứng minh đường thẳng vuông góc với mặt phẳng và chứng minh hai cạnh vuông góc.', 'Vận dụng định lí ba đường vuông góc tìm tâm mặt cầu hoặc thiết diện vuông góc.', '', 'TD, GQ'),
          u('Bài 24: Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng', 'Nhận biết định nghĩa góc giữa đường thẳng với mặt phẳng và phép chiếu vuông góc.', 'Xác định và tính góc giữa cạnh bên hình chóp/đường chéo lăng trụ với mặt đáy.', 'Vận dụng tính độ nghiêng mái nhà, góc nghiêng dây cáp thực tế.', '', 'GQ, MH'),
          u('Bài 25: Hai mặt phẳng vuông góc', 'Nhận biết góc nhị diện, góc phẳng nhị diện, dấu hiệu hai mặt phẳng vuông góc và hình chóp đều/lăng trụ đứng.', 'Chứng minh hai mặt phẳng vuông góc và tính số đo góc nhị diện.', 'Tính góc nhị diện trong kết cấu mái dốc, đê kè, hình chóp có mặt bên vuông đáy.', '', 'GQ, MH'),
          u('Bài 26: Khoảng cách', 'Nhận biết khái niệm khoảng cách từ điểm đến đường thẳng/mặt phẳng và khoảng cách hai đường chéo nhau.', 'Tính khoảng cách từ chân đường cao (hoặc điểm khác qua dời điểm) đến mặt bên hình chóp.', 'Tính khoảng cách giữa hai đường thẳng chéo nhau trong hình chóp, lăng trụ.', 'Bài toán tối ưu khoảng cách không gian nhiều bước.', 'TD, GQ'),
          u('Bài 27: Thể tích', 'Nhận biết công thức thể tích khối chóp, khối lăng trụ và khối chóp cụt đều.', 'Tính thể tích khối chóp, lăng trụ đứng/xiên, khối chóp cụt đều.', 'Giải bài toán thực tế tính thể tích hố móng chóp cụt, bồn chứa lăng trụ.', '', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương VIII. Các quy tắc tính xác suất',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 28: Biến cố hợp, biến cố giao, biến cố độc lập', 'Nhận biết khái niệm biến cố hợp A ∪ B, biến cố giao AB, biến cố xung khắc và biến cố độc lập.', 'Xác định biến cố hợp, giao và kiểm tra tính độc lập/xung khắc của hai biến cố.', 'Biểu diễn biến cố phức hợp qua các biến cố thành phần.', '', 'TD, GT'),
          u('Bài 29: Công thức cộng xác suất', 'Phát biểu công thức cộng xác suất P(A ∪ B) = P(A) + P(B) - P(AB) và trường hợp xung khắc.', 'Tính xác suất của biến cố hợp hai biến cố xung khắc hoặc không xung khắc.', 'Giải bài toán thực tế tỉ lệ học sinh giỏi ít nhất một môn.', '', 'GQ, MH'),
          u('Bài 30: Công thức nhân xác suất cho hai biến cố độc lập', 'Phát biểu công thức nhân xác suất P(AB) = P(A)·P(B) cho hai biến cố độc lập.', 'Tính xác suất đồng thời xảy ra hai hay nhiều sự kiện độc lập và dùng biến cố đối.', 'Giải bài toán thực tế xác suất bắn trúng bia, hệ thống mạch nối tiếp/song song hoạt động.', '', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương IX. Đạo hàm',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 31: Định nghĩa và ý nghĩa của đạo hàm', 'Nhận biết định nghĩa đạo hàm tại x0, ý nghĩa hình học (hệ số góc tiếp tuyến) và ý nghĩa vật lí (vận tốc tức thời).', 'Tính đạo hàm bằng định nghĩa ở hàm đơn giản và viết phương trình tiếp tuyến tại điểm M0.', 'Viết phương trình tiếp tuyến khi biết hệ số góc hoặc song song/vuông góc đường thẳng cho trước.', '', 'TD, MH'),
          u('Bài 32: Các quy tắc tính đạo hàm', 'Nhận biết bảng đạo hàm hàm sơ cấp, quy tắc đạo hàm tổng/hiệu/tích/thương và đạo hàm hàm hợp.', 'Tính chính xác đạo hàm của hàm đa thức, phân thức, lượng giác, mũ, lôgarit và hàm hợp.', 'Tính vận tốc tức thời hoặc giải bất phương trình y\' > 0, y\' = 0.', '', 'GQ, CC'),
          u('Bài 33: Đạo hàm cấp hai', 'Nhận biết khái niệm đạo hàm cấp hai y\'\' và ý nghĩa gia tốc tức thời.', 'Tính đạo hàm cấp hai của các hàm số cơ bản và hàm hợp.', 'Ứng dụng tính gia tốc tức thời của chuyển động có phương trình s(t) thực tế.', '', 'GQ, MH'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chương I. Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Tính đơn điệu và cực trị của hàm số', 'Nhận biết khoảng đồng biến, nghịch biến và điểm cực đại, cực tiểu từ bảng biến thiên hoặc đồ thị.', 'Tìm khoảng đơn điệu và các điểm cực trị của hàm đa thức, phân thức, chứa căn.', 'Biện luận tham số m về tính đơn điệu hoặc cực trị hàm số bậc ba, phân thức.', 'Xét tính đơn điệu và cực trị hàm hợp f(u(x)) bằng ghép trục/đạo hàm.', 'TD, GQ'),
          u('Bài 2: Giá trị lớn nhất và giá trị nhỏ nhất của hàm số', 'Nhận biết định nghĩa GTLN, GTNN trên đoạn [a; b] và phân biệt cực trị với GTLN/GTNN.', 'Tìm GTLN, GTNN của hàm số trên đoạn [a; b] hoặc khoảng bằng đạo hàm và bảng biến thiên.', 'Giải bài toán thực tế tối ưu diện tích, thể tích hộp, chi phí vật liệu bằng GTLN/GTNN.', 'Bài toán GTLN/GTNN chứa giá trị tuyệt đối hoặc hàm hợp có tham số.', 'GQ, MH'),
          u('Bài 3: Đường tiệm cận của đồ thị hàm số', 'Nhận biết đường tiệm cận ngang, tiệm cận đứng, tiệm cận xiên qua giới hạn hoặc bảng biến thiên.', 'Xác định phương trình các đường tiệm cận của đồ thị hàm phân thức bậc 1/1, bậc 2/1 và chứa căn.', 'Giải bài toán thực tế đọc ý nghĩa tiệm cận nồng độ thuốc, chi phí bình quân sản phẩm.', 'Tìm tham số để đồ thị hàm số có đúng số tiệm cận thỏa mãn điều kiện hình học.', 'TD, MH'),
          u('Bài 4: Khảo sát sự biến thiên và vẽ đồ thị của hàm số', 'Nhận dạng đúng đồ thị hàm bậc 3, hàm phân thức bậc 1/1 và phân thức bậc 2/1; nhận biết tâm đối xứng.', 'Xác định dấu hệ số a, b, c, d từ đồ thị hoặc bảng biến thiên cho trước.', 'Giải quyết bài toán tương giao đồ thị và viết phương trình tiếp tuyến tại tâm đối xứng/điểm đặc biệt.', 'Vận dụng tính chất tâm đối xứng hoặc diện tích tam giác gắn với tiệm cận giải toán phân hóa.', 'TD, GT'),
          u('Bài 5: Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn', 'Nhận biết các hàm chi phí biên, doanh thu, lợi nhuận, nồng độ thuốc, vận tốc tối ưu.', 'Thiết lập hàm số biểu diễn đại lượng cần tối ưu từ dữ kiện hình học/kinh tế/vật lí cho trước.', 'Giải bài toán tối ưu hóa vận tốc tàu tiết kiệm nhiên liệu, kích thước bồn chứa, tối đa lợi nhuận.', 'Mô hình hóa tối ưu bài toán thực tế nhiều biến quy về một biến phức tạp.', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương II. Vectơ và hệ trục tọa độ trong không gian',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 6: Vectơ trong không gian', 'Nhận biết khái niệm vectơ trong không gian, quy tắc hình hộp và phép toán vectơ.', 'Biểu diễn vectơ, tính góc giữa hai vectơ và tích vô hướng trong hình lăng trụ/hình hộp.', 'Vận dụng quy tắc hình hộp tính hợp lực của ba lực đồng quy trong không gian.', '', 'TD, MH'),
          u('Bài 7: Hệ trục toạ độ trong không gian', 'Nhận biết hệ trục Oxyz, tọa độ điểm, tọa độ vectơ đơn vị i, j, k và hình chiếu vuông góc.', 'Xác định tọa độ điểm, tọa độ vectơ AB và hình chiếu của điểm lên các trục/mặt phẳng tọa độ.', 'Mô hình hóa vị trí máy bay, trạm phát, căn phòng vào hệ trục tọa độ Oxyz thực tế.', '', 'MH, GT'),
          u('Bài 8: Biểu thức toạ độ của các phép toán vectơ', 'Nhận biết biểu thức tọa độ tổng/hiệu/tích số, công thức trung điểm, trọng tâm, tích vô hướng và độ dài.', 'Tính độ dài đoạn thẳng, góc giữa hai vectơ, kiểm tra ba điểm thẳng hàng/vuông góc trong Oxyz.', 'Giải bài toán radar định vị, tìm tọa độ trực tâm hoặc điểm cách đều trong không gian Oxyz.', 'Giải bài toán cực trị tổng độ dài vectơ |MA + MB + ...| hoặc khoảng cách trong Oxyz.', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương III. Các số đặc trưng đo mức độ phân tán của mẫu số liệu ghép nhóm',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 9: Khoảng biến thiên và khoảng tứ phân vị', 'Nhận biết công thức và ý nghĩa khoảng biến thiên R và khoảng tứ phân vị ΔQ của mẫu ghép nhóm.', 'Tính chính xác khoảng biến thiên R và khoảng tứ phân vị ΔQ = Q3 - Q1 từ bảng tần số ghép nhóm.', 'So sánh độ phân tán giữa hai mẫu số liệu thực tiễn và phát hiện hạn chế của R trước ngoại lệ.', '', 'GT, TD'),
          u('Bài 10: Phương sai và độ lệch chuẩn', 'Nhận biết công thức phương sai s² và độ lệch chuẩn s của mẫu số liệu ghép nhóm.', 'Tính chính xác số trung bình, phương sai và độ lệch chuẩn từ bảng số liệu ghép nhóm.', 'Đánh giá mức độ đồng đều/rủi ro của hai phương án sản xuất hoặc hai lớp học thực tế.', '', 'GT, MH'),
        ],
      },
      {
        chapterName: 'Chương IV. Nguyên hàm và tích phân',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 11: Nguyên hàm', 'Nhận biết định nghĩa, tính chất và bảng nguyên hàm các hàm số sơ cấp cơ bản.', 'Tìm họ nguyên hàm của hàm đa thức, phân thức đơn giản, lượng giác và hàm mũ.', 'Tìm một nguyên hàm F(x) thỏa mãn điều kiện cho trước F(x0) = y0 và ứng dụng tìm quãng đường từ v(t).', '', 'TD, GQ'),
          u('Bài 12: Tích phân', 'Nhận biết công thức Newton – Leibniz và các tính chất cơ bản của tích phân xác định.', 'Tính tích phân các hàm đa thức, mũ, lượng giác và tích phân hàm cho bởi nhiều công thức.', 'Ứng dụng tích phân tính quãng đường chuyển động biến đổi, lượng nước chảy hoặc sản lượng tích lũy.', 'Tính tích phân hàm ẩn dựa vào đẳng thức vi phân f(x) và f\'(x).', 'GQ, MH'),
          u('Bài 13: Ứng dụng hình học của tích phân', 'Nhận biết công thức tích phân tính diện tích hình phẳng và thể tích vật thể, khối tròn xoay.', 'Tính diện tích hình phẳng giới hạn bởi các đường cong và thể tích khối tròn xoay quanh Ox.', 'Giải bài toán thực tế tính diện tích cánh hoa/cổng parabol, thể tích ly rượu/trống đồng/bồn chứa.', 'Tính thể tích phần chung hoặc thiết diện nghiêng thay đổi theo trục.', 'MH, GQ'),
        ],
      },
      {
        chapterName: 'Chương V. Phương pháp toạ độ trong không gian',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 14: Phương trình mặt phẳng', 'Nhận biết vectơ pháp tuyến, phương trình tổng quát mặt phẳng, khoảng cách điểm đến mặt phẳng và hai mặt phẳng song song/vuông góc.', 'Viết phương trình mặt phẳng qua điểm biết VTPT/chứa 3 điểm và tính khoảng cách từ M đến (P).', 'Mô hình hóa mái dốc/sườn núi trong không gian Oxyz để tính khoảng cách và chiều cao.', '', 'TD, MH'),
          u('Bài 15: Phương trình đường thẳng trong không gian', 'Nhận biết vectơ chỉ phương, phương trình tham số, chính tắc và vị trí tương đối hai đường thẳng.', 'Viết phương trình đường thẳng qua 2 điểm/vuông góc mặt phẳng và xét vị trí tương đối hai đường thẳng.', 'Giải bài toán đường đi máy bay, cáp treo, tia sáng va chạm vật cản trong Oxyz.', 'Tìm đường vuông góc chung hoặc điểm trên đường thẳng tối ưu khoảng cách.', 'GQ, MH'),
          u('Bài 16: Công thức tính góc trong không gian', 'Nhận biết công thức cos góc giữa hai đường thẳng, sin góc giữa đường thẳng – mặt phẳng và cos góc hai mặt phẳng.', 'Tính chính xác góc giữa đường thẳng và mặt phẳng hoặc góc giữa hai mặt phẳng trong Oxyz.', 'Giải bài toán thực tế góc nghiêng tia nắng chiếu qua cửa sổ, góc giữa hai mái nhà trong Oxyz.', '', 'GQ, MH'),
          u('Bài 17: Phương trình mặt cầu', 'Nhận biết hai dạng phương trình mặt cầu, tâm I và bán kính R trong không gian Oxyz.', 'Viết phương trình mặt cầu biết tâm – đi qua điểm/tiếp xúc mặt phẳng hoặc đường kính AB.', 'Giải bài toán vùng phủ sóng 5G/radar/GPS và mặt cầu tiếp xúc mặt đất trong Oxyz.', 'Bài toán tương giao mặt cầu – mặt phẳng – đường thẳng giải cực trị khoảng cách.', 'GQ, MH'),
        ],
      },
      {
        chapterName: 'Chương VI. Xác suất có điều kiện',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 18: Xác suất có điều kiện', 'Nhận biết định nghĩa, kí hiệu P(A|B) = P(AB)/P(B) và công thức nhân xác suất tổng quát.', 'Tính xác suất có điều kiện qua bảng số liệu 2x2 hoặc sơ đồ hình cây.', 'Giải bài toán xác suất rút liên tiếp không hoàn lại hoặc phân loại chất lượng hai bước.', '', 'TD, MH'),
          u('Bài 19: Công thức xác suất toàn phần và công thức Bayes', 'Phát biểu công thức xác suất toàn phần và công thức Bayes.', 'Vận dụng sơ đồ hình cây tính xác suất toàn phần và xác suất hậu nghiệm theo Bayes.', 'Giải bài toán chẩn đoán y khoa (dương tính thật/giả), kiểm tra lô hàng nhiều dây chuyền, lọc thư rác.', 'Bài toán Bayes hai tầng điều kiện nối tiếp.', 'MH, GQ'),
        ],
      },
    ],
  },
  'Vật lý': {
    10: [
      {
        chapterName: 'Chương I. Mở đầu',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Làm quen với Vật lí', 'Nêu được đối tượng nghiên cứu của Vật lí và các bước trong phương pháp thực nghiệm.', 'Phân biệt phương pháp thực nghiệm với phương pháp mô hình trong nghiên cứu Vật lí.', 'Liên hệ vai trò của Vật lí với sự phát triển công nghệ hiện đại.', '', 'NT, GT'),
          u('Bài 2: Các quy tắc an toàn trong phòng thực hành Vật lí', 'Nhận biết biển báo an toàn và các nguy cơ mất an toàn về điện, nhiệt, quang học.', 'Giải thích quy tắc bảo đảm an toàn khi sử dụng thiết bị thí nghiệm.', 'Xử lí tình huống giả định xảy ra sự cố trong phòng thực hành.', '', 'NT, VD'),
          u('Bài 3: Thực hành tính sai số trong phép đo. Ghi kết quả đo', 'Phân biệt sai số ngẫu nhiên và sai số hệ thống, phép đo trực tiếp và gián tiếp.', 'Tính sai số tuyệt đối, sai số tỉ đối và viết kết quả đo đúng chữ số có nghĩa.', 'Tính sai số phép đo gián tiếp trong thí nghiệm cơ học.', '', 'TH, VD'),
        ],
      },
      {
        chapterName: 'Chương II. Động học',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 4: Độ dịch chuyển và quãng đường đi được', 'Phân biệt quãng đường đi được (vô hướng) và độ dịch chuyển (vectơ).', 'Tính quãng đường và độ lớn độ dịch chuyển khi vật chuyển động đổi hướng hoặc trên đường tròn.', 'Vận dụng tổng hợp độ dịch chuyển xác định vị trí vật chuyển động nhiều đoạn.', '', 'NT, TH'),
          u('Bài 5: Tốc độ và vận tốc', 'Phân biệt tốc độ trung bình/tức thời và vận tốc trung bình/tức thời.', 'Tính tốc độ trung bình, vận tốc trung bình và tổng hợp vận tốc cộng tuyến/vuông góc.', 'Giải bài toán ca nô qua sông hoặc máy bay bay trong gió.', '', 'TH, VD'),
          u('Bài 6: Thực hành: Đo tốc độ của vật chuyển động', 'Nhận biết cấu tạo cổng quang điện và đồng hồ đo thời gian hiện số.', 'Xử lí số liệu bảng thời gian để xác định tốc độ trung bình và tốc độ tức thời.', 'Đánh giá nguyên nhân gây sai số trong thí nghiệm đo tốc độ.', '', 'TH, GT'),
          u('Bài 7: Đồ thị độ dịch chuyển – thời gian', 'Nhận biết dạng đồ thị (d - t) của chuyển động thẳng đều và tốc độ là hệ số góc đồ thị.', 'Đọc vị trí, thời điểm gặp nhau và tính vận tốc từ độ dốc đường thẳng trên đồ thị (d - t).', 'Lập phương trình và vẽ đồ thị (d - t) cho bài toán hai xe chuyển động.', '', 'NT, TH'),
          u('Bài 8: Chuyển động biến đổi. Gia tốc', 'Nêu được khái niệm gia tốc a = Δv/Δt và đặc điểm vectơ gia tốc.', 'Tính độ lớn gia tốc và phân biệt chuyển động nhanh dần hay chậm dần qua dấu của a và v.', 'Tính gia tốc hãm phanh/tăng tốc của xe trong thực tiễn giao thông.', '', 'NT, TH'),
          u('Bài 9: Chuyển động thẳng biến đổi đều', 'Nhận biết các công thức vận tốc v = v0 + at, độ dịch chuyển và đồ thị (v - t).', 'Tính vận tốc, thời gian, quãng đường và đọc diện tích/độ dốc đồ thị (v - t).', 'Giải bài toán chuyển động nhiều giai đoạn hoặc hai xe gặp nhau trong chuyển động thẳng BĐĐ.', 'Bài toán cực trị thời gian/khoảng cách hai xe chuyển động thẳng BĐĐ.', 'TH, VD'),
          u('Bài 10: Sự rơi tự do', 'Nêu được đặc điểm và công thức của sự rơi tự do không kể sức cản không khí.', 'Tính thời gian rơi, vận tốc chạm đất và độ cao ban đầu của vật rơi tự do.', 'Giải bài toán giọt nước rơi liên tiếp hoặc tìm quãng đường vật rơi trong giây cuối.', '', 'TH, VD'),
          u('Bài 11: Thực hành: Đo gia tốc rơi tự do', 'Nhận biết dụng cụ và công thức xác định g = 2s/t² trong thí nghiệm rơi tự do.', 'Tính giá trị trung bình của g và sai số phép đo từ bảng số liệu thí nghiệm.', 'Phân tích ảnh hưởng lực cản không khí đến kết quả đo gia tốc rơi tự do.', '', 'TH, VD'),
          u('Bài 12: Chuyển động ném', 'Phân tích chuyển động ném ngang thành hai chuyển động thành phần theo Ox và Oy.', 'Tính thời gian chạm đất, tầm xa và vận tốc vật ném ngang ở độ cao h.', 'Giải bài toán máy bay thả hàng cứu trợ hoặc ném xiên mục tiêu thực tế.', '', 'TH, VD'),
        ],
      },
      {
        chapterName: 'Chương III. Động lực học',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 13: Tổng hợp và phân tích lực. Cân bằng lực', 'Phát biểu quy tắc tổng hợp lực đồng quy và điều kiện cân bằng của chất điểm.', 'Tính độ lớn hợp lực hai lực đồng quy và phân tích lực theo hai phương vuông góc.', 'Giải bài toán cân bằng vật treo bởi hai dây hoặc đặt trên mặt phẳng nghiêng không ma sát.', '', 'NT, TH'),
          u('Bài 14: Định luật 1 Newton', 'Phát biểu định luật 1 Newton và nêu được ý nghĩa của quán tính.', 'Giải thích hiện tượng vật lí gắn với quán tính trong đời sống giao thông.', 'Vận dụng tính chất quán tính phân tích chuyển động hành khách trên xe.', '', 'NT, GT'),
          u('Bài 15: Định luật 2 Newton', 'Phát biểu định luật 2 Newton a = F/m và nêu ý nghĩa khối lượng mức quán tính.', 'Tính gia tốc, hợp lực tác dụng lên vật và liên hệ đồ thị F – a.', 'Phối hợp định luật 2 Newton với công thức động học giải bài toán lực kéo.', '', 'TH, VD'),
          u('Bài 16: Định luật 3 Newton', 'Phát biểu định luật 3 Newton về cặp lực – phản lực trực đối khác điểm đặt.', 'Phân biệt cặp lực trực đối của định luật 3 Newton với cặp lực cân bằng.', 'Giải thích nguyên lí chuyển động của tên lửa, bơi lội, bước đi nhờ phản lực.', '', 'NT, GT'),
          u('Bài 17: Trọng lực và lực căng', 'Phân biệt trọng lượng với khối lượng và nêu bản chất lực căng dây T.', 'Tính trọng lực P = mg và lực căng dây trong hệ vật treo tĩnh học/chuyển động thẳng.', 'Giải bài toán thang máy chuyển động có gia tốc bằng lực kế/cân.', '', 'TH, VD'),
          u('Bài 18: Lực ma sát', 'Phân biệt lực ma sát trượt, ma sát nghỉ, ma sát lăn và công thức F_ms = μN.', 'Tính lực ma sát trượt và gia tốc của vật chuyển động có ma sát trên mặt ngang/nghiêng.', 'Giải thích vai trò có lợi/có hại của ma sát trong giao thông và kĩ thuật.', '', 'TH, VD'),
          u('Bài 19: Lực cản và lực nâng', 'Nhận biết sự phụ thuộc của lực cản chất lưu và sự xuất hiện lực đẩy Archimedes.', 'Tính lực đẩy Archimedes tác dụng lên vật chìm/nổi và phân tích cân bằng lực khi rơi trong không khí.', 'Giải bài toán dù lượn hoặc tàu thủy chở hàng theo lực nâng Archimedes.', '', 'NT, VD'),
          u('Bài 20: Một số ví dụ về cách giải các bài toán thuộc phần động lực học', 'Nêu các bước phân tích lực, chọn hệ trục tọa độ và viết phương trình định luật 2 Newton.', 'Giải bài toán vật trượt trên mặt phẳng nghiêng có ma sát hoặc hệ hai vật nối dây qua ròng rọc.', 'Giải bài toán chuyển động nhiều giai đoạn kết hợp ma sát và lực kéo chếch góc α.', '', 'VD'),
          u('Bài 21: Moment lực. Cân bằng của vật rắn', 'Phát biểu khái niệm moment lực M = F·d và quy tắc moment lực cho vật có trục quay cố định.', 'Tính moment lực và xác định lực cân bằng trên đòn bẩy, thanh cứng có trục quay.', 'Giải bài toán cân bằng thanh tựa tường hoặc cẩu tháp thực tế.', '', 'TH, VD'),
          u('Bài 22: Thực hành: Tổng hợp lực', 'Trình bày phương án bố trí lực kế đo hợp lực hai lực đồng quy/song song.', 'Xử lí số liệu kiểm chứng quy tắc hình bình hành và quy tắc hợp lực song song.', 'Phân tích sai số thực nghiệm khi đọc góc dây và số chỉ lực kế.', '', 'TH, GT'),
        ],
      },
      {
        chapterName: 'Chương IV. Năng lượng, công, công suất',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 23: Năng lượng. Công cơ học', 'Nhận biết công thức tính công A = F·s·cosα và ý nghĩa công phát động/công cản.', 'Tính công của trọng lực, lực kéo, lực ma sát trên đoạn đường dịch chuyển.', 'Phân tích sự truyền và chuyển hóa năng lượng trong máy cơ đơn giản.', '', 'NT, TH'),
          u('Bài 24: Công suất', 'Nhận biết định nghĩa công suất P = A/t = F·v và đơn vị Oát (W), mã lực (HP).', 'Tính công suất trung bình và công suất tức thời của động cơ ô tô, cần cẩu.', 'Tính lực kéo cực đại khi động cơ chuyển động đều với công suất định mức.', '', 'TH, VD'),
          u('Bài 25: Động năng, thế năng', 'Nhận biết công thức động năng W_đ = 1/2mv² và thế năng trọng trường W_t = mgh.', 'Tính động năng, thế năng tại độ cao chọn mốc và vận dụng định lí động năng.', 'Giải bài toán xe hãm phanh trượt hoặc đạn xuyên tấm gỗ bằng định lí động năng.', '', 'TH, VD'),
          u('Bài 26: Cơ năng và định luật bảo toàn cơ năng', 'Phát biểu định luật bảo toàn cơ năng khi vật chỉ chịu tác dụng của lực thế.', 'Tính vận tốc, độ cao cực đại của vật ném/con lắc bằng định luật bảo toàn cơ năng.', 'Giải bài toán bảo toàn cơ năng kết hợp lực cản/ma sát biến thiên năng lượng.', 'Bài toán con lắc vướng đinh hoặc vật rời khỏi mặt cầu.', 'TH, VD'),
          u('Bài 27: Hiệu suất', 'Nhận biết công thức hiệu suất H = A_ích / A_tp = P_ích / P_tp (≤ 100%).', 'Tính hiệu suất của máy bơm nước, mặt phẳng nghiêng, động cơ nhiệt.', 'Thiết kế giải pháp nâng cao hiệu suất năng lượng trong đời sống.', '', 'TH, VD'),
        ],
      },
      {
        chapterName: 'Chương V. Động lượng',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 28: Động lượng', 'Nhận biết định nghĩa vectơ động lượng p = m·v và xung lượng của lực F·Δt = Δp.', 'Tính động lượng của một vật và tổng động lượng của hệ hai vật cùng/ngược/vuông góc.', 'Vận dụng xung lượng lực giải thích đệm khí, mũ bảo hiểm giảm lực va chạm.', '', 'NT, TH'),
          u('Bài 29: Định luật bảo toàn động lượng', 'Phát biểu định luật bảo toàn động lượng của hệ cô lập và phân biệt va chạm mềm/đàn hồi.', 'Tính vận tốc các vật sau va chạm mềm hoặc chuyển động bằng phản lực (súng giật lùi, pháo hoa).', 'Giải bài toán đạn nổ bay theo hai phương vuông góc/tạo góc α kết hợp cơ năng.', '', 'TH, VD'),
          u('Bài 30: Thực hành: Xác định động lượng của vật trước và sau va chạm', 'Mô tả phương án dùng đệm khí và cổng quang đo vận tốc hai xe va chạm.', 'Kiểm chứng định luật bảo toàn động lượng từ bảng số liệu thí nghiệm va chạm mềm/đàn hồi.', 'Đánh giá mức độ hao hụt động lượng do ma sát nhỏ còn lại.', '', 'TH, GT'),
        ],
      },
      {
        chapterName: 'Chương VI. Chuyển động tròn',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 31: Động học của chuyển động tròn đều', 'Nhận biết tốc độ góc ω, chu kì T, tần số f và liên hệ v = ω·r.', 'Tính tốc độ dài, tốc độ góc, số vòng quay của vệ tinh nhân tạo, kim đồng hồ, bánh xe.', 'Tính góc quét hoặc số lần gặp nhau của hai vật chuyển động tròn đều.', '', 'NT, TH'),
          u('Bài 32: Lực hướng tâm và gia tốc hướng tâm', 'Nhận biết công thức gia tốc hướng tâm a_ht = v²/r = ω²r và bản chất lực hướng tâm.', 'Tính lực hướng tâm tác dụng lên ô tô qua cầu vồng/khúc cua hoặc vệ tinh quanh Trái Đất.', 'Giải bài toán tốc độ tối đa để xe không bị trượt văng khi vào đường cong nghiêng/phẳng.', '', 'TH, VD'),
        ],
      },
      {
        chapterName: 'Chương VII. Biến dạng của vật rắn. Áp suất chất lỏng',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 33: Biến dạng của vật rắn', 'Phân biệt biến dạng kéo, biến dạng nén và phát biểu định luật Hooke F = k|Δl|.', 'Tính độ cứng k và độ dãn của lò xo khi treo vật nặng ở trạng thái cân bằng.', 'Giải bài toán cắt ghép lò xo hoặc cân bằng vật trên lò xo đặt nghiêng.', '', 'TH, VD'),
          u('Bài 34: Khối lượng riêng. Áp suất chất lỏng', 'Nhận biết công thức khối lượng riêng ρ = m/V, áp suất chất lỏng Δp = ρgΔh và áp suất tuyệt đối.', 'Tính áp suất chất lỏng ở độ sâu h và lực tác dụng lên pít-tông máy nén thủy lực.', 'Giải bài toán ống chữ U nhiều chất lỏng không hòa trộn hoặc tàu ngầm lặn sâu.', '', 'TH, VD'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương I. Dao động',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Dao động điều hòa', 'Nhận biết li độ, biên độ A, pha ban đầu φ, chu kì T, tần số f từ thí nghiệm/đồ thị hình sin.', 'Đọc được biên độ, chu kì và tần số dao động từ đồ thị li độ – thời gian.', 'So sánh pha và xác định trạng thái chuyển động của hai dao động từ đồ thị.', '', 'NT, TH'),
          u('Bài 2: Mô tả dao động điều hòa', 'Nhận biết phương trình x = A cos(ωt + φ) và khái niệm độ lệch pha hai dao động.', 'Viết phương trình dao động điều hòa và tính li độ tại thời điểm t cho trước.', 'Xác định thời điểm vật đi qua vị trí x lần thứ n hoặc quãng đường vật đi được.', '', 'TH, VD'),
          u('Bài 3: Vận tốc, gia tốc trong dao động điều hòa', 'Nhận biết phương trình v(t), a(t), giá trị cực đại ωA, ω²A và hệ thức độc lập thời gian.', 'Tính vận tốc, gia tốc tại li độ x bằng công thức độc lập v²/ω² + x² = A².', 'Phân tích đồ thị (v - t), (a - t) và đồ thị pha v - x.', '', 'TH, VD'),
          u('Bài 4: Bài tập về dao động điều hòa', 'Tổng hợp kiến thức viết phương trình x, v, a và xác định pha dao động.', 'Giải bài toán đồ thị dao động điều hòa trích xuất thông số A, T, φ.', 'Giải quyết bài toán khoảng thời gian vật thỏa mãn điều kiện li độ/vận tốc trong một chu kì.', '', 'VD'),
          u('Bài 5: Động năng. Thế năng. Sự chuyển hóa năng lượng trong dao động điều hòa', 'Nhận biết biểu thức động năng, thế năng và cơ năng E = 1/2mω²A² không đổi.', 'Tính động năng, thế năng và vị trí có động năng bằng n lần thế năng; chu kì T của con lắc lò xo/đơn.', 'Phân tích đồ thị biến thiên động năng, thế năng và giải bài toán con lắc lò xo thẳng đứng.', '', 'TH, VD'),
          u('Bài 6: Dao động tắt dần. Dao động cưỡng bức. Hiện tượng cộng hưởng', 'Phân biệt dao động tắt dần, dao động duy trì, dao động cưỡng bức và điều kiện cộng hưởng f = f0.', 'Giải thích hiện tượng cộng hưởng cơ có lợi/có hại (cầu, nhạc cụ, giảm xóc xe).', 'Tính vận tốc xe đi qua ổ gà/thanh ray gây cộng hưởng xóc mạnh nhất.', '', 'NT, VD'),
          u('Bài 7: Bài tập về sự chuyển hóa năng lượng trong dao động điều hòa', 'Nhận biết bảo toàn cơ năng và độ giảm cơ năng do ma sát trong dao động tắt dần.', 'Tính quãng đường đi được đến khi dừng lại trong dao động tắt dần ma sát khô.', 'Giải bài toán va chạm gắn vật vào hệ con lắc lò xo rồi dao động điều hòa.', '', 'VD'),
        ],
      },
      {
        chapterName: 'Chương II. Sóng',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 8: Mô tả sóng', 'Nhận biết bước sóng λ, biên độ, chu kì, tần số và công thức truyền sóng λ = v·T = v/f.', 'Tính bước sóng, tốc độ truyền sóng và đọc thông số từ đồ thị sóng u - x hoặc u - t.', 'Xác định chiều truyền sóng và tốc độ dao động cực đại của phần tử môi trường.', '', 'NT, TH'),
          u('Bài 9: Sóng ngang, sóng dọc, sự truyền năng lượng của sóng cơ', 'Phân biệt sóng ngang, sóng dọc (môi trường truyền) và sự truyền năng lượng sóng.', 'Giải thích bản chất sóng âm (hạ âm, âm nghe được, siêu âm) và sự truyền sóng địa chấn.', 'Tính toán độ sâu đáy biển qua phản xạ sóng siêu âm (sonar).', '', 'NT, VD'),
          u('Bài 10: Thực hành: Đo tần số của sóng âm', 'Mô tả cách dùng dao động kí điện tử hoặc ứng dụng thu âm xác định chu kì T sóng âm.', 'Tính tần số âm thoa/nốt nhạc từ đồ thị dao động kí cho trước.', 'Đánh giá sai số phép đo tần số sóng âm.', '', 'TH, GT'),
          u('Bài 11: Sóng điện từ', 'Nhận biết tính chất chung của sóng điện từ, tốc độ c = 3·10⁸ m/s và thang sóng điện từ.', 'Sắp xếp thứ tự bước sóng/tần số từ sóng vô tuyến, hồng ngoại, ánh sáng nhìn thấy, tử ngoại, tia X, gamma.', 'Tính bước sóng/tần số sóng truyền thông vô tuyến, ánh sáng đơn sắc trong chân không.', '', 'NT, TH'),
          u('Bài 12: Giao thoa sóng', 'Nêu điều kiện giao thoa hai nguồn kết hợp, vị trí cực đại/cực tiểu sóng cơ và công thức giao thoa ánh sáng Y-âng i = λD/a.', 'Tính khoảng vân i, bước sóng λ trong thí nghiệm Y-âng và số cực đại giữa hai nguồn kết hợp.', 'Giải bài toán giao thoa ánh sáng đa sắc/ánh sáng trắng tìm số bức xạ cho vân sáng tại tọa độ x.', '', 'TH, VD'),
          u('Bài 13: Sóng dừng', 'Phân biệt nút sóng, bụng sóng và điều kiện có sóng dừng trên dây hai đầu cố định/một đầu tự do.', 'Tính số bụng, số nút sóng và bước sóng sóng dừng trên dây đàn hồi/ống sáo.', 'Giải thích sự hình thành âm cơ bản và các họa âm trên dây đàn.', '', 'NT, TH'),
          u('Bài 14: Bài tập về sóng dừng', 'Nhận diện các thông số bước sóng, tần số, chiều dài dây từ hình ảnh sóng dừng.', 'Tính biên độ dao động tại một điểm cách nút/bụng đoạn d và tốc độ truyền sóng.', 'Giải bài toán thay đổi tần số liên tiếp tạo ra sóng dừng trên cùng sợi dây.', '', 'VD'),
          u('Bài 15: Thực hành: Đo tốc độ truyền âm', 'Nhận biết nguyên lí cộng hưởng cột khí thay đổi chiều cao mực nước trong ống trụ.', 'Tính tốc độ truyền âm trong không khí từ các chiều cao l1, l2 liên tiếp cho âm to nhất.', 'So sánh kết quả thực nghiệm với giá trị chuẩn phụ thuộc nhiệt độ không khí.', '', 'TH, VD'),
        ],
      },
      {
        chapterName: 'Chương III. Điện trường',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 16: Lực tương tác giữa hai điện tích', 'Phát biểu định luật Coulomb F = k|q1q2|/(εr²) và nêu tính chất lực tương tác đẩy/hút.', 'Tính độ lớn lực tĩnh điện giữa hai điện tích điểm trong chân không và điện môi.', 'Giải bài toán cân bằng điện tích thứ ba hoặc hai quả cầu nhỏ tích điện treo bằng dây.', '', 'TH, VD'),
          u('Bài 17: Khái niệm điện trường', 'Nhận biết định nghĩa cường độ điện trường E = F/q, điện trường điểm E = k|Q|/(εr²) và đường sức điện.', 'Tính và tổng hợp vectơ cường độ điện trường do 2–3 điện tích điểm gây ra tại M.', 'Tìm vị trí điểm có cường độ điện trường triệt tiêu hoặc có độ lớn cực đại.', '', 'TH, VD'),
          u('Bài 18: Điện trường đều', 'Nhận biết đặc điểm điện trường đều giữa hai bản kim loại phẳng song song và hệ thức E = U/d.', 'Tính cường độ điện trường, gia tốc và vận tốc của hạt mang điện bay dọc/vuông góc đường sức.', 'Giải bài toán chuyển động ném ngang của electron trong ống phóng tia điện tử/máy in phun mực.', '', 'TH, VD'),
          u('Bài 19: Thế năng điện', 'Nhận biết công thức công của lực điện A = qEd và tính chất thế của trường tĩnh điện.', 'Tính công lực điện dịch chuyển điện tích giữa hai điểm và thế năng điện tại điểm M.', 'Vận dụng bảo toàn năng lượng tính động năng/vận tốc của hạt tích điện.', '', 'TH, VD'),
          u('Bài 20: Điện thế', 'Nhận biết khái niệm điện thế V, hiệu điện thế U_MN = V_M - V_N và hệ thức U = Ed.', 'Tính điện thế, hiệu điện thế giữa hai điểm và liên hệ A_MN = qU_MN.', 'Phân tích mối liên hệ thế năng – công – hiệu điện thế trong tĩnh điện.', '', 'NT, TH'),
          u('Bài 21: Tụ điện', 'Nhận biết điện dung C = Q/U, tụ điện phẳng và công thức năng lượng điện trường tụ điện W = 1/2CU².', 'Tính điện tích, hiệu điện thế, năng lượng của tụ đơn và bộ tụ ghép nối tiếp/song song.', 'Giải bài toán ngắt hoặc giữ nguồn rồi thay đổi khoảng cách bản tụ / điện môi.', 'Tính năng lượng tiêu tán hoặc điện tích dịch chuyển qua khóa K khi đóng mạch nhiều tụ.', 'TH, VD'),
        ],
      },
      {
        chapterName: 'Chương IV. Dòng điện, mạch điện',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 22: Cường độ dòng điện', 'Nhận biết định nghĩa cường độ dòng điện I = Δq/Δt, dòng điện không đổi và liên hệ tốc độ dịch chuyển có hướng.', 'Tính điện lượng chuyển qua tiết diện dây, số electron dịch chuyển và mật độ dòng.', 'Tính vận tốc trôi trung bình của electron tự do trong dây dẫn kim loại.', '', 'NT, TH'),
          u('Bài 23: Điện trở. Định luật Ohm', 'Phát biểu định luật Ohm cho đoạn mạch, đặc tuyến Vôn-Ampe của dây kim loại/nhiệt điện trở/đèn sợi đốt.', 'Tính điện trở đoạn mạch, dòng điện qua mạch nối tiếp/song song và đọc đường đặc tuyến I-U.', 'Phân tích sự thay đổi điện trở đèn sợi đốt và nhiệt điện trở theo nhiệt độ.', '', 'TH, VD'),
          u('Bài 24: Nguồn điện', 'Nhận biết suất điện động E = A/q, điện trở trong r và định luật Ohm cho toàn mạch I = E/(R_N + r).', 'Tính cường độ dòng điện, hiệu điện thế mạch ngoài U_N = E - Ir và hiện tượng đoản mạch.', 'Giải bài toán mạch kín hỗn hợp kết hợp biến trở hoặc ampe kế/vôn kế.', '', 'TH, VD'),
          u('Bài 25: Năng lượng và công suất điện', 'Nhận biết công thức năng lượng điện tiêu thụ A = UIt, công suất P = UI và công suất tỏa nhiệt.', 'Tính điện năng tiêu thụ, tiền điện, công suất mạch ngoài và hiệu suất nguồn điện.', 'Tìm giá trị biến trở R để công suất mạch ngoài cực đại.', 'Bài toán tối ưu công suất trên biến trở khi mạch có thêm điện trở phụ.', 'TH, VD'),
          u('Bài 26: Thực hành: Đo suất điện động và điện trở trong của pin điện hóa', 'Trình bày sơ đồ mạch điện biến trở và biểu thức U = E - Ir.', 'Xác định suất điện động E và điện trở trong r từ đồ thị thực nghiệm U phụ thuộc I.', 'Đánh giá sai số hệ thống do nội trở của vôn kế/ampe kế gây ra.', '', 'TH, GT'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chương I. Vật lí nhiệt',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Cấu trúc của chất. Sự chuyển thể', 'Mô tả mô hình động học phân tử về cấu tạo chất và quá trình nóng chảy, hóa hơi, ngưng tụ.', 'Giải thích sự khác nhau về thể tích, hình dạng của chất rắn, lỏng, khí dựa trên tương tác phân tử.', 'Đọc đường biểu diễn sự thay đổi nhiệt độ theo thời gian khi đun nóng chất rắn chuyển thể.', '', 'NT, GT'),
          u('Bài 2: Nội năng. Định luật I của nhiệt động lực học', 'Nhận biết định nghĩa nội năng, hai cách làm biến đổi nội năng và hệ thức ΔU = A + Q kèm quy ước dấu.', 'Tính độ biến thiên nội năng ΔU, công A và nhiệt lượng Q trao đổi của khối khí.', 'Vận dụng định luật I NĐLH giải bài toán xylanh – pít-tông giãn nở sinh công hoặc động cơ nhiệt.', '', 'NT, VD'),
          u('Bài 3: Nhiệt độ. Thang nhiệt độ – nhiệt kế', 'Phân biệt thang nhiệt độ Celsius (°C) và thang nhiệt độ tuyệt đối Kelvin (K), T(K) = t(°C) + 273.', 'Chuyển đổi độ chia giữa thang nhiệt độ Celsius, Kelvin và thang tự chọn của nhiệt kế hỏng.', 'Giải thích nguyên lí cấu tạo các loại nhiệt kế thủy ngân, hồng ngoại, cặp nhiệt điện.', '', 'NT, TH'),
          u('Bài 4: Nhiệt dung riêng', 'Nhận biết định nghĩa nhiệt dung riêng c và công thức nhiệt lượng Q = mcΔT.', 'Tính nhiệt lượng cần truyền, nhiệt độ cân bằng khi trộn các chất không chuyển thể và hiệu suất ấm đun.', 'Xử lí số liệu thí nghiệm đo nhiệt dung riêng của nước qua oát kế và nhiệt lượng kế.', '', 'TH, VD'),
          u('Bài 5: Nhiệt nóng chảy riêng', 'Nhận biết khái niệm nhiệt nóng chảy riêng λ và công thức Q = λ·m.', 'Tính nhiệt lượng cần thiết làm nóng chảy hoàn toàn/một phần khối chất rắn ở nhiệt độ nóng chảy.', 'Giải bài toán cân bằng nhiệt có nước đá tan trong nước ấm hoặc thí nghiệm đo λ nước đá.', '', 'TH, VD'),
          u('Bài 6: Nhiệt hóa hơi riêng', 'Nhận biết khái niệm nhiệt hóa hơi riêng L và công thức Q = L·m.', 'Tính nhiệt lượng hóa hơi nước sôi và lượng hơi nước ngưng tụ giải phóng nhiệt lượng.', 'Giải bài toán thực tế đun sôi bay hơi hoặc xác định L nước từ đồ thị khối lượng – thời gian.', '', 'TH, VD'),
          u('Bài 7: Bài tập về vật lí nhiệt', 'Tổng hợp công thức ΔU = A + Q và các nhiệt chuyển thể c, λ, L.', 'Giải bài toán hỗn hợp đa quá trình từ nước đá dưới 0°C đến hóa hơi.', 'Phân tích đồ thị quá trình chuyển thể liên hoàn gắn hiệu suất và sai số thực nghiệm.', '', 'VD'),
        ],
      },
      {
        chapterName: 'Chương II. Khí lí tưởng',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 8: Mô hình động học phân tử chất khí', 'Nêu các giả thiết mô hình khí lí tưởng và chuyển động Brown.', 'Giải thích áp suất khí lên thành bình dựa trên va chạm phân tử.', 'Mô tả ảnh hưởng nhiệt độ tới vận tốc chuyển động nhiệt phân tử khí.', '', 'NT, GT'),
          u('Bài 9: Định luật Boyle', 'Phát biểu định luật Boyle cho quá trình đẳng nhiệt p1V1 = p2V2 và nhận dạng đường đẳng nhiệt hypebol.', 'Tính áp suất hoặc thể tích khí trong quá trình đẳng nhiệt và đọc đồ thị p - V.', 'Giải bài toán bơm không khí vào bóng/bình kín hoặc bọt khí nổi từ đáy hồ lên mặt nước.', '', 'TH, VD'),
          u('Bài 10: Định luật Charles', 'Phát biểu định luật Charles cho quá trình đẳng áp V1/T1 = V2/T2 và khái niệm không độ tuyệt đối.', 'Tính thể tích/nhiệt độ tuyệt đối khí trong quá trình đẳng áp và đọc đồ thị V - T, V - t.', 'Vận dụng định luật Charles giải bài toán khí cầu nóng hoặc ống thủy tinh cột thủy ngân nằm ngang.', '', 'TH, VD'),
          u('Bài 11: Phương trình trạng thái của khí lí tưởng', 'Viết phương trình trạng thái pV/T = const và phương trình Clapeyron pV = nRT.', 'Tính áp suất, thể tích, nhiệt độ hoặc số mol khối khí khi cả 3 thông số đều biến đổi.', 'Giải bài toán bình thông nhau có van đóng mở, đẩy pít-tông có lò xo/ma sát hoặc ống thủy ngân thẳng đứng.', 'Bài toán nhiều ngăn khí cân bằng thay đổi nhiệt độ đồng thời.', 'TH, VD'),
          u('Bài 12: Áp suất khí theo mô hình động học phân tử. Quan hệ giữa động năng phân tử và nhiệt độ', 'Viết biểu thức áp suất p = (1/3)μmv̄² và động năng tịnh tiến trung bình E_đ = (3/2)kT.', 'Tính căn bậc hai trung bình bình phương tốc độ v_rms và động năng phân tử theo nhiệt độ K.', 'Giải thích liên hệ vĩ mô p, T với chuyển động vi mô phân tử khí.', '', 'NT, TH'),
          u('Bài 13: Bài tập về khí lí tưởng', 'Tổng hợp các định luật chất khí và đồ thị chu trình p-V, V-T, p-T.', 'Vẽ chuyển đổi đồ thị chu trình kín giữa các hệ tọa độ trạng thái khí.', 'Giải bài toán thực tế bình nén khí cứu hộ, máy nén khí đa chu kì.', '', 'VD'),
        ],
      },
      {
        chapterName: 'Chương III. Từ trường',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 14: Từ trường', 'Nhận biết tương tác từ, khái niệm đường sức từ và quy tắc nắm tay phải xác định chiều từ trường dòng điện.', 'Mô tả hình dạng đường sức từ của nam châm thẳng, dây thẳng dài, vòng dây tròn và ống dây.', 'Xác định chiều từ trường tổng hợp hoặc cực từ ống dây trong thí nghiệm thực tiễn.', '', 'NT, TH'),
          u('Bài 15: Lực từ tác dụng lên dây dẫn mang dòng điện. Cảm ứng từ', 'Nêu quy tắc bàn tay trái, đơn vị Tesla (T) và công thức F = BIℓ sinα.', 'Tính lực từ tác dụng lên đoạn dây dẫn thẳng mang dòng điện đặt trong từ trường đều.', 'Giải bài toán cân bằng thanh dẫn trượt/treo trên hai dây trong từ trường đều (cân dòng điện).', '', 'TH, VD'),
          u('Bài 16: Từ thông. Hiện tượng cảm ứng điện từ', 'Nhận biết từ thông Φ = BScosα (Wb), định luật Lenz và định luật Faraday e_c = -ΔΦ/Δt.', 'Xác định chiều dòng điện cảm ứng theo định luật Lenz và tính suất điện động cảm ứng trung bình.', 'Giải bài toán thanh dẫn chuyển động cắt đường sức từ nối điện trở tạo dòng điện cảm ứng.', '', 'TH, VD'),
          u('Bài 17: Máy phát điện xoay chiều', 'Nêu cấu tạo (phần cảm, phần ứng), nguyên lí hoạt động máy phát điện xoay chiều và đại lượng hiệu dụng I, U.', 'Viết biểu thức suất điện động, điện áp, cường độ dòng điện xoay chiều và tính giá trị tức thời/hiệu dụng.', 'Giải bài toán truyền tải điện năng bằng máy biến áp lí tưởng.', '', 'NT, VD'),
          u('Bài 18: Ứng dụng hiện tượng cảm ứng điện từ', 'Nêu nguyên lí hoạt động của bếp từ, đàn ghi ta điện, phanh từ và máy biến áp.', 'Giải thích sự xuất hiện dòng điện Foucault (dòng cảm ứng) trong ứng dụng kĩ thuật và cách hạn chế tổn hao.', 'Tính công suất tỏa nhiệt hoặc hiệu quả ứng dụng máy biến áp thực tế.', '', 'NT, VD'),
          u('Bài 19: Điện từ trường. Mô hình sóng điện từ', 'Nêu quan hệ biến thiên giữa điện trường xoáy và từ trường biến thiên; đặc điểm sóng điện từ truyền ngang.', 'Xác định chiều ba vectơ E, B, v vuông góc nhau bằng quy tắc tam diện thuận khi sóng điện từ lan truyền.', 'Giải thích cơ chế truyền sóng thông tin liên lạc và ứng dụng bước sóng vô tuyến.', '', 'NT, TH'),
          u('Bài 20: Bài tập về từ trường', 'Tổng hợp kiến thức lực từ, từ thông, cảm ứng điện từ và dòng điện xoay chiều.', 'Đọc đồ thị từ thông Φ(t) hoặc suất điện động xoay chiều e(t) để tìm tần số, pha, giá trị cực đại.', 'Giải bài toán khung dây quay trong từ trường đều tích hợp nhiệt lượng tỏa ra trên điện trở.', '', 'VD'),
        ],
      },
      {
        chapterName: 'Chương IV. Vật lí hạt nhân',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 21: Cấu trúc hạt nhân', 'Nhận biết kết quả thí nghiệm tán xạ hạt α, kí hiệu hạt nhân A_Z X, đồng vị và bán kính hạt nhân.', 'Tính số proton, neutron, khối lượng riêng hạt nhân và bán kính hạt nhân R = 1,2·10⁻¹⁵ A^(1/3).', 'Giải thích sự phân bố khối lượng và điện tích tập trung tại hạt nhân nguyên tử.', '', 'NT, TH'),
          u('Bài 22: Phản ứng hạt nhân và năng lượng liên kết', 'Phát biểu các định luật bảo toàn trong phản ứng hạt nhân, công thức độ hụt khối Δm và năng lượng liên kết riêng.', 'Cân bằng phương trình phản ứng hạt nhân; tính năng lượng liên kết, độ bền vững và năng lượng tỏa/thu.', 'So sánh độ bền vững hạt nhân và tính năng lượng tỏa ra từ phản ứng nhiệt hạch/phân hạch 1 gam nhiên liệu.', '', 'TH, VD'),
          u('Bài 23: Hiện tượng phóng xạ', 'Phân biệt bản chất tia α, β⁻, β⁺, γ và phát biểu định luật phóng xạ N(t) = N0·2^(-t/T), độ phóng xạ H.', 'Tính số hạt/khối lượng chất còn lại, khối lượng bị phân rã, tỉ số hạt con/hạt mẹ và độ phóng xạ.', 'Giải bài toán định tuổi cổ vật carbon ¹⁴C, đá địa chất hoặc tính liều phóng xạ an toàn y học.', 'Bài toán tổng hợp định luật phóng xạ kết hợp động lượng hạt nhân giật lùi.', 'TH, VD'),
          u('Bài 24: Công nghiệp hạt nhân', 'Nêu nguyên lí lò phản ứng phân hạch dây chuyền, phản ứng nhiệt hạch và các ứng dụng hạt nhân.', 'Giải thích vai trò thanh điều khiển (Bo/Cađimi), chất làm chậm trong nhà máy điện hạt nhân.', 'Tính toán công suất nhà máy điện hạt nhân dựa trên hiệu suất và khối lượng ²³⁵U tiêu thụ.', '', 'NT, VD'),
        ],
      },
    ],
  },
  'Hóa học': {
    10: [
      {
        chapterName: 'Chương 1. Cấu tạo nguyên tử',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Thành phần của nguyên tử', 'Nêu được thành phần hạt p, n, e, điện tích và khối lượng mỗi loại hạt.', 'Tính tổng số hạt, điện tích hạt nhân và kích thước nguyên tử so với hạt nhân.', 'Lập hệ phương trình hạt cơ bản xác định tên nguyên tố.', '', 'HH1'),
          u('Bài 2: Nguyên tố hóa học', 'Phát biểu định nghĩa nguyên tố hóa học, số hiệu nguyên tử Z, số khối A và đồng vị.', 'Viết kí hiệu nguyên tử và tính nguyên tử khối trung bình từ phần trăm đồng vị.', 'Tính thành phần phần trăm đồng vị từ khối lượng phân tử hợp chất thực tế.', '', 'HH1, HH2'),
          u('Bài 3: Cấu trúc lớp vỏ electron nguyên tử', 'Nêu khái niệm orbital nguyên tử AO (s, p, d) và các nguyên lí/quy tắc phân bố electron.', 'Viết cấu hình electron nguyên tử, biểu diễn ô orbital và dự đoán tính kim loại/phi kim/khí hiếm.', 'Xác định vị trí nguyên tố dựa vào tổng số electron lớp ngoài cùng hoặc phân lớp cuối.', '', 'HH1, HH2'),
          u('Bài 4: Ôn tập chương 1', 'Hệ thống hóa thành phần nguyên tử, đồng vị và quy tắc viết cấu hình electron.', 'Giải bài tập phối hợp đồng vị với cấu hình electron vỏ nguyên tử.', 'Vận dụng tính thành phần phần trăm khối lượng đồng vị trong khoáng vật thực tiễn.', '', 'HH2'),
        ],
      },
      {
        chapterName: 'Chương 2. Bảng tuần hoàn các nguyên tố hóa học và định luật tuần hoàn',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 5: Cấu tạo của bảng tuần hoàn các nguyên tố hóa học', 'Nêu nguyên tắc sắp xếp bảng tuần hoàn; khái niệm ô, chu kì, nhóm A và nhóm B.', 'Xác định vị trí (ô, chu kì, nhóm) từ cấu hình electron và ngược lại.', 'Suy ra cấu hình electron nguyên tử/ion từ vị trí trong bảng tuần hoàn.', '', 'HH1, HH2'),
          u('Bài 6: Xu hướng biến đổi một số tính chất của nguyên tử các nguyên tố trong một chu kì và trong một nhóm', 'Nêu quy luật biến đổi bán kính nguyên tử, độ âm điện, tính kim loại và phi kim theo chu kì, nhóm A.', 'So sánh bán kính nguyên tử, độ âm điện, tính kim loại – phi kim giữa các nguyên tố lân cận.', 'Giải thích quy luật biến đổi dựa trên điện tích hạt nhân hiệu dụng và số lớp electron.', '', 'HH1, HH2'),
          u('Bài 7: Xu hướng biến đổi thành phần và một số tính chất của hợp chất trong một chu kì', 'Nhận biết công thức oxide cao nhất, hydroxide tương ứng và xu hướng tính acid – base trong một chu kì.', 'Viết công thức oxide cao nhất, hydroxide và so sánh tính acid – base của chúng.', 'Xác định nguyên tố từ phần trăm khối lượng oxide cao nhất hoặc hợp chất khí với hydrogen.', '', 'HH2, HH3'),
          u('Bài 8: Định luật tuần hoàn. Ý nghĩa của bảng tuần hoàn các nguyên tố hóa học', 'Phát biểu nội dung định luật tuần hoàn các nguyên tố hóa học.', 'Dự đoán tính chất hóa học cơ bản của đơn chất và hợp chất từ vị trí bảng tuần hoàn.', 'Giải bài toán xác định cặp nguyên tố thuộc hai chu kì liên tiếp trong cùng nhóm A phản ứng với nước/acid.', '', 'HH2, HH3'),
          u('Bài 9: Ôn tập chương 2', 'Hệ thống hóa cấu tạo bảng tuần hoàn và các quy luật biến đổi tuần hoàn.', 'Giải bài tập xác định nguyên tố kết hợp phản ứng oxide/hydroxide với HCl/NaOH.', 'Phân tích mối liên hệ vị trí – cấu tạo – tính chất trong hợp chất vô cơ thực tiễn.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 3. Liên kết hóa học',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 10: Quy tắc octet', 'Phát biểu quy tắc octet và xu hướng nhường/nhận/góp chung electron đạt cấu hình bền.', 'Giải thích sự hình thành ion dương, ion âm đơn giản theo quy tắc octet.', 'Nhận diện một số phân tử ngoại lệ quy tắc octet cơ bản.', '', 'HH1'),
          u('Bài 11: Liên kết ion', 'Nêu bản chất lực hút tĩnh điện tạo liên kết ion và đặc điểm tinh thể ion (nhiệt độ nóng chảy, dẫn điện).', 'Viết phương trình biểu diễn sự hình thành ion và hợp chất ion từ kim loại điển hình – phi kim điển hình.', 'Giải thích tính chất cứng, giòn, nhiệt độ nóng chảy cao của muối ăn NaCl.', '', 'HH1, HH2'),
          u('Bài 12: Liên kết cộng hóa trị', 'Phân biệt liên kết cộng hóa trị không phân cực, phân cực và liên kết cho – nhận; liên kết σ và π.', 'Viết công thức electron, công thức Lewis, công thức cấu tạo và dự đoán loại liên kết qua Δχ.', 'Giải thích năng lượng liên kết và độ bền liên kết phân tử N2, CO2, H2O.', '', 'HH1, HH2'),
          u('Bài 13: Liên kết hydrogen và tương tác van der Waals', 'Nêu bản chất liên kết hydrogen và tương tác van der Waals giữa các phân tử.', 'Biểu diễn liên kết hydrogen giữa các phân tử H2O, NH3, HF, C2H5OH.', 'Giải thích tại sao nhiệt độ sôi nước cao bất thường hoặc nhiệt độ sôi tăng theo khối lượng phân tử.', '', 'HH2, HH3'),
          u('Bài 14: Ôn tập chương 3', 'Hệ thống hóa quy tắc octet, liên kết ion, liên kết cộng hóa trị và liên kết yếu.', 'So sánh nhiệt độ nóng chảy/sôi và độ tan của các chất dựa vào bản chất liên kết.', 'Giải bài tập tổng hợp công thức Lewis – liên kết hóa học.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 4. Phản ứng oxi hóa - khử',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 15: Phản ứng oxi hóa - khử', 'Xác định số oxi hóa của nguyên tố; nêu khái niệm chất khử, chất oxi hóa, quá trình oxi hóa – khử.', 'Lập phương trình hóa học phản ứng oxi hóa – khử bằng phương pháp thăng bằng electron.', 'Cân bằng các phản ứng oxi hóa – khử phức tạp (hữu cơ/nhiều nguyên tố thay đổi) và giải thích thực tiễn.', '', 'HH1, HH2'),
          u('Bài 16: Ôn tập chương 4', 'Hệ thống hóa xác định số oxi hóa và các bước thăng bằng electron.', 'Giải bài tập xác định tỉ lệ hệ số chất khử/chất oxi hóa và bài toán tính lượng chất.', 'Vận dụng phản ứng oxi hóa – khử giải thích hiện tượng ăn mòn, tẩy trắng, hô hấp.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 5. Năng lượng hóa học',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 17: Biến thiên enthalpy trong các phản ứng hóa học', 'Phân biệt phản ứng tỏa nhiệt (ΔrH < 0), thu nhiệt (ΔrH > 0) và enthalpy tạo thành chuẩn ΔfH°298.', 'Tính biến thiên enthalpy phản ứng từ nhiệt tạo thành chuẩn và từ năng lượng liên kết.', 'Giải thích ứng dụng thực tế túi chườm nóng/lạnh, đốt cháy nhiên liệu và tính lượng nhiên liệu cần thiết.', '', 'HH2, HH3'),
          u('Bài 18: Ôn tập chương 5', 'Hệ thống hóa hai cách tính ΔrH°298 và đồ thị năng lượng phản ứng.', 'Tính nhiệt lượng tỏa ra hoặc thu vào theo số mol chất tham gia.', 'So sánh hiệu quả nhiệt trị của các loại nhiên liệu sinh học và hóa thạch.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 6. Tốc độ phản ứng',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 19: Tốc độ phản ứng', 'Nêu định nghĩa tốc độ trung bình, hằng số tốc độ k và 5 yếu tố ảnh hưởng đến tốc độ phản ứng.', 'Tính tốc độ trung bình phản ứng theo biến thiên nồng độ và áp dụng hệ số Van\'t Hoff.', 'Giải thích các biện pháp điều chỉnh tốc độ phản ứng trong bảo quản thực phẩm, nấu ăn, sản xuất H2SO4.', '', 'HH2, HH3'),
          u('Bài 20: Ôn tập chương 6', 'Hệ thống hóa công thức tốc độ trung bình, định luật tác dụng khối lượng và hệ số nhiệt độ γ.', 'Tính tốc độ phản ứng khi thay đổi nồng độ hoặc nhiệt độ.', 'Phân tích số liệu thí nghiệm khảo sát ảnh hưởng diện tích bề mặt và chất xúc tác.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 7. Nguyên tố nhóm Halogen',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 21: Nhóm halogen', 'Nêu xu hướng màu sắc, trạng thái, nhiệt độ nóng chảy/sôi và tính oxi hóa giảm dần từ F2 đến I2.', 'Viết PTHH chứng minh tính oxi hóa của Cl2, Br2, I2 và phản ứng điều chế chlorine trong PTN/công nghiệp.', 'Giải bài toán hỗn hợp kim loại tác dụng với khí chlorine hoặc halogen đẩy nhau.', '', 'HH1, HH2'),
          u('Bài 22: Hydrogen halide. Muối halide', 'Nêu xu hướng nhiệt độ sôi HX, tính acid từ HF đến HI và tính khử của ion halide.', 'Nhận biết các ion F⁻, Cl⁻, Br⁻, I⁻ bằng dung dịch AgNO3 và giải thích xu hướng phản ứng với H2SO4 đặc.', 'Giải bài toán kết tủa AgX và cân bằng định lượng trong thực nghiệm phân tích.', '', 'HH2, HH3'),
          u('Bài 23: Ôn tập chương 7', 'Hệ thống hóa đơn chất halogen, hydrogen halide và muối halide.', 'Viết chuỗi sơ đồ chuyển hóa hợp chất halogen.', 'Giải bài toán thực tế nước Javen khử trùng và sản xuất muối ăn, acid HCl.', '', 'HH2, HH3'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương 1. Cân bằng hóa học',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Khái niệm về cân bằng hóa học', 'Nhận biết phản ứng thuận nghịch, trạng thái cân bằng, biểu thức hằng số Kc và nguyên lí Le Chatelier.', 'Tính hằng số cân bằng Kc từ nồng độ cân bằng và dự đoán chiều chuyển dịch khi thay đổi T, P, C.', 'Giải bài toán nồng độ ban đầu – phản ứng – cân bằng và biện luận điều kiện nâng cao hiệu suất.', '', 'HH1, HH2'),
          u('Bài 2: Cân bằng trong dung dịch nước', 'Phân biệt chất điện li mạnh/yếu, thuyết acid – base Brønsted – Lowry và khái niệm pH.', 'Tính pH của dung dịch acid mạnh, base mạnh và chọn chất chỉ thị màu chuẩn độ acid – base.', 'Giải bài toán chuẩn độ dung dịch acid/base bằng dung dịch chuẩn và giải thích pH đất, máu.', '', 'HH2, HH3'),
          u('Bài 3: Ôn tập chương 1', 'Hệ thống hóa chuyển dịch cân bằng Le Chatelier, thuyết Brønsted – Lowry và phép tính pH.', 'Tính hằng số cân bằng và kết quả chuẩn độ acid – base.', 'Vận dụng thiết lập điều kiện tối ưu trong tổng hợp hóa học và xử lí độ chua đất nông nghiệp.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 2. Nitrogen – Sulfur',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 4: Nitrogen', 'Nêu cấu tạo phân tử N2 (liên kết ba bền), trạng thái tự nhiên và tính trơ ở nhiệt độ thường.', 'Viết PTHH nitrogen tác dụng với H2, O2 ở nhiệt độ cao/xúc tác và giải thích chu trình nitơ.', 'Ứng dụng tính trơ của N2 bảo quản thực phẩm, chữa cháy và tổng hợp ammonia.', '', 'HH1, HH2'),
          u('Bài 5: Ammonia – Muối ammonium', 'Nêu cấu tạo NH3, tính base yếu, tính khử và tính chất nhiệt phân, nhận biết ion NH4⁺.', 'Viết PTHH của NH3 với HCl, dung dịch muối, O2 và cân bằng tổng hợp ammonia theo Haber.', 'Giải thích hiện tượng phú dưỡng nguồn nước và ứng dụng phân đạm ammonium.', '', 'HH2, HH3'),
          u('Bài 6: Một số hợp chất của nitrogen với oxygen', 'Nêu nguồn phát sinh khí NOx, nguyên nhân mưa acid và tính acid – tính oxi hóa mạnh của HNO3.', 'Viết PTHH HNO3 tác dụng với kim loại, phi kim và giải thích tính thụ động hóa trong HNO3 đặc nguội.', 'Giải bài toán kim loại tác dụng với HNO3 thu hỗn hợp khí NO, NO2 hoặc sản xuất phân đạm.', '', 'HH2, HH3'),
          u('Bài 7: Sulfur và sulfur dioxide', 'Nêu trạng thái tự nhiên, tính oxi hóa và tính khử của S; tính chất và tác hại của khí SO2.', 'Viết PTHH giữa S với Fe, Hg, O2 và tính khử/tính oxi hóa của SO2.', 'Giải thích hiện tượng ô nhiễm khí thải SO2 và ứng dụng khử nhiệt kế thủy ngân vỡ.', '', 'HH1, HH2'),
          u('Bài 8: Sulfuric acid và muối sulfate', 'Nêu quy trình tiếp xúc sản xuất H2SO4, tính acid mạnh H2SO4 loãng và tính oxi hóa/háo nước H2SO4 đặc.', 'Viết PTHH H2SO4 đặc nóng tác dụng kim loại, phi kim và cách nhận biết ion SO4²⁻ bằng Ba²⁺.', 'Giải bài toán quy trình sản xuất H2SO4 từ quặng pyrite FeS2 hoặc bài toán SO4²⁻ kết hợp chuẩn độ.', '', 'HH2, HH3'),
          u('Bài 9: Ôn tập chương 2', 'Hệ thống hóa chuỗi chuyển hóa nitrogen – ammonia – nitric acid và sulfur – sulfuric acid.', 'Giải bài tập định lượng hỗn hợp phản ứng và nhận biết ion vô cơ.', 'Đề xuất biện pháp hạn chế mưa acid và phú dưỡng bảo vệ môi trường.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 3. Đại cương về hóa học hữu cơ',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 10: Hợp chất hữu cơ và hóa học hữu cơ', 'Nêu đặc điểm chung hợp chất hữu cơ, khái niệm nhóm chức và đọc phổ hồng ngoại IR cơ bản.', 'Phân loại dẫn xuất hydrocarbon dựa theo nhóm chức và nhận diện peak OH, C=O trên phổ IR.', 'Giải thích tính tan và nhiệt độ sôi thấp của các chất hữu cơ thông thường.', '', 'HH1, HH2'),
          u('Bài 11: Phương pháp tách biệt và tinh chế hợp chất hữu cơ', 'Phân biệt nguyên tắc chưng cất, chiết, kết tinh và sắc kí cột.', 'Chọn đúng phương pháp tách lấy tinh dầu sả, đường mía, rượu gạo từ hỗn hợp.', 'Thiết kế quy trình tách riêng hai chất lỏng/rắn trong phòng thí nghiệm.', '', 'HH1, HH3'),
          u('Bài 12: Công thức phân tử hợp chất hữu cơ', 'Phân biệt công thức đơn giản nhất và công thức phân tử; đọc tín hiệu mảnh ion phân tử [M⁺] trên phổ khối lượng MS.', 'Thiết lập công thức đơn giản nhất từ % nguyên tố và suy ra công thức phân tử qua phổ MS.', 'Giải bài toán phân tích nguyên tố kết hợp phổ MS và IR.', '', 'HH2'),
          u('Bài 13: Cấu tạo hóa học hợp chất hữu cơ', 'Phát biểu nội dung thuyết cấu tạo hóa học và định nghĩa chất đồng đẳng, chất đồng phân.', 'Viết công thức cấu tạo các đồng phân mạch carbon, vị trí nhóm chức và phân loại đồng đẳng.', 'Xác định đồng phân hình học cis – trans cơ bản.', '', 'HH1, HH2'),
          u('Bài 14: Ôn tập chương 3', 'Hệ thống hóa phương pháp tinh chế, phổ IR, phổ MS và viết đồng phân.', 'Xác định công thức phân tử và công thức cấu tạo hợp chất từ dữ kiện phân tích và phổ.', 'Phân tích đồng thời bảng % nguyên tố + phổ MS + phổ IR tìm cấu trúc hữu cơ.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 4. Hydrocarbon',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 15: Alkane', 'Nêu danh pháp IUPAC, đồng phân và phản ứng thế halogen, cracking, reforming, đốt cháy alkane.', 'Gọi tên alkane mạch nhánh, viết sản phẩm thế ưu tiên theo quy tắc và tính nhiệt đốt cháy.', 'Giải bài toán khí hóa lỏng LPG (propane/butane) hoặc chỉ số octane xăng.', '', 'HH1, HH2'),
          u('Bài 16: Hydrocarbon không no', 'Nêu cấu tạo liên kết π, đồng phân hình học alkene và quy tắc cộng Markovnikov, phản ứng trùng hợp, phản ứng AgNO3/NH3 của alk-1-yne.', 'Viết PTHH cộng H2, Br2, HX, H2O và phân biệt alkane, alkene, alkyne bằng thuốc thử.', 'Giải bài toán dẫn hỗn hợp khí qua bình Br2 hoặc AgNO3/NH3.', '', 'HH2, HH3'),
          u('Bài 17: Arene (Hydrocarbon thơm)', 'Nêu cấu trúc vòng benzene, danh pháp arene và quy tắc thế vòng thơm (vào o, p hoặc m) của toluene, styrene.', 'Viết PTHH thế halogen/nitro hóa, oxi hóa nhánh bằng KMnO4 và cộng Cl2/H2.', 'Giải bài toán tổng hợp TNT, styrene và ảnh hưởng môi trường của hydrocarbon thơm.', '', 'HH2, HH3'),
          u('Bài 18: Ôn tập chương 4', 'Hệ thống hóa tính chất, danh pháp và sơ đồ chuyển hóa alkane – alkene – alkyne – arene.', 'Nhận biết khí/lỏng hydrocarbon và giải bài toán định lượng đốt cháy, cộng.', 'Xác lập quy trình chuyển hóa dầu mỏ sang các monome/dung môi công nghiệp.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 5. Dẫn xuất halogen – Alcohol – Phenol',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 19: Dẫn xuất halogen', 'Nêu danh pháp thay thế dẫn xuất halogen, phản ứng thủy phân tạo alcohol và phản ứng tách HX (quy tắc Zaitsev).', 'Viết sản phẩm phản ứng thủy phân và tách HCl/HBr theo quy tắc Zaitsev.', 'Phân tích tác hại của CFC phá hủy tầng ozone và ứng dụng dung môi công nghiệp.', '', 'HH1, HH2'),
          u('Bài 20: Alcohol', 'Nêu bậc alcohol, danh pháp IUPAC, liên kết hydrogen và tính chất hóa học (tác dụng Na, Cu(OH)2, CuO, tách nước, cháy).', 'Viết PTHH phản ứng tách nước alkene, oxi hóa bằng CuO và phân biệt alcohol đa chức kề nhau.', 'Tính độ rượu, hiệu suất lên men tinh bột sản xuất ethanol sinh học E5/E10.', '', 'HH2, HH3'),
          u('Bài 21: Phenol', 'Nêu cấu tạo phenol, tính acid yếu (tác dụng NaOH, Na) và phản ứng thế dễ ở vòng benzene (với Br2, HNO3).', 'So sánh tính acid giữa phenol, alcohol, H2CO3 và nhận biết dung dịch phenol bằng nước bromine.', 'Giải bài toán hỗn hợp alcohol – phenol phản ứng Na và NaOH, tính hiệu suất điều chế picric acid.', '', 'HH2, HH3'),
          u('Bài 22: Ôn tập chương 5', 'Hệ thống hóa chuyển hóa dẫn xuất halogen – alcohol – phenol.', 'Giải bài tập nhận biết dung dịch hữu cơ và tổng hợp chuỗi chuyển hóa.', 'Tính toán định lượng phản ứng lên men và tác dụng kim loại kiềm.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 6. Hợp chất carbonyl – Acid carboxylic',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 23: Hợp chất carbonyl', 'Phân biệt nhóm aldehyde (-CHO) và ketone (-CO-), danh pháp và phản ứng khử, tráng bạc (Tollens), Cu(OH)2, iodoform CHI3.', 'Viết PTHH phản ứng tráng bạc, khử bằng NaBH4/LiAlH4 và phản ứng tạo iodoform vàng.', 'Giải bài toán tráng bạc xác định aldehyde và nhận diện hợp chất carbonyl trên phổ IR.', '', 'HH2, HH3'),
          u('Bài 24: Carboxylic acid', 'Nêu danh pháp, tính chất vật lí (liên kết H dạng dimer), tính acid yếu và phản ứng ester hóa.', 'Viết PTHH tác dụng kim loại, base, muối carbonate và phản ứng ester hóa xúc tác H2SO4 đặc.', 'Giải bài toán hiệu suất phản ứng ester hóa hoặc chuẩn độ nồng độ giấm ăn CH3COOH.', '', 'HH2, HH3'),
          u('Bài 25: Ôn tập chương 6', 'Hệ thống hóa hợp chất carbonyl và carboxylic acid.', 'Giải bài tập phân biệt alcohol, aldehyde, ketone, carboxylic acid và phenol.', 'Giải bài tập tổng hợp tìm cấu tạo hữu cơ từ phản ứng đặc trưng và phổ IR.', '', 'HH2, HH3'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chương 1. Ester – Lipid',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Ester – Lipid', 'Nêu công thức cấu tạo, danh pháp ester, khái niệm chất béo và phản ứng thủy phân (acid/kiềm), hydrogen hóa chất béo.', 'Viết PTHH xà phòng hóa ester, chất béo và tính chỉ số xà phòng hóa, hiệu suất ester hóa.', 'Giải bài toán hỗn hợp nhiều ester hoặc sản xuất chất béo no từ dầu thực vật.', 'Giải bài toán ester đa chức/ester của phenol kết hợp bảo toàn khối lượng.', 'HH1, HH2'),
          u('Bài 2: Xà phòng và chất giặt rửa', 'Phân biệt cấu tạo đầu ưa nước – đuôi kị nước và thành phần của xà phòng với chất giặt rửa tổng hợp.', 'Giải thích cơ chế giặt rửa và sự khác nhau khi dùng xà phòng với chất giặt rửa trong nước cứng.', 'Giải bài toán tính khối lượng xà phòng điều chế từ mỡ lợn/dầu dừa theo hiệu suất.', '', 'HH2, HH3'),
          u('Bài 3: Ôn tập chương 1', 'Hệ thống hóa danh pháp, phản ứng ester – lipid – xà phòng.', 'Giải bài tập định lượng hỗn hợp ester tác dụng kiềm và tổng hợp chất béo.', 'Phân tích ứng dụng điều chế biodiesel và xử lí dầu mỡ thực tế.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 2. Carbohydrate',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 4: Giới thiệu về carbohydrate. Glucose và fructose', 'Nêu phân loại carbohydrate, cấu tạo mạch hở/mạch vòng của glucose – fructose và phản ứng đặc trưng.', 'Viết PTHH lên men, tráng bạc, tác dụng Cu(OH)2 và nước bromine phân biệt glucose – fructose.', 'Giải bài toán tráng gương ruột phích, sản xuất ethanol hoặc đo nồng độ đường máu.', '', 'HH1, HH2'),
          u('Bài 5: Saccharose và maltose', 'Nêu cấu tạo phân tử saccharose (α-glucose liên kết β-fructose), maltose và tính chất hóa học.', 'Phân biệt saccharose và maltose qua phản ứng thủy phân, tráng bạc và Cu(OH)2.', 'Giải bài toán thủy phân hỗn hợp saccharose rồi tráng bạc theo hiệu suất.', '', 'HH1, HH2'),
          u('Bài 6: Tinh bột và cellulose', 'Phân biệt cấu tạo tinh bột (amylose – amylopectin) với cellulose; phản ứng màu với I2 và thủy phân/tơ nhân tạo.', 'Viết PTHH thủy phân tinh bột, phản ứng của cellulose với HNO3 đặc và thuốc thử Schweizer.', 'Giải bài toán sản xuất ethanol từ ngô/gạo/gỗ hay tổng hợp cellulose trinitrate theo hiệu suất.', '', 'HH2, HH3'),
          u('Bài 7: Ôn tập chương 2', 'Hệ thống hóa monosaccharide, disaccharide và polysaccharide.', 'Nhận biết các dung dịch carbohydrate bằng thuốc thử Cu(OH)2, Br2, I2.', 'Giải bài tập chuỗi phản ứng và bài toán nhiều giai đoạn hiệu suất.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 3. Hợp chất chứa nitrogen',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 8: Amine', 'Nêu bậc amine, danh pháp thay thế/gốc – chức, tính base yếu và phản ứng đặc trưng của aniline với Br2, HNO2.', 'So sánh lực base giữa methylamine, ammonia, aniline và viết PTHH tác dụng acid, Cu(OH)2, nước Br2.', 'Giải bài toán amine tác dụng dung dịch acid hoặc muối hoàn nguyên về khối lượng amine.', '', 'HH1, HH2'),
          u('Bài 9: Amino acid và peptide', 'Nêu cấu tạo ion lưỡng cực, tính lưỡng tính của amino acid, liên kết peptide và phản ứng thủy phân/màu biuret.', 'Viết công thức cấu tạo, gọi tên α-amino acid (Gly, Ala, Val, Lys, Glu), viết đồng phân peptide và sản phẩm thủy phân.', 'Giải bài toán điện di amino acid ở các giá trị pH khác nhau hoặc amino acid tác dụng lần lượt acid – base.', 'Bài toán hỗn hợp peptide thủy phân trong môi trường kiềm dư.', 'HH2, HH3'),
          u('Bài 10: Protein và enzyme', 'Nêu bậc cấu trúc protein, sự đông tụ protein, thủy phân và vai trò xúc tác đặc hiệu của enzyme.', 'Phân biệt protein hình cầu và hình sợi; nêu biểu hiện phản ứng màu biuret và tác dụng với HNO3 đặc.', 'Giải thích hiện tượng đông tụ lòng trắng trứng khi đun/vắt chanh và cơ chế bảo quản thực phẩm.', '', 'HH1, HH3'),
          u('Bài 11: Ôn tập chương 3', 'Hệ thống hóa amine – amino acid – peptide – protein.', 'Nhận biết các dung dịch Gly, Glu, Lys, aniline, lòng trắng trứng.', 'Giải bài tập định lượng hỗn hợp muối amoni, amino acid và peptide.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 4. Polymer',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 12: Đại cương về polymer', 'Phân biệt khái niệm polymer, mắt xích, hệ số polymer hóa và hai phương pháp tổng hợp trùng hợp/trùng ngưng.', 'Viết phương trình phản ứng tổng hợp và nhận biết cấu trúc mạch không phân nhánh, phân nhánh, mạng không gian.', 'Tính hệ số polymer hóa trung bình và khối lượng monome cần thiết theo hiệu suất.', '', 'HH1, HH2'),
          u('Bài 13: Vật liệu polymer', 'Phân biệt 4 loại vật liệu polymer: chất dẻo, vật liệu composite, tơ và cao su/keo dán.', 'Viết PTHH điều chế PE, PVC, PS, PPF, tơ nilon-6,6, tơ lapsan, cao su buna và lưu hóa cao su.', 'Phân tích biện pháp giảm thiểu rác thải nhựa và tái chế nhựa theo mã kí hiệu.', '', 'HH2, HH3'),
          u('Bài 14: Ôn tập chương 4', 'Hệ thống hóa phản ứng điều chế và tính chất vật liệu polymer.', 'Tính lượng chất điều chế nhựa, cao su và phân biệt tơ tự nhiên – tơ tổng hợp.', 'Giải bài tập đồng trùng hợp cao su buna-S, buna-N thực tế.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 5. Pin điện và điện phân',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 15: Thế điện cực và nguồn điện hóa học', 'Nêu cặp oxi hóa – khử, ý nghĩa dãy thế điện cực chuẩn E° và quy tắc tính sức điện động E°pin.', 'So sánh tính oxi hóa/khử, dự đoán chiều phản ứng từ E° và xác định anode/cathode trong pin Galvani.', 'Giải thích cấu tạo pin nhiên liệu, ắc quy chì và tính sức điện động chuẩn của pin thực tế.', '', 'HH1, HH2'),
          u('Bài 16: Điện phân', 'Nêu thứ tự điện phân ở cathode và anode; bản chất quá trình điện phân nóng chảy và dung dịch.', 'Viết quá trình xảy ra ở hai điện cực khi điện phân NaCl, CuSO4 và áp dụng công thức Faraday.', 'Giải bài toán điện phân hỗn hợp muối theo thời gian, mạ điện và tinh luyện đồng.', '', 'HH2, HH3'),
          u('Bài 17: Ôn tập chương 5', 'Hệ thống hóa pin điện hóa, dãy thế điện cực chuẩn và định luật Faraday trong điện phân.', 'Tính khối lượng kim loại bám cathode, thể tích khí và pH dung dịch sau điện phân.', 'Kết hợp quá trình pin điện và điện phân giải bài toán công nghiệp luyện nhôm/clo-kiềm.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 6. Đại cương về kim loại',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 18: Cấu tạo và liên kết trong tinh thể kim loại', 'Nêu ba kiểu mạng tinh thể kim loại (lập phương tâm khối, tâm diện, lục phương) và bản chất liên kết kim loại.', 'Giải thích ánh kim, tính dẻo, dẫn điện, dẫn nhiệt của kim loại dựa trên electron tự do.', 'Tính khối lượng riêng lý thuyết hoặc bán kính nguyên tử kim loại từ mạng tinh thể.', '', 'HH1, HH2'),
          u('Bài 19: Tính chất vật lí và tính chất hóa học của kim loại', 'Nêu quy luật tính chất vật lí chung/riêng và tính khử chung của kim loại tác dụng với phi kim, nước, acid, muối.', 'Viết PTHH kim loại phản ứng với O2, Cl2, H2O, dung dịch HCl/H2SO4 và dung dịch muối.', 'Giải bài toán kim loại đẩy muối (tăng giảm khối lượng) hoặc hỗn hợp tác dụng nhiều chất.', '', 'HH2, HH3'),
          u('Bài 20: Kim loại trong tự nhiên và phương pháp tách kim loại', 'Phân biệt ba phương pháp tách kim loại: nhiệt luyện, thủy luyện và điện phân nóng chảy.', 'Chọn đúng phương pháp tách cho Na/Al, Fe/Zn/Pb và Cu/Ag kèm phương trình hóa học.', 'Tính toán hiệu suất khử quặng hematit sản xuất gang thép và điện phân Al2O3 nóng chảy.', '', 'HH1, HH3'),
          u('Bài 21: Hợp kim', 'Nêu khái niệm hợp kim, đặc điểm tính chất hợp kim (cứng hơn, nhiệt độ nóng chảy thấp hơn) và thành phần gang, thép, dural.', 'So sánh tính chất cơ học và thành phần cacbon giữa gang và thép.', 'Giải thích ứng dụng thép không gỉ và hợp kim nhẹ duralumin trong chế tạo hàng không.', '', 'HH1, HH3'),
          u('Bài 22: Sự ăn mòn kim loại', 'Phân biệt bản chất ăn mòn hóa học và ăn mòn điện hóa (3 điều kiện phát sinh ăn mòn điện hóa).', 'Xác định cực âm (bị ăn mòn) và cực dương trong cặp pin ăn mòn điện hóa thực tế.', 'Đề xuất và giải thích phương pháp bảo vệ điện hóa (gắn kẽm bảo vệ vỏ tàu thép) và bảo vệ bề mặt.', '', 'HH2, HH3'),
          u('Bài 23: Ôn tập chương 6', 'Hệ thống hóa cấu tạo, tính chất, điều chế, hợp kim và ăn mòn kim loại.', 'Giải bài tập định lượng hỗn hợp kim loại và sơ đồ tách kim loại từ quặng.', 'Phân tích bài toán tổng hợp chống ăn mòn và tái chế kim loại.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 7. Nguyên tố nhóm IA và nhóm IIA',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 24: Nguyên tố nhóm IA', 'Nêu xu hướng bán kính, nhiệt độ nóng chảy và tính khử mạnh của kim loại kiềm IA; ứng dụng NaOH, NaHCO3, Na2CO3.', 'Viết PTHH kim loại kiềm tác dụng H2O, điện phân NaCl có màng ngăn và phân biệt hợp chất nhóm IA qua màu ngọn lửa.', 'Giải bài toán quy trình Solvay sản xuất soda và chuẩn độ hỗn hợp NaOH – Na2CO3.', '', 'HH1, HH2'),
          u('Bài 25: Nguyên tố nhóm IIA', 'Nêu xu hướng tính chất kim loại kiềm thổ, độ tan muối và phân biệt 3 loại nước cứng.', 'Viết PTHH của Mg, Ca, Ca(OH)2, CaCO3, Ca(HCO3)2 và các phương pháp làm mềm nước cứng tạm thời/vĩnh cửu.', 'Giải bài toán xác định độ cứng nước, nung vôi hoặc chuẩn độ ion Ca²⁺/Mg²⁺ thực tiễn.', '', 'HH2, HH3'),
          u('Bài 26: Ôn tập chương 7', 'Hệ thống hóa đơn chất và hợp chất quan trọng nhóm IA, IIA cùng bài toán nước cứng.', 'Phân biệt các muối và hợp chất nhóm IA, IIA bằng phản ứng hóa học đặc trưng.', 'Giải bài tập định lượng hỗn hợp kim loại kiềm – kiềm thổ tác dụng với nước và dung dịch muối.', '', 'HH2, HH3'),
        ],
      },
      {
        chapterName: 'Chương 8. Sơ lược về dãy kim loại chuyển tiếp thứ nhất và phức chất',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 27: Đại cương về kim loại chuyển tiếp dãy thứ nhất', 'Nêu cấu hình electron nguyên tố chuyển tiếp dãy 1 (Sc → Cu), nhiều trạng thái oxi hóa và màu sắc hợp chất.', 'Giải thích đặc điểm nhiệt độ nóng chảy cao, độ cứng lớn và chuẩn độ dung dịch Fe²⁺ bằng thuốc tím KMnO4.', 'Giải bài toán xác định hàm lượng muối FeSO4 trong mẫu thực tế bằng phương pháp chuẩn độ KMnO4.', '', 'HH1, HH2'),
          u('Bài 28: Sơ lược về phức chất', 'Nhận biết thành phần phức chất (nguyên tử trung tâm, phối tử, số phối trí) và dạng hình học tứ diện, vuông phẳng, bát diện.', 'Viết công thức phức chất và xác định số phối trí, điện tích nguyên tử trung tâm.', 'Giải thích sự hình thành phức chất giữa ion kim loại chuyển tiếp với NH3, H2O, Cl⁻.', '', 'HH1, HH2'),
          u('Bài 29: Một số tính chất và ứng dụng của phức chất', 'Nêu sự đổi màu khi thế phối tử trong dung dịch và ứng dụng phức chất trong y học (cisplatin), sinh học (hemoglobin, chlorophyll).', 'Viết PTHH tạo phức [Cu(NH3)4(H2O)2]²⁺, [Ag(NH3)2]⁺ và [Fe(SCN)]²⁺.', 'Phân tích ứng dụng phản ứng tạo phức để nhận biết ion Fe³⁺, Cu²⁺ trong phòng thí nghiệm.', '', 'HH2, HH3'),
          u('Bài 30: Ôn tập chương 8', 'Hệ thống hóa đặc điểm kim loại chuyển tiếp dãy thứ nhất và hóa học phức chất cơ bản.', 'Giải bài tập chuẩn độ redox ion chuyển tiếp và viết đồng phân/công thức phức chất.', 'Liên hệ vai trò phức chất trong xúc tác sinh học và y dược hiện đại.', '', 'HH2, HH3'),
        ],
      },
    ],
  },
  'Sinh học': {
    10: [
      {
        chapterName: 'Phần mở đầu',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Giới thiệu khái quát môn Sinh học', 'Nêu được đối tượng, mục tiêu, các lĩnh vực nghiên cứu và vai trò của Sinh học.', 'Phân tích mối liên hệ giữa Sinh học với phát triển bền vững và đạo đức sinh học.', 'Liên hệ định hướng nghề nghiệp gắn với công nghệ sinh học hiện đại.', '', 'SH1, SH3'),
          u('Bài 2: Phương pháp nghiên cứu và học tập môn Sinh học', 'Nêu các bước tiến trình nghiên cứu khoa học (quan sát, giả thuyết, thí nghiệm, kết luận).', 'Phân biệt phương pháp quan sát, làm việc trong phòng thí nghiệm và thực nghiệm khoa học.', 'Thiết kế bước thử nghiệm giả thuyết đơn giản về sự nảy mầm hạt.', '', 'SH2'),
          u('Bài 3: Các cấp độ tổ chức của thế giới sống', 'Liệt kê các cấp độ tổ chức sống từ phân tử/tế bào đến sinh quyển và đặc điểm chung.', 'Giải thích nguyên tắc thứ bậc, hệ thống mở và tự điều chỉnh của thế giới sống.', 'Vận dụng hiểu biết hệ thống mở giải thích sự thích nghi của sinh vật với môi trường.', '', 'SH1'),
        ],
      },
      {
        chapterName: 'Chương 1. Thành phần hoá học của tế bào',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 4: Các nguyên tố hoá học và nước', 'Phân biệt nguyên tố đa lượng – vi lượng và nêu cấu trúc, tính chất hóa lí của nước.', 'Giải thích vai trò của nước đối với sự điều hòa nhiệt, dung môi và vận chuyển trong tế bào.', 'Phân tích hậu quả khi cây trồng hoặc cơ thể thiếu nguyên tố vi lượng (I, Fe, Mg).', '', 'SH1, SH3'),
          u('Bài 5: Các phân tử sinh học', 'Nêu cấu tạo đơn phân và chức năng chính của carbohydrate, lipid, protein và nucleic acid (DNA, RNA).', 'So sánh cấu trúc hóa học và chức năng của DNA với RNA hoặc các loại đường/lipid.', 'Vận dụng nguyên tắc bổ sung tính tỉ lệ nucleotide và thiết kế thực đơn cân bằng dinh dưỡng.', '', 'SH1, SH2'),
          u('Bài 6: Thực hành: Nhận biết một số phân tử sinh học', 'Nêu thuốc thử đặc trưng nhận biết đường khử (Benedict), tinh bột (iodine), protein (biuret).', 'Mô tả hiện tượng đổi màu dương tính khi kiểm tra mẫu thực phẩm.', 'Đề xuất quy trình kiểm tra thành phần dinh dưỡng mẫu sữa/hạt ngũ cốc.', '', 'SH2'),
        ],
      },
      {
        chapterName: 'Chương 2. Cấu trúc tế bào',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 7: Tế bào nhân sơ', 'Nêu đặc điểm chung kích thước nhỏ và cấu tạo tế bào vi khuẩn (thành, màng, tế bào chất, vùng nhân).', 'Giải thích ưu thế tỉ lệ S/V lớn ở tế bào nhân sơ và ý nghĩa kháng sinh tác động thành peptidoglycan.', 'Phân biệt chức năng plasmid, roi, lông nhung ở vi khuẩn.', '', 'SH1'),
          u('Bài 8: Tế bào nhân thực', 'Nêu cấu tạo và chức năng nhân, lưới nội chất, bộ máy Golgi, ti thể, lục lạp, lysosome và màng sinh chất.', 'So sánh tế bào nhân sơ với tế bào nhân thực, tế bào thực vật với tế bào động vật.', 'Giải thích cơ chế bệnh lí tế bào liên quan rối loạn lysosome/ti thể và mô hình khảm động.', '', 'SH1, SH2'),
          u('Bài 9: Thực hành: Quan sát tế bào', 'Nêu các bước làm tiêu bản tạm thời quan sát tế bào vi khuẩn, tế bào vảy hành và tế bào biểu bì.', 'Phân biệt lục lạp, thành tế bào và nhân khi nhìn trên hình kính hiển vi.', 'Xử lí lỗi làm tiêu bản bị bọt khí hoặc mờ mẫu.', '', 'SH2'),
        ],
      },
      {
        chapterName: 'Chương 3. Trao đổi chất qua màng và truyền tin tế bào',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 10: Trao đổi chất qua màng tế bào', 'Phân biệt vận chuyển thụ động (khuếch tán, thẩm thấu), vận chuyển chủ động và nhập/xuất bào.', 'Phân tích sự thay đổi thể tích tế bào trong môi trường ưu trương, đẳng trương và nhược trương.', 'Giải thích hiện tượng ướp muối thực phẩm, héo cây khi bón quá nhiều phân.', '', 'SH1, SH3'),
          u('Bài 11: Thực hành: Thí nghiệm co và phản co nguyên sinh', 'Nêu nguyên lí gây co nguyên sinh bằng dung dịch NaCl ưu trương và phản co bằng nước cất.', 'Giải thích sự co rúm màng sinh chất tách khỏi thành tế bào biểu bì lá thài lài tía.', 'Kiểm tra trạng thái sống/chết của tế bào thực vật qua phản co nguyên sinh.', '', 'SH2'),
          u('Bài 12: Truyền tin tế bào', 'Nêu 3 giai đoạn truyền tin tế bào (tiếp nhận, truyền tin nội bào, đáp ứng) và các kiểu truyền tin.', 'Giải thích cơ chế thụ thể đặc hiệu nhận phân tử tín hiệu (hormone).', 'Phân tích cơ chế gây bệnh đái tháo đường type 2 do kháng thụ thể insulin.', '', 'SH1, SH3'),
        ],
      },
      {
        chapterName: 'Chương 4. Chuyển hoá năng lượng trong tế bào',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 13: Khái quát về chuyển hoá vật chất và năng lượng', 'Nêu cấu tạo phân tử ATP, cơ chế đồng hóa – dị hóa và bản chất xúc tác sinh học của enzyme.', 'Giải thích các yếu tố ảnh hưởng đến hoạt tính enzyme (nhiệt độ, pH, cơ chất, chất ức chế).', 'Giải thích hiện tượng sốt cao nguy hiểm tính mạng và ứng dụng enzyme trong bột giặt/chế biến.', '', 'SH1, SH3'),
          u('Bài 14: Phân giải và tổng hợp các chất trong tế bào', 'Nêu 3 giai đoạn hô hấp tế bào (đường phân, Krebs, chuỗi truyền electron), lên men và 2 pha quang hợp.', 'So sánh hiệu quả năng lượng ATP giữa hô hấp hiếu khí với lên men; mối liên hệ pha sáng – pha tối.', 'Giải thích cơ chế sinh nhiệt và bảo quản nông sản dựa trên kiểm soát hô hấp tế bào.', '', 'SH1, SH2'),
          u('Bài 15: Thực hành: Thí nghiệm phân tích ảnh hưởng của một số yếu tố đến hoạt tính của enzyme và kiểm tra hoạt tính của enzyme amylase', 'Mô tả cách thử hoạt tính enzyme amylase phân giải tinh bột bằng iodine ở các nhiệt độ/pH khác nhau.', 'Giải thích kết quả ống nghiệm mất màu xanh tím nhanh nhất ở nhiệt độ tối ưu ~37°C.', 'Phân tích nguyên nhân ống nghiệm đun sôi không phân giải được tinh bột.', '', 'SH2'),
        ],
      },
      {
        chapterName: 'Chương 5. Chu kì tế bào và phân bào',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 16: Chu kì tế bào và nguyên phân', 'Nêu các pha của kì trung gian (G1, S, G2), cơ chế điều hòa điểm kiểm soát và diễn biến 4 kì nguyên phân.', 'Tính số lượng NST, số cromatit qua các kì nguyên phân và giải thích cơ chế ung thư do mất kiểm soát chu kì.', 'Tính số tế bào con tạo thành sau k lần nguyên phân liên tiếp.', '', 'SH1, SH2'),
          u('Bài 17: Giảm phân', 'Nêu diễn biến giảm phân I và giảm phân II, hiện tượng tiếp hợp trao đổi chéo ở kì đầu I.', 'So sánh nguyên phân với giảm phân và giải thích cơ chế tạo biến dị tổ hợp trong sinh sản hữu tính.', 'Tính số giao tử và xác định hậu quả rối loạn phân li NST ở giảm phân I/II.', '', 'SH1, SH2'),
          u('Bài 18: Thực hành: Làm và quan sát tiêu bản quá trình nguyên phân và giảm phân', 'Nhận diện hình ảnh các kì nguyên phân ở đầu rễ hành và các kì giảm phân ở hoa.', 'Mô tả vị trí sắp xếp NST tại kì giữa và kì sau trên ảnh tiêu bản hiển vi.', 'Đếm và phân loại tỉ lệ tế bào đang phân chia trên thị trường kính hiển vi.', '', 'SH2'),
          u('Bài 19: Công nghệ tế bào', 'Nêu nguyên lí tính toàn năng của tế bào thực vật và động vật; quy trình nhân bản vô tính, nuôi cấy mô.', 'Phân biệt công nghệ tế bào thực vật (nuôi cấy mô, lai tế bào soma) với tế bào gốc động vật.', 'Đánh giá ứng dụng nhân nhanh giống cây quý sạch bệnh và y học tái tạo.', '', 'SH1, SH3'),
        ],
      },
      {
        chapterName: 'Chương 6. Sinh học vi sinh vật',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 20: Sự đa dạng và phương pháp nghiên cứu vi sinh vật', 'Nêu đặc điểm chung vi sinh vật và phân biệt 4 kiểu dinh dưỡng dựa theo nguồn carbon và năng lượng.', 'Phân biệt phương pháp phân lập, nuôi cấy, nhuộm Gram xác định hình thái vi sinh vật.', 'Nhận diện vai trò chuyển hóa vật chất của vi sinh vật tự dưỡng trong tự nhiên.', '', 'SH1'),
          u('Bài 21: Trao đổi chất, sinh trưởng và sinh sản ở vi sinh vật', 'Nêu 4 pha sinh trưởng của quần thể vi khuẩn trong nuôi cấy không liên tục và các hình thức sinh sản.', 'Tính số tế bào vi khuẩn sau thời gian t biết thời gian thế hệ g; phân biệt kháng sinh và chất sát khuẩn.', 'Giải thích ý nghĩa nuôi cấy liên tục để thu sinh khối tối đa trong công nghiệp sinh học.', '', 'SH2, SH3'),
          u('Bài 22: Vai trò và ứng dụng của vi sinh vật', 'Nêu vai trò phân giải chất hữu cơ và ứng dụng lên men làm sữa chua, tương, sản xuất kháng sinh, xử lí nước thải.', 'Giải thích cơ sở khoa học muối chua rau củ và sản xuất phân bón vi sinh.', 'Đề xuất giải pháp sử dụng chế phẩm sinh học thay thế hóa chất độc hại trong nông nghiệp.', '', 'SH1, SH3'),
          u('Bài 23: Thực hành: Một số phương pháp nghiên cứu vi sinh vật thông dụng, tìm hiểu về các sản phẩm công nghệ vi sinh vật và làm một số sản phẩm lên men từ vi sinh vật', 'Mô tả các bước pha môi trường, cấy truyền vi sinh vật vô trùng và làm sữa chua/dưa muối.', 'Giải thích ảnh hưởng nhiệt độ ủ và pH đến tốc độ đông tụ của sữa chua.', 'Xử lí hiện tượng váng mốc trắng khi làm sản phẩm lên men lactic.', '', 'SH2, SH3'),
        ],
      },
      {
        chapterName: 'Chương 7. Sinh học virus',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 24: Khái quát về virus', 'Nêu cấu tạo chung của virus (lõi nucleic acid và vỏ capsid) và 5 giai đoạn chu trình nhân lên trong tế bào chủ.', 'Phân biệt chu trình tan (sinh tan) với chu trình tiềm tan ở thực khuẩn thể.', 'Giải thích tính kí sinh nội bào bắt buộc và tính đặc hiệu vật chủ của virus.', '', 'SH1'),
          u('Bài 25: Một số bệnh do virus và ứng dụng của virus', 'Nêu cơ chế gây bệnh của virus cúm, HIV, SARS-CoV-2, khảm thuốc lá và nguyên lí chế tạo vaccine.', 'Phân biệt phương thức lây truyền các bệnh virus phổ biến ở người, thực vật và động vật.', 'Vận dụng hiểu biết ứng dụng virus làm vector chuyển gene và thuốc trừ sâu sinh học.', '', 'SH1, SH3'),
          u('Bài 26: Thực hành: Điều tra một số bệnh do virus và tuyên truyền phòng chống bệnh', 'Trình bày phương pháp lập phiếu điều tra dịch tễ tại địa phương.', 'Phân tích số liệu tỉ lệ mắc bệnh virus theo mùa và lứa tuổi.', 'Đề xuất thông điệp truyền thông tiêm chủng và vệ sinh phòng dịch hiệu quả.', '', 'SH2, SH3'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương 1. Trao đổi chất và chuyển hoá năng lượng ở sinh vật',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Khái quát về trao đổi chất và chuyển hoá năng lượng ở sinh vật', 'Nêu 3 giai đoạn chung trao đổi chất và phân biệt sinh vật tự dưỡng với dị dưỡng.', 'Giải thích vai trò thiết yếu của trao đổi chất và chuyển hóa năng lượng với sự sống.', 'Phân tích chu trình năng lượng từ ánh sáng mặt trời qua các bậc dinh dưỡng.', '', 'SH1'),
          u('Bài 2: Trao đổi nước và khoáng ở thực vật', 'Nêu hai con đường hấp thụ nước – khoáng ở rễ, động lực dòng mạch gỗ/mạch rây và cơ chế đóng mở khí khổng.', 'Giải thích vai trò thoát hơi nước, chu trình nitrogen trong đất và dấu hiệu cây thiếu nguyên tố khoáng.', 'Vận dụng giải thích hiện tượng ứ giọt, bón phân hợp lí theo mùa và tưới nước đúng kĩ thuật.', '', 'SH1, SH3'),
          u('Bài 3: Thực hành: Thí nghiệm trao đổi nước ở thực vật và trồng cây bằng thuỷ canh, khí canh', 'Mô tả cách chứng minh sự thoát hơi nước ở lá bằng giấy tẩm CoCl2 và quy trình thủy canh.', 'Giải thích tốc độ đổi màu giấy CoCl2 giữa mặt trên và mặt dưới lá cây.', 'Thiết kế hệ thống dung dịch dinh dưỡng pH chuẩn cho trồng rau thủy canh.', '', 'SH2, SH3'),
          u('Bài 4: Quang hợp ở thực vật', 'Nêu hệ sắc tố, phương trình tổng quát, diễn biến pha sáng – pha tối (chu trình Calvin) ở thực vật C3, C4, CAM.', 'So sánh điểm khác biệt cố định CO2 giữa thực vật C3, C4 và CAM thích nghi môi trường.', 'Phân tích đường cong ảnh hưởng cường độ ánh sáng, CO2, nhiệt độ đến điểm bù/bão hòa quang hợp.', '', 'SH1, SH2'),
          u('Bài 5: Thực hành: Quang hợp ở thực vật', 'Mô tả thí nghiệm tách chiết sắc tố (chlorophyll, carotenoid) và chứng minh quang hợp thải O2, tạo tinh bột.', 'Giải thích kết quả bọt khí O2 ở rong đuôi chó tăng khi tăng cường độ sáng hợp lí.', 'Phân tích sự thay đổi màu cồn chiết khi dùng lá xanh và lá vàng.', '', 'SH2'),
          u('Bài 6: Hô hấp ở thực vật', 'Nêu khái niệm hô hấp ở thực vật, hai con đường phân giải hiếu khí – kị khí và hệ số hô hấp.', 'Giải thích ảnh hưởng hàm lượng nước, O2, CO2 và nhiệt độ đến cường độ hô hấp.', 'Vận dụng nguyên lí hô hấp đề xuất cách bảo quản thóc giống, rau củ quả tươi lâu.', '', 'SH1, SH3'),
          u('Bài 7: Thực hành: Hô hấp ở thực vật', 'Mô tả thí nghiệm phát hiện hạt nảy mầm hút O2, thải CO2 làm đục nước vôi trong và tỏa nhiệt.', 'Giải thích nguyên nhân nhiệt kế trong bình chứa hạt nảy mầm tăng nhiệt độ.', 'So sánh lượng CO2 giải phóng ở hạt sống nảy mầm và hạt luộc chín.', '', 'SH2'),
          u('Bài 8: Dinh dưỡng và tiêu hoá ở động vật', 'Nêu 4 giai đoạn quá trình dinh dưỡng và phân biệt tiêu hóa nội bào, túi tiêu hóa, ống tiêu hóa.', 'So sánh cấu tạo ống tiêu hóa thú ăn thịt và thú ăn thực vật thích nghi loại thức ăn.', 'Tính toán khẩu phần ăn cân bằng năng lượng và giải thích nguyên nhân rối loạn tiêu hóa.', '', 'SH1, SH3'),
          u('Bài 9: Hô hấp ở động vật', 'Nêu đặc điểm bề mặt trao đổi khí và 4 hình thức hô hấp (qua da, mang, ống khí, phổi).', 'Giải thích hiệu quả trao đổi khí vượt trội ở mang cá (dòng chảy song song ngược chiều) và phổi chim.', 'Phân tích tác hại khói thuốc lá và bụi mịn PM2.5 đến phế nang.', '', 'SH1, SH3'),
          u('Bài 10: Tuần hoàn ở động vật', 'Phân biệt hệ tuần hoàn hở với hệ tuần hoàn kín, tuần hoàn đơn với kép, tính tự động tim và chu kì tim.', 'Phân tích đồ thị biến thiên huyết áp, tổng tiết diện và vận tốc máu trong hệ mạch.', 'Tính nhịp tim/lưu lượng tim và giải thích cơ chế phòng tránh bệnh tăng huyết áp, xơ vữa động mạch.', '', 'SH1, SH2'),
          u('Bài 11: Thực hành: Một số thí nghiệm về hệ tuần hoàn', 'Mô tả cách đếm nhịp tim, đo huyết áp bằng huyết áp kế điện tử/cơ học ở trạng thái nghỉ và vận động.', 'Phân tích kết quả huyết áp tâm thu/tâm trương và sự hồi phục nhịp tim sau chạy tại chỗ.', 'Đánh giá chỉ số sức khỏe tim mạch từ kết quả đo thực nghiệm.', '', 'SH2, SH3'),
          u('Bài 12: Miễn dịch ở động vật', 'Phân biệt miễn dịch không đặc hiệu với miễn dịch đặc hiệu (dịch thể và tế bào).', 'Giải thích nguyên lí tiêm vaccine tạo đáp ứng miễn dịch thứ phát nhanh và mạnh.', 'Phân tích cơ chế dị ứng và suy giảm miễn dịch mắc phải do HIV.', '', 'SH1, SH3'),
          u('Bài 13: Bài tiết và cân bằng nội môi', 'Nêu vai trò thận trong bài tiết và cơ chế điều hòa pH máu, đường huyết, áp suất thẩm thấu của thận – gan.', 'Phân tích sơ đồ điều hòa cân bằng nội môi khi ăn mặn hoặc uống nhiều nước (vai trò ADH).', 'Giải thích chỉ số đường huyết cao qua kết quả xét nghiệm máu/nước tiểu.', '', 'SH1, SH3'),
        ],
      },
      {
        chapterName: 'Chương 2. Cảm ứng ở sinh vật',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 14: Khái quát về cảm ứng ở sinh vật', 'Nêu khái niệm cảm ứng ở sinh vật và 3 thành phần của cơ chế cảm ứng.', 'Phân tích ý nghĩa sinh học của cảm ứng giúp sinh vật thích nghi và tồn tại.', 'So sánh tốc độ phản ứng cảm ứng ở thực vật và động vật.', '', 'SH1'),
          u('Bài 15: Cảm ứng ở thực vật', 'Phân biệt vận động hướng động (hướng sáng, trọng lực, hóa, nước, tiếp xúc) với ứng động.', 'Giải thích vai trò auxin trong cơ chế uốn cong của thân/rễ khi hướng sáng và hướng trọng lực.', 'Ứng dụng làm giàn cho cây leo và điều chỉnh chiếu sáng cây cảnh.', '', 'SH1, SH3'),
          u('Bài 16: Thực hành: Cảm ứng ở thực vật', 'Mô tả thí nghiệm chứng minh tính hướng sáng của thân mầm và hướng nước/trọng lực của rễ.', 'Giải thích hướng mọc của rễ và thân khi đặt chậu cây nằm ngang.', 'Phân tích hiện tượng cụp lá ở cây trinh nữ thuộc dạng ứng động không sinh trưởng.', '', 'SH2'),
          u('Bài 17: Cảm ứng ở động vật', 'Phân biệt các dạng hệ thần kinh, cấu tạo synapse hóa học và 5 bộ phận của cung phản xạ.', 'So sánh phản xạ không điều kiện với phản xạ có điều kiện và giải thích cơ chế truyền tin qua synapse.', 'Phân tích tác hại chất gây nghiện làm rối loạn truyền tin qua synapse.', '', 'SH1, SH3'),
          u('Bài 18: Tập tính ở động vật', 'Phân biệt tập tính bẩm sinh với tập tính học được và nêu các hình thức học tập ở động vật.', 'Phân tích vai trò của pheromone và tập tính sinh sản/di cư/kiếm ăn.', 'Vận dụng tập tính động vật vào huấn luyện vật nuôi và dẫn dụ tiêu diệt sâu hại.', '', 'SH1, SH3'),
        ],
      },
      {
        chapterName: 'Chương 3. Sinh trưởng và phát triển ở sinh vật',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 19: Khái quát về sinh trưởng và phát triển ở sinh vật', 'Phân biệt khái niệm sinh trưởng, phát triển và nêu khái niệm vòng đời.', 'Giải thích mối quan hệ biện chứng giữa sinh trưởng và phát triển qua vòng đời sinh vật.', 'Vận dụng hiểu biết vòng đời để tiêu diệt muỗi/sâu hại đúng giai đoạn nhạy cảm.', '', 'SH1, SH3'),
          u('Bài 20: Sinh trưởng và phát triển ở thực vật', 'Phân biệt mô phân sinh đỉnh, bên, lóng; sinh trưởng sơ cấp/thứ cấp và 5 nhóm hormone thực vật.', 'Giải thích vai trò tỉ lệ auxin/cytokinin, gibberellin, ethylene và chu kì quang hợp (quang chu kì).', 'Ứng dụng cắt tỉa cành, xông đèn thanh long kích thích ra hoa trái vụ.', '', 'SH1, SH3'),
          u('Bài 21: Thực hành: Bấm ngọn, tỉa cành, tính tuổi cây', 'Mô tả kĩ thuật bấm ngọn phá ưu thế đỉnh và cách đếm vòng gỗ hàng năm trên thân cây gỗ.', 'Giải thích hiện tượng chồi bên phát triển mạnh sau khi bấm ngọn cây.', 'Xác định tuổi cây và điều kiện khí hậu từng năm qua độ dày vòng gỗ.', '', 'SH2'),
          u('Bài 22: Sinh trưởng và phát triển ở động vật', 'Phân biệt phát triển không qua biến thái với biến thái hoàn toàn và biến thái không hoàn toàn.', 'Nêu tác dụng các hormone sinh trưởng GH, thyroxine, testosterone, estrogen, ecdysone và juvenile.', 'Phân tích hậu quả thiếu iodine gây bướu cổ/đần độn và biến đổi tuổi dậy thì.', '', 'SH1, SH3'),
          u('Bài 23: Thực hành: Quan sát quá trình biến thái ở động vật', 'Nhận diện các giai đoạn trứng – sâu bướm – nhộng – bướm trưởng thành hoặc nòng nọc – ếch.', 'So sánh sự biến đổi hình thái qua các giai đoạn biến thái hoàn toàn ở côn trùng.', 'Phân tích thời điểm phòng trừ sâu hại hiệu quả dựa vào vòng đời.', '', 'SH2'),
        ],
      },
      {
        chapterName: 'Chương 4. Sinh sản ở sinh vật',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 24: Khái quát về sinh sản ở sinh vật', 'Phân biệt sinh sản vô tính và sinh sản hữu tính về nguồn gốc di truyền và vai trò tiến hóa.', 'Giải thích ưu thế thích nghi của sinh sản hữu tính so với sinh sản vô tính.', 'Phân tích ứng dụng hai hình thức sinh sản trong chọn giống và bảo tồn loài.', '', 'SH1'),
          u('Bài 25: Sinh sản ở thực vật', 'Nêu các hình thức sinh sản sinh dưỡng (giâm, chiết, ghép, nuôi cấy mô) và cơ chế thụ tinh kép ở thực vật hạt kín.', 'Mô tả quá trình hình thành hạt phấn, túi phôi, hạt và quả từ noãn và bầu nhụy.', 'Ứng dụng thụ phấn nhân tạo và phun chất điều hòa tạo quả không hạt.', '', 'SH1, SH3'),
          u('Bài 26: Thực hành: Nhân giống vô tính và thụ phấn cho cây', 'Trình bày thao tác chiết cành/ghép mắt và thụ phấn cho hoa bầu, bí.', 'Giải thích điều kiện đảm bảo vết ghép liền sẹo và ra rễ thành công.', 'Đánh giá tỉ lệ đậu quả sau khi thực hành thụ phấn bổ sung.', '', 'SH2'),
          u('Bài 27: Sinh sản ở động vật', 'Phân biệt đẻ trứng, đẻ con, thụ tinh ngoài/trong và nêu cơ chế điều hòa sinh tinh – sinh trứng qua hormone tuyến yên – sinh dục.', 'Phân tích vai trò LH, FSH, estrogen, progesterone trong chu kì kinh nguyệt và thai kì.', 'Giải thích cơ chế khoa học của các biện pháp tránh thai và thụ tinh trong ống nghiệm IVF.', '', 'SH1, SH3'),
        ],
      },
      {
        chapterName: 'Chương 5. Mối quan hệ giữa các quá trình sinh lí trong cơ thể và một số ngành nghề liên quan đến sinh học cơ thể',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 28: Cơ thể sinh vật là một hệ thống mở và tự điều chỉnh', 'Trình bày mối liên hệ mật thiết giữa tiêu hóa, hô hấp, tuần hoàn, bài tiết và thần kinh – thể dịch.', 'Giải thích cơ chế điều chỉnh nhịp tim, nhịp thở phối hợp khi cơ thể vận động mạnh.', 'Đánh giá tác động của rối loạn một hệ cơ quan đến cân bằng chung toàn cơ thể.', '', 'SH1, SH2'),
          u('Bài 29: Một số ngành nghề liên quan đến sinh học cơ thể', 'Liệt kê các ngành nghề y khoa, dược học, nông – lâm – ngư nghiệp liên quan sinh học cơ thể.', 'Phân tích yêu cầu kiến thức sinh học cơ thể phục vụ công tác chẩn đoán và chọn giống.', 'Định hướng học tập và nghề nghiệp phù hợp với sở thích khoa học sự sống.', '', 'SH3'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chương 1. Di truyền phân tử',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: DNA và cơ chế tái bản DNA', 'Nêu cấu trúc hóa học mạch kép DNA, nguyên tắc bổ sung A–T, G–X và cơ chế tái bản bán bảo toàn.', 'So sánh vai trò enzyme helicase, RNA primase, DNA polymerase, ligase trên hai mạch khuôn 3\'–5\' và 5\'–3\'.', 'Tính số nucleotide từng loại môi trường cung cấp và số mạch con mới sau k lần tái bản.', '', 'SH1, SH2'),
          u('Bài 2: Gene, quá trình truyền đạt thông tin di truyền và hệ gene', 'Nêu cấu trúc vùng điều hòa/mã hóa/kết thúc của gene, đặc điểm mã di truyền, quá trình phiên mã và dịch mã.', 'Tính số mã bộ ba, chiều dài/khối lượng mRNA và số chuỗi polypeptide tổng hợp trên polyribosome.', 'Giải bài toán phiên mã ngược và xác định trình tự amino acid từ mạch gốc DNA.', '', 'SH1, SH2'),
          u('Bài 3: Điều hòa biểu hiện của gene', 'Nêu thành phần Operon Lac ở E. coli (vùng P, O và nhóm gene cấu trúc Z, Y, A) và vai trò gene điều hòa lacI.', 'Giải thích trạng thái đóng/mở Operon Lac khi môi trường có hoặc không có lactose.', 'Dự đoán hậu quả đột biến mất đoạn vùng O, vùng P hoặc gene lacI đến phiên mã Z, Y, A.', '', 'SH1, SH2'),
          u('Bài 4: Đột biến gene', 'Phân biệt các dạng đột biến điểm (mất, thêm, thay thế một cặp nucleotide) và tác nhân gây đột biến (5-BU, tia UV).', 'Xác định sự thay đổi số liên kết hydro, chiều dài gene và cấu trúc chuỗi polypeptide khi bị đột biến.', 'Giải thích hậu quả khác nhau giữa đột biến đồng nghĩa, sai nghĩa, vô nghĩa và dịch khung.', '', 'SH1, SH2'),
          u('Bài 5: Công nghệ di truyền', 'Nêu khái niệm công nghệ DNA tái tổ hợp, plasmid, enzyme cắt restriction, ligase và kỹ thuật PCR.', 'Mô tả 3 bước tạo DNA tái tổ hợp sản xuất insulin người ở E. coli hoặc chuyển gene ở thực vật.', 'Phân tích lợi ích và quan điểm an toàn sinh học đối với sinh vật biến đổi gene (GMO).', '', 'SH1, SH3'),
          u('Bài 6: Thực hành: Tách chiết DNA', 'Nêu vai trò của nước rửa chén/chất tẩy, nước ép dứa (protease) và cồn ethanol lạnh khi tách DNA.', 'Giải thích hiện tượng kết tủa tơ DNA trắng đục trong lớp cồn lạnh trên bề mặt dung dịch.', 'Phân tích sai sót làm đứt gãy hoặc không kết tủa được DNA.', '', 'SH2'),
        ],
      },
      {
        chapterName: 'Chương 2. Di truyền nhiễm sắc thể',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 7: Cấu trúc và chức năng của nhiễm sắc thể', 'Nêu cấu trúc siêu hiển vi NST (nucleosome, sợi cơ bản, sợi nhiễm sắc, chromatid) và các vùng trên NST.', 'Phân biệt bộ NST lưỡng bội 2n với đơn bội n và ý nghĩa giữ nguyên ổn định vật chất di truyền.', 'Giải thích sự đóng xoắn cực đại ở kì giữa thuận lợi cho phân li ở kì sau.', '', 'SH1'),
          u('Bài 8: Học thuyết di truyền của Mendel', 'Phát biểu quy luật phân li và quy luật phân li độc lập; nêu phép lai phân tích.', 'Tính xác suất kiểu gene, kiểu hình đời con F1, F2 ở phép lai 2–3 cặp tính trạng.', 'Xác định kiểu gene P dựa trên tỉ lệ phân li kiểu hình đặc trưng F1/F2 và giải bài toán xác suất.', '', 'SH1, SH2'),
          u('Bài 9: Mở rộng học thuyết Mendel', 'Phân biệt trội không hoàn toàn, đồng trội, tính đa hiệu và tương tác giữa các gene không alen (9:7, 9:6:1, 15:1...).', 'Viết sơ đồ lai và xác định tỉ lệ kiểu hình của tương tác bổ sung hoặc cộng gộp.', 'Giải bài toán xác định kiểu gene bố mẹ từ tỉ lệ biến dạng F2 của quy luật Menđen mở rộng.', '', 'SH1, SH2'),
          u('Bài 10: Di truyền giới tính và di truyền liên kết với giới tính', 'Nêu cơ chế xác định NST giới tính (XX–XY, ZZ–ZW) và di truyền thẳng trên Y, di truyền chéo trên X.', 'Giải thích tỉ lệ phân li khác nhau ở hai giới trong phép lai thuận – nghịch trên NST X.', 'Giải bài toán di truyền bệnh máu khó đông, mù màu hoặc tính trạng màu lông gà/mắt ruồi giấm.', '', 'SH1, SH2'),
          u('Bài 11: Liên kết gene và hoán vị gene', 'Nêu cơ chế liên kết hoàn toàn và hoán vị gene của Morgan; ý nghĩa lập bản đồ di truyền (cM).', 'Tính tỉ lệ các loại giao tử khi biết tần số hoán vị gene f và lập bản đồ khoảng cách gene.', 'Giải bài toán hoán vị gene kết hợp trội lặn không hoàn toàn hoặc liên kết giới tính trên ruồi giấm.', 'Xác định tần số hoán vị gene f từ tỉ lệ kiểu hình lặn đời F2.', 'SH1, SH2'),
          u('Bài 12: Đột biến nhiễm sắc thể', 'Phân biệt 4 dạng đột biến cấu trúc (mất, lặp, đảo, chuyển đoạn) và đột biến số lượng (lệch bội 2n±1, đa bội 3n, 4n, song nhị bội).', 'Xác định cơ chế phát sinh hội chứng Down, Turner, Klinefelter và viết giao tử của thể tứ bội 4n.', 'Phân tích hậu quả đột biến mất đoạn/chuyển đoạn lên khả năng sinh sản và ứng dụng tạo quả tam bội không hạt.', '', 'SH1, SH3'),
          u('Bài 13: Di truyền học người và di truyền y học', 'Nêu phương pháp phả hệ, nghiên cứu đồng sinh, di truyền tế bào và tư vấn di truyền y học.', 'Đọc sơ đồ phả hệ xác định quy luật di truyền trội/lặn, NST thường hay giới tính X.', 'Tính xác suất cặp vợ chồng trong phả hệ sinh con mắc 1 hoặc 2 bệnh di truyền cùng lúc.', '', 'SH2, SH3'),
          u('Bài 14: Thực hành: Quan sát một số dạng đột biến nhiễm sắc thể', 'Nhận diện các dạng lệch bội, đa bội hoặc đứt gãy NST trên ảnh tiêu bản NST người/cây hành.', 'Phân biệt bộ NST người bình thường với người mắc hội chứng Down (3 NST 21) trên bộ karyotype.', 'Đọc bảng karyotype kết luận giới tính và dạng đột biến số lượng NST.', '', 'SH2'),
        ],
      },
      {
        chapterName: 'Chương 3. Mở rộng học thuyết di truyền nhiễm sắc thể',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 15: Di truyền gene ngoài nhân', 'Nêu đặc điểm di truyền theo dòng mẹ của gene trong ti thể và lục lạp.', 'Phân biệt kết quả phép lai thuận – nghịch ở di truyền ngoài nhân với di truyền liên kết giới tính X.', 'Giải thích hiện tượng lá đốm ở cây hoa phấn và ứng dụng tìm nguồn gốc mẫu DNA ti thể.', '', 'SH1, SH2'),
          u('Bài 16: Tương tác giữa kiểu gene với môi trường và thành tựu chọn giống', 'Phân biệt mức phản ứng của kiểu gene, thường biến với biến dị di truyền và định nghĩa giống thuần chủng.', 'Phân tích sơ đồ biến đổi kiểu hình theo môi trường (hoa cẩm tú cầu, màu lông thỏ Himalaya).', 'Ứng dụng điều chỉnh kĩ thuật chăm sóc nâng cao năng suất trong giới hạn mức phản ứng của giống.', '', 'SH1, SH3'),
          u('Bài 17: Thực hành: Thí nghiệm về thường biến ở cây trồng', 'Mô tả cách trồng các cá thể đồng nhất kiểu gene ở các điều kiện ánh sáng/độ ẩm khác nhau.', 'So sánh sự sai khác hình thái giữa hai nhóm cây và chứng minh thường biến không di truyền.', 'Đo đạc kích thước lá/chiều cao thân biểu diễn mức phản ứng.', '', 'SH2'),
        ],
      },
      {
        chapterName: 'Chương 4. Di truyền quần thể',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 18: Di truyền quần thể', 'Nêu đặc trưng vốn gene, tần số alen/kiểu gene, cấu trúc tự thụ phấn và định luật Hardy – Weinberg p²AA + 2pqAa + q²aa = 1.', 'Tính tần số alen, kiểm tra trạng thái cân bằng di truyền và tỉ lệ kiểu gene sau n thế hệ tự thụ phấn.', 'Tính xác suất xuất hiện người mang alen bệnh ẩn trong quần thể cân bằng di truyền.', '', 'SH1, SH2'),
        ],
      },
      {
        chapterName: 'Chương 5. Bằng chứng và các học thuyết tiến hóa',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 19: Các bằng chứng tiến hóa', 'Phân biệt cơ quan tương đồng, cơ quan tương tự, cơ quan thoái hóa, bằng chứng hóa thạch và sinh học phân tử.', 'Xác định quan hệ họ hàng gần gũi giữa các loài dựa trên số sai khác amino acid/DNA.', 'Giải thích chiều hướng tiến hóa phân li tạo cơ quan tương đồng từ tổ tiên chung.', '', 'SH1, SH2'),
          u('Bài 20: Học thuyết Darwin về chọn lọc tự nhiên và hình thành loài', 'Trình bày cơ chế tiến hóa của Darwin (biến dị cá thể, chọn lọc tự nhiên, phân li tính trạng).', 'Phân biệt chọn lọc tự nhiên với chọn lọc nhân tạo và giải thích hình thành đặc điểm thích nghi.', 'Phân tích hạn chế của học thuyết Darwin khi chưa biết nguyên nhân phát sinh biến dị.', '', 'SH1'),
          u('Bài 21: Học thuyết tiến hóa tổng hợp hiện đại', 'Nêu các nhân tố tiến hóa (đột biến, dòng gene, chọn lọc tự nhiên, phiêu bạt di truyền, giao phối không ngẫu nhiên) và cơ chế hình thành loài mới.', 'Phân biệt tác động của từng nhân tố tiến hóa lên tần số alen và đa dạng di truyền quần thể.', 'Giải thích hiện tượng vi khuẩn kháng kháng sinh và quá trình hình thành loài bằng lai xa đa bội.', '', 'SH1, SH3'),
          u('Bài 22: Tiến hóa lớn và quá trình phát sinh chủng loại', 'Nêu khái niệm tiến hóa lớn, cây phát sinh chủng loại và các đại địa chất (Thái cổ → Tân sinh).', 'Đọc sơ đồ cây phát sinh chủng loại xác định tổ tiên chung gần nhất của hai nhóm loài.', 'Liên hệ sự bùng nổ đa dạng sinh học sau các đại tuyệt chủng lịch sử.', '', 'SH1, SH2'),
        ],
      },
      {
        chapterName: 'Chương 6. Môi trường và sinh thái học quần thể',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 23: Môi trường và các nhân tố sinh thái', 'Phân biệt nhân tố vô sinh/hữu sinh, khái niệm giới hạn sinh thái, ổ sinh thái và quy luật nhịp sinh học.', 'Đọc sơ đồ giới hạn sinh thái xác định khoảng thuận lợi và giải thích sự phân li ổ sinh thái giảm cạnh tranh.', 'Ứng dụng tính chất giới hạn sinh thái quy hoạch vùng trồng cây/nuôi thủy sản.', '', 'SH1, SH3'),
          u('Bài 24: Sinh thái học quần thể', 'Nêu 6 đặc trưng cơ bản quần thể (tỉ lệ giới tính, nhóm tuổi, phân bố cá thể, mật độ, kích thước, tăng trưởng).', 'Đọc tháp tuổi dự đoán xu hướng phát triển quần thể và phân biệt tăng trưởng chữ J với chữ S.', 'Tính mật độ, kích thước quần thể và đề xuất khai thác bền vững tránh diệt chủng dưới kích thước tối thiểu.', '', 'SH1, SH2'),
          u('Bài 25: Thực hành: Xác định khu vực phân bố, kiểu phân bố cá thể và ước tính kích thước mật độ của quần thể thực vật hoặc động vật ít di chuyển', 'Trình bày phương pháp đặt ô tiêu chuẩn và phương pháp bắt – đánh dấu – thả – bắt lại.', 'Tính mật độ cá thể trung bình và nhận diện 3 kiểu phân bố (nhóm, đồng đều, ngẫu nhiên).', 'Phân tích sai số ước lượng kích thước quần thể ngoài thực địa.', '', 'SH2'),
        ],
      },
      {
        chapterName: 'Chương 7. Sinh thái học quần xã',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 26: Quần xã sinh vật', 'Nêu khái niệm loài ưu thế, loài đặc trưng, diễn thế sinh thái (nguyên sinh/thứ sinh) và 7 mối quan hệ sinh thái.', 'Phân biệt mối quan hệ hỗ trợ (cộng sinh, hợp tác, hội sinh) với đối kháng (cạnh tranh, kí sinh, vật ăn thịt).', 'Ứng dụng đấu tranh sinh học (thiên địch) bảo vệ mùa màng và phục hồi rừng sau cháy.', '', 'SH1, SH3'),
          u('Bài 27: Thực hành: Tìm hiểu một số đặc trưng của quần xã sinh vật', 'Nêu cách thống kê độ đa dạng (số lượng loài) và độ phong phú tương đối các loài trong quần xã.', 'So sánh mức độ đa dạng loài giữa hai khu vực vườn trường/công viên.', 'Đề xuất biện pháp bảo vệ đa dạng sinh học khu vực khảo sát.', '', 'SH2, SH3'),
        ],
      },
      {
        chapterName: 'Chương 8. Sinh thái học hệ sinh thái và sinh quyển',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 28: Hệ sinh thái', 'Nêu thành phần cấu trúc hệ sinh thái, chuỗi thức ăn, lưới thức ăn, bậc dinh dưỡng và tháp sinh thái.', 'Vẽ lưới thức ăn, xác định bậc dinh dưỡng của loài và phân tích mất cân bằng khi một loài suy giảm.', 'Giải thích hiện tượng khuếch đại sinh học tích tụ chất độc ở bậc dinh dưỡng cao.', '', 'SH1, SH2'),
          u('Bài 29: Dòng năng lượng và hiệu suất sinh thái trong hệ sinh thái', 'Nêu sự chuyển hóa năng lượng một chiều qua hệ sinh thái và công thức tính hiệu suất sinh thái H = E_(n+1)/E_n.', 'Tính năng lượng tích lũy ở các bậc dinh dưỡng và hiệu suất sinh thái qua từng khâu.', 'Giải thích lí do chuỗi thức ăn thường không quá 4–5 mắt xích.', '', 'SH1, SH2'),
          u('Bài 30: Chu trình sinh địa hóa và sinh quyển', 'Mô tả các chu trình carbon, nitrogen và nước cùng khái niệm sinh quyển, các khu sinh học (biome).', 'Phân tích nguyên nhân gia tăng CO2 khí quyển gây hiệu ứng nhà kính từ phá vỡ chu trình carbon.', 'Đề xuất biện pháp giảm phát thải khí nhà kính và bảo vệ rừng mưa nhiệt đới.', '', 'SH1, SH3'),
          u('Bài 31: Sinh thái học phục hồi, bảo tồn và phát triển bền vững', 'Nêu khái niệm phục hồi sinh thái, đa dạng sinh học và các giải pháp bảo tồn nguyên vị/chuyển vị.', 'Phân tích tác động của khai thác quá mức tài nguyên tái tạo và ô nhiễm vi nhựa.', 'Đề xuất kế hoạch hành động phát triển bền vững ở địa phương.', '', 'SH3'),
        ],
      },
    ],
  },
  'Tin học': {
    10: [
      {
        chapterName: 'Chủ đề 1. Máy tính và xã hội tri thức',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Thông tin và xử lí thông tin', 'Phân biệt thông tin với dữ liệu, nêu các bước xử lí thông tin và đơn vị đo dung lượng Byte, KB, MB, GB, TB.', 'Quy đổi các đơn vị lưu trữ dữ liệu và phân loại thông tin đầu vào/ra trong bài toán thực tế.', 'Đánh giá ưu thế xử lí nhanh, lưu trữ lớn của máy tính.', '', 'NLa'),
          u('Bài 2: Vai trò của thiết bị thông minh và tin học đối với xã hội', 'Nhận biết đặc điểm thiết bị thông minh (điện thoại, đồng hồ, IoT) và thành tựu tin học.', 'Phân tích tác động tích cực của tin học và Internet vạn vật trong đời sống, sản xuất.', 'Đề xuất sử dụng thiết bị số thông minh nâng cao hiệu quả học tập.', '', 'NLa, NLb'),
          u('Bài 3: Một số kiểu dữ liệu và dữ liệu văn bản', 'Nêu các kiểu dữ liệu cơ bản (số, văn bản, lôgic, âm thanh, hình ảnh) và bảng mã ASCII, Unicode.', 'Giải thích lí do Unicode hỗ trợ tiếng Việt có dấu đa nền tảng.', 'Tính dung lượng lưu trữ văn bản mã hóa ASCII và UTF-16 cơ bản.', '', 'NLa'),
          u('Bài 4: Hệ nhị phân và dữ liệu số nguyên', 'Nêu quy tắc biểu diễn số trong hệ nhị phân và khái niệm phép cộng, nhân nhị phân.', 'Chuyển đổi qua lại giữa số tự nhiên hệ thập phân và hệ nhị phân 8 bit.', 'Thực hiện phép cộng nhị phân và biểu diễn số nguyên có dấu cơ bản.', '', 'NLa, NLc'),
          u('Bài 5: Dữ liệu logic', 'Nêu hai giá trị chân lí (Đúng/Sai), phép toán logic AND, OR, NOT và bảng chân trị.', 'Tính giá trị biểu thức logic kết hợp nhiều phép toán AND, OR, NOT.', 'Vận dụng biểu thức logic mô tả điều kiện kiểm tra trong thực tế.', '', 'NLa, NLc'),
          u('Bài 6: Dữ liệu âm thanh và hình ảnh', 'Nêu nguyên tắc số hóa âm thanh (lấy mẫu) và ảnh số (điểm ảnh pixel, độ sâu màu).', 'Tính dung lượng file ảnh không nén theo độ phân giải và độ sâu màu.', 'So sánh chất lượng và dung lượng giữa định dạng ảnh bitmap nén và không nén.', '', 'NLa'),
          u('Bài 7: Thực hành sử dụng thiết bị số thông dụng', 'Nhận biết thông số cấu hình cơ bản và cổng kết nối trên máy tính/thiết bị thông minh.', 'Thao tác kết nối thiết bị ngoại vi và quản lí tệp tin an toàn.', 'Xử lí sự cố kết nối thiết bị số cơ bản.', '', 'NLa, NLe'),
        ],
      },
      {
        chapterName: 'Chủ đề 2. Mạng máy tính và Internet',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 8: Mạng máy tính trong cuộc sống hiện đại', 'Phân biệt mạng LAN với mạng Internet, khái niệm điện toán đám mây và IoT.', 'Giải thích lợi ích chia sẻ tài nguyên đám mây và các ứng dụng trực tuyến.', 'Phân tích rủi ro phụ thuộc kết nối mạng và biện pháp dự phòng.', '', 'NLa, NLb'),
          u('Bài 9: An toàn trên không gian mạng', 'Nhận diện các loại phần mềm độc hại (virus, worm, trojan), lừa đảo phishing và đánh cắp thông tin.', 'Phân tích dấu hiệu đường link lừa đảo và cơ chế bảo vệ bằng tường lửa/phần mềm diệt virus.', 'Đề xuất quy tắc đặt mật khẩu mạnh, xác thực hai bước và ứng xử an toàn mạng.', '', 'NLb'),
          u('Bài 10: Thực hành khai thác tài nguyên trên Internet', 'Nêu cú pháp tìm kiếm nâng cao thông tin, phần mềm học tập trên Internet.', 'Khai thác công cụ tìm kiếm, dịch thuật và kho học liệu mở chính thống.', 'Đánh giá độ tin cậy của nguồn thông tin trích xuất trên web.', '', 'NLe'),
        ],
      },
      {
        chapterName: 'Chủ đề 3. Đạo đức, pháp luật và văn hóa trong môi trường số',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 11: Ứng xử trên môi trường số. Nghĩa vụ tôn trọng bản quyền', 'Nêu quy định bản quyền phần mềm/tài liệu số và quy tắc ứng xử văn minh trên mạng.', 'Phân biệt phần mềm thương mại, phần mềm miễn phí và phần mềm mã nguồn mở.', 'Xử lí tình huống vi phạm bản quyền, bắt nạt qua mạng đúng pháp luật Việt Nam.', '', 'NLb'),
        ],
      },
      {
        chapterName: 'Chủ đề 4. Ứng dụng tin học (Thiết kế đồ họa)',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 12: Phần mềm thiết kế đồ họa', 'Phân biệt đồ họa điểm ảnh (bitmap) với đồ họa vectơ và các công cụ cơ bản Inkscape/GIMP.', 'Thao tác tạo hình cơ bản (tròn, đa giác, sao) và sắp xếp lớp đối tượng (layer).', 'Chọn đúng loại đồ họa bitmap hay vectơ cho thiết kế logo, poster.', '', 'NLa, NLe'),
          u('Bài 13: Bổ sung các đối tượng đồ họa', 'Nhận biết các phép ghép, hiệu, giao đối tượng vectơ và công cụ tô màu chuyển sắc gradient.', 'Tạo đối tượng phức hợp bằng phép hợp/hiệu (Union, Difference) và tinh chỉnh nét viền.', 'Thiết kế biểu tượng (icon) đơn giản bằng phối hợp hình cơ bản.', '', 'NLe'),
          u('Bài 14: Làm việc với đối tượng đường và văn bản', 'Nhận biết khái niệm đường cong Bézier, điểm neo (node), điểm điều khiển và uốn chữ theo đường.', 'Vẽ chỉnh đường cong Bézier mượt mà và đặt văn bản uốn theo cung tròn/đường cong.', 'Thiết kế huy hiệu hoặc banner có chữ uốn cong thẩm mĩ.', '', 'NLe'),
          u('Bài 15: Hoàn thiện hình ảnh đồ họa', 'Nêu các định dạng xuất file PNG, SVG, PDF và quy chuẩn kiểm tra bố cục – màu sắc.', 'Chỉnh sửa căn lề, kích thước trang in và xuất sản phẩm đồ họa đúng mục đích.', 'Hoàn chỉnh sản phẩm áp phích/logo tuyên truyền trường học.', '', 'NLe'),
        ],
      },
      {
        chapterName: 'Chủ đề 5. Giải quyết vấn đề với sự trợ giúp của máy tính',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 16: Ngôn ngữ lập trình bậc cao và Python', 'Phân biệt ngôn ngữ máy, hợp ngữ và ngôn ngữ lập trình bậc cao Python (chế độ gõ lệnh & soạn thảo).', 'Chạy thử các biểu thức số học đơn giản và hàm print() trên môi trường lập trình Python.', 'Viết chương trình Python đầu tiên hiển thị kết quả tính toán.', '', 'NLc'),
          u('Bài 17: Biến và lệnh gán', 'Nêu quy tắc đặt tên biến hợp lệ và cú pháp lệnh gán trong Python (kể cả gán đồng thời).', 'Lần vết (trace) giá trị các biến sau dãy lệnh gán số học +, -, *, /, //, %, **.', 'Phân biệt chia thực / với chia lấy nguyên // và lấy dư % giải quyết bài toán số học.', '', 'NLc'),
          u('Bài 18: Các lệnh vào ra đơn giản', 'Nêu chức năng hàm input(), print() và hàm chuyển kiểu int(), float(), str().', 'Xác định kiểu dữ liệu đầu vào của input() và sửa lỗi gán sai kiểu dữ liệu.', 'Viết chương trình nhập dữ liệu từ bàn phím tính chu vi, diện tích, quy đổi đơn vị.', '', 'NLc'),
          u('Bài 19: Câu lệnh điều kiện if', 'Nêu cú pháp câu lệnh if dạng thiếu, if – else, if – elif – else và quy tắc thụt lề.', 'Lần vết kết quả rẽ nhánh qua biểu thức so sánh ==, !=, >= và toán tử and, or, not.', 'Viết chương trình kiểm tra năm nhuận, xếp loại học lực hoặc giải PT bậc nhất.', '', 'NLc, NLd'),
          u('Bài 20: Câu lệnh lặp for', 'Nêu cú pháp vòng lặp for ... in range(stop) và for ... in range(start, stop, step).', 'Xác định số lần lặp và giá trị tổng/tích sau vòng lặp for.', 'Viết chương trình tính tổng dãy số, đếm ước số hoặc kiểm tra số nguyên tố.', '', 'NLc, NLd'),
          u('Bài 21: Câu lệnh lặp while', 'Phân biệt vòng lặp while (không biết trước số lần lặp) với vòng lặp for.', 'Lần vết điều kiện dừng vòng lặp while và phát hiện lỗi vòng lặp vô hạn.', 'Viết chương trình tìm ƯCLN theo thuật toán Euclid hoặc kiểm tra dữ liệu nhập.', '', 'NLc, NLd'),
          u('Bài 22: Kiểu dữ liệu danh sách', 'Nêu cách khởi tạo list, truy cập chỉ số dương/âm và hàm len(A).', 'Đọc kết quả duyệt danh sách qua vòng lặp for và sửa đổi phần tử theo chỉ số.', 'Viết chương trình tìm giá trị lớn nhất/nhỏ nhất và đếm phần tử thỏa điều kiện trong list.', '', 'NLc, NLd'),
          u('Bài 23: Một số lệnh làm việc với dữ liệu danh sách', 'Nêu chức năng các phương thức append(), insert(), remove(), clear(), toán tử in với list.', 'Lần vết trạng thái danh sách sau chuỗi thao tác thêm/xóa phần tử.', 'Viết chương trình lọc số chẵn, xóa phần tử trùng lặp trong danh sách.', '', 'NLc, NLd'),
          u('Bài 24: Xâu kí tự', 'Nêu tính chất bất biến của xâu kí tự str, chỉ số từng kí tự và phép nối +, nhân *, in.', 'Xác định độ dài, cắt lát xâu và duyệt các kí tự trong xâu Python.', 'Viết chương trình đếm số chữ số/chữ cái hoặc đảo ngược xâu kí tự.', '', 'NLc'),
          u('Bài 25: Một số lệnh làm việc với xâu kí tự', 'Nêu chức năng hàm find(), split(), join(), replace(), strip(), upper(), lower().', 'Đọc kết quả biến đổi xâu hoặc tách xâu thành danh sách các từ qua split().', 'Viết chương trình chuẩn hóa họ tên hoặc đếm số từ trong một câu tiếng Việt.', '', 'NLc, NLd'),
          u('Bài 26: Hàm trong Python', 'Nêu cú pháp định nghĩa hàm def, lệnh return và sự khác biệt giữa hàm trả về giá trị với thủ tục.', 'Lần vết giá trị trả về khi gọi hàm có sẵn hoặc hàm tự định nghĩa.', 'Thiết kế hàm tính giai thừa, kiểm tra số nguyên tố tái sử dụng nhiều lần.', '', 'NLc, NLd'),
          u('Bài 27: Tham số của hàm', 'Phân biệt tham số hình thức (parameter) trong định nghĩa hàm và đối số (argument) khi gọi hàm.', 'Xác định kết quả truyền đối số vào hàm nhiều tham số đúng thứ tự.', 'Viết hàm truyền vào danh sách số nguyên tính tổng hoặc lọc phần tử.', '', 'NLc'),
          u('Bài 28: Phạm vi của biến', 'Phân biệt biến cục bộ (local) với biến toàn cục (global) và tác dụng từ khóa global.', 'Xác định lỗi truy cập biến ngoài phạm vi hoặc giá trị biến bị che khuất trong hàm.', 'Sửa lỗi xung đột biến toàn cục – cục bộ trong chương trình nhiều hàm.', '', 'NLc'),
          u('Bài 29: Nhận biết lỗi chương trình', 'Phân biệt 3 loại lỗi lập trình: lỗi cú pháp (SyntaxError), lỗi ngoại lệ khi chạy (Runtime Error) và lỗi logic.', 'Đọc thông báo lỗi Traceback (IndexError, TypeError, ZeroDivisionError, NameError) tìm vị trí lỗi.', 'Phát hiện và sửa lỗi sai logic thuật toán khi chương trình chạy nhưng cho kết quả sai.', '', 'NLc, NLd'),
          u('Bài 30: Kiểm thử và gỡ lỗi chương trình', 'Nêu các phương pháp kiểm thử bằng bộ test đặc biệt/biên và gỡ lỗi bằng print()/breakpoint.', 'Xây dựng bộ dữ liệu test (dữ liệu thường, biên, đặc biệt) cho bài toán cho trước.', 'Gỡ lỗi hoàn chỉnh chương trình Python xử lí mảng hoặc xâu bị sai ở trường hợp biên.', '', 'NLc, NLd'),
          u('Bài 31: Thực hành viết chương trình đơn giản', 'Trình bày cấu trúc phân rã bài toán thành các hàm con.', 'Viết chương trình hoàn chỉnh kết hợp hàm, danh sách, xâu và rẽ nhánh.', 'Tối ưu giải thuật giảm số vòng lặp thừa.', '', 'NLc, NLd'),
          u('Bài 32: Ôn tập lập trình Python', 'Hệ thống hóa toàn bộ cú pháp biến, rẽ nhánh, lặp, list, str, hàm và gỡ lỗi Python.', 'Đọc hiểu, lần vết và sửa lỗi các đoạn mã Python tổng hợp.', 'Lập trình giải bài toán xử lí bảng điểm học sinh hoặc tìm xâu con.', '', 'NLc, NLd'),
        ],
      },
      {
        chapterName: 'Chủ đề 6. Hướng nghiệp với Tin học',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 33: Nghề thiết kế đồ họa máy tính', 'Nêu công việc đặc thù, công cụ và tố chất cần có của nghề thiết kế đồ họa máy tính.', 'Phân tích nhu cầu nhân lực ngành thiết kế đồ họa trong truyền thông, game và quảng cáo.', 'Liên hệ lộ trình trau dồi kiến thức môn Tin học – Mĩ thuật chuẩn bị cho nghề nghiệp.', '', 'NLb'),
          u('Bài 34: Nghề phát triển phần mềm', 'Nêu các giai đoạn quy trình phát triển phần mềm và vai trò lập trình viên, kiểm thử viên (Tester).', 'Phân biệt công việc lập trình front-end, back-end và đảm bảo chất lượng phần mềm.', 'Định hướng học tập thuật toán, ngoại ngữ và kĩ năng làm việc nhóm.', '', 'NLb'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chủ đề 1. Máy tính và xã hội tri thức',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Hệ điều hành', 'Nêu khái niệm hệ điều hành (Windows, macOS, Linux, Android, iOS) và 5 chức năng quản lí chính.', 'Phân biệt hệ điều hành cho máy tính cá nhân với hệ điều hành thiết bị di động.', 'Giải thích vai trò lớp giao diện người dùng (GUI, CLI) của hệ điều hành.', '', 'NLa'),
          u('Bài 2: Thực hành sử dụng hệ điều hành', 'Nêu các thao tác quản lí tệp, thư mục, cài đặt ứng dụng và theo dõi tiến trình hệ thống.', 'Sử dụng công cụ quản lí tệp, nén/giải nén và công cụ kiểm tra hiệu năng CPU/RAM.', 'Tối ưu không gian lưu trữ và sắp xếp cây thư mục khoa học.', '', 'NLa, NLe'),
          u('Bài 3: Phần mềm nguồn mở và phần mềm chạy trên Internet', 'Phân biệt phần mềm thương mại, phần mềm nguồn mở (GNU GPL) và phần mềm trực tuyến SaaS.', 'Đánh giá ưu nhược điểm khi dùng Google Docs/Office 365 trực tuyến so với cài đặt cục bộ.', 'Đề xuất lựa chọn phần mềm nguồn mở hợp pháp thay thế cho trường học/doanh nghiệp.', '', 'NLa, NLb'),
          u('Bài 4: Bên trong máy tính', 'Nhận biết các bộ phận bên trong thùng máy (CPU, RAM, ROM, ổ cứng SSD/HDD, bo mạch chủ) và cổng logic AND, OR, NOT.', 'Đọc thông số tốc độ CPU (GHz), dung lượng RAM, ổ cứng và mạch cộng nhị phân đơn giản.', 'Đề xuất nâng cấp linh kiện máy tính phù hợp nhu cầu đồ họa hay văn phòng.', '', 'NLa, NLc'),
          u('Bài 5: Kết nối máy tính với các thiết bị số', 'Nhận biết các cổng kết nối (USB, HDMI, Type-C, Bluetooth, Wi-Fi) và giao thức ghép nối thiết bị số.', 'Phân biệt kết nối có dây và không dây; thao tác kết nối máy in, máy chiếu hoặc loa Bluetooth.', 'Xử lí sự cố máy tính không nhận màn hình ngoài hoặc thiết bị ngoại vi.', '', 'NLa, NLe'),
        ],
      },
      {
        chapterName: 'Chủ đề 2. Tổ chức lưu trữ, tìm kiếm và trao đổi thông tin',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 6: Lưu trữ và chia sẻ tệp tin trên Internet', 'Nêu khái niệm lưu trữ đám mây (Google Drive, OneDrive) và các mức phân quyền Xem/Nhận xét/Chỉnh sửa.', 'Tải lên, tạo thư mục và chia sẻ tệp với đúng quyền hạn bảo mật.', 'Quản lí làm việc nhóm đồng thời trên tài liệu đám mây tránh lộ dữ liệu.', '', 'NLe, NLb'),
          u('Bài 7: Thực hành tìm kiếm thông tin trên Internet', 'Nêu toán tử lọc tìm kiếm chính xác (dấu ngoặc kép, site:, filetype:pdf, trừ từ khóa).', 'Thực hiện truy vấn tìm tài liệu chuyên ngành nhanh và chính xác.', 'Đánh giá chéo tính xác thực của bài viết tìm được.', '', 'NLe'),
          u('Bài 8: Thực hành nâng cao sử dụng thư điện tử và mạng xã hội', 'Nêu các tính năng gắn nhãn, tạo bộ lọc email tự động, CC/BCC và bảo mật tài khoản mạng xã hội.', 'Thiết lập chữ kí số, quy tắc lọc spam và phân quyền riêng tư bài đăng mạng xã hội.', 'Phòng tránh rò rỉ email nội bộ qua dùng đúng CC/BCC.', '', 'NLb, NLe'),
        ],
      },
      {
        chapterName: 'Chủ đề 3. Đạo đức, pháp luật và văn hóa trong môi trường số',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 9: Giao tiếp an toàn trên Internet', 'Nhận biết các hình thức lừa đảo trực tuyến, đánh cắp danh tính và bảo vệ dữ liệu cá nhân.', 'Phân tích nguyên tắc bảo mật 2FA và cách phòng tránh khi gặp tin nhắn giả mạo.', 'Xây dựng bộ quy tắc giao tiếp văn minh, tôn trọng quyền riêng tư khi dùng mạng xã hội.', '', 'NLb'),
        ],
      },
      {
        chapterName: 'Chủ đề 4. Giới thiệu các hệ cơ sở dữ liệu',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 10: Lưu trữ dữ liệu và khai thác thông tin phục vụ quản lí', 'Nêu bài toán quản lí hồ sơ, hạn chế lưu trữ rời rạc và vai trò thống kê khai thác thông tin.', 'Phân tích nhu cầu cập nhật, sắp xếp, tìm kiếm dữ liệu trong quản lí thư viện/điểm.', 'Đề xuất danh mục thông tin cần lưu trữ cho một bài toán quản lí thực tế.', '', 'NLa, NLc'),
          u('Bài 11: Cơ sở dữ liệu', 'Nêu khái niệm cơ sở dữ liệu (CSDL), các thuộc tính an toàn, toàn vẹn, không dư thừa dữ liệu.', 'Phân biệt CSDL tập trung với CSDL phân tán và tính độc lập dữ liệu.', 'Phát hiện lỗi trùng lặp, bất nhất dữ liệu khi không dùng CSDL thống nhất.', '', 'NLa, NLc'),
          u('Bài 12: Hệ quản trị cơ sở dữ liệu và hệ cơ sở dữ liệu', 'Phân biệt phần mềm hệ quản trị CSDL (MySQL, PostgreSQL, Access) với hệ CSDL.', 'Nêu các nhóm chức năng định nghĩa dữ liệu, thao tác dữ liệu và kiểm soát truy cập của HQT CSDL.', 'Lựa chọn kiến trúc hệ CSDL phù hợp cho ứng dụng quản lí vừa và nhỏ.', '', 'NLa, NLc'),
          u('Bài 13: Cơ sở dữ liệu quan hệ', 'Nêu khái niệm bảng (table), bản ghi (record), trường (field), khóa chính (Primary Key) và khóa ngoài (Foreign Key).', 'Xác định khóa chính, khóa ngoài và thiết lập liên kết giữa các bảng để bảo đảm toàn vẹn tham chiếu.', 'Chuẩn hóa bảng CSDL quản lí mượn sách/bán hàng tách bảng hợp lí tránh dư thừa.', '', 'NLc, NLd'),
          u('Bài 14: SQL – Ngôn ngữ truy vấn có cấu trúc', 'Nêu cú pháp câu lệnh DDL (CREATE TABLE) và DML (INSERT, UPDATE, DELETE, SELECT ... FROM ... WHERE ... ORDER BY).', 'Đọc hiểu kết quả bảng trả về từ câu lệnh SELECT kết hợp JOIN, WHERE, ORDER BY.', 'Viết truy vấn SQL lọc, sắp xếp và liên kết 2–3 bảng giải quyết yêu cầu quản lí.', '', 'NLc, NLd'),
          u('Bài 15: Bảo mật và an toàn hệ cơ sở dữ liệu', 'Nêu các giải pháp phân quyền truy cập, mã hóa dữ liệu nhạy cảm, sao lưu dự phòng (backup) và nhật kí log.', 'Phân biệt quyền SELECT/INSERT/UPDATE cấp cho từng vai trò người dùng.', 'Đề xuất phương án sao lưu và phục hồi CSDL khi gặp sự cố mất điện hoặc tấn công SQL Injection.', '', 'NLb, NLc'),
        ],
      },
      {
        chapterName: 'Chủ đề 5. Hướng nghiệp với tin học',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 16: Công việc quản trị cơ sở dữ liệu', 'Nêu nhiệm vụ chính, kiến thức cần thiết và triển vọng nghề quản trị CSDL (DBA).', 'Phân biệt vai trò người quản trị CSDL với lập trình viên ứng dụng.', 'Liên hệ định hướng học tập môn Tin học và Toán logic cho nghề DBA.', '', 'NLb'),
        ],
      },
      {
        chapterName: 'Chủ đề 6. Thực hành tạo và khai thác cơ sở dữ liệu (Định hướng Tin học ứng dụng)',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 17: Quản trị cơ sở dữ liệu trên máy tính', 'Nêu chức năng giao diện làm việc của hệ quản trị CSDL HeidiSQL/MySQL.', 'Khởi tạo kết nối máy chủ CSDL cục bộ và tạo CSDL mới.', 'Tổ chức danh sách CSDL thực hành trên máy tính cá nhân.', '', 'NLe'),
          u('Bài 18: Thực hành xác định cấu trúc bảng và các trường khóa', 'Xác định kiểu dữ liệu phù hợp (INT, VARCHAR, DATE, FLOAT) và thuộc tính NOT NULL.', 'Thiết kế cấu trúc các bảng, khóa chính và khóa cấm trùng lặp.', 'Chuẩn hóa cấu trúc bảng quản lí âm nhạc/điểm thi học sinh.', '', 'NLc, NLe'),
          u('Bài 19: Thực hành tạo lập CSDL và các bảng', 'Thực hiện tạo bảng và khai báo khóa chính PRIMARY KEY bằng giao diện/SQL.', 'Nhập dữ liệu hợp lệ và kiểm tra ràng buộc kiểu dữ liệu.', 'Phát hiện lỗi nhập sai kiểu hoặc trùng khóa chính.', '', 'NLe'),
          u('Bài 20: Thực hành tạo lập các bảng có khóa ngoài', 'Khai báo khóa ngoài FOREIGN KEY liên kết bảng con tới bảng cha.', 'Kiểm tra ràng buộc toàn vẹn tham chiếu khi thêm bản ghi vào bảng có khóa ngoài.', 'Sửa lỗi thứ tự tạo bảng hoặc dữ liệu khóa ngoài không khớp.', '', 'NLc, NLe'),
          u('Bài 21: Thực hành cập nhật và truy vấn các bảng dữ liệu', 'Thao tác thêm, sửa, xóa bản ghi trên một bảng và lọc tìm kiếm dữ liệu.', 'Viết truy vấn SELECT có điều kiện kết hợp toán tử logic AND, OR.', 'Sắp xếp danh sách kết quả theo thứ tự tăng/giảm nhiều tiêu chí.', '', 'NLc, NLe'),
          u('Bài 22: Thực hành cập nhật bảng dữ liệu có tham chiếu', 'Nhận biết quy tắc cập nhật/xóa bản ghi ở bảng tham chiếu khi khóa ngoài ràng buộc.', 'Thực hiện thêm/sửa dữ liệu trên bảng có khóa ngoài hợp lệ.', 'Xử lí tình huống không xóa được bản ghi cha đang được tham chiếu.', '', 'NLc, NLe'),
          u('Bài 23: Thực hành truy xuất dữ liệu qua liên kết các bảng', 'Nêu cú pháp kết nối bảng INNER JOIN theo điều kiện khóa chính = khóa ngoài.', 'Viết câu truy vấn lấy thông tin tổng hợp từ 2 đến 3 bảng liên kết.', 'Giải quyết yêu cầu thống kê danh sách chi tiết từ CSDL nhiều bảng.', '', 'NLc, NLe'),
          u('Bài 24: Thực hành sao lưu dữ liệu', 'Nêu thao tác kết xuất (Export SQL) sao lưu toàn bộ CSDL ra tệp dự phòng.', 'Thực hiện phục hồi (Import SQL) CSDL từ tệp sao lưu khi cần thiết.', 'Kiểm tra tính đầy đủ dữ liệu sau khi phục hồi CSDL.', '', 'NLe'),
        ],
      },
      {
        chapterName: 'Chủ đề 7. Phần mềm chỉnh sửa ảnh và làm video (Định hướng Tin học ứng dụng)',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 25: Phần mềm chỉnh sửa ảnh', 'Nêu chức năng giao diện, bảng lớp (Layer) và thông số độ phân giải ảnh trong phần mềm GIMP.', 'Thực hiện cắt xén, xoay ảnh và thay đổi kích thước ảnh giữ đúng tỉ lệ.', 'Quản lí nhiều lớp ảnh chồng xếp hợp lí.', '', 'NLe'),
          u('Bài 26: Công cụ tinh chỉnh màu sắc và công cụ chọn', 'Nêu công dụng các công cụ vùng chọn (chữ nhật, ellipse, chọn tự do, Fuzzy Select) và chỉnh Brightness/Contrast.', 'Tách nền đối tượng đơn giản và cân chỉnh độ sáng, tương phản, sắc độ màu.', 'Ghép đối tượng tách nền vào khung ảnh nền mới tự nhiên.', '', 'NLe'),
          u('Bài 27: Công cụ vẽ và một số ứng dụng', 'Nêu chức năng công cụ tẩy khuyết điểm (Healing/Clone) và bút vẽ chổi cọ.', 'Khắc phục vết xước, chi tiết thừa trên ảnh chụp bằng công cụ Clone/Healing.', 'Thiết kế thiệp hoặc ảnh truyền thông kết hợp văn bản và chỉnh sửa ảnh.', '', 'NLe'),
          u('Bài 28: Tạo ảnh động', 'Nêu nguyên lí hiển thị tuần tự các khung hình theo lớp (frame) tạo ảnh động GIF.', 'Thiết lập tốc độ chuyển khung hình và xuất tệp ảnh động .gif.', 'Tạo ảnh động minh họa nội dung quảng bá hoặc mô phỏng.', '', 'NLe'),
          u('Bài 29: Khám phá phần mềm làm phim', 'Nêu các thành phần giao diện biên tập video (dòng thời gian Timeline, khung xem trước, kho tư liệu).', 'Nhập các tệp ảnh, âm thanh, video vào dự án làm phim.', 'Sắp xếp thứ tự phân cảnh cơ bản theo kịch bản ngắn.', '', 'NLe'),
          u('Bài 30: Biên tập phim', 'Nêu thao tác cắt ghép đoạn video, chèn hiệu ứng chuyển cảnh, phụ đề và âm thanh nền.', 'Điều chỉnh âm lượng nhạc nền hài hòa với lời thoại và thêm phụ đề tiếng Việt.', 'Biên tập hoàn chỉnh đoạn phim giới thiệu trường lớp.', '', 'NLe'),
          u('Bài 31: Thực hành tạo phim hoạt hình', 'Nêu quy trình phối hợp khung cảnh, nhân vật, hiệu ứng chuyển động và lời bình.', 'Xuất bản video hoàn chỉnh chuẩn MP4 độ phân giải HD.', 'Đánh giá chất lượng âm thanh, hình ảnh và nhịp độ truyền đạt của phim.', '', 'NLe'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chủ đề 1. Máy tính và xã hội tri thức',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Làm quen với Trí tuệ nhân tạo', 'Nêu định nghĩa AI, các đặc trưng cốt lõi của AI và phân biệt AI hẹp (ANI) với AI tổng quát (AGI).', 'Giải thích khả năng học, suy luận, nhận thức và hiểu ngôn ngữ của hệ thống AI tiêu biểu.', 'Phân tích ứng dụng AI thực tế (nhận dạng khuôn mặt, chatbot, xe tự lái) thuộc AI hẹp.', '', 'NLa, NLb'),
          u('Bài 2: Trí tuệ nhân tạo trong khoa học và đời sống', 'Nêu các lĩnh vực ứng dụng nổi bật của AI trong y tế, giáo dục, công nghiệp, giao thông và tài chính.', 'Phân tích lợi ích và những cảnh báo rủi ro đạo đức, bảo mật, sai lệch dữ liệu của AI tạo sinh.', 'Đề xuất nguyên tắc sử dụng AI minh bạch, có kiểm chứng và trách nhiệm con người.', '', 'NLa, NLb'),
        ],
      },
      {
        chapterName: 'Chủ đề 2. Mạng máy tính và Internet',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 3: Một số thiết bị mạng thông dụng', 'Phân biệt chức năng của Switch (chuyển mạch), Access Point (điểm truy cập Wi-Fi), Router (bộ định tuyến) và Modem.', 'Giải thích đường đi gói tin qua Switch trong LAN và qua Router ra Internet.', 'Thiết kế mô hình kết nối mạng LAN có dây + Wi-Fi cho gia đình hoặc phòng tin học.', '', 'NLa, NLe'),
          u('Bài 4: Giao thức mạng', 'Nêu khái niệm giao thức mạng và vai trò của bộ giao thức TCP/IP, địa chỉ IP, tên miền DNS, HTTP/HTTPS.', 'Phân biệt chức năng giao thức IP (định tuyến, địa chỉ) với giao thức TCP (truyền tin cậy) và HTTP/HTTPS.', 'Phân tích sự cố kết nối khi sai cấu hình địa chỉ IP, Subnet Mask hoặc Default Gateway.', '', 'NLa, NLc'),
          u('Bài 5: Thực hành chia sẻ tài nguyên trên mạng', 'Nêu nguyên tắc chia sẻ thư mục và máy in qua mạng LAN theo quyền Read/Change.', 'Thao tác kết nối và chia sẻ tài nguyên giữa hai máy tính trong mạng nội bộ LAN.', 'Kiểm soát quyền truy cập bảo đảm an toàn khi chia sẻ tệp nội bộ.', '', 'NLe'),
        ],
      },
      {
        chapterName: 'Chủ đề 3. Đạo đức, pháp luật và văn hóa trong môi trường số',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 6: Giao tiếp và ứng xử trong không gian mạng', 'Nêu ưu điểm, nhược điểm giao tiếp qua không gian mạng và nguyên tắc ứng xử nhân văn.', 'Phân tích tình huống hiểu lầm, lan truyền tin giả, bôi nhọ danh dự trên mạng xã hội.', 'Đề xuất cách ứng xử văn minh, tôn trọng nhân phẩm và pháp luật trong không gian mạng.', '', 'NLb'),
        ],
      },
      {
        chapterName: 'Chủ đề 4. Giải quyết vấn đề với sự trợ giúp của máy tính (Tạo trang web)',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 7: HTML và cấu trúc trang web', 'Nêu khái niệm HTML, cấu trúc chuẩn tài liệu HTML5 (<!DOCTYPE html>, <html>, <head>, <body>) và phần tử lồng nhau.', 'Đọc hiểu mã nguồn HTML đơn giản và phân biệt thẻ đôi với thẻ đơn.', 'Viết khung trang HTML5 hoàn chỉnh hiển thị tiêu đề trang và đoạn giới thiệu.', '', 'NLc'),
          u('Bài 8: Định dạng văn bản', 'Nhận biết các thẻ tiêu đề <h1>..<h6>, đoạn <p>, ngắt dòng <br>, nhấn mạnh <strong>/<em>/<u>.', 'Xác định cấu trúc hiển thị trình duyệt từ đoạn mã thẻ tiêu đề và định dạng phông chữ.', 'Soạn trang web giới thiệu bài báo có phân cấp tiêu đề và định dạng hợp lí.', '', 'NLc'),
          u('Bài 9: Tạo danh sách, bảng', 'Nêu cú pháp tạo danh sách có thứ tự <ol>, không thứ tự <ul>, <li> và bảng <table>, <tr>, <th>, <td>.', 'Đọc hiểu mã HTML sử dụng thuộc tính gộp ô rowspan, colspan trong bảng.', 'Viết mã HTML tạo thời khóa biểu hoặc bảng điểm có tiêu đề và gộp ô.', '', 'NLc, NLd'),
          u('Bài 10: Tạo liên kết', 'Nêu cú pháp thẻ siêu liên kết <a>, thuộc tính href, target và phân biệt đường dẫn tương đối với tuyệt đối.', 'Xác định đích chuyển trang của liên kết nội bộ cùng trang (#id), cùng thư mục và trang ngoài.', 'Thiết kế thanh điều hướng liên kết giữa các trang trong website cá nhân.', '', 'NLc'),
          u('Bài 11: Chèn tệp tin đa phương tiện và khung nội tuyến vào trang web', 'Nêu cú pháp thẻ <img> (src, alt, width), <audio>, <video> và <iframe>.', 'Xác định thuộc tính bắt buộc hiển thị hình ảnh, âm thanh, video và bản đồ nhúng.', 'Thiết kế trang web nhúng hình ảnh minh họa, video và tệp âm thanh đúng đường dẫn.', '', 'NLc, NLe'),
          u('Bài 12: Tạo biểu mẫu', 'Nêu cú pháp thẻ <form>, <label>, <input> (text, password, radio, checkbox, submit), <textarea> và <select>.', 'Phân biệt chức năng nút chọn một (radio cùng name) với hộp chọn nhiều (checkbox).', 'Tạo biểu mẫu đăng kí câu lạc bộ hoặc khảo sát ý kiến học sinh đầy đủ trường nhập.', '', 'NLc, NLe'),
          u('Bài 13: Khái niệm và vai trò của CSS', 'Nêu khái niệm CSS, 3 cách nhúng CSS (inline, internal, external) và cấu trúc quy tắc bộ chọn { thuộc_tính: giá_trị; }.', 'Phân biệt ưu điểm dùng tệp CSS ngoài (external) so với viết inline.', 'Tách mã trình bày CSS ra tệp riêng liên kết qua thẻ <link>.', '', 'NLc'),
          u('Bài 14: Định dạng văn bản bằng CSS', 'Nêu các thuộc tính CSS cho phông chữ (font-family, font-size, font-weight, font-style, text-align, line-height).', 'Đọc hiểu hiệu ứng định dạng văn bản của đoạn khai báo CSS và sửa lỗi cú pháp.', 'Thiết kế kiểu chữ đồng bộ cho các tiêu đề và đoạn nội dung trên trang web.', '', 'NLc, NLd'),
          u('Bài 15: Tạo màu cho chữ và nền', 'Nêu cú pháp thuộc tính color, background-color, hệ màu tên tiếng Anh, mã HEX, RGB và bộ chọn lớp/định danh (.class, #id).', 'Xác định các phần tử chịu tác động bởi bộ chọn lớp, bộ chọn id và bộ chọn con cháu.', 'Thiết kế giao diện trang web hài hòa màu chữ – màu nền đạt độ tương phản đọc rõ.', '', 'NLc, NLd'),
          u('Bài 16: Định dạng khung', 'Nêu mô hình hộp CSS Box Model (content, padding, border, margin) và phân biệt phần tử khối (block) với nội tuyến (inline).', 'Tính toán tổng kích thước chiếm chỗ của phần tử với width, padding, border, margin.', 'Trình bày bố cục thẻ nội dung và thanh menu ngang sử dụng box model và display.', '', 'NLc, NLd'),
          u('Bài 17: Các mức ưu tiên của bộ chọn', 'Nêu thứ tự độ ưu tiên CSS (!important, inline style, #id, .class/:pseudo-class, tên thẻ) và cơ chế kế thừa.', 'Tính toán và xác định màu/cỡ chữ cuối cùng áp dụng khi có nhiều quy tắc CSS xung đột.', 'Tổ chức lại bộ chọn CSS hợp lí tránh xung đột định dạng không mong muốn.', '', 'NLc, NLd'),
          u('Bài 18: Thực hành tổng hợp thiết kế trang web', 'Trình bày quy trình kết hợp HTML5 + CSS xây dựng website hoàn chỉnh gồm nhiều trang liên kết.', 'Hoàn thiện trang chủ, trang nội dung chi tiết, biểu mẫu và thanh điều hướng đồng bộ CSS.', 'Kiểm tra hiển thị trên trình duyệt và sửa lỗi đường dẫn, bố cục khung.', '', 'NLc, NLe'),
        ],
      },
      {
        chapterName: 'Chủ đề 5. Hướng nghiệp với Tin học',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 19: Dịch vụ sửa chữa và bảo trì máy tính', 'Nêu công việc cụ thể của kĩ thuật viên sửa chữa, bảo trì phần cứng – phần mềm máy tính.', 'Phân tích yêu cầu kiến thức phần cứng, hệ điều hành và giải quyết sự cố máy tính.', 'Định hướng rèn luyện tay nghề thực hành tháo lắp và chẩn đoán lỗi.', '', 'NLb'),
          u('Bài 20: Nhóm nghề quản trị thuộc ngành công nghệ thông tin', 'Phân biệt công việc quản trị mạng, bảo mật hệ thống thông tin và quản trị hệ thống CSDL.', 'Phân tích trách nhiệm đảm bảo vận hành thông suốt, an toàn bảo mật của chuyên viên quản trị IT.', 'Liên hệ các chứng chỉ nghề nghiệp và kiến thức nền tảng cần chuẩn bị.', '', 'NLb'),
          u('Bài 21: Hội thảo hướng nghiệp', 'Trình bày phương pháp tìm hiểu thông tin tuyển sinh, nhu cầu thị trường lao động ngành CNTT.', 'So sánh đặc thù các nhóm nghề lập trình, quản trị, thiết kế đồ họa và khoa học dữ liệu.', 'Xây dựng kế hoạch học tập môn Tin học gắn với định hướng nghề nghiệp tương lai.', '', 'NLb'),
        ],
      },
      {
        chapterName: 'Chủ đề 6. Mạng máy tính và Internet – Định hướng chuyên sâu',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 22: Tìm hiểu thiết bị mạng', 'Phân biệt thông số kĩ thuật bộ chuyển mạch, bộ định tuyến và điểm truy cập không dây chuyên dụng.', 'Đọc thông số băng thông, chuẩn Wi-Fi và bảng cổng kết nối thiết bị mạng.', 'Lựa chọn cấu hình thiết bị phù hợp quy mô phòng máy lớn.', '', 'NLa, NLc'),
          u('Bài 23: Đường truyền mạng và ứng dụng', 'Phân biệt cáp xoắn đôi (UTP/STP), cáp quang và truyền dẫn vô tuyến về tốc độ, khoảng cách, chống nhiễu.', 'So sánh ưu nhược điểm cáp quang với cáp đồng trong hạ tầng mạng.', 'Lập phương án chọn loại đường truyền kết nối liên tòa nhà hợp lí.', '', 'NLa, NLc'),
          u('Bài 24: Sơ bộ về thiết kế mạng', 'Nêu các bước khảo sát nhu cầu, phân chia lớp địa chỉ IP và vẽ sơ đồ logic – vật lí hệ thống mạng.', 'Tính số lượng điểm mạng và phân bổ dải IP cho từng phòng ban.', 'Thiết kế sơ đồ mạng cho một trường học nhỏ bảo đảm hiệu năng và bảo mật.', '', 'NLc, NLe'),
        ],
      },
    ],
  },
  'Ngữ văn': {
    10: [
      {
        chapterName: 'Tập 1 (Học kì I). Thần thoại, Sử thi, Thơ ca, Văn bản nghị luận & Sân khấu dân gian',
        semester: 1,
        units: [
          u('Bài 1: Sức hấp dẫn của truyện kể', 'Nhận biết đặc trưng thần thoại và truyện ngắn về nhân vật, cốt truyện, người kể chuyện.', 'Phân tích ý nghĩa chi tiết nghệ thuật, không gian, thời gian và chủ đề truyện kể.', 'Viết văn bản nghị luận phân tích, đánh giá một tác phẩm truyện.', 'So sánh nghệ thuật xây dựng nhân vật giữa hai truyện kể.', 'ĐH, VT'),
          u('Bài 2: Vẻ đẹp của thơ ca', 'Nhận biết thể loại, chủ thể trữ tình, vần, nhịp, đối và biện pháp tu từ trong thơ.', 'Phân tích giá trị thẩm mĩ của hình ảnh, ngôn từ, mạch cảm xúc trong bài thơ.', 'Viết bài văn nghị luận phân tích, đánh giá một bài thơ (ngoài SGK).', '', 'ĐH, VT'),
          u('Bài 3: Nghệ thuật thuyết phục trong văn nghị luận', 'Nhận biết luận đề, luận điểm, lí lẽ và bằng chứng trong văn bản nghị luận.', 'Phân tích cách tổ chức lập luận và nghệ thuật sử dụng ngôn từ tăng sức thuyết phục.', 'Viết bài văn nghị luận xã hội trình bày quan điểm về một vấn đề đời sống.', '', 'ĐH, VT'),
          u('Bài 4: Sức sống của sử thi', 'Nhận biết không gian sử thi, ngôn ngữ trang trọng và phẩm chất người anh hùng sử thi.', 'Phân tích vẻ đẹp hình tượng nhân vật anh hùng sử thi và khát vọng cộng đồng.', 'Viết báo cáo nghiên cứu về một vấn đề văn học dân gian.', '', 'ĐH, VT'),
          u('Bài 5: Tích trò sân khấu dân gian', 'Nhận biết đặc trưng kịch bản chèo, tuồng cổ về nhân vật, tích trò và chỉ dẫn sân khấu.', 'Phân tích xung đột kịch, tiếng cười phê phán và giá trị nhân văn trong tích trò dân gian.', 'Viết bản nội quy hoặc hướng dẫn nơi công cộng đúng quy cách.', '', 'ĐH, NN'),
        ],
      },
      {
        chapterName: 'Tập 2 (Học kì II). Thơ văn Nguyễn Trãi, Truyện ngắn, Văn bản thông tin & Nghị luận',
        semester: 2,
        units: [
          u('Bài 6: Nguyễn Trãi – “Dành còn để trợ dân này”', 'Nhận biết hoàn cảnh sáng tác, tư tưởng nhân nghĩa và thể thơ Nôm Đường luật Nguyễn Trãi.', 'Phân tích nghệ thuật lập luận chính luận (Bình Ngô đại cáo) hoặc vẻ đẹp tâm hồn trong thơ Nôm.', 'Viết văn bản nghị luận về một vấn đề xã hội gắn với trách nhiệm công dân.', '', 'ĐH, VT'),
          u('Bài 7: Quyền năng của người kể chuyện', 'Nhận biết ngôi kể, điểm nhìn trần thuật và lời người kể – lời nhân vật trong truyện hiện đại.', 'Phân tích tác dụng sự dịch chuyển điểm nhìn trong việc khắc họa tâm lí nhân vật.', 'Viết bài văn phân tích, đánh giá một tác phẩm truyện ngắn đương đại.', '', 'ĐH, VT'),
          u('Bài 8: Thế giới đa dạng của thông tin', 'Nhận biết các yếu tố phi ngôn ngữ (biểu đồ, sơ đồ), cách đưa tin và thái độ người viết trong văn bản thông tin.', 'Phân tích tính khách quan, độ tin cậy của thông tin và tác dụng phương tiện trực quan.', 'Viết bản nội quy hoặc văn bản giới thiệu di sản văn hóa địa phương.', '', 'ĐH, NN'),
          u('Bài 9: Hành trang cuộc sống', 'Nhận biết mục đích, bố cục và luận điểm trong văn bản nghị luận về định hướng cuộc sống.', 'Đánh giá lập luận và kết nối thông điệp văn bản với lựa chọn cá nhân.', 'Viết bài luận thuyết phục người khác từ bỏ một thói quen hay quan niệm phiến diện.', '', 'ĐH, VT'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Tập 1 (Học kì I). Truyện ngắn, Thơ trữ tình, Trào phúng & Văn bản nghị luận',
        semester: 1,
        units: [
          u('Bài 1: Câu chuyện và điểm nhìn trong truyện ngắn', 'Nhận biết điểm nhìn bên ngoài/bên trong, sự kiện và diễn biến tâm lí nhân vật truyện ngắn.', 'Phân tích nghệ thuật trần thuật và chiều sâu nhân đạo qua sự thay đổi điểm nhìn.', 'Viết văn bản nghị luận về một tác phẩm truyện (những đặc điểm trong cách kể của tác giả).', '', 'ĐH, VT'),
          u('Bài 2: Thơ trữ tình', 'Nhận biết cấu tứ, hình ảnh mang tính tượng trưng và nhịp điệu trong thơ trữ tình hiện đại.', 'Phân tích hiệu quả thẩm mĩ của cấu tứ và yếu tố tượng trưng trong bài thơ.', 'Viết bài văn nghị luận về một tác phẩm thơ (cấu tứ và hình ảnh).', '', 'ĐH, VT'),
          u('Bài 3: Trào phúng trong thơ văn', 'Nhận biết đối tượng trào phúng, giọng điệu châm biếm và thủ pháp phóng đại, nghịch lí.', 'Phân tích giá trị hiện thực và ý nghĩa phê phán sâu cay trong thơ trào phúng.', 'Viết bài văn nghị luận phân tích tác phẩm văn học trào phúng.', '', 'ĐH, VT'),
          u('Bài 4: Khác biệt và gần gũi', 'Nhận biết cấu trúc bài văn bản nghị luận xã hội/văn học và nghệ thuật sử dụng lí lẽ sắc sảo.', 'Phân tích mối quan hệ giữa bằng chứng và luận điểm trong văn bản nghị luận.', 'Viết bài văn nghị luận về một vấn đề xã hội (con người với môi trường tự nhiên/khác biệt văn hóa).', '', 'ĐH, VT'),
          u('Bài 5: Bản sắc trong văn hóa', 'Nhận biết bố cục văn bản thông tin tổng hợp và sự kết hợp yếu tố thuyết minh với miêu tả/tự sự.', 'Đánh giá ý nghĩa văn hóa được truyền tải qua văn bản thông tin đa phương tiện.', 'Viết báo cáo kết quả nghiên cứu về một vấn đề văn hóa – xã hội.', '', 'ĐH, NN'),
        ],
      },
      {
        chapterName: 'Tập 2 (Học kì II). Nguyễn Du, Nghệ thuật viết, Bi kịch & Nghị luận lựa chọn',
        semester: 2,
        units: [
          u('Bài 6: Nguyễn Du – “Những điều trông thấy mà đau đớn lòng”', 'Nhận biết đặc trưng thể thơ lục bát Truyện Kiều, thơ chữ Hán Nguyễn Du và chủ nghĩa nhân đạo.', 'Phân tích nghệ thuật tả cảnh ngụ tình, miêu tả nội tâm nhân vật bậc thầy của Nguyễn Du.', 'Viết bài văn giới thiệu đánh giá nội dung và nghệ thuật một đoạn trích truyện thơ/Truyện Kiều.', '', 'ĐH, VT'),
          u('Bài 7: Nhà văn và trang viết', 'Nhận biết yếu tố tự sự/trữ tình trong tùy bút, tản văn và quan niệm sáng tác văn học.', 'Phân tích cái tôi tác giả trong tùy bút, tản văn và chiều sâu triết lí nghệ thuật.', 'Viết bài nghị luận phân tích giá trị nghệ thuật và thông điệp của một bài thơ/tản văn.', '', 'ĐH, VT'),
          u('Bài 8: Trải nghiệm chiều sâu', 'Nhận biết cấu trúc văn bản kịch (bi kịch), xung đột kịch, lời thoại và hành động kịch.', 'Phân tích bi kịch nhân vật và tư tưởng nhân văn đặt ra từ xung đột kịch.', 'Viết bài thuyết minh có lồng ghép các yếu tố miêu tả, tự sự, biểu cảm, nghị luận.', '', 'ĐH, VT'),
          u('Bài 9: Lựa chọn và hành động', 'Nhận biết cách đặt vấn đề, lập luận phản bác và đề xuất giải pháp trong văn bản nghị luận.', 'Phân tích sức thuyết phục của các dẫn chứng và góc nhìn phản biện.', 'Viết bài nghị luận về một hiện tượng đời sống hoặc tác phẩm văn học đặt ra lựa chọn sống.', '', 'ĐH, VT'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Tập 1 (Học kì I). Tiểu thuyết, Thơ hiện đại, Nghị luận, Truyền kì & Hài kịch',
        semester: 1,
        units: [
          u('Bài 1: Khả năng lớn lao của tiểu thuyết', 'Nhận biết đặc điểm tiểu thuyết hiện đại, giọng điệu châm biếm/bi tráng và điểm nhìn đa chiều.', 'Phân tích nghệ thuật xây dựng nhân vật, tình huống và ngôn ngữ tiểu thuyết.', 'Viết bài văn nghị luận so sánh, đánh giá hai tác phẩm truyện.', 'Phân tích tính hiện đại trong cách tổ chức trần thuật tiểu thuyết.', 'ĐH, VT'),
          u('Bài 2: Những thế giới thơ', 'Nhận biết phong cách cổ điển, lãng mạn và yếu tố siêu thực trong thơ hiện đại Việt Nam và thế giới.', 'Phân tích hình tượng, biểu tượng nghệ thuật và sự cách tân ngôn ngữ thơ.', 'Viết bài văn nghị luận so sánh, đánh giá hai tác phẩm thơ.', '', 'ĐH, VT'),
          u('Bài 3: Lập luận trong văn bản nghị luận', 'Nhận biết hệ thống luận điểm, thao tác lập luận bác bỏ/phân tích và phong cách ngôn ngữ chính luận.', 'Đánh giá tính logic của chuỗi suy luận và hiệu quả diễn đạt trong văn bản nghị luận.', 'Viết bài văn nghị luận về một vấn đề có liên quan đến tuổi trẻ hiện đại.', '', 'ĐH, VT'),
          u('Bài 4: Yếu tố kì ảo trong truyện kể', 'Nhận biết đặc trưng cốt truyện truyền kì, yếu tố kì ảo đan xen hiện thực và ý nghĩa ngụ ý.', 'Phân tích vai trò của chi tiết kì ảo trong phản ánh hiện thực và bộc lộ khát vọng nhân sinh.', 'Viết bài phát biểu trong lễ phát động một phong trào hoặc hoạt động xã hội.', '', 'ĐH, VT'),
          u('Bài 5: Tiếng cười của hài kịch', 'Nhận biết xung đột hài kịch, các thủ pháp gây cười (phóng đại, hiểu lầm, tự lột mặt nạ) và nhân vật trào phúng.', 'Phân tích tiếng cười phê phán thói hư tật xấu xã hội qua lời thoại và hành động hài kịch.', 'Viết thư trao đổi công việc hoặc trao đổi một vấn đề đáng quan tâm.', '', 'ĐH, VT'),
        ],
      },
      {
        chapterName: 'Tập 2 (Học kì II). Phóng sự – Nhật kí, Văn học – Lịch sử, Thế giới số & Nghệ thuật',
        semester: 2,
        units: [
          u('Bài 6: Hồ Chí Minh – “Văn hóa soi đường cho quốc dân đi”', 'Nhận biết phong cách chính luận, truyện – kí và thơ Hồ Chí Minh.', 'Phân tích nghệ thuật lập luận đanh thép trong văn chính luận hoặc vẻ đẹp tâm hồn trong thơ Người.', 'Viết báo cáo kết quả của bài tập dự án hay nghiên cứu về một vấn đề xã hội/văn học.', '', 'ĐH, VT'),
          u('Bài 7: Sự thật trong tác phẩm kí', 'Nhận biết đặc điểm phóng sự, nhật kí, hồi kí về tính xác thực và góc nhìn chứng nhân.', 'Phân tích sự kết hợp giữa dữ kiện lịch sử – đời sống với cảm xúc và đánh giá cá nhân.', 'Viết bài nghị luận về vai trò của văn học đối với đời sống tinh thần con người.', '', 'ĐH, VT'),
          u('Bài 8: Dữ liệu trong văn bản thông tin', 'Nhận biết tính cập nhật, minh bạch của dữ liệu và quan điểm người viết trong văn bản thông tin thời đại số.', 'Đánh giá tác động của dữ liệu đa phương tiện và kĩ năng phản biện trước thông tin mạng.', 'Viết văn bản quảng cáo hoặc tờ rơi về một sản phẩm/hoạt động cộng đồng.', '', 'ĐH, NN'),
          u('Bài 9: Văn học và cuộc đời', 'Nhận biết thông điệp nhân bản, quy luật sáng tạo nghệ thuật và vai trò tiếp nhận của bạn đọc.', 'Tổng kết giá trị văn học qua chiều dài lịch sử và sự đồng sáng tạo của người đọc hôm nay.', 'Viết bài nghị luận bàn về sứ mệnh của văn chương và thái độ sống của thế hệ trẻ.', '', 'ĐH, VT'),
        ],
      },
    ],
  },
  'Tiếng Anh': {
    10: [
      {
        chapterName: 'Học kì I — Global Success 10 (Units 1–5)',
        semester: 1,
        units: [
          u('Unit 1: Family Life', 'Nhận biết từ vựng chia sẻ việc nhà, quy tắc phát âm phụ âm đôi /br/-/kr/-/tr/ và thì Hiện tại đơn vs Hiện tại tiếp diễn.', 'Phân biệt trạng thái động từ (stative verbs) và đọc hiểu bài viết về lợi ích làm việc nhà.', 'Viết đoạn văn về thói quen sinh hoạt của gia đình dùng đúng thì và collocation.', '', 'NN, Đ'),
          u('Unit 2: Humans and the Environment', 'Nhận biết từ vựng sống xanh, cấu trúc will vs be going to và câu bị động (Passive Voice).', 'Chuyển đổi câu chủ động sang câu bị động và đọc hiểu bài viết về dấu chân carbon.', 'Viết đoạn văn đề xuất cách cải thiện môi trường trường học.', '', 'NN, Đ'),
          u('Unit 3: Music', 'Nhận biết từ vựng chủ đề âm nhạc, liên từ câu ghép (and, or, but, so) và cấu trúc to-infinitive / bare infinitive.', 'Hoàn thành câu ghép và đọc hiểu tiểu sử nhạc sĩ/lễ hội âm nhạc.', 'Viết blog chia sẻ trải nghiệm sự kiện âm nhạc.', '', 'NN, V'),
          u('Unit 4: For a Better Community', 'Nhận biết tính từ đuôi -ed/-ing, từ vựng tình nguyện và thì Quá khứ đơn vs Quá khứ tiếp diễn với when/while.', 'Kết hợp câu dùng when/while và đọc hiểu dự án tình nguyện cộng đồng.', 'Viết đơn xin tham gia hoạt động tình nguyện (Application letter).', '', 'NN, V'),
          u('Unit 5: Inventions', 'Nhận biết trọng âm danh từ 3 âm tiết, thì Hiện tại hoàn thành và danh động từ (Gerunds)/to-infinitives làm chủ ngữ/tân ngữ.', 'Phân biệt công dụng phát minh AI/Internet qua bài đọc điền khuyết.', 'Viết đoạn văn nêu lợi ích của một phát minh công nghệ hiện đại.', '', 'NN, V'),
        ],
      },
      {
        chapterName: 'Học kì II — Global Success 10 (Units 6–10)',
        semester: 2,
        units: [
          u('Unit 6: Gender Equality', 'Nhận biết từ vựng bình đẳng giới, câu bị động với động từ khuyết thiếu (Modal + be + Vp2).', 'Biến đổi câu bị động động từ khuyết thiếu và đọc hiểu về nghề nghiệp cho phụ nữ.', 'Viết đoạn văn bày tỏ quan điểm về bình đẳng cơ hội nghề nghiệp.', '', 'NN, Đ'),
          u('Unit 7: Viet Nam and International Organisations', 'Nhận biết từ vựng các tổ chức quốc tế (UN, UNICEF, WHO, WTO) và cấu trúc so sánh hơn – so sánh nhất.', 'Sử dụng đúng dạng so sánh tính từ/trạng từ và đọc hiểu vai trò Việt Nam trong tổ chức quốc tế.', 'Viết đoạn văn về lợi ích của Việt Nam khi tham gia tổ chức quốc tế.', '', 'NN, V'),
          u('Unit 8: New Ways to Learn', 'Nhận biết từ vựng học tập trực tuyến/kết hợp và mệnh đề quan hệ xác định, không xác định (who, whom, which, whose, that).', 'Kết hợp hai câu sử dụng mệnh đề quan hệ đúng dấu phẩy và đọc hiểu blended learning.', 'Viết đoạn văn nêu lợi ích học tập qua thiết bị điện tử thông minh.', '', 'NN, Đ'),
          u('Unit 9: Protecting the Environment', 'Nhận biết trọng âm, từ vựng bảo tồn thiên nhiên và câu tường thuật (Reported Speech: statements & questions).', 'Chuyển đổi câu trực tiếp sang câu gián tiếp thay đổi thì/trạng từ chỉ thời gian nơi chốn.', 'Viết đoạn văn kêu gọi bảo vệ động vật hoang dã.', '', 'NN, V'),
          u('Unit 10: Ecotourism', 'Nhận biết từ vựng du lịch sinh thái, câu điều kiện loại 1 và câu điều kiện loại 2.', 'Sử dụng đúng cấu trúc điều kiện loại 1/2 và đọc hiểu quảng bá du lịch có trách nhiệm.', 'Viết bài quảng cáo hoặc đoạn văn hướng dẫn du lịch sinh thái.', '', 'NN, V'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Học kì I — Global Success 11 (Units 1–5)',
        semester: 1,
        units: [
          u('Unit 1: A Long and Healthy Life', 'Nhận biết từ vựng sức khỏe – tuổi thọ, phát âm nối âm và thì Quá khứ đơn vs Hiện tại hoàn thành.', 'Phân biệt mốc thời gian xác định quá khứ với kinh nghiệm/kết quả đến hiện tại.', 'Viết tin nhắn ngắn mời tham gia câu lạc bộ thể thao/sống khỏe.', '', 'NN, Đ'),
          u('Unit 2: The Generation Gap', 'Nhận biết từ vựng khoảng cách thế hệ và động từ khuyết thiếu diễn tả bổn phận (must, have to, should, ought to).', 'Phân biệt must và have to theo ngữ cảnh chủ quan/khách quan trong gia đình.', 'Viết bài luận ngắn về giới hạn thời gian sử dụng thiết bị điện tử của thanh thiếu niên.', '', 'NN, V'),
          u('Unit 3: Cities of the Future', 'Nhận biết từ vựng đô thị thông minh – bền vững, động từ trạng thái (stative verbs) và động từ nối (linking verbs).', 'Phân biệt hành động với trạng thái của động từ (look, feel, smell, think) và đọc hiểu smart city.', 'Viết bài văn ngắn trình bày ưu nhược điểm của cuộc sống ở thành phố thông minh.', '', 'NN, V'),
          u('Unit 4: ASEAN and Viet Nam', 'Nhận biết từ vựng hợp tác ASEAN và cấu trúc Danh động từ (Gerund) làm chủ ngữ, tân ngữ sau giới từ.', 'Kết hợp câu dùng danh động từ và đọc hiểu chương trình giao lưu thanh niên ASEAN.', 'Viết bản đề xuất dự án giao lưu văn hóa ASEAN.', '', 'NN, Đ'),
          u('Unit 5: Global Warming', 'Nhận biết từ vựng biến đổi khí hậu và Mệnh đề phân từ hiện tại (V-ing) vs quá khứ phân từ (Vp2).', 'Rút gọn mệnh đề dùng hiện tại phân từ/quá khứ phân từ và đọc hiểu hiệu ứng nhà kính.', 'Viết tờ rơi (leaflet) kêu gọi giảm khí thải bảo vệ Trái Đất.', '', 'NN, V'),
        ],
      },
      {
        chapterName: 'Học kì II — Global Success 11 (Units 6–10)',
        semester: 2,
        units: [
          u('Unit 6: Preserving Our Heritage', 'Nhận biết từ vựng di sản văn hóa/thiên nhiên và Mệnh đề to-infinitive diễn đạt mục đích hoặc sau số thứ tự (the first/last to V).', 'Viết lại câu sử dụng to-infinitive clause và đọc hiểu công tác bảo tồn di sản Tràng An/Hội An.', 'Viết tờ rơi giới thiệu giải pháp bảo tồn di sản địa phương.', '', 'NN, V'),
          u('Unit 7: Education Options for School-Leavers', 'Nhận biết từ vựng hướng nghiệp/học nghề/đại học và Phân từ hoàn thành (Having + Vp2) cùng Danh động từ hoàn thành (Having + Vp2).', 'Phân biệt thì hoàn thành phân từ (diễn tả hành động xảy ra trước) và đọc hiểu chọn ngành nghề.', 'Viết thư hỏi thông tin khóa học nghề hoặc tuyển sinh đại học.', '', 'NN, V'),
          u('Unit 8: Becoming Independent', 'Nhận biết từ vựng tự lập – quản lí thời gian/tài chính và Câu chẻ (Cleft sentences: It is/was ... that/who ...).', 'Nhấn mạnh chủ ngữ/tân ngữ/trạng ngữ bằng câu chẻ It is ... that ... và đọc hiểu kĩ năng tự lập.', 'Viết bài văn trình bày các bước rèn luyện tính tự lập.', '', 'NN, Đ'),
          u('Unit 9: Social Issues', 'Nhận biết từ vựng các vấn đề xã hội (bắt nạt học đường, áp lực đồng trang lứa) và Liên từ chỉ sự tương phản/lí do/kết quả (Although/Despite, Because/Because of).', 'Chuyển đổi qua lại giữa mệnh đề trạng ngữ và cụm danh từ với despite/in spite of/because of.', 'Viết bài đề xuất biện pháp phòng chống bạo lực/áp lực mạng cho học sinh.', '', 'NN, V'),
          u('Unit 10: The Ecosystems', 'Nhận biết từ vựng hệ sinh thái – đa dạng sinh học và Danh từ ghép (Compound nouns).', 'Kết hợp danh từ ghép đúng nghĩa và đọc hiểu bảo vệ hệ sinh thái rừng/biển.', 'Viết bài luận nêu tầm quan trọng và biện pháp bảo vệ hệ sinh thái địa phương.', '', 'NN, V'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Học kì I — Global Success 12 (Units 1–5)',
        semester: 1,
        units: [
          u('Unit 1: Life Stories We Admire', 'Nhận biết từ vựng danh nhân/nghị lực sống và phối hợp thì Quá khứ đơn với Quá khứ tiếp diễn.', 'Phân biệt hành động đang diễn ra và hành động xen vào trong quá khứ; đọc hiểu tiểu sử nhân vật truyền cảm hứng.', 'Viết bài tiểu sử ngắn (biography) 150–180 từ mạch lạc.', '', 'NN, V'),
          u('Unit 2: A Multicultural World', 'Nhận biết từ vựng giao thoa văn hóa và cách sử dụng mạo từ (a/an/the/zero article).', 'Điền đúng mạo từ trước danh từ riêng, địa danh, nhạc cụ, dân tộc và đọc hiểu sốc văn hóa.', 'Viết bài luận nêu lợi ích tích cực của môi trường đa văn hóa.', '', 'NN, Đ'),
          u('Unit 3: Green Living', 'Nhận biết từ vựng lối sống xanh, cụm động từ có giới từ (phrasal verbs) và mệnh đề quan hệ thay thế cả mệnh đề (, which ...).', 'Kết hợp hai câu dùng ", which" nhận xét cả vế trước và phân biệt nghĩa cụm động từ chủ đề môi trường.', 'Viết báo cáo giải pháp giảm rác thải nhựa trường học.', '', 'NN, V'),
          u('Unit 4: Urbanisation', 'Nhận biết từ vựng đô thị hóa, thì Hiện tại hoàn thành và cấu trúc so sánh kép (The more ..., the more ... / more and more).', 'Hoàn thành câu với cấu trúc so sánh tăng tiến và đọc hiểu thách thức tại các siêu đô thị.', 'Viết bài mô tả biểu đồ xu hướng tỉ lệ dân thành thị.', '', 'NN, Đ'),
          u('Unit 5: The World of Work', 'Nhận biết từ vựng tuyển dụng, kĩ năng nghề nghiệp và câu đơn, câu ghép, câu phức.', 'Nối câu bằng liên từ nhượng bộ/điều kiện/mục đích tạo câu phức chuẩn xác.', 'Viết thư xin việc bán thời gian (Job application letter) chuyên nghiệp.', '', 'NN, V'),
        ],
      },
      {
        chapterName: 'Học kì II — Global Success 12 (Units 6–10)',
        semester: 2,
        units: [
          u('Unit 6: Artificial Intelligence', 'Nhận biết từ vựng AI – robot – tự động hóa và cấu trúc Thể sai khiến chủ động/bị động (have/get something done, have someone do).', 'Chuyển đổi cấu trúc nhờ/thuê làm gì (active & passive causatives) và đọc hiểu ứng dụng AI.', 'Viết bài luận bàn về cơ hội và rủi ro của AI trong giáo dục/đời sống.', '', 'NN, V'),
          u('Unit 7: The World of Mass Media', 'Nhận biết từ vựng truyền thông đại chúng – mạng xã hội – kiểm chứng tin và Mệnh đề trạng ngữ chỉ cách thức/kết quả (so/such ... that, as if/as though).', 'Kết hợp câu dùng so/such ... that và đọc hiểu phân biệt tin thật – tin giả.', 'Viết đoạn mô tả biểu đồ thói quen tiếp cận tin tức của giới trẻ.', '', 'NN, Đ'),
          u('Unit 8: Wildlife Conservation', 'Nhận biết từ vựng bảo tồn động vật quý hiếm và Mệnh đề trạng ngữ chỉ điều kiện/so sánh (provided that, unless, than).', 'Biến đổi câu điều kiện nâng cao và đọc hiểu sách Đỏ bảo tồn thiên nhiên.', 'Viết bài luận giải pháp bảo vệ loài nguy cấp.', '', 'NN, V'),
          u('Unit 9: Career Paths', 'Nhận biết từ vựng định hướng nghề nghiệp, cụm động từ 3 thành phần (look forward to, keep up with, put up with) và cụm từ nối.', 'Chọn đúng cụm động từ 3 từ hợp ngữ cảnh trong bài đọc/cloze test.', 'Viết hồ sơ xin việc (CV) ngắn hoặc bài luận chọn nghề nghiệp tương lai.', '', 'NN, Đ'),
          u('Unit 10: Lifelong Learning', 'Nhận biết từ vựng học tập suốt đời và Câu tường thuật câu mệnh lệnh, lời khuyên, đề nghị (advise/ask/encourage/offer/suggest).', 'Chuyển đổi câu gián tiếp với động từ tường thuật đặc biệt và đọc hiểu kĩ năng tự học.', 'Viết tờ rơi khuyến khích văn hóa đọc và học tập suốt đời.', '', 'NN, V'),
        ],
      },
    ],
  },
  'Lịch sử': {
    10: [
      {
        chapterName: 'Chủ đề 1. Lịch sử và Sử học',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Hiện thực lịch sử và lịch sử được con người nhận thức', 'Phân biệt hiện thực lịch sử (khách quan, duy nhất) với lịch sử được con người nhận thức (chủ quan, đa dạng).', 'Giải thích vì sao có nhiều cách nhìn nhận khác nhau về cùng một sự kiện lịch sử.', 'Đánh giá độ tin cậy của sử liệu gốc và sử liệu thứ cấp.', '', 'LS1, LS2'),
          u('Bài 2: Tri thức lịch sử và cuộc sống', 'Nêu được vai trò của tri thức lịch sử, nguồn sử liệu và phương pháp học tập, khám phá lịch sử.', 'Phân biệt nguồn sử liệu chữ viết, hiện vật, truyền miệng trong nghiên cứu quá khứ.', 'Vận dụng tri thức lịch sử giải thích tên phố, di tích lịch sử tại địa phương.', '', 'LS1, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 2. Vai trò của Sử học',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 3: Vai trò của Sử học', 'Nêu mối quan hệ giữa Sử học với bảo tồn di sản văn hóa, di sản thiên nhiên và phát triển du lịch bền vững.', 'Phân tích tác động qua lại giữa bảo tồn di tích với phát triển kinh tế du lịch.', 'Đề xuất ý tưởng quảng bá một di sản văn hóa Việt Nam gắn với du lịch có trách nhiệm.', '', 'LS1, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 3. Một số nền văn minh thế giới thời cổ – trung đại',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 4: Khái niệm văn minh. Một số nền văn minh phương Đông thời cổ – trung đại', 'Phân biệt khái niệm văn hóa – văn minh; nêu thành tựu tiêu biểu của văn minh Ai Cập, Trung Hoa, Ấn Độ cổ – trung đại.', 'Giải thích cơ sở tự nhiên (lưu vực các dòng sông lớn) và đóng góp của chữ viết, toán học, kiến trúc phương Đông.', 'Đánh giá ảnh hưởng của văn minh Trung Hoa, Ấn Độ đối với khu vực Đông Nam Á.', '', 'LS1, LS2'),
          u('Bài 5: Một số nền văn minh phương Tây thời cổ – trung đại', 'Nêu thành tựu tiêu biểu của văn minh Hy Lạp – La Mã cổ đại và văn minh thời Phục hưng.', 'Giải thích ý nghĩa tư tưởng nhân văn Phục hưng và giá trị dân chủ/luật pháp Hy Lạp – La Mã.', 'Liên hệ ảnh hưởng chữ cái Latinh, lịch, định lí khoa học cổ đại với thế giới ngày nay.', '', 'LS1, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 4. Các cuộc cách mạng công nghiệp trong lịch sử thế giới',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 6: Các cuộc cách mạng công nghiệp thời cận đại', 'Nêu bối cảnh, thành tựu tiêu biểu của Cách mạng công nghiệp lần 1 (động cơ hơi nước) và lần 2 (điện khí hóa, dây chuyền).', 'Phân tích tác động hai mặt của hai cuộc cách mạng công nghiệp tới năng suất lao động và xã hội tư bản.', 'Đánh giá sự thay đổi đời sống con người do điện năng và động cơ đốt trong mang lại.', '', 'LS1, LS2'),
          u('Bài 7: Các cuộc cách mạng công nghiệp thời hiện đại', 'Nêu thành tựu của Cách mạng công nghiệp lần 3 (máy tính, tự động hóa) và lần 4 (AI, IoT, Big Data).', 'So sánh đặc trưng cốt lõi giữa CMCN lần thứ ba và CMCN lần thứ tư.', 'Phân tích cơ hội, thách thức của chuyển đổi số đối với học sinh Việt Nam hiện nay.', '', 'LS1, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 5. Văn minh Đông Nam Á thời cổ – trung đại',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 8: Hành trình phát triển và thành tựu của văn minh Đông Nam Á thời cổ – trung đại', 'Nêu các giai đoạn hình thành, phát triển và thành tựu tiêu biểu (chữ viết, kiến trúc Angkor, Pagan, Tháp Chăm, tôn giáo).', 'Giải thích sự giao thoa bản sắc bản địa với ảnh hưởng văn minh Ấn Độ – Trung Hoa.', 'Nêu giải pháp bảo tồn giá trị văn hóa truyền thống Đông Nam Á trong hội nhập.', '', 'LS1, LS2'),
        ],
      },
      {
        chapterName: 'Chủ đề 6. Một số nền văn minh trên đất nước Việt Nam (trước năm 1858)',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 9: Một số nền văn minh cổ trên đất nước Việt Nam', 'Nêu cơ sở hình thành và thành tựu tiêu biểu của văn minh Văn Lang – Âu Lạc (Đông Sơn), Chăm-pa và Phù Nam (Óc Eo).', 'Phân tích ý nghĩa trống đồng Đông Sơn, tháp Chăm và cảng thị Óc Eo trong lịch sử dân tộc.', 'Liên hệ truyền thống dựng nước sớm từ thời đại Hùng Vương.', '', 'LS1, LS2'),
          u('Bài 10: Văn minh Đại Việt', 'Nêu khái niệm, các giai đoạn phát triển và thành tựu rực rỡ văn minh Đại Việt trên các lĩnh vực chính trị, kinh tế, văn hóa.', 'Giải thích cội nguồn sức mạnh giúp văn minh Đại Việt phát triển rực rỡ thời Lý – Trần – Lê sơ.', 'Đánh giá trách nhiệm giữ gìn di sản Hán Nôm, Quốc Tử Giám và truyền thống hiếu học.', '', 'LS1, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 7. Cộng đồng các dân tộc Việt Nam',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 11: Các dân tộc trên đất nước Việt Nam', 'Nêu thành phần 54 dân tộc, phân loại theo các ngữ hệ và địa bàn cư trú đặc trưng.', 'Giải thích đặc điểm cư trú xen kẽ giữa các dân tộc ở miền núi, trung du và đồng bằng.', 'Tôn trọng sự đa dạng ngôn ngữ, văn hóa của 54 dân tộc anh em.', '', 'LS1'),
          u('Bài 12: Khái quát về đời sống vật chất và tinh thần của cộng đồng các dân tộc Việt Nam', 'Nêu nét đặc trưng trong hoạt động kinh tế (trồng lúa nước, nương rẫy), nhà ở, trang phục, lễ hội, tín ngưỡng.', 'Phân tích sự thống nhất trong đa dạng của đời sống văn hóa các dân tộc Việt Nam.', 'Đề xuất cách bảo tồn bản sắc văn hóa dân tộc thiểu số gắn với phát triển bền vững.', '', 'LS1, LS3'),
          u('Bài 13: Khối đại đoàn kết dân tộc trong lịch sử Việt Nam', 'Trình bày truyền thống đoàn kết qua các cuộc kháng chiến chống ngoại xâm và chính sách dân tộc hiện nay.', 'Phân tích vai trò quyết định của khối đại đoàn kết dân tộc đối với thắng lợi lịch sử Việt Nam.', 'Liên hệ vai trò thế hệ trẻ củng cố tinh thần đoàn kết quốc gia.', '', 'LS2, LS3'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chủ đề 1. Cách mạng tư sản và sự phát triển của chủ nghĩa tư bản',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Một số vấn đề chung về cách mạng tư sản', 'Nêu tiền đề kinh tế – xã hội – tư tưởng, mục tiêu, động lực và kết quả chung các cuộc cách mạng tư sản Anh, Bắc Mĩ, Pháp.', 'So sánh đặc điểm, nhiệm vụ dân tộc – dân chủ của các cuộc cách mạng tư sản tiêu biểu.', 'Đánh giá ý nghĩa tiến bộ và hạn chế lịch sử của Tuyên ngôn Độc lập Mĩ, Nhân quyền – Dân quyền Pháp.', '', 'LS1, LS2'),
          u('Bài 2: Sự xác lập và phát triển của chủ nghĩa tư bản', 'Nêu quá trình chuyển biến từ tự do cạnh tranh sang độc quyền và khái niệm chủ nghĩa tư bản hiện đại.', 'Phân tích nguyên nhân khủng hoảng, tiềm năng thích nghi và giới hạn bản chất của CNTB hiện đại.', 'Đánh giá xu hướng phát triển khoa học – công nghệ của các nền kinh tế tư bản lớn.', '', 'LS1, LS2'),
        ],
      },
      {
        chapterName: 'Chủ đề 2. Chủ nghĩa xã hội từ năm 1917 đến nay',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 3: Sự hình thành Liên bang Cộng hòa xã hội chủ nghĩa Xô viết', 'Nêu sự ra đời chính quyền Xô viết (1917) và quá trình thành lập Liên bang Xô viết (1922).', 'Phân tích ý nghĩa lịch sử sự thành lập Liên Xô đối với phong trào cách mạng thế giới.', 'Đánh giá nguyên tắc bình đẳng, tự quyết của các nước cộng hòa Xô viết.', '', 'LS1, LS2'),
          u('Bài 4: Sự phát triển của chủ nghĩa xã hội từ sau Chiến tranh thế giới thứ hai đến nay', 'Nêu sự mở rộng hệ thống XHCN ở Đông Âu, châu Á (Trung Quốc, Việt Nam), Mĩ Latinh (Cuba) và công cuộc cải cách – đổi mới.', 'Giải thích nguyên nhân sụp đổ mô hình XHCN ở Liên Xô – Đông Âu (1991) và thành tựu cải cách của Trung Quốc, Việt Nam.', 'Rút ra bài học kinh nghiệm từ sự thành công công cuộc Đổi mới định hướng XHCN.', '', 'LS2, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 3. Quá trình giành độc lập dân tộc của các quốc gia Đông Nam Á',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 5: Quá trình xâm lược và cai trị của chủ nghĩa thực dân ở Đông Nam Á', 'Nêu quá trình xâm lược của thực dân phương Tây tại Đông Nam Á hải đảo và lục địa cùng chính sách cai trị, chia để trị.', 'Phân tích tác động chính sách khai thác thuộc địa tới kinh tế – xã hội các nước Đông Nam Á.', 'Giải thích nguyên nhân Xiêm giữ được độc lập tương đối qua cải cách Chulalongkorn.', '', 'LS1, LS2'),
          u('Bài 6: Hành trình đi đến độc lập dân tộc ở Đông Nam Á', 'Nêu phong trào đấu tranh giành độc lập qua các giai đoạn và những khó khăn tái thiết đất nước sau độc lập.', 'So sánh con đường giành độc lập ở Việt Nam, Lào, Campuchia, Indonesia, Myanmar, Philippines.', 'Phân tích bài học đoàn kết dân tộc và chiến lược phát triển công nghiệp hóa ở Đông Nam Á.', '', 'LS1, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 4. Chiến tranh bảo vệ Tổ quốc và chiến tranh giải phóng dân tộc trong lịch sử Việt Nam (trước Cách mạng tháng Tám năm 1945)',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 7: Chiến tranh bảo vệ Tổ quốc trong lịch sử Việt Nam', 'Nêu vị trí địa chiến lược Việt Nam và các cuộc kháng chiến thắng lợi (Bạch Đằng, Như Nguyệt, Mông – Nguyên, Rạch Gầm – Xoài Mút, Ngọc Hồi – Đống Đa) và kháng chiến không thành công.', 'Phân tích nguyên nhân thắng lợi (lòng yêu nước, nghệ thuật "lấy ít địch nhiều", vườn không nhà trống) và bài học thất bại.', 'Vận dụng bài học giữ nước, củng cố quốc phòng toàn dân trong bối cảnh mới.', '', 'LS1, LS3'),
          u('Bài 8: Một số cuộc khởi nghĩa và chiến tranh giải phóng trong lịch sử Việt Nam (từ thế kỉ III TCN đến cuối thế kỉ XIX)', 'Nêu diễn biến chính các cuộc khởi nghĩa tiêu biểu chống Bắc thuộc (Hai Bà Trưng, Lý Bí, Khúc Thừa Dụ, Ngô Quyền), khởi nghĩa Lam Sơn và phong trào Tây Sơn.', 'Phân tích đặc điểm phát triển từ khởi nghĩa địa phương thành chiến tranh giải phóng toàn dân.', 'Rút ra bài học "dựa vào dân" và nghệ thuật quân sự của Nguyễn Trãi, Quang Trung.', '', 'LS1, LS2'),
        ],
      },
      {
        chapterName: 'Chủ đề 5. Một số cuộc cải cách lớn trong lịch sử Việt Nam (trước năm 1858)',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 9: Cuộc cải cách của Hồ Quý Ly và Triều Hồ (đầu thế kỉ XV)', 'Nêu bối cảnh cuối Trần và nội dung chính cải cách Hồ Quý Ly (hạn điền, hạn nô, tiền giấy, giáo dục Nôm, thành Tây Đô).', 'Phân tích điểm tiến bộ và hạn chế dẫn tới mất lòng dân của cải cách Hồ Quý Ly.', 'Rút ra bài học về sự đồng thuận xã hội khi tiến hành cải cách.', '', 'LS1, LS2'),
          u('Bài 10: Cuộc cải cách của Lê Thánh Tông (thế kỉ XV)', 'Nêu nội dung cải cách hành chính (13 đạo thừa tuyên, Lục bộ), pháp luật (Quốc triều hình luật), kinh tế (quân điền) và giáo dục khoa cử.', 'Đánh giá tác động cuộc cải cách giúp nhà Lê sơ đạt đỉnh cao thịnh trị toàn diện.', 'Liên hệ bài học xây dựng bộ máy hành chính tinh gọn, thượng tôn pháp luật ngày nay.', '', 'LS1, LS3'),
          u('Bài 11: Cuộc cải cách của Minh Mạng (nửa đầu thế kỉ XIX)', 'Nêu cải cách tổ chức bộ máy trung ương (Nội các, Cơ mật viện) và chia cả nước thành 30 tỉnh, 1 phủ Thừa Thiên.', 'Phân tích ý nghĩa thống nhất đơn vị hành chính cấp tỉnh trực thuộc trung ương của Minh Mạng.', 'Rút ra bài học phân cấp quản lí địa phương hiệu quả và bảo vệ chủ quyền.', '', 'LS1, LS2'),
        ],
      },
      {
        chapterName: 'Chủ đề 6. Lịch sử bảo vệ chủ quyền, các quyền và lợi ích hợp pháp của Việt Nam ở Biển Đông',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 12: Vị trí và tầm quan trọng của Biển Đông', 'Nêu vị trí chiến lược hàng hải, tài nguyên thiên nhiên và tầm quan trọng kinh tế – quốc phòng của Biển Đông.', 'Phân tích vai trò các quần đảo Hoàng Sa, Trường Sa đối với an ninh tuyến giao thương quốc tế và Việt Nam.', 'Đánh giá tiềm năng kinh tế biển xanh trong chiến lược phát triển quốc gia.', '', 'LS1, LS3'),
          u('Bài 13: Việt Nam và Biển Đông', 'Trình bày bằng chứng lịch sử – pháp lí khẳng định chủ quyền Việt Nam đối với Hoàng Sa, Trường Sa từ thời chúa Nguyễn đến nay.', 'Phân tích chủ trương kiên quyết, kiên trì giải quyết tranh chấp Biển Đông bằng biện pháp hòa bình trên cơ sở UNCLOS 1982.', 'Nêu trách nhiệm công dân trẻ trong bảo vệ chủ quyền biển đảo Tổ quốc.', '', 'LS2, LS3'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chủ đề 1. Thế giới trong và sau Chiến tranh lạnh',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Liên hợp quốc', 'Nêu bối cảnh thành lập (Hội nghị I-an-ta, San Francisco 1945), mục tiêu, nguyên tắc hoạt động và các cơ quan chính của Liên hợp quốc.', 'Phân tích vai trò của Liên hợp quốc trong duy trì hòa bình, thúc đẩy phát triển và bảo vệ quyền con người.', 'Liên hệ đóng góp tích cực của Việt Nam tại Hội đồng Bảo an và lực lượng gìn giữ hòa bình LHQ.', '', 'LS1, LS3'),
          u('Bài 2: Trật tự thế giới trong Chiến tranh lạnh', 'Nêu sự hình thành Trật tự hai cực I-an-ta, diễn biến hai giai đoạn Chiến tranh lạnh (đối đầu căng thẳng và xu thế hòa hoãn) và nguyên nhân kết thúc.', 'Phân tích tác động của cục diện hai cực Mĩ – Liên Xô đối với các điểm nóng Đông Nam Á và châu Âu.', 'Đánh giá bài học lịch sử về nguy cơ chạy đua vũ trang.', '', 'LS1, LS2'),
          u('Bài 3: Trật tự thế giới sau Chiến tranh lạnh', 'Nêu xu thế phát triển chính của thế giới sau năm 1991: đa cực, lấy phát triển kinh tế làm trọng tâm, đối thoại hợp tác.', 'Phân tích vai trò các trung tâm quyền lực (Mĩ, Trung Quốc, EU, Nhật Bản, Ấn Độ, Nga) trong cục diện đa cực.', 'Đánh giá thời cơ và thách thức đối với Việt Nam trong bối cảnh thế giới đa cực.', '', 'LS2, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 2. ASEAN: Những chặng đường lịch sử',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 4: Sự ra đời và phát triển của Hiệp hội các quốc gia Đông Nam Á (ASEAN)', 'Nêu bối cảnh thành lập (Tuyên bố Băng Cốc 1967), quá trình mở rộng từ ASEAN 5 thành ASEAN 10 và các chặng đường phát triển.', 'Giải thích ý nghĩa việc Việt Nam gia nhập ASEAN (1995) mở ra bước ngoặt hòa bình, hợp tác khu vực.', 'Phân tích nguyên tắc đồng thuận và không can thiệp công việc nội bộ của ASEAN.', '', 'LS1, LS2'),
          u('Bài 5: Cộng đồng ASEAN: Từ ý tưởng đến hiện thực', 'Nêu 3 trụ cột Cộng đồng ASEAN (Chính trị – An ninh APSC, Kinh tế AEC, Văn hóa – Xã hội ASCC) và triển vọng đến năm 2025/2045.', 'Phân tích cơ hội và thách thức của Cộng đồng ASEAN đối với thị trường lao động và hội nhập Việt Nam.', 'Đề xuất hành động học sinh chuẩn bị năng lực ngoại ngữ, công nghệ làm công dân ASEAN.', '', 'LS2, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 3. Cách mạng tháng Tám năm 1945, chiến tranh giải phóng dân tộc và chiến tranh bảo vệ Tổ quốc trong lịch sử Việt Nam (từ tháng 8 năm 1945 đến nay)',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 6: Cách mạng tháng Tám năm 1945', 'Nêu bối cảnh lịch sử, diễn biến Tổng khởi nghĩa tháng Tám 1945 và sự ra đời nước Việt Nam Dân chủ Cộng hòa.', 'Phân tích nguyên nhân thắng lợi, ý nghĩa lịch sử và nghệ thuật chớp thời cơ "ngàn năm có một".', 'Vận dụng bài học tập hợp lực lượng Mặt trận Việt Minh trong sự nghiệp dựng nước.', '', 'LS1, LS2'),
          u('Bài 7: Cuộc kháng chiến chống thực dân Pháp (1945 – 1954)', 'Nêu đường lối "toàn dân, toàn diện, trường kì, tự lực cánh sinh", các chiến dịch Việt Bắc 1947, Biên giới 1950 và Điện Biên Phủ 1954.', 'Phân tích sự kết hợp giữa đấu tranh quân sự (Điện Biên Phủ) với đấu tranh ngoại giao tại Giơ-ne-vơ.', 'Đánh giá tầm vóc lịch sử thắng lợi Điện Biên Phủ đối với phong trào giải phóng dân tộc thế giới.', '', 'LS1, LS2'),
          u('Bài 8: Cuộc kháng chiến chống Mỹ, cứu nước (1954 – 1975)', 'Trình bày các chiến lược chiến tranh của Mĩ (Đơn phương, Đặc biệt, Cục bộ, Việt Nam hóa) và thắng lợi của quân dân ta từ Đồng khởi đến Chiến dịch Hồ Chí Minh 1975.', 'Phân tích vai trò quyết định của hậu phương miền Bắc XHCN và cuộc Tổng tiến công Mậu Thân 1968, Điện Biên Phủ trên không 1972.', 'Đánh giá nguyên nhân thắng lợi và ý nghĩa lịch sử cuộc kháng chiến chống Mĩ, cứu nước.', '', 'LS1, LS2'),
          u('Bài 9: Cuộc đấu tranh bảo vệ Tổ quốc từ sau tháng 4 năm 1975 đến nay', 'Nêu bối cảnh, diễn biến chính cuộc chiến đấu bảo vệ biên giới Tây Nam (1975–1979), biên giới phía Bắc (1979–1989) và bảo vệ chủ quyền biển đảo.', 'Phân tích ý nghĩa bảo vệ toàn vẹn lãnh thổ và nghĩa vụ quốc tế giúp nhân dân Campuchia thoát khỏi diệt chủng.', 'Rút ra bài học kết hợp xây dựng kinh tế với củng cố quốc phòng – an ninh bảo vệ biên giới, hải đảo.', '', 'LS1, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 4. Công cuộc Đổi mới ở Việt Nam từ năm 1986 đến nay',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 10: Khái quát về công cuộc Đổi mới từ năm 1986 đến nay', 'Nêu hoàn cảnh đất nước trước Đổi mới, nội dung đường lối Đổi mới Đại hội VI (1986) và các giai đoạn phát triển (1986–nay).', 'Phân tích quan điểm đổi mới toàn diện, đồng bộ lấy đổi mới kinh tế làm trọng tâm gắn ổn định chính trị.', 'Giải thích lí do Việt Nam chuyển từ cơ chế bao cấp sang kinh tế thị trường định hướng XHCN.', '', 'LS1, LS2'),
          u('Bài 11: Thành tựu cơ bản và bài học của công cuộc Đổi mới ở Việt Nam từ năm 1986 đến nay', 'Nêu các thành tựu nổi bật về chính trị, kinh tế, xã hội, văn hóa và hội nhập quốc tế từ 1986 đến nay.', 'Phân tích các bài học kinh nghiệm cốt lõi của công cuộc Đổi mới (kiên trì mục tiêu, đổi mới sáng tạo, đặt nhân dân làm trung tâm).', 'Liên hệ vai trò cá nhân trong chuyển đổi số và hội nhập quốc tế hiện nay.', '', 'LS2, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 5. Lịch sử đối ngoại của Việt Nam thời cận – hiện đại',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 12: Hoạt động đối ngoại của Việt Nam trong đấu tranh giành độc lập dân tộc (từ đầu thế kỉ XX đến Cách mạng tháng Tám năm 1945)', 'Nêu hoạt động đối ngoại tiêu biểu của Phan Bội Châu, Phan Châu Trinh và Nguyễn Ái Quốc (tại Pháp, Quốc tế Cộng sản, Liên Xô, Trung Quốc).', 'Phân tích chuyển biến đối ngoại Việt Nam gắn cách mạng trong nước với phong trào giải phóng dân tộc và đồng minh chống phát xít.', 'Đánh giá tầm nhìn quốc tế của Nguyễn Ái Quốc chuẩn bị cho thắng lợi năm 1945.', '', 'LS1, LS2'),
          u('Bài 13: Hoạt động đối ngoại của Việt Nam trong kháng chiến chống Pháp (1945 – 1954) và kháng chiến chống Mỹ (1954 – 1975)', 'Nêu chủ trương ngoại giao 1945–1946 (Sơ bộ 6/3, Tạm ước 14/9), đặt quan hệ XHCN (1950), Hiệp định Giơ-ne-vơ (1954) và Hiệp định Paris (1973).', 'Phân tích nghệ thuật "vừa đánh, vừa đàm" mở cục diện ngoại giao thúc đẩy thắng lợi quân sự tại Paris 1973.', 'Rút ra bài học kiên định nguyên tắc độc lập, tự chủ và sách lược ngoại giao mềm dẻo.', '', 'LS1, LS2'),
          u('Bài 14: Hoạt động đối ngoại của Việt Nam từ năm 1975 đến nay', 'Nêu quá trình phá thế bao vây cấm vận, bình thường hóa quan hệ với Trung Quốc, Hoa Kì, gia nhập ASEAN, WTO và đường lối "ngoại giao cây tre".', 'Phân tích thành tựu đối ngoại đa phương hóa, đa dạng hóa nâng cao vị thế Việt Nam trên trường quốc tế.', 'Liên hệ bài học giữ vững độc lập tự chủ trong hội nhập sâu rộng hiện nay.', '', 'LS2, LS3'),
        ],
      },
      {
        chapterName: 'Chủ đề 6. Hồ Chí Minh trong lịch sử Việt Nam',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 15: Khái quát cuộc đời và sự nghiệp của Hồ Chí Minh', 'Nêu quê hương, gia đình, các mốc chính hành trình tìm đường cứu nước (1911–1941) và sự nghiệp lãnh đạo cách mạng của Hồ Chí Minh.', 'Phân tích bước chuyển từ chủ nghĩa yêu nước đến chủ nghĩa Mác – Lênin năm 1920 của Nguyễn Ái Quốc.', 'Liên hệ tinh thần học tập suốt đời, ý chí vượt khó từ cuộc đời Bác Hồ.', '', 'LS1, LS3'),
          u('Bài 16: Hồ Chí Minh – Anh hùng giải phóng dân tộc', 'Nêu công lao to lớn của Hồ Chí Minh: tìm ra con đường cứu nước đúng đắn, sáng lập Đảng (1930), thành lập Việt Minh, lãnh đạo CMT8 và hai cuộc kháng chiến.', 'Phân tích giá trị tư tưởng đại đoàn kết, xây dựng nhà nước của dân, do dân, vì dân của Hồ Chí Minh.', 'Rút ra bài học vận dụng tư tưởng Hồ Chí Minh trong xây dựng đất nước hiện nay.', '', 'LS1, LS2'),
          u('Bài 17: Dấu ấn Hồ Chí Minh trong lòng nhân dân thế giới và Việt Nam', 'Nêu sự tôn vinh của UNESCO (1987: Anh hùng giải phóng dân tộc và Nhà văn hóa kiệt xuất), tượng đài và các công trình tưởng niệm trên thế giới và Việt Nam.', 'Giải thích vì sao nhân dân tiến bộ thế giới và nhân dân Việt Nam kính trọng sâu sắc Chủ tịch Hồ Chí Minh.', 'Đề xuất việc làm cụ thể học tập và làm theo tư tưởng, đạo đức, phong cách Hồ Chí Minh ở học sinh.', '', 'LS2, LS3'),
        ],
      },
    ],
  },
  'Địa lý': {
    10: [
      {
        chapterName: 'Chương 1. Sử dụng bản đồ',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Môn Địa lí với định hướng nghề nghiệp', 'Nêu đối tượng nghiên cứu địa lí tự nhiên, địa lí kinh tế – xã hội và các ngành nghề gắn với Địa lí.', 'Phân biệt vai trò kiến thức địa lí trong quy hoạch đô thị, du lịch, khí tượng, GIS.', 'Liên hệ định hướng nghề nghiệp gắn với môn Địa lí.', '', 'ĐL1, ĐL3'),
          u('Bài 2: Phương pháp biểu hiện các đối tượng địa lí trên bản đồ', 'Phân biệt 4 phương pháp chính (kí hiệu, đường chuyển động, chấm điểm, khoanh vùng – bản đồ – biểu đồ).', 'Xác định đúng phương pháp biểu hiện phù hợp đối tượng địa lí thực tế trên bản đồ.', 'Đọc thông tin quy mô, hướng di chuyển và phân bố từ bản đồ chuyên đề.', '', 'ĐL2'),
          u('Bài 3: Sử dụng bản đồ trong học tập và đời sống, một số ứng dụng của GPS và bản đồ số trong đời sống', 'Nêu nguyên lí định vị toàn cầu GPS và chức năng dẫn đường, quản lí bản đồ số (GIS).', 'Khai thác tỉ lệ bản đồ, phương hướng và tọa độ địa lí giải quyết tình huống thực tiễn.', 'Ứng dụng bản đồ số định vị lộ trình tối ưu hoặc cảnh báo thiên tai.', '', 'ĐL2, ĐL3'),
        ],
      },
      {
        chapterName: 'Chương 2. Trái Đất',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 4: Sự hình thành Trái Đất, vỏ Trái Đất và vật liệu cấu tạo vỏ Trái Đất', 'Nêu khái quát sự hình thành Trái Đất, đặc điểm lớp vỏ đại dương – lục địa và ba nhóm đá cấu tạo vỏ.', 'Phân biệt đá magma, đá trầm tích, đá biến chất về nguồn gốc hình thành và đặc điểm.', 'Liên hệ phân bố tài nguyên khoáng sản gắn với các nhóm đá.', '', 'ĐL1'),
          u('Bài 5: Hệ quả địa lí các chuyển động của Trái Đất', 'Nêu hai chuyển động chính (tự quay quanh trục, quay quanh Mặt Trời) và các hệ quả địa lí.', 'Tính giờ địa phương/múi giờ, góc nhập xạ và giải thích hiện tượng ngày đêm dài ngắn theo mùa.', 'Giải thích sự lệch hướng chuyển động (lực Coriolis) và mùa ở hai bán cầu.', '', 'ĐL1, ĐL2'),
        ],
      },
      {
        chapterName: 'Chương 3. Thạch quyển',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 6: Thạch quyển, thuyết kiến tạo mảng', 'Nêu khái niệm thạch quyển và 7 mảng kiến tạo lớn cùng các kiểu tiếp xúc (xô vào, tách rời).', 'Giải thích sự hình thành dãy núi trẻ, rãnh đại dương, động đất, núi lửa tại ranh giới mảng kiến tạo.', 'Phân tích bản đồ phân bố các vành đai động đất, núi lửa lớn trên thế giới.', '', 'ĐL1, ĐL2'),
          u('Bài 7: Nội lực và ngoại lực', 'Phân biệt nguyên nhân, biểu hiện vận động kiến tạo (nâng lên/hạ xuống, uốn nếp, đứt gãy) với các quá trình phong hóa – bồi tụ.', 'Giải thích vai trò đồng thời nhưng đối lập của nội lực và ngoại lực trong kiến tạo địa hình.', 'Phân tích sự hình thành địa hình karst, đồng bằng châu thổ và đồi núi thực tiễn.', '', 'ĐL1, ĐL3'),
          u('Bài 8: Thực hành: Sự phân bố các vành đai động đất, núi lửa', 'Nêu tên và vị trí các vành đai động đất, núi lửa chính (Vành đai lửa Thái Bình Dương, Địa Trung Hải – Himalaya).', 'Đối chiếu bản đồ mảng kiến tạo với bản đồ phân bố động đất, núi lửa để rút ra quy luật.', 'Đề xuất kĩ năng ứng phó động đất cho cư dân vùng tiếp giáp mảng.', '', 'ĐL2, ĐL3'),
        ],
      },
      {
        chapterName: 'Chương 4. Khí quyển',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 9: Khí quyển, các yếu tố khí hậu', 'Nêu sự phân bố nhiệt độ không khí theo vĩ độ/lục địa – đại dương/địa hình; các đai khí áp, đới gió và nhân tố ảnh hưởng lượng mưa.', 'Giải thích nguyên nhân hình thành gió Mậu dịch, gió Tây ôn đới, gió mùa và quy luật phân bố mưa toàn cầu.', 'Phân tích nguyên nhân mưa nhiều sườn đón gió và khô hạn sườn khuất gió (hiệu ứng Phơn).', '', 'ĐL1, ĐL2'),
          u('Bài 10: Thực hành: Đọc bản đồ các đới và các kiểu khí hậu trên Trái Đất, phân tích biểu đồ một số kiểu khí hậu', 'Nhận diện các đới khí hậu từ Xích đạo đến Cực trên bản đồ thế giới.', 'Đọc nhiệt độ trung bình tháng cao nhất/thấp nhất, biên độ nhiệt và chế độ mưa từ biểu đồ khí hậu.', 'Xác định kiểu khí hậu đặc trưng của địa điểm dựa vào phân tích biểu đồ nhiệt – ẩm.', '', 'ĐL2'),
        ],
      },
      {
        chapterName: 'Chương 5. Thủy quyển',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 11: Thủy quyển, nước trên lục địa', 'Nêu khái niệm thủy quyển, các nhân tố ảnh hưởng chế độ nước sông và nguồn nước ngầm, băng tuyết, hồ.', 'Giải thích chế độ nước sông lũ – cạn phụ thuộc chế độ mưa, băng tan, độ che phủ rừng.', 'Nêu giải pháp bảo vệ và sử dụng tiết kiệm nguồn nước ngọt lục địa.', '', 'ĐL1, ĐL3'),
          u('Bài 12: Nước biển và đại dương', 'Nêu độ muối, nhiệt độ nước biển và 3 dạng vận động của nước biển (sóng biển, thủy triều, dòng biển).', 'Giải thích nguyên nhân sinh ra thủy triều (triều cường, triều kém) và ảnh hưởng dòng biển nóng/lạnh đến khí hậu bờ lục địa.', 'Vận dụng hiểu biết thủy triều phục vụ đánh bắt, giao thông biển và điện thủy triều.', '', 'ĐL1, ĐL3'),
          u('Bài 13: Thực hành: Phân tích chế độ nước của sông Hồng', 'Đọc lưu lượng nước trung bình các tháng của sông Hồng qua bảng số liệu/biểu đồ.', 'Xác định tháng đỉnh lũ, mùa lũ, mùa cạn và tính tổng lượng dòng chảy theo mùa.', 'Giải thích nguyên nhân mùa lũ sông Hồng tập trung vào tháng 6–10.', '', 'ĐL2'),
        ],
      },
      {
        chapterName: 'Chương 6. Sinh quyển',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 14: Đất trên Trái Đất', 'Nêu khái niệm đất, tầng đất và 5 nhân tố hình thành đất (đá mẹ, khí hậu, sinh vật, địa hình, thời gian).', 'Giải thích vai trò quyết định của khí hậu – sinh vật và thời gian đối với độ phì của đất.', 'Nêu biện pháp chống xói mòn, thoái hóa đất nông nghiệp.', '', 'ĐL1, ĐL3'),
          u('Bài 15: Sinh quyển', 'Nêu khái niệm sinh quyển và các nhân tố ảnh hưởng sự phát triển, phân bố sinh vật.', 'Giải thích sự phân hóa thảm thực vật theo đới khí hậu và vành đai độ cao.', 'Phân tích ý nghĩa bảo vệ đa dạng sinh học hệ sinh thái rừng tự nhiên.', '', 'ĐL1, ĐL3'),
          u('Bài 16: Thực hành: Tìm hiểu sự phân bố đất và sinh vật trên Trái Đất', 'Nhận diện các nhóm đất chính và kiểu thảm thực vật chính từ Xích đạo về Cực trên bản đồ.', 'Phân tích mối tương quan chặt chẽ giữa khí hậu – đất – thảm thực vật theo đới.', 'Giải thích sự thay đổi đất và thực vật từ chân núi lên đỉnh núi cao.', '', 'ĐL2'),
        ],
      },
      {
        chapterName: 'Chương 7. Một số quy luật của vỏ địa lí',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 17: Vỏ địa lí, quy luật thống nhất và hoàn chỉnh của vỏ địa lí', 'Nêu giới hạn vỏ địa lí và nội dung quy luật thống nhất, hoàn chỉnh.', 'Lấy ví dụ minh họa sự biến đổi một thành phần tự nhiên kéo theo biến đổi dây chuyền toàn hệ sinh thái.', 'Vận dụng quy luật dự báo hậu quả của việc chặt phá rừng đầu nguồn hoặc đắp đập thủy điện.', '', 'ĐL1, ĐL3'),
          u('Bài 18: Quy luật địa đới và quy luật phi địa đới', 'Phân biệt nguyên nhân, biểu hiện quy luật địa đới (theo vĩ độ) với quy luật phi địa đới (đai cao và địa ô).', 'Xác định hiện tượng thiên nhiên nào thuộc địa đới, đai cao hay địa ô.', 'Giải thích sự phân hóa cảnh quan tự nhiên ở dãy núi cao hoặc từ bờ biển vào sâu lục địa.', '', 'ĐL1, ĐL2'),
        ],
      },
      {
        chapterName: 'Chương 8. Địa lí dân cư',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 19: Quy mô dân số, gia tăng dân số và cơ cấu dân số thế giới', 'Phân biệt gia tăng tự nhiên, gia tăng cơ học, cơ cấu tuổi/giới tính và 3 kiểu tháp dân số.', 'Tính tỉ suất sinh thô, tử thô, gia tăng tự nhiên (%) và đọc tháp dân số xác định cơ cấu trẻ/già.', 'Phân tích hậu quả già hóa dân số và cơ hội cơ cấu dân số vàng đối với phát triển kinh tế.', '', 'ĐL1, ĐL2'),
          u('Bài 20: Dân cư và sự phân bố dân cư thế giới', 'Nêu đặc điểm phân bố dân cư không đều, khái niệm đô thị hóa và các nhân tố tác động phân bố dân cư.', 'Tính mật độ dân số và giải thích vì sao dân cư tập trung đông ở đồng bằng châu thổ, công nghiệp phát triển.', 'Phân tích mặt tích cực và thách thức của đô thị hóa tự phát tại các nước đang phát triển.', '', 'ĐL2, ĐL3'),
        ],
      },
      {
        chapterName: 'Chương 9. Các nguồn lực, một số tiêu chí đánh giá sự phát triển kinh tế',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 21: Các nguồn lực phát triển kinh tế', 'Phân loại nguồn lực theo nguồn gốc (vị trí địa lí, tự nhiên, kinh tế – xã hội) và phạm vi (nội lực, ngoại lực).', 'Phân tích vai trò của nguồn lực khoa học – công nghệ, nguồn nhân lực và vốn trong tăng trưởng.', 'Đánh giá lợi thế nguồn lực vị trí địa lí và tài nguyên thiên nhiên của Việt Nam.', '', 'ĐL1, ĐL3'),
          u('Bài 22: Cơ cấu kinh tế, tổng sản phẩm trong nước và tổng thu nhập quốc gia', 'Nêu khái niệm cơ cấu kinh tế và phân biệt GDP (tổng sản phẩm trong nước) với GNI (tổng thu nhập quốc gia).', 'Tính cơ cấu % GDP 3 khu vực ngành và GDP bình quân đầu người.', 'Nhận xét sự chuyển dịch cơ cấu kinh tế theo hướng công nghiệp hóa, hiện đại hóa.', '', 'ĐL2'),
        ],
      },
      {
        chapterName: 'Chương 10. Địa lí ngành nông nghiệp, lâm nghiệp, thủy sản',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 23: Vai trò, đặc điểm, các nhân tố ảnh hưởng tới sự phát triển và phân bố nông nghiệp, lâm nghiệp, thủy sản', 'Nêu đặc điểm sản xuất phụ thuộc tự nhiên, tính mùa vụ và vai trò của nông – lâm – thủy sản.', 'Phân tích tác động điều kiện tự nhiên và khoa học công nghệ đến năng suất nông nghiệp.', 'Đề xuất giải pháp khắc phục tính mùa vụ và rủi ro thiên tai trong nông nghiệp.', '', 'ĐL1, ĐL3'),
          u('Bài 24: Địa lí ngành nông nghiệp', 'Nêu tình hình phát triển và phân bố các cây lương thực (lúa gạo, lúa mì, ngô), cây công nghiệp và vật nuôi chính.', 'Giải thích vùng phân bố cây lúa gạo gắn với khí hậu nhiệt đới ẩm gió mùa châu Á.', 'Liên hệ vai trò phát triển nông nghiệp xanh, hữu cơ.', '', 'ĐL1, ĐL2'),
          u('Bài 25: Địa lí ngành lâm nghiệp và ngành thủy sản', 'Nêu vai trò kinh tế – sinh thái ngành lâm nghiệp và tình hình khai thác, nuôi trồng thủy sản thế giới.', 'Phân tích lợi thế nuôi trồng thủy sản bền vững so với đánh bắt tự nhiên quá mức.', 'Đề xuất biện pháp chống đánh bắt hủy diệt và bảo vệ rừng ngập mặn.', '', 'ĐL1, ĐL3'),
          u('Bài 26: Tổ chức lãnh thổ nông nghiệp, một số vấn đề phát triển nông nghiệp hiện đại trên thế giới và định hướng phát triển nông nghiệp trong tương lai', 'Phân biệt trang trại, thể tổng hợp nông nghiệp, vùng nông nghiệp và xu hướng nông nghiệp công nghệ cao.', 'Phân tích ứng dụng công nghệ sinh học, tự động hóa trong trang trại hiện đại.', 'Liên hệ định hướng nông nghiệp bền vững tại Việt Nam.', '', 'ĐL1, ĐL3'),
          u('Bài 27: Thực hành: Vẽ và nhận xét biểu đồ về sản lượng lương thực của thế giới', 'Chọn dạng biểu đồ thích hợp (cột/đường) thể hiện sản lượng lương thực thế giới qua các năm.', 'Tính tốc độ tăng trưởng sản lượng lương thực từ bảng số liệu.', 'Rút ra nhận xét về xu hướng bảo đảm an ninh lương thực toàn cầu.', '', 'ĐL2'),
        ],
      },
      {
        chapterName: 'Chương 11. Địa lí ngành công nghiệp',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 28: Vai trò, đặc điểm, cơ cấu ngành công nghiệp, các nhân tố ảnh hưởng tới sự phát triển và phân bố công nghiệp', 'Nêu đặc điểm sản xuất công nghiệp (hai giai đoạn, tính tập trung, không phụ thuộc tuyệt đối tự nhiên) và phân loại.', 'Phân tích vai trò vị trí địa lí, nguyên liệu, thị trường và khoa học kĩ thuật tới phân bố công nghiệp.', 'Giải thích lí do công nghiệp điện tử phân bố gần trung tâm nghiên cứu, nhân lực trình độ cao.', '', 'ĐL1, ĐL2'),
          u('Bài 29: Địa lí một số ngành công nghiệp', 'Nêu tình hình sản xuất và phân bố công nghiệp khai khoáng, điện lực, luyện kim, điện tử – tin học, sản xuất hàng tiêu dùng, thực phẩm.', 'So sánh đặc điểm phân bố ngành công nghiệp nặng với công nghiệp nhẹ, thực phẩm.', 'Phân tích xu hướng dịch chuyển cơ cấu năng lượng sang năng lượng sạch.', '', 'ĐL1, ĐL2'),
          u('Bài 30: Tổ chức lãnh thổ công nghiệp, tác động của công nghiệp đối với môi trường và định hướng phát triển ngành công nghiệp', 'Phân biệt điểm công nghiệp, khu công nghiệp, trung tâm công nghiệp và tác động môi trường công nghiệp.', 'Phân tích hiệu quả mô hình khu công nghiệp sinh thái giảm phát thải và tái chế.', 'Đề xuất giải pháp phát triển công nghiệp xanh tại địa phương.', '', 'ĐL1, ĐL3'),
          u('Bài 31: Thực hành: Vẽ và nhận xét biểu đồ về sản lượng điện của thế giới', 'Xác định đúng dạng biểu đồ tròn cơ cấu hoặc cột sản lượng điện.', 'Xử lí số liệu tính cơ cấu % nguồn điện (thủy điện, nhiệt điện, hạt nhân, tái tạo).', 'Nhận xét sự thay đổi cơ cấu sản lượng điện hướng tới giảm phát thải carbon.', '', 'ĐL2'),
        ],
      },
      {
        chapterName: 'Chương 12. Địa lí ngành dịch vụ',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 32: Vai trò, đặc điểm, cơ cấu và các nhân tố ảnh hưởng đến sự phát triển và phân bố ngành dịch vụ', 'Nêu đặc điểm sản phẩm phi vật chất và vai trò các nhân tố dân cư, mức sống, văn hóa tới phân bố dịch vụ.', 'Phân tích sự phụ thuộc của mạng lưới dịch vụ vào mật độ dân số và trình độ phát triển kinh tế.', 'Giải thích sự phát triển bùng nổ dịch vụ tài chính, logistics và giáo dục trực tuyến.', '', 'ĐL1, ĐL3'),
          u('Bài 33: Địa lí các ngành giao thông vận tải và bưu chính viễn thông', 'Nêu ưu, nhược điểm của 6 loại hình giao thông (ô tô, sắt, sông, biển, hàng không, ống) và bưu chính viễn thông.', 'Lựa chọn phương tiện vận tải tối ưu cho từng loại hàng hóa (dầu thô, hàng tươi sống, container xuyên đại dương).', 'Tính cự li vận chuyển trung bình và khối lượng luân chuyển (tấn·km).', '', 'ĐL1, ĐL2'),
          u('Bài 34: Địa lí ngành thương mại và tài chính ngân hàng', 'Phân biệt nội thương với ngoại thương, cán cân xuất nhập khẩu (xuất siêu/nhập siêu) và vai trò ngân hàng.', 'Tính tổng kim ngạch xuất nhập khẩu, cán cân xuất nhập khẩu từ bảng số liệu thương mại.', 'Phân tích xu hướng thanh toán không dùng tiền mặt và thương mại điện tử.', '', 'ĐL2, ĐL3'),
          u('Bài 35: Địa lí ngành du lịch', 'Nêu vai trò du lịch và hai nhóm tài nguyên du lịch (tự nhiên và văn hóa).', 'Phân tích mối liên hệ giữa tài nguyên du lịch, hạ tầng lưu trú với phát triển du lịch bền vững.', 'Đề xuất sản phẩm du lịch sinh thái gắn bảo tồn di sản địa phương.', '', 'ĐL1, ĐL3'),
          u('Bài 36: Thực hành: Tìm hiểu vấn đề phát triển ngành du lịch hoặc giao thông vận tải', 'Nêu cách thu thập và tổng hợp số liệu khách du lịch/hành khách vận chuyển.', 'Phân tích bảng số liệu tốc độ tăng trưởng lượt khách và doanh thu du lịch.', 'Viết báo cáo ngắn nhận xét tiềm năng và giải pháp nâng cao chất lượng dịch vụ.', '', 'ĐL2, ĐL3'),
        ],
      },
      {
        chapterName: 'Chương 13. Phát triển bền vững và tăng trưởng xanh',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 37: Môi trường và tài nguyên thiên nhiên', 'Phân loại tài nguyên tái tạo – không tái tạo và nêu các vấn đề ô nhiễm môi trường đất, nước, không khí.', 'Phân tích nguyên nhân suy thoái tài nguyên và biến đổi khí hậu toàn cầu.', 'Đề xuất hành động tiết kiệm năng lượng và giảm thiểu rác thải trong sinh hoạt.', '', 'ĐL1, ĐL3'),
          u('Bài 38: Phát triển bền vững và tăng trưởng xanh', 'Nêu khái niệm và 3 trụ cột phát triển bền vững (Kinh tế – Xã hội – Môi trường) cùng khái niệm tăng trưởng xanh.', 'Giải thích các biểu hiện tăng trưởng xanh (năng lượng sạch, kinh tế tuần hoàn, tiêu dùng xanh).', 'Xây dựng kế hoạch sống xanh và kinh tế tuần hoàn tại cộng đồng.', '', 'ĐL1, ĐL3'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Phần I. Một số vấn đề về kinh tế – xã hội thế giới',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Sự khác biệt về trình độ phát triển kinh tế – xã hội của các nhóm nước', 'Phân biệt nhóm nước phát triển và đang phát triển qua các tiêu chí GDP/người, cơ cấu kinh tế, HDI.', 'Phân tích bảng số liệu GDP, cơ cấu 3 khu vực và chỉ số phát triển con người HDI giữa hai nhóm nước.', 'Giải thích khoảng cách giàu nghèo và thách thức phát triển của các nước đang phát triển.', '', 'ĐL1, ĐL2'),
          u('Bài 2: Toàn cầu hóa và khu vực hóa kinh tế', 'Nêu biểu hiện và hệ quả của toàn cầu hóa kinh tế và khu vực hóa kinh tế.', 'Phân tích cơ hội và thách thức của toàn cầu hóa đối với các nước đang phát triển như Việt Nam.', 'Đánh giá vai trò của các công ti đa quốc gia và tổ chức thương mại WTO.', '', 'ĐL1, ĐL3'),
          u('Bài 3: Thực hành: Tìm hiểu về cơ hội và thách thức của toàn cầu hóa và khu vực hóa kinh tế', 'Xác định cấu trúc bài báo cáo về tác động toàn cầu hóa đối với một nền kinh tế.', 'Tổng hợp số liệu đầu tư FDI và kim ngạch xuất nhập khẩu.', 'Đề xuất giải pháp tận dụng cơ hội chuỗi cung ứng toàn cầu.', '', 'ĐL2, ĐL3'),
          u('Bài 4: Một số tổ chức quốc tế và khu vực, an ninh toàn cầu', 'Nêu mục tiêu, vai trò của UN, WTO, IMF, APEC và các vấn đề an ninh phi truyền thống (lương thực, năng lượng, nguồn nước, mạng).', 'Phân tích mối liên hệ giữa biến đổi khí hậu, xung đột với mất an ninh lương thực và năng lượng.', 'Liên hệ đóng góp của Việt Nam trong giải quyết các vấn đề an ninh toàn cầu.', '', 'ĐL1, ĐL3'),
          u('Bài 5: Thực hành: Viết báo cáo về đặc điểm và biểu hiện của nền kinh tế tri thức', 'Nêu khái niệm kinh tế tri thức và vai trò của đổi mới sáng tạo, công nghệ thông tin.', 'Phân tích tỉ trọng lao động tri thức và chi tiêu R&D ở các quốc gia phát triển.', 'Liên hệ định hướng chuyển đổi số tại Việt Nam.', '', 'ĐL2, ĐL3'),
        ],
      },
      {
        chapterName: 'Phần II. Địa lí khu vực và quốc gia (Khu vực Mỹ La-tinh & EU)',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 6: Vị trí địa lí, điều kiện tự nhiên, dân cư và xã hội khu vực Mỹ La tinh', 'Nêu vị trí địa lí, đặc điểm tự nhiên (Amazon, Andes), cơ cấu dân cư đa chủng tộc và tốc độ đô thị hóa.', 'Giải thích sự phân hóa khí hậu, tài nguyên thiên nhiên và vấn đề chênh lệch giàu nghèo đô thị tự phát.', 'Phân tích thuận lợi – khó khăn của rừng Amazon đối với phát triển và môi trường toàn cầu.', '', 'ĐL1, ĐL2'),
          u('Bài 7: Kinh tế khu vực Mỹ La tinh', 'Nêu tình hình phát triển chung và đặc điểm ngành nông nghiệp xuất khẩu, khai khoáng, dịch vụ ở Mỹ La tinh.', 'Phân tích nguyên nhân kinh tế tăng trưởng chưa ổn định và vấn đề nợ nước ngoài.', 'Đọc số liệu xuất khẩu cà phê, đậu tương, dầu khí của một số nước tiêu biểu.', '', 'ĐL2, ĐL3'),
          u('Bài 8: Thực hành: Viết báo cáo về tình hình phát triển kinh tế – xã hội ở Cộng hòa Liên bang Bra-xin', 'Nêu nét chính về quy mô GDP, sản xuất công nghiệp hàng không/năng lượng sinh học và nông sản Bra-xin.', 'Phân tích số liệu tăng trưởng kinh tế và các vấn đề xã hội ở Bra-xin.', 'Đề xuất bài học khai thác tài nguyên gắn bảo vệ môi trường rừng nhiệt đới.', '', 'ĐL2, ĐL3'),
          u('Bài 9: Liên minh Châu Âu – một liên kết kinh tế khu vực lớn', 'Nêu quy mô, vị thế hàng đầu của EU và 4 quyền tự do lưu thông (hàng hóa, dịch vụ, vốn, con người), đồng Euro.', 'Phân tích ý nghĩa liên kết khu vực của EU giúp tăng sức cạnh tranh chung và thuận lợi đi lại/thương mại.', 'Đánh giá tác động hiệp định EVFTA giữa EU và Việt Nam.', '', 'ĐL1, ĐL3'),
          u('Bài 10: Thực hành: Viết báo cáo về sự phát triển công nghiệp của Cộng hòa Liên bang Đức', 'Nêu vai trò nền công nghiệp chế tạo (ô tô, cơ khí, hóa chất, năng lượng xanh) của CHLB Đức trong EU.', 'Phân tích bảng số liệu cơ cấu công nghiệp và xuất khẩu của Đức.', 'Liên hệ bài học đào tạo nghề và công nghệ 4.0 của Đức.', '', 'ĐL2, ĐL3'),
        ],
      },
      {
        chapterName: 'Phần II. Địa lí khu vực và quốc gia (Đông Nam Á & Tây Nam Á)',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 11: Vị trí địa lí, điều kiện tự nhiên, dân cư và xã hội khu vực Đông Nam Á', 'Nêu vị trí cầu nối Ấn Độ Dương – Thái Bình Dương, hai bộ phận lục địa – hải đảo, dân số đông trẻ và đa văn hóa.', 'So sánh đặc điểm địa hình, khí hậu Đông Nam Á lục địa và hải đảo; thuận lợi nguồn lao động dồi dào.', 'Phân tích tác động vị trí địa chính trị và thiên tai (bão, động đất, núi lửa) tại khu vực.', '', 'ĐL1, ĐL2'),
          u('Bài 12: Kinh tế khu vực Đông Nam Á', 'Nêu chuyển dịch cơ cấu GDP, sự phát triển lúa gạo, cây công nghiệp nhiệt đới, công nghiệp lắp ráp và du lịch.', 'Giải thích lí do Đông Nam Á phát triển mạnh xuất khẩu gạo, cao su, cà phê và thu hút FDI công nghiệp.', 'Phân tích số liệu tăng trưởng kinh tế giữa các nước thành viên.', '', 'ĐL2, ĐL3'),
          u('Bài 13: Hiệp hội các quốc gia Đông Nam Á (ASEAN)', 'Nêu mục tiêu, thành tựu, cơ chế hợp tác và thách thức chênh lệch trình độ phát triển trong ASEAN.', 'Phân tích vai trò của ASEAN trong giữ vững ổn định chính trị và thúc đẩy AEC.', 'Đánh giá vị thế ngày càng tăng của Việt Nam trong khối ASEAN.', '', 'ĐL1, ĐL3'),
          u('Bài 14: Thực hành: Tìm hiểu hoạt động kinh tế đối ngoại của khu vực Đông Nam Á', 'Nhận diện các mặt hàng xuất khẩu, thị trường đối tác chính và luồng vốn FDI vào Đông Nam Á.', 'Vẽ và phân tích biểu đồ kim ngạch xuất nhập khẩu khu vực.', 'Rút ra nhận xét về mức độ mở cửa hội nhập kinh tế của Đông Nam Á.', '', 'ĐL2'),
          u('Bài 15: Vị trí địa lí, điều kiện tự nhiên, dân cư và xã hội khu vực Tây Nam Á', 'Nêu vị trí ngã ba 3 châu lục (Á – Âu – Phi), khí hậu khô hạn, tài nguyên dầu mỏ khí đốt giàu có và dân cư theo đạo Hồi.', 'Giải thích tác động vị trí kênh đào Suez, eo biển Hormuz và sự thiếu hụt nguồn nước ngọt tới xã hội khu vực.', 'Phân tích nguyên nhân bất ổn xã hội tại Tây Nam Á.', '', 'ĐL1, ĐL2'),
          u('Bài 16: Kinh tế khu vực Tây Nam Á', 'Nêu vai trò ngành khai thác chế biến dầu khí và xu hướng đa dạng hóa kinh tế (du lịch, tài chính, hàng không).', 'Phân tích sự phụ thuộc của ngân sách nhiều nước Tây Nam Á vào giá dầu mỏ thế giới.', 'Đọc số liệu trữ lượng và sản lượng khai thác dầu thô khu vực.', '', 'ĐL2, ĐL3'),
          u('Bài 17: Thực hành: Viết báo cáo về vấn đề dầu mỏ của khu vực Tây Nam Á', 'Nêu vai trò nguồn dầu mỏ Tây Nam Á trên thị trường năng lượng toàn cầu.', 'Phân tích bảng số liệu tỉ trọng trữ lượng, khai thác và xuất khẩu dầu mỏ.', 'Đề xuất định hướng chuyển đổi sang năng lượng tái tạo bền vững.', '', 'ĐL2, ĐL3'),
        ],
      },
      {
        chapterName: 'Phần II. Địa lí khu vực và quốc gia (Hoa Kỳ, Liên bang Nga, Nhật Bản)',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 18: Vị trí địa lí, điều kiện tự nhiên và dân cư Hoa Kỳ', 'Nêu vị trí hai đại dương, phân hóa tự nhiên Đông – Trung – Tây và đặc điểm dân cư đa nhập cư.', 'Phân tích thuận lợi khoáng sản, đồng bằng Trung tâm rộng lớn và nguồn lao động chất lượng cao do nhập cư.', 'Đánh giá tác động của bão nhiệt đới và phân bố dân cư dịch chuyển về vành đai Mặt Trời.', '', 'ĐL1, ĐL2'),
          u('Bài 19: Kinh tế Hoa Kỳ', 'Nêu quy mô kinh tế hàng đầu, dịch vụ chiếm tỉ trọng lớn (>80% GDP), công nghiệp công nghệ cao và nông nghiệp hàng hóa.', 'Giải thích sự dịch chuyển vành đai công nghiệp từ Đông Bắc xuống phía Nam và ven Thái Bình Dương.', 'Phân tích vai trò khoa học – công nghệ đối với năng suất vượt trội của nông nghiệp Hoa Kỳ.', '', 'ĐL1, ĐL3'),
          u('Bài 20: Vị trí địa lí, điều kiện tự nhiên, dân cư và xã hội Liên bang Nga', 'Nêu diện tích lớn nhất thế giới, sự phân hóa tự nhiên qua sông Yenisei và vấn đề tỉ suất gia tăng dân số âm.', 'Giải thích khó khăn của khí hậu lạnh giá phía bắc và mật độ dân số không đều từ Tây sang Đông.', 'Phân tích ảnh hưởng thiếu hụt lao động và lợi thế tài nguyên rừng, dầu khí, kim loại.', '', 'ĐL1, ĐL2'),
          u('Bài 21: Kinh tế Liên bang Nga', 'Nêu cơ cấu ngành công nghiệp xương sống (năng lượng, khai khoáng, luyện kim, chế tạo máy, quốc phòng) và nông nghiệp xuất khẩu lúa mì.', 'Phân tích tình hình phát triển các ngành dịch vụ giao thông đường sắt xuyên Sibir và ngoại thương.', 'Đọc số liệu sản lượng dầu mỏ, khí tự nhiên và tăng trưởng GDP Liên bang Nga.', '', 'ĐL2, ĐL3'),
          u('Bài 22: Thực hành: Tìm hiểu về công nghiệp khai thác của Liên bang Nga', 'Trình bày các vùng khai thác dầu mỏ, khí tự nhiên, than đá trọng điểm của Nga.', 'Phân tích bảng số liệu sản lượng khai thác nhiên liệu qua các năm.', 'Nhận xét vai trò công nghiệp khai thác đối với kinh tế Liên bang Nga.', '', 'ĐL2'),
          u('Bài 23: Vị trí địa lí, điều kiện tự nhiên, dân cư và xã hội Nhật Bản', 'Nêu đặc điểm quần đảo núi lửa, nghèo khoáng sản, nhiều động đất – sóng thần và dân số già hóa nhanh.', 'Giải thích khó khăn thiếu nguyên liệu, già hóa dân số và truyền thống lao động kỷ luật của người Nhật.', 'Phân tích thuận lợi vùng biển có các ngư trường lớn giao nhau dòng biển nóng – lạnh.', '', 'ĐL1, ĐL2'),
          u('Bài 24: Kinh tế Nhật Bản', 'Nêu đặc điểm ngành công nghiệp chế tạo (robot, ô tô, điện tử), dịch vụ tài chính – hàng hải và nông nghiệp thâm canh năng suất cao.', 'Giải thích vì sao Nhật Bản trở thành cường quốc kinh tế dù tài nguyên thiên nhiên hạn chế.', 'Đánh giá xu hướng đầu tư công nghệ cao ra nước ngoài của các tập đoàn Nhật Bản.', '', 'ĐL1, ĐL3'),
          u('Bài 25: Thực hành: Viết báo cáo về tình hình phát triển kinh tế của Nhật Bản', 'Nêu các giai đoạn tăng trưởng thần kì, suy giảm và phục hồi gần đây của kinh tế Nhật Bản.', 'Phân tích số liệu GDP, xuất nhập khẩu và tỉ trọng 3 khu vực kinh tế.', 'Rút ra bài học phát triển giáo dục và công nghệ của Nhật Bản cho Việt Nam.', '', 'ĐL2, ĐL3'),
        ],
      },
      {
        chapterName: 'Phần II. Địa lí khu vực và quốc gia (Trung Quốc, Ô-xtrây-li-a, Cộng hòa Nam Phi)',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 26: Vị trí địa lí, điều kiện tự nhiên, dân cư và xã hội Trung Quốc', 'Nêu sự phân hóa tự nhiên miền Đông đồng bằng ẩm – miền Tây núi cao/hoang mạc, dân số tỉ dân và xu hướng già hóa.', 'Giải thích nguyên nhân dân cư tập trung hơn 90% ở miền Đông Trung Quốc.', 'Phân tích tác động chính sách dân số và di cư nông thôn – thành thị.', '', 'ĐL1, ĐL2'),
          u('Bài 27: Kinh tế Trung Quốc', 'Nêu vị thế nền kinh tế lớn thứ 2 thế giới, chiến lược công nghiệp hiện đại, xuất khẩu hàng đầu và nông nghiệp miền Đông.', 'Giải thích vai trò cải cách mở cửa và chuyển dịch từ công nghiệp truyền thống sang công nghệ cao (AI, xe điện, 5G).', 'Phân tích mối quan hệ thương mại biên giới và chuỗi cung ứng Trung Quốc – Việt Nam.', '', 'ĐL1, ĐL3'),
          u('Bài 28: Thực hành: Tìm hiểu về sự thay đổi của nền kinh tế vùng duyên hải Trung Quốc', 'Kể tên các đặc khu kinh tế và trung tâm công nghiệp vùng duyên hải (Thượng Hải, Thâm Quyến, Bắc Kinh – Thiên Tân).', 'Phân tích số liệu đóng góp GDP vùng duyên hải so với cả nước.', 'Nhận xét sự lan tỏa phát triển từ vùng duyên hải vào nội địa.', '', 'ĐL2, ĐL3'),
          u('Bài 29: Vị trí địa lí, điều kiện tự nhiên, dân cư và xã hội Ô-xtrây-li-a', 'Nêu vị trí châu lục riêng biệt, khí hậu hoang mạc chiếm diện tích lớn, sinh vật đặc hữu và dân cư nhập cư đa văn hóa.', 'Giải thích sự phân bố dân cư tập trung chủ yếu ở dải ven biển Đông Nam và Tây Nam.', 'Phân tích chính sách bảo tồn hệ sinh thái đặc hữu và thu hút lao động trình độ cao.', '', 'ĐL1, ĐL2'),
          u('Bài 30: Kinh tế Ô-xtrây-li-a', 'Nêu thế mạnh kinh tế dựa vào dịch vụ, khai khoáng xuất khẩu (quặng sắt, than, lithium) và chăn nuôi cừu/bò thịt quy mô lớn.', 'Giải thích mối liên hệ khí hậu khô hạn với ngành chăn nuôi gia súc trên đồng cỏ rộng.', 'Đánh giá vai trò xuất khẩu nguyên liệu khoáng sản và giáo dục quốc tế.', '', 'ĐL1, ĐL3'),
          u('Bài 31: Thực hành: Viết báo cáo về nền kinh tế Ô-xtrây-li-a', 'Nêu vị thế nền kinh tế phát triển ổn định dựa trên khai khoáng, dịch vụ và nông nghiệp công nghệ cao.', 'Phân tích bảng số liệu cơ cấu GDP và mặt hàng xuất khẩu chủ lực.', 'Nhận xét quan hệ hợp tác giáo dục và thương mại Việt Nam – Ô-xtrây-li-a.', '', 'ĐL2, ĐL3'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Phần I. Địa lí tự nhiên Việt Nam',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Vị trí địa lí và phạm vi lãnh thổ', 'Nêu tọa độ địa lí, tiếp giáp, diện tích đất liền/vùng biển (1 triệu km²), các bộ phận vùng biển theo Luật Biển Việt Nam.', 'Phân tích ý nghĩa chiến lược của vị trí địa lí đối với thiên nhiên (nhiệt đới ẩm gió mùa) và phát triển kinh tế – an ninh quốc phòng.', 'Giải thích vai trò cửa ngõ ra biển của Tiểu vùng sông Mê Kông mở rộng.', '', 'ĐL1, ĐL3'),
          u('Bài 2: Thiên nhiên nhiệt đới ẩm gió mùa', 'Nêu biểu hiện tính nhiệt đới, tính ẩm và cơ chế hoạt động gió mùa mùa đông (Đông Bắc) – gió mùa mùa hạ (Tây Nam) ở Việt Nam.', 'Giải thích sự khác nhau về mùa mưa/mùa khô giữa Bắc Bộ, Trung Bộ và Nam Bộ – Tây Nguyên.', 'Phân tích tác động tính nhiệt đới ẩm gió mùa tới sản xuất nông nghiệp, giao thông và đời sống.', '', 'ĐL1, ĐL2'),
          u('Bài 3: Sự phân hóa đa dạng của thiên nhiên', 'Nêu biểu hiện phân hóa thiên nhiên theo chiều Bắc – Nam (lãnh thổ phía Bắc/phía Nam), Đông – Tây và 3 đai cao.', 'Giải thích nguyên nhân phân hóa do bức chắn địa hình Trường Sơn, Hoàng Liên Sơn và gió mùa Đông Bắc.', 'Phân tích ảnh hưởng phân hóa đa dạng tự nhiên tới cơ cấu mùa vụ cây trồng theo vùng/độ cao.', '', 'ĐL1, ĐL2'),
          u('Bài 4: Thực hành: Tìm hiểu sự phân hóa tự nhiên', 'Nêu quy trình đọc bản đồ khí hậu, sinh vật và bảng số liệu nhiệt độ – lượng mưa các trạm (Hà Nội, Huế, TP.HCM).', 'So sánh biên độ nhiệt năm, tổng lượng mưa và mùa mưa giữa miền Bắc, miền Trung và miền Nam.', 'Giải thích sự tăng biên độ nhiệt từ Nam ra Bắc.', '', 'ĐL2'),
          u('Bài 5: Vấn đề sử dụng hợp lí tài nguyên thiên nhiên và bảo vệ môi trường', 'Nêu hiện trạng suy giảm diện tích rừng tự nhiên, suy giảm đa dạng sinh học và ô nhiễm đất, nước, không khí.', 'Phân tích nguyên nhân và hậu quả biến đổi khí hậu (nước biển dâng, hạn mặn ĐBSCL) ở nước ta.', 'Đề xuất giải pháp sử dụng hợp lí tài nguyên và phòng chống thiên tai lũ quét, sạt lở đất.', '', 'ĐL1, ĐL3'),
        ],
      },
      {
        chapterName: 'Phần II. Địa lí dân cư Việt Nam',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 6: Dân số Việt Nam', 'Nêu quy mô dân số (>100 triệu người), tỉ suất gia tăng giảm nhưng cơ cấu già hóa nhanh và sự phân bố không đều.', 'Phân tích biểu đồ cơ cấu tuổi (cơ cấu dân số vàng chuyển sang già hóa) và mật độ dân số vùng đồng bằng với miền núi.', 'Đánh giá thuận lợi nguồn lao động dồi dào và thách thức an sinh xã hội khi dân số già đi.', '', 'ĐL1, ĐL2'),
          u('Bài 7: Lao động và việc làm', 'Nêu đặc điểm lực lượng lao động đông, cần cù, tỉ lệ qua đào tạo tăng và cơ cấu lao động theo 3 khu vực/thành phần.', 'Giải thích nguyên nhân tỉ lệ thất nghiệp thành thị và thiếu việc làm nông thôn.', 'Đề xuất giải pháp nâng cao chất lượng nhân lực đáp ứng chuyển đổi số và hội nhập.', '', 'ĐL2, ĐL3'),
          u('Bài 8: Đô thị hóa', 'Nêu đặc điểm quá trình đô thị hóa nước ta (tỉ lệ dân thành thị tăng, mạng lưới đô thị mở rộng, trình độ còn chênh lệch).', 'Phân tích tác động tích cực của đô thị hóa tới tăng trưởng GDP và vấn đề môi trường, hạ tầng đô thị lớn.', 'Liên hệ định hướng phát triển đô thị thông minh, đô thị xanh ở Việt Nam.', '', 'ĐL1, ĐL3'),
          u('Bài 9: Thực hành: Phân tích sự phân bố dân cư và đô thị hóa', 'Xử lí số liệu mật độ dân số và tỉ lệ dân thành thị qua các năm.', 'Vẽ biểu đồ thích hợp và tính mức độ chênh lệch dân cư giữa các vùng.', 'Nhận xét mối quan hệ giữa tốc độ đô thị hóa với chuyển dịch cơ cấu kinh tế.', '', 'ĐL2'),
        ],
      },
      {
        chapterName: 'Phần III. Địa lí các ngành kinh tế Việt Nam',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 10: Chuyển dịch cơ cấu kinh tế', 'Nêu xu hướng chuyển dịch cơ cấu GDP theo ngành, theo thành phần kinh tế và theo lãnh thổ nước ta.', 'Phân tích số liệu chuyển dịch tỉ trọng nông nghiệp – công nghiệp/xây dựng – dịch vụ gắn công nghiệp hóa.', 'Giải thích vai trò khu vực kinh tế tư nhân và có vốn đầu tư nước ngoài (FDI).', '', 'ĐL1, ĐL2'),
          u('Bài 11: Địa lí ngành nông nghiệp, lâm nghiệp và thủy sản', 'Nêu đặc điểm phát triển trồng trọt (lúa gạo, cây công nghiệp lâu năm), chăn nuôi, lâm nghiệp và thủy sản (nuôi trồng/khai thác).', 'Giải thích vùng chuyên canh cây công nghiệp lâu năm ở Tây Nguyên – Đông Nam Bộ và vựa lúa, thủy sản ĐBSCL.', 'Phân tích tác động nông nghiệp công nghệ cao và xuất khẩu nông sản sạch.', '', 'ĐL1, ĐL2'),
          u('Bài 12: Tổ chức lãnh thổ nông nghiệp và vấn đề phát triển nông nghiệp bền vững', 'Nêu vai trò các hình thức trang trại, hợp tác xã kiểu mới, vùng nông nghiệp và nông nghiệp xanh.', 'Phân tích hướng phát triển nông nghiệp sinh thái, hữu cơ thích ứng biến đổi khí hậu.', 'Đề xuất mô hình sản xuất nông sản gắn với chỉ dẫn địa lí tại địa phương.', '', 'ĐL1, ĐL3'),
          u('Bài 13: Thực hành: Tìm hiểu sự phát triển ngành nông nghiệp, lâm nghiệp và thủy sản', 'Tính tỉ trọng và tốc độ tăng trưởng sản lượng lúa, thủy sản nuôi trồng/khai thác.', 'Lựa chọn biểu đồ cột ghép/miền/đường biểu diễn số liệu thủy sản hoặc lâm nghiệp.', 'Rút ra nhận xét về xu hướng sản xuất hàng hóa xuất khẩu.', '', 'ĐL2'),
          u('Bài 14: Địa lí ngành công nghiệp', 'Nêu chuyển dịch cơ cấu ngành công nghiệp và các ngành trọng điểm (khai thác than/dầu khí, điện lực, điện tử – tin học, dệt may – da giày, chế biến thực phẩm).', 'Giải thích sự phát triển vượt bậc của công nghiệp điện tử – tin học và năng lượng tái tạo (điện mặt trời, điện gió).', 'Phân tích mối quan hệ phân bố ngành công nghiệp chế biến gắn vùng nguyên liệu và thị trường.', '', 'ĐL1, ĐL2'),
          u('Bài 15: Tổ chức lãnh thổ công nghiệp', 'Phân biệt khu công nghiệp, khu chế xuất, khu công nghệ cao và trung tâm công nghiệp nước ta.', 'Giải thích mật độ tập trung cao khu công nghiệp ở Đông Nam Bộ và Đồng bằng sông Hồng.', 'Phân tích vai trò mô hình khu công nghiệp sinh thái bảo vệ môi trường.', '', 'ĐL1, ĐL3'),
          u('Bài 16: Thực hành: Tìm hiểu sự phát triển công nghiệp', 'Xử lí bảng số liệu cơ cấu giá trị sản xuất công nghiệp theo ngành hoặc thành phần.', 'Vẽ biểu đồ thích hợp và nhận xét xu hướng công nghiệp hóa.', 'Đề xuất nâng cao hàm lượng công nghệ và nội địa hóa sản phẩm công nghiệp.', '', 'ĐL2'),
          u('Bài 17: Giao thông vận tải và bưu chính viễn thông', 'Nêu mạng lưới đường bộ (QL1A, cao tốc Bắc–Nam), đường sắt, hàng không, đường biển và hạ tầng số 5G/cáp quang.', 'Giải thích vai trò trục giao thông Bắc – Nam và các cảng biển nước sâu đối với logistics quốc gia.', 'Phân tích tác động hạ tầng viễn thông đối với chuyển đổi số và thương mại điện tử.', '', 'ĐL1, ĐL3'),
          u('Bài 18: Thương mại và du lịch', 'Nêu cơ cấu nội thương, tình hình xuất nhập khẩu (mặt hàng chủ lực, cán cân thương mại) và tiềm năng – thực trạng ngành du lịch.', 'Phân tích sự tăng trưởng xuất siêu nhóm hàng công nghiệp chế biến và các thị trường trọng điểm.', 'Đề xuất giải pháp phát triển du lịch bền vững gắn bảo tồn tài nguyên tự nhiên, văn hóa.', '', 'ĐL1, ĐL2'),
          u('Bài 19: Thực hành: Tìm hiểu sự phát triển ngành thương mại và du lịch', 'Tính tổng kim ngạch xuất nhập khẩu, cán cân xuất nhập khẩu và tỉ trọng khách du lịch quốc tế/nội địa.', 'Vẽ biểu đồ cơ cấu hoặc kết hợp cột – đường thương mại/du lịch.', 'Viết nhận xét về đóng góp của dịch vụ trong nền kinh tế.', '', 'ĐL2'),
        ],
      },
      {
        chapterName: 'Phần IV. Địa lí các vùng kinh tế – xã hội Việt Nam',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 20: Khai thác thế mạnh ở Trung du và miền núi Bắc Bộ', 'Nêu vị trí địa lí, thế mạnh thủy điện, khoáng sản, cây công nghiệp cận nhiệt (chè, hồi, quế) và chăn nuôi đại gia súc.', 'Giải thích thế mạnh trồng chè, cây ăn quả và thủy điện bậc thang sông Đà dựa trên điều kiện địa hình – khí hậu.', 'Phân tích giải pháp phát triển kinh tế gắn với bảo vệ rừng đầu nguồn và an ninh biên giới.', '', 'ĐL1, ĐL3'),
          u('Bài 21: Phát triển kinh tế – xã hội ở Đồng bằng sông Hồng', 'Nêu thế mạnh vị trí thủ đô Hà Nội, lao động trình độ cao, nông nghiệp thâm canh, công nghiệp điện tử và vùng kinh tế trọng điểm.', 'Phân tích hạn chế mật độ dân số cao, chuyển đổi cơ cấu nông nghiệp – công nghiệp vùng ĐB sông Hồng.', 'Đề xuất giải pháp phát triển kinh tế biển Hải Phòng – Quảng Ninh gắn bảo vệ môi trường.', '', 'ĐL1, ĐL2'),
          u('Bài 22: Phát triển kinh tế – xã hội ở Bắc Trung Bộ', 'Nêu thế mạnh hình thành cơ cấu nông – lâm – ngư nghiệp liên hoàn từ Tây sang Đông và các cảng biển nước sâu, du lịch di sản.', 'Giải thích ý nghĩa trồng rừng phòng hộ ven biển – đầu nguồn và xây dựng hầm đường bộ qua đèo Ngang, Hải Vân.', 'Phân tích vai trò hành lang kinh tế Đông – Tây qua các cửa khẩu Bắc Trung Bộ.', '', 'ĐL1, ĐL3'),
          u('Bài 23: Phát triển kinh tế biển ở Duyên hải Nam Trung Bộ', 'Nêu thế mạnh đường bờ biển khúc khuỷu nhiều vũng vịnh nước sâu (Vân Phong, Cam Ranh, Dung Quất), nghề cá, muối, du lịch biển đảo và năng lượng tái tạo.', 'Giải thích lí do Duyên hải Nam Trung Bộ phát triển mạnh điện gió, điện mặt trời và cảng biển nước sâu.', 'Phân tích ý nghĩa kết hợp kinh tế biển với bảo vệ chủ quyền Hoàng Sa, Trường Sa.', '', 'ĐL1, ĐL3'),
          u('Bài 24: Khai thác thế mạnh ở Tây Nguyên', 'Nêu thế mạnh đất đỏ badan rộng lớn trồng cà phê, hồ tiêu, cao su, sầu riêng; thủy điện bậc thang sông Sê San – Srêpôk và bauxite.', 'Giải thích giải pháp thủy lợi giải quyết vấn đề thiếu nước mùa khô và chế biến sâu nâng giá trị cà phê.', 'Phân tích ý nghĩa bảo vệ rừng Tây Nguyên đối với điều tiết nguồn nước và an ninh quốc phòng.', '', 'ĐL1, ĐL2'),
          u('Bài 25: Phát triển kinh tế – xã hội ở Đông Nam Bộ', 'Nêu vị thế vùng kinh tế dẫn đầu cả nước (TP.HCM, Bình Dương, Đồng Nai, Bà Rịa – Vũng Tàu) về công nghiệp, dịch vụ, dầu khí và cao su.', 'Giải thích lí do Đông Nam Bộ thu hút FDI cao nhất nhưng cần chuyển sang công nghiệp công nghệ cao và giải quyết ách tắc giao thông, môi trường.', 'Đề xuất giải pháp phát triển kinh tế xanh, logistics cảng Cái Mép – Thị Vải.', '', 'ĐL1, ĐL3'),
          u('Bài 26: Sử dụng hợp lí tự nhiên để phát triển kinh tế ở Đồng bằng sông Cửu Long', 'Nêu thế mạnh vùng sản xuất lúa gạo, trái cây và thủy sản lớn nhất cả nước cùng hạn chế xâm nhập mặn, thiếu nước ngọt mùa khô.', 'Giải thích nguyên nhân hiện tượng hạn mặn gia tăng và chuyển đổi cơ cấu mùa vụ thích ứng (thuận thiên).', 'Đề xuất giải pháp sống chung và thích nghi hiệu quả với biến đổi khí hậu ở ĐBSCL.', '', 'ĐL1, ĐL3'),
          u('Bài 27: Thực hành: Tìm hiểu về một số vùng kinh tế – xã hội', 'Nêu phương pháp tổng hợp chỉ tiêu dân số, diện tích, GRDP và thế mạnh chủ lực giữa các vùng.', 'So sánh cơ cấu kinh tế giữa vùng Đồng bằng sông Hồng, Đông Nam Bộ và Đồng bằng sông Cửu Long.', 'Viết báo cáo nhận xét định hướng liên kết vùng.', '', 'ĐL2, ĐL3'),
          u('Bài 28: Phát triển các vùng kinh tế trọng điểm', 'Nêu tên các vùng kinh tế trọng điểm (Bắc Bộ, miền Trung, phía Nam, ĐBSCL) và vai trò đầu tàu tăng trưởng.', 'Phân tích điều kiện hội tụ của vùng kinh tế trọng điểm phía Nam và Bắc Bộ.', 'Đánh giá vai trò lan tỏa của vùng kinh tế trọng điểm tới cả nước.', '', 'ĐL1, ĐL3'),
          u('Bài 29: Phát triển kinh tế và đảm bảo quốc phòng an ninh ở Biển Đông và các đảo, quần đảo', 'Nêu tài nguyên biển đảo (dầu khí, hải sản, giao thông biển, du lịch) và 2 huyện đảo Hoàng Sa, Trường Sa cùng các đảo lớn.', 'Phân tích chiến lược phát triển kinh tế biển bền vững gắn liền khẳng định chủ quyền quốc gia trên Biển Đông.', 'Liên hệ trách nhiệm học sinh tìm hiểu địa lí địa phương và bảo vệ chủ quyền biển đảo.', '', 'ĐL1, ĐL3'),
        ],
      },
    ],
  },
  'GDKT & PL': {
    10: [
      {
        chapterName: 'Phần Giáo dục Kinh tế (Kinh tế 10)',
        semester: 1,
        units: [
          u('Bài 1: Các hoạt động kinh tế cơ bản trong đời sống xã hội', 'Nêu 4 hoạt động kinh tế cơ bản (sản xuất, phân phối – trao đổi, tiêu dùng) và vai trò của từng hoạt động.', 'Phân tích mối quan hệ tác động qua lại giữa sản xuất và tiêu dùng trong thực tiễn.', 'Xác định hành vi tiêu dùng có trách nhiệm đối với sản phẩm Việt Nam.', '', 'NV, PL'),
          u('Bài 2: Các chủ thể của nền kinh tế', 'Phân biệt vai trò 4 chủ thể (người sản xuất, người tiêu dùng, chủ thể trung gian và Nhà nước).', 'Giải thích vai trò điều tiết, ổn định vĩ mô của chủ thể Nhà nước.', 'Đánh giá trách nhiệm xã hội của doanh nghiệp sản xuất và người tiêu dùng thông minh.', '', 'NV, TH'),
          u('Bài 3: Thị trường', 'Nêu khái niệm, các loại thị trường và 3 chức năng cơ bản của thị trường (thừa nhận, thông tin, điều tiết).', 'Phân tích phản ứng điều chỉnh sản xuất khi nhận tín hiệu giá cả từ thị trường.', 'Vận dụng hiểu biết thị trường để phân tích cơ hội kinh doanh nhỏ.', '', 'NV, GD'),
          u('Bài 4: Cơ chế thị trường', 'Nêu khái niệm cơ chế thị trường, khái niệm giá cả thị trường và ưu điểm/khuyết tật của cơ chế thị trường.', 'Giải thích vai trò bàn tay vô hình cạnh tranh thúc đẩy sáng tạo công nghệ và khuyết tật ô nhiễm/bất bình đẳng.', 'Phân tích vai trò điều tiết của Nhà nước khắc phục khuyết tật thị trường.', '', 'NV, TH'),
          u('Bài 5: Ngân sách nhà nước', 'Nêu khái niệm, đặc điểm, vai trò của ngân sách nhà nước và nguồn thu – nhiệm vụ chi chính.', 'Phân biệt nguồn thu thuế/phí và nhiệm vụ chi đầu tư phát triển, an sinh xã hội.', 'Giải thích nghĩa vụ công dân chấp hành nghiêm chỉnh pháp luật về thuế.', '', 'NV, PL'),
          u('Bài 6: Thuế', 'Nêu khái niệm, vai trò của thuế và phân biệt thuế trực thu (thuế TNCN, TNDN) với thuế gián thu (GTGT/VAT, tiêu thụ đặc biệt).', 'Giải thích lí do Nhà nước áp thuế tiêu thụ đặc biệt cao với thuốc lá, rượu bia.', 'Tính số thuế thu nhập/GTGT đơn giản trong tình huống mua bán thực tế.', '', 'NV, GD'),
          u('Bài 7: Sản xuất kinh doanh và các mô hình sản xuất kinh doanh', 'Phân biệt hộ kinh doanh, hợp tác xã và các loại hình doanh nghiệp (tư nhân, TNHH, cổ phần).', 'So sánh ưu điểm, hạn chế và trách nhiệm tài sản của từng mô hình kinh doanh.', 'Lựa chọn mô hình phù hợp cho ý tưởng khởi nghiệp nhỏ ở địa phương.', '', 'NV, GD'),
          u('Bài 8: Tín dụng và vai trò của tín dụng', 'Nêu khái niệm tín dụng (tin cậy, có hoàn trả, có lãi), đặc điểm và vai trò thúc đẩy sản xuất – tiêu dùng.', 'Phân tích nguyên tắc cân nhắc khả năng trả nợ trước khi vay tín dụng.', 'Đánh giá tác hại của "tín dụng đen" lãi suất cắt cổ và cách phòng tránh.', '', 'NV, PL'),
          u('Bài 9: Dịch vụ tín dụng', 'Phân biệt tín dụng ngân hàng (cho vay thế chấp/tín chấp), tín dụng thương mại và tín dụng nhà nước.', 'Lựa chọn hình thức vay phù hợp hoàn cảnh (sinh viên vay vốn học tập từ Ngân hàng Chính sách xã hội).', 'Tính toán lãi suất đơn và lập phương án trả nợ an toàn.', '', 'NV, GD'),
          u('Bài 10: Lập kế hoạch tài chính cá nhân', 'Nêu khái niệm, các loại kế hoạch tài chính cá nhân (ngắn/trung/dài hạn) và nguyên tắc chi tiêu hợp lí.', 'Phân biệt nhu cầu thiết yếu với mong muốn cá nhân trong phân bổ thu nhập.', 'Thiết lập bản kế hoạch tài chính cá nhân cho bản thân trong 1 tháng/1 năm.', '', 'GD, NV'),
        ],
      },
      {
        chapterName: 'Phần Giáo dục Pháp luật (Pháp luật 10)',
        semester: 2,
        units: [
          u('Bài 11: Khái niệm, đặc điểm và vai trò của pháp luật', 'Nêu khái niệm, 3 đặc điểm (tính quy phạm phổ biến, quyền lực bắt buộc chung, xác định chặt chẽ về hình thức) và vai trò của pháp luật.', 'Phân biệt quy phạm pháp luật với quy phạm đạo đức trong đời sống.', 'Giải thích vai trò pháp luật trong bảo vệ quyền, lợi ích hợp pháp của công dân.', '', 'PL, NV'),
          u('Bài 12: Hệ thống pháp luật và văn bản pháp luật Việt Nam', 'Nêu cấu trúc hệ thống pháp luật (quy phạm, chế định, ngành luật) và hệ thống văn bản quy phạm pháp luật.', 'Sắp xếp thứ bậc hiệu lực pháp lí từ Hiến pháp, Luật đến Nghị định, Thông tư.', 'Nhận diện văn bản áp dụng pháp luật với văn bản quy phạm pháp luật.', '', 'PL'),
          u('Bài 13: Thực hiện pháp luật', 'Phân biệt 4 hình thức thực hiện pháp luật: sử dụng, thi hành, tuân thủ và áp dụng pháp luật.', 'Xác định hình thức thực hiện pháp luật trong các tình huống giao thông, kinh doanh, xử phạt vi phạm.', 'Thực hành tự giác tuân thủ và thi hành pháp luật ở tuổi vị thành niên.', '', 'PL, GD'),
          u('Bài 14: Hiến pháp nước Cộng hòa xã hội chủ nghĩa Việt Nam về chế độ chính trị', 'Nêu vị trí pháp lí tối cao của Hiến pháp 2013 và các nguyên tắc chế độ chính trị nước ta.', 'Giải thích bản chất Nhà nước pháp quyền XHCN của nhân dân, do nhân dân, vì nhân dân.', 'Thực hiện quyền và nghĩa vụ công dân tuân thủ Hiến pháp.', '', 'PL'),
          u('Bài 15: Hiến pháp nước Cộng hòa xã hội chủ nghĩa Việt Nam về quyền con người, quyền và nghĩa vụ cơ bản của công dân', 'Nêu các quyền và nghĩa vụ cơ bản công dân theo Hiến pháp 2013 (chính trị, dân sự, kinh tế, văn hóa, xã hội).', 'Phân tích tình huống bảo vệ quyền riêng tư, tự do tín ngưỡng và nghĩa vụ bảo vệ Tổ quốc.', 'Phê phán hành vi xâm phạm quyền tự do, danh dự người khác.', '', 'PL, GD'),
          u('Bài 16: Hiến pháp nước Cộng hòa xã hội chủ nghĩa Việt Nam về kinh tế, văn hóa, giáo dục, khoa học, công nghệ và môi trường', 'Nêu quy định Hiến pháp về nền kinh tế nhiều thành phần và quốc sách hàng đầu giáo dục, KH&CN, bảo vệ môi trường.', 'Giải thích trách nhiệm bảo vệ tài nguyên, môi trường theo tinh thần Hiến pháp 2013.', 'Đề xuất hành động học sinh thực hiện bảo vệ môi trường xanh.', '', 'PL, GD'),
          u('Bài 17: Bộ máy nhà nước Cộng hòa xã hội chủ nghĩa Việt Nam', 'Nêu 4 hệ thống cơ quan (Quốc hội, Chính phủ, Tòa án nhân dân, Viện kiểm sát nhân dân) và chính quyền địa phương.', 'Phân biệt chức năng lập pháp, hành pháp và tư pháp giữa Quốc hội, Chính phủ và Tòa án.', 'Nhận diện đúng thẩm quyền cơ quan giải quyết vụ việc thực tế.', '', 'PL'),
          u('Bài 18: Hệ thống chính trị nước Cộng hòa xã hội chủ nghĩa Việt Nam', 'Nêu cấu trúc hệ thống chính trị (Đảng Cộng sản Việt Nam, Nhà nước CHXHCN Việt Nam, Mặt trận Tổ quốc và các tổ chức chính trị – xã hội).', 'Phân tích vai trò lãnh đạo của Đảng và quyền làm chủ của nhân dân qua Mặt trận Tổ quốc.', 'Liên hệ vai trò Đoàn TNCS Hồ Chí Minh trong trường học.', '', 'PL, GD'),
          u('Bài 19: Pháp luật về bảo vệ Tổ quốc', 'Nêu các nguyên tắc phòng thủ đất nước và quy định cơ bản Luật Nghĩa vụ quân sự, an ninh quốc gia.', 'Giải thích trách nhiệm thanh niên thực hiện nghĩa vụ quân sự và giữ gìn trật tự an toàn xã hội.', 'Phê phán hành vi trốn tránh nghĩa vụ hoặc phát tán thông tin sai trái trên mạng.', '', 'PL, GD'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Phần Giáo dục Kinh tế (Kinh tế 11)',
        semester: 1,
        units: [
          u('Bài 1: Cạnh tranh trong nền kinh tế thị trường', 'Nêu khái niệm, nguyên nhân và hai mặt cạnh tranh lành mạnh với cạnh tranh không lành mạnh.', 'Phân biệt hành vi cạnh tranh lành mạnh (nâng chất lượng, giảm giá thành) và không lành mạnh (hàng giả, nói xấu).', 'Đánh giá thái độ ứng xử đúng pháp luật trong cạnh tranh kinh doanh.', '', 'NV, PL'),
          u('Bài 2: Cung – cầu trong nền kinh tế thị trường', 'Nêu khái niệm cung, cầu, nhân tố ảnh hưởng cung – cầu và quy luật cung – cầu quyết định giá cả.', 'Phân tích biến động giá nông sản/hàng hóa khi cung vượt cầu hoặc cầu vượt cung.', 'Vận dụng quy luật cung – cầu đề xuất quyết định tiêu dùng và sản xuất thông minh.', '', 'NV, TH'),
          u('Bài 3: Lạm phát', 'Nêu khái niệm lạm phát, các mức độ (vừa phải, phi mã, siêu lạm phát), nguyên nhân và hậu quả lạm phát.', 'Phân tích tác động lạm phát cao đến tiền lương thực tế người lao động và lãi suất.', 'Đề xuất hành vi tiết kiệm, quản lí tài chính thích ứng bối cảnh lạm phát.', '', 'NV, TH'),
          u('Bài 4: Thất nghiệp', 'Nêu khái niệm thất nghiệp, các loại hình (tạm thời, cơ cấu, chu kì) và nguyên nhân, hậu quả.', 'Phân tích giải pháp kiểm soát thất nghiệp qua đào tạo nghề và hỗ trợ doanh nghiệp.', 'Xác định giải pháp nâng cao tay nghề, ngoại ngữ để tránh thất nghiệp sau tốt nghiệp.', '', 'NV, GD'),
          u('Bài 5: Thị trường lao động và việc làm', 'Phân biệt khái niệm thị trường lao động với việc làm và mối quan hệ cung – cầu lao động.', 'Phân tích xu hướng tuyển dụng ngành công nghệ, xanh hóa và dịch vụ chất lượng cao.', 'Định hướng rèn luyện năng lực đáp ứng yêu cầu thị trường lao động hiện đại.', '', 'NV, GD'),
          u('Bài 6: Ý tưởng, cơ hội kinh doanh và các năng lực cần thiết của người kinh doanh', 'Nêu nguồn hình thành ý tưởng kinh doanh, cách nhận diện cơ hội và 4 năng lực người kinh doanh.', 'Phân tích điểm mạnh – yếu của một ý tưởng kinh doanh khả thi tại địa phương.', 'Đánh giá mức độ sẵn sàng năng lực bản thân với ý tưởng khởi nghiệp.', '', 'GD, NV'),
          u('Bài 7: Đạo đức kinh doanh', 'Nêu khái niệm và các biểu hiện cốt lõi của đạo đức kinh doanh (trung thực, tôn trọng pháp luật, bảo vệ môi trường, công bằng).', 'Đánh giá hành vi gian lận thương mại, sản xuất hàng nhái dưới góc độ đạo đức và pháp luật.', 'Giải quyết tình huống giữ vững chữ tín trong kinh doanh.', '', 'GD, PL'),
          u('Bài 8: Văn hóa tiêu dùng', 'Nêu khái niệm văn hóa tiêu dùng và đặc điểm văn hóa tiêu dùng người Việt (kế thừa truyền thống, cởi mở, trách nhiệm).', 'Phân biệt tiêu dùng hợp lí – bền vững với tiêu dùng phô trương, chạy theo trào lưu.', 'Xây dựng thói quen tiêu dùng văn minh, ưu tiên hàng Việt chất lượng và thân thiện môi trường.', '', 'GD, NV'),
        ],
      },
      {
        chapterName: 'Phần Giáo dục Pháp luật (Pháp luật 11)',
        semester: 2,
        units: [
          u('Bài 9: Quyền bình đẳng của công dân trước pháp luật', 'Nêu khái niệm công dân bình đẳng về quyền, nghĩa vụ và trách nhiệm pháp lí.', 'Phân tích tình huống xử phạt công minh không phân biệt chức vụ, địa vị, giàu nghèo.', 'Phê phán hành vi bao che hoặc phân biệt đối xử trái pháp luật.', '', 'PL'),
          u('Bài 10: Bình đẳng giới trong các lĩnh vực', 'Nêu quy định bình đẳng giới trong chính trị, kinh tế, lao động, giáo dục và gia đình.', 'Phát hiện và phân tích hành vi định kiến giới trong phân công lao động hoặc tuyển dụng.', 'Đề xuất hành động thúc đẩy bình đẳng giới tại trường học và gia đình.', '', 'PL, GD'),
          u('Bài 11: Quyền bình đẳng giữa các dân tộc', 'Nêu quy định Hiến pháp và pháp luật về bình đẳng giữa 54 dân tộc trên mọi lĩnh vực chính trị, kinh tế, văn hóa.', 'Giải thích ý nghĩa các chính sách hỗ trợ vùng đồng bào dân tộc thiểu số và miền núi.', 'Phê phán hành vi kì thị, chia rẽ khối đại đoàn kết các dân tộc.', '', 'PL, GD'),
          u('Bài 12: Quyền bình đẳng giữa các tôn giáo', 'Nêu nội dung quyền tự do tín ngưỡng, tôn giáo và nguyên tắc bình đẳng, hoạt động trong khuôn khổ pháp luật của các tôn giáo.', 'Phân biệt tín ngưỡng lành mạnh với mê tín dị đoan, lợi dụng tôn giáo.', 'Ứng xử tôn trọng quyền tự do tín ngưỡng của mọi người.', '', 'PL, GD'),
          u('Bài 13: Quyền và nghĩa vụ của công dân trong tham gia quản lí nhà nước và xã hội', 'Nêu hai hình thức tham gia quản lí nhà nước (trực tiếp và gián tiếp) ở cấp trung ương và cơ sở.', 'Phân biệt quyền biểu quyết trưng cầu ý dân, góp ý dự thảo luật với hoạt động giám sát cơ sở.', 'Thực hiện trách nhiệm tham gia xây dựng đời sống văn hóa khu dân cư.', '', 'PL'),
          u('Bài 14: Quyền và nghĩa vụ của công dân về bầu cử và ứng cử', 'Nêu độ tuổi (18 bầu cử, 21 ứng cử), 4 nguyên tắc bầu cử (phổ thông, bình đẳng, trực tiếp, bỏ phiếu kín) và các trường hợp không được bầu cử.', 'Xác định hành vi vi phạm nguyên tắc bỏ phiếu kín hoặc bầu hộ.', 'Giải thích ý nghĩa lá phiếu công dân lựa chọn đại biểu Quốc hội, HĐND.', '', 'PL'),
          u('Bài 15: Quyền và nghĩa vụ của công dân về khiếu nại, tố cáo', 'Phân biệt khái niệm, chủ thể, mục đích và quy trình của quyền khiếu nại với quyền tố cáo.', 'Chọn đúng hình thức khiếu nại hay tố cáo cho tình huống bị xử phạt sai hoặc phát hiện tham nhũng.', 'Xử lí tình huống không lợi dụng khiếu nại, tố cáo để vu khống người khác.', '', 'PL, GD'),
          u('Bài 16: Quyền và nghĩa vụ của công dân về bảo vệ Tổ quốc', 'Nêu nội dung quyền và nghĩa vụ bảo vệ Tổ quốc và nghĩa vụ bảo đảm an ninh quốc gia.', 'Phân tích trách nhiệm của học sinh THPT trong học tập giáo dục quốc phòng an ninh và phòng chống tệ nạn.', 'Phê phán hành vi tiếp tay thông tin xấu độc gây mất an ninh mạng.', '', 'PL, GD'),
          u('Bài 17: Quyền bất khả xâm phạm về thân thể và quyền được pháp luật bảo hộ về tính mạng, sức khỏe, danh dự, nhân phẩm', 'Nêu quy định không ai bị bắt nếu không có quyết định Tòa án/Viện kiểm sát trừ phạm tội quả tang; cấm xâm phạm tính mạng, danh dự.', 'Phân biệt hành vi vi phạm quyền bất khả xâm phạm về thân thể với quyền được bảo hộ sức khỏe, danh dự.', 'Xử lí đúng pháp luật khi bị bôi nhọ trên mạng xã hội hoặc xô xát học đường.', '', 'PL, GD'),
          u('Bài 18: Quyền bất khả xâm phạm về chỗ ở', 'Nêu quy định bảo vệ chỗ ở công dân và các trường hợp ngoại lệ khám xét chỗ ở theo trình tự pháp luật.', 'Phân tích hành vi tự ý xông vào nhà hoặc khám xét nhà người khác trái phép.', 'Giải thích ý nghĩa bảo vệ không gian riêng tư gia đình.', '', 'PL'),
          u('Bài 19: Quyền được bảo đảm an toàn và bí mật thư tín, điện thoại, điện tín', 'Nêu quy định bảo vệ bí mật thư tín, tin nhắn, email, cuộc gọi của mọi công dân.', 'Phân biệt trường hợp ngoại lệ kiểm soát thư tín bởi cơ quan có thẩm quyền theo luật.', 'Phê phán hành vi đọc trộm tin nhắn hoặc tung ảnh/email cá nhân người khác lên mạng.', '', 'PL, GD'),
          u('Bài 20: Quyền và nghĩa vụ của công dân về tự do ngôn luận, báo chí và tiếp cận thông tin', 'Nêu nội dung quyền tự do ngôn luận, tự do báo chí, tiếp cận thông tin công khai và giới hạn không vu khống, bịa đặt.', 'Phân tích trách nhiệm khi bình luận, chia sẻ tin tức trên không gian mạng theo Luật An ninh mạng.', 'Rèn luyện kĩ năng kiểm chứng thông tin và phát biểu mang tính xây dựng.', '', 'PL, GD'),
          u('Bài 21: Quyền và nghĩa vụ của công dân về tự do tín ngưỡng và tôn giáo', 'Nêu quyền theo hoặc không theo tôn giáo và nghĩa vụ tôn trọng nơi thờ tự, không lợi dụng tín ngưỡng trục lợi.', 'Giải quyết tình huống tôn trọng sự khác biệt tôn giáo trong lớp học.', 'Tuyên truyền nếp sống văn minh chống mê tín dị đoan.', '', 'PL, GD'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Phần Giáo dục Kinh tế (Kinh tế 12)',
        semester: 1,
        units: [
          u('Bài 1: Tăng trưởng và phát triển kinh tế', 'Phân biệt tăng trưởng kinh tế (GDP, GNI) với phát triển kinh tế (cơ cấu tiến bộ, công bằng xã hội, HDI, bền vững).', 'Giải thích mối quan hệ giữa tăng trưởng kinh tế với xóa đói giảm nghèo và bảo vệ môi trường.', 'Đánh giá chỉ tiêu phát triển bền vững qua số liệu thực tiễn Việt Nam.', '', 'NV, TH'),
          u('Bài 2: Hội nhập kinh tế quốc tế', 'Nêu sự tất yếu khách quan, 3 cấp độ hội nhập (song phương, khu vực, toàn cầu) và các hình thức hội nhập (thương mại, đầu tư FDI/ODA, dịch vụ).', 'Phân tích cơ hội mở rộng thị trường và thách thức cạnh tranh khốc liệt khi Việt Nam tham gia FTA.', 'Xác định thái độ chủ động nâng cao chất lượng học tập đáp ứng hội nhập quốc tế.', '', 'NV, TH'),
          u('Bài 3: Bảo hiểm', 'Nêu khái niệm, vai trò bảo hiểm và phân biệt bảo hiểm xã hội (BHXH), bảo hiểm y tế (BHYT), bảo hiểm thất nghiệp (BHTN), bảo hiểm thương mại.', 'Xác định quyền lợi được chi trả của BHYT học sinh và BHXH bắt buộc/tự nguyện.', 'Tư vấn lựa chọn loại hình bảo hiểm phù hợp cho người lao động tự do và học sinh.', '', 'NV, PL'),
          u('Bài 4: An sinh xã hội', 'Nêu vai trò và 4 chính sách cơ bản hệ thống an sinh xã hội (việc làm – thu nhập – giảm nghèo, bảo hiểm xã hội, trợ giúp xã hội, dịch vụ xã hội cơ bản).', 'Phân tích ý nghĩa chính sách an sinh xã hội bảo đảm công bằng, ổn định đời sống người yếu thế.', 'Tham gia các hoạt động thiện nguyện, hỗ trợ cộng đồng có hoàn cảnh khó khăn.', '', 'NV, GD'),
          u('Bài 5: Lập kế hoạch kinh doanh', 'Nêu khái niệm kế hoạch kinh doanh và các bước lập kế hoạch (ý tưởng, mục tiêu, phân tích thị trường, tài chính – nhân sự – rủi ro).', 'Phân tích tính khả thi về vốn, nguồn khách hàng và giải pháp xử lí rủi ro của một kế hoạch kinh doanh.', 'Hoàn thiện khung kế hoạch kinh doanh nhỏ cho sản phẩm thủ công hoặc dịch vụ học tập.', '', 'GD, NV'),
          u('Bài 6: Trách nhiệm xã hội của doanh nghiệp', 'Nêu 4 nhóm trách nhiệm xã hội của doanh nghiệp (kinh tế, pháp lí, đạo đức, nhân văn/từ thiện).', 'Phân tích hậu quả khi doanh nghiệp xả thải gây ô nhiễm hoặc trốn đóng BHXH người lao động.', 'Đề xuất hành vi ủng hộ doanh nghiệp sản xuất xanh, có trách nhiệm cộng đồng.', '', 'GD, PL'),
          u('Bài 7: Quản lí thu, chi trong gia đình', 'Nêu vai trò quản lí thu – chi gia đình và các bước lập kế hoạch thu – chi cân đối, có quỹ dự phòng.', 'Tính toán cân đối các khoản chi thiết yếu và chi không thiết yếu theo tỉ lệ thu nhập hộ gia đình.', 'Đề xuất cách giúp gia đình tiết kiệm năng lượng, tăng thu nhập hợp lí và kiểm soát chi tiêu.', '', 'GD, NV'),
        ],
      },
      {
        chapterName: 'Phần Giáo dục Pháp luật (Pháp luật 12)',
        semester: 2,
        units: [
          u('Bài 8: Quyền và nghĩa vụ của công dân về kinh doanh và nộp thuế', 'Nêu quyền tự do kinh doanh những ngành nghề pháp luật không cấm và nghĩa vụ đăng kí kinh doanh, kê khai nộp thuế đủ – đúng hạn.', 'Phân biệt ngành nghề cấm kinh doanh với ngành nghề kinh doanh có điều kiện.', 'Giải quyết tình huống vi phạm quy định an toàn vệ sinh thực phẩm hoặc trốn thuế.', '', 'PL, NV'),
          u('Bài 9: Quyền và nghĩa vụ của công dân về sở hữu tài sản và nghĩa vụ tôn trọng tài sản của người khác', 'Nêu 3 quyền năng quyền sở hữu (chiếm hữu, sử dụng, định đoạt) và nghĩa vụ tôn trọng tài sản hợp pháp người khác.', 'Phân biệt hành vi sử dụng hợp pháp với hành vi chiếm đoạt, hủy hoại hoặc chậm trả tài sản mượn.', 'Xử lí tình huống nhặt được tài sản đánh rơi đúng quy định Bộ luật Dân sự.', '', 'PL, GD'),
          u('Bài 10: Quyền và nghĩa vụ của công dân trong hôn nhân và gia đình', 'Nêu các nguyên tắc hôn nhân (tự nguyện, tiến bộ, một vợ một chồng, độ tuổi nam ≥20, nữ ≥18) và quyền/nghĩa vụ giữa vợ chồng – cha mẹ – con.', 'Phát hiện hành vi tảo hôn, ép hôn, bạo lực gia đình và biết cách trình báo hỗ trợ.', 'Thực hiện bổn phận hiếu thảo, tôn trọng, chia sẻ việc gia đình.', '', 'PL, GD'),
          u('Bài 11: Quyền và nghĩa vụ của công dân trong học tập', 'Nêu quyền học tập không hạn chế, bình đẳng cơ hội, được phát triển tài năng và nghĩa vụ chấp hành nội quy, hoàn thành bậc phổ cập.', 'Phân tích hành vi xâm phạm quyền học tập hoặc gian lận thi cử.', 'Thực hiện học tập chủ động, trung thực và giúp bạn cùng tiến bộ.', '', 'PL, GD'),
          u('Bài 12: Quyền và nghĩa vụ của công dân trong bảo vệ, chăm sóc sức khoẻ và bảo đảm an sinh xã hội', 'Nêu quyền được khám chữa bệnh, giữ bí mật bệnh án, quyền hưởng an sinh xã hội và nghĩa vụ đóng BHYT, phòng chống dịch bệnh.', 'Phân biệt quyền được cấp cứu kịp thời với hành vi trục lợi quỹ BHYT.', 'Thực hiện nếp sống vệ sinh, tham gia BHYT đầy đủ và tuyên truyền phòng dịch.', '', 'PL, GD'),
          u('Bài 13: Quyền và nghĩa vụ của công dân về bảo vệ di sản văn hoá, môi trường và tài nguyên thiên nhiên', 'Nêu trách nhiệm bảo vệ di tích lịch sử, danh lam thắng cảnh, bảo vệ nguồn nước – không khí – rừng và chấp hành xử phạt vi phạm môi trường.', 'Phân biệt hành vi bảo tồn di sản đúng luật với việc khắc tên, hủy hoại cổ vật hay buôn bán động vật quý hiếm.', 'Tham gia bảo vệ cảnh quan môi trường xanh – sạch – đẹp ở địa phương.', '', 'PL, GD'),
          u('Bài 14: Một số quyền và nghĩa vụ công dân về bảo vệ môi trường, tài nguyên (hoặc quyền dân chủ cơ bản nâng cao)', 'Hệ thống hóa quy định pháp luật liên quan đến khiếu nại, tố cáo, quyền tiếp cận thông tin và tham gia bảo vệ lợi ích cộng đồng.', 'Phân tích tình huống công dân thực hiện quyền giám sát và bảo vệ lợi ích công cộng đúng trình tự.', 'Ứng xử văn minh, thượng tôn pháp luật khi giải quyết mâu thuẫn dân sự.', '', 'PL'),
          u('Bài 15: Một số nội dung cơ bản của pháp luật lao động', 'Nêu nguyên tắc hợp đồng lao động, độ tuổi lao động, thời giờ làm việc – nghỉ ngơi, tiền lương và quy định lao động chưa thành niên (15–18 tuổi).', 'Phát hiện điều khoản trái luật khi bóc lột sức lao động hoặc giữ giấy tờ tùy thân người lao động.', 'Vận dụng quy định bảo vệ quyền lợi bản thân khi đi làm thêm hợp pháp.', '', 'PL, GD'),
          u('Bài 16: Một số nội dung cơ bản của pháp luật hình sự', 'Nêu khái niệm tội phạm, độ tuổi chịu trách nhiệm hình sự (từ đủ 14 tuổi với tội đặc biệt nghiêm trọng, đủ 16 tuổi với mọi tội phạm) và các loại hình phạt.', 'Phân biệt tội phạm hình sự với vi phạm hành chính thông thường.', 'Nêu cao ý thức phòng tránh ma túy, bạo lực học đường và tội phạm công nghệ cao.', '', 'PL, GD'),
          u('Bài 17: Một số nội dung cơ bản của pháp luật quốc tế', 'Nêu khái niệm, vai trò pháp luật quốc tế, các nguyên tắc cơ bản của Hiến chương LHQ và mối quan hệ với pháp luật quốc gia.', 'Giải thích nguyên tắc giải quyết tranh chấp bằng biện pháp hòa bình, tôn trọng độc lập chủ quyền.', 'Liên hệ việc Việt Nam nội luật hóa điều ước quốc tế vào bảo vệ quyền con người, thương mại.', '', 'PL'),
          u('Bài 18: Một số nội dung cơ bản của Công ước Liên hợp quốc về Luật Biển năm 1982 và pháp luật Việt Nam về biển, đảo', 'Nêu ranh giới và chế độ pháp lí các vùng biển theo UNCLOS 1982 (Nội thủy, Lãnh hải 12 hải lí, Tiếp giáp 24 hải lí, Đặc quyền kinh tế 200 hải lí, Thềm lục địa).', 'Phân biệt quyền chủ quyền đầy đủ ở Nội thủy – Lãnh hải với quyền chủ quyền kinh tế ở Vùng đặc quyền kinh tế.', 'Giải thích đường lối kiên trì đấu tranh hòa bình bảo vệ chủ quyền Hoàng Sa, Trường Sa dựa trên UNCLOS 1982.', '', 'PL, GD'),
        ],
      },
    ],
  },
  'Công nghệ': {
    10: [
      {
        chapterName: 'Chương I. Đại cương về công nghệ',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Công nghệ và đời sống', 'Phân biệt khoa học, kĩ thuật với công nghệ; nêu vai trò tích cực và tác động mặt trái của công nghệ.', 'Giải thích mối liên hệ hỗ trợ giữa tự nhiên – khoa học – công nghệ – đời sống.', 'Đề xuất sử dụng công nghệ thân thiện môi trường trong sinh hoạt.', '', 'CN1, CN2'),
          u('Bài 2: Hệ thống kĩ thuật', 'Nêu khái niệm hệ thống kĩ thuật và 3 thành phần cấu trúc (đầu vào, bộ phận xử lí, đầu ra) kèm mạch hở/kín.', 'Phân tích cấu trúc đầu vào – xử lí – đầu ra của bàn là tự động, điều hòa hoặc tủ lạnh.', 'Vẽ sơ đồ khối một hệ thống kĩ thuật đơn giản trong gia đình.', '', 'CN1, CN3'),
          u('Bài 3: Công nghệ phổ biến', 'Nêu khái niệm và ứng dụng công nghệ luyện kim, cơ khí chế tạo, điện – quang và điều khiển tự động.', 'Phân biệt công nghệ gia công truyền thống (tiện, phay) với gia công CNC.', 'Lựa chọn công nghệ chế tạo phù hợp cho sản phẩm cơ khí/điện phổ biến.', '', 'CN1, CN2'),
          u('Bài 4: Một số công nghệ mới', 'Nêu đặc trưng cốt lõi của công nghệ nano, vật liệu mới, năng lượng tái tạo, AI, IoT và in 3D.', 'Phân tích ưu thế ứng dụng công nghệ in 3D, năng lượng mặt trời và AI trong sản xuất hiện đại.', 'Đề xuất ứng dụng một công nghệ mới giải quyết vấn đề thực tiễn học đường.', '', 'CN1, CN3'),
          u('Bài 5: Đánh giá công nghệ', 'Nêu các tiêu chí cơ bản đánh giá sản phẩm công nghệ (hiệu quả, kinh tế, an toàn, thẩm mĩ, môi trường).', 'So sánh đánh giá hai sản phẩm công nghệ cùng chức năng (đèn sợi đốt vs đèn LED; xe xăng vs xe điện).', 'Lựa chọn sản phẩm gia dụng tiết kiệm năng lượng cho gia đình.', '', 'CN2, CN3'),
          u('Bài 6: Cách mạng công nghiệp', 'Nêu đặc trưng 4 cuộc cách mạng công nghiệp từ cơ khí hóa đến chuyển đổi số.', 'Phân tích tác động tích cực và thách thức việc làm của Cách mạng công nghiệp 4.0.', 'Xác định kĩ năng số cần rèn luyện trong kỉ nguyên 4.0.', '', 'CN1, CN2'),
          u('Bài 7: Ngành nghề kĩ thuật, công nghệ', 'Nêu các nhóm ngành kĩ thuật cơ khí, điện, điện tử, xây dựng và tố chất nghề nghiệp.', 'Phân tích nhu cầu nhân lực khối ngành STEM kĩ thuật tại Việt Nam.', 'Định hướng lựa chọn tổ hợp môn phù hợp ngành kĩ thuật yêu thích.', '', 'CN2'),
        ],
      },
      {
        chapterName: 'Chương II. Vẽ kĩ thuật (Thiết kế và Công nghệ 10)',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 8: Bản vẽ kĩ thuật và tiêu chuẩn trình bày bản vẽ kĩ thuật', 'Nêu vai trò bản vẽ kĩ thuật và tiêu chuẩn khổ giấy (A0–A4), tỉ lệ, nét vẽ, ghi kích thước.', 'Đọc tên gọi và công dụng từng loại nét vẽ (liền đậm, liền mảnh, đứt mảnh, gạch chấm mảnh).', 'Kiểm tra và sửa lỗi trình bày ghi kích thước trên bản vẽ cơ bản.', '', 'CN1, CN4'),
          u('Bài 9: Hình chiếu vuông góc', 'Nêu phương pháp chiếu góc thứ nhất (3 hình chiếu: đứng, bằng, cạnh) và vị trí sắp xếp các hình chiếu.', 'Đọc mối liên hệ ba hình chiếu từ vật thể khối chữ L, khối trụ, khối nón cụt.', 'Vẽ 3 hình chiếu vuông góc của vật thể đơn giản đúng vị trí tiêu chuẩn.', '', 'CN1, CN4'),
          u('Bài 10: Hình cắt và mặt cắt', 'Phân biệt khái niệm mặt cắt (chập, rời) và hình cắt (toàn bộ, bán phần, cục bộ) để diễn tả kết cấu bên trong.', 'Đọc vị trí mặt phẳng cắt và phần rỗng bên trong chi tiết qua hình cắt trên bản vẽ.', 'Vẽ hình cắt toàn bộ hoặc một nửa chi tiết đối xứng có lỗ rỗng.', '', 'CN1, CN4'),
          u('Bài 11: Hình chiếu trục đo', 'Nêu hai loại hình chiếu trục đo chính (vuông góc đều: góc trục 120°, hệ số biến dạng p=q=r=1; xiên góc cân).', 'Xác định hình dạng 3D của khối hộp cắt vát từ ba hình chiếu vuông góc.', 'Vẽ hình chiếu trục đo vuông góc đều của khối đơn giản.', '', 'CN1, CN4'),
          u('Bài 12: Hình chiếu phối cảnh', 'Nêu khái niệm điểm tụ, đường chân trời và phân biệt hình chiếu phối cảnh 1 điểm tụ với 2 điểm tụ.', 'Nhận diện bản vẽ phối cảnh kiến trúc nhà ở, công trình dân dụng.', 'Phác thảo phối cảnh 1 điểm tụ khối hộp đơn giản.', '', 'CN1, CN4'),
          u('Bài 13: Biểu diễn quy ước ren', 'Nêu quy ước vẽ ren ngoài (ren trục) và ren trong (ren lỗ), kí hiệu ren hệ mét M.', 'Đọc thông số kí hiệu ren (VD: M20×1,5) và phân biệt ren ngoài với ren lỗ qua nét vẽ.', 'Kiểm tra lắp ghép đúng khớp nối bu lông – đai ốc trên bản vẽ lắp.', '', 'CN1, CN4'),
          u('Bài 14: Bản vẽ cơ khí', 'Phân biệt nội dung của bản vẽ chi tiết và bản vẽ lắp.', 'Đọc khung tên, yêu cầu kĩ thuật và trình tự tháo lắp chi tiết trên bản vẽ cơ khí.', 'Đọc kích thước chung, kích thước lắp ghép của bộ ròng rọc/giá đỡ.', '', 'CN4'),
          u('Bài 15: Bản vẽ xây dựng', 'Nêu nội dung mặt bằng, mặt đứng, mặt cắt trong bản vẽ nhà.', 'Đọc được kích thước phòng, vị trí cửa đi, cửa sổ và cầu thang trên mặt bằng bản vẽ nhà.', 'Phân tích công năng bố trí phòng khách – bếp – phòng ngủ hợp lí.', '', 'CN4'),
          u('Bài 16: Vẽ kĩ thuật với sự trợ giúp của máy tính', 'Nêu khái niệm CAD và ưu điểm phần mềm thiết kế hỗ trợ máy tính (AutoCAD, SolidWorks).', 'Mô tả quy trình lập bản vẽ 2D/3D cơ bản bằng phần mềm CAD.', 'So sánh hiệu suất chỉnh sửa bản vẽ tay với phần mềm CAD.', '', 'CN1, CN4'),
        ],
      },
      {
        chapterName: 'Chương III. Thiết kế kĩ thuật',
        semester: 2,
        units: [
          u('Bài 17: Khái quát về thiết kế kĩ thuật', 'Nêu khái niệm, vai trò của thiết kế kĩ thuật và một số ngành nghề thiết kế sản phẩm.', 'Phân biệt hoạt động thiết kế kĩ thuật với chế tạo sản xuất hàng loạt.', 'Đề xuất cải tiến công năng một đồ dùng học tập hằng ngày.', '', 'CN1, CN3'),
          u('Bài 18: Quy trình thiết kế kĩ thuật', 'Nêu đúng trình tự 6 bước quy trình thiết kế kĩ thuật (Xác định vấn đề → Tìm hiểu → Đề xuất giải pháp → Lập bản thiết kế → Làm nguyên mẫu và thử nghiệm → Đánh giá và điều chỉnh).', 'Xác định mục tiêu từng bước thử nghiệm và vòng lặp phản hồi điều chỉnh thiết kế.', 'Áp dụng quy trình 6 bước lập kế hoạch làm giá đỡ điện thoại/đèn học tái chế.', '', 'CN3'),
          u('Bài 19: Những yếu tố ảnh hưởng đến thiết kế kĩ thuật', 'Nêu 5 yếu tố chính ảnh hưởng tới sản phẩm (nhu cầu thị trường, thẩm mĩ, vật liệu/công nghệ, kinh tế/giá thành, môi trường/an toàn).', 'Phân tích yếu tố chi phối trong thiết kế xe lăn cho người khuyết tật hoặc đồ chơi trẻ em.', 'Cân đối giữa tính năng, vật liệu bền nhẹ và chi phí giá thành sản phẩm.', '', 'CN2, CN3'),
          u('Bài 20: Nguyên tắc thiết kế kĩ thuật', 'Nêu 4 nguyên tắc thiết kế tối ưu (tối ưu hóa chức năng, tiết kiệm tài nguyên/năng lượng, bảo vệ môi trường, phát triển bền vững).', 'Đánh giá sản phẩm theo nguyên tắc nhân trắc học (ergonomics) vừa tay người dùng.', 'Vận dụng nguyên tắc tiết kiệm vật liệu đề xuất bao bì sản phẩm xanh.', '', 'CN2, CN3'),
          u('Bài 21: Phương pháp, phương tiện hỗ trợ thiết kế kĩ thuật', 'Nêu các phương pháp sáng tạo (tư duy não công Brainstorming, SCAMPER, bản đồ tư duy) và phương tiện mô phỏng số.', 'Sử dụng kĩ thuật SCAMPER (Thay thế, Kết hợp, Điều chỉnh, Loại bỏ...) phát triển ý tưởng mới.', 'Thực hành phác thảo ý tưởng cải tiến đồ dùng bằng phương pháp SCAMPER.', '', 'CN3, CN4'),
        ],
      },
    ],
    11: [
      {
        chapterName: 'Chương I. Giới thiệu chung về cơ khí chế tạo',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Khái quát về cơ khí chế tạo', 'Nêu khái niệm, vai trò của cơ khí chế tạo và đặc điểm sản phẩm cơ khí.', 'Phân tích các công đoạn cơ bản chế tạo một sản phẩm cơ khí hoàn chỉnh.', 'Liên hệ vai trò cơ khí chế tạo đối với công nghiệp phụ trợ và nông nghiệp.', '', 'CN1, CN2'),
          u('Bài 2: Ngành nghề trong lĩnh vực cơ khí chế tạo', 'Nêu một số ngành nghề phổ biến (thiết kế sản phẩm, gia công cắt gọt, lắp ráp, bảo dưỡng cơ khí).', 'Phân biệt yêu cầu kiến thức – kĩ năng giữa kĩ sư thiết kế và thợ vận hành máy CNC.', 'Định hướng học tập môn Kĩ thuật gắn với công nghệ cơ khí.', '', 'CN2'),
        ],
      },
      {
        chapterName: 'Chương II. Vật liệu cơ khí',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 3: Tổng quan về vật liệu cơ khí', 'Nêu 4 nhóm tính chất cơ bản của vật liệu (cơ tính: độ bền, độ dẻo, độ cứng; lí tính; hóa tính; tính công nghệ).', 'Phân biệt khái niệm độ cứng, độ bền kéo và tính dễ rèn/dễ đúc của vật liệu.', 'Chọn nhóm tính chất ưu tiên khi làm dao cắt, lò xo hoặc vỏ máy.', '', 'CN1'),
          u('Bài 4: Vật liệu kim loại và hợp kim', 'Phân biệt kim loại đen (gang – thép theo tỉ lệ Carbon 2,14%) với kim loại màu (đồng, nhôm và hợp kim).', 'Giải thích sự khác nhau giữa gang xám, thép kết cấu xây dựng và thép hợp kim không gỉ.', 'Chọn vật liệu kim loại phù hợp chế tạo pít-tông, đường ray, lõi dây điện.', '', 'CN1, CN3'),
          u('Bài 5: Vật liệu phi kim loại', 'Nêu đặc điểm và công dụng của nhựa nhiệt dẻo (PE, PVC, ABS), nhựa nhiệt rắn và cao su kĩ thuật.', 'Phân biệt tính chất tái chế được của nhựa nhiệt dẻo so với nhựa nhiệt rắn.', 'Lựa chọn vật liệu phi kim phù hợp làm vỏ cách điện, ống dẫn nước, lốp xe.', '', 'CN1, CN3'),
          u('Bài 6: Vật liệu mới', 'Nêu đặc điểm nổi bật của vật liệu nano, vật liệu composite, hợp kim nhớ hình và gốm kĩ thuật.', 'Giải thích ưu thế nhẹ, bền vượt trội của sợi carbon composite trong ngành hàng không, xe điện.', 'Phân tích ứng dụng hợp kim nhớ hình trong y tế và kĩ thuật vũ trụ.', '', 'CN1, CN2'),
        ],
      },
      {
        chapterName: 'Chương III. Các phương pháp gia công cơ khí',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 7: Khái quát về gia công cơ khí', 'Phân biệt nhóm gia công không phoi (đúc, rèn, dập, hàn) và gia công có phoi (tiện, phay, khoan, mài).', 'Giải thích nguyên lí tạo hình dựa vào biến dạng dẻo/nóng chảy hay bóc tách lớp kim loại thừa.', 'Đề xuất phương pháp tạo phôi và gia công tinh cho chi tiết đơn giản.', '', 'CN1'),
          u('Bài 8: Một số phương pháp gia công cơ khí', 'Nêu nguyên lí cơ bản, chuyển động tạo hình của phương pháp đúc khuôn cát, hàn hồ quang, tiện, phay và khoan.', 'Phân biệt chuyển động chính – chuyển động chạy dao khi tiện trụ tròn với phay mặt phẳng.', 'Chọn phương pháp gia công đúng cho trục bậc, lỗ ren và rãnh then.', '', 'CN1, CN4'),
          u('Bài 9: Quy trình công nghệ gia công chi tiết', 'Nêu các bước lập quy trình công nghệ gia công một chi tiết cơ bản (nghiên cứu bản vẽ → chọn phôi → chọn thứ tự bước → chọn máy/dao → kiểm tra).', 'Sắp xếp thứ tự gia công hợp lí chi tiết chốt bậc hoặc đai ốc đơn giản.', 'Kiểm tra dung sai kích thước sau gia công bằng thước cặp, panme.', '', 'CN3, CN4'),
          u('Bài 10: Dự án: Chế tạo sản phẩm bằng phương pháp gia công cắt gọt', 'Nêu quy trình đo vạch dấu, cưa, đục, dũa, khoan gia công chi tiết kim loại nhỏ.', 'Thực hiện chọn dụng cụ cầm tay đúng kĩ thuật và bảo đảm an toàn lao động.', 'Đánh giá chất lượng độ phẳng và kích thước sản phẩm sau gia công.', '', 'CN3, CN4'),
        ],
      },
      {
        chapterName: 'Chương IV. Sản xuất cơ khí',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 11: Quá trình sản xuất cơ khí', 'Nêu 4 giai đoạn chính của quá trình sản xuất cơ khí (tạo phôi → gia công cơ → nhiệt luyện → lắp ráp & kiểm tra).', 'Phân tích vai trò kiểm soát chất lượng từng khâu bảo đảm sản phẩm đồng bộ.', 'Sắp xếp dây chuyền chế tạo sản phẩm cơ khí thông dụng.', '', 'CN1, CN3'),
          u('Bài 12: Dây chuyền sản xuất tự động với sự tham gia của robot', 'Nêu khái niệm dây chuyền sản xuất tự động cứng/linh hoạt và chức năng cánh tay robot công nghiệp.', 'Phân tích ưu điểm tăng năng suất, độ chính xác và thay thế lao động độc hại của robot hàn, sơn, lắp ráp.', 'Liên hệ ứng dụng robot công nghiệp trong nhà máy lắp ráp ô tô.', '', 'CN1, CN2'),
          u('Bài 13: Tự động hoá quá trình sản xuất dưới tác động của Cách mạng công nghiệp lần thứ 4', 'Nêu ứng dụng hệ thống sản xuất thông minh, cảm biến, kết nối IoT và máy CNC điều khiển số.', 'Giải thích khái niệm nhà máy thông minh (Smart Factory) tự giám sát và bảo trì dự đoán.', 'Phân tích yêu cầu chuyển đổi kĩ năng công nhân cơ khí trong nhà máy 4.0.', '', 'CN2, CN3'),
          u('Bài 14: An toàn lao động và bảo vệ môi trường trong sản xuất cơ khí', 'Nêu các quy tắc trang bị bảo hộ (kính, găng tay, giày) khi vận hành máy cắt gọt, máy hàn và biện pháp xử lí bụi/dầu thải.', 'Nhận diện nguyên nhân tai nạn lao động cơ khí và ô nhiễm tiếng ồn, nước thải dầu mỡ.', 'Đề xuất quy trình thu gom phoi kim loại, tái chế và thông gió nhà xưởng.', '', 'CN2, CN3'),
        ],
      },
      {
        chapterName: 'Chương V. Giới thiệu chung về cơ khí động lực',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 15: Khái quát về cơ khí động lực', 'Nêu cấu tạo hệ thống cơ khí động lực gồm 3 phần (nguồn động lực, hệ thống truyền lực, máy công tác).', 'Phân tích luồng truyền công suất trên máy cày, tàu thủy, máy bay và xe gắn máy.', 'Đánh giá vai trò cơ khí động lực trong cơ giới hóa giao thông, nông nghiệp.', '', 'CN1'),
          u('Bài 16: Ngành nghề trong lĩnh vực cơ khí động lực', 'Nêu một số nghề tiêu biểu (nghiên cứu thiết kế động cơ/ô tô, sản xuất lắp ráp, bảo dưỡng sửa chữa ô tô – xe máy).', 'Phân biệt công việc kĩ thuật viên chẩn đoán điện – điện tử ô tô với thợ sửa chữa máy.', 'Định hướng học tập gắn ngành cơ khí động lực và ô tô điện.', '', 'CN2'),
        ],
      },
      {
        chapterName: 'Chương VI. Động cơ đốt trong',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 17: Đại cương về động cơ đốt trong', 'Nêu định nghĩa, phân loại động cơ đốt trong (xăng/diesel, 2 kì/4 kì) và thông số điểm chết ĐCT, ĐCD, kì, dung tích xi lanh.', 'Tính thể tích công tác, thể tích toàn phần và tỉ số nén ε của xi lanh động cơ.', 'Phân biệt đặc điểm sử dụng động cơ xăng với động cơ diesel.', '', 'CN1, CN3'),
          u('Bài 18: Nguyên lí làm việc của động cơ đốt trong', 'Nêu diễn biến 4 kì (Nạp – Nén – Cháy dãn nở – Thải) của động cơ 4 kì và chu trình 2 kì.', 'So sánh điểm khác nhau giữa động cơ xăng 4 kì (dùng bugi) và diesel 4 kì (tự bốc cháy do áp suất cao).', 'Xác định kì sinh công duy nhất trong chu trình 4 kì và vai trò bánh đà.', '', 'CN1, CN3'),
          u('Bài 19: Các cơ cấu trong động cơ đốt trong', 'Nêu nhiệm vụ và cấu tạo chính của cơ cấu trục khuỷu thanh truyền (pít-tông, thanh truyền, trục khuỷu) và cơ cấu phân phối khí (xupap, trục cam).', 'Giải thích tỉ số truyền 1:2 từ trục khuỷu sang trục cam ở động cơ 4 kì.', 'Phân biệt cơ cấu xupap treo với xupap đặt và nhận diện các chi tiết trên sơ đồ.', '', 'CN1, CN4'),
          u('Bài 20: Các hệ thống trong động cơ đốt trong', 'Nêu nhiệm vụ hệ thống bôi trơn, làm mát (bằng nước/không khí), cung cấp nhiên liệu, khởi động và đánh lửa/xử lí khí thải.', 'Giải thích vai trò van hằng nhiệt trong hệ thống làm mát và bộ lọc/bơm cao áp.', 'Phân tích hậu quả khi thiếu dầu bôi trơn hoặc hỏng hệ thống làm mát động cơ.', '', 'CN1, CN3'),
        ],
      },
      {
        chapterName: 'Chương VII. Ô tô',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 21: Khái quát chung về ô tô', 'Nêu các phần chính cấu tạo ô tô (động cơ, khung vỏ, gầm, hệ thống điện) và các loại ô tô (xăng/diesel, hybrid, xe điện).', 'So sánh ưu điểm giảm phát thải của xe điện EV và xe lai Hybrid với xe động cơ đốt trong.', 'Đọc thông số kĩ thuật cơ bản của một mẫu xe ô tô.', '', 'CN1, CN2'),
          u('Bài 22: Hệ thống truyền lực', 'Nêu sơ đồ truyền mômen từ động cơ qua li hợp, hộp số, trục các đăng, truyền lực chính và vi sai tới bánh chủ động.', 'Giải thích công dụng bộ li hợp (ngắt nối êm dịu) và bộ vi sai khi xe vào cua.', 'Phân tích nguyên lí thay đổi tỉ số truyền qua hộp số khi xe leo dốc hay chạy cao tốc.', '', 'CN1, CN3'),
          u('Bài 23: Bánh xe và hệ thống treo ô tô', 'Nêu cấu tạo lốp, vành bánh xe, thông số kĩ thuật ghi trên lốp (VD: 205/55R16) và nhiệm vụ hệ thống treo (lò xo, giảm chấn).', 'Giải thích ý nghĩa bộ giảm chấn dập tắt dao động êm dịu cho xe.', 'Đọc chỉ số áp suất lốp, độ sâu gai lốp và cách bảo dưỡng an toàn.', '', 'CN3, CN4'),
          u('Bài 24: Hệ thống lái', 'Nêu nhiệm vụ, cấu tạo chính (vành tay lái, trục lái, cơ cấu lái, dẫn động lái trợ lực) và nguyên lí quay vòng đúng của hai bánh trước.', 'Giải thích tác dụng trợ lực lái điện/thủy lực giúp điều khiển xe nhẹ nhàng chính xác.', 'Phân tích sự cần thiết kiểm tra độ chụm và góc đặt bánh xe định kì.', '', 'CN1, CN3'),
          u('Bài 25: Hệ thống phanh (kèm nội dung An toàn khi tham gia giao thông)', 'Nêu nhiệm vụ, phân loại phanh đĩa – phanh tang trống và hệ thống chống bó cứng phanh ABS.', 'Giải thích nguyên lí chống khóa cứng bánh giữ khả năng đánh lái tránh vật cản của ABS.', 'Vận dụng tính toán khoảng cách dừng xe an toàn theo tốc độ và tuân thủ luật giao thông.', '', 'CN2, CN3'),
        ],
      },
    ],
    12: [
      {
        chapterName: 'Chương I. Giới thiệu chung về kĩ thuật điện',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 1: Giới thiệu tổng quan về kĩ thuật điện', 'Nêu khái niệm kĩ thuật điện và 4 khâu chính: sản xuất, truyền tải, phân phối và sử dụng điện năng.', 'Phân tích vai trò của kĩ thuật điện trong tự động hóa công nghiệp và đời sống hiện đại.', 'Liên hệ giải pháp giảm tổn thất điện năng và phát triển lưới điện thông minh.', '', 'CN1, CN2'),
          u('Bài 2: Ngành nghề trong lĩnh vực kĩ thuật điện', 'Nêu các nghề tiêu biểu (thiết kế hệ thống điện, vận hành lưới điện, lắp đặt sửa chữa thiết bị điện).', 'Phân biệt nhiệm vụ kĩ sư điện lực và kĩ thuật viên điện công nghiệp – dân dụng.', 'Định hướng rèn luyện an toàn và kiến thức cho ngành kĩ thuật điện.', '', 'CN2'),
        ],
      },
      {
        chapterName: 'Chương II. Hệ thống điện quốc gia',
        semester: 1,
        half: 'first',
        units: [
          u('Bài 3: Mạch điện xoay chiều ba pha', 'Nêu khái niệm nguồn điện 3 pha lệch nhau 120°, cách đấu hình sao (Y) – tam giác (Δ) và quan hệ U_d, U_p, I_d, I_p.', 'Tính điện áp dây/pha, dòng điện dây/pha và công suất trong mạch 3 pha đối xứng đấu sao và tam giác.', 'Chọn cách đấu sao hay tam giác phù hợp điện áp định mức của tải 3 pha (220/380V).', '', 'CN1, CN3'),
          u('Bài 4: Hệ thống điện quốc gia', 'Nêu cấu trúc lưới điện quốc gia (nguồn điện, lưới truyền tải 500kV/220kV, lưới phân phối 110kV trở xuống, trạm biến áp).', 'Giải thích lí do phải truyền tải điện năng đi xa ở cấp điện áp cao 220kV – 500kV.', 'Phân tích vai trò điều độ thống nhất hệ thống điện toàn quốc bảo đảm cân bằng cung – cầu.', '', 'CN1, CN2'),
          u('Bài 5: Sản xuất điện năng', 'Phân biệt nguyên lí phát điện của nhà máy thủy điện, nhiệt điện (than/khí), điện hạt nhân, điện mặt trời và điện gió.', 'So sánh ưu, nhược điểm tác động môi trường và tính ổn định công suất của các loại hình nguồn điện.', 'Đánh giá xu hướng phát triển năng lượng tái tạo thay thế nhiên liệu hóa thạch ở Việt Nam.', '', 'CN1, CN2'),
          u('Bài 6: Mạng điện sản xuất quy mô nhỏ', 'Nêu cấu trúc mạng điện hạ áp xí nghiệp/xưởng sản xuất quy mô nhỏ gồm trạm biến áp, tủ phân phối tổng, tủ động lực và tủ chiếu sáng.', 'Đọc sơ đồ nguyên lí mạng điện phân xưởng nhỏ và xác định tuyến cấp điện chính.', 'Tính toán chọn thiết bị đóng cắt bảo vệ phù hợp công suất phụ tải xưởng.', '', 'CN3, CN4'),
          u('Bài 7: Mạng điện hạ áp dùng trong sinh hoạt', 'Nêu thông số chuẩn mạng điện hạ áp dân dụng Việt Nam (220/380V – 50Hz) và sơ đồ từ trạm biến áp khu vực tới công tơ hộ gia đình.', 'Phân biệt cấp điện một pha 2 dây cho gia đình từ đường dây 3 pha 4 dây.', 'Giải thích lí do phân tải đều lên cả 3 pha ở khu dân cư.', '', 'CN1, CN3'),
        ],
      },
      {
        chapterName: 'Chương III. Hệ thống điện trong gia đình',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 8: Hệ thống điện trong gia đình', 'Nêu cấu trúc sơ đồ điện trong gia đình từ công tơ qua aptomat tổng, aptomat nhánh tới các mạch chiếu sáng và ổ cắm.', 'Phân biệt vai trò mạch nhánh công suất lớn (bình nóng lạnh, điều hòa, bếp từ) và mạch chiếu sáng.', 'Đọc sơ đồ nguyên lí và lắp đặt mạng điện một phòng ở.', '', 'CN1, CN4'),
          u('Bài 9: Thiết bị điện trong hệ thống điện gia đình', 'Nêu chức năng và thông số định mức của công tơ điện, cầu dao/aptomat (MCB, RCCB/ELCB chống giật), công tắc, ổ cắm, dây dẫn.', 'Tính toán chọn tiết diện dây dẫn đồng và dòng điện định mức Aptomat tổng theo tổng công suất tải.', 'Kiểm tra nguyên nhân nhảy aptomat khi quá tải hoặc rò điện.', '', 'CN3, CN4'),
          u('Bài 10: Thiết kế và lắp đặt mạch điện điều khiển trong gia đình', 'Nêu các bước thiết kế sơ đồ nguyên lí, sơ đồ lắp đặt mạch đèn cầu thang (2 công tắc 3 cực) hoặc mạch ổ cắm.', 'Vẽ đúng sơ đồ lắp đặt mạch điện chiếu sáng hai công tắc 3 cực điều khiển một đèn.', 'Kiểm tra an toàn, thông mạch trước khi đóng điện sử dụng.', '', 'CN3, CN4'),
        ],
      },
      {
        chapterName: 'Chương IV. An toàn điện và tiết kiệm điện năng',
        semester: 1,
        half: 'second',
        units: [
          u('Bài 11: An toàn điện', 'Nêu nguyên nhân tai nạn điện giật, điện áp/dòng điện nguy hiểm và biện pháp an toàn (nối đất bảo vệ, dùng aptomat chống rò, cách điện tốt).', 'Phân tích quy tắc xử trí khẩn cấp đúng kĩ thuật khi có người bị điện giật.', 'Thực hiện kiểm tra rò điện bằng bút thử điện và giữ khoảng cách an toàn lưới cao áp.', '', 'CN2, CN3'),
          u('Bài 12: Tiết kiệm điện năng', 'Nêu ý nghĩa kinh tế – môi trường của tiết kiệm điện và nhãn năng lượng hiệu suất cao 5 sao.', 'Tính sản lượng điện tiêu thụ hàng tháng (kWh) và tiền điện của các thiết bị gia đình.', 'Đề xuất các giải pháp sử dụng điện thông minh trong thiết kế, chọn mua và vận hành thiết bị.', '', 'CN2, CN3'),
        ],
      },
      {
        chapterName: 'Chương V. Giới thiệu chung về kĩ thuật điện tử',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 13: Khái quát về kĩ thuật điện tử', 'Nêu khái niệm, các lĩnh vực chính của kĩ thuật điện tử (tương tự, số, vi điều khiển, công suất) và ứng dụng.', 'Phân tích vai trò mạch điện tử điều khiển tự động trong gia dụng và y tế.', 'Liên hệ tác động công nghệ điện tử bán dẫn trong cuộc sống hiện đại.', '', 'CN1, CN2'),
          u('Bài 14: Ngành nghề và dịch vụ trong lĩnh vực kĩ thuật điện tử', 'Nêu một số vị trí việc làm (thiết kế mạch PCB, lập trình nhúng, bảo dưỡng sửa chữa thiết bị điện tử).', 'Phân tích yêu cầu kiến thức mạch điện tử và kĩ năng thực hành đo kiểm.', 'Định hướng học tập môn Công nghệ điện tử.', '', 'CN2'),
        ],
      },
      {
        chapterName: 'Chương VI. Linh kiện điện tử',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 15: Điện trở, tụ điện và cuộn cảm', 'Nêu công dụng, kí hiệu, đơn vị (Ω, F, H) và ứng xử dòng một chiều/xoay chiều của điện trở, tụ điện, cuộn cảm.', 'Đọc giá trị điện trở qua vòng màu 4 vạch và đọc trị số ghi trên tụ điện.', 'Chọn thông số điện trở hạn dòng bảo vệ đèn LED hoặc tụ lọc nguồn.', '', 'CN1, CN4'),
          u('Bài 16: Diode, transistor và mạch tích hợp IC', 'Nêu cấu tạo, tính dẫn điện một chiều của diode (chỉnh lưu, LED, Zener), chức năng khuếch đại/khóa của transistor lưỡng cực BJT và khái niệm IC.', 'Xác định cực Anode – Cathode diode và phân biệt transistor NPN – PNP qua kí hiệu, chiều dòng điện.', 'Giải thích mạch chỉnh lưu cầu diode tạo nguồn một chiều và mạch công tắc transistor.', '', 'CN1, CN4'),
          u('Bài 17: Thực hành: Mạch phát hiện dòng điện xoay chiều trong dây dẫn', 'Nêu nguyên lí cảm ứng từ trường quanh dây mang dòng điện kích thích transistor BJT bật đèn báo.', 'Lắp ráp mạch thử nghiệm đúng sơ đồ nguyên lí trên breadboard.', 'Kiểm tra và khắc phục lỗi lắp ngược chân transistor hoặc LED.', '', 'CN3, CN4'),
        ],
      },
      {
        chapterName: 'Chương VII. Điện tử tương tự',
        semester: 2,
        half: 'first',
        units: [
          u('Bài 18: Giới thiệu về điện tử tương tự', 'Phân biệt tín hiệu tương tự (liên tục theo thời gian và biên độ) với tín hiệu số và các mạch xử lí tín hiệu tương tự.', 'Đọc dạng sóng hình sin, biên độ, chu kì của tín hiệu tương tự.', 'Nêu ứng dụng mạch khuếch đại âm thanh, mạch điều chế tín hiệu.', '', 'CN1'),
          u('Bài 19: Khuếch đại thuật toán', 'Nêu kí hiệu, hai đầu vào (đảo -, không đảo +), đặc điểm khuếch đại lí tưởng và công thức hệ số khuếch đại mạch đảo, không đảo, cộng dùng Op-Amp.', 'Tính điện áp ra U_ra và hệ số khuếch đại G = -R_ht / R1 (mạch đảo) hoặc 1 + R_ht/R1 (mạch không đảo).', 'Thiết kế giá trị điện trở đạt hệ số khuếch đại mong muốn cho mạch cảm biến.', '', 'CN1, CN3'),
          u('Bài 20: Thực hành: Mạch khuếch đại đảo', 'Trình bày sơ đồ mạch khuếch đại đảo dùng IC Op-Amp (như LM741/LM358).', 'Đo điện áp đầu vào và đầu ra kiểm chứng độ lớn khuếch đại và tính đảo pha.', 'Phân tích hiện tượng bão hòa khi U_ra vượt quá nguồn cấp.', '', 'CN3, CN4'),
        ],
      },
      {
        chapterName: 'Chương VIII. Điện tử số',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 21: Tín hiệu số và các cổng logic cơ bản', 'Nêu biểu diễn nhị phân (mức logic 0/1) của tín hiệu số và bảng chân lí, kí hiệu cổng AND, OR, NOT, NAND, NOR.', 'Xác định ngõ ra của mạch tổ hợp nhiều cổng logic cơ bản từ các tổ hợp đầu vào A, B.', 'Viết biểu thức đại số Boole cho sơ đồ cổng logic đơn giản.', '', 'CN1, CN4'),
          u('Bài 22: Một số mạch xử lí tín hiệu trong điện tử số', 'Nêu nguyên lí các mạch logic tổ hợp thông dụng như mạch báo cháy, mạch điều khiển đèn theo điều kiện cảm biến.', 'Thiết lập bảng chân lí yêu cầu điều khiển và chọn tổ hợp cổng logic phù hợp.', 'Rút gọn biểu thức/sơ đồ mạch logic dùng tối thiểu số cổng.', '', 'CN3, CN4'),
          u('Bài 23: Thực hành: Lắp ráp, kiểm tra mạch báo cháy sử dụng các cổng logic cơ bản', 'Mô tả chức năng cảm biến khói/nhiệt nối đầu vào cổng OR/AND điều khiển còi báo.', 'Kiểm tra trạng thái đầu ra theo các tình huống thử nghiệm cảm biến.', 'Khắc phục lỗi chân cấp nguồn IC số (74LS04, 74LS08, 74LS32).', '', 'CN3, CN4'),
        ],
      },
      {
        chapterName: 'Chương IX. Vi điều khiển',
        semester: 2,
        half: 'second',
        units: [
          u('Bài 24: Khái quát về vi điều khiển', 'Nêu khái niệm vi điều khiển, sơ đồ khối (CPU, bộ nhớ chương trình/dữ liệu, cổng vào/ra số – tương tự I/O) và phân loại.', 'Giải thích ưu thế điều khiển linh hoạt bằng lập trình phần mềm của vi điều khiển so với mạch cứng.', 'Nhận diện ứng dụng vi điều khiển trong thiết bị thông minh gia đình.', '', 'CN1'),
          u('Bài 25: Bo mạch lập trình vi điều khiển', 'Nhận biết cấu tạo bo mạch Arduino Uno/vi điều khiển (chân nguồn, chân digital, chân analog ADC, cổng nạp USB) và cấu trúc khung code setup()/loop().', 'Đọc hiểu đoạn mã lệnh đơn giản đọc nút nhấn, cảm biến ánh sáng và bật tắt đèn LED.', 'Phân biệt đọc/ghi tín hiệu số (digitalRead/digitalWrite) và tín hiệu tương tự (analogRead/PWM).', '', 'CN3, CN4'),
          u('Bài 26: Thực hành: Thiết kế, lắp ráp, kiểm tra mạch tự động điều chỉnh cường độ sáng của LED theo môi trường xung quanh', 'Trình bày kết nối quang trở LDR vào chân Analog và LED vào chân PWM.', 'Điều chỉnh ngưỡng giá trị cảm biến và kiểm tra hoạt động thực tế.', 'Cải tiến chương trình tiết kiệm điện khi môi trường đủ sáng.', '', 'CN3, CN4'),
        ],
      },
    ],
  },
};
