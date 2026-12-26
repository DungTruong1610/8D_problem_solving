/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { EIGHTD, list } from '@/lib/api';
import type { Report } from '@/lib/types';
import { WalkthroughOverlay } from './walkthrough-overlay';
import { TOUR_STEPS } from './walkthrough-steps';
import type { TourCaseRef } from './walkthrough-types';

interface Tour { active: boolean; start: () => void; stop: () => void }

const TourContext = createContext<Tour | null>(null);

/** An open report shows the most; a closed one is the fallback. */
async function pickCase(): Promise<TourCaseRef | null> {
    const { rows } = await list<Report>(`${EIGHTD}/Reports`, { select: 'ID,incidentId,status', orderby: 'createdAt desc', top: 100 });
    const pick = rows.find((r) => r.status === 'Analyzed') ?? rows.find((r) => r.status === 'Closed');
    return pick ? { id: pick.ID, incidentId: pick.incidentId } : null;
}

export function WalkthroughProvider({ children }: { children: ReactNode }) {
    const navigate = useNavigate();
    const [index, setIndex] = useState<number | null>(null);
    const [caseRef, setCaseRef] = useState<TourCaseRef | null>(null);
    /** A skipped step continues in the direction the reader was going. */
    const direction = useRef<1 | -1>(1);

    const steps = useMemo(() => TOUR_STEPS.filter((s) => caseRef || !s.path.includes('{id}')), [caseRef]);
    const step = index === null ? null : steps[index];
    const path = step?.path.replace('{id}', caseRef?.id ?? '');

    useEffect(() => {
        if (path) navigate(path);
    }, [path, navigate]);

    const stop = useCallback(() => setIndex(null), []);
    const start = useCallback(() => {
        direction.current = 1;
        setCaseRef(null);
        setIndex(0);
        // Without a report to open, the tour leaves that chapter out.
        pickCase().then(setCaseRef, () => undefined);
    }, []);
    const move = (by: 1 | -1) => {
        direction.current = by;
        const next = (index ?? 0) + by;
        if (next >= steps.length) stop();
        else if (next >= 0) setIndex(next);
    };

    const value = useMemo(() => ({ active: index !== null, start, stop }), [index, start, stop]);
    return (
        <TourContext.Provider value={value}>
            {children}
            {step && index !== null && (
                <WalkthroughOverlay
                    step={step}
                    stepNumber={index + 1}
                    total={steps.length}
                    caseLabel={caseRef?.incidentId ?? ''}
                    onNext={() => move(1)}
                    onBack={() => move(-1)}
                    onClose={stop}
                    onTargetMissing={() => move(direction.current)}
                />
            )}
        </TourContext.Provider>
    );
}

export function useWalkthrough(): Tour {
    const tour = useContext(TourContext);
    if (!tour) throw new Error('useWalkthrough must be used inside WalkthroughProvider');
    return tour;
}
