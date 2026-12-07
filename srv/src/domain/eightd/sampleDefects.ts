export interface DefectSeedItem {
    id: string;
    defectId: string;
    origin: 'Q1 - Customer Complaint' | 'Q2 - Supplier Defect' | 'Q3 - Internal Defect';
    status: 'Open' | 'In Process';
    symptomShortText: string;
    foundDate: string;
    defectQuantity: number;
    defectQuantityUom: string;
    referenceNumber: string;
    plant: string;
    materialId: string;
    materialDesc: string;
    materialGroup: string;
    batchId: string;
    workCenterId: string;
    workCenterDesc: string;
    defectCodeGroup: string;
    defectCode: string;
    defectText: string;
    defectClass: string;
    entryMode: string;
    inspectionLotId: string | null;
    reportedBy: string;
    coordinator: string;
    department: string;
    complaintReference: string;
    customerPlantContact: string;
    slaResponseDue: string;
    characteristics: Array<{
        lineNo: number;
        characteristic: string;
        measuredValue: string;
        specLowerLimit?: number | null;
        specUpperLimit?: number | null;
        specUom?: string | null;
        valuation: string;
        equipment?: string | null;
    }>;
}

// Retail defect notifications are deployed with the corresponding reports in db/data.
export const ADDITIONAL_Q_DEFECTS: DefectSeedItem[] = [];
