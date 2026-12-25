namespace cnma.proresolve;

using { cuid, managed } from '@sap/cds/common';

/**
 * 8D investigation data model (hospital equipment incidents).
 *
 * Input is one JSON payload per incident (`IncidentPayload`, see
 * srv/src/domain/eightd/types.ts). The 1:1 part is flattened into `Reports`, the
 * payload is kept in `sourcePayload`, and only the eight disciplines are rows.
 */

type ReportStatus : String(20) enum {
    Draft;      // đã nhận payload, chưa chạy
    Analyzing;  // đang gọi AI Core
    Analyzed;   // có đủ D1-D8
    Failed;     // pipeline lỗi, xem errorMessage
    Closed;     // người dùng chốt
}

entity Reports : cuid, managed {

    // ── Incident header, flattened 1:1 from the source payload ───────────────
    /** Business key of the incident ('INC-2026-0001'). */
    incidentId        : String(30);
    symptomShortText  : String(255);
    /** Status of the hospital record: In Process | Completed | Closed. Not the pipeline `status`. */
    recordStatus      : String(30);
    foundDate         : Date;
    completionDate    : Date;
    operationalImpact : String(500);
    affectedCount     : Integer;
    affectedUnit      : String(20);
    teamSize          : Integer;
    referenceNumber   : String(60);
    /** `Incidents.incidentId` this investigation was opened from. One 8D per incident. */
    sourceIncidentId  : String(30)  @assert.unique;

    // ── Worklist columns (copies of values held in `caseContext`) ────────────
    dueDate           : Date;
    coordinator       : String(100);
    teamLeader        : String(100);

    // ── Where and what ───────────────────────────────────────────────────────
    hospitalId        : String(20);
    departmentId      : String(20);
    departmentName    : String(120);
    equipmentId       : String(30);
    equipmentName     : String(160);
    equipmentClass    : String(40);
    equipmentModel    : String(80);
    incidentTypeCode  : String(30);
    incidentTypeText  : String(120);
    errorCode         : String(30);
    severity          : String(10);

    // ── Times: derived in code from the observations. Null = unknown/conflict ─
    stoppedAt         : DateTime;
    detectedAt        : DateTime;
    reportedAt        : DateTime;
    restoredAt        : DateTime;
    downtimeMinutes   : Integer;
    /** Closing the investigation. It does not authorise the equipment back into service. */
    closedAt          : DateTime;

    /** One of the six Ishikawa categories. */
    rootCauseCategory : String(30);
    riskId            : String(30);

    // ── AI output ────────────────────────────────────────────────────────────
    internalSummary   : LargeString;

    // ── Independent check (the model never sees the recorded conclusion) ─────
    aiFinding          : LargeString;
    aiRootCause        : String(30);
    aiAgreesWithRecord : Boolean;
    aiConfidence       : Decimal(3, 2);

    // ── Pipeline trace ───────────────────────────────────────────────────────
    status            : ReportStatus default #Draft;
    /** Input payload, kept verbatim except for recorded timeline resolutions. */
    sourcePayload     : LargeString;
    caseContext       : LargeString;
    /** Scored precedents as seen by the analysis: `{ union, byStep, profileByStep }`. */
    precedentsJson    : LargeString;
    /** Which provider produced the text; 'mock' must be shown as MOCK. */
    aiProvider        : String(40);
    aiModelParse      : String(100);
    aiModelAnalyze    : String(100);
    analyzedAt        : DateTime;
    tokensUsed        : Integer;
    durationMs        : Integer;
    errorMessage      : String(1000);

    disciplines       : Composition of many Disciplines
                            on disciplines.report = $self;
}

/**
 * Một discipline trong báo cáo 8D. Đúng 8 dòng mỗi report, D1 đến D8.
 */
entity Disciplines : cuid, managed {
    report      : Association to Reports;

    /** 'D1' … 'D8'. */
    code        : String(4);
    /** 1..8 — sort theo cột này, đừng sort theo `code` dạng chuỗi. */
    sequence    : Integer;
    title       : String(120);

    /**
     * 1-2 câu, plain text. Tách khỏi `content` vì UI accordion cần dòng tóm tắt
     * lúc thu gọn; bắt model trả cả hai trong một lần rẻ hơn gọi lại để tóm tắt.
     */
    summary     : String(500);
    /** Markdown, hiện khi mở rộng. */
    content     : LargeString;

    /** Mảng JSON các string. */
    actionItems : LargeString;
    /**
     * Mảng JSON đường dẫn về CaseContext, ví dụ ['actions#1','causes_ishikawa.Machine'].
     * Đây là cơ chế chống bịa: mọi khẳng định phải truy được về một fact trong input.
     */
    sources     : LargeString;

    confidence  : Decimal(3, 2);

    /**
     * false = discipline này KHÔNG có dữ liệu nguồn, AI suy luận ra.
     *
     * Dataset không có dữ liệu verification nên D6 luôn false. Case thiếu action
     * Preventive thì D7 cũng false. UI bắt buộc phải đánh dấu rõ, không thì
     * người đọc tưởng đây là sự thật đã kiểm chứng.
     */
    dataBacked  : Boolean;
    /** Flexible AI data and immutable runtime snapshots for schema-driven rendering. */
    resultJson     : LargeString;
    formSchemaJson : LargeString;
    validationJson : LargeString;
    configVersion  : String(64);
    aiGenerated : Boolean default true;

    // ── Người duyệt ──────────────────────────────────────────────────────────
    // AI chỉ soạn nháp; không bước nào được coi là chốt cho tới khi một kỹ sư
    // chất lượng bấm duyệt. Không có mấy cột này thì không thể trả lời câu hỏi
    // đầu tiên của mọi cuộc audit — "ai duyệt, lúc nào" — và cổng đóng case ở D8
    // cũng không có gì để kiểm.

    /** 'Draft' | 'Approved' | 'ChangeRequested'. Xem ReviewDecision ở service. */
    reviewStatus : String(16) default 'Draft';
    /** Ai bấm. Lấy từ req.user, không cho client tự khai. */
    reviewedBy   : String(120);
    reviewedAt   : DateTime;
    /** Bắt buộc khi ChangeRequested — "cần sửa" mà không nói sửa gì thì vô dụng. */
    reviewNote   : String(500);

    /** JSON mảng string chứa các fieldKey của AI đã được người dùng bấm Confirm. */
    confirmedFieldsJson : LargeString;
    /** 'NotStarted' | 'InProgress' | 'Completed'. Trạng thái xử lý của bước D. */
    workState           : String(16) default 'NotStarted';
}

/**
 * Vết duyệt — CHỈ THÊM, không sửa không xoá.
 *
 * `Disciplines.reviewStatus` chỉ giữ trạng thái HIỆN TẠI. Một case bị trả lại
 * rồi duyệt lại hai vòng trông y hệt một case duyệt thẳng, mà đó lại đúng là thứ
 * người audit muốn thấy. Bảng này giữ trọn chuỗi quyết định.
 *
 * Không có association ngược về Disciplines: hàng ở đây phải sống sót kể cả khi
 * report bị chạy lại (reanalyze) và discipline cũ bị thay. Khoá là cặp
 * (reportID, disciplineCode) dạng giá trị, không phải con trỏ.
 */
entity ReviewEvents : cuid {
    reportID       : String(36);
    /** 'D1' … 'D8'. */
    disciplineCode : String(4);
    fromStatus     : String(16);
    toStatus       : String(16);
    note           : String(500);
    /** Danh tính lấy từ req.user lúc ghi. */
    actor          : String(120);
    at             : DateTime;

    /**
     * ── Từ Sprint 2: dòng vết trả lời được "dựa trên dữ kiện nào, vì sao" ──
     * Null ở các dòng ghi trước khi có cột — UI nói "không lưu lúc đó" chứ không
     * dựng lại từ trạng thái hiện tại. Thêm cột vào DB cũ: `auditSchema.ts`.
     */
    /** approve | request-change | reopen | task-done | stop-resolved. */
    eventType         : String(32);
    /** Đối tượng của hành động: mã bước, id task, hoặc id lần dừng. */
    subjectId         : String(64);
    /** Lý do người dùng nhập (bắt buộc với trả / mở lại / gỡ dừng). */
    reason            : String(500);
    /** Bản chụp dữ kiện theo danh sách trắng, có trần kích thước — `auditTrail.ts`. */
    inputSnapshotJson : LargeString;
    /** Chỉ các trường đã đổi: { field: { before, after } }. */
    beforeAfterJson   : LargeString;
    /** Lượt phân tích AI đã sinh bản nháp (model@analyzedAt), nếu có. */
    traceId           : String(64);
}

/**
 * Bằng chứng hoàn thành hành động (PDF completion evidence cho từng Action Task).
 *
 * Không dùng Association ngược về Disciplines: hàng ở đây phải sống sót kể cả khi
 * report bị chạy lại (reanalyze) và discipline cũ bị thay. Khoá liên kết là bộ ba
 * (reportID, disciplineCode, taskId) dạng giá trị độc lập.
 */
entity TaskEvidences : cuid {
    reportID       : String(36);
    /** 'D3' | 'D5' | 'D7'... */
    disciplineCode : String(4);
    taskId         : String(64);
    fileName       : String(255);
    fileSize       : Integer;
    @Core.MediaType  : mediaType
    content        : LargeBinary;
    @Core.IsMediaType: true
    mediaType      : String(100);
    uploadedBy     : String(120);
    uploadedAt     : DateTime;
}

