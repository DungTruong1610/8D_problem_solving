import type { Observation, Timeline } from '../../../../shared/incident-timeline';
import type { IncidentSource } from '../../../../srv/src/domain/eightd/types';

export type { Observation, Timeline, IncidentSource };

export interface IncidentCheckRow {
    lineNo?: number;
    checkItem: string;
    reading?: string | null;
    lowerLimit?: number | null;
    upperLimit?: number | null;
    uom?: string | null;
    result?: string | null;
    equipmentId?: string | null;
}

export interface Incident {
    ID: string;
    incidentId: string;
    status: string | null;
    symptomShortText: string | null;
    description: string | null;
    incidentTypeCode: string | null;
    incidentTypeText: string | null;
    severity: string | null;
    departmentId: string | null;
    departmentName: string | null;
    equipmentId: string | null;
    equipmentName: string | null;
    equipmentClass: string | null;
    equipmentModel: string | null;
    errorCode: string | null;
    location: string | null;
    operationalImpact: string | null;
    affectedCount: number | null;
    affectedUnit: string | null;
    foundDate: string | null;
    completionDate: string | null;
    downtimeMinutes: number | null;
    reportedBy: string | null;
    coordinator: string | null;
    responsibleRole: string | null;
    referenceNumber: string | null;
    sources?: IncidentSource[];
    observations?: Observation[];
    checks?: IncidentCheckRow[];
}

export interface Discipline {
    ID: string;
    code: string;
    sequence: number;
    title: string | null;
    summary: string | null;
    content: string | null;
    sources: string | null;
    confidence: number | null;
    dataBacked: boolean | null;
    resultJson: string | null;
    formSchemaJson: string | null;
    reviewStatus: string | null;
    reviewedBy: string | null;
    reviewedAt: string | null;
    reviewNote: string | null;
    workState: string | null;
}

export interface Report {
    ID: string;
    incidentId: string;
    sourceIncidentId: string | null;
    symptomShortText: string | null;
    recordStatus: string | null;
    foundDate: string | null;
    operationalImpact: string | null;
    affectedCount: number | null;
    affectedUnit: string | null;
    dueDate: string | null;
    coordinator: string | null;
    teamLeader: string | null;
    rootCauseCategory: string | null;
    departmentName: string | null;
    equipmentId: string | null;
    equipmentName: string | null;
    equipmentClass: string | null;
    errorCode: string | null;
    severity: string | null;
    downtimeMinutes: number | null;
    status: string;
    internalSummary: string | null;
    aiFinding: string | null;
    aiProvider: string | null;
    analyzedAt: string | null;
    errorMessage: string | null;
    caseContext?: string | null;
    precedentsJson?: string | null;
    createdAt?: string;
    createdBy?: string | null;
    closedAt?: string | null;
    disciplines?: Discipline[];
}

export interface Department {
    departmentId: string;
    name: string;
}

export interface Equipment {
    equipmentId: string;
    name: string | null;
    equipmentClass: string | null;
    model: string | null;
    serialNumber: string | null;
    departmentId: string | null;
    location: string | null;
    commissionedOn: string | null;
}

export type ServiceMode = 'live' | 'mock' | 'unavailable';

export interface IntegrationService {
    id: string;
    name: string;
    mode: ServiceMode;
    detail: string;
}

export interface TimelineHistory {
    at: string;
    actor: string;
    field: string;
    observationId: string;
    note: string | null;
    before: unknown;
    after: unknown;
}

export interface CaseTimeline {
    reportID: string;
    incidentId: string;
    timeline: Timeline;
    sources: IncidentSource[];
    observations: Observation[];
    history: TimelineHistory[];
}

export interface CaseStop {
    id: string;
    type: string;
    step: string;
    reason: string;
    questionForHuman: string;
    requiredRole: string;
    blocking: boolean;
    facts: string[];
    status: 'open' | 'resolved' | 'step-approved';
    resolvedBy?: string | null;
    resolvedAt?: string | null;
    resolution?: string | null;
}

export interface TaskEvidence {
    ID: string;
    disciplineCode: string;
    taskId: string;
    fileName: string;
    fileSize: number;
    uploadedBy: string;
    uploadedAt: string;
}

// ── Accounts and API keys (AuthService) ─────────────────────────────────────

export interface AiProvider {
    id: string;
    label: string;
    /** The user enters the address. */
    custom: boolean;
    /** Suggested model; empty when it has to be chosen from the list. */
    model: string;
    keyPage: string;
    note?: string;
}

export interface AuthConfig {
    /** Null = Google sign-in is not set up on this server. */
    googleClientId: string | null;
    trialRoles: string[];
    providers: AiProvider[];
}

export interface ApiKey {
    id: string;
    provider: string;
    providerLabel: string;
    model: string;
    baseUrl: string | null;
    last4: string;
    active: boolean;
    createdAt: string;
}

export interface AccountRow {
    id: string;
    email: string;
    displayName: string;
    roles: string[];
    active: boolean;
    owner: boolean;
    google: boolean;
    keys: number;
    createdAt: string;
    lastLoginAt: string | null;
}
