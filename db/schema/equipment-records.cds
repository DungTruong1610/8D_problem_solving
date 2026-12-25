namespace cnma.proresolve;

using { cuid, managed } from '@sap/cds/common';

/** Routine check history: the comparison population for D2 Is / Is-Not. */
entity EquipmentCheckRecords : cuid, managed {
    recordId       : String(30)  @mandatory;
    equipmentId    : String(30)  @mandatory;
    equipmentClass : String(40);
    departmentId   : String(20);
    checkItem      : String(160) @mandatory;
    reading        : String(60);
    uom            : String(20);
    conforming     : Boolean default true;
    recordDate     : Date;
}

/** Equipment risk register (failure modes already known), referenced by D7. */
entity RiskRegister : cuid, managed {
    riskId         : String(30) @mandatory;
    departmentId   : String(20);
    equipmentClass : String(40);
    description    : String(255);
}
