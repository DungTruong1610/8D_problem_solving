using { cnma.proresolve as ns } from '../db/schema/schema';

/**
 * Service báo cáo 8D — backend cho trang 8D Reports.
 *
 * Hai entity để đọc, hai action để chạy pipeline AI. Không mở CREATE/UPDATE
 * trực tiếp trên Reports: một report chỉ được sinh ra qua `analyzeFromJson`,
 * cho phép ghi tay sẽ tạo ra bản ghi không có `sourcePayload` và không
 * reanalyze được.
 */
@path: '/api/cnma/EIGHTD_SRV'
@(requires: 'authenticated-user')
service EightDService {

    /**
     * Báo cáo 8D. Đọc kèm disciplines bằng `?$expand=disciplines`.
     *
     * Không mở CREATE/UPDATE có chủ đích: report chỉ được sinh qua
     * `analyzeFromJson`, và tầng repository ghi thẳng xuống db chứ không qua
     * service này. Mở ghi ở đây chỉ tạo đường tắt để lọt vào bản ghi thiếu
     * `sourcePayload`, tức là không bao giờ chạy lại được.
     *
     * DELETE thì mở cho admin: mỗi lần phân tích tạo một bản ghi mới, nên chạy
     * thử nhiều lần sẽ tích rác. Không có đường xoá thì cách duy nhất để dọn là
     * xoá luôn file sqlite. Composition sẽ xoá disciplines theo.
     */
    @restrict: [
        { grant: 'READ',   to: 'authenticated-user' },
        { grant: 'DELETE', to: 'admin' }
    ]
    entity Reports as projection on ns.Reports;

    @readonly
    entity Disciplines as projection on ns.Disciplines;

    /**
     * Hospital incidents. Full CRUD: an incident is a record people type in.
     * Server handlers own `incidentId`, the derived times, `downtimeMinutes`
     * and observation confirmation — client values for those are ignored.
     */
    @restrict: [
        { grant: ['READ'], to: 'authenticated-user' },
        { grant: ['CREATE', 'UPDATE'], to: ['Reporter', 'Engineer', 'Quality', 'admin'] },
        { grant: ['DELETE'], to: 'admin' }
    ]
    entity Incidents as projection on ns.Incidents;

    @readonly entity IncidentSources as projection on ns.IncidentSources;
    @readonly entity IncidentObservations as projection on ns.IncidentObservations;
    @readonly entity IncidentChecks as projection on ns.IncidentChecks;

    @restrict: [
        { grant: ['READ'], to: 'authenticated-user' },
        { grant: ['CREATE', 'UPDATE', 'DELETE'], to: 'admin' }
    ]
    entity Hospitals as projection on ns.Hospitals;

    @restrict: [
        { grant: ['READ'], to: 'authenticated-user' },
        { grant: ['CREATE', 'UPDATE', 'DELETE'], to: 'admin' }
    ]
    entity Departments as projection on ns.Departments;

    @restrict: [
        { grant: ['READ'], to: 'authenticated-user' },
        { grant: ['CREATE', 'UPDATE', 'DELETE'], to: ['Engineer', 'admin'] }
    ]
    entity MedicalEquipment as projection on ns.MedicalEquipment;

    @restrict: [
        { grant: ['READ'], to: 'authenticated-user' },
        { grant: ['CREATE', 'UPDATE', 'DELETE'], to: ['Engineer', 'admin'] }
    ]
    entity EquipmentCheckRecords as projection on ns.EquipmentCheckRecords;

    @readonly
    entity RiskRegister as projection on ns.RiskRegister;

    /**
     * Bằng chứng hoàn thành task (PDF evidence).
     *
     * Cho phép READ, CREATE, DELETE (KHÔNG cho UPDATE metadata trực tiếp: muốn
     * đổi file đã nộp thì xoá rồi nộp lại để vết rõ ràng).
     */
    @restrict: [
        { grant: ['READ'], to: 'authenticated-user' },
        { grant: ['CREATE', 'UPDATE', 'DELETE'], to: ['Engineer', 'Quality', 'admin'] }
    ]
    entity TaskEvidences as projection on ns.TaskEvidences;

    /**
     * Chạy pipeline: validate dataset → map facts → AI parseData → AI analyzeDefect
     * → lưu. Trả về ID của report vừa tạo.
     *
     * Chạy Ở NỀN qua `cds.spawn`: action trả về reportID NGAY, trạng thái bản ghi
     * đi Analyzing -> Analyzed/Failed. Client theo dõi bằng cách poll `status`,
     * không chờ response. Một lượt phân tích mất khoảng 3 phút — chờ đồng bộ thì
     * mọi timeout HTTP trên đường đi đều cắt trước khi AI xong.
     *
     * Lỗi ở giữa chừng vẫn để lại một bản ghi Reports với status = Failed và
     * `errorMessage`, chứ không nuốt lỗi — có bản ghi thì còn debug được.
     *
     * @param payload  JSON Golden Dataset, nguyên văn
     * @param title    Nhãn tuỳ chọn cho lần chạy; bỏ trống thì lấy symptom_short_text
     */
    @(requires: ['Engineer', 'Quality', 'admin'])
    action analyzeFromJson(payload : LargeString, title : String) returns String;

    /**
     * Open an 8D investigation from a recorded incident. The server builds the
     * payload, so the client cannot analyse something other than what is stored.
     * One incident has at most one investigation.
     *
     * @param incidentKey  UUID of the `Incidents` row.
     * @param dueDate      Committed completion date, `YYYY-MM-DD`. Optional.
     */
    @(requires: ['Engineer', 'Quality', 'admin'])
    action startEightD(incidentKey : String, title : String, dueDate : String, coordinator : String) returns String;

    /**
     * Sửa hạn cam kết và người điều phối của một case ĐANG chạy.
     *
     * ── Vì sao phải sửa được sau khi tạo ──
     * Hai trường này được nhập ở popup mở 8D, tức trong vài giây trước khi phân
     * tích bắt đầu — đúng lúc người ta biết ít nhất về case. Một hạn chỉ đặt được
     * ở khoảnh khắc đó là một hạn không dùng được: hạn trượt, điều phối viên nghỉ,
     * và tuần sau không ai sửa nổi. Nên cùng hai trường, hai đường ghi.
     *
     * ── Vì sao là action hẹp chứ không phải mở UPDATE trên `Reports` ──
     * Cùng lý do như `saveDisciplineField`: mở UPDATE là mở cả 40 cột, trong đó có
     * `caseContext`, `sourcePayload` và mọi kết quả AI. Action này chạm đúng hai
     * cột và không chạm gì khác.
     *
     * Gửi chuỗi rỗng để XOÁ một trường — đây là màn hình sửa, khác `startEightD`
     * (ở đó "để trống" nghĩa là "lấy giá trị suy từ payload").
     *
     * @param reportID    ID của report.
     * @param dueDate     Hạn hoàn tất, ISO `YYYY-MM-DD`. Rỗng để xoá.
     * @param coordinator Người điều phối. Rỗng để xoá.
     * @returns           `reportID`.
     */
    action setCaseCommitments(reportID : String, dueDate : String, coordinator : String) returns String;

    @(requires: ['Engineer', 'Quality', 'admin'])
    action reanalyze(reportID : String) returns String;

    /**
     * Chạy lại các bước downstream (ví dụ D5..D8) dựa trên kết quả các bước trước đã sửa.
     *
     * @param reportID ID của report.
     * @param fromStep Mã bước bắt đầu chạy lại (mặc định là 'D5').
     */
    @(requires: ['Engineer', 'Quality', 'admin'])
    action reanalyzeDownstream(reportID : String, fromStep : String) returns String;

    /**
     * Lấy trước số kế tiếp sẽ được cấp cho một đối tượng ('INCIDENT', 'CHECKREC').
     * Dùng để hiển thị mã tự động trên form trước khi lưu.
     */
    function peekNextNumber(object : String) returns String;

    // ── Kho case lịch sử ─────────────────────────────────────────────────────

    /**
     * Kho tiền lệ. Đọc / sửa / xoá được, nhưng KHÔNG TẠO được qua OData.
     *
     * ── Vì sao CREATE bị đóng ──
     * Một dòng ghi tay không có `defectKeywords`, `materialFamily`, `searchText`
     * hay `attributesJson` tính sẵn — nên nó nằm trong kho, hiện ra ở màn hình,
     * và lặng lẽ ăn 0 điểm ở mọi tiêu chí. Nhìn từ ngoài giống hệt "không có case
     * nào tương tự". Đó không phải thứ chặn được bằng lời nhắc trên UI: chừng nào
     * đường ghi còn mở thì sớm muộn cũng có người đi vào.
     *
     * Từ Phase 5 chỉ còn ĐÚNG HAI đường vào kho, cả hai đều tính đủ các cột trên
     * bằng cùng một hàm (`writeHistoricalCase`):
     *
     *   1. `seedCaseLibrary` — nạp hàng loạt dữ liệu cũ.        provenance=imported
     *   2. Duyệt D8 — case do chính app này đóng.               provenance=closed-in-app
     *
     * UPDATE vẫn mở để sửa lỗi chính tả trên một dòng đã có; handler
     * `before UPDATE` tính lại `defectKeywords` khi `defectText` đổi.
     */
    @restrict: [
        { grant: ['READ'], to: 'authenticated-user' },
        { grant: ['UPDATE', 'DELETE'], to: ['Quality', 'admin'] }
    ]
    entity HistoricalCases as projection on ns.HistoricalCases;

    @readonly
    entity HistoricalTeamMembers as projection on ns.HistoricalTeamMembers;

    /**
     * Hành động của case đã đóng, đọc được ĐỘC LẬP với case cha.
     *
     * ── Vì sao cần một projection tường minh ──
     * `HistoricalActions` là composition con của `HistoricalCases`, nên CAP đã tự
     * phơi nó ra trong service. Nhưng entity tự phơi chỉ tới được qua cha
     * (`HistoricalCases(ID)/actions`); gọi thẳng `/HistoricalActions` trả 405.
     * Màn hình Code Catalogues cần đếm mã nhiệm vụ trên TOÀN kho, và đi vòng qua
     * `$expand` của 25 case chỉ để lấy một cột là kéo về cả kho để đếm 78 dòng.
     *
     * `@readonly` chứ không mở ghi: hành động vào kho qua đúng hai đường đã khai
     * ở `HistoricalCases` ở trên (`seedCaseLibrary` và duyệt D8), và mã nhiệm vụ
     * là do LUẬT suy ra chứ không do ai gõ — một đường ghi ở đây là một nguồn mã
     * thứ hai.
     */
    @readonly
    entity HistoricalActions as projection on ns.HistoricalActions;

    /**
     * Case tiền lệ của một report, kèm điểm và diễn giải từng tiêu chí.
     *
     * Trả JSON `PrecedentResult`. Không có tiền lệ ⇒ `precedents` rỗng và
     * `reason` nói rõ vì sao — phân biệt được "kho chưa nạp" với "đã tìm nhưng
     * không đủ điểm", hai thứ nhìn ngoài UI giống hệt nhau.
     */
    function findPrecedents(reportID : String) returns String;

    /**
     * Ghi lai nhom 8D ma nguoi dung da chot cho D1.
     *
     * -- Vi sao mot action HEP thay vi mo UPDATE tren Disciplines --
     * `Disciplines` van `@readonly` co chu dich: `resultJson` la ket luan cua AI,
     * mo ghi tu do len no nghia la bat ky ai cung sua duoc nguyen nhan goc, chuoi
     * 5-Why hay trich dan nguon ma khong de lai dau vet - dung thu ma ca pipeline
     * nay duoc dung len de chong.
     *
     * Action nay chi ghi DUNG mot khoa: `team.assignedRoster`. `team.roster` do AI
     * de xuat khong bi dung toi, nen luon doi chieu duoc "AI de xuat ai" voi
     * "nguoi dung chot ai" - va do la thu chung minh con nguoi van quyet, khong
     * phai may.
     *
     * @param disciplineID ID cua dong D1 trong `Disciplines`.
     * @param roster       Mang JSON: [{ partnerId, partnerName, functionTitle, partnerRole }]
     */
    action saveTeamRoster(disciplineID : String, roster : LargeString) returns String;

    /**
     * Ghi mot o do NGUOI DUNG nhap tren mot buoc D.
     *
     * -- Vi sao khong mo UPDATE tren Disciplines --
     * `resultJson` la ket luan cua AI. Mo ghi tu do len no nghia la bat ky ai
     * cung sua duoc nguyen nhan goc, chuoi 5-Why hay trich dan nguon ma khong
     * de lai dau vet - dung thu ca pipeline nay duoc dung len de chong.
     *
     * Action nay chi ghi duoc nhung khoa nam trong danh sach cho phep o server
     * (`HUMAN_WRITABLE_FIELDS`). Moi khoa deu la khoa RIENG cua nguoi dung, tach
     * khoi ban AI viet - vi du `problem.statementOverride` khong dung toi
     * `problem.statement`, nen luon doi chieu duoc may viet gi va nguoi sua gi.
     *
     * @param disciplineID ID dong trong `Disciplines`.
     * @param fieldKey     Khoa trong `resultJson`, phai nam trong danh sach cho phep.
     * @param valueJson    Gia tri, ma hoa JSON (chuoi, so, mang... deu duoc).
     */
    action saveDisciplineField(disciplineID : String, fieldKey : String, valueJson : LargeString) returns String;

    /**
     * Ghi quyet dinh duyet cua ky su chat luong cho MOT buoc D.
     *
     * -- Vi sao can action rieng --
     * AI chi soan nhap. Khong buoc nao duoc coi la chot cho toi khi mot con nguoi
     * bam duyet, va D8 chi mo cong dong case khi D1-D7 deu Approved. Khong co
     * duong ghi nay thi ca hai luat do khong ton tai trong du lieu.
     *
     * Moi lan bam ghi hai cho: trang thai hien tai tren `Disciplines`, va mot dong
     * KHONG XOA DUOC trong `ReviewEvents`. Danh tinh nguoi bam lay tu `req.user`,
     * KHONG nhan tu client - chu ky ma client tu khai duoc thi khong phai chu ky.
     *
     * @param disciplineID ID dong trong `Disciplines`.
     * @param decision     'approve' | 'request-change' | 'reopen'.
     * @param note         Bat buoc voi 'request-change'. Tra lai ma khong noi sua
     *                     gi thi nguoi nhan khong lam gi duoc.
     * @returns            JSON { code, fromStatus, toStatus, reviewedBy, reviewedAt, gate }
     */
    action reviewDiscipline(disciplineID : String, decision : String, note : String) returns String;

    /**
     * Xác nhận (Confirm) hoặc hủy xác nhận một ô thông tin do AI parse ra trên một bước D.
     *
     * @param disciplineID ID dòng trong `Disciplines`.
     * @param fieldKey     Tên trường thông tin (ví dụ: 'problem.what', 'team.roster'...).
     * @param confirmed    true = xác nhận; false = hủy xác nhận.
     * @returns            JSON { confirmedFields: string[] }
     */
    action confirmDisciplineField(disciplineID : String, fieldKey : String, confirmed : Boolean) returns String;

    /**
     * Cập nhật trạng thái xử lý (workState) của một bước D ('NotStarted' | 'InProgress').
     *
     * Giá trị 'Completed' bị từ chối với mã lỗi 400 vì 'Completed' là trạng thái
     * dẫn xuất khi bước đã được Approved qua cổng duyệt.
     *
     * @param disciplineID ID dòng trong `Disciplines`.
     * @param workState    'NotStarted' | 'InProgress'.
     * @returns            JSON { workState: string }
     */
    action setDisciplineWorkState(disciplineID : String, workState : String) returns String;

    /** Vet duyet cua mot report, moi nhat truoc. Nguon cho panel audit tren UI. */
    function getReviewTrail(reportID : String) returns String;

    /**
     * Các lần AI dừng của một case (dữ kiện chưa xác minh / ngoài phạm vi / vượt
     * thẩm quyền), kèm trạng thái gỡ. Luật ở `srv/src/domain/eightd/stops.ts`.
     */
    function getCaseStops(reportID : String) returns String;

    /** Người gỡ một lần dừng — `note` bắt buộc, ghi một dòng `stop-resolved` vào vết. */
    action resolveStop(reportID : String, stopId : String, note : String) returns String;

    /**
     * Đề xuất kiểm soát / bảo trì phòng ngừa cho D7, suy ra từ nguyên nhân gốc D4
     * ĐÃ DUYỆT và case đã đóng cùng mã lỗi + work center. Luật ở
     * `srv/src/domain/eightd/maintenance/rules.ts`.
     *
     * KHÔNG ghi gì: UI lưu kết quả vào `preventive.maintenancePlan` bằng
     * `saveDisciplineField`. Quyết định đã có trên D7 được giữ khi tạo lại.
     *
     * @returns JSON { defectType, refusal, occurrences[], intervals, proposals[], stops[] }
     */
    action proposeMaintenancePlan(reportID : String) returns String;

    /**
     * Duyệt / từ chối MỘT đề xuất bảo trì đã lưu trên D7.
     *
     * Action riêng chứ không qua `saveDisciplineField`: `decidedBy` phải lấy từ
     * `req.user`, và mỗi quyết định để lại một dòng `maintenance-decision` trong
     * `ReviewEvents` — đường ghi trường chung không làm được cả hai.
     *
     * @param decision 'approve' | 'reject'
     * @param note     Ghi chú tuỳ chọn.
     */
    action decideMaintenanceProposal(reportID : String, proposalId : String, decision : String, note : String) returns String;

    /** Lịch sử bảo trì của một loại lỗi: các đề xuất Approved trên mọi report, mới nhất trước. */
    function getMaintenanceHistory(incidentTypeCode : String, equipmentClass : String) returns String;

    /**
     * Toàn bộ lịch sử bảo trì đã duyệt, gom theo loại lỗi (mã lỗi + work center) —
     * nguồn của tab "Maintenance History" ở Master Data. Chỉ đọc.
     *
     * @returns JSON { groups: [{ incidentTypeCode, incidentTypeText, equipmentClass,
     *          occurrenceCount, latestGapDays | null, proposals[] }] }, newest approval first.
     */
    function listMaintenanceHistory() returns String;

    /**
     * Danh sách toàn bộ bằng chứng hoàn thành của một report (không kèm content).
     * Phục vụ hiển thị trên tab Evidence của panel lưu trữ.
     */
    function listTaskEvidence(reportID : String) returns String;

    // ── Evidence timeline ────────────────────────────────────────────────────

    /**
     * Timeline of one investigation: derived times, downtime, conflicts, missing
     * facts, the sources and every observation with its history. JSON.
     */
    function getCaseTimeline(reportID : String) returns String;

    /**
     * A person settles a disagreement between sources. Nothing is deleted: the
     * other observations become `rejected`, or are re-labelled to another field
     * (e.g. an 08:15 "stop" time that was really the report time). `note` is
     * required. Writes an audit event, recomputes downtime, and returns D2…D8
     * to Draft because their basis changed.
     *
     * @param relabelJson  JSON `[{ "observationId": "O1", "field": "reportedAt" }]`, may be empty.
     * @returns            The new timeline, same shape as `getCaseTimeline`.
     */
    @(requires: ['Engineer', 'Quality', 'admin'])
    action resolveTimelineConflict(reportID : String, field : String, observationId : String,
                                   relabelJson : LargeString, note : String) returns String;

    /**
     * D6: did the completed actions actually work? Separate from task status.
     * The verifier is `req.user`. D6 cannot be approved until `result` is 'effective'.
     *
     * @param result 'effective' | 'not-effective'
     */
    @(requires: ['Engineer', 'Quality', 'Manager', 'admin'])
    action recordEffectiveness(disciplineID : String, result : String, criteria : String, note : String) returns String;

    // ── Dashboard ────────────────────────────────────────────────────────────

    /**
     * KPIs computed from the database for incidents found in [fromDate, toDate]
     * (ISO dates, either may be empty). JSON, see `dashboard.ts`.
     */
    function getDashboard(fromDate : String, toDate : String) returns String;

    // ── VNPT AI services (keys stay on the server) ───────────────────────────

    /** Per service: { id, name, mode: 'live'|'mock'|'unavailable', detail }. JSON. */
    function getIntegrationStatus() returns String;

    /**
     * OCR an incident slip / inspection record and propose form fields.
     * `content` is base64. Returns JSON { mode, provider, text, fields[], message }.
     * A failed live call is an error, never a mock result.
     */
    @(requires: ['Reporter', 'Engineer', 'Quality', 'admin'])
    action extractDocument(fileName : String, mediaType : String, content : LargeString) returns String;

    /** Speech to text for a spoken incident report. JSON { mode, provider, transcript, message }. */
    @(requires: ['Reporter', 'Engineer', 'Quality', 'admin'])
    action transcribeAudio(mediaType : String, content : LargeString) returns String;

    /** Look up the hospital's procedure documents. JSON { mode, answer, citations[] }. */
    action askSop(question : String) returns String;

    /** { id, roles[] } of the signed-in user, for the UI. JSON. */
    function getCurrentUser() returns String;

    /**
     * Nạp case vào kho tiền lệ.
     *
     * Có mặt vì trên Cloud Foundry không chạy được script cục bộ đối với HDI
     * container. Thay thế theo `notificationId`, nên nạp lại cùng bộ dữ liệu là
     * an toàn.
     *
     * @param payload Mảng JSON các case, hoặc một case đơn lẻ.
     */
    @(requires: 'admin')
    action seedCaseLibrary(payload : LargeString) returns String;

    /** Xoá sạch kho. Dùng khi muốn nạp lại từ đầu. */
    @(requires: 'admin')
    action clearCaseLibrary() returns String;

    /**
     * Sinh vector cho các case trong kho — bước bắt buộc để tiêu chí ngữ nghĩa
     * hoạt động.
     *
     * Tách khỏi `seedCaseLibrary` vì nạp kho là thao tác DB thuần luôn chạy được,
     * còn nhúng thì phụ thuộc AI Core. Gộp chung thì một sự cố bên AI khiến kho
     * không nạp được, trong khi chấm điểm theo luật vốn không cần vector.
     *
     * @param force true = nhúng lại tất cả. Dùng khi đổi công thức ghép searchText
     *              hoặc đổi model nhúng — vector cũ khi đó không còn so được.
     */
    @(requires: 'admin')
    action embedCaseLibrary(force : Boolean) returns String;
}

// `incidentId` is mandatory in the database but issued by the server, so it is
// not required in the request (CAP validates input before any handler runs).
annotate EightDService.Incidents with {
    incidentId @mandatory: null;
}

annotate EightDService.EquipmentCheckRecords with {
    recordId @mandatory: null;
}
