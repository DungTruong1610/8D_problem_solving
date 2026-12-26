/** A tour is data: which screen a step needs, what it points at, and what it says. */

export type TourSide = 'top' | 'bottom' | 'left' | 'right';

export interface TourStep {
    id: string;
    chapter: string;
    /** Route the step needs; `{id}` is the report the tour opened. */
    path: string;
    /** CSS selector of the highlighted element. Empty: the card sits in the middle. */
    target?: string;
    title: string;
    /** `**bold**` and `{case}` (the incident number of the opened report) are supported. */
    body: string;
    bullets?: string[];
    side?: TourSide;
    wide?: boolean;
    /** The element may be absent (a dismissed banner, an empty table): then the step is skipped. */
    optional?: boolean;
    padding?: number;
}

export interface TourCaseRef {
    id: string;
    incidentId: string;
}
