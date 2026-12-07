import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { mapCase } from '../srv/src/domain/eightd/caseMapper'
import { DEFAULT_STEP_PROMPTS } from '../srv/src/domain/eightd/precedent/defaults'
import cases from './cases.json'

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = Object.fromEntries(
  [
    'Defects',
    'DefectCharacteristics',
    'InspectionLots',
    'Reports',
    'Disciplines',
    'ReviewEvents',
    'FmeaRegister',
    'HistoricalTeamMembers',
  ].map((name) => [name, []]),
)
function uuid(key: string) {
  const h = createHash('sha256')
    .update('SE215/' + key)
    .digest('hex')
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '5' + h.slice(13, 16),
    'a' + h.slice(17, 20),
    h.slice(20, 32),
  ].join('-')
}
function writeJSON(file: string, value: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
}

for (const [index, c] of cases.entries()) {
  const main = c.id === 'CA-1039'
  const closed = c.stage === 9
  const date = main ? '2026-09-22' : '2026-09-18'
  const stamp = date + 'T10:30:00.000Z'
  const owner = c.owner
  const origin = ['CA-1039', 'CA-1036', 'CA-1046'].includes(c.id)
    ? 'Q1 - Customer Complaint'
    : c.id === 'CA-1043'
      ? 'Q2 - Supplier Defect'
      : 'Q3 - Internal Defect'
  const entryMode = 'outside-inspection'
  const reportId = uuid(c.id + '/report')
  const defectId = uuid(c.id + '/defect')
  const code = 'RT-' + c.id.slice(3)
  const team = {
    partnerId: String(210000 + index),
    partnerName: owner,
    functionTitle: owner,
    partnerRole: '8D Team Leader',
  }
  const inspections = c.evidence.map(([characteristic, measuredValue]) => ({
    characteristic,
    measuredValue,
    equipment: c.location,
  }))
  if (main)
    inspections.push({
      characteristic: 'Độ ẩm khu B',
      measuredValue: '82% RH',
      equipment: 'DC-BD/B',
      ...{ specUpperLimit: 65, specUom: '% RH', valuation: 'Rejected' },
    })
  const raw = {
    notificationId: c.id,
    origin,
    symptomShortText: c.title,
    status: closed ? 'Closed' : 'In Process',
    foundDate: date,
    completionDate: closed ? date : null,
    quantityExtent: main ? '41 hộp thuộc phạm vi điều tra' : null,
    referenceNumber: c.id,
    entryMode,
    plant: '1000',
    material: { materialId: c.sku, description: c.product, materialGroup: c.category },
    batch: { batchId: c.lot, materialId: c.sku },
    workCenter: { workCenterId: code, description: c.location },
    defect: {
      defectCode: code,
      defectCodeGroup: 'RT',
      defectText: c.title,
      defectClass: c.risk === 'Cao' ? 'Critical' : 'Major',
    },
    inspections,
    teamAssignments: [team],
    responsibility: { reportedBy: 'Quản lý ca', coordinator: owner, department: 'Vận hành chuỗi' },
    customerReference: origin.startsWith('Q1')
      ? {
          complaintReference: main ? 'CC-2026-0412' : 'CC-' + c.id.slice(3),
          customerPlantContact: c.location,
        }
      : null,
    actions: [
      {
        lineNo: 1,
        actionType: 'Containment',
        actionText: c.containment,
        status: c.stage > 3 ? 'Completed' : 'Planned',
      },
    ],
    lessonsLearned: closed ? { whatWorked: c.closure } : null,
  }
  const ctx = mapCase(raw)
  const managed = { createdAt: stamp, createdBy: 'SE215', modifiedAt: stamp, modifiedBy: 'SE215' }
  const header = {
    ...managed,
    origin,
    symptomShortText: c.title,
    foundDate: date,
    completionDate: raw.completionDate,
    referenceNumber: c.id,
    plant: '1000',
    materialId: c.sku,
    materialDesc: c.product,
    batchId: c.lot,
    workCenterId: code,
    workCenterDesc: c.location,
    ...raw.defect,
    entryMode,
    coordinator: owner,
  }
  tables.Defects.push({
    ...header,
    ID: defectId,
    defectId: c.id,
    status: raw.status,
    materialGroup: c.category,
    reportedBy: 'Quản lý ca',
    department: 'Vận hành chuỗi',
    complaintReference: raw.customerReference?.complaintReference,
  })
  tables.Reports.push({
    ...header,
    ID: reportId,
    notificationId: c.id,
    sourceDefectId: c.id,
    sapStatus: raw.status,
    status: closed ? 'Closed' : 'Analyzed',
    teamLeader: owner,
    teamSize: 1,
    internalSummary: c.problem,
    customerRef: raw.customerReference?.complaintReference,
    customerSummary: origin.startsWith('Q1') ? c.problem : null,
    quantityExtent: raw.quantityExtent,
    sourcePayload: raw,
    caseContext: ctx,
  })
  inspections.forEach((r, i) =>
    tables.DefectCharacteristics.push({
      ...managed,
      ID: uuid(c.id + '/evidence/' + i),
      defect_ID: defectId,
      lineNo: i + 1,
      ...r,
    }),
  )
  if (main)
    for (const [zone, value] of [
      ['A', 58],
      ['B', 82],
    ] as const)
      tables.InspectionLots.push({
        ...managed,
        ID: uuid(c.id + '/zone/' + zone),
        lotId: 'DC-BD-' + zone,
        materialId: c.sku,
        characteristic: 'Độ ẩm khu ' + zone,
        equipment: 'DC-BD/' + zone,
        workCenterId: code,
        measuredValue: String(value),
        unit: '% RH',
        conforming: value <= 65,
        lotDate: date,
        plant: '1000',
      })
  const summaries = [
    owner,
    c.problem,
    c.containment,
    c.investigation,
    c.correction,
    c.verification,
    c.prevention,
    c.closure,
  ]
  const action = (text: string, n: number) => ({
    action: text,
    owner,
    status: c.stage > n ? 'Completed' : 'Planned',
  })
  const sources = [
    'header.symptomShortText',
    'product.batchId',
    ...inspections.map((_, i) => 'inspections#' + (i + 1)),
  ]
  const results = [
    { team: { objective: c.problem, roster: [], assignedRoster: [team] } },
    {
      problem: {
        statement: c.problem,
        what: c.title,
        where: c.location,
        when: date,
        who: owner,
        extent: raw.quantityExtent,
        is: [c.evidence[0][1]],
        isNot: main ? ['Lô cùng mã ở khu A chưa ghi nhận phản ánh.'] : [],
      },
    },
    { containment: { actions: [action(c.containment, 3)], gaps: [] } },
    {
      rootCause: {
        statement: c.investigation,
        ishikawaBoard: main
          ? [
              { category: 'Machine', finding: c.evidence[2][1], isRootCause: false, source: 'proposed' },
              {
                category: 'Environment',
                finding: c.evidence[1][1],
                isRootCause: false,
                source: 'recorded',
              },
            ]
          : [],
        fiveWhy: [],
        evidenceGaps: closed ? [] : [c.verification],
      },
    },
    { corrective: { actions: [action(c.correction, 5)] } },
    {
      verification: {
        objective: c.verification,
        plan: [{ measure: c.verification, signOff: owner }],
        evidenceStatus: closed ? 'Verified' : 'Pending',
      },
    },
    { preventive: { actions: [action(c.prevention, 7)] } },
    {
      closure: {
        lessonsWhatWorked: closed ? c.closure : '',
        openItems: closed ? [] : [c.verification, c.closure],
      },
    },
  ]
  for (const [i, result] of results.entries()) {
    const n = i + 1,
      step = 'D' + n
    const approved = n < c.stage
    const template = DEFAULT_STEP_PROMPTS.find((p) => p.stepCode === step)!
    tables.Disciplines.push({
      ...managed,
      ID: uuid(c.id + '/' + step),
      report_ID: reportId,
      code: step,
      sequence: n,
      title: template.label,
      summary: summaries[i],
      content: summaries[i],
      actionItems: [],
      sources,
      resultJson: { ...result, sources },
      formSchemaJson: template.formSchemaJson,
      dataBacked: true,
      aiGenerated: false,
      reviewStatus: approved ? 'Approved' : 'Draft',
      reviewedBy: approved ? owner : null,
      reviewedAt: approved ? stamp : null,
      workState: approved ? 'Completed' : n === c.stage ? 'InProgress' : 'NotStarted',
    })
    if (approved)
      tables.ReviewEvents.push({
        ID: uuid(c.id + '/review/' + step),
        reportID: reportId,
        disciplineCode: step,
        fromStatus: 'Draft',
        toStatus: 'Approved',
        note: summaries[i],
        actor: owner,
        at: stamp,
        eventType: 'approve',
      })
  }
  tables.HistoricalTeamMembers.push({ ID: uuid(c.id + '/team'), ...team })
  writeJSON('retail/incoming/issue-' + String(index + 1).padStart(2, '0') + '-' + c.id + '.json', raw)
  if (closed) writeJSON('retail/library/case-' + c.id + '.json', raw)
}
function csvCell(v: unknown) {
  if (v == null) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return '"' + s.replaceAll('"', '""') + '"'
}
for (const [name, rows] of Object.entries(tables)) {
  const file = 'db/data/cnma.proresolve-' + name + '.csv'
  const header = fs.readFileSync(file, 'utf8').split(/\r?\n/, 1)[0]
  const cols = header.split(';')
  fs.writeFileSync(
    file,
    [header, ...rows.map((r) => cols.map((k) => csvCell(r[k])).join(';'))].join('\n') + '\n',
  )
}
