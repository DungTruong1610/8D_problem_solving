namespace cnma.proresolve;

using { cuid, managed } from '@sap/cds/common';

/**
 * Hospital operations master data and incidents.
 *
 * An incident is what the hospital records when something goes wrong. An 8D
 * investigation (`Reports`) is opened from it. Times are kept apart on purpose:
 * stopped, detected, reported, restored and closed are different facts.
 */

type IncidentStatus : String(20) enum {
    Open;
    InProcess  @title: 'In Process';
    Completed;
}

entity Hospitals : managed {
    key hospitalId : String(20);
        name       : String(160);
}

entity Departments : managed {
    key departmentId : String(20);
        hospitalId   : String(20);
        name         : String(120);
}

entity MedicalEquipment : managed {
    key equipmentId    : String(30);
        name           : String(160);
        /** Code from the EQUIPMENT_CLASS value help. */
        equipmentClass : String(40);
        model          : String(80);
        serialNumber   : String(60);
        departmentId   : String(20);
        location       : String(120);
        commissionedOn : Date;
}

entity Incidents : cuid, managed {
    /** Business number, issued by the server from the INCIDENT number range. */
    incidentId        : String(30)  @mandatory  @assert.unique;
    status            : IncidentStatus default #Open;

    symptomShortText  : String(255);
    description       : String(2000);
    /** Code from the INCIDENT_TYPE value help. */
    incidentTypeCode  : String(30);
    incidentTypeText  : String(120);
    /** Operational severity: Low | Medium | High | Critical. Not a clinical grade. */
    severity          : String(10);

    hospitalId        : String(20);
    departmentId      : String(20);
    departmentName    : String(120);
    equipmentId       : String(30);
    equipmentName     : String(160);
    equipmentClass    : String(40);
    equipmentModel    : String(80);
    /** Error code shown by the device, when there is one. */
    errorCode         : String(30);
    location          : String(120);

    operationalImpact : String(500);
    /** Count of delayed or affected work items. Null = unknown. */
    affectedCount     : Integer;
    affectedUnit      : String(20);

    foundDate         : Date;
    completionDate    : Date;

    // Server-owned: derived from `observations` by shared/incident-timeline.ts.
    // Null means unknown or in conflict. Never written by a client or a model.
    stoppedAt         : DateTime;
    detectedAt        : DateTime;
    reportedAt        : DateTime;
    restoredAt        : DateTime;
    closedAt          : DateTime;
    downtimeMinutes   : Integer;

    reportedBy        : String(120);
    coordinator       : String(120);
    responsibleRole   : String(80);
    referenceNumber   : String(60);

    sources           : Composition of many IncidentSources
                            on sources.incident = $self;
    observations      : Composition of many IncidentObservations
                            on observations.incident = $self;
    checks            : Composition of many IncidentChecks
                            on checks.incident = $self;
}

/** A document or log that a fact was read from. */
entity IncidentSources : cuid, managed {
    incident   : Association to Incidents;
    /** 'S1', 'S2' … stable inside one incident; observations point at it. */
    sourceId   : String(20);
    /** incident-slip | device-log | handover-note | maintenance-record | inspection-report | other */
    kind       : String(30);
    title      : String(200);
    text       : LargeString;
    /** manual | import | smartreader | smartreader-mock | smartvoice | smartvoice-mock */
    origin     : String(20);
    recordedBy : String(120);
}

/** One value read from one source. Two sources may disagree; both rows are kept. */
entity IncidentObservations : cuid, managed {
    incident      : Association to Incidents;
    observationId : String(20);
    sourceId      : String(20);
    /** stoppedAt | detectedAt | reportedAt | restoredAt | equipmentId */
    field         : String(30);
    /** Set when a person re-labels the value, e.g. a "stop" time that was the report time. */
    originalField : String(30);
    value         : String(60);
    /** Where in the source, e.g. 'trang 1, dòng 4'. */
    locator       : String(120);
    /** recorded | confirmed | rejected */
    status        : String(20) default 'recorded';
    note          : String(500);
    confirmedBy   : String(120);
    confirmedAt   : DateTime;
}

/** A reading taken while checking the equipment. */
entity IncidentChecks : cuid, managed {
    incident    : Association to Incidents;
    lineNo      : Integer;
    checkItem   : String(160)  @mandatory;
    reading     : String(60);
    lowerLimit  : Decimal(15, 4);
    upperLimit  : Decimal(15, 4);
    uom         : String(20);
    /** Pass | Fail | empty (not decided yet; empty is not a pass). */
    result      : String(20);
    equipmentId : String(30);
}
