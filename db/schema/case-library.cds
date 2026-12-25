namespace cnma.proresolve;

using { cuid, managed } from '@sap/cds/common';

/**
 * Kho case 8D lịch sử — nguồn duy nhất để tìm tiền lệ.
 *
 * ── Vì sao tách khỏi `Reports` ──
 * `Reports` là MỘT DÒNG MỖI LẦN CHẠY phân tích: chạy lại cùng một case ba lần thì
 * có ba dòng. Kho tiền lệ cần đúng một dòng mỗi case, và phải sống độc lập với
 * việc ai đó có bấm phân tích hay không. Trộn hai thứ lại thì mỗi lần chạy thử
 * lại làm lệch phép đếm tần suất của D1.
 *
 * ── Vì sao phẳng, không join master data ──
 * Chấm điểm so ba khoá: work center, defect code, material. Cả ba phải nằm ngay
 * trên dòng để lọc bằng index. Dựng bảng Material/WorkCenter riêng chỉ để join
 * lại đúng một dòng là trả giá bằng mọi câu truy vấn mà không được gì.
 */
@assert.unique: { incident: [incidentId] }
entity HistoricalCases : cuid, managed {

    /** Business key. Every precedent citation uses it. */
    incidentId        : String(30)  @mandatory;

    symptomShortText  : String(255);
    /** In Process | Completed | Closed. Only closed cases are precedents. */
    recordStatus      : String(30);
    foundDate         : Date;
    completionDate    : Date;
    operationalImpact : String(500);
    affectedCount     : Integer;
    affectedUnit      : String(20);

    // ── Scoring keys ─────────────────────────────────────────────────────────
    departmentId      : String(20);
    departmentName    : String(120);
    incidentTypeCode  : String(30);
    incidentTypeText  : String(120);
    errorCode         : String(30);
    equipmentId       : String(30);
    equipmentName     : String(160);
    equipmentClass    : String(40);
    equipmentModel    : String(80);
    downtimeMinutes   : Integer;

    /** Normalised tokens of `incidentTypeText`, computed at load time. */
    incidentKeywords  : String(500);
    /** Normalised tokens of `incidentTypeText` and `symptomShortText`. */
    searchKeywords    : String(1000);

    /** closed-in-app (approved D8 here) | imported (synthetic library seed). */
    provenance        : String(20);
    /** Report that produced the row; null for imported rows. */
    sourceReportID    : String(36);

    rootCauseCategory : String(30);
    riskId            : String(30);
    sourcePayload     : LargeString;
    /** `sourcePayload` flattened to `path -> value` for profile scoring. */
    attributesJson    : LargeString;

    // ── Tìm theo ngữ nghĩa ───────────────────────────────────────────────────

    /**
     * Đoạn văn được đem đi nhúng. Ghép lúc nạp kho, xem `buildSearchText`.
     *
     * Lưu lại chứ không ghép lại mỗi lần vì hai lý do: nó là thứ giải thích được
     * *vì sao* hai case gần nhau, và khi đổi công thức ghép thì so hai cột này
     * biết ngay case nào cần nhúng lại.
     */
    searchText        : LargeString;

    /**
     * Vector 1536 chiều, lưu dạng mảng JSON.
     *
     * ── Vì sao JSON chứ không `cds.Vector` / REAL_VECTOR ──
     * REAL_VECTOR + COSINE_SIMILARITY chỉ có trên HANA. SQLite không có, nên
     * chọn nó là mất khả năng chạy và TEST toàn bộ phần tìm kiếm ở local — trong
     * khi kiến trúc ở đây vốn đã là "lọc bằng SQL rồi chấm trong TS", tức là
     * cosine chạy trên vài chục dòng chứ không phải cả kho.
     *
     * Khi nào đổi sang REAL_VECTOR: khi tập ứng viên sau lọc vượt vài nghìn dòng.
     * Lúc đó thêm cột vector song song và chuyển phép cosine xuống SQL; cột này
     * vẫn giữ để đối chiếu.
     */
    embedding         : LargeString;

    /**
     * Model đã sinh ra vector. BẮT BUỘC kiểm trước khi so.
     *
     * Vector của hai model khác nhau KHÔNG so sánh được — kết quả trông vẫn chạy
     * nhưng sai hoàn toàn. Đây là cái bẫy số ① trong `8d-vector-search-design.md`.
     */
    embeddingModel    : String(100);
    embeddedAt        : Timestamp;

    // `case` là từ khoá CDS nên association phải mang tên khác.
    team              : Composition of many HistoricalTeamMembers
                            on team.historicalCase = $self;
    actions           : Composition of many HistoricalActions
                            on actions.historicalCase = $self;
}

/**
 * Ai đã ở trong nhóm 8D của case nào — đây chính là thứ D1 đọc.
 *
 * D1 gom nhóm bảng này theo `functionTitle` để ra vai trò gợi ý, và theo
 * `partnerId` để ra danh sách người xếp theo số lần tham gia.
 */
entity HistoricalTeamMembers : cuid {
    historicalCase : Association to HistoricalCases;

    partnerId     : String(30)  @mandatory;
    partnerName   : String(100);
    /** Biomedical engineer, quality officer, … — grouped to suggest roles. */
    functionTitle : String(100);
    /** 8D Team Leader | 8D Team Member. */
    partnerRole   : String(50);

    /** Auto-fill khi người dùng chọn partner. Rule-based, không phải AI sinh. */
    email         : String(120);
    phone         : String(40);
}

/**
 * Hành động của case lịch sử.
 *
 * D1 chưa dùng. Nạp luôn vì D3/D5/D7 sẽ đọc chính bảng này ("hành động ngăn chặn
 * mà case tiền lệ điểm cao nhất đã làm") — nạp sau nghĩa là chạy lại cả job.
 */
entity HistoricalActions : cuid {
    historicalCase : Association to HistoricalCases;

    lineNo     : Integer;
    /** Containment | Corrective | Preventive — đã chuẩn hoá qua `classifyAction`. */
    actionType : String(30);
    actionText : String(1000);
    status     : String(30);

    /**
     * ── Quality Task của SAP, năm trường ──
     * Câu văn ở `actionText` đọc được nhưng không TRA được. Năm cột dưới đây là
     * thứ biến "lần trước gặp lỗi này chúng ta đã làm gì" từ một lần đọc lại văn
     * xuôi thành một phép đếm — và là điều kiện cho tiêu chí "case được sửa bằng
     * cùng một cách", thứ hôm nay không tính được.
     *
     * `taskCode` suy ra bằng luật (`classifyTaskCode`), KHÔNG bằng AI: một mã
     * sai trông y hệt một mã đúng và sẽ được đếm như nhau. Không nhận ra thì để
     * null — ô trống đếm được, mã sai thì không.
     *
     * Ba cột còn lại null trên case NHẬP TỪ dataset, vì nguồn không mang chúng —
     * cùng thái độ đã áp cho `HistoricalTeamMembers.email`/`phone`. Case đóng
     * TRONG app thì có đủ, do người dùng đã điền trên màn hình D3/D5/D7.
     */
    taskCode        : String(20);
    taskCodeGroup   : String(20);
    /** SAP Task Processor. Bằng `assignee` của task trên màn hình. */
    taskProcessor   : String(120);
    /** SAP Time Effort, tính theo ngày. Bằng `durationDays` của task. */
    timeEffort      : Decimal(5, 1);
    plannedEndDate  : Date;
}
