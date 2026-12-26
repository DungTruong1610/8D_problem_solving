"""Builds the round-1 submission: one bilingual DOCX and one slide deck per language.

usage: python build_submission.py
Optional team.json beside this file:
  {"team": "...", "members": [{"name": "...", "role": "...", "experience": "..."}]}
Needs python-docx, python-pptx, matplotlib.
"""
import json
import os
import zipfile

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

from pptx import Presentation
from pptx.dml.color import RGBColor as PRGB
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt as PPt

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, '..', 'screenshots', 'after')
SHOT_CONFLICT = os.path.join(SHOTS, 'demo-b-conflict.png')
SHOT_GATE = os.path.join(SHOTS, '15-demo-c-stops-1366x768.png')
SHOT_SIMILAR = os.path.join(SHOTS, '09-8d-similar-1366x768.png')

NAVY, TEAL = RGBColor(0x0B, 0x2E, 0x59), RGBColor(0x0F, 0x76, 0x6E)

team_file = os.path.join(HERE, 'team.json')
TEAM = json.load(open(team_file, encoding='utf-8')) if os.path.exists(team_file) else {}

SOURCES = [
    ('S1', 'VNPT AI Hackathon, thể lệ / rules (truy cập 26/12/2026)', 'https://vnptai.io/sovereign-intelligence-now'),
    ('S2', 'Thông tư 43/2018/TT-BYT, phòng ngừa sự cố y khoa', 'https://luatvietnam.vn/y-te/thong-tu-43-2018-tt-byt-phong-ngua-su-co-y-khoa-trong-cac-co-so-kham-benh-chua-benh-169832-d1.html'),
    ('S3', 'ISO 15189:2022 (đọc bản FDIS / read from the final draft)', 'https://nata.com.au/files/2022/09/ISO_FDIS_15189_E.pdf'),
    ('S4', 'Sổ tay đánh giá theo QĐ 2429/QĐ-BYT (2017), tiêu chí 5.19 và 10.3', 'https://kcb.vn/upload/2005611/20210723//SO-TAY-HUONG-DAN-DANH-GIA-THUC-HIEN-TIEU-PXN_ban-cuoi_up.pdf'),
    ('S5', 'TCCS 01:2026/BYT (QĐ 3757/QĐ-BYT, 01/12/2026), mục H6.2.2', 'https://bvnguyentriphuong.com.vn/uploads2025/userfiles/40/files/TCCS_01-2026-BYT_Tieu_chuan_chat_luong_nang_cao.pdf'),
    ('S6', 'Recommendations from root cause analyses in Hong Kong public hospitals, BMC Health Serv Res, 2020', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7275338/'),
    ('S7', 'Peerally et al., The problem with root cause analysis, BMJ Qual Saf, 2017', 'https://pure-oai.bham.ac.uk/ws/files/70608217/Peerally_et_al_The_problem_with_BMJ_Qual_Saf_2016.pdf'),
    ('S8', 'Turnaround time in a tuberculosis reference laboratory, Douala, PLoS One, 2025', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12165355/'),
    ('S9', 'Sức khỏe & Đời sống: 1.645 bệnh viện, 384 ngoài công lập (cuối 2024)', 'https://suckhoedoisong.vn/tiep-tuc-nang-cao-chat-luong-cai-cach-thu-tuc-hanh-chinh-tao-thuan-loi-cho-nguoi-dan-khi-kham-chua-benh-169241223181531976.htm'),
    ('S10', 'Báo Chính phủ, 12/2026: gần 1.700 bệnh viện', 'https://baochinhphu.vn/bo-y-te-ban-hanh-bo-tieu-chuan-chat-luong-nang-cao-doi-voi-benh-vien-102261201170458485.htm'),
    ('S11', 'VnExpress, 08/2026: khoảng 3.000 phòng xét nghiệm', 'https://vnexpress.net/de-xuat-hon-400-loai-xet-nghiem-phim-chup-duoc-dung-lai-khi-chuyen-vien-5112990.html'),
    ('S12', 'Văn phòng Công nhận chất lượng (BoA): hơn 200 phòng xét nghiệm y tế đạt ISO 15189 (10/2025)', 'https://boa.gov.vn/vi/gioi-thieu-ve-chuong-trinh-cong-nhan-phong-thi-nghiem-y-te-vilas-med'),
    ('S13', 'BV Trung ương Huế: AI trong hệ thống báo cáo sự cố y khoa (2026)', 'https://husta.vn/cong-trinh-de-tai/ung-dung-tri-tue-nhan-tao-ai-vao-he-thong-bao-cao-su-co-y-khoa-tai-benh-vien-trung-uong-hue/'),
    ('S14', 'ITS: phần mềm quản lý bệnh viện, báo cáo sự cố y khoa', 'https://toancauits.com/phan-mem-quan-ly-benh-vien-bao-cao-su-co-y-khoa.html'),
    ('S15', 'SafeQual + PowerDMS: AI hỗ trợ phân tích nguyên nhân gốc (2026)', 'https://www.safequal.net/safequal-and-powerdms-by-neogov-launch-ai-powered-integration-to-strengthen-healthcare-root-cause-analysis/'),
    ('S16', 'Quasoft CMMS thiết bị y tế', 'https://www.quasoft.vn/phan-mem-quan-ly-thiet-bi-bao-tri-y-te-benh-vien-quasoft-cmms/'),
    ('S17', 'VNPT: giải pháp bệnh viện thông minh (HIS, LIS)', 'https://vnpt.vn/tu-van/giai-phap-benh-vien-thong-minh-cua-vnpt-nang-cao-hieu-qua-kham-chua-benh.html'),
    ('S18', 'Tài liệu API VNPT SmartReader', 'https://console-smartreader.vnpt.vn/assets/docs/tich-hop-api-ocr/vi.md'),
    ('S19', 'Tài liệu tích hợp VNPT SmartVoice', 'https://smartvoice.vnpt.vn/docs/VNPT%20Smart%20Voice_T%C3%A0i%20li%E1%BB%87u%20h%C6%B0%E1%BB%9Bng%20d%E1%BA%ABn%20t%C3%ADch%20h%E1%BB%A3p.pdf'),
    ('S20', 'Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 (hiệu lực 01/01/2026)', 'https://congbao.cdnchinhphu.vn/CongBaoCP/VanBan/2025/6/45578/57730-1-2025971-97291-2025-qh15.pdf'),
    ('S21', 'Luật Trí tuệ nhân tạo 134/2025/QH15 (hiệu lực 01/03/2026)', 'https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Luat-Tri-tue-nhan-tao-2025-so-134-2025-QH15-679013.aspx'),
]

# ✔ claimed, ◐ partly, — not claimed. Read from public pages 25–26/12/2026.
MATRIX = [  # ours, Hue, ITS, SafeQual, Quasoft
    ('✔*', '—', '—', '—', '—'),
    ('✔', '—', '—', '—', '—'),
    ('✔', '—', '—', '—', '—'),
    ('✔', '—', '—', '—', '◐'),
    ('✔', '✔', '◐', '◐', '—'),
    ('✔', '—', '—', '—', '—'),
    ('✔', '—', '—', '◐', '—'),
    ('✔', '—', '◐', '◐', '—'),
    ('✔', '◐', '—', '—', '—'),
    ('✔', '—', '◐', '—', '◐'),
]

T = {}

T['vi'] = dict(
    tagline='Trợ lý AI điều tra sự cố thiết bị y tế: kết luận có nguồn, người có thẩm quyền duyệt',
    event='VNPT AI Hackathon – Sovereign Intelligence, NOW! · Track 1 – The Dreamer · Đề 02 – Y tế\nĐề xuất vòng 1 · 26/12/2026',
    team_label='Đội', team_blank='[Nhóm điền tên đội]',
    summary_h='Tóm tắt',
    summary='Khi một máy xét nghiệm dừng, sự thật nằm rải ở phiếu báo sự cố, nhật ký máy và biên bản bàn giao ca, và các nguồn có thể không khớp nhau. 8D Healthcare Copilot dùng AI đọc các nguồn đó, dựng dòng thời gian có dẫn nguồn, chỉ ra chỗ mâu thuẫn, soạn điều tra theo 8 bước (8D), tìm ca tương tự đã được duyệt và theo dõi hành động khắc phục đến khi chứng minh được hiệu quả. AI đề xuất; người có thẩm quyền quyết định.',
    glance=[
        ['Người dùng', 'Kỹ sư thiết bị y tế, kỹ thuật viên xét nghiệm, phòng Quản lý chất lượng, ban giám đốc'],
        ['Vấn đề', 'Điều tra phải ghép nhiều nguồn có thể lệch nhau; nguyên nhân dễ thiếu bằng chứng; khắc phục dễ bị đóng khi chưa kiểm hiệu quả'],
        ['Giải pháp', 'Dòng thời gian đa nguồn, 8D có cổng bằng chứng, AI phản biện độc lập, tiền lệ giải thích được'],
        ['AI', 'VNPT SmartReader (OCR), SmartVoice (giọng nói), SmartBot (đề xuất); LLM thay được; truy hồi lai'],
        ['Khác biệt', '4/10 tính năng lõi không giải pháp nào đã đọc công bố; 5 tính năng khác chỉ có một phần'],
        ['Hiện trạng', 'MVP chạy đầu-cuối trên dữ liệu giả lập; AI và API VNPT đang ở chế độ mô phỏng'],
        ['Phạm vi', 'Vận hành bệnh viện. Không chẩn đoán, không điều trị, không quyết định thiết bị được dùng lại'],
    ],
    s1='1. Tính phù hợp',
    s11='1.1. Đề bài và đối tượng',
    brief='Đề 02 (Y tế): “Xây dựng giải pháp AI hỗ trợ công tác khám chữa bệnh/ vận hành bệnh viện/ nâng cao trải nghiệm người bệnh” [S1]. Đề xuất thuộc vận hành bệnh viện, bắt đầu từ thiết bị xét nghiệm: máy dừng thì mẫu phải chuyển máy khác và kết quả trả chậm.',
    users=[
        ['Đối tượng', 'Việc đang phải làm', 'Cái họ nhận được'],
        ['Kỹ thuật viên xét nghiệm', 'Báo sự cố, ghi giờ dừng và giờ chạy lại', 'Báo bằng ảnh phiếu hoặc giọng nói, kiểm lại trước khi lưu'],
        ['Kỹ sư thiết bị y tế', 'Đối chiếu nhật ký máy, tìm nguyên nhân, xử lý', 'Dòng thời gian có nguồn, ca tương tự, việc giao rõ người và hạn'],
        ['Phòng Quản lý chất lượng', 'Phân tích nguyên nhân gốc, lưu hồ sơ, theo dõi khắc phục', 'Báo cáo 8D có dẫn chứng, chặn duyệt khi thiếu bằng chứng'],
        ['Ban giám đốc (người quyết định mua)', 'Biết khoa nào, máy nào hay dừng, việc nào quá hạn', 'Tổng quan tính trực tiếp từ hồ sơ'],
    ],
    s12='1.2. Xác thực vấn đề',
    reg_h='Quy định đã đòi hỏi công việc này',
    regs=[
        ['Văn bản', 'Yêu cầu liên quan'],
        ['Thông tư 43/2018/TT-BYT', 'Sự cố y khoa có loại “thiết bị y tế”; sự cố gây hậu quả nặng bắt buộc báo cáo; nhóm chuyên gia đề xuất giải pháp trong 60 ngày [S2]'],
        ['ISO 15189:2022', 'Hồ sơ từng thiết bị gồm hỏng hóc, sửa chữa; điều tra sự cố thiết bị; ghi hiệu quả hành động khắc phục [S3]'],
        ['QĐ 2429/QĐ-BYT (2017)', 'Tiêu chí phòng xét nghiệm: hồ sơ hỏng hóc và nguyên nhân gốc rễ [S4]'],
        ['TCCS 01:2026/BYT (01/12/2026, khuyến khích)', 'Có mức yêu cầu phân tích nguyên nhân gốc mọi sự cố nghiêm trọng trong 30 ngày [S5]'],
    ],
    weak_h='Làm bằng tay thường cho kết quả yếu',
    weak=[
        'Tại bệnh viện công Hồng Kông, 626/760 khuyến nghị sau phân tích nguyên nhân gốc (82%) bị xếp loại yếu [S6].',
        'Điều tra sự cố phải dựng lại từ nhiều nguồn có độ tin cậy khác nhau [S7].',
        'Thiết bị là nguyên nhân đáng kể của trả chậm: ở một phòng xét nghiệm lao tại Cameroon, 86/216 kết quả trễ (39,8%) do thiết bị [S8].',
    ],
    weak_note='Hai nghiên cứu đầu nói về sự cố y khoa nói chung, nghiên cứu thứ ba ở một phòng xét nghiệm. Nhóm chưa tìm được số liệu toàn quốc của Việt Nam.',
    gap_h='Khoảng trống của công cụ đang có',
    gap='Giấy và Excel không giữ nguồn của từng dữ kiện. Phần mềm quản lý thiết bị ghi báo hỏng và bảo trì nhưng không công bố điều tra nguyên nhân. Phần mềm báo cáo sự cố hướng tới sự cố người bệnh (mục 3).',
    scene='Tình huống điển hình (giả lập, hình 1): máy sinh hóa LAB-A01 dừng. Nhật ký máy ghi 08:05, biên bản bàn giao ghi 08:15, máy chạy lại 08:47. Chép nhầm 08:15 sẽ tính thời gian dừng ngắn đi 10 phút và dễ dẫn chuỗi nguyên nhân đi lạc. Hệ thống không tự chọn: nêu cả hai nguồn, để thời gian dừng là “chưa xác định” và chờ kỹ sư xác nhận kèm căn cứ.',
    fig1='Hình 1. Phát hiện hai nguồn lệch nhau (màn hình thật của MVP, dữ liệu giả lập).',
    valid_h='Kế hoạch xác thực với người dùng',
    valid='Nhóm chưa phỏng vấn bệnh viện nào. Tuần đầu sau vòng 1 sẽ phỏng vấn 3–5 người (kỹ sư thiết bị, kỹ thuật viên xét nghiệm, cán bộ chất lượng): số lần máy dừng mỗi tháng, thời gian viết báo cáo, mức độ các nguồn lệch nhau, việc kiểm hiệu quả khắc phục. Nếu một khoa có dưới 1 sự cố mỗi tháng hoặc viết báo cáo dưới 30 phút, nhóm sẽ đổi phân khúc.',
    s2='2. Giá trị đề xuất và tiềm năng ứng dụng',
    s21='2.1. Giá trị theo người dùng',
    value=[
        ['Vai trò', 'Hiện nay', 'Với 8D Healthcare Copilot'],
        ['Kỹ sư thiết bị', 'Đọc nhật ký, hỏi từng người, ghép giờ bằng tay', 'Dòng thời gian có nguồn, chỗ lệch nêu sẵn, ca tương tự kèm hành động đã làm'],
        ['Quản lý chất lượng', 'Báo cáo viết sau, nguyên nhân khó kiểm', '8D có dẫn chứng, chặn duyệt khi thiếu, nhật ký đầy đủ'],
        ['Ban giám đốc', 'Biết muộn, khó so sánh', 'Sự cố, thời gian dừng, việc quá hạn theo khoa và loại máy'],
        ['Người bệnh (gián tiếp)', 'Chờ kết quả khi máy dừng', 'Nguyên nhân được xử lý, ít tái diễn hơn (giả thuyết cần đo)'],
    ],
    value_note='Cột “Hiện nay” là giả định của nhóm, sẽ kiểm bằng phỏng vấn (mục 1.2).',
    s22='2.2. Quy mô người dùng (TAM – SAM – SOM)',
    market=[
        ['Tầng', 'Phạm vi', 'Số liệu và nguồn'],
        ['TAM', 'Bệnh viện và phòng xét nghiệm tại Việt Nam', '1.645 bệnh viện cuối 2024, 384 ngoài công lập [S9]; gần 1.700 bệnh viện (12/2026) [S10]; khoảng 3.000 phòng xét nghiệm [S11]'],
        ['SAM', 'Đơn vị phải duy trì hồ sơ thiết bị và hành động khắc phục theo chuẩn', 'Nhóm đầu tiên: phòng xét nghiệm đạt ISO 15189, riêng BoA công nhận hơn 200 [S12]'],
        ['SOM', '12 tháng sau cuộc thi (giả định)', '1 khoa xét nghiệm thử nghiệm, sau đó 3–5 đơn vị. Chưa có khách hàng hay thỏa thuận'],
    ],
    s23='2.3. Tác động và cách đo',
    impact=[
        ['Chỉ số', 'Mục tiêu thử nghiệm (giả thuyết)', 'Cách đo'],
        ['Từ lúc ghi nhận đến khi báo cáo được duyệt', 'Giảm ≥ 50%', 'Cùng bộ ca, so với quy trình giấy'],
        ['Mâu thuẫn mốc giờ được phát hiện', '100% mâu thuẫn cài sẵn', 'Precision và recall'],
        ['Khẳng định trong báo cáo có nguồn hợp lệ', '100%', 'Máy kiểm mã trích dẫn, người lấy mẫu chấm'],
        ['Hành động chỉ đóng khi có bằng chứng và hiệu quả đạt', '100% (hệ thống ép)', 'Trạng thái bước D6'],
        ['Nội dung AI bị người duyệt sửa', 'Theo dõi, không đặt trước', 'So bản nháp với bản duyệt'],
    ],
    s3='3. Đổi mới, sáng tạo',
    s31='3.1. So sánh tính năng lõi',
    compare_intro='Dùng AI phân tích nguyên nhân gốc không mới, kể cả ở Việt Nam. Bảng dưới đọc từ trang công khai ngày 25–26/12/2026, chưa dùng thử: ✔ có công bố, ◐ một phần, — không công bố.',
    matrix_head=['Tính năng lõi', 'Đề xuất', 'BV TƯ Huế [S13]', 'ITS [S14]', 'SafeQual [S15]', 'CMMS Quasoft [S16]'],
    features=[
        '1. Nhận phiếu bằng OCR hoặc giọng nói',
        '2. Giữ mọi giá trị kèm nguồn và vị trí',
        '3. Phát hiện mâu thuẫn giữa các nguồn',
        '4. Thời gian dừng tính bằng luật từ mốc có nguồn',
        '5. Phân tích nguyên nhân gốc có AI',
        '6. AI phản biện độc lập, không thấy kết luận',
        '7. Chặn duyệt khi thiếu bằng chứng, ở máy chủ',
        '8. Bắt buộc xác minh hiệu quả khắc phục',
        '9. Tìm ca tương tự đã duyệt, giải thích vì sao',
        '10. Thiết kế riêng cho sự cố thiết bị',
    ],
    compare_result='Tính năng 1, 2, 3, 6 không giải pháp nào trong bảng công bố; 4, 7, 8, 9, 10 chỉ có một phần. Riêng bốn tính năng không ai công bố đã là 40%, cao hơn ngưỡng khác biệt 30% của thể lệ. Đây không phải khảo sát toàn bộ thị trường. * Đang chạy ở chế độ mô phỏng.',
    s32='3.2. Ba ý tưởng khác biệt',
    ideas=[
        ('Sự thật trước, AI sau.', 'Mỗi dữ kiện giữ nguồn; mâu thuẫn chặn kết luận; thời gian dừng do code tính.'),
        ('AI tự phản biện AI.', 'Lượt Referee phân tích mù, không thấy kết luận đã ghi, rồi mới đối chiếu.'),
        ('“Xong việc” khác “có hiệu quả”.', 'Hành động chỉ đóng khi có bằng chứng và được người có thẩm quyền xác minh là hiệu quả.'),
    ],
    s33='3.3. Mô hình giá trị và tiếp cận thị trường (đề xuất)',
    tiers=[
        ['Gói', 'Gồm', 'Người trả'],
        ['Thử nghiệm 3 tháng', '1 khoa xét nghiệm, đào tạo, đo các chỉ số ở mục 2.3', 'Chi phí triển khai (thỏa thuận)'],
        ['Thuê bao khoa/phòng theo năm', 'Điều tra, dòng thời gian, kho tri thức; AI theo hạn mức', 'Bệnh viện'],
        ['Toàn viện (VNPT Cloud hoặc tại chỗ)', 'Nhiều khoa, đăng nhập chung, tích hợp HIS/LIS', 'Bệnh viện'],
    ],
    gtm=[
        'Đi vào từ phòng xét nghiệm đang chuẩn bị hoặc duy trì ISO 15189 và phòng Quản lý chất lượng hướng tới TCCS 01:2026/BYT.',
        'Hướng hợp tác mong muốn: hệ sinh thái y tế VNPT, vốn có HIS và LIS [S17]; tích hợp dữ liệu thiết bị cần khảo sát. Chưa có thỏa thuận nào.',
        'Giá chưa công bố; sẽ kiểm chứng trong thử nghiệm.',
    ],
    s4='4. Phương pháp AI',
    s41='4.1. Vì sao cần AI, và chỗ nào không dùng AI',
    why=[
        ['Công việc', 'Ai làm', 'Lý do'],
        ['Đọc phiếu chụp, lời kể tiếng Việt', 'AI: OCR, STT', 'Dữ liệu không có cấu trúc'],
        ['Soạn D1–D8, nêu giả thuyết và phản biện', 'AI: LLM; người duyệt', 'Cần tổng hợp văn bản và lập luận'],
        ['Tìm ca tương tự dù diễn đạt khác', 'AI: embedding, xếp hạng lại; cùng luật', 'So khớp từ khóa không đủ'],
        ['Thời gian dừng, phát hiện mâu thuẫn', 'Luật trong code', 'Phải đúng, lặp lại được, giải thích được'],
        ['Phê duyệt, phân quyền, đóng hồ sơ', 'Con người và luật ở máy chủ', 'Trách nhiệm không giao cho AI'],
    ],
    why_note='Chỉ dùng biểu mẫu và luật thì không đọc được văn bản tự do, không soạn được lập luận. Chỉ dùng chatbot thì không giữ nguồn và không chặn được kết luận thiếu căn cứ.',
    s42='4.2. Quy trình AI và rào chắn',
    pipeline=[
        ['Bước', 'Kỹ thuật', 'Rào chắn'],
        ['1. Tiếp nhận', 'VNPT SmartReader đọc phiếu [S18], SmartVoice chuyển giọng nói [S19]; đề xuất giá trị cho mã thiết bị, mã lỗi, mốc giờ', 'Người xác nhận từng trường; giữ nguyên văn và vị trí; lỗi API là lỗi, không trả kết quả giả'],
        ['2. Dòng thời gian', 'Chuẩn hóa giờ và múi giờ, gom theo loại mốc, phát hiện lệch, tính thời gian dừng', 'Luật tất định; người có quyền phân giải kèm lý do; lưu lịch sử'],
        ['3. Soạn D1–D8', 'LLM sinh từng bước (bước độc lập chạy song song), đầu ra theo cấu trúc; ngữ cảnh gồm dữ kiện có mã', 'Kiểm cấu trúc; loại trích dẫn không tồn tại; thay mã, giờ không có trong hồ sơ; lược câu vượt thẩm quyền'],
        ['4. AI Referee', 'Lượt LLM độc lập tự dựng chuỗi Why, bằng chứng ủng hộ và phản bác', 'Không thấy kết luận đang đánh giá và tiền lệ; người so sánh'],
        ['5. Tiền lệ (truy hồi lai)', 'Khớp có trọng số (mã lỗi 4; loại máy, model, loại sự cố 2; khoa 1), từ khóa triệu chứng 3, embedding 5 khi có mô hình, LLM xếp hạng lại (đang tắt)', 'Chỉ ca đã đóng; ngưỡng 6/19, tối đa 3; hiện điểm từng tiêu chí; không đủ thì nói “không có”'],
        ['6. Tra quy trình', 'VNPT SmartBot trên quy trình của bệnh viện (đề xuất)', 'Chỉ trả lời kèm trích đoạn'],
        ['7. Vòng học', 'Ca được duyệt và đóng mới vào kho tri thức', 'Không dùng đáp án của ca đang mở'],
    ],
    s43='4.3. Chủ quyền dữ liệu',
    sovereignty='Khóa API chỉ nằm ở máy chủ. Lớp gọi mô hình thay được, nên dùng được mô hình do BTC/VNPT cấp hoặc mô hình chạy tại chỗ. Dữ liệu thật chỉ được xử lý bởi mô hình trong nước hoặc tại chỗ. Nội dung tài liệu đưa vào được coi là dữ liệu, không phải lệnh.',
    s44='4.4. Kế hoạch đánh giá',
    eval_sets='Bộ kiểm thử: 11 tình huống đã có (mâu thuẫn, thiếu bằng chứng, dữ liệu bẩn, trùng mã, mở lại hồ sơ…); thêm 40 ca giả lập có đáp án do người không viết prompt biên soạn, 30 ảnh phiếu, 20 đoạn ghi âm và bộ đối kháng (lệnh giả, JSON hỏng, hết thời gian, mất kết nối).',
    metrics=[
        ['Chỉ số', 'Ngưỡng đạt'],
        ['Đúng trường đọc từ OCR (mã thiết bị, mã lỗi, giờ)', '≥ 90%'],
        ['Đúng mã và giờ từ giọng nói', '≥ 85%'],
        ['Phát hiện mâu thuẫn mốc giờ', 'Recall 100%, precision ≥ 95%'],
        ['Khẳng định có nguồn hợp lệ sau lọc', '100%; tỷ lệ phải lọc < 10%'],
        ['Tiền lệ đúng trong 3 kết quả đầu (recall@3)', '≥ 80%'],
        ['Nhóm nguyên nhân 6M trùng đáp án', '≥ 70% (tham khảo, người quyết định)'],
        ['Thời gian mỗi bước AI (p95)', '≤ 30 giây'],
    ],
    measured='Đã đo: phần tính thời gian dừng và phát hiện mâu thuẫn cho đúng kết quả mong đợi ở 11/11 tình huống; 879 kiểm thử đơn vị và 127 kiểm tra đầu-cuối đạt. Đây là kiểm thử phần mềm, chưa phải độ chính xác AI: chất lượng với mô hình thật sẽ đo khi có API của BTC.',
    s5='5. Thiết kế và kiến trúc giải pháp',
    s51='5.1. Tính năng và luồng sử dụng',
    flow='Kỹ thuật viên báo sự cố → kỹ sư đối chiếu dòng thời gian → AI soạn D1–D8, người duyệt từng bước → Referee phản biện → thực hiện và xác minh hiệu quả → đóng và lưu tri thức. Năm vai trò: người báo, kỹ sư, chất lượng, lãnh đạo, quản trị.',
    eightd=[
        ['Bước', 'Đầu ra', 'Điều kiện duyệt'],
        ['D1', 'Nhóm điều tra: người báo, đại diện khoa, kỹ sư, chất lượng, người xác minh, người duyệt', 'Vai trò rõ'],
        ['D2', 'Mô tả sự cố, 5W2H, Is/Is Not, dòng thời gian, dữ kiện đã và chưa xác nhận', 'Mỗi mốc có nguồn'],
        ['D3', 'Biện pháp điều phối tạm thời, người phụ trách, hạn', 'Bằng chứng thực hiện'],
        ['D4', 'Ishikawa, 5 Why, nhiều giả thuyết, bằng chứng ủng hộ và phản bác', 'Có bằng chứng, hết mâu thuẫn'],
        ['D5', 'Hành động khắc phục gắn nguyên nhân, người, hạn, tiêu chí hiệu quả', 'Người duyệt'],
        ['D6', 'Tiến độ, bằng chứng, kết quả xác minh hiệu quả', 'Chỉ duyệt khi đạt'],
        ['D7', 'Phòng ngừa, cập nhật quy trình, kiểm tra định kỳ, đào tạo', 'Người duyệt'],
        ['D8', 'Tổng hợp, phê duyệt, lưu tri thức', 'D1–D7 đã duyệt'],
    ],
    fig2='Hình 2. Chặn duyệt khi thiếu bằng chứng, nêu rõ cần gì và ai quyết.',
    fig3='Hình 3. Tiền lệ kèm điểm từng tiêu chí và hành động đã làm.',
    s52='5.2. Kiến trúc',
    layers=[
        ['Lớp', 'Thành phần'],
        ['Giao diện', 'Web React: tổng quan, sự cố, hồ sơ 8D, kho tri thức, thiết bị, cấu hình AI'],
        ['Dịch vụ', 'SAP CAP trên Node.js/TypeScript; OData; phân quyền; luật duyệt ở máy chủ'],
        ['AI', 'Điều phối D1–D8, Referee, truy hồi tiền lệ, bộ nối VNPT AI'],
        ['Dữ liệu', 'SQLite cho bản trình diễn; CAP cho phép chuyển PostgreSQL (vòng 2)'],
    ],
    deploy='Triển khai thử nghiệm (kế hoạch): máy chủ trong bệnh viện hoặc VNPT Cloud, PostgreSQL, đăng nhập bằng tài khoản bệnh viện, sao lưu và nhật ký. Bản hiện tại dùng SQLite và tài khoản trình diễn.',
    s53='5.3. Phạm vi MVP',
    scope=[
        ('Đã có:', 'thiết bị xét nghiệm của một bệnh viện giả lập; nhập tay, JSON, ảnh phiếu, giọng nói (OCR, STT mô phỏng); D1–D8; Referee; tiền lệ; phân quyền; tổng quan; xuất báo cáo.'),
        ('Vòng 2:', 'API VNPT và mô hình thật; bộ đánh giá ở mục 4.4; PostgreSQL và gói triển khai.'),
        ('Ngoài phạm vi:', 'đọc trực tiếp nhật ký từ máy, dự báo hỏng, đa bệnh viện.'),
    ],
    s6='6. Tính khả thi và quản trị rủi ro',
    s61='6.1. Dữ liệu',
    data='Cần: phiếu báo sự cố, nhật ký thiết bị (xuất từ phần mềm của máy), biên bản bàn giao, quy trình, danh mục thiết bị. Chỉ dữ liệu vận hành, không lấy hồ sơ người bệnh. Đang dùng dữ liệu giả lập: 14 sự cố, 36 ca đã đóng, 24 thiết bị, 5 quy trình, 11 tình huống thử. Thử nghiệm thật cần thỏa thuận xử lý dữ liệu, khử định danh và kiểm chất lượng nhật ký máy.',
    s62='6.2. Tuân thủ',
    law=[
        'Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15, hiệu lực 01/01/2026 [S20]; thể lệ còn yêu cầu ẩn danh theo Nghị định 13/2023/NĐ-CP [S1].',
        'Luật Trí tuệ nhân tạo 134/2025/QH15, hiệu lực 01/03/2026 [S21]: hệ thống phải được phân loại rủi ro; nhóm sẽ tự đánh giá trước khi triển khai. Thiết kế đã có người quyết định, nhật ký và nhãn nội dung AI.',
        'Không nhằm chẩn đoán hay điều trị, không quyết định thiết bị được dùng lại. Pháp chế bệnh viện cần xác nhận phạm vi này trước khi dùng thật.',
    ],
    s63='6.3. Rủi ro chính',
    risks=[
        ['Rủi ro', 'Giảm thiểu'],
        ['AI bịa nguyên nhân hoặc số liệu', 'Chỉ cho trích mã nguồn có thật; số liệu do code tính; người duyệt; Referee'],
        ['OCR hoặc giọng nói đọc sai', 'Đặt văn bản cạnh trường; bắt buộc xác nhận; giữ bản gốc'],
        ['Nguồn mâu thuẫn hoặc thiếu', 'Chặn duyệt, nêu cái còn thiếu, không tự điền'],
        ['API AI ngừng hoặc quá hạn mức', 'Nhập tay được toàn bộ; trạng thái hiển thị rõ; lưu kết quả từng bước'],
        ['Người dùng ngại nhập liệu', 'Nhập bằng ảnh hoặc giọng nói; ít trường bắt buộc'],
        ['Phân tích quy lỗi cá nhân', 'Ưu tiên nguyên nhân hệ thống và quy trình; ghi vai trò, không ghi họ tên'],
        ['Quyền dùng thành phần bên thứ ba', 'Nền tảng kế thừa dùng thư viện đóng @cnma (Conarum); nhóm sẽ có văn bản cho phép hoặc thay thế trước vòng 2'],
    ],
    s7='7. Hiện trạng, lộ trình và đội ngũ',
    status=[
        ['Hạng mục', 'Trạng thái'],
        ['Tái sử dụng', 'Nền tảng 8D Copilot của nhóm cho chất lượng sản xuất: điều phối D1–D8, duyệt, nhật ký, truy hồi tiền lệ, khung giao diện'],
        ['Làm mới cho Y tế', 'Mô hình sự cố thiết bị, dòng thời gian đa nguồn, luật chặn, phân quyền, prompt tiếng Việt, dữ liệu giả lập, giao diện; ba kịch bản trình diễn chạy được'],
        ['Chưa kiểm chứng', 'Gọi thật API VNPT (chờ khóa); chất lượng mô hình thật; hiệu quả tại bệnh viện; tải lớn'],
    ],
    roadmap=[
        ['Thời gian', 'Việc'],
        ['Đã xong (26/12/2026)', 'Chuyển đổi nghiệp vụ, dữ liệu, giao diện, kịch bản trình diễn'],
        ['27–28/12', 'Gói triển khai, thay thư viện đóng, bộ đánh giá, phỏng vấn người dùng'],
        ['29/12 – 02/01/2027', 'Nối API được cấp, đo theo mục 4.4, hoàn thiện demo'],
        ['04 – 07/01/2027', 'Chung kết'],
        ['Quý 1/2027', 'Thử nghiệm tại một khoa xét nghiệm'],
    ],
    team_h='Đội ngũ', team_head=['Họ tên', 'Vai trò', 'Kinh nghiệm liên quan'],
    refs='Nguồn tham khảo',
    sl_problem_note='[S6] nói về sự cố y khoa nói chung; [S8] là một phòng xét nghiệm. Chưa tìm được số liệu toàn quốc của Việt Nam.',
    sl_reg_note='Thông tư 43 áp dụng cho sự cố liên quan người bệnh, kể cả tình huống suýt xảy ra. TCCS 01:2026/BYT là tiêu chuẩn khuyến khích áp dụng.',
    # slide-only text
    sl_problem='Một máy dừng, hai nguồn, hai mốc giờ khác nhau',
    sl_problem_points=['Phiếu báo sự cố, nhật ký máy, biên bản bàn giao có thể không khớp', '82% khuyến nghị sau phân tích nguyên nhân gốc bị xếp loại yếu (Hồng Kông) [S6]', 'Trả kết quả chậm: 39,8% ca trễ do thiết bị ở một phòng xét nghiệm lao [S8]'],
    sl_reg='Quy định đã đòi hỏi công việc này', sl_users='Ai dùng, được gì', sl_solution='Giải pháp: AI đề xuất, người quyết định',
    steps=['Ghi nhận\nảnh, giọng nói', 'Dòng thời gian\nđa nguồn', '8D do AI soạn\n+ Referee', 'Người duyệt\ntheo bằng chứng', 'Xác minh\nhiệu quả', 'Kho tri thức\nca đã duyệt'],
    sl_conflict='Demo: hệ thống không tự chọn khi nguồn lệch nhau', sl_gate='Demo: chặn duyệt khi thiếu bằng chứng, tiền lệ có giải thích',
    sl_ai='Phương pháp AI', sl_eval='Đánh giá chất lượng', sl_diff='Khác biệt: 4/10 tính năng chưa ai công bố', sl_market='Thị trường và mô hình thu', sl_arch='Kiến trúc và chủ quyền dữ liệu', sl_risk='Rủi ro và tuân thủ', sl_status='Hiện trạng, lộ trình, đội ngũ',
)

T['en'] = dict(
    tagline='AI incident investigation for medical equipment: every conclusion sourced, every approval human',
    event='VNPT AI Hackathon – Sovereign Intelligence, NOW! · Track 1 – The Dreamer · Problem 02 – Healthcare\nRound 1 proposal · 26/12/2026',
    team_label='Team', team_blank='[Team name to be filled in]',
    summary_h='Summary',
    summary='When a laboratory analyzer stops, the facts are scattered across the incident slip, the device log and the shift handover note, and the sources can disagree. 8D Healthcare Copilot uses AI to read them, builds a sourced timeline, exposes disagreements, drafts an investigation in eight disciplines (8D), retrieves similar approved cases and follows corrective actions until their effectiveness is proven. AI proposes; authorised people decide.',
    glance=[
        ['Users', 'Biomedical engineers, laboratory technicians, quality management office, hospital leadership'],
        ['Problem', 'Investigations stitch together sources that can disagree; causes easily lack evidence; fixes get closed without an effect check'],
        ['Solution', 'Multi-source timeline, evidence-gated 8D, independent AI challenge, explainable precedents'],
        ['AI', 'VNPT SmartReader (OCR), SmartVoice (speech), SmartBot (proposed); replaceable LLM; hybrid retrieval'],
        ['Difference', '4 of 10 core features claimed by none of the solutions read; 5 more only partly'],
        ['Status', 'MVP runs end to end on synthetic data; AI and VNPT APIs currently mocked'],
        ['Scope', 'Hospital operations. No diagnosis, no treatment, no decision to return equipment to service'],
    ],
    s1='1. Fit with the problem statement',
    s11='1.1. Brief and users',
    brief='Problem 02 (Healthcare): AI that supports medical care, hospital operations or patient experience [S1]. This proposal addresses hospital operations, starting with laboratory equipment: when an analyzer stops, samples move elsewhere and results are late.',
    users=[
        ['User', 'Job today', 'What they get'],
        ['Laboratory technician', 'Report the stop and the restart time', 'Report by photo of a slip or by voice, check before saving'],
        ['Biomedical engineer', 'Compare device logs, find the cause, fix it', 'Sourced timeline, similar cases, actions with owner and due date'],
        ['Quality management office', 'Root cause analysis, records, follow-up', '8D report with citations, approval blocked without evidence'],
        ['Hospital leadership (buyer)', 'Know which departments and devices stop, what is overdue', 'Dashboard computed from the records'],
    ],
    s12='1.2. Problem validation',
    reg_h='Regulation already requires this work',
    regs=[
        ['Instrument', 'Relevant requirement'],
        ['Circular 43/2018/TT-BYT', 'Medical incidents include a "medical equipment" type; severe incidents must be reported; an expert group proposes solutions within 60 days [S2]'],
        ['ISO 15189:2022', 'Records per equipment item including damage and repair; investigation of equipment incidents; recorded effectiveness of corrective action [S3]'],
        ['Decision 2429/QĐ-BYT (2017)', 'Laboratory criteria: failure records and root causes [S4]'],
        ['TCCS 01:2026/BYT (01/12/2026, adoption encouraged)', 'Sets a level requiring root cause analysis of all serious incidents within 30 days [S5]'],
    ],
    weak_h='Done by hand, the result is often weak',
    weak=[
        'In Hong Kong public hospitals, 626 of 760 recommendations from root cause analyses (82%) were rated weak [S6].',
        'Incidents have to be reconstructed from sources of varying reliability [S7].',
        'Equipment is a material cause of late results: in a tuberculosis laboratory in Cameroon, 86 of 216 late results (39.8%) were due to equipment [S8].',
    ],
    weak_note='The first two studies concern clinical incidents generally; the third is a single laboratory. We found no national figure for Vietnam.',
    gap_h='What current tools leave open',
    gap='Paper and spreadsheets lose the source of each fact. Equipment maintenance software records faults and service but claims no root cause investigation. Incident reporting software targets patient events (section 3).',
    scene='Typical scenario (synthetic, figure 1): chemistry analyzer LAB-A01 stops. The device log says 08:05, the handover note says 08:15, the analyzer is back at 08:47. Copying 08:15 would cut 10 minutes off the downtime and could mislead the causal chain. The system does not choose: it shows both sources, leaves downtime "undetermined" and waits for an engineer to confirm with a reason.',
    fig1='Figure 1. Two disagreeing sources detected (real MVP screen in Vietnamese, synthetic data).',
    valid_h='User validation plan',
    valid='We have not interviewed a hospital yet. In the first week after round 1 we interview 3–5 people (biomedical engineers, laboratory technicians, quality officers): stops per month, time to write a report, how often sources disagree, whether fixes are checked for effect. If a department has fewer than one incident a month or writes a report in under 30 minutes, we change segment.',
    s2='2. Value and application potential',
    s21='2.1. Value by user',
    value=[
        ['Role', 'Today', 'With 8D Healthcare Copilot'],
        ['Biomedical engineer', 'Reads logs, asks around, aligns times by hand', 'Sourced timeline, disagreements surfaced, similar cases with actions taken'],
        ['Quality office', 'Report written afterwards, causes hard to check', 'Cited 8D, approval blocked when incomplete, full audit trail'],
        ['Leadership', 'Learns late, cannot compare', 'Incidents, downtime and overdue actions by department and device type'],
        ['Patient (indirect)', 'Waits when analyzers stop', 'Causes addressed, fewer repeats (hypothesis to measure)'],
    ],
    value_note='The "Today" column is the team\'s assumption, to be checked in the interviews (1.2).',
    s22='2.2. Market size (TAM – SAM – SOM)',
    market=[
        ['Level', 'Scope', 'Figures and sources'],
        ['TAM', 'Hospitals and medical laboratories in Vietnam', '1,645 hospitals at end-2024, 384 non-public [S9]; nearly 1,700 hospitals (12/2026) [S10]; about 3,000 laboratories [S11]'],
        ['SAM', 'Units that must keep equipment records and corrective actions under a standard', 'First segment: ISO 15189 laboratories; the national accreditation bureau alone reports more than 200 [S12]'],
        ['SOM', '12 months after the contest (assumption)', 'One pilot laboratory, then 3–5 sites. No customer or agreement today'],
    ],
    s23='2.3. Impact and how it is measured',
    impact=[
        ['Metric', 'Pilot target (hypothesis)', 'Measurement'],
        ['Time from recording to approved report', '≥ 50% shorter', 'Same case set, against the paper process'],
        ['Time conflicts detected', '100% of planted conflicts', 'Precision and recall'],
        ['Statements in the report with a valid source', '100%', 'Automatic citation check, sampled human grading'],
        ['Actions closed only with evidence and a passed effect check', '100% (enforced)', 'D6 status'],
        ['AI text edited by reviewers', 'Tracked, no preset', 'Draft versus approved version'],
    ],
    s3='3. Innovation',
    s31='3.1. Core feature comparison',
    compare_intro='AI root cause analysis is not new, in Vietnam either. The table reflects public pages read on 25–26/12/2026; products were not tested. ✔ claimed, ◐ partly, — not claimed.',
    matrix_head=['Core feature', 'This proposal', 'Hue Central Hospital [S13]', 'ITS [S14]', 'SafeQual [S15]', 'Quasoft CMMS [S16]'],
    features=[
        '1. Intake by OCR or voice',
        '2. Every value kept with source and position',
        '3. Conflicts between sources detected',
        '4. Downtime computed by rules from sourced times',
        '5. AI-assisted root cause analysis',
        '6. Independent AI challenge, blind to the conclusion',
        '7. Approval blocked on missing evidence, server side',
        '8. Effectiveness of fixes must be verified',
        '9. Similar approved cases, with the reason',
        '10. Built for equipment incidents',
    ],
    compare_result='Features 1, 2, 3 and 6 are claimed by none of the solutions in the table; 4, 7, 8, 9 and 10 only partly. The four unclaimed features alone are 40%, above the 30% difference bar in the rules. This is not an exhaustive market survey. * Currently mocked.',
    s32='3.2. Three ideas that differ',
    ideas=[
        ('Facts first, AI second.', 'Each fact keeps its source; a conflict blocks the conclusion; code computes downtime.'),
        ('AI challenges AI.', 'A Referee pass analyses blind, without the recorded conclusion, then the two are compared.'),
        ('"Done" is not "effective".', 'An action closes only with evidence and an effectiveness verdict from an authorised person.'),
    ],
    s33='3.3. Value model and go-to-market (proposed)',
    tiers=[
        ['Plan', 'Includes', 'Payer'],
        ['3-month pilot', 'One laboratory, training, the metrics in 2.3', 'Implementation fee (agreed)'],
        ['Department subscription, yearly', 'Investigations, timeline, knowledge base; metered AI', 'Hospital'],
        ['Hospital-wide (VNPT Cloud or on premises)', 'Many departments, single sign-on, HIS/LIS integration', 'Hospital'],
    ],
    gtm=[
        'Entry through laboratories preparing or keeping ISO 15189 and quality offices working toward TCCS 01:2026/BYT.',
        'Preferred partnership: VNPT\'s healthcare ecosystem, which includes HIS and LIS [S17]; device data integration needs a study. No agreement exists.',
        'No price is claimed yet; the pilot validates it.',
    ],
    s4='4. AI method',
    s41='4.1. Why AI, and where it is not used',
    why=[
        ['Task', 'Who does it', 'Reason'],
        ['Read slip photos and spoken Vietnamese', 'AI: OCR, STT', 'Unstructured data'],
        ['Draft D1–D8, propose and challenge hypotheses', 'AI: LLM; human approval', 'Needs synthesis and argument'],
        ['Find similar cases worded differently', 'AI: embeddings, re-rank; plus rules', 'Keyword match is not enough'],
        ['Downtime, conflict detection', 'Rules in code', 'Must be correct, repeatable, explainable'],
        ['Approval, permissions, closure', 'People and server rules', 'Accountability is not delegated to AI'],
    ],
    why_note='Forms and rules alone cannot read free text or draft an argument. A chatbot alone keeps no sources and cannot block an unsupported conclusion.',
    s42='4.2. AI pipeline and guardrails',
    pipeline=[
        ['Step', 'Technique', 'Guardrail'],
        ['1. Intake', 'VNPT SmartReader reads slips [S18], SmartVoice transcribes [S19]; values proposed for equipment id, error code, times', 'User confirms each field; text and position kept; a failed API call is an error, never a fake result'],
        ['2. Timeline', 'Normalise times and time zones, group by event, detect disagreement, compute downtime', 'Deterministic rules; authorised resolution with a reason; history kept'],
        ['3. Draft D1–D8', 'LLM generates step by step (independent steps in parallel), structured output; context holds only facts with ids', 'Schema check; missing citations removed; codes and times absent from the record replaced; out-of-authority sentences removed'],
        ['4. AI Referee', 'Independent LLM pass builds its own Why chain with supporting and contradicting evidence', 'Never sees the assessed conclusion or precedents; a person compares'],
        ['5. Precedents (hybrid retrieval)', 'Weighted match (error code 4; device class, model, incident type 2; department 1), symptom keywords 3, embedding 5 once a model is available, LLM re-rank (off)', 'Closed cases only; threshold 6/19, top 3; score shown per criterion; otherwise "none"'],
        ['6. Procedure lookup', 'VNPT SmartBot over hospital procedures (proposed)', 'Answers only with an excerpt'],
        ['7. Learning loop', 'Only approved, closed cases enter the knowledge base', 'Answers of open cases are never used'],
    ],
    s43='4.3. Data sovereignty',
    sovereignty='API keys stay on the server. The model layer is replaceable, so a model provided by the organisers/VNPT or an on-premises model can be used. Real data is processed only by a domestic or on-premises model. Document content is treated as data, never as instructions.',
    s44='4.4. Evaluation plan',
    eval_sets='Test sets: 11 existing scenarios (conflict, missing evidence, dirty data, duplicate id, reopened case…); plus 40 synthetic cases with answer keys written by someone who did not write the prompts, 30 slip images, 20 recordings and an adversarial set (planted instructions, broken JSON, timeouts, lost connection).',
    metrics=[
        ['Metric', 'Pass threshold'],
        ['OCR field accuracy (equipment id, error code, times)', '≥ 90%'],
        ['Codes and times from speech', '≥ 85%'],
        ['Time conflict detection', 'Recall 100%, precision ≥ 95%'],
        ['Statements with a valid source after filtering', '100%; filtered share < 10%'],
        ['Correct precedent in top 3 (recall@3)', '≥ 80%'],
        ['6M cause category matches the answer key', '≥ 70% (indicative; people decide)'],
        ['Time per AI step (p95)', '≤ 30 s'],
    ],
    measured='Measured so far: downtime and conflict rules give the expected result in 11 of 11 scenarios; 879 unit tests and 127 end-to-end checks pass. These are software tests, not AI accuracy: quality with a real model will be measured when the organisers\' APIs are available.',
    s5='5. Design and architecture',
    s51='5.1. Features and user flow',
    flow='Technician reports → engineer checks the timeline → AI drafts D1–D8, people approve each step → Referee challenges → actions done and verified → record closed and kept. Five roles: reporter, engineer, quality, manager, administrator.',
    eightd=[
        ['Step', 'Output', 'Approval condition'],
        ['D1', 'Team: reporter, department representative, engineer, quality officer, verifier, approver', 'Clear roles'],
        ['D2', 'Description, 5W2H, Is/Is Not, timeline, confirmed and unconfirmed facts', 'Every time has a source'],
        ['D3', 'Temporary operational containment, owner, due date', 'Evidence of execution'],
        ['D4', 'Ishikawa, 5 Whys, several hypotheses, evidence for and against', 'Evidence present, no open conflict'],
        ['D5', 'Corrective actions linked to causes, owner, due date, effect criterion', 'Human approval'],
        ['D6', 'Progress, evidence, effectiveness verdict', 'Only when effective'],
        ['D7', 'Prevention, procedure updates, periodic checks, training', 'Human approval'],
        ['D8', 'Summary, approval, knowledge capture', 'D1–D7 approved'],
    ],
    fig2='Figure 2. Approval blocked without evidence, stating what is needed and who decides.',
    fig3='Figure 3. Precedents with per-criterion score and the actions taken then.',
    s52='5.2. Architecture',
    layers=[
        ['Layer', 'Components'],
        ['Interface', 'React web app: dashboard, incidents, 8D records, knowledge base, equipment, AI settings'],
        ['Service', 'SAP CAP on Node.js/TypeScript; OData; role permissions; approval rules on the server'],
        ['AI', 'D1–D8 orchestrator, Referee, precedent retrieval, VNPT AI adapters'],
        ['Data', 'SQLite for the demo; CAP allows PostgreSQL (round 2)'],
    ],
    deploy='Pilot deployment (planned): a server in the hospital or VNPT Cloud, PostgreSQL, hospital sign-on, backup and logs. The current build uses SQLite and demo accounts.',
    s53='5.3. MVP scope',
    scope=[
        ('Built:', 'laboratory equipment of one synthetic hospital; manual, JSON, photo and voice intake (OCR, STT mocked); D1–D8; Referee; precedents; roles; dashboard; report export.'),
        ('Round 2:', 'VNPT APIs and a real model; the evaluation of 4.4; PostgreSQL and a deployment package.'),
        ('Out of scope:', 'direct device log ingestion, failure prediction, multi-hospital tenancy.'),
    ],
    s6='6. Feasibility and risk management',
    s61='6.1. Data',
    data='Needed: incident slips, device logs (exported from the analyzer software), handover notes, procedures, equipment list. Operational data only, no patient records. Today synthetic data: 14 incidents, 36 closed cases, 24 devices, 5 procedures, 11 test scenarios. A real pilot needs a data processing agreement, de-identification and a log quality check.',
    s62='6.2. Compliance',
    law=[
        'Personal Data Protection Law 91/2025/QH15, in force 01/01/2026 [S20]; the contest rules also require anonymisation under Decree 13/2023/NĐ-CP [S1].',
        'Law on Artificial Intelligence 134/2025/QH15, in force 01/03/2026 [S21]: systems must be risk classified; we will self-assess before deployment. The design already keeps human decisions, logs and AI-content labels.',
        'Not intended for diagnosis or treatment and does not decide return to service. Hospital legal staff must confirm this scope before real use.',
    ],
    s63='6.3. Main risks',
    risks=[
        ['Risk', 'Mitigation'],
        ['AI invents causes or numbers', 'Only real source ids may be cited; code computes numbers; human approval; Referee'],
        ['OCR or speech misreads', 'Text shown beside fields; confirmation required; original kept'],
        ['Conflicting or missing sources', 'Approval blocked, missing items listed, nothing auto-filled'],
        ['AI API outage or quota', 'Everything can be typed; status shown; each step is saved'],
        ['Users avoid data entry', 'Photo or voice intake; few required fields'],
        ['Blaming individuals', 'System and process causes first; roles recorded, not names'],
        ['Rights to third-party components', 'The inherited platform uses closed @cnma libraries (Conarum); the team will obtain written permission or replace them before round 2'],
    ],
    s7='7. Status, roadmap and team',
    status=[
        ['Item', 'Status'],
        ['Reused', 'The team\'s 8D Copilot for manufacturing quality: D1–D8 orchestration, approvals, audit, precedent retrieval, UI shell'],
        ['New for healthcare', 'Equipment incident model, multi-source timeline, blocking rules, roles, Vietnamese prompts, synthetic data, interface; three demo scenarios run'],
        ['Not verified', 'Live VNPT API calls (keys pending); real model quality; effect in a hospital; load'],
    ],
    roadmap=[
        ['When', 'Work'],
        ['Done (26/12/2026)', 'Domain conversion, data, interface, demo scenarios'],
        ['27–28/12', 'Deployment package, replace closed libraries, evaluation set, user interviews'],
        ['29/12 – 02/01/2027', 'Connect the APIs provided, measure as in 4.4, finish the demo'],
        ['04 – 07/01/2027', 'Final round'],
        ['Q1 2027', 'Pilot in one laboratory'],
    ],
    team_h='Team', team_head=['Name', 'Role', 'Relevant experience'],
    refs='References',
    sl_problem_note='[S6] concerns clinical incidents generally; [S8] is a single laboratory. We found no national figure for Vietnam.',
    sl_reg_note='Circular 43 applies to incidents affecting patients, including near misses. TCCS 01:2026/BYT is a standard whose adoption is encouraged.',
    sl_problem='One stopped analyzer, two sources, two different times',
    sl_problem_points=['Incident slip, device log and handover note can disagree', '82% of root cause recommendations rated weak (Hong Kong) [S6]', 'Late results: 39.8% due to equipment in one tuberculosis laboratory [S8]'],
    sl_reg='Regulation already requires this work', sl_users='Who uses it, what they get', sl_solution='Solution: AI proposes, people decide',
    steps=['Intake\nphoto, voice', 'Multi-source\ntimeline', '8D drafted by AI\n+ Referee', 'Evidence-gated\napproval', 'Effectiveness\ncheck', 'Knowledge base\napproved cases'],
    sl_conflict='Demo: the system does not choose when sources disagree', sl_gate='Demo: blocked without evidence, explainable precedents',
    sl_ai='AI method', sl_eval='Quality evaluation', sl_diff='Difference: 4 of 10 features claimed by none', sl_market='Market and revenue model', sl_arch='Architecture and data sovereignty', sl_risk='Risk and compliance', sl_status='Status, roadmap, team',
)

DIAG = {
    'vi': dict(sources='Phiếu báo sự cố\nNhật ký thiết bị\nBiên bản bàn giao', ocr='VNPT SmartReader\n(OCR) / SmartVoice\n(giọng nói)',
               confirm='Người dùng\nkiểm tra, sửa\ntừng trường', rules='Luật tất định (code)\nmốc giờ, thời gian dừng,\nmâu thuẫn nguồn',
               draft='LLM soạn nháp\nD1–D8 có\ndẫn nguồn', referee='AI Referee\nphân tích mù,\nđối chiếu kết luận', precedent='Truy hồi sự cố\ntương tự đã duyệt\n(có giải thích)',
               gate='Con người duyệt\ntừng bước;\nchặn khi thiếu\nbằng chứng', store='Hồ sơ + nhật ký kiểm toán (ai, lúc nào, đổi gì)', kb='Kho tri thức: chỉ ca đã đóng, đã duyệt'),
    'en': dict(sources='Incident slip\nDevice log\nShift handover note', ocr='VNPT SmartReader\n(OCR) / SmartVoice\n(speech)',
               confirm='User checks and\ncorrects every\nfield', rules='Deterministic rules\ntimes, downtime,\nsource conflicts',
               draft='LLM drafts\nD1–D8 with\ncitations', referee='AI Referee\nblind analysis,\nchallenges the draft', precedent='Retrieval of similar\napproved incidents\n(explained)',
               gate='Human approval\nper step;\nblocked without\nevidence', store='Case record + audit trail (who, when, what changed)', kb='Knowledge base: closed, approved cases only'),
}


def diagram(path, t):
    fig, ax = plt.subplots(figsize=(10, 5.4), dpi=170)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 54)
    ax.axis('off')

    def box(x, y, w, h, text, fc, ec='#0b2e59', color='#0b2e59', weight='normal'):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0.4,rounding_size=1.2', fc=fc, ec=ec, lw=1.1))
        ax.text(x + w / 2, y + h / 2, text, ha='center', va='center', fontsize=8.6, color=color, weight=weight)

    def arrow(x1, y1, x2, y2):
        ax.annotate('', xy=(x2, y2), xytext=(x1, y1), arrowprops=dict(arrowstyle='-|>', color='#475569', lw=1.1))

    box(1, 41, 22, 10, t['sources'], '#eef6fb')
    box(28, 41, 20, 10, t['ocr'], '#e6f4f1', ec='#0f766e')
    box(53, 41, 21, 10, t['confirm'], '#fff7e6', ec='#b45309')
    box(79, 41, 20, 10, t['rules'], '#eef6fb')
    arrow(23.6, 46, 27.4, 46)
    arrow(48.6, 46, 52.4, 46)
    arrow(74.6, 46, 78.4, 46)
    box(79, 23, 20, 11, t['draft'], '#f1f5f9')
    box(53, 23, 21, 11, t['referee'], '#f1f5f9')
    box(28, 23, 20, 11, t['precedent'], '#f1f5f9')
    box(1, 23, 22, 11, t['gate'], '#fff7e6', ec='#b45309', weight='bold')
    arrow(89, 40.4, 89, 34.6)
    arrow(78.4, 28.5, 74.6, 28.5)
    arrow(52.4, 28.5, 48.6, 28.5)
    arrow(27.4, 28.5, 23.6, 28.5)
    box(1, 6, 47, 10, t['store'], '#0b2e59', color='white')
    box(53, 6, 46, 10, t['kb'], '#0f766e', color='white', ec='#0f766e')
    arrow(12, 22.4, 12, 16.6)
    arrow(48.6, 11, 52.4, 11)
    arrow(60, 16.6, 42, 22.4)
    fig.savefig(path, bbox_inches='tight', pad_inches=0.05)
    plt.close(fig)


def team_rows(c):
    members = [m for m in TEAM.get('members', []) if m.get('name')] or [{'name': '[…]', 'role': '[…]', 'experience': '[…]'}] * 3
    return [c['team_head']] + [[m.get('name', ''), m.get('role', ''), m.get('experience', '')] for m in members]


# ── DOCX ────────────────────────────────────────────────────────────────────
def shade(cell, fill):
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), fill)
    cell._tc.get_or_add_tcPr().append(shd)


def dtable(doc, rows, widths, center_from=None, header=True):
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            cell = t.cell(i, j)
            cell.width = Cm(widths[j])
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            run = p.add_run(val)
            run.font.size = Pt(8.5)
            if center_from is not None and j >= center_from:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            if header and i == 0:
                run.bold = True
                run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
                shade(cell, '0B2E59')
    if header:
        flag = OxmlElement('w:tblHeader')
        flag.set(qn('w:val'), 'true')
        t.rows[0]._tr.get_or_add_trPr().append(flag)
    for row in t.rows:
        row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
    gap = doc.add_paragraph()
    gap.paragraph_format.space_after = Pt(0)
    gap.paragraph_format.line_spacing = 0.6


def head(doc, text, level=1):
    p = doc.add_heading(text, level=level)
    for r in p.runs:
        r.font.color.rgb = NAVY if level == 1 else TEAL
    return p


def para(doc, text, bold=False, italic=False, size=None, keep=False):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.bold, r.italic = bold, italic
    if size:
        r.font.size = Pt(size)
    p.paragraph_format.keep_with_next = keep
    return p


def bullets(doc, items):
    for it in items:
        p = doc.add_paragraph(style='List Bullet')
        p.paragraph_format.space_after = Pt(1)
        if isinstance(it, tuple):
            p.add_run(it[0] + ' ').bold = True
            p.add_run(it[1])
        else:
            p.add_run(it)


def figure(doc, path, caption, width):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(path, width=Cm(width))
    if caption:
        para(doc, caption, italic=True, size=8.5).alignment = WD_ALIGN_PARAGRAPH.CENTER


def two_figures(doc, items):
    t = doc.add_table(rows=2, cols=len(items))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for j, (path, caption) in enumerate(items):
        top, bottom = t.cell(0, j).paragraphs[0], t.cell(1, j).paragraphs[0]
        top.alignment = bottom.alignment = WD_ALIGN_PARAGRAPH.CENTER
        top.paragraph_format.keep_with_next = True
        top.paragraph_format.space_after = Pt(1)
        top.add_run().add_picture(path, width=Cm(8.5))
        r = bottom.add_run(caption)
        r.italic = True
        r.font.size = Pt(8.5)
    for row in t.rows:
        row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))


def cover(doc, c):
    def line(text, size, color=None, bold=False, after=2):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(after)
        r = p.add_run(text)
        r.font.size = Pt(size)
        r.bold = bold
        if color is not None:
            r.font.color.rgb = color

    line('8D Healthcare Copilot', 22, NAVY, True)
    line(c['tagline'], 11.5, TEAL)
    line(c['event'], 9)
    line(f"{c['team_label']}: {TEAM.get('team') or c['team_blank']}", 9.5, bold=True, after=6)


def docx_part(doc, lang):
    c = T[lang]
    cover(doc, c)
    head(doc, c['summary_h'])
    para(doc, c['summary'])
    dtable(doc, c['glance'], [3.0, 14.4], header=False)

    head(doc, c['s1'])
    head(doc, c['s11'], 2)
    para(doc, c['brief'])
    dtable(doc, c['users'], [4.2, 5.8, 7.4])
    head(doc, c['s12'], 2)
    para(doc, c['reg_h'], bold=True, keep=True)
    dtable(doc, c['regs'], [4.4, 13.0])
    para(doc, c['weak_h'], bold=True, keep=True)
    bullets(doc, c['weak'])
    para(doc, c['weak_note'], italic=True, size=9)
    para(doc, c['gap_h'], bold=True, keep=True)
    para(doc, c['gap'])
    para(doc, c['scene'])
    figure(doc, SHOT_CONFLICT, c['fig1'], 14.5)
    para(doc, c['valid_h'], bold=True, keep=True)
    para(doc, c['valid'])

    head(doc, c['s2'])
    head(doc, c['s21'], 2)
    dtable(doc, c['value'], [3.6, 5.4, 8.4])
    para(doc, c['value_note'], italic=True, size=9)
    head(doc, c['s22'], 2)
    dtable(doc, c['market'], [1.4, 6.0, 10.0])
    head(doc, c['s23'], 2)
    dtable(doc, c['impact'], [6.4, 4.2, 6.8])

    head(doc, c['s3'])
    head(doc, c['s31'], 2)
    para(doc, c['compare_intro'], keep=True)
    rows = [c['matrix_head']] + [[f] + list(m) for f, m in zip(c['features'], MATRIX)]
    dtable(doc, rows, [6.9, 2.1, 2.1, 2.1, 2.1, 2.1], center_from=1)
    para(doc, c['compare_result'])
    head(doc, c['s32'], 2)
    bullets(doc, c['ideas'])
    head(doc, c['s33'], 2)
    dtable(doc, c['tiers'], [5.0, 8.4, 4.0])
    bullets(doc, c['gtm'])

    head(doc, c['s4'])
    head(doc, c['s41'], 2)
    dtable(doc, c['why'], [6.4, 5.0, 6.0])
    para(doc, c['why_note'])
    head(doc, c['s42'], 2)
    dtable(doc, c['pipeline'], [3.0, 7.4, 7.0])
    head(doc, c['s43'], 2)
    para(doc, c['sovereignty'])
    head(doc, c['s44'], 2)
    para(doc, c['eval_sets'])
    dtable(doc, c['metrics'], [10.4, 7.0])
    para(doc, c['measured'])

    head(doc, c['s5'])
    head(doc, c['s51'], 2)
    para(doc, c['flow'])
    dtable(doc, c['eightd'], [1.2, 11.6, 4.6])
    two_figures(doc, [(SHOT_GATE, c['fig2']), (SHOT_SIMILAR, c['fig3'])])
    head(doc, c['s52'], 2)
    figure(doc, os.path.join(HERE, f'architecture-{lang}.png'), '', 15.5)
    dtable(doc, c['layers'], [3.0, 14.4])
    para(doc, c['deploy'])
    head(doc, c['s53'], 2)
    bullets(doc, c['scope'])

    head(doc, c['s6'])
    head(doc, c['s61'], 2)
    para(doc, c['data'])
    head(doc, c['s62'], 2)
    bullets(doc, c['law'])
    head(doc, c['s63'], 2)
    dtable(doc, c['risks'], [5.4, 12.0])

    head(doc, c['s7'])
    dtable(doc, c['status'], [3.6, 13.8])
    dtable(doc, c['roadmap'], [4.0, 13.4])
    head(doc, c['team_h'], 2)
    dtable(doc, team_rows(c), [5.0, 4.0, 8.4])


def page_number(section):
    p = section.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run()
    run.font.size = Pt(8)
    for tag, text in (('begin', None), (None, 'PAGE'), ('end', None)):
        if tag:
            el = OxmlElement('w:fldChar')
            el.set(qn('w:fldCharType'), tag)
        else:
            el = OxmlElement('w:instrText')
            el.text = text
        run._r.append(el)


def build_docx():
    doc = Document()
    sec = doc.sections[0]
    sec.page_height, sec.page_width = Cm(29.7), Cm(21)
    sec.left_margin = sec.right_margin = Cm(1.8)
    sec.top_margin = sec.bottom_margin = Cm(1.5)
    normal = doc.styles['Normal']
    normal.font.name = 'Calibri'
    normal.element.rPr.rFonts.set(qn('w:eastAsia'), 'Calibri')
    normal.font.size = Pt(10)
    normal.paragraph_format.space_after = Pt(4)
    for name, size in (('Heading 1', 13.5), ('Heading 2', 11)):
        style = doc.styles[name]
        style.font.name = 'Calibri'
        style.font.size = Pt(size)
        style.paragraph_format.space_before = Pt(8)
        style.paragraph_format.space_after = Pt(3)
    page_number(sec)

    docx_part(doc, 'vi')
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
    docx_part(doc, 'en')
    head(doc, 'Nguồn tham khảo / References')
    for key, title, url in SOURCES:
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(1)
        p.add_run(f'[{key}] {title}. ').font.size = Pt(8)
        r = p.add_run(url)
        r.font.size = Pt(7.5)
        r.font.color.rgb = TEAL
    out = os.path.join(HERE, '8D-Healthcare-Copilot_Proposal_VI-EN.docx')
    doc.save(out)
    print(out)


# ── PPTX ────────────────────────────────────────────────────────────────────
P_NAVY, P_TEAL, P_INK = PRGB(0x0B, 0x2E, 0x59), PRGB(0x0F, 0x76, 0x6E), PRGB(0x1F, 0x29, 0x37)
P_WHITE, P_PALE = PRGB(0xFF, 0xFF, 0xFF), PRGB(0xEE, 0xF6, 0xFB)


def text(slide, x, y, w, h, content, size=16, color=P_INK, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    for i, line in enumerate(content if isinstance(content, list) else [content]):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = PPt(6)
        lead, body = line if isinstance(line, tuple) else (None, line)
        if lead:
            r = p.add_run()
            r.text = lead + ' '
            r.font.size, r.font.bold, r.font.color.rgb = PPt(size), True, P_TEAL
        r = p.add_run()
        r.text = body
        r.font.size, r.font.bold, r.font.color.rgb = PPt(size), bold, color
    return box


def rect(slide, x, y, w, h, fill, shape=MSO_SHAPE.RECTANGLE):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    s.fill.solid()
    s.fill.fore_color.rgb = fill
    s.line.fill.background()
    s.shadow.inherit = False
    return s


def ptable(slide, x, y, widths, rows, size=12, center_from=None, row_h=0.36):
    table = slide.shapes.add_table(len(rows), len(rows[0]), Inches(x), Inches(y), Inches(sum(widths)), Inches(row_h * len(rows))).table
    for j, w in enumerate(widths):
        table.columns[j].width = Inches(w)
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            cell = table.cell(i, j)
            cell.margin_left = cell.margin_right = Inches(0.07)
            cell.margin_top = cell.margin_bottom = Inches(0.03)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            cell.fill.fore_color.rgb = P_NAVY if i == 0 else (P_PALE if i % 2 else P_WHITE)
            p = cell.text_frame.paragraphs[0]
            if center_from is not None and j >= center_from:
                p.alignment = PP_ALIGN.CENTER
            r = p.add_run()
            r.text = val
            r.font.size = PPt(size)
            r.font.color.rgb = P_WHITE if i == 0 else P_INK
            r.font.bold = i == 0


def new_slide(prs, title):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    rect(slide, 0, 0, 13.333, 1.05, P_NAVY)
    text(slide, 0.5, 0.12, 12.3, 0.8, title, size=26, color=P_WHITE, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    text(slide, 0.5, 7.05, 9, 0.3, '8D Healthcare Copilot · VNPT AI Hackathon 2026', size=10, color=P_TEAL)
    text(slide, 12.3, 7.05, 0.7, 0.3, str(len(prs.slides)), size=10, color=P_TEAL, align=PP_ALIGN.RIGHT)
    return slide


def build_pptx(lang):
    c = T[lang]
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)

    s = prs.slides.add_slide(prs.slide_layouts[6])
    rect(s, 0, 0, 13.333, 7.5, P_NAVY)
    text(s, 0.9, 1.7, 11.5, 1.0, '8D Healthcare Copilot', size=48, color=P_WHITE, bold=True)
    text(s, 0.9, 2.9, 11.5, 1.0, c['tagline'], size=22, color=PRGB(0x99, 0xE6, 0xD8))
    text(s, 0.9, 4.5, 11.5, 0.9, c['event'], size=15, color=P_WHITE)
    text(s, 0.9, 5.7, 11.5, 0.5, f"{c['team_label']}: {TEAM.get('team') or c['team_blank']}", size=16, color=P_WHITE, bold=True)

    s = new_slide(prs, c['sl_problem'])
    for i, point in enumerate(c['sl_problem_points']):
        x = 0.5 + i * 4.15
        rect(s, x, 1.5, 3.95, 2.3, P_PALE, MSO_SHAPE.ROUNDED_RECTANGLE)
        text(s, x + 0.2, 1.6, 3.55, 2.1, point, size=20, color=P_NAVY, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)
    text(s, 0.5, 4.3, 12.3, 2.0, c['scene'], size=18)
    text(s, 0.5, 6.45, 12.3, 0.45, c['sl_problem_note'], size=11)

    s = new_slide(prs, c['sl_reg'])
    ptable(s, 0.5, 1.5, [3.6, 8.7], c['regs'], size=15, row_h=0.8)
    text(s, 0.5, 5.9, 12.3, 0.9, c['sl_reg_note'], size=13)

    s = new_slide(prs, c['sl_users'])
    ptable(s, 0.5, 1.5, [3.0, 4.2, 5.1], c['users'], size=15, row_h=0.8)

    s = new_slide(prs, c['sl_solution'])
    for i, step in enumerate(c['steps']):
        x = 0.45 + i * 2.1
        rect(s, x, 2.0, 1.95, 1.5, P_TEAL if i in (2, 5) else P_NAVY, MSO_SHAPE.ROUNDED_RECTANGLE)
        text(s, x, 2.05, 1.95, 1.4, step, size=14, color=P_WHITE, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
    text(s, 0.5, 4.2, 12.3, 2.5, c['ideas'], size=18)

    s = new_slide(prs, c['sl_conflict'])
    s.shapes.add_picture(SHOT_CONFLICT, Inches(0.5), Inches(1.3), height=Inches(5.6))
    text(s, 10.7, 1.6, 2.3, 5.2, c['fig1'], size=14)

    s = new_slide(prs, c['sl_gate'])
    s.shapes.add_picture(SHOT_GATE, Inches(0.4), Inches(1.5), width=Inches(6.2))
    s.shapes.add_picture(SHOT_SIMILAR, Inches(6.75), Inches(1.5), width=Inches(6.2))
    text(s, 0.4, 5.2, 6.2, 1.2, c['fig2'], size=14)
    text(s, 6.75, 5.2, 6.2, 1.2, c['fig3'], size=14)

    s = new_slide(prs, c['sl_ai'])
    ptable(s, 0.4, 1.25, [2.2, 5.6, 4.75], c['pipeline'], size=11.5, row_h=0.66)

    s = new_slide(prs, c['sl_eval'])
    ptable(s, 0.5, 1.35, [5.4, 3.4], c['metrics'], size=13.5, row_h=0.48)
    text(s, 9.6, 1.35, 3.3, 5.5, c['eval_sets'], size=13.5)
    text(s, 0.5, 5.55, 8.8, 1.4, c['measured'], size=13, color=P_NAVY)

    s = new_slide(prs, c['sl_diff'])
    rows = [c['matrix_head']] + [[f] + list(m) for f, m in zip(c['features'], MATRIX)]
    ptable(s, 0.4, 1.25, [5.3, 1.45, 1.45, 1.45, 1.45, 1.45], rows, size=12, center_from=1, row_h=0.42)
    text(s, 0.4, 6.25, 12.5, 0.75, c['compare_result'], size=11.5)

    s = new_slide(prs, c['sl_market'])
    ptable(s, 0.5, 1.3, [0.9, 4.4, 7.0], c['market'], size=12.5, row_h=0.6)
    ptable(s, 0.5, 4.1, [3.9, 5.9, 2.5], c['tiers'], size=12.5, row_h=0.5)
    text(s, 0.5, 6.25, 12.3, 0.75, c['gtm'][1], size=12.5)

    s = new_slide(prs, c['sl_arch'])
    s.shapes.add_picture(os.path.join(HERE, f'architecture-{lang}.png'), Inches(0.4), Inches(1.3), width=Inches(8.9))
    text(s, 9.55, 1.4, 3.4, 5.4, [c['sovereignty'], c['deploy']], size=14)

    s = new_slide(prs, c['sl_risk'])
    ptable(s, 0.5, 1.25, [4.0, 8.3], c['risks'], size=12.5, row_h=0.45)
    text(s, 0.5, 5.2, 12.3, 1.8, c['law'], size=12.5)

    s = new_slide(prs, c['sl_status'])
    ptable(s, 0.5, 1.3, [2.6, 9.7], c['status'], size=12, row_h=0.5)
    ptable(s, 0.5, 3.45, [2.6, 4.4], c['roadmap'], size=11.5, row_h=0.4)
    ptable(s, 7.7, 3.45, [2.0, 1.3, 1.8], team_rows(c), size=11.5, row_h=0.4)

    out = os.path.join(HERE, f'8D-Healthcare-Copilot_Slides_{lang.upper()}.pptx')
    prs.save(out)
    print(out, len(prs.slides), 'slides')


if __name__ == '__main__':
    for code in ('vi', 'en'):
        diagram(os.path.join(HERE, f'architecture-{code}.png'), DIAG[code])
    build_docx()
    build_pptx('vi')
    build_pptx('en')
    bundle = os.path.join(HERE, '8D-Healthcare-Copilot_Round1.zip')
    with zipfile.ZipFile(bundle, 'w', zipfile.ZIP_DEFLATED) as z:
        for name in ('Proposal_VI-EN.docx', 'Slides_VI.pptx', 'Slides_EN.pptx'):
            z.write(os.path.join(HERE, f'8D-Healthcare-Copilot_{name}'), f'8D-Healthcare-Copilot_{name}')
    print(bundle)
